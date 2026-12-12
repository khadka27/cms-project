import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/product-deployment/auth';
import { processUploadedZipBuffer } from '@/lib/product-deployment/upload';
import { signPreviewToken } from '@/lib/product-deployment/validation';
import { getDeploymentRuntimeConfig } from '@/lib/product-deployment/config';

export async function POST(req: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ error: 'No ZIP file provided.' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const processed = await processUploadedZipBuffer(buffer, file.name);
    const cfg = await getDeploymentRuntimeConfig();
    const { token, exp } = signPreviewToken(`staging:${processed.stagingKey}`, 1, 1800);
    const previewOrigin = cfg.previewOrigin ? cfg.previewOrigin.replace(/\/$/, '') : '';
    const previewUrl = `${previewOrigin}/api/preview/product-deployments/staging/${processed.stagingKey}/${token}/${exp}/${processed.summary.recommendedMainHtml}`;

    return NextResponse.json({
      success: true,
      stagingKey: processed.stagingKey,
      originalFilename: processed.originalFilename,
      uploadArchivePath: processed.uploadArchivePath,
      previewPath: processed.previewPath,
      checksum: processed.summary.checksum,
      fileCount: processed.summary.fileCount,
      totalBytes: processed.summary.totalBytes,
      detectedHtmlFiles: processed.summary.detectedHtmlFiles,
      recommendedMainHtml: processed.summary.recommendedMainHtml,
      unwrappedTopFolder: processed.summary.unwrappedTopFolder,
      files: processed.summary.files.slice(0, 200),
      previewUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'ZIP upload validation failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
