import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';
import { listExtractedFiles } from '@/lib/product-deployment/extraction';
import {
  deleteSingleAssetFromPreviewDir,
  saveSingleAssetToPreviewDir,
} from '@/lib/product-deployment/upload';
import { addDeploymentLog } from '@/lib/product-deployment/logger';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const deployment = await prisma.productDeployment.findUnique({ where: { id } });
    if (!deployment) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const files = await listExtractedFiles(deployment.previewPath);
    return NextResponse.json({
      files,
      mainHtmlFile: deployment.mainHtmlFile,
      fileCount: files.length,
    });
  } catch (err) {
    console.error('[ProductDeployment Files GET] Error:', err);
    return NextResponse.json({ error: 'Failed to list deployment files' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const deployment = await prisma.productDeployment.findUnique({ where: { id } });
    if (!deployment) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const folder = String(formData.get('folder') || '').trim().replace(/^\/+|\/+$/g, '');
    const customPath = String(formData.get('relativePath') || '').trim();

    if (!file) {
      return NextResponse.json({ error: 'No asset file provided' }, { status: 400 });
    }

    const targetRelPath = customPath || (folder ? `${folder}/${file.name}` : file.name);
    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await saveSingleAssetToPreviewDir(deployment.previewPath, targetRelPath, buffer);

    const files = await listExtractedFiles(deployment.previewPath);
    const htmlFiles = files.filter((f) => f.isHtml).map((f) => f.path);
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0);

    await prisma.productDeployment.update({
      where: { id },
      data: {
        fileCount: files.length,
        totalBytes,
        detectedHtmlFiles: JSON.stringify(htmlFiles),
      },
    });

    await addDeploymentLog(id, {
      version: deployment.currentVersion,
      level: 'INFO',
      step: 'ASSET_UPLOAD',
      message: `Uploaded asset "${saved.savedPath}" (${saved.bytes} bytes) by ${auth.user.email}`,
    });

    return NextResponse.json({
      success: true,
      saved,
      files,
      htmlFiles,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to upload asset file' },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const deployment = await prisma.productDeployment.findUnique({ where: { id } });
    if (!deployment) {
      return NextResponse.json({ error: 'Deployment not found' }, { status: 404 });
    }

    const body = await req.json();
    const relPath = String(body.relativePath || '').trim();
    if (!relPath) {
      return NextResponse.json({ error: 'relativePath is required' }, { status: 400 });
    }
    if (relPath === deployment.mainHtmlFile) {
      return NextResponse.json(
        { error: 'Cannot delete the active main HTML entry file. Select another main HTML file first.' },
        { status: 400 }
      );
    }

    await deleteSingleAssetFromPreviewDir(deployment.previewPath, relPath);

    const files = await listExtractedFiles(deployment.previewPath);
    const htmlFiles = files.filter((f) => f.isHtml).map((f) => f.path);
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0);

    await prisma.productDeployment.update({
      where: { id },
      data: {
        fileCount: files.length,
        totalBytes,
        detectedHtmlFiles: JSON.stringify(htmlFiles),
      },
    });

    await addDeploymentLog(id, {
      version: deployment.currentVersion,
      level: 'INFO',
      step: 'ASSET_DELETE',
      message: `Deleted asset "${relPath}" by ${auth.user.email}`,
    });

    return NextResponse.json({ success: true, files, htmlFiles });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete asset' },
      { status: 400 }
    );
  }
}
