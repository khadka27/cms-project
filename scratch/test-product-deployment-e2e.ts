import 'dotenv/config';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import prisma from '../lib/db';
import {
  sanitizeSlug,
  validateSlug,
  validateSubdomainLabel,
  signPreviewToken,
  verifyPreviewToken,
  normalizeArchiveEntryPath,
  validateStaticAssetFilename,
} from '../lib/product-deployment/validation';
import { processUploadedZipBuffer } from '../lib/product-deployment/upload';
import { enqueueDeploymentJob, executeDeploymentJob } from '../lib/product-deployment/deployment';
import { syncDeploymentToProduct } from '../lib/product-deployment/product-sync';
import { getDeploymentRuntimeConfig } from '../lib/product-deployment/config';
import { removeNginxConfig } from '../lib/product-deployment/nginx';
import {
  deleteManagedCloudflareDnsRecord,
  ensureCloudflareDnsForSubdomain,
  getCloudflareEnvStatus,
} from '../lib/product-deployment/cloudflare';

async function run() {
  console.log('=== E2E TEST: PRODUCT HTML DEPLOYMENT SYSTEM ===');

  // 1. Validation & Security Unit Assertions
  console.log('1. Testing slug, subdomain, path traversal, and HMAC preview token security...');
  assert.equal(sanitizeSlug('Magnesio Quelado Pro!'), 'magnesio-quelado-pro');
  assert.equal(validateSlug('magnesio-pro').valid, true);
  assert.equal(validateSlug('admin').valid, false);
  assert.equal(validateSubdomainLabel('www').valid, false);
  assert.equal(validateSubdomainLabel('keto-plus-2026').valid, true);

  // ZIP Slip & dangerous file assertions
  assert.equal(normalizeArchiveEntryPath('../../etc/passwd'), null);
  assert.equal(normalizeArchiveEntryPath('/etc/shadow'), null);
  assert.equal(validateStaticAssetFilename('shell.php').valid, false);
  assert.equal(validateStaticAssetFilename('exploit.sh').valid, false);
  assert.equal(validateStaticAssetFilename('css/main.css').valid, true);
  assert.equal(validateStaticAssetFilename('images/hero.webp').valid, true);

  // Preview HMAC token assertions
  const { token, exp } = signPreviewToken('dep_test_1', 1, 600);
  assert.equal(verifyPreviewToken('dep_test_1', 1, token, exp), true);
  assert.equal(verifyPreviewToken('dep_test_2', 1, token, exp), false);
  assert.equal(verifyPreviewToken('dep_test_1', 2, token, exp), false);
  assert.equal(verifyPreviewToken('dep_test_1', 1, token, 100), false);

  // 2. Build a real sample ZIP archive containing HTML/CSS/JS/images
  console.log('2. Creating sample product HTML ZIP package...');
  const tmpSiteDir = '/tmp/nr-e2e-sample-product';
  const tmpZipPath = '/tmp/nr-e2e-sample-product.zip';
  await fsp.rm(tmpSiteDir, { recursive: true, force: true });
  await fsp.rm(tmpZipPath, { force: true });
  await fsp.mkdir(path.join(tmpSiteDir, 'css'), { recursive: true });
  await fsp.mkdir(path.join(tmpSiteDir, 'js'), { recursive: true });
  await fsp.mkdir(path.join(tmpSiteDir, 'images'), { recursive: true });

  await fsp.writeFile(
    path.join(tmpSiteDir, 'index.html'),
    '<!doctype html><html><head><title>E2E Product</title><link rel="stylesheet" href="css/style.css"></head><body><h1>E2E Product</h1><script src="js/app.js"></script></body></html>'
  );
  await fsp.writeFile(path.join(tmpSiteDir, 'landing.html'), '<!doctype html><html><body>Alt Landing</body></html>');
  await fsp.writeFile(path.join(tmpSiteDir, 'css/style.css'), 'body { font-family: sans-serif; }');
  await fsp.writeFile(path.join(tmpSiteDir, 'js/app.js'), 'console.log("loaded");');
  await fsp.writeFile(path.join(tmpSiteDir, 'images/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');

  execFileSync('zip', ['-r', tmpZipPath, '.'], { cwd: tmpSiteDir });
  const zipBuffer = await fsp.readFile(tmpZipPath);

  // 3. Test Upload Processing
  console.log('3. Testing ZIP upload validation & extraction outside public/...');
  const processed = await processUploadedZipBuffer(zipBuffer, 'e2e-product.zip');
  assert.ok(!processed.previewPath.includes(`${path.sep}public${path.sep}`), 'Preview must live outside public/');
  assert.equal(processed.summary.recommendedMainHtml, 'index.html');
  assert.equal(processed.summary.fileCount, 5);
  assert.deepEqual(processed.summary.detectedHtmlFiles.sort(), ['index.html', 'landing.html']);

  // Also test rejecting malicious ZIP containing a .php file
  const maliciousDir = '/tmp/nr-e2e-malicious';
  const maliciousZip = '/tmp/nr-e2e-malicious.zip';
  await fsp.rm(maliciousDir, { recursive: true, force: true });
  await fsp.mkdir(maliciousDir, { recursive: true });
  await fsp.writeFile(path.join(maliciousDir, 'index.html'), '<h1>hi</h1>');
  await fsp.writeFile(path.join(maliciousDir, 'backdoor.php'), '<?php system($_GET["c"]); ?>');
  execFileSync('zip', ['-r', maliciousZip, '.'], { cwd: maliciousDir });
  const malBuffer = await fsp.readFile(maliciousZip);
  let rejectedMalicious = false;
  try {
    await processUploadedZipBuffer(malBuffer, 'malicious.zip');
  } catch {
    rejectedMalicious = true;
  }
  assert.equal(rejectedMalicious, true, 'Malicious .php file in ZIP must be rejected');

  // 4. Create Deployment + Enqueue + Run Worker Logic
  console.log('4. Creating DB deployment, syncing to Product catalog, and running deployment pipeline...');
  const testSlug = `e2e-test-prod-${Date.now()}`;
  const cfg = await getDeploymentRuntimeConfig();
  const fullSubdomain = `${testSlug}.${cfg.baseDomain}`;

  const created = await prisma.productDeployment.create({
    data: {
      title: 'E2E Test Product Site',
      slug: testSlug,
      subdomain: fullSubdomain,
      originalFilename: processed.originalFilename,
      uploadArchivePath: processed.uploadArchivePath,
      previewPath: processed.previewPath,
      deploymentPath: path.join(cfg.localLiveRoot, testSlug),
      mainHtmlFile: 'index.html',
      detectedHtmlFiles: JSON.stringify(processed.summary.detectedHtmlFiles),
      fileCount: processed.summary.fileCount,
      totalBytes: processed.summary.totalBytes,
      deploymentUrl: `https://${fullSubdomain}`,
      status: 'DRAFT',
      sslStatus: 'NONE',
      currentVersion: 1,
      price: 39.9,
      shortDescription: 'E2E automated deployment test product',
      listInProducts: true,
    },
  });

  await prisma.productDeploymentVersion.create({
    data: {
      deploymentId: created.id,
      version: 1,
      originalFilename: processed.originalFilename,
      uploadPath: processed.uploadArchivePath,
      previewPath: processed.previewPath,
      mainHtmlFile: 'index.html',
      fileCount: processed.summary.fileCount,
      totalBytes: processed.summary.totalBytes,
      checksum: processed.summary.checksum,
      status: 'DRAFT',
    },
  });

  const job = await enqueueDeploymentJob(created.id, 1, 'DEPLOY');
  await prisma.productDeploymentJob.update({
    where: { id: job.id },
    data: { status: 'PROCESSING', attempts: 1, startedAt: new Date() },
  });
  await executeDeploymentJob(job.id);

  // 5. Verify Deployed State, Nginx Config, Logs, and Catalog Sync
  console.log('5. Verifying deployed status, Nginx server block, logs, and /products listing...');
  const verified = await prisma.productDeployment.findUnique({
    where: { id: created.id },
    include: { logs: true, product: true, jobs: true },
  });

  assert.ok(verified);
  assert.equal(verified.status, 'DEPLOYED');
  assert.equal(verified.sslStatus, 'ACTIVE');
  assert.equal(verified.dnsStatus, 'WILDCARD');
  assert.equal(verified.cloudflareManaged, false);
  assert.ok(verified.logs.length >= 6);
  assert.ok(verified.product, 'Deployment must be synced to Product table');
  assert.equal(verified.product.status, 'PUBLISHED');
  assert.equal(verified.product.buyNowLink, `https://${fullSubdomain}`);

  const nginxConfPath = path.join(cfg.localNginxRoot, `nr-product-${testSlug}.conf`);
  const nginxConf = await fsp.readFile(nginxConfPath, 'utf8');
  assert.ok(nginxConf.includes(`server_name ${fullSubdomain};`));

  const liveIndex = path.join(verified.deploymentPath, 'index.html');
  assert.equal(fs.existsSync(liveIndex), true);

  // 5b. Cloudflare API Idempotency, Retry & Unmanaged Record Ownership Safety Tests
  console.log('5b. Testing Cloudflare API idempotency, retries, and unmanaged record protection...');
  const cfStatus = getCloudflareEnvStatus();
  assert.equal('apiToken' in cfStatus, false, 'Env status must never leak raw token');

  const delUnmanaged = await deleteManagedCloudflareDnsRecord({
    recordId: 'ext_rec_999',
    cloudflareManaged: false,
    subdomain: fullSubdomain,
  });
  assert.equal(delUnmanaged.deleted, false, 'Must NEVER delete unmanaged DNS records');

  // Mock Cloudflare API calls cleanly to test create, retry, and unmanaged detection
  const origFetch = globalThis.fetch;
  const origToken = process.env.CLOUDFLARE_API_TOKEN;
  const origZone = process.env.CLOUDFLARE_ZONE_ID;
  const origIp = process.env.DEPLOYMENT_SERVER_IP;
  process.env.CLOUDFLARE_API_TOKEN = 'test_cf_token';
  process.env.CLOUDFLARE_ZONE_ID = 'zone_123';
  process.env.DEPLOYMENT_SERVER_IP = '203.0.113.10';

  let postAttempts = 0;
  let deleteCalls = 0;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const method = (init?.method || 'GET').toUpperCase();
    if (method === 'GET' && u.includes('name=existing.nutritionalreviews.org')) {
      return new Response(JSON.stringify({
        success: true,
        result: [{ id: 'cf_existing_1', type: 'A', name: 'existing.nutritionalreviews.org', content: '203.0.113.10', proxied: true, ttl: 1 }],
      }), { status: 200 });
    }
    if (method === 'GET' && u.includes('dns_records?name=')) {
      return new Response(JSON.stringify({ success: true, result: [] }), { status: 200 });
    }
    if (method === 'POST' && u.endsWith('/dns_records')) {
      postAttempts += 1;
      if (postAttempts === 1) {
        return new Response(JSON.stringify({ success: false, errors: [{ code: 1000, message: 'Rate limited' }] }), { status: 429 });
      }
      return new Response(JSON.stringify({
        success: true,
        result: { id: 'cf_managed_1', type: 'A', name: `api-test.${cfg.baseDomain}`, content: '203.0.113.10', proxied: true, ttl: 1 },
      }), { status: 200 });
    }
    if (method === 'DELETE' && u.endsWith('/cf_managed_1')) {
      deleteCalls += 1;
      return new Response(JSON.stringify({ success: true, result: { id: 'cf_managed_1' } }), { status: 200 });
    }
    return new Response(JSON.stringify({ success: false, errors: [{ code: 404, message: 'Not found' }] }), { status: 404 });
  }) as typeof fetch;

  try {
    // Pre-existing external record should NOT become cloudflareManaged=true
    const existingRes = await ensureCloudflareDnsForSubdomain({
      cfg: { ...cfg, dnsMode: 'CLOUDFLARE_API' },
      subdomain: `existing.${cfg.baseDomain}`,
    });
    assert.equal(existingRes.dnsStatus, 'ACTIVE');
    assert.equal(existingRes.cloudflareRecordId, 'cf_existing_1');
    assert.equal(existingRes.cloudflareManaged, false);

    // New record should retry on 429 and become cloudflareManaged=true
    const createdCfRes = await ensureCloudflareDnsForSubdomain({
      cfg: { ...cfg, dnsMode: 'CLOUDFLARE_API' },
      subdomain: `api-test.${cfg.baseDomain}`,
    });
    assert.equal(postAttempts, 2);
    assert.equal(createdCfRes.dnsStatus, 'ACTIVE');
    assert.equal(createdCfRes.cloudflareRecordId, 'cf_managed_1');
    assert.equal(createdCfRes.cloudflareManaged, true);

    // Deleting managed record should invoke Cloudflare DELETE
    const delManaged = await deleteManagedCloudflareDnsRecord({
      recordId: 'cf_managed_1',
      cloudflareManaged: true,
      subdomain: `api-test.${cfg.baseDomain}`,
    });
    assert.equal(delManaged.deleted, true);
    assert.equal(deleteCalls, 1);
  } finally {
    globalThis.fetch = origFetch;
    if (origToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN; else process.env.CLOUDFLARE_API_TOKEN = origToken;
    if (origZone === undefined) delete process.env.CLOUDFLARE_ZONE_ID; else process.env.CLOUDFLARE_ZONE_ID = origZone;
    if (origIp === undefined) delete process.env.DEPLOYMENT_SERVER_IP; else process.env.DEPLOYMENT_SERVER_IP = origIp;
  }

  // 6. Cleanup test artifacts & test DB records cleanly
  console.log('6. Cleaning up test database records and filesystem artifacts...');
  await removeNginxConfig(cfg, testSlug);
  await fsp.rm(verified.deploymentPath, { recursive: true, force: true });
  await fsp.rm(`${verified.deploymentPath}.backup`, { recursive: true, force: true });
  await fsp.rm(path.dirname(processed.uploadArchivePath), { recursive: true, force: true });
  await fsp.rm(processed.previewPath, { recursive: true, force: true });
  await fsp.rm(tmpSiteDir, { recursive: true, force: true });
  await fsp.rm(tmpZipPath, { force: true });
  await fsp.rm(maliciousDir, { recursive: true, force: true });
  await fsp.rm(maliciousZip, { force: true });

  const prodId = verified.productId;
  await prisma.productDeployment.delete({ where: { id: created.id } });
  if (prodId) {
    await prisma.product.delete({ where: { id: prodId } });
  }
  await syncDeploymentToProduct(created.id).catch(() => {});

  console.log('=== ALL E2E ASSERTIONS PASSED SUCCESSFULLY ===');
  await prisma.$disconnect();
}

run().catch(async (err) => {
  console.error('E2E TEST FAILED:', err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
