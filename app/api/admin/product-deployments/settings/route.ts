import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';
import { getOrCreateDeploymentSettings, getDeploymentRuntimeConfig } from '@/lib/product-deployment/config';
import { getCloudflareEnvStatus } from '@/lib/product-deployment/cloudflare';

export async function GET() {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const [settings, runtime] = await Promise.all([
      getOrCreateDeploymentSettings(),
      getDeploymentRuntimeConfig(),
    ]);
    const cf = getCloudflareEnvStatus();
    return NextResponse.json({
      settings,
      runtimeStorage: {
        storageRoot: runtime.storageRoot,
        effectiveLiveRoot: runtime.effectiveLiveRoot,
        mode: runtime.mode,
        isPersistentMount: runtime.isPersistentMount,
        persistentMountPoint: runtime.persistentMountPoint,
      },
      cloudflareEnv: {
        configured: cf.configured,
        tokenPresent: cf.tokenPresent,
        zoneIdPresent: cf.zoneIdPresent,
        domain: cf.domain,
        serverIpConfigured: cf.serverIpConfigured,
      },
    });
  } catch (err) {
    console.error('[ProductDeployment Settings GET] Error:', err);
    return NextResponse.json({ error: 'Failed to load settings' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    await getOrCreateDeploymentSettings();

    const baseDomain = String(body.baseDomain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');

    if (!baseDomain || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(baseDomain)) {
      return NextResponse.json({ error: 'Valid base domain is required (e.g. nutritionalreviews.org).' }, { status: 400 });
    }

    const deploymentRoot = String(body.deploymentRoot || '').trim();
    if (!deploymentRoot.startsWith('/')) {
      return NextResponse.json({ error: 'Deployment root must be an absolute path.' }, { status: 400 });
    }

    const sslMode = String(body.sslMode || 'WILDCARD_OR_INDIVIDUAL').toUpperCase();
    if (!['WILDCARD', 'INDIVIDUAL', 'WILDCARD_OR_INDIVIDUAL', 'DISABLED'].includes(sslMode)) {
      return NextResponse.json({ error: 'Invalid SSL mode.' }, { status: 400 });
    }

    const rawMode = String(body.deploymentMode || 'CUSTOM_NGINX_PROXY').toUpperCase();
    const deploymentMode = rawMode === 'COOLIFY_PROXY' ? 'CUSTOM_NGINX_PROXY' : rawMode;
    if (!['CUSTOM_NGINX_PROXY', 'NGINX_HOST'].includes(deploymentMode)) {
      return NextResponse.json({ error: 'Invalid deployment mode.' }, { status: 400 });
    }

    const dnsMode = String(body.dnsMode || 'WILDCARD_OR_API').toUpperCase();
    if (!['WILDCARD', 'CLOUDFLARE_API', 'WILDCARD_OR_API', 'DISABLED'].includes(dnsMode)) {
      return NextResponse.json({ error: 'Invalid Cloudflare DNS mode.' }, { status: 400 });
    }

    const updated = await prisma.productDeploymentSettings.update({
      where: { id: 'default' },
      data: {
        baseDomain,
        deploymentMode,
        deploymentRoot,
        nginxSitesAvailable: String(body.nginxSitesAvailable || '/etc/nginx/sites-available').trim(),
        nginxSitesEnabled: String(body.nginxSitesEnabled || '/etc/nginx/sites-enabled').trim(),
        certbotEmail: String(body.certbotEmail || 'reviewsnutritional@gmail.com').trim(),
        sslMode,
        wildcardCertPath: body.wildcardCertPath ? String(body.wildcardCertPath).trim() : null,
        wildcardKeyPath: body.wildcardKeyPath ? String(body.wildcardKeyPath).trim() : null,
        dnsMode,
        cloudflareProxied: body.cloudflareProxied !== undefined ? Boolean(body.cloudflareProxied) : true,
        maxZipSizeMb: Math.min(Math.max(Number(body.maxZipSizeMb) || 50, 1), 250),
        maxExtractedSizeMb: Math.min(Math.max(Number(body.maxExtractedSizeMb) || 150, 5), 1000),
        maxFileCount: Math.min(Math.max(Number(body.maxFileCount) || 1000, 10), 10000),
        autoListInProducts: body.autoListInProducts !== undefined ? Boolean(body.autoListInProducts) : true,
      },
    });

    return NextResponse.json({ success: true, settings: updated });
  } catch (err) {
    console.error('[ProductDeployment Settings PUT] Error:', err);
    return NextResponse.json({ error: 'Failed to save deployment settings' }, { status: 500 });
  }
}
