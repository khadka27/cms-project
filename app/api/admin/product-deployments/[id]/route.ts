import { NextRequest, NextResponse } from 'next/server';
import fsp from 'fs/promises';
import path from 'path';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';
import { getDeploymentRuntimeConfig } from '@/lib/product-deployment/config';
import { listExtractedFiles } from '@/lib/product-deployment/extraction';
import {
  buildFullSubdomain,
  extractSubdomainLabel,
  signPreviewToken,
  validateMainHtmlFile,
  validateSubdomainLabel,
} from '@/lib/product-deployment/validation';
import { addDeploymentLog } from '@/lib/product-deployment/logger';
import { syncDeploymentToProduct } from '@/lib/product-deployment/product-sync';
import { removeNginxConfig } from '@/lib/product-deployment/nginx';
import { deleteManagedCloudflareDnsRecord, getCloudflareEnvStatus } from '@/lib/product-deployment/cloudflare';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const deployment = await prisma.productDeployment.findUnique({
      where: { id },
      include: {
        product: true,
        versions: { orderBy: { version: 'desc' } },
        logs: { orderBy: { createdAt: 'desc' }, take: 100 },
        jobs: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });

    if (!deployment) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const cfg = await getDeploymentRuntimeConfig();
    const files = await listExtractedFiles(deployment.previewPath);
    const { token, exp } = signPreviewToken(deployment.id, deployment.currentVersion, 1800);
    const previewOrigin = cfg.previewOrigin ? cfg.previewOrigin.replace(/\/$/, '') : '';

    return NextResponse.json({
      deployment: {
        ...deployment,
        previewUrl: `${previewOrigin}/api/preview/product-deployments/${deployment.id}/${deployment.currentVersion}/${token}/${exp}/${deployment.mainHtmlFile}`,
      },
      files,
      runtime: {
        baseDomain: cfg.baseDomain,
        mode: cfg.mode,
        dnsMode: cfg.dnsMode,
        cloudflare: {
          configured: getCloudflareEnvStatus().configured,
          domain: getCloudflareEnvStatus().domain,
        },
      },
    });
  } catch (err) {
    console.error('[ProductDeployment GET] Error:', err);
    return NextResponse.json({ error: 'Failed to load deployment details' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const body = await req.json();

    const existing = await prisma.productDeployment.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const cfg = await getDeploymentRuntimeConfig();
    const updateData: Record<string, unknown> = {};

    if (body.title !== undefined) {
      const title = String(body.title).trim();
      if (title.length < 2) {
        return NextResponse.json({ error: 'Title must be at least 2 characters.' }, { status: 400 });
      }
      updateData.title = title;
    }

    if (body.mainHtmlFile !== undefined) {
      const files = await listExtractedFiles(existing.previewPath);
      const htmlList = files.filter((f) => f.isHtml).map((f) => f.path);
      const check = validateMainHtmlFile(String(body.mainHtmlFile), htmlList);
      if (!check.valid) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      updateData.mainHtmlFile = check.normalized;
      await prisma.productDeploymentVersion.updateMany({
        where: { deploymentId: id, version: existing.currentVersion },
        data: { mainHtmlFile: check.normalized },
      });
    }

    if (body.subdomain !== undefined) {
      const label = extractSubdomainLabel(String(body.subdomain), cfg.baseDomain);
      const subCheck = validateSubdomainLabel(label);
      if (!subCheck.valid) {
        return NextResponse.json({ error: subCheck.error }, { status: 400 });
      }
      const nextSubdomain = buildFullSubdomain(label, cfg.baseDomain);
      if (nextSubdomain !== existing.subdomain) {
        const conflict = await prisma.productDeployment.findUnique({
          where: { subdomain: nextSubdomain },
        });
        if (conflict) {
          return NextResponse.json({ error: `Subdomain "${nextSubdomain}" is already taken.` }, { status: 409 });
        }
        updateData.subdomain = nextSubdomain;
        updateData.deploymentUrl = `https://${nextSubdomain}`;
      }
    }

    if (body.price !== undefined) updateData.price = Number(body.price) || 0;
    if (body.shortDescription !== undefined) updateData.shortDescription = body.shortDescription ? String(body.shortDescription).trim() : null;
    if (body.coverImage !== undefined) updateData.coverImage = body.coverImage ? String(body.coverImage).trim() : null;
    if (body.listInProducts !== undefined) updateData.listInProducts = Boolean(body.listInProducts);
    if (body.subcategoryId !== undefined) updateData.subcategoryId = body.subcategoryId ? String(body.subcategoryId) : null;

    const updated = await prisma.productDeployment.update({
      where: { id },
      data: updateData,
      include: { product: true },
    });

    await addDeploymentLog(id, {
      version: updated.currentVersion,
      level: 'INFO',
      step: 'UPDATE',
      message: `Updated deployment configuration by ${auth.user.email}`,
      details: Object.keys(updateData),
    });

    await syncDeploymentToProduct(id);

    return NextResponse.json({ deployment: updated });
  } catch (err) {
    console.error('[ProductDeployment PATCH] Error:', err);
    return NextResponse.json({ error: 'Failed to update deployment' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const existing = await prisma.productDeployment.findUnique({
      where: { id },
      include: { product: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const cfg = await getDeploymentRuntimeConfig();

    // Remove managed Cloudflare DNS record ONLY if created/managed by this app
    await deleteManagedCloudflareDnsRecord({
      recordId: existing.cloudflareRecordId,
      cloudflareManaged: existing.cloudflareManaged,
      subdomain: existing.subdomain,
    }).catch(() => {});

    // Remove Nginx config and deployed/stored files safely
    await removeNginxConfig(cfg, existing.slug).catch(() => {});
    const rootBase = cfg.effectiveLiveRoot;
    await fsp.rm(path.join(rootBase, existing.slug), { recursive: true, force: true }).catch(() => {});
    await fsp.rm(path.join(rootBase, `${existing.slug}.backup`), { recursive: true, force: true }).catch(() => {});
    await fsp.rm(path.join(cfg.storageRoot, 'uploads', existing.id), { recursive: true, force: true }).catch(() => {});
    await fsp.rm(path.join(cfg.storageRoot, 'previews', existing.id), { recursive: true, force: true }).catch(() => {});

    const linkedProductId = existing.productId;
    await prisma.productDeployment.delete({ where: { id } });

    if (linkedProductId) {
      await prisma.product.delete({ where: { id: linkedProductId } }).catch(() => {});
    }

    try {
      const { revalidatePath } = await import('next/cache');
      revalidatePath('/products');
      revalidatePath('/');
      revalidatePath('/sitemap.xml');
    } catch {
      // ignore if outside request cache
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[ProductDeployment DELETE] Error:', err);
    return NextResponse.json({ error: 'Failed to delete deployment' }, { status: 500 });
  }
}
