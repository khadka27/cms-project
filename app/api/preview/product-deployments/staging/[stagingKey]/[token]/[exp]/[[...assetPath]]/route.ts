import { NextRequest, NextResponse } from 'next/server';
import fsp from 'fs/promises';
import path from 'path';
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
      stagingKey: string;
      token: string;
      exp: string;
      assetPath?: string[];
    }>;
  }
) {
  try {
    const { stagingKey, token, exp, assetPath } = await params;
    if (!/^stg_[a-zA-Z0-9_]+$/.test(stagingKey)) {
      return new NextResponse('Invalid staging key', { status: 400 });
    }
    if (!verifyPreviewToken(`staging:${stagingKey}`, 1, token, exp)) {
      return new NextResponse('Invalid or expired staging preview token', { status: 403 });
    }

    const cfg = await getDeploymentRuntimeConfig();
    const rootDir = assertPathWithinRoot(path.join('previews', stagingKey), cfg.storageRoot);

    const rawRel = assetPath && assetPath.length > 0 ? assetPath.join('/') : 'index.html';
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
    console.error('[StagingPreview GET] Error:', err);
    return new NextResponse('Preview error', { status: 500 });
  }
}
