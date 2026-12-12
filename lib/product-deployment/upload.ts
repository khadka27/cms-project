import fsp from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { getDeploymentRuntimeConfig } from './config';
import { extractZipSafely, type ExtractedArchiveSummary } from './extraction';
import { assertPathWithinRoot, normalizeArchiveEntryPath, validateStaticAssetFilename } from './validation';

export interface ProcessedUploadResult {
  stagingKey: string;
  originalFilename: string;
  uploadArchivePath: string;
  previewPath: string;
  summary: ExtractedArchiveSummary;
}

export async function processUploadedZipBuffer(
  fileBuffer: Buffer,
  originalFilename: string,
  targetKey?: string
): Promise<ProcessedUploadResult> {
  const cfg = await getDeploymentRuntimeConfig();
  const maxZipBytes = cfg.maxZipSizeMb * 1024 * 1024;
  const maxExtractedBytes = cfg.maxExtractedSizeMb * 1024 * 1024;

  if (fileBuffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (fileBuffer.length > maxZipBytes) {
    throw new Error(`ZIP file exceeds the ${cfg.maxZipSizeMb} MB upload limit.`);
  }

  const cleanFilename = path.basename(originalFilename || 'product-site.zip').replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!cleanFilename.toLowerCase().endsWith('.zip')) {
    throw new Error('Only .zip archives are accepted.');
  }

  const stagingKey = targetKey || `stg_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const uploadsDir = assertPathWithinRoot(path.join('uploads', stagingKey), cfg.storageRoot);
  const previewPath = assertPathWithinRoot(path.join('previews', stagingKey), cfg.storageRoot);

  await fsp.mkdir(uploadsDir, { recursive: true });
  const uploadArchivePath = path.join(uploadsDir, cleanFilename);
  await fsp.writeFile(uploadArchivePath, fileBuffer, { mode: 0o640 });

  try {
    const summary = await extractZipSafely(uploadArchivePath, previewPath, {
      maxZipBytes,
      maxExtractedBytes,
      maxFileCount: cfg.maxFileCount,
    });

    return {
      stagingKey,
      originalFilename: cleanFilename,
      uploadArchivePath,
      previewPath,
      summary,
    };
  } catch (err) {
    // Clean up failed staging files
    await fsp.rm(uploadsDir, { recursive: true, force: true }).catch(() => {});
    await fsp.rm(previewPath, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

export async function saveSingleAssetToPreviewDir(
  previewDir: string,
  relativeAssetPath: string,
  content: Buffer
): Promise<{ savedPath: string; bytes: number }> {
  const normalized = normalizeArchiveEntryPath(relativeAssetPath);
  if (!normalized) {
    throw new Error('Invalid relative asset path.');
  }
  const check = validateStaticAssetFilename(normalized);
  if (!check.valid) {
    throw new Error(check.reason || 'Disallowed file type.');
  }
  if (content.length > 25 * 1024 * 1024) {
    throw new Error('Single asset file exceeds 25 MB limit.');
  }

  const dest = assertPathWithinRoot(normalized, previewDir);
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  await fsp.writeFile(dest, content, { mode: 0o644 });
  return { savedPath: normalized, bytes: content.length };
}

export async function deleteSingleAssetFromPreviewDir(previewDir: string, relativeAssetPath: string): Promise<void> {
  const normalized = normalizeArchiveEntryPath(relativeAssetPath);
  if (!normalized) {
    throw new Error('Invalid relative asset path.');
  }
  const dest = assertPathWithinRoot(normalized, previewDir);
  await fsp.rm(dest, { force: true });
}
