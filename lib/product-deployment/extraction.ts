import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import yauzl from 'yauzl';
import { Transform } from 'stream';
import { pipeline } from 'stream/promises';
import {
  assertPathWithinRoot,
  isMacOsOrJunkEntry,
  normalizeArchiveEntryPath,
  validateStaticAssetFilename,
} from './validation';

export interface ExtractionLimits {
  maxZipBytes: number;
  maxExtractedBytes: number;
  maxFileCount: number;
  maxSingleFileBytes?: number;
  maxCompressionRatio?: number;
}

export interface ExtractedArchiveSummary {
  checksum: string;
  fileCount: number;
  totalBytes: number;
  detectedHtmlFiles: string[];
  recommendedMainHtml: string;
  unwrappedTopFolder: string | null;
  files: Array<{ path: string; size: number }>;
}

const DEFAULT_MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const DEFAULT_MAX_COMPRESSION_RATIO = 100;

interface InspectedEntry {
  rawFileName: string;
  cleanPath: string;
  compressedSize: number;
  uncompressedSize: number;
  isDirectory: boolean;
}

function openZip(zipPath: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, decodeStrings: true }, (err, zipfile) => {
      if (err || !zipfile) return reject(err || new Error('Failed to open ZIP archive'));
      resolve(zipfile);
    });
  });
}

function openEntryStream(zipfile: yauzl.ZipFile, entry: yauzl.Entry): Promise<NodeJS.ReadableStream> {
  return new Promise((resolve, reject) => {
    zipfile.openReadStream(entry, (err, stream) => {
      if (err || !stream) return reject(err || new Error(`Failed to read entry ${entry.fileName}`));
      resolve(stream);
    });
  });
}

export async function computeFileSha256(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

export async function inspectZipEntries(
  zipPath: string,
  limits: ExtractionLimits
): Promise<{ entries: InspectedEntry[]; unwrappedTopFolder: string | null }> {
  const stat = await fsp.stat(zipPath);
  if (stat.size <= 0) {
    throw new Error('Uploaded ZIP archive is empty.');
  }
  if (stat.size > limits.maxZipBytes) {
    throw new Error(`ZIP archive exceeds maximum allowed size (${Math.round(limits.maxZipBytes / (1024 * 1024))} MB).`);
  }

  const fd = await fsp.open(zipPath, 'r');
  try {
    const header = Buffer.alloc(4);
    await fd.read(header, 0, 4, 0);
    // PK\x03\x04 or PK\x05\x06 (empty zip)
    if (header[0] !== 0x50 || header[1] !== 0x4b || (header[2] !== 0x03 && header[2] !== 0x05)) {
      throw new Error('Invalid file signature: uploaded file is not a valid ZIP archive.');
    }
  } finally {
    await fd.close();
  }

  const maxSingle = limits.maxSingleFileBytes ?? DEFAULT_MAX_SINGLE_FILE_BYTES;
  const maxRatio = limits.maxCompressionRatio ?? DEFAULT_MAX_COMPRESSION_RATIO;

  const zipfile = await openZip(zipPath);
  const rawEntries: InspectedEntry[] = [];
  let declaredTotalBytes = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      zipfile.on('error', reject);
      zipfile.on('end', () => resolve());
      zipfile.on('entry', (entry: yauzl.Entry) => {
        try {
          if (isMacOsOrJunkEntry(entry.fileName)) {
            zipfile.readEntry();
            return;
          }

          // Check Unix file mode bits for symbolic links (S_IFLNK = 0o120000)
          const unixMode = (entry.externalFileAttributes >>> 16) & 0o170000;
          if (unixMode === 0o120000) {
            throw new Error(`Symbolic links are not permitted in archive: ${entry.fileName}`);
          }

          const isDirectory = /\/$/.test(entry.fileName);
          const cleanPath = normalizeArchiveEntryPath(entry.fileName);
          if (!cleanPath) {
            throw new Error(`Unsafe or invalid archive path blocked (ZIP Slip guard): ${entry.fileName}`);
          }

          if (!isDirectory) {
            if (entry.uncompressedSize > maxSingle) {
              throw new Error(`File "${cleanPath}" exceeds single-file limit of ${Math.round(maxSingle / (1024 * 1024))} MB.`);
            }
            if (entry.compressedSize > 0 && entry.uncompressedSize / entry.compressedSize > maxRatio) {
              throw new Error(`Suspicious compression ratio detected in "${cleanPath}" (possible ZIP bomb).`);
            }

            declaredTotalBytes += entry.uncompressedSize;
            if (declaredTotalBytes > limits.maxExtractedBytes) {
              throw new Error(
                `Archive uncompressed size exceeds limit (${Math.round(limits.maxExtractedBytes / (1024 * 1024))} MB).`
              );
            }
          }

          rawEntries.push({
            rawFileName: entry.fileName,
            cleanPath,
            compressedSize: entry.compressedSize,
            uncompressedSize: entry.uncompressedSize,
            isDirectory,
          });

          if (rawEntries.filter((e) => !e.isDirectory).length > limits.maxFileCount) {
            throw new Error(`Archive exceeds maximum file count limit (${limits.maxFileCount}).`);
          }

          zipfile.readEntry();
        } catch (err) {
          reject(err);
        }
      });

      zipfile.readEntry();
    });
  } finally {
    zipfile.close();
  }

  const fileEntries = rawEntries.filter((e) => !e.isDirectory);
  if (fileEntries.length === 0) {
    throw new Error('ZIP archive contains no files.');
  }

  // Detect single wrapper directory (common when users zip a folder instead of its contents)
  let unwrappedTopFolder: string | null = null;
  const hasRootHtml = fileEntries.some((e) => !e.cleanPath.includes('/') && /\.(html|htm)$/i.test(e.cleanPath));
  if (!hasRootHtml) {
    const firstSegments = new Set(fileEntries.map((e) => e.cleanPath.split('/')[0]));
    if (firstSegments.size === 1) {
      const candidate = Array.from(firstSegments)[0];
      const allNested = fileEntries.every((e) => e.cleanPath.startsWith(candidate + '/'));
      if (allNested) {
        unwrappedTopFolder = candidate;
      }
    }
  }

  const normalizedEntries = rawEntries
    .map((e) => {
      let adjusted = e.cleanPath;
      if (unwrappedTopFolder) {
        if (adjusted === unwrappedTopFolder) {
          return null;
        }
        if (adjusted.startsWith(unwrappedTopFolder + '/')) {
          adjusted = adjusted.slice(unwrappedTopFolder.length + 1);
        }
      }
      if (!adjusted) return null;
      return { ...e, cleanPath: adjusted };
    })
    .filter((e): e is InspectedEntry => e !== null);

  // Validate extensions after normalization
  for (const entry of normalizedEntries) {
    if (entry.isDirectory) continue;
    const extCheck = validateStaticAssetFilename(entry.cleanPath);
    if (!extCheck.valid) {
      throw new Error(extCheck.reason || `Disallowed file: ${entry.cleanPath}`);
    }
  }

  return { entries: normalizedEntries, unwrappedTopFolder };
}

/**
 * Safely extracts a validated ZIP archive into targetDir using strict path traversal,
 * symlink, extension, file count, and runtime byte-counting ZIP bomb guards.
 */
export async function extractZipSafely(
  zipPath: string,
  targetDir: string,
  limits: ExtractionLimits
): Promise<ExtractedArchiveSummary> {
  const checksum = await computeFileSha256(zipPath);
  const { unwrappedTopFolder } = await inspectZipEntries(zipPath, limits);

  const absTarget = path.resolve(targetDir);
  const stagingTempDir = `${absTarget}.extracting-${Date.now()}`;
  await fsp.rm(stagingTempDir, { recursive: true, force: true });
  await fsp.mkdir(stagingTempDir, { recursive: true });

  const maxSingle = limits.maxSingleFileBytes ?? DEFAULT_MAX_SINGLE_FILE_BYTES;
  const zipfile = await openZip(zipPath);

  let extractedFiles = 0;
  let actualTotalBytes = 0;
  const files: Array<{ path: string; size: number }> = [];
  const htmlFiles: string[] = [];

  try {
    await new Promise<void>((resolve, reject) => {
      zipfile.on('error', reject);
      zipfile.on('end', () => resolve());

      zipfile.on('entry', (entry: yauzl.Entry) => {
        (async () => {
          if (isMacOsOrJunkEntry(entry.fileName)) {
            zipfile.readEntry();
            return;
          }

          const unixMode = (entry.externalFileAttributes >>> 16) & 0o170000;
          if (unixMode === 0o120000) {
            throw new Error(`Symbolic link blocked: ${entry.fileName}`);
          }

          const isDirectory = /\/$/.test(entry.fileName);
          let cleanPath = normalizeArchiveEntryPath(entry.fileName);
          if (!cleanPath) {
            throw new Error(`Unsafe archive path blocked: ${entry.fileName}`);
          }

          if (unwrappedTopFolder) {
            if (cleanPath === unwrappedTopFolder) {
              zipfile.readEntry();
              return;
            }
            if (cleanPath.startsWith(unwrappedTopFolder + '/')) {
              cleanPath = cleanPath.slice(unwrappedTopFolder.length + 1);
            }
          }

          if (!cleanPath) {
            zipfile.readEntry();
            return;
          }

          const destPath = assertPathWithinRoot(cleanPath, stagingTempDir);

          if (isDirectory) {
            await fsp.mkdir(destPath, { recursive: true });
            zipfile.readEntry();
            return;
          }

          const extCheck = validateStaticAssetFilename(cleanPath);
          if (!extCheck.valid) {
            throw new Error(extCheck.reason || `Disallowed file: ${cleanPath}`);
          }

          extractedFiles += 1;
          if (extractedFiles > limits.maxFileCount) {
            throw new Error(`File count limit exceeded (${limits.maxFileCount}).`);
          }

          await fsp.mkdir(path.dirname(destPath), { recursive: true });

          const readStream = await openEntryStream(zipfile, entry);
          let entryActualBytes = 0;

          const byteLimiter = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
              entryActualBytes += chunk.length;
              actualTotalBytes += chunk.length;
              if (entryActualBytes > maxSingle) {
                callback(new Error(`Runtime single-file size limit exceeded for "${cleanPath}".`));
                return;
              }
              if (actualTotalBytes > limits.maxExtractedBytes) {
                callback(new Error('Runtime extracted archive size limit exceeded (ZIP bomb blocked).'));
                return;
              }
              callback(null, chunk);
            },
          });

          const writeStream = fs.createWriteStream(destPath, { mode: 0o644 });
          await pipeline(readStream, byteLimiter, writeStream);

          files.push({ path: cleanPath, size: entryActualBytes });
          if (/\.(html|htm)$/i.test(cleanPath)) {
            htmlFiles.push(cleanPath);
          }

          zipfile.readEntry();
        })().catch(reject);
      });

      zipfile.readEntry();
    });

    if (htmlFiles.length === 0) {
      throw new Error('Archive must contain at least one .html or .htm file.');
    }

    htmlFiles.sort((a, b) => {
      if (a.toLowerCase() === 'index.html') return -1;
      if (b.toLowerCase() === 'index.html') return 1;
      const depthA = a.split('/').length;
      const depthB = b.split('/').length;
      if (depthA !== depthB) return depthA - depthB;
      return a.localeCompare(b);
    });

    const recommendedMainHtml =
      htmlFiles.find((f) => f.toLowerCase() === 'index.html') ||
      htmlFiles.find((f) => path.posix.basename(f).toLowerCase() === 'index.html') ||
      htmlFiles[0];

    await fsp.rm(absTarget, { recursive: true, force: true });
    await fsp.mkdir(path.dirname(absTarget), { recursive: true });
    await fsp.rename(stagingTempDir, absTarget);

    return {
      checksum,
      fileCount: extractedFiles,
      totalBytes: actualTotalBytes,
      detectedHtmlFiles: htmlFiles,
      recommendedMainHtml,
      unwrappedTopFolder,
      files,
    };
  } catch (err) {
    await fsp.rm(stagingTempDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  } finally {
    try {
      zipfile.close();
    } catch {
      // ignore if already closed
    }
  }
}

export async function listExtractedFiles(rootDir: string, currentRel = ''): Promise<Array<{ path: string; size: number; isHtml: boolean }>> {
  const absCurrent = currentRel ? assertPathWithinRoot(currentRel, rootDir) : path.resolve(rootDir);
  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(absCurrent, { withFileTypes: true });
  } catch {
    return [];
  }

  const results: Array<{ path: string; size: number; isHtml: boolean }> = [];
  for (const ent of entries) {
    if (ent.isSymbolicLink()) continue;
    const rel = currentRel ? `${currentRel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      const sub = await listExtractedFiles(rootDir, rel);
      results.push(...sub);
    } else if (ent.isFile()) {
      const stat = await fsp.stat(path.join(absCurrent, ent.name));
      results.push({
        path: rel,
        size: stat.size,
        isHtml: /\.(html|htm)$/i.test(ent.name),
      });
    }
  }
  return results.sort((a, b) => a.path.localeCompare(b.path));
}
