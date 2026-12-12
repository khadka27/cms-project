import { NextRequest, NextResponse } from 'next/server';
import fsp from 'fs/promises';
import path from 'path';
import prisma from '@/lib/db';
import { getDeploymentRuntimeConfig } from '@/lib/product-deployment/config';
import {
  assertPathWithinRoot,
  getMimeType,
  normalizeArchiveEntryPath,
  validateStaticAssetFilename,
  verifyPreviewToken,
} from '@/lib/product-deployment/validation';

export async function GET(
  _req: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      id: string;
      version: string;
      token: string;
      exp: string;
      assetPath?: string[];
    }>;
  }
) {
  try {
    const { id, version: verStr, token, exp, assetPath } = await params;
    const version = Number.parseInt(verStr, 10);
    if (!Number.isFinite(version) || !verifyPreviewToken(id, version, token, exp)) {
      return new NextResponse('Invalid or expired preview token', { status: 403 });
    }

    const deployment = await prisma.productDeployment.findUnique({
      where: { id },
      include: {
        versions: { where: { version }, take: 1 },
      },
    });
    if (!deployment) {
      return new NextResponse('Deployment not found', { status: 404 });
    }

    const cfg = await getDeploymentRuntimeConfig();
    const versionRec = deployment.versions[0];
    const rootDir =
      versionRec?.previewPath ||
      (version === deployment.currentVersion
        ? deployment.previewPath
        : assertPathWithinRoot(path.join('previews', id, `v${version}`), cfg.storageRoot));

    const rawRel = assetPath && assetPath.length > 0 ? assetPath.join('/') : deployment.mainHtmlFile;
    const normalizedRel = normalizeArchiveEntryPath(rawRel);
    if (!normalizedRel) {
      return new NextResponse('Invalid asset path', { status: 400 });
    }

    const assetCheck = validateStaticAssetFilename(normalizedRel);
    if (!assetCheck.valid) {
      return new NextResponse('Disallowed asset type', { status: 403 });
    }

    const fullPath = assertPathWithinRoot(normalizedRel, rootDir);
    const stat = await fsp.lstat(fullPath).catch(() => null);
    if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
      return new NextResponse('Asset not found', { status: 404 });
    }

    const fileBuffer = await fsp.readFile(fullPath);
    const mime = getMimeType(fullPath);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Cache-Control': 'no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex, nofollow',
        'Content-Security-Policy':
          "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https:; img-src * data: blob:; font-src * data:;",
      },
    });
  } catch (err) {
    console.error('[IsolatedPreview GET] Error:', err);
    return new NextResponse('Preview error', { status: 500 });
  }
}
