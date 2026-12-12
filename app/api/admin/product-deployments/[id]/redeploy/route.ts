import { NextRequest, NextResponse } from 'next/server';
import fsp from 'fs/promises';
import path from 'path';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';
import { getDeploymentRuntimeConfig } from '@/lib/product-deployment/config';
import { enqueueDeploymentJob } from '@/lib/product-deployment/deployment';
import { addDeploymentLog } from '@/lib/product-deployment/logger';
import { assertPathWithinRoot, validateMainHtmlFile } from '@/lib/product-deployment/validation';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const deployment = await prisma.productDeployment.findUnique({
      where: { id },
      include: { versions: { orderBy: { version: 'desc' } } },
    });

    if (!deployment) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const cfg = await getDeploymentRuntimeConfig();

    // Case 1: Uploading a brand new ZIP version
    if (body.stagingKey && /^stg_[a-zA-Z0-9_]+$/.test(String(body.stagingKey))) {
      const stagingKey = String(body.stagingKey);
      const nextVersion = (deployment.versions[0]?.version || deployment.currentVersion || 0) + 1;
      const originalFilename = path.basename(String(body.originalFilename || 'update.zip'));
      const detectedHtmlFiles: string[] = Array.isArray(body.detectedHtmlFiles)
        ? body.detectedHtmlFiles.map(String)
        : ['index.html'];

      const mainHtmlCheck = validateMainHtmlFile(
        String(body.mainHtmlFile || deployment.mainHtmlFile || 'index.html'),
        detectedHtmlFiles
      );
      if (!mainHtmlCheck.valid) {
        return NextResponse.json({ error: mainHtmlCheck.error }, { status: 400 });
      }

      const stgUploadDir = assertPathWithinRoot(path.join('uploads', stagingKey), cfg.storageRoot);
      const stgPreviewDir = assertPathWithinRoot(path.join('previews', stagingKey), cfg.storageRoot);
      const permUploadDir = assertPathWithinRoot(
        path.join('uploads', deployment.id, `v${nextVersion}`),
        cfg.storageRoot
      );
      const permPreviewDir = assertPathWithinRoot(
        path.join('previews', deployment.id, `v${nextVersion}`),
        cfg.storageRoot
      );

      await fsp.mkdir(path.dirname(permUploadDir), { recursive: true });
      await fsp.mkdir(path.dirname(permPreviewDir), { recursive: true });
      await fsp.rename(stgUploadDir, permUploadDir);
      await fsp.rename(stgPreviewDir, permPreviewDir);

      const permArchivePath = path.join(permUploadDir, originalFilename);

      await prisma.$transaction([
        prisma.productDeploymentVersion.create({
          data: {
            deploymentId: deployment.id,
            version: nextVersion,
            originalFilename,
            uploadPath: permArchivePath,
            previewPath: permPreviewDir,
            mainHtmlFile: mainHtmlCheck.normalized,
            fileCount: Number(body.fileCount) || 0,
            totalBytes: Number(body.totalBytes) || 0,
            checksum: body.checksum ? String(body.checksum) : null,
            status: 'QUEUED',
            notes: body.notes ? String(body.notes) : `Updated archive (${originalFilename})`,
          },
        }),
        prisma.productDeployment.update({
          where: { id: deployment.id },
          data: {
            currentVersion: nextVersion,
            originalFilename,
            uploadArchivePath: permArchivePath,
            previewPath: permPreviewDir,
            mainHtmlFile: mainHtmlCheck.normalized,
            detectedHtmlFiles: JSON.stringify(detectedHtmlFiles),
            fileCount: Number(body.fileCount) || 0,
            totalBytes: Number(body.totalBytes) || 0,
          },
        }),
      ]);

      await addDeploymentLog(deployment.id, {
        version: nextVersion,
        level: 'INFO',
        step: 'VERSION',
        message: `Uploaded new archive version v${nextVersion} (${originalFilename}) by ${auth.user.email}`,
      });

      const job = await enqueueDeploymentJob(deployment.id, nextVersion, 'REDEPLOY');
      return NextResponse.json({ success: true, version: nextVersion, job }, { status: 202 });
    }

    // Case 2: Redeploy or rollback to a specific existing version
    const targetVersion = body.version ? Number(body.version) : deployment.currentVersion;
    const versionRecord = deployment.versions.find((v) => v.version === targetVersion);
    if (!versionRecord) {
      return NextResponse.json({ error: `Version v${targetVersion} not found.` }, { status: 404 });
    }

    const jobType = body.action === 'RETRY_SSL'
      ? 'RETRY_SSL'
      : body.action === 'RETRY_DNS'
        ? 'RETRY_DNS'
        : targetVersion !== deployment.currentVersion
          ? 'ROLLBACK'
          : 'REDEPLOY';

    if (targetVersion !== deployment.currentVersion) {
      await prisma.productDeployment.update({
        where: { id: deployment.id },
        data: {
          currentVersion: targetVersion,
          mainHtmlFile: versionRecord.mainHtmlFile,
          uploadArchivePath: versionRecord.uploadPath,
          previewPath: versionRecord.previewPath || deployment.previewPath,
        },
      });
    }

    const job = await enqueueDeploymentJob(deployment.id, targetVersion, jobType);
    return NextResponse.json({ success: true, version: targetVersion, job }, { status: 202 });
  } catch (err) {
    console.error('[ProductDeployment Redeploy POST] Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to enqueue redeploy job' },
      { status: 500 }
    );
  }
}
