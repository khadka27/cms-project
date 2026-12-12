import path from 'path';
import crypto from 'crypto';

const RESERVED_SUBDOMAINS = new Set([
  'www',
  'api',
  'admin',
  'mail',
  'smtp',
  'imap',
  'pop',
  'ftp',
  'ssh',
  'root',
  'localhost',
  'ns1',
  'ns2',
  'product',
  'products',
  'articles',
  'preview',
  'cdn',
  'assets',
  'static',
]);

export const ALLOWED_STATIC_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.css',
  '.map',
  '.js',
  '.mjs',
  '.json',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.ico',
  '.avif',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot',
  '.mp4',
  '.webm',
  '.mp3',
  '.wav',
  '.ogg',
  '.pdf',
  '.txt',
  '.xml',
  '.webmanifest',
]);

export const BLOCKED_EXTENSIONS = new Set([
  '.php',
  '.phtml',
  '.phar',
  '.sh',
  '.bash',
  '.zsh',
  '.exe',
  '.msi',
  '.bat',
  '.cmd',
  '.ps1',
  '.py',
  '.rb',
  '.pl',
  '.cgi',
  '.jsp',
  '.asp',
  '.aspx',
  '.dll',
  '.so',
  '.dylib',
  '.bin',
  '.jar',
  '.war',
  '.htaccess',
  '.htpasswd',
  '.env',
]);

export function sanitizeSlug(input: string): string {
  return String(input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

export function validateSlug(slug: string): { valid: boolean; error?: string } {
  if (!slug || slug.length < 2 || slug.length > 63) {
    return { valid: false, error: 'Slug must be between 2 and 63 characters.' };
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { valid: false, error: 'Slug may only contain lowercase letters, numbers, and hyphens.' };
  }
  if (RESERVED_SUBDOMAINS.has(slug)) {
    return { valid: false, error: `Slug "${slug}" is reserved and cannot be used.` };
  }
  return { valid: true };
}

export function extractSubdomainLabel(rawSubdomain: string, baseDomain: string): string {
  const clean = String(rawSubdomain || '').trim().toLowerCase();
  const suffix = `.${baseDomain.toLowerCase()}`;
  const withoutBase = clean.endsWith(suffix) ? clean.slice(0, -suffix.length) : clean;
  // Take only the leading label if dots were pasted
  const label = withoutBase.split('.')[0] || '';
  return sanitizeSlug(label);
}

export function validateSubdomainLabel(label: string): { valid: boolean; error?: string } {
  if (!label || label.length < 2 || label.length > 63) {
    return { valid: false, error: 'Subdomain label must be between 2 and 63 characters.' };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
    return { valid: false, error: 'Subdomain must start/end with alphanumeric characters and only contain lowercase letters, digits, or hyphens.' };
  }
  if (RESERVED_SUBDOMAINS.has(label)) {
    return { valid: false, error: `Subdomain "${label}" is reserved.` };
  }
  return { valid: true };
}

export function buildFullSubdomain(label: string, baseDomain: string): string {
  return `${label}.${baseDomain.toLowerCase()}`;
}

export function normalizeArchiveEntryPath(rawEntryName: string): string | null {
  if (!rawEntryName || rawEntryName.includes('\0')) return null;
  const unixPath = rawEntryName.replace(/\\/g, '/').trim();
  // Reject drive letters, leading slashes, or parent traversal
  if (/^[a-zA-Z]:/.test(unixPath) || unixPath.startsWith('/')) return null;
  const cleaned = unixPath.replace(/^\.\//, '');
  if (!cleaned) return null;

  const segments = cleaned.split('/').filter((s) => s.length > 0);
  if (segments.length === 0) return null;

  for (const seg of segments) {
    if (seg === '.' || seg === '..') return null;
    // Ignore macOS metadata folders cleanly elsewhere; disallow hidden system files
    if (seg === '__MACOSX') return null;
  }

  return segments.join('/');
}

export function isMacOsOrJunkEntry(entryPath: string): boolean {
  const norm = entryPath.replace(/\\/g, '/');
  return (
    norm.startsWith('__MACOSX/') ||
    norm === '__MACOSX' ||
    norm.endsWith('/.DS_Store') ||
    norm === '.DS_Store' ||
    norm.endsWith('/Thumbs.db') ||
    norm === 'Thumbs.db'
  );
}

export function validateStaticAssetFilename(relPath: string): { valid: boolean; reason?: string } {
  const base = path.posix.basename(relPath);
  if (!base) return { valid: false, reason: 'Empty filename' };

  // Block hidden dotfiles except .well-known
  const parts = relPath.split('/');
  for (const p of parts) {
    if (p.startsWith('.') && p !== '.well-known') {
      return { valid: false, reason: `Hidden/dotfile path not allowed: ${relPath}` };
    }
  }

  const ext = path.posix.extname(base).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return { valid: false, reason: `Dangerous file extension blocked: ${ext}` };
  }
  if (!ext || !ALLOWED_STATIC_EXTENSIONS.has(ext)) {
    return { valid: false, reason: `Unsupported or disallowed file type: ${relPath}` };
  }

  return { valid: true };
}

export function validateMainHtmlFile(filePath: string, availableHtmlFiles?: string[]): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeArchiveEntryPath(filePath);
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Invalid main HTML file path.' };
  }
  const ext = path.posix.extname(normalized).toLowerCase();
  if (ext !== '.html' && ext !== '.htm') {
    return { valid: false, normalized: '', error: 'Main HTML file must have a .html or .htm extension.' };
  }
  if (availableHtmlFiles && availableHtmlFiles.length > 0 && !availableHtmlFiles.includes(normalized)) {
    return {
      valid: false,
      normalized: '',
      error: `Selected HTML file "${normalized}" does not exist in archive. Found: ${availableHtmlFiles.slice(0, 5).join(', ')}`,
    };
  }
  return { valid: true, normalized };
}

export function assertPathWithinRoot(targetPath: string, rootDir: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(rootDir, targetPath);
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    throw new Error(`Path traversal blocked: "${targetPath}" escapes "${resolvedRoot}"`);
  }
  return resolvedTarget;
}

function getPreviewSigningSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.PREVIEW_SIGNING_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('NEXTAUTH_SECRET must be set to sign isolated preview tokens.');
    }
    return 'dev-only-preview-signing-fallback';
  }
  return secret;
}

export function signPreviewToken(deploymentId: string, version: number, ttlSeconds = 900): { token: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${deploymentId}:${version}:${exp}`;
  const token = crypto.createHmac('sha256', getPreviewSigningSecret()).update(payload).digest('hex');
  return { token, exp };
}

export function verifyPreviewToken(deploymentId: string, version: number, token: string, expInput: string | number): boolean {
  const exp = typeof expInput === 'number' ? expInput : Number.parseInt(String(expInput), 10);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return false;
  }
  const payload = `${deploymentId}:${version}:${exp}`;
  const expected = crypto.createHmac('sha256', getPreviewSigningSecret()).update(payload).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

export function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.avif': 'image/avif',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.eot': 'application/vnd.ms-fontobject',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
  };
  return map[ext] || 'application/octet-stream';
}
