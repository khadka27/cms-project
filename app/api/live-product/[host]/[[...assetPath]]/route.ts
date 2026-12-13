import { NextRequest, NextResponse } from 'next/server';
import fsp from 'fs/promises';
import path from 'path';
import prisma from '@/lib/db';
import { ensurePersistentLiveDirectory } from '@/lib/product-deployment/deployment';
import {
  assertPathWithinRoot,
  getMimeType,
  normalizeArchiveEntryPath,
  validateStaticAssetFilename,
} from '@/lib/product-deployment/validation';

/**
 * Serves live static HTML product websites for wildcard subdomains
 * routed through Coolify / reverse proxy via proxy.ts host rewriting.
 */
export async function GET(
  _req: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      host: string;
      assetPath?: string[];
    }>;
  }
) {
  try {
    const { host, assetPath } = await params;
    const cleanHost = decodeURIComponent(host || '').split(':')[0].trim().toLowerCase();
    if (!cleanHost || !/^[a-z0-9.-]+$/.test(cleanHost)) {
      return new NextResponse('Invalid subdomain host', { status: 400 });
    }

    const deployment = await prisma.productDeployment.findUnique({
      where: { subdomain: cleanHost },
    });

    if (!deployment || deployment.status !== 'DEPLOYED') {
      return new NextResponse('Product site not found or not currently deployed.', { status: 404 });
    }

    // Resolve root directory (prefer persistent deploymentPath; auto-restore from storageRoot on container redeploy)
    let activeRoot = deployment.deploymentPath;
    let hasMainHtml = false;
    try {
      await fsp.access(path.join(/*turbopackIgnore: true*/ activeRoot, deployment.mainHtmlFile));
      hasMainHtml = true;
    } catch {
      hasMainHtml = false;
    }

    if (!hasMainHtml) {
      const restored = await ensurePersistentLiveDirectory(deployment);
      if (restored) {
        activeRoot = restored;
      } else {
        activeRoot = deployment.previewPath;
      }
    }

    const rawRel = assetPath && assetPath.length > 0 ? assetPath.join('/') : deployment.mainHtmlFile;
    const normalizedRel = normalizeArchiveEntryPath(rawRel);
    if (!normalizedRel) {
      return new NextResponse('Invalid path', { status: 400 });
    }

    const assetCheck = validateStaticAssetFilename(normalizedRel);
    if (!assetCheck.valid) {
      return new NextResponse('Forbidden asset type', { status: 403 });
    }

    let fullPath = assertPathWithinRoot(normalizedRel, activeRoot);
    let stat = await fsp.lstat(fullPath).catch(() => null);

    // Directory index or SPA-friendly fallback to mainHtmlFile for clean subpaths without extension
    if (!stat || stat.isDirectory() || stat.isSymbolicLink()) {
      if (stat?.isDirectory()) {
        const dirIndex = assertPathWithinRoot(`${normalizedRel}/index.html`, activeRoot);
        const dirStat = await fsp.lstat(dirIndex).catch(() => null);
        if (dirStat?.isFile() && !dirStat.isSymbolicLink()) {
          fullPath = dirIndex;
          stat = dirStat;
        }
      }
      if ((!stat || !stat.isFile()) && !path.extname(normalizedRel)) {
        fullPath = assertPathWithinRoot(deployment.mainHtmlFile, activeRoot);
        stat = await fsp.lstat(fullPath).catch(() => null);
      }
    }

    if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
      return new NextResponse('Not Found', { status: 404 });
    }

    const fileBuffer = await fsp.readFile(fullPath);
    const mime = getMimeType(fullPath);
    const isHtml = /\.(html|htm)$/i.test(fullPath);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Cache-Control': isHtml ? 'public, max-age=60, must-revalidate' : 'public, max-age=604800',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    });
  } catch (err) {
    console.error('[LiveProductSite GET] Error:', err);
    return new NextResponse('Internal server error', { status: 500 });
  }
}
