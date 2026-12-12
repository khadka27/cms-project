import fsp from 'fs/promises';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { DeploymentRuntimeConfig } from './config';
import { validateMainHtmlFile, validateSlug } from './validation';

const execFileAsync = promisify(execFile);

export interface NginxConfigOptions {
  slug: string;
  subdomain: string;
  documentRoot: string;
  mainHtmlFile: string;
  sslCertPath?: string | null;
  sslKeyPath?: string | null;
  enableHttpsRedirect?: boolean;
}

export function buildNginxServerConfig(opts: NginxConfigOptions): string {
  const slugCheck = validateSlug(opts.slug);
  if (!slugCheck.valid) {
    throw new Error(`Invalid slug for Nginx config: ${slugCheck.error}`);
  }
  if (!/^[a-z0-9.-]+$/.test(opts.subdomain)) {
    throw new Error(`Invalid subdomain hostname: ${opts.subdomain}`);
  }
  const htmlCheck = validateMainHtmlFile(opts.mainHtmlFile);
  if (!htmlCheck.valid) {
    throw new Error(`Invalid mainHtmlFile for Nginx config: ${htmlCheck.error}`);
  }

  const indexEntry = htmlCheck.normalized;
  const fallbackUri = `/${indexEntry}`;
  const hasSsl = Boolean(opts.sslCertPath && opts.sslKeyPath);

  const sharedLocations = `
    root ${opts.documentRoot};
    index ${indexEntry};

    charset utf-8;

    # Security headers for untrusted static HTML isolation
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # Block dotfiles except Let's Encrypt ACME challenge
    location ~ /\\.(?!well-known) {
        deny all;
        access_log off;
        log_not_found off;
    }

    # Block server-side script execution extensions if any ever existed
    location ~* \\.(php|phtml|phar|py|rb|pl|cgi|sh)$ {
        deny all;
    }

    # Static assets caching
    location ~* \\.(css|js|mjs|jpg|jpeg|png|gif|webp|svg|ico|woff|woff2|ttf|otf|avif)$ {
        expires 7d;
        add_header Cache-Control "public, no-transform";
        add_header X-Content-Type-Options "nosniff" always;
        try_files $uri =404;
    }

    location / {
        try_files $uri $uri/ ${fallbackUri};
    }
`;

  if (hasSsl && opts.enableHttpsRedirect) {
    return `# Managed by NutritionalReviews Product Deployment System (slug: ${opts.slug})
server {
    listen 80;
    listen [::]:80;
    server_name ${opts.subdomain};

    location /.well-known/acme-challenge/ {
        root ${opts.documentRoot};
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name ${opts.subdomain};

    ssl_certificate ${opts.sslCertPath};
    ssl_certificate_key ${opts.sslKeyPath};
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;
${sharedLocations}
}
`;
  }

  return `# Managed by NutritionalReviews Product Deployment System (slug: ${opts.slug})
server {
    listen 80;
    listen [::]:80;
    server_name ${opts.subdomain};

    location /.well-known/acme-challenge/ {
        root ${opts.documentRoot};
    }
${sharedLocations}
}
`;
}

export function getNginxConfigFilename(slug: string): string {
  const slugCheck = validateSlug(slug);
  if (!slugCheck.valid) throw new Error('Invalid slug');
  return `nr-product-${slug}.conf`;
}

async function runPrivilegedHelper(args: string[]): Promise<{ stdout: string; stderr: string }> {
  const helperPath = process.env.PRODUCT_DEPLOY_HELPER || '/usr/local/bin/nr-product-deploy-helper';
  try {
    await fsp.access(helperPath);
    return await execFileAsync('sudo', ['-n', helperPath, ...args], { timeout: 60000 });
  } catch {
    // Fallback if worker already runs with direct privileges in container/service
    const [cmd, ...rest] = args;
    if (cmd === 'test-nginx') {
      return await execFileAsync('nginx', ['-t'], { timeout: 15000 });
    }
    if (cmd === 'reload-nginx') {
      return await execFileAsync('systemctl', ['reload', 'nginx'], { timeout: 20000 });
    }
    throw new Error(`Deployment helper failed and direct command "${cmd}" is not permitted without helper.`);
  }
}

export async function applyNginxConfig(
  cfg: DeploymentRuntimeConfig,
  opts: NginxConfigOptions
): Promise<{ confPath: string; backupConfPath: string | null; simulated: boolean }> {
  const confName = getNginxConfigFilename(opts.slug);
  const content = buildNginxServerConfig(opts);

  if (cfg.mode !== 'production') {
    await fsp.mkdir(cfg.localNginxRoot, { recursive: true });
    const confPath = path.join(cfg.localNginxRoot, confName);
    const backupPath = `${confPath}.bak`;
    let backupConfPath: string | null = null;
    try {
      await fsp.access(confPath);
      await fsp.copyFile(confPath, backupPath);
      backupConfPath = backupPath;
    } catch {
      // No existing config
    }
    await fsp.writeFile(confPath, content, { mode: 0o644 });
    return { confPath, backupConfPath, simulated: true };
  }

  // Production mode on Contabo VPS
  const availablePath = path.join(cfg.nginxSitesAvailable, confName);
  const enabledPath = path.join(cfg.nginxSitesEnabled, confName);
  const backupDir = path.join(cfg.storageRoot, 'nginx-backups');
  await fsp.mkdir(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `${confName}.bak`);
  let backupConfPath: string | null = null;

  try {
    await fsp.access(availablePath);
    await fsp.copyFile(availablePath, backupPath);
    backupConfPath = backupPath;
  } catch {
    // Fresh site
  }

  const tmpConf = path.join(cfg.storageRoot, `${confName}.tmp`);
  await fsp.writeFile(tmpConf, content, { mode: 0o644 });

  try {
    await runPrivilegedHelper(['install-nginx', opts.slug, tmpConf]);
    await runPrivilegedHelper(['test-nginx']);
    await runPrivilegedHelper(['reload-nginx']);
    await fsp.rm(tmpConf, { force: true }).catch(() => {});
    return { confPath: availablePath, backupConfPath, simulated: false };
  } catch (err) {
    await fsp.rm(tmpConf, { force: true }).catch(() => {});
    // Restore previous config if it existed, or remove broken symlink/file
    if (backupConfPath) {
      await runPrivilegedHelper(['install-nginx', opts.slug, backupConfPath]).catch(() => {});
      await runPrivilegedHelper(['test-nginx']).catch(() => {});
    } else {
      await runPrivilegedHelper(['remove-nginx', opts.slug]).catch(() => {});
    }
    throw new Error(
      `Nginx configuration validation/reload failed for ${enabledPath}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

export async function removeNginxConfig(cfg: DeploymentRuntimeConfig, slug: string): Promise<void> {
  const confName = getNginxConfigFilename(slug);
  if (cfg.mode !== 'production') {
    await fsp.rm(path.join(cfg.localNginxRoot, confName), { force: true });
    await fsp.rm(path.join(cfg.localNginxRoot, `${confName}.bak`), { force: true });
    return;
  }
  await runPrivilegedHelper(['remove-nginx', slug]);
  await runPrivilegedHelper(['test-nginx']);
  await runPrivilegedHelper(['reload-nginx']);
}
