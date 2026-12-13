import { NextRequest, NextResponse } from 'next/server';
import fsp from 'fs/promises';
import path from 'path';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';
import { getDeploymentRuntimeConfig } from '@/lib/product-deployment/config';
import {
  assertPathWithinRoot,
  buildFullSubdomain,
  extractSubdomainLabel,
  sanitizeSlug,
  signPreviewToken,
  validateMainHtmlFile,
  validateSlug,
  validateSubdomainLabel,
} from '@/lib/product-deployment/validation';
import { enqueueDeploymentJob } from '@/lib/product-deployment/deployment';
import { addDeploymentLog } from '@/lib/product-deployment/logger';
import { syncDeploymentToProduct } from '@/lib/product-deployment/product-sync';
import { getCloudflareEnvStatus } from '@/lib/product-deployment/cloudflare';

export async function GET(req: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim();
    const status = (searchParams.get('status') || '').trim().toUpperCase();

    const where: Record<string, unknown> = {};
    if (status && status !== 'ALL') {
      where.status = status;
    }
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
        { subdomain: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [deployments, cfg] = await Promise.all([
      prisma.productDeployment.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        include: {
          product: { select: { id: true, slug: true, status: true, name: true } },
          _count: { select: { versions: true, logs: true } },
          jobs: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
      getDeploymentRuntimeConfig(),
    ]);

    const previewOrigin = cfg.previewOrigin ? cfg.previewOrigin.replace(/\/$/, '') : '';
    const enriched = deployments.map((d) => {
      const { token, exp } = signPreviewToken(d.id, d.currentVersion, 1800);
      return {
        ...d,
        previewUrl: `${previewOrigin}/api/preview/product-deployments/${d.id}/${d.currentVersion}/${token}/${exp}/${d.mainHtmlFile}`,
      };
    });

    return NextResponse.json({
      deployments: enriched,
      settings: {
        baseDomain: cfg.baseDomain,
        deploymentRoot: cfg.effectiveLiveRoot,
        configuredDeploymentRoot: cfg.deploymentRoot,
        storageRoot: cfg.storageRoot,
        isPersistentMount: cfg.isPersistentMount,
        persistentMountPoint: cfg.persistentMountPoint,
        mode: cfg.mode,
        sslMode: cfg.sslMode,
        dnsMode: cfg.dnsMode,
        cloudflareConfigured: getCloudflareEnvStatus().configured,
        autoListInProducts: cfg.autoListInProducts,
      },
    });
  } catch (err) {
    console.error('[ProductDeployments GET] Error:', err);
    return NextResponse.json({ error: 'Failed to load product deployments' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const cfg = await getDeploymentRuntimeConfig();

    const title = String(body.title || '').trim();
    if (!title || title.length < 2) {
      return NextResponse.json({ error: 'Product title is required.' }, { status: 400 });
    }

    const slug = sanitizeSlug(body.slug || title);
    const slugCheck = validateSlug(slug);
    if (!slugCheck.valid) {
      return NextResponse.json({ error: slugCheck.error }, { status: 400 });
    }

    const subLabel = extractSubdomainLabel(body.subdomain || slug, cfg.baseDomain);
    const subCheck = validateSubdomainLabel(subLabel);
    if (!subCheck.valid) {
      return NextResponse.json({ error: subCheck.error }, { status: 400 });
    }
    const fullSubdomain = buildFullSubdomain(subLabel, cfg.baseDomain);

    // Prevent duplicate slug or subdomain
    const duplicate = await prisma.productDeployment.findFirst({
      where: { OR: [{ slug }, { subdomain: fullSubdomain }] },
      select: { slug: true, subdomain: true },
    });
    if (duplicate) {
      return NextResponse.json(
        {
          error:
            duplicate.slug === slug
              ? `A deployment with slug "${slug}" already exists.`
              : `Subdomain "${fullSubdomain}" is already in use.`,
        },
        { status: 409 }
      );
    }

    const stagingKey = String(body.stagingKey || '').trim();
    if (!stagingKey || !/^stg_[a-zA-Z0-9_]+$/.test(stagingKey)) {
      return NextResponse.json({ error: 'Valid uploaded staging archive is required.' }, { status: 400 });
    }

    const stgUploadDir = assertPathWithinRoot(path.join('uploads', stagingKey), cfg.storageRoot);
    const stgPreviewDir = assertPathWithinRoot(path.join('previews', stagingKey), cfg.storageRoot);

    const detectedHtmlFiles: string[] = Array.isArray(body.detectedHtmlFiles)
      ? body.detectedHtmlFiles.map(String)
      : ['index.html'];

    const mainHtmlCheck = validateMainHtmlFile(
      String(body.mainHtmlFile || 'index.html'),
      detectedHtmlFiles
    );
    if (!mainHtmlCheck.valid) {
      return NextResponse.json({ error: mainHtmlCheck.error }, { status: 400 });
    }

    const originalFilename = path.basename(String(body.originalFilename || 'product.zip'));
    const stgArchivePath = path.join(stgUploadDir, originalFilename);
    try {
      await fsp.access(stgArchivePath);
      await fsp.access(path.join(stgPreviewDir, mainHtmlCheck.normalized));
    } catch {
      return NextResponse.json(
        { error: 'Uploaded staging files expired or are missing. Please re-upload the ZIP archive.' },
        { status: 400 }
      );
    }

    const deploymentPath = path.join(cfg.effectiveLiveRoot, slug);
    const deploymentUrl = `https://${fullSubdomain}`;

    // Create DB record first to get persistent CUID
    const created = await prisma.productDeployment.create({
      data: {
        title,
        slug,
        subdomain: fullSubdomain,
        originalFilename,
        uploadArchivePath: stgArchivePath,
        previewPath: stgPreviewDir,
        deploymentPath,
        mainHtmlFile: mainHtmlCheck.normalized,
        detectedHtmlFiles: JSON.stringify(detectedHtmlFiles),
        fileCount: Number(body.fileCount) || 0,
        totalBytes: Number(body.totalBytes) || 0,
        deploymentUrl,
        status: 'DRAFT',
        sslStatus: 'NONE',
        currentVersion: 1,
        price: Number.isFinite(Number(body.price)) ? Number(body.price) : 0,
        shortDescription: body.shortDescription ? String(body.shortDescription).trim() : null,
        coverImage: body.coverImage ? String(body.coverImage).trim() : null,
        listInProducts: body.listInProducts !== undefined ? Boolean(body.listInProducts) : cfg.autoListInProducts,
        subcategoryId: body.subcategoryId ? String(body.subcategoryId) : null,
      },
    });

    // Move staging directories into permanent deployment version directories outside public/
    const permUploadDir = assertPathWithinRoot(path.join('uploads', created.id, 'v1'), cfg.storageRoot);
    const permPreviewDir = assertPathWithinRoot(path.join('previews', created.id, 'v1'), cfg.storageRoot);
    await fsp.mkdir(path.dirname(permUploadDir), { recursive: true });
    await fsp.mkdir(path.dirname(permPreviewDir), { recursive: true });
    await fsp.rename(stgUploadDir, permUploadDir);
    await fsp.rename(stgPreviewDir, permPreviewDir);

    const permArchivePath = path.join(permUploadDir, originalFilename);

    await prisma.$transaction([
      prisma.productDeployment.update({
        where: { id: created.id },
        data: {
          uploadArchivePath: permArchivePath,
          previewPath: permPreviewDir,
        },
      }),
      prisma.productDeploymentVersion.create({
        data: {
          deploymentId: created.id,
          version: 1,
          originalFilename,
          uploadPath: permArchivePath,
          previewPath: permPreviewDir,
          mainHtmlFile: mainHtmlCheck.normalized,
          fileCount: Number(body.fileCount) || 0,
          totalBytes: Number(body.totalBytes) || 0,
          checksum: body.checksum ? String(body.checksum) : null,
          status: 'DRAFT',
          notes: 'Initial upload',
        },
      }),
    ]);

    await addDeploymentLog(created.id, {
      version: 1,
      level: 'INFO',
      step: 'CREATED',
      message: `Created product deployment "${title}" (${fullSubdomain}) by ${auth.user.email}`,
    });

    // Sync into Products catalog (as DRAFT until deployed, or published when live)
    await syncDeploymentToProduct(created.id);

    if (body.deployNow) {
      await enqueueDeploymentJob(created.id, 1, 'DEPLOY');
    }

    const finalRecord = await prisma.productDeployment.findUnique({
      where: { id: created.id },
      include: { product: true, versions: true },
    });

    return NextResponse.json({ deployment: finalRecord }, { status: 201 });
  } catch (err) {
    console.error('[ProductDeployments POST] Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create deployment' },
      { status: 500 }
    );
  }
}
