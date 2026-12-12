import fsp from 'fs/promises';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { DeploymentRuntimeConfig } from './config';

const execFileAsync = promisify(execFile);

export interface SslResult {
  sslStatus: 'ACTIVE' | 'FAILED' | 'NONE';
  certPath: string | null;
  keyPath: string | null;
  expiresAt: Date | null;
  message: string;
  simulated: boolean;
}

async function readCertExpiry(certPath: string): Promise<{ valid: boolean; expiresAt: Date | null }> {
  try {
    await fsp.access(certPath);
    const { stdout } = await execFileAsync('openssl', ['x509', '-enddate', '-noout', '-in', certPath], {
      timeout: 10000,
    });
    const match = stdout.match(/notAfter=(.+)/);
    if (!match) return { valid: false, expiresAt: null };
    const expiresAt = new Date(match[1].trim());
    const daysLeft = (expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    return { valid: daysLeft > 14, expiresAt };
  } catch {
    return { valid: false, expiresAt: null };
  }
}

export async function provisionAndVerifySsl(
  cfg: DeploymentRuntimeConfig,
  subdomain: string
): Promise<SslResult> {
  if (cfg.sslMode === 'DISABLED') {
    return {
      sslStatus: 'NONE',
      certPath: null,
      keyPath: null,
      expiresAt: null,
      message: 'SSL provisioning is disabled in deployment settings.',
      simulated: cfg.mode === 'local',
    };
  }

  if (cfg.mode === 'coolify') {
    return {
      sslStatus: 'ACTIVE',
      certPath: null,
      keyPath: null,
      expiresAt: null,
      message: `HTTPS managed by Coolify reverse proxy for ${subdomain}.`,
      simulated: true,
    };
  }

  if (cfg.mode === 'local') {
    const simulatedExpiry = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    return {
      sslStatus: 'ACTIVE',
      certPath: `/etc/letsencrypt/live/${cfg.baseDomain}/fullchain.pem`,
      keyPath: `/etc/letsencrypt/live/${cfg.baseDomain}/privkey.pem`,
      expiresAt: simulatedExpiry,
      message: `Local simulation mode: HTTPS & Certbot validation recorded for ${subdomain}.`,
      simulated: true,
    };
  }

  // 1. Check configured wildcard certificate first
  if (cfg.wildcardCertPath && cfg.wildcardKeyPath) {
    const check = await readCertExpiry(cfg.wildcardCertPath);
    if (check.valid) {
      return {
        sslStatus: 'ACTIVE',
        certPath: cfg.wildcardCertPath,
        keyPath: cfg.wildcardKeyPath,
        expiresAt: check.expiresAt,
        message: `Using valid wildcard SSL certificate for *.${cfg.baseDomain}`,
        simulated: false,
      };
    }
  }

  // Auto-check standard wildcard letsencrypt path
  const stdWildcardCert = `/etc/letsencrypt/live/${cfg.baseDomain}/fullchain.pem`;
  const stdWildcardKey = `/etc/letsencrypt/live/${cfg.baseDomain}/privkey.pem`;
  if (cfg.sslMode === 'WILDCARD' || cfg.sslMode === 'WILDCARD_OR_INDIVIDUAL') {
    const wcCheck = await readCertExpiry(stdWildcardCert);
    if (wcCheck.valid) {
      return {
        sslStatus: 'ACTIVE',
        certPath: stdWildcardCert,
        keyPath: stdWildcardKey,
        expiresAt: wcCheck.expiresAt,
        message: `Using active Let's Encrypt wildcard certificate at ${stdWildcardCert}`,
        simulated: false,
      };
    }
    if (cfg.sslMode === 'WILDCARD') {
      throw new Error(`Wildcard SSL certificate not found or expiring soon at ${stdWildcardCert}`);
    }
  }

  // 2. Check existing individual cert to prevent unnecessary repeated Certbot calls
  const indivCert = `/etc/letsencrypt/live/${subdomain}/fullchain.pem`;
  const indivKey = `/etc/letsencrypt/live/${subdomain}/privkey.pem`;
  const existingCheck = await readCertExpiry(indivCert);
  if (existingCheck.valid) {
    return {
      sslStatus: 'ACTIVE',
      certPath: indivCert,
      keyPath: indivKey,
      expiresAt: existingCheck.expiresAt,
      message: `Reusing existing valid Let's Encrypt certificate for ${subdomain}`,
      simulated: false,
    };
  }

  // 3. Issue individual certificate via restricted helper or certbot
  const helperPath = process.env.PRODUCT_DEPLOY_HELPER || '/usr/local/bin/nr-product-deploy-helper';
  let issued = false;
  let lastErr = '';

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      try {
        await fsp.access(helperPath);
        await execFileAsync('sudo', ['-n', helperPath, 'issue-ssl', subdomain, cfg.certbotEmail], {
          timeout: 120000,
        });
      } catch {
        await execFileAsync(
          'certbot',
          [
            '--nginx',
            '-d',
            subdomain,
            '--non-interactive',
            '--agree-tos',
            '--email',
            cfg.certbotEmail,
            '--redirect',
          ],
          { timeout: 120000 }
        );
      }
      issued = true;
      break;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  if (!issued) {
    throw new Error(`Certbot SSL issuance failed for ${subdomain}: ${lastErr}`);
  }

  const finalCheck = await readCertExpiry(indivCert);
  if (!finalCheck.valid) {
    throw new Error(`Certificate verification failed after Certbot run for ${indivCert}`);
  }

  return {
    sslStatus: 'ACTIVE',
    certPath: indivCert,
    keyPath: indivKey,
    expiresAt: finalCheck.expiresAt,
    message: `Issued and verified Let's Encrypt certificate for ${subdomain}`,
    simulated: false,
  };
}

export async function verifyHttpAndHttpsEndpoints(
  cfg: DeploymentRuntimeConfig,
  subdomain: string,
  sslActive: boolean
): Promise<{ verified: boolean; details: string }> {
  if (cfg.mode === 'coolify') {
    return {
      sslStatus: 'ACTIVE',
      certPath: null,
      keyPath: null,
      expiresAt: null,
      message: `HTTPS managed by Coolify reverse proxy for ${subdomain}.`,
      simulated: true,
    };
  }

  if (cfg.mode === 'local') {
    return {
      verified: true,
      details: `Local simulation verified deployment directory & generated Nginx server block for ${subdomain}.`,
    };
  }

  const targetUrl = `${sslActive ? 'https' : 'http'}://${subdomain}/`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (res.ok) {
      return { verified: true, details: `GET ${targetUrl} returned HTTP ${res.status}` };
    }
    return { verified: false, details: `GET ${targetUrl} returned HTTP ${res.status}` };
  } catch (err) {
    return {
      verified: false,
      details: `Endpoint verification request to ${targetUrl} failed: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}

export function getDeploymentRootPath(cfg: DeploymentRuntimeConfig, slug: string): string {
  return path.join(cfg.effectiveLiveRoot, slug);
}
