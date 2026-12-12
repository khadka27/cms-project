import path from 'path';
import { execFileSync } from 'child_process';
import prisma from '@/lib/db';

export interface DeploymentRuntimeConfig {
  baseDomain: string;
  deploymentRoot: string;
  nginxSitesAvailable: string;
  nginxSitesEnabled: string;
  certbotEmail: string;
  sslMode: 'WILDCARD' | 'INDIVIDUAL' | 'WILDCARD_OR_INDIVIDUAL' | 'DISABLED';
  wildcardCertPath: string | null;
  wildcardKeyPath: string | null;
  maxZipSizeMb: number;
  maxExtractedSizeMb: number;
  maxFileCount: number;
  autoListInProducts: boolean;
  storageRoot: string;
  localLiveRoot: string;
  localNginxRoot: string;
  previewOrigin: string | null;
  mode: 'production' | 'local';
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

export async function getOrCreateDeploymentSettings() {
  let settings = await prisma.productDeploymentSettings.findUnique({
    where: { id: 'default' },
  });
  if (!settings) {
    settings = await prisma.productDeploymentSettings.create({
      data: {
        id: 'default',
        baseDomain: process.env.PRODUCT_BASE_DOMAIN || 'nutritionalreviews.org',
        deploymentRoot: process.env.PRODUCT_DEPLOYMENT_ROOT || '/var/www/fishtail-sites/product-deployments',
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
  const envMode = (process.env.PRODUCT_DEPLOYMENT_MODE || process.env.DEPLOYMENT_MODE || '').toLowerCase();

  let mode: 'production' | 'local';
  if (envMode === 'production') {
    mode = 'production';
  } else if (envMode === 'local') {
    mode = 'local';
  } else {
    mode = hasNginxBinary() && process.env.NODE_ENV === 'production' ? 'production' : 'local';
  }

  return {
    baseDomain: (settings.baseDomain || 'nutritionalreviews.org').trim().toLowerCase(),
    deploymentRoot: settings.deploymentRoot || '/var/www/fishtail-sites/product-deployments',
    nginxSitesAvailable: settings.nginxSitesAvailable || '/etc/nginx/sites-available',
    nginxSitesEnabled: settings.nginxSitesEnabled || '/etc/nginx/sites-enabled',
    certbotEmail: settings.certbotEmail || 'reviewsnutritional@gmail.com',
    sslMode: (settings.sslMode as DeploymentRuntimeConfig['sslMode']) || 'WILDCARD_OR_INDIVIDUAL',
    wildcardCertPath: settings.wildcardCertPath || null,
    wildcardKeyPath: settings.wildcardKeyPath || null,
    maxZipSizeMb: settings.maxZipSizeMb || 50,
    maxExtractedSizeMb: settings.maxExtractedSizeMb || 150,
    maxFileCount: settings.maxFileCount || 1000,
    autoListInProducts: settings.autoListInProducts ?? true,
    storageRoot,
    localLiveRoot: path.join(storageRoot, 'live'),
    localNginxRoot: path.join(storageRoot, 'nginx'),
    previewOrigin: process.env.PRODUCT_PREVIEW_ORIGIN || null,
    mode,
  };
}
