import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import prisma from '@/lib/db';

export interface DeploymentRuntimeConfig {
  baseDomain: string;
  deploymentMode: 'CUSTOM_NGINX_PROXY' | 'NGINX_HOST';
  deploymentRoot: string;
  effectiveLiveRoot: string;
  nginxSitesAvailable: string;
  nginxSitesEnabled: string;
  certbotEmail: string;
  sslMode: 'WILDCARD' | 'INDIVIDUAL' | 'WILDCARD_OR_INDIVIDUAL' | 'DISABLED';
  wildcardCertPath: string | null;
  wildcardKeyPath: string | null;
  dnsMode: 'WILDCARD' | 'CLOUDFLARE_API' | 'WILDCARD_OR_API' | 'DISABLED';
  cloudflareProxied: boolean;
  maxZipSizeMb: number;
  maxExtractedSizeMb: number;
  maxFileCount: number;
  autoListInProducts: boolean;
  storageRoot: string;
  localLiveRoot: string;
  localNginxRoot: string;
  previewOrigin: string | null;
  mode: 'proxy' | 'production' | 'local';
}

let cachedHasNginx: boolean | null = null;

export function hasNginxBinary(): boolean {
  if (cachedHasNginx !== null) return cachedHasNginx;
  try {
    execFileSync('which', ['nginx'], { stdio: 'ignore' });
    cachedHasNginx = true;
  } catch {
    cachedHasNginx = false;
  }
  return cachedHasNginx;
}

function isDirWritableOrCreatable(targetDir: string): boolean {
  try {
    if (fs.existsSync(targetDir)) {
      fs.accessSync(targetDir, fs.constants.W_OK);
      return true;
    }
    const parent = path.dirname(targetDir);
    if (fs.existsSync(parent)) {
      fs.accessSync(parent, fs.constants.W_OK);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function getOrCreateDeploymentSettings() {
  let settings = await prisma.productDeploymentSettings.findUnique({
    where: { id: 'default' },
  });
  if (!settings) {
    settings = await prisma.productDeploymentSettings.create({
      data: {
        id: 'default',
        baseDomain: process.env.PRODUCT_BASE_DOMAIN || 'nutritionalreviews.org',
        deploymentMode: process.env.PRODUCT_DEPLOYMENT_TARGET || 'CUSTOM_NGINX_PROXY',
        deploymentRoot: process.env.PRODUCT_DEPLOYMENT_ROOT || '/var/www/product-deployments',
        nginxSitesAvailable: process.env.NGINX_SITES_AVAILABLE || '/etc/nginx/sites-available',
        nginxSitesEnabled: process.env.NGINX_SITES_ENABLED || '/etc/nginx/sites-enabled',
        certbotEmail: process.env.CERTBOT_EMAIL || process.env.CONTACT_RECEIVER_EMAIL || 'reviewsnutritional@gmail.com',
        sslMode: process.env.PRODUCT_SSL_MODE || 'WILDCARD_OR_INDIVIDUAL',
        wildcardCertPath: process.env.PRODUCT_WILDCARD_CERT_PATH || null,
        wildcardKeyPath: process.env.PRODUCT_WILDCARD_KEY_PATH || null,
      },
    });
  }
  return settings;
}

export async function getDeploymentRuntimeConfig(): Promise<DeploymentRuntimeConfig> {
  const settings = await getOrCreateDeploymentSettings();
  const storageRoot = path.resolve(process.cwd(), 'storage', 'product-deployments');
  const localLiveRoot = path.join(storageRoot, 'live');
  const localNginxRoot = path.join(storageRoot, 'nginx');
  const envMode = (process.env.PRODUCT_DEPLOYMENT_MODE || process.env.DEPLOYMENT_MODE || '').toLowerCase();

  const rawTarget = (settings.deploymentMode || 'CUSTOM_NGINX_PROXY').toUpperCase();
  const configuredTarget: 'CUSTOM_NGINX_PROXY' | 'NGINX_HOST' =
    rawTarget === 'NGINX_HOST' ? 'NGINX_HOST' : 'CUSTOM_NGINX_PROXY';

  let mode: 'proxy' | 'production' | 'local';
  if (envMode === 'production') {
    mode = 'production';
  } else if (envMode === 'proxy' || envMode === 'custom_nginx_proxy' || envMode === 'coolify') {
    mode = 'proxy';
  } else if (envMode === 'local') {
    mode = 'local';
  } else if (configuredTarget === 'NGINX_HOST' && hasNginxBinary() && process.env.NODE_ENV === 'production') {
    mode = 'production';
  } else if (configuredTarget === 'CUSTOM_NGINX_PROXY') {
    mode = 'proxy';
  } else {
    mode = 'local';
  }

  const configuredRoot = settings.deploymentRoot || '/var/www/product-deployments';
  const effectiveLiveRoot =
    mode === 'production'
      ? configuredRoot
      : isDirWritableOrCreatable(configuredRoot)
        ? configuredRoot
        : localLiveRoot;

  return {
    baseDomain: (settings.baseDomain || 'nutritionalreviews.org').trim().toLowerCase(),
    deploymentMode: configuredTarget,
    deploymentRoot: configuredRoot,
    effectiveLiveRoot,
    nginxSitesAvailable: settings.nginxSitesAvailable || '/etc/nginx/sites-available',
    nginxSitesEnabled: settings.nginxSitesEnabled || '/etc/nginx/sites-enabled',
    certbotEmail: settings.certbotEmail || 'reviewsnutritional@gmail.com',
    sslMode: (settings.sslMode as DeploymentRuntimeConfig['sslMode']) || 'WILDCARD_OR_INDIVIDUAL',
    wildcardCertPath: settings.wildcardCertPath || null,
    wildcardKeyPath: settings.wildcardKeyPath || null,
    dnsMode: (settings.dnsMode as DeploymentRuntimeConfig['dnsMode']) || 'WILDCARD_OR_API',
    cloudflareProxied: settings.cloudflareProxied ?? true,
    maxZipSizeMb: settings.maxZipSizeMb || 50,
    maxExtractedSizeMb: settings.maxExtractedSizeMb || 150,
    maxFileCount: settings.maxFileCount || 1000,
    autoListInProducts: settings.autoListInProducts ?? true,
    storageRoot,
    localLiveRoot,
    localNginxRoot,
    previewOrigin: process.env.PRODUCT_PREVIEW_ORIGIN || null,
    mode,
  };
}
