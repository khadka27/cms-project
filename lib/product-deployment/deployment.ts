import fsp from 'fs/promises';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import prisma from '@/lib/db';
import { getDeploymentRuntimeConfig } from './config';
import { addDeploymentLog } from './logger';
import { extractZipSafely } from './extraction';
import { applyNginxConfig, removeNginxConfig } from './nginx';
import { provisionAndVerifySsl, verifyHttpAndHttpsEndpoints } from './ssl';
import { copyDirectoryRecursive, rollbackLiveFilesAndNginx } from './rollback';
import { assertPathWithinRoot, validateMainHtmlFile, validateSlug } from './validation';
import { syncDeploymentToProduct } from './product-sync';
import {
  deleteManagedCloudflareDnsRecord,
  ensureCloudflareDnsForSubdomain,
} from './cloudflare';

const execFileAsync = promisify(execFile);

async function deployDirectoryAtomically(
  cfg: Awaited<ReturnType<typeof getDeploymentRuntimeConfig>>,
  slug: string,
  sourcePreviewDir: string
): Promise<string> {
  const slugCheck = validateSlug(slug);
  if (!slugCheck.valid) {
    throw new Error(slugCheck.error || 'Invalid deployment slug');
  }

  const rootBase = cfg.effectiveLiveRoot;
  await fsp.mkdir(rootBase, { recursive: true });

  const liveDir = assertPathWithinRoot(slug, rootBase);
  const stagingDir = assertPathWithinRoot(`${slug}.staging-${Date.now()}`, rootBase);
  const backupDir = assertPathWithinRoot(`${slug}.backup`, rootBase);

  if (cfg.mode === 'production') {
    const helperPath = process.env.PRODUCT_DEPLOY_HELPER || '/usr/local/bin/nr-product-deploy-helper';
    try {
      await fsp.access(helperPath);
      await execFileAsync('sudo', ['-n', helperPath, 'sync-files', slug, sourcePreviewDir], { timeout: 60000 });
      return liveDir;
    } catch {
      // Fall through to atomic Node filesystem swap if worker directly owns deploymentRoot
    }
  }

  await fsp.rm(stagingDir, { recursive: true, force: true });
  await copyDirectoryRecursive(sourcePreviewDir, stagingDir);

  let hadExistingLive = false;
  try {
    await fsp.access(liveDir);
    hadExistingLive = true;
  } catch {
    hadExistingLive = false;
  }

  if (hadExistingLive) {
    await fsp.rm(backupDir, { recursive: true, force: true });
    await fsp.rename(liveDir, backupDir);
  }

  try {
    await fsp.rename(stagingDir, liveDir);
  } catch (err) {
    if (hadExistingLive) {
      await fsp.rename(backupDir, liveDir).catch(() => {});
    }
    await fsp.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }

  return liveDir;
}

export async function executeDeploymentJob(jobId: string): Promise<void> {
  const job = await prisma.productDeploymentJob.findUnique({
    where: { id: jobId },
    include: { deployment: true },
  });

  if (!job || !job.deployment) {
    throw new Error(`Deployment job ${jobId} not found.`);
  }

  const deployment = job.deployment;
  const cfg = await getDeploymentRuntimeConfig();
  const targetVersionNumber = job.version;

  try {
    if (job.jobType === 'DELETE') {
      await addDeploymentLog(deployment.id, {
        version: targetVersionNumber,
        level: 'INFO',
        step: 'DELETE',
        message: `Cleaning up Nginx configuration and deployed files for ${deployment.subdomain}`,
      });

      await removeNginxConfig(cfg, deployment.slug).catch(() => {});
      const dnsCleanup = await deleteManagedCloudflareDnsRecord({
        recordId: deployment.cloudflareRecordId,
        cloudflareManaged: deployment.cloudflareManaged,
        subdomain: deployment.subdomain,
      });
      await addDeploymentLog(deployment.id, {
        version: targetVersionNumber,
        level: 'INFO',
        step: 'DNS_CLEANUP',
        message: dnsCleanup.reason,
      });
      const rootBase = cfg.effectiveLiveRoot;
      await fsp.rm(path.join(rootBase, deployment.slug), { recursive: true, force: true }).catch(() => {});
      await fsp.rm(path.join(rootBase, `${deployment.slug}.backup`), { recursive: true, force: true }).catch(() => {});
      await fsp.rm(path.join(cfg.storageRoot, 'uploads', deployment.id), { recursive: true, force: true }).catch(() => {});
      await fsp.rm(path.join(cfg.storageRoot, 'previews', deployment.id), { recursive: true, force: true }).catch(() => {});

      await prisma.productDeploymentJob.update({
        where: { id: job.id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
      return;
    }

    const versionRecord = await prisma.productDeploymentVersion.findUnique({
      where: {
        deploymentId_version: {
          deploymentId: deployment.id,
          version: targetVersionNumber,
        },
      },
    });

    if (!versionRecord) {
      throw new Error(`Version v${targetVersionNumber} record not found.`);
    }

    // Step 1: Validating
    await prisma.productDeployment.update({
      where: { id: deployment.id },
      data: { status: 'VALIDATING', lastError: null },
    });
    await prisma.productDeploymentVersion.update({
      where: { id: versionRecord.id },
      data: { status: 'VALIDATING' },
    });
    await addDeploymentLog(deployment.id, {
      version: targetVersionNumber,
      level: 'INFO',
      step: 'VALIDATE',
      message: `Starting ${job.jobType} pipeline for ${deployment.subdomain} (v${targetVersionNumber}) [${cfg.mode} mode]`,
    });

    // Step 2: Safe archive validation & extraction
    await prisma.productDeployment.update({
      where: { id: deployment.id },
      data: { status: 'EXTRACTING' },
    });

    // Canonical persistent preview path (survives Coolify rebuilds inside storageRoot)
    const canonicalPreviewDir = assertPathWithinRoot(
      path.join('previews', deployment.id, `v${targetVersionNumber}`),
      cfg.storageRoot
    );
    const versionPreviewDir =
      versionRecord.previewPath || canonicalPreviewDir;

    let mainHtml = versionRecord.mainHtmlFile || deployment.mainHtmlFile || 'index.html';

    // Re-extract if preview directory is missing or if archive exists and needs fresh verification
    let activePreviewDir = versionPreviewDir;
    let hasPreviewDir = false;
    for (const candidatePreview of Array.from(new Set([versionPreviewDir, canonicalPreviewDir]))) {
      try {
        await fsp.access(path.join(/*turbopackIgnore: true*/ candidatePreview, mainHtml));
        activePreviewDir = candidatePreview;
        hasPreviewDir = true;
        break;
      } catch {
        // continue checking
      }
    }

    if (!hasPreviewDir) {
      const canonicalUploadArchive = path.join(
        cfg.storageRoot,
        'uploads',
        deployment.id,
        `v${targetVersionNumber}`,
        path.basename(versionRecord.uploadPath || deployment.originalFilename || 'product-site.zip')
      );
      let archiveToExtract = versionRecord.uploadPath;
      try {
        await fsp.access(archiveToExtract);
      } catch {
        archiveToExtract = canonicalUploadArchive;
      }

      await addDeploymentLog(deployment.id, {
        version: targetVersionNumber,
        level: 'INFO',
        step: 'EXTRACT',
        message: `Extracting ZIP archive safely from ${archiveToExtract}`,
      });
      activePreviewDir = canonicalPreviewDir;
      const summary = await extractZipSafely(archiveToExtract, activePreviewDir, {
        maxZipBytes: cfg.maxZipSizeMb * 1024 * 1024,
        maxExtractedBytes: cfg.maxExtractedSizeMb * 1024 * 1024,
        maxFileCount: cfg.maxFileCount,
      });

      const htmlValid = validateMainHtmlFile(mainHtml, summary.detectedHtmlFiles);
      mainHtml = htmlValid.valid ? htmlValid.normalized : summary.recommendedMainHtml;

      await prisma.productDeploymentVersion.update({
        where: { id: versionRecord.id },
        data: {
          previewPath: activePreviewDir,
          uploadPath: archiveToExtract,
          mainHtmlFile: mainHtml,
          fileCount: summary.fileCount,
          totalBytes: summary.totalBytes,
          checksum: summary.checksum,
        },
      });
    } else {
      await addDeploymentLog(deployment.id, {
        version: targetVersionNumber,
        level: 'INFO',
        step: 'EXTRACT',
        message: `Verified pre-extracted files (${versionRecord.fileCount} files, main HTML: ${mainHtml})`,
      });
    }

    // Verify mainHtml exists cleanly inside activePreviewDir
    const resolvedMainHtml = assertPathWithinRoot(mainHtml, activePreviewDir);
    await fsp.access(resolvedMainHtml);

    // Step 3: Atomic live directory deployment
    await prisma.productDeployment.update({
      where: { id: deployment.id },
      data: { status: 'DEPLOYING' },
    });

    const liveDir = await deployDirectoryAtomically(cfg, deployment.slug, activePreviewDir);
    await addDeploymentLog(deployment.id, {
      version: targetVersionNumber,
      level: 'SUCCESS',
      step: 'FILESYSTEM',
      message: `Atomically deployed files to ${liveDir}`,
    });

    // Step 4: Generate & apply HTTP Nginx config + test + reload
    const nginxRes = await applyNginxConfig(cfg, {
      slug: deployment.slug,
      subdomain: deployment.subdomain,
      documentRoot: liveDir,
      mainHtmlFile: mainHtml,
    });
    await addDeploymentLog(deployment.id, {
      version: targetVersionNumber,
      level: 'SUCCESS',
      step: 'NGINX',
      message: `Applied Nginx config (${nginxRes.confPath})${nginxRes.simulated ? ' [local mode]' : ' and validated nginx -t'}`,
    });

    // Step 4.5: Cloudflare DNS Verification & Provisioning
    await prisma.productDeployment.update({
      where: { id: deployment.id },
      data: { dnsStatus: 'PENDING', dnsError: null },
    });

    let dnsResult: Awaited<ReturnType<typeof ensureCloudflareDnsForSubdomain>>;
    try {
      dnsResult = await ensureCloudflareDnsForSubdomain({
        cfg,
        subdomain: deployment.subdomain,
        existingRecordId: deployment.cloudflareRecordId,
        cloudflareManaged: deployment.cloudflareManaged,
      });
      await prisma.productDeployment.update({
        where: { id: deployment.id },
        data: {
          dnsStatus: dnsResult.dnsStatus,
          cloudflareRecordId: dnsResult.cloudflareRecordId,
          cloudflareManaged: dnsResult.cloudflareManaged,
          dnsProxied: dnsResult.dnsProxied,
          dnsVerifiedAt: dnsResult.verifiedAt,
          dnsError: null,
        },
      });
      await addDeploymentLog(deployment.id, {
        version: targetVersionNumber,
        level: 'SUCCESS',
        step: 'DNS',
        message: dnsResult.message,
      });
    } catch (dnsErr) {
      const dnsErrMsg = dnsErr instanceof Error ? dnsErr.message : String(dnsErr);
      await prisma.productDeployment.update({
        where: { id: deployment.id },
        data: {
          dnsStatus: 'FAILED',
          dnsError: dnsErrMsg,
        },
      });
      throw new Error(`DNS verification/provisioning failed: ${dnsErrMsg}`);
    }

    // Step 5: Configure SSL via Certbot, Wildcard, or Coolify Proxy
    await prisma.productDeployment.update({
      where: { id: deployment.id },
      data: { status: 'SSL_PENDING', sslStatus: 'PENDING' },
    });

    let finalSslStatus: 'ACTIVE' | 'FAILED' | 'NONE' = 'NONE';
    let sslExpiresAt: Date | null = null;
    let finalUrl = `http://${deployment.subdomain}`;

    try {
      const sslRes = await provisionAndVerifySsl(cfg, deployment.subdomain);
      finalSslStatus = sslRes.sslStatus;
      sslExpiresAt = sslRes.expiresAt;

      if (sslRes.sslStatus === 'ACTIVE') {
        finalUrl = `https://${deployment.subdomain}`;
        if (sslRes.certPath && sslRes.keyPath) {
          await applyNginxConfig(cfg, {
            slug: deployment.slug,
            subdomain: deployment.subdomain,
            documentRoot: liveDir,
            mainHtmlFile: mainHtml,
            sslCertPath: sslRes.certPath,
            sslKeyPath: sslRes.keyPath,
            enableHttpsRedirect: true,
          });
        }
      }

      await addDeploymentLog(deployment.id, {
        version: targetVersionNumber,
        level: 'SUCCESS',
        step: 'SSL',
        message: sslRes.message,
      });
    } catch (sslErr) {
      finalSslStatus = 'FAILED';
      const errMsg = sslErr instanceof Error ? sslErr.message : String(sslErr);
      await addDeploymentLog(deployment.id, {
        version: targetVersionNumber,
        level: 'WARN',
        step: 'SSL',
        message: `SSL provisioning failed (HTTP site remains active): ${errMsg}`,
      });
    }

    // Step 6: Verify HTTP / HTTPS response
    const endpointCheck = await verifyHttpAndHttpsEndpoints(cfg, deployment.subdomain, finalSslStatus === 'ACTIVE');
    await addDeploymentLog(deployment.id, {
      version: targetVersionNumber,
      level: endpointCheck.verified ? 'SUCCESS' : 'WARN',
      step: 'VERIFY',
      message: endpointCheck.details,
    });

    // Step 7: Mark DEPLOYED and sync to Products catalog
    const now = new Date();
    await prisma.productDeploymentVersion.update({
      where: { id: versionRecord.id },
      data: {
        status: 'DEPLOYED',
        deployedAt: now,
      },
    });

    await prisma.productDeployment.update({
      where: { id: deployment.id },
      data: {
        status: 'DEPLOYED',
        sslStatus: finalSslStatus,
        sslExpiresAt,
        currentVersion: targetVersionNumber,
        mainHtmlFile: mainHtml,
        previewPath: activePreviewDir,
        uploadArchivePath: versionRecord.uploadPath,
        deploymentPath: liveDir,
        deploymentUrl: finalUrl,
        deployedAt: now,
        lastError: null,
      },
    });

    const syncedProductId = await syncDeploymentToProduct(deployment.id);
    if (syncedProductId) {
      await addDeploymentLog(deployment.id, {
        version: targetVersionNumber,
        level: 'INFO',
        step: 'PRODUCT_SYNC',
        message: `Synchronized live product listing with catalog (Product ID: ${syncedProductId})`,
      });
    }

    await prisma.productDeploymentJob.update({
      where: { id: job.id },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });

    await addDeploymentLog(deployment.id, {
      version: targetVersionNumber,
      level: 'SUCCESS',
      step: 'COMPLETE',
      message: `Deployment v${targetVersionNumber} is live at ${finalUrl}`,
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);

    await addDeploymentLog(deployment.id, {
      version: targetVersionNumber,
      level: 'ERROR',
      step: 'FAILED',
      message: `Deployment failed: ${errorMsg}`,
      details: err instanceof Error ? err.stack : undefined,
    });

    // Automatic rollback on failure if a previous deployment existed
    let rolledBack = false;
    try {
      const rb = await rollbackLiveFilesAndNginx(
        cfg,
        deployment.slug,
        deployment.subdomain,
        deployment.mainHtmlFile
      );
      rolledBack = rb.restoredFiles;
      if (rb.restoredFiles || rb.restoredNginx) {
        await addDeploymentLog(deployment.id, {
          version: targetVersionNumber,
          level: 'WARN',
          step: 'ROLLBACK',
          message: `Automatic rollback executed: ${rb.notes}`,
        });
      }
    } catch (rbErr) {
      await addDeploymentLog(deployment.id, {
        version: targetVersionNumber,
        level: 'ERROR',
        step: 'ROLLBACK',
        message: `Automatic rollback failed: ${rbErr instanceof Error ? rbErr.message : String(rbErr)}`,
      });
    }

    await prisma.productDeployment.update({
      where: { id: deployment.id },
      data: {
        status: rolledBack ? 'ROLLED_BACK' : 'FAILED',
        lastError: errorMsg,
      },
    });

    await prisma.productDeploymentVersion.updateMany({
      where: { deploymentId: deployment.id, version: targetVersionNumber },
      data: { status: 'FAILED' },
    });

    await prisma.productDeploymentJob.update({
      where: { id: job.id },
      data: { status: 'FAILED', error: errorMsg, completedAt: new Date() },
    });

    throw err;
  }
}

export async function enqueueDeploymentJob(
  deploymentId: string,
  version: number,
  jobType: 'DEPLOY' | 'REDEPLOY' | 'ROLLBACK' | 'RETRY_SSL' | 'RETRY_DNS' | 'DELETE'
) {
  await prisma.productDeploymentJob.updateMany({
    where: { deploymentId, status: 'PENDING' },
    data: { status: 'CANCELLED', completedAt: new Date() },
  });

  if (jobType !== 'DELETE') {
    await prisma.productDeployment.update({
      where: { id: deploymentId },
      data: { status: 'QUEUED', lastError: null },
    });
  }

  const job = await prisma.productDeploymentJob.create({
    data: {
      deploymentId,
      version,
      jobType,
      status: 'PENDING',
    },
  });

  await addDeploymentLog(deploymentId, {
    version,
    level: 'INFO',
    step: 'QUEUE',
    message: `Enqueued ${jobType} job (${job.id}) for version v${version}`,
  });

  // In Coolify / single-container deployments (where PM2 worker isn't separate),
  // process pending jobs asynchronously in the background right away.
  if (process.env.PRODUCT_DEPLOYMENT_EXTERNAL_WORKER !== 'true') {
    setImmediate(() => {
      void claimAndExecuteSpecificJob(job.id);
    });
  }

  return job;
}

export async function claimAndExecuteSpecificJob(jobId: string): Promise<void> {
  try {
    const claimed = await prisma.productDeploymentJob.updateMany({
      where: { id: jobId, status: 'PENDING' },
      data: {
        status: 'PROCESSING',
        lockedAt: new Date(),
        lockedBy: `app-bg-${process.pid}`,
        startedAt: new Date(),
        attempts: { increment: 1 },
      },
    });
    if (claimed.count === 1) {
      await executeDeploymentJob(jobId);
    }
  } catch (err) {
    console.error('[ProductDeployment] Background execution error:', err);
  }
}

export async function ensurePersistentLiveDirectory(
  deployment: {
    id: string;
    slug: string;
    mainHtmlFile: string;
    currentVersion: number;
    originalFilename: string;
    deploymentPath: string;
    previewPath: string;
    uploadArchivePath: string;
  },
  existingCfg?: Awaited<ReturnType<typeof getDeploymentRuntimeConfig>>
): Promise<string | null> {
  const cfg = existingCfg || (await getDeploymentRuntimeConfig());
  const expectedLiveDir = assertPathWithinRoot(deployment.slug, cfg.effectiveLiveRoot);
  const mainFile = deployment.mainHtmlFile || 'index.html';

  const hasMainHtml = async (dirPath: string | null | undefined) => {
    if (!dirPath) return false;
    try {
      await fsp.access(path.join(/*turbopackIgnore: true*/ dirPath, mainFile));
      return true;
    } catch {
      return false;
    }
  };

  // 1. Already present at canonical persistent live directory
  if (await hasMainHtml(expectedLiveDir)) {
    if (deployment.deploymentPath !== expectedLiveDir) {
      await prisma.productDeployment
        .update({
          where: { id: deployment.id },
          data: { deploymentPath: expectedLiveDir },
        })
        .catch(() => {});
    }
    return expectedLiveDir;
  }

  // 2. Restore into persistent live directory from any existing extracted preview / legacy live directory
  const canonicalPreviewDir = assertPathWithinRoot(
    path.join('previews', deployment.id, `v${deployment.currentVersion}`),
    cfg.storageRoot
  );
  const candidates = Array.from(
    new Set([deployment.deploymentPath, deployment.previewPath, canonicalPreviewDir])
  );

  for (const candidate of candidates) {
    if (await hasMainHtml(candidate)) {
      const liveDir = await deployDirectoryAtomically(cfg, deployment.slug, candidate);
      await prisma.productDeployment
        .update({
          where: { id: deployment.id },
          data: { deploymentPath: liveDir },
        })
        .catch(() => {});
      return liveDir;
    }
  }

  // 3. Re-extract from persisted .zip archive inside storageRoot if previews/live dirs were missing
  const canonicalArchive = path.join(
    cfg.storageRoot,
    'uploads',
    deployment.id,
    `v${deployment.currentVersion}`,
    path.basename(deployment.uploadArchivePath || deployment.originalFilename || 'product-site.zip')
  );
  for (const archivePath of Array.from(new Set([deployment.uploadArchivePath, canonicalArchive]))) {
    if (!archivePath) continue;
    try {
      await fsp.access(archivePath);
      await extractZipSafely(archivePath, canonicalPreviewDir, {
        maxZipBytes: cfg.maxZipSizeMb * 1024 * 1024,
        maxExtractedBytes: cfg.maxExtractedSizeMb * 1024 * 1024,
        maxFileCount: cfg.maxFileCount,
      });
      const liveDir = await deployDirectoryAtomically(cfg, deployment.slug, canonicalPreviewDir);
      await prisma.productDeployment
        .update({
          where: { id: deployment.id },
          data: {
            deploymentPath: liveDir,
            previewPath: canonicalPreviewDir,
            uploadArchivePath: archivePath,
          },
        })
        .catch(() => {});
      return liveDir;
    } catch {
      // try next candidate
    }
  }

  return null;
}

export async function recoverAndDrainPendingJobsOnStartup(): Promise<void> {
  try {
    const cfg = await getDeploymentRuntimeConfig();
    if (process.env.NODE_ENV === 'production' && !cfg.isPersistentMount) {
      console.warn(
        `[ProductDeployment] WARNING: Storage path "${cfg.storageRoot}" does not appear to be on a mounted persistent volume. Mount Coolify Persistent Storage at /app/storage so deployed sites survive container rebuilds.`
      );
    }

    // Ensure all deployed sites exist inside the persistent live directory
    const liveDeployments = await prisma.productDeployment.findMany({
      where: { status: 'DEPLOYED' },
      select: {
        id: true,
        slug: true,
        mainHtmlFile: true,
        currentVersion: true,
        originalFilename: true,
        deploymentPath: true,
        previewPath: true,
        uploadArchivePath: true,
      },
    });
    for (const dep of liveDeployments) {
      await ensurePersistentLiveDirectory(dep, cfg).catch((err) => {
        console.error(`[ProductDeployment] Could not verify/restore ${dep.slug}:`, err);
      });
    }
  } catch (err) {
    console.error('[ProductDeployment] Live folder persistence check skipped:', err);
  }

  if (process.env.PRODUCT_DEPLOYMENT_EXTERNAL_WORKER === 'true') return;
  try {
    const cutoff = new Date(Date.now() - 5 * 60 * 1000);
    await prisma.productDeploymentJob.updateMany({
      where: {
        status: 'PROCESSING',
        OR: [{ lockedAt: { lt: cutoff } }, { lockedAt: null }],
      },
      data: { status: 'PENDING', lockedAt: null, lockedBy: null },
    });

    const pending = await prisma.productDeploymentJob.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 10,
      select: { id: true },
    });

    for (const j of pending) {
      await claimAndExecuteSpecificJob(j.id);
    }
  } catch (err) {
    console.error('[ProductDeployment] Startup job recovery skipped:', err);
  }
}
