import dns from 'node:dns/promises';
import type { DeploymentRuntimeConfig } from './config';

const CF_API_BASE = 'https://api.cloudflare.com/client/v4';

export interface CloudflareEnvStatus {
  configured: boolean;
  tokenPresent: boolean;
  zoneIdPresent: boolean;
  domain: string | null;
  serverIpConfigured: boolean;
  serverIp: string | null;
}

export interface CloudflareDnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied: boolean;
  ttl: number;
}

export interface EnsureDnsResult {
  dnsStatus: 'WILDCARD' | 'ACTIVE' | 'FAILED' | 'NONE';
  cloudflareRecordId: string | null;
  cloudflareManaged: boolean;
  dnsProxied: boolean;
  verifiedAt: Date | null;
  message: string;
}

function isPlaceholderValue(val: string): boolean {
  if (!val) return true;
  const lower = val.toLowerCase();
  return (
    lower.startsWith('your_') ||
    lower.startsWith('replace-') ||
    lower.includes('placeholder') ||
    lower === 'yourdomain.com'
  );
}

/**
 * Reads Cloudflare credentials strictly from server-side environment variables.
 * Never expose CLOUDFLARE_API_TOKEN via NEXT_PUBLIC_ or frontend payloads.
 */
function getCloudflareCredentials() {
  const rawToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const rawZoneId = (process.env.CLOUDFLARE_ZONE_ID || '').trim();
  const rawDomain = (process.env.CLOUDFLARE_DOMAIN || '').trim().toLowerCase();
  const rawServerIp = (process.env.DEPLOYMENT_SERVER_IP || '').trim();

  const apiToken = isPlaceholderValue(rawToken) ? '' : rawToken;
  const zoneId = isPlaceholderValue(rawZoneId) ? '' : rawZoneId;
  const domain = isPlaceholderValue(rawDomain) ? null : rawDomain || null;
  const serverIp = isPlaceholderValue(rawServerIp) ? null : rawServerIp || null;

  return { apiToken, zoneId, domain, serverIp };
}

export function getCloudflareEnvStatus(): CloudflareEnvStatus {
  const { apiToken, zoneId, domain, serverIp } = getCloudflareCredentials();
  return {
    configured: Boolean(apiToken && zoneId),
    tokenPresent: Boolean(apiToken),
    zoneIdPresent: Boolean(zoneId),
    domain,
    serverIpConfigured: Boolean(serverIp),
    serverIp,
  };
}

interface CfApiResponse<T> {
  success: boolean;
  errors?: Array<{ code: number; message: string }>;
  result: T;
}

async function cfFetchWithRetry<T>(
  endpointPath: string,
  init: RequestInit = {},
  maxAttempts = 3
): Promise<CfApiResponse<T>> {
  const { apiToken } = getCloudflareCredentials();
  if (!apiToken) {
    throw new Error('CLOUDFLARE_API_TOKEN is not configured in server environment.');
  }

  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);

      const res = await fetch(`${CF_API_BASE}${endpointPath}`, {
        ...init,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
          ...(init.headers || {}),
        },
      });
      clearTimeout(timer);

      const json = (await res.json().catch(() => null)) as CfApiResponse<T> | null;

      if (res.status === 429 || res.status >= 500) {
        const retryAfterSec = Number(res.headers.get('retry-after') || 0);
        const delayMs = retryAfterSec > 0 ? retryAfterSec * 1000 : attempt * 1000;
        lastError = new Error(
          json?.errors?.[0]?.message || `Cloudflare API transient HTTP ${res.status}`
        );
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        throw lastError;
      }

      if (!res.ok || !json?.success) {
        const errMsg = json?.errors?.map((e) => `[${e.code}] ${e.message}`).join('; ') || `HTTP ${res.status}`;
        throw new Error(`Cloudflare API error: ${errMsg}`);
      }

      return json;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 800));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error('Cloudflare API request failed.');
}

export async function verifyPublicDnsLookup(hostname: string): Promise<{ resolved: boolean; ips: string[]; error?: string }> {
  try {
    const ips = await dns.resolve4(hostname);
    return { resolved: ips.length > 0, ips };
  } catch (err) {
    return {
      resolved: false,
      ips: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function findDnsRecordsByName(zoneId: string, name: string): Promise<CloudflareDnsRecord[]> {
  const qs = new URLSearchParams({ name });
  const data = await cfFetchWithRetry<CloudflareDnsRecord[]>(`/zones/${zoneId}/dns_records?${qs.toString()}`);
  return Array.isArray(data.result) ? data.result : [];
}

async function getDnsRecordById(zoneId: string, recordId: string): Promise<CloudflareDnsRecord | null> {
  try {
    const data = await cfFetchWithRetry<CloudflareDnsRecord>(`/zones/${zoneId}/dns_records/${recordId}`);
    return data.result || null;
  } catch {
    return null;
  }
}

/**
 * Idempotently verifies or provisions Cloudflare DNS for a product subdomain.
 * Supports wildcard DNS mode to avoid redundant API calls, and never hijacks
 * pre-existing unmanaged records.
 */
export async function ensureCloudflareDnsForSubdomain(params: {
  cfg: DeploymentRuntimeConfig;
  subdomain: string;
  existingRecordId?: string | null;
  cloudflareManaged?: boolean;
}): Promise<EnsureDnsResult> {
  const { cfg, subdomain, existingRecordId, cloudflareManaged } = params;
  const dnsMode = cfg.dnsMode;
  const { apiToken, zoneId, domain, serverIp } = getCloudflareCredentials();

  if (dnsMode === 'DISABLED') {
    return {
      dnsStatus: 'NONE',
      cloudflareRecordId: existingRecordId || null,
      cloudflareManaged: Boolean(cloudflareManaged),
      dnsProxied: cfg.cloudflareProxied,
      verifiedAt: null,
      message: 'Cloudflare DNS automation is disabled in deployment settings.',
    };
  }

  const expectedZoneDomain = (domain || cfg.baseDomain).toLowerCase();
  if (!subdomain.endsWith(`.${expectedZoneDomain}`) && subdomain !== expectedZoneDomain) {
    throw new Error(`Subdomain "${subdomain}" does not belong to configured Cloudflare domain "${expectedZoneDomain}".`);
  }

  // 1. Check Wildcard DNS first when in WILDCARD or WILDCARD_OR_API mode
  if (dnsMode === 'WILDCARD' || dnsMode === 'WILDCARD_OR_API') {
    if (apiToken && zoneId) {
      const wildcardHost = `*.${expectedZoneDomain}`;
      const wildcardRecords = await findDnsRecordsByName(zoneId, wildcardHost);
      const validWildcard = wildcardRecords.find(
        (r) => r.type === 'A' || r.type === 'AAAA' || r.type === 'CNAME'
      );

      if (validWildcard) {
        const lookup = await verifyPublicDnsLookup(subdomain);
        return {
          dnsStatus: 'WILDCARD',
          cloudflareRecordId: null,
          cloudflareManaged: false,
          dnsProxied: validWildcard.proxied,
          verifiedAt: new Date(),
          message: lookup.resolved
            ? `Verified wildcard DNS (${wildcardHost} -> ${validWildcard.content}, proxied=${validWildcard.proxied}); resolved ${lookup.ips.join(', ')}`
            : `Confirmed Cloudflare wildcard record (${wildcardHost} -> ${validWildcard.content}, proxied=${validWildcard.proxied})`,
        };
      }

      if (dnsMode === 'WILDCARD') {
        throw new Error(
          `Wildcard DNS mode is enabled, but no *.${expectedZoneDomain} record was found in Cloudflare Zone ${zoneId}.`
        );
      }
      // Fall through to individual record API in WILDCARD_OR_API if no wildcard exists
    } else if (dnsMode === 'WILDCARD') {
      const lookup = await verifyPublicDnsLookup(subdomain);
      return {
        dnsStatus: 'WILDCARD',
        cloudflareRecordId: null,
        cloudflareManaged: false,
        dnsProxied: cfg.cloudflareProxied,
        verifiedAt: lookup.resolved ? new Date() : null,
        message: lookup.resolved
          ? `Wildcard DNS active for ${subdomain} (${lookup.ips.join(', ')})`
          : `Wildcard DNS mode configured (Cloudflare API credentials not set; assuming external *.${expectedZoneDomain} wildcard)`,
      };
    } else {
      // WILDCARD_OR_API without Cloudflare credentials configured -> fall back cleanly to wildcard assumption
      const lookup = await verifyPublicDnsLookup(subdomain);
      return {
        dnsStatus: 'WILDCARD',
        cloudflareRecordId: null,
        cloudflareManaged: false,
        dnsProxied: cfg.cloudflareProxied,
        verifiedAt: lookup.resolved ? new Date() : null,
        message: lookup.resolved
          ? `DNS resolved via wildcard/external DNS (${lookup.ips.join(', ')})`
          : 'Cloudflare API credentials not configured in .env; relying on external wildcard DNS.',
      };
    }
  }

  // 2. Individual Record Mode via Cloudflare API (requires credentials + server IP)
  if (!apiToken || !zoneId) {
    throw new Error('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID are required for Cloudflare API DNS provisioning.');
  }
  if (!serverIp) {
    throw new Error('DEPLOYMENT_SERVER_IP is required to create or update Cloudflare DNS A records.');
  }

  // Check if we already manage a record for this deployment
  if (existingRecordId && cloudflareManaged) {
    const current = await getDnsRecordById(zoneId, existingRecordId);
    if (current && current.name.toLowerCase() === subdomain) {
      if (current.type === 'A' && current.content === serverIp && current.proxied === cfg.cloudflareProxied) {
        const lookup = await verifyPublicDnsLookup(subdomain);
        return {
          dnsStatus: 'ACTIVE',
          cloudflareRecordId: current.id,
          cloudflareManaged: true,
          dnsProxied: current.proxied,
          verifiedAt: new Date(),
          message: `Verified existing managed Cloudflare A record (${current.id} -> ${serverIp}, proxied=${current.proxied})${lookup.resolved ? ` [${lookup.ips[0]}]` : ''}`,
        };
      }

      // Update managed record to match serverIp / proxied setting
      const updated = await cfFetchWithRetry<CloudflareDnsRecord>(`/zones/${zoneId}/dns_records/${current.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          type: 'A',
          name: subdomain,
          content: serverIp,
          ttl: 1,
          proxied: cfg.cloudflareProxied,
        }),
      });

      const lookup = await verifyPublicDnsLookup(subdomain);
      return {
        dnsStatus: 'ACTIVE',
        cloudflareRecordId: updated.result.id,
        cloudflareManaged: true,
        dnsProxied: updated.result.proxied,
        verifiedAt: new Date(),
        message: `Updated managed Cloudflare A record (${updated.result.id} -> ${serverIp}, proxied=${updated.result.proxied})${lookup.resolved ? ` [${lookup.ips[0]}]` : ''}`,
      };
    }
  }

  // Idempotency check: inspect any existing records matching subdomain
  const existingRecords = await findDnsRecordsByName(zoneId, subdomain);
  const existingExact = existingRecords.find((r) => r.name.toLowerCase() === subdomain);

  if (existingExact) {
    // Safety invariant: DO NOT hijack or delete pre-existing DNS records not created by this app
    const lookup = await verifyPublicDnsLookup(subdomain);
    return {
      dnsStatus: 'ACTIVE',
      cloudflareRecordId: existingExact.id,
      cloudflareManaged: false,
      dnsProxied: existingExact.proxied,
      verifiedAt: new Date(),
      message: `Found pre-existing unmanaged Cloudflare ${existingExact.type} record (${existingExact.id} -> ${existingExact.content}); preserving ownership without overwriting${lookup.resolved ? ` [${lookup.ips[0]}]` : ''}`,
    };
  }

  // Create new managed A record
  const created = await cfFetchWithRetry<CloudflareDnsRecord>(`/zones/${zoneId}/dns_records`, {
    method: 'POST',
    body: JSON.stringify({
      type: 'A',
      name: subdomain,
      content: serverIp,
      ttl: 1,
      proxied: cfg.cloudflareProxied,
    }),
  });

  // Verify DNS lookup (allow brief propagation check)
  const lookup = await verifyPublicDnsLookup(subdomain);

  return {
    dnsStatus: 'ACTIVE',
    cloudflareRecordId: created.result.id,
    cloudflareManaged: true,
    dnsProxied: created.result.proxied,
    verifiedAt: new Date(),
    message: `Created managed Cloudflare A record (${created.result.id}: ${subdomain} -> ${serverIp}, proxied=${created.result.proxied})${lookup.resolved ? `; verified lookup ${lookup.ips[0]}` : ' (propagation in progress)'}`,
  };
}

/**
 * Safely deletes a Cloudflare DNS record ONLY if it was created and is managed
 * by this application (cloudflareManaged === true). Never deletes external or wildcard records.
 */
export async function deleteManagedCloudflareDnsRecord(params: {
  recordId?: string | null;
  cloudflareManaged?: boolean;
  subdomain: string;
}): Promise<{ deleted: boolean; reason: string }> {
  const { recordId, cloudflareManaged, subdomain } = params;

  if (!cloudflareManaged || !recordId) {
    return {
      deleted: false,
      reason: `Preserved DNS for ${subdomain}: record is wildcard or not created/managed by this application.`,
    };
  }

  const { apiToken, zoneId } = getCloudflareCredentials();
  if (!apiToken || !zoneId) {
    return {
      deleted: false,
      reason: 'Skipped Cloudflare DNS cleanup: CLOUDFLARE_API_TOKEN or CLOUDFLARE_ZONE_ID not configured.',
    };
  }

  try {
    await cfFetchWithRetry<{ id: string }>(`/zones/${zoneId}/dns_records/${recordId}`, {
      method: 'DELETE',
    });
    return {
      deleted: true,
      reason: `Deleted managed Cloudflare DNS record ${recordId} for ${subdomain}.`,
    };
  } catch (err) {
    return {
      deleted: false,
      reason: `Could not delete Cloudflare DNS record ${recordId}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
