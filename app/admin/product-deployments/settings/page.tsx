'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Settings, Save, CheckCircle2, AlertCircle, Loader2, ShieldCheck, Cloud } from 'lucide-react';

interface SettingsState {
  baseDomain: string;
  deploymentMode: 'CUSTOM_NGINX_PROXY' | 'NGINX_HOST';
  deploymentRoot: string;
  nginxSitesAvailable: string;
  nginxSitesEnabled: string;
  certbotEmail: string;
  sslMode: string;
  wildcardCertPath: string;
  wildcardKeyPath: string;
  dnsMode: 'WILDCARD' | 'CLOUDFLARE_API' | 'WILDCARD_OR_API' | 'DISABLED';
  cloudflareProxied: boolean;
  maxZipSizeMb: number;
  maxExtractedSizeMb: number;
  maxFileCount: number;
  autoListInProducts: boolean;
}

interface CloudflareEnvReadiness {
  configured: boolean;
  tokenPresent: boolean;
  zoneIdPresent: boolean;
  domain: string | null;
  serverIpConfigured: boolean;
}

export default function ProductDeploymentSettingsPage() {
  const [form, setForm] = useState<SettingsState | null>(null);
  const [cfEnv, setCfEnv] = useState<CloudflareEnvReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    fetch('/api/admin/product-deployments/settings')
      .then((r) => r.json())
      .then((data) => {
        if (data.settings) {
          setForm({
            baseDomain: data.settings.baseDomain,
            deploymentMode:
              data.settings.deploymentMode === 'NGINX_HOST' ? 'NGINX_HOST' : 'CUSTOM_NGINX_PROXY',
            deploymentRoot: data.settings.deploymentRoot,
            nginxSitesAvailable: data.settings.nginxSitesAvailable,
            nginxSitesEnabled: data.settings.nginxSitesEnabled,
            certbotEmail: data.settings.certbotEmail,
            sslMode: data.settings.sslMode,
            wildcardCertPath: data.settings.wildcardCertPath || '',
            wildcardKeyPath: data.settings.wildcardKeyPath || '',
            dnsMode: (data.settings.dnsMode as SettingsState['dnsMode']) || 'WILDCARD_OR_API',
            cloudflareProxied: data.settings.cloudflareProxied ?? true,
            maxZipSizeMb: data.settings.maxZipSizeMb,
            maxExtractedSizeMb: data.settings.maxExtractedSizeMb,
            maxFileCount: data.settings.maxFileCount,
            autoListInProducts: Boolean(data.settings.autoListInProducts),
          });
        }
        if (data.cloudflareEnv) {
          setCfEnv(data.cloudflareEnv);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/product-deployments/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save settings');
      setNotice({ type: 'success', message: 'Deployment settings saved successfully.' });
    } catch (err) {
      setNotice({ type: 'error', message: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !form) return <div className="h-96 bg-gray-100 rounded-2xl animate-pulse" />;

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/admin/product-deployments"
          className="w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-100"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-french_blue to-bright_teal_blue flex items-center justify-center">
          <Settings className="w-4 h-4 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Product Deployment Settings</h1>
          <p className="text-xs text-gray-500">
            Configure wildcard base domain, Nginx paths, Certbot SSL automation, and archive limits.
          </p>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 p-3.5 rounded-xl border text-xs font-medium ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{notice.message}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-6">
        <div className="p-4 rounded-xl bg-light_cyan/40 border border-turquoise_surf/30 text-xs text-slate-700 space-y-1.5">
          <p className="font-bold text-deep_twilight">Custom Nginx Proxy + Coolify Container Setup</p>
          <p>
            When your Next.js app runs in <strong>Coolify</strong> (port <code className="bg-white px-1 rounded font-mono">3011</code>) behind a <strong>custom Nginx reverse proxy</strong>, keep <strong>Custom Nginx Reverse Proxy → App Subdomain Router</strong> selected. Point your host Nginx wildcard <code className="bg-white px-1.5 py-0.5 rounded font-mono">server_name {form.baseDomain} *.{form.baseDomain};</code> to <code className="bg-white px-1 rounded font-mono">127.0.0.1:3011</code> with <code className="bg-white px-1 rounded font-mono">proxy_set_header Host $host;</code> and mount persistent storage at <code className="bg-white px-1.5 py-0.5 rounded font-mono">/app/storage</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-gray-700 mb-1">Deployment Engine Mode</label>
            <select
              value={form.deploymentMode}
              onChange={(e) => setForm({ ...form, deploymentMode: e.target.value as 'CUSTOM_NGINX_PROXY' | 'NGINX_HOST' })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white"
            >
              <option value="CUSTOM_NGINX_PROXY">Custom Nginx Reverse Proxy → App Subdomain Router (Coolify Port 3011)</option>
              <option value="NGINX_HOST">Direct Host Nginx Static Files + Certbot CLI (Mounted /var/www)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Wildcard Base Domain</label>
            <input
              value={form.baseDomain}
              onChange={(e) => setForm({ ...form, baseDomain: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-mono"
            />
            <p className="text-[11px] text-gray-400 mt-1">Example: nutritionalreviews.org (generates productname.nutritionalreviews.org)</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Deployment Root Directory</label>
            <input
              value={form.deploymentRoot}
              onChange={(e) => setForm({ ...form, deploymentRoot: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Nginx sites-available</label>
            <input
              value={form.nginxSitesAvailable}
              onChange={(e) => setForm({ ...form, nginxSitesAvailable: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Nginx sites-enabled</label>
            <input
              value={form.nginxSitesEnabled}
              onChange={(e) => setForm({ ...form, nginxSitesEnabled: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-mono"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-gray-100 space-y-4">
          <h2 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-french_blue" />
            Let&apos;s Encrypt / Certbot SSL Configuration
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">SSL Provisioning Mode</label>
              <select
                value={form.sslMode}
                onChange={(e) => setForm({ ...form, sslMode: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white"
              >
                <option value="WILDCARD_OR_INDIVIDUAL">Wildcard First, Fallback Individual Certbot</option>
                <option value="WILDCARD">Wildcard Certificate Only (*.domain.com)</option>
                <option value="INDIVIDUAL">Individual Certbot Certificate per Subdomain</option>
                <option value="DISABLED">Disabled (HTTP Only)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Certbot Contact Email</label>
              <input
                type="email"
                value={form.certbotEmail}
                onChange={(e) => setForm({ ...form, certbotEmail: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Wildcard Cert Path (optional)</label>
              <input
                value={form.wildcardCertPath}
                onChange={(e) => setForm({ ...form, wildcardCertPath: e.target.value })}
                placeholder={`/etc/letsencrypt/live/${form.baseDomain}/fullchain.pem`}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Wildcard Key Path (optional)</label>
              <input
                value={form.wildcardKeyPath}
                onChange={(e) => setForm({ ...form, wildcardKeyPath: e.target.value })}
                placeholder={`/etc/letsencrypt/live/${form.baseDomain}/privkey.pem`}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-mono"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-gray-100 space-y-4">
          <h2 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
            <Cloud className="w-4 h-4 text-orange-500" />
            Cloudflare DNS Integration
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">DNS Resolution Mode</label>
              <select
                value={form.dnsMode}
                onChange={(e) => setForm({ ...form, dnsMode: e.target.value as SettingsState['dnsMode'] })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white"
              >
                <option value="WILDCARD_OR_API">Wildcard First, Fallback Cloudflare API (Recommended)</option>
                <option value="WILDCARD">Wildcard DNS Only (*.{form.baseDomain})</option>
                <option value="CLOUDFLARE_API">Cloudflare API Individual A Record per Subdomain</option>
                <option value="DISABLED">Disabled</option>
              </select>
            </div>

            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.cloudflareProxied}
                  onChange={(e) => setForm({ ...form, cloudflareProxied: e.target.checked })}
                  className="w-4 h-4 rounded"
                />
                Enable Cloudflare Proxy (Orange Cloud) for API-managed records
              </label>
            </div>
          </div>

          {cfEnv && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-gray-200/80 text-xs space-y-2">
              <p className="font-semibold text-gray-700">Server Environment Variables (.env — never exposed to browser):</p>
              <div className="flex flex-wrap gap-2">
                {[
                  ['CLOUDFLARE_API_TOKEN', cfEnv.tokenPresent],
                  ['CLOUDFLARE_ZONE_ID', cfEnv.zoneIdPresent],
                  ['CLOUDFLARE_DOMAIN', Boolean(cfEnv.domain)],
                  ['DEPLOYMENT_SERVER_IP', cfEnv.serverIpConfigured],
                ].map(([envKey, ok]) => (
                  <span
                    key={String(envKey)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-[11px] font-semibold border ${
                      ok
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    {ok ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                    {String(envKey)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-gray-100 space-y-4">
          <h2 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
            Archive Security & Catalog Defaults
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Max ZIP Upload (MB)</label>
              <input
                type="number"
                min={1}
                max={250}
                value={form.maxZipSizeMb}
                onChange={(e) => setForm({ ...form, maxZipSizeMb: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Max Extracted Size (MB)</label>
              <input
                type="number"
                min={5}
                max={1000}
                value={form.maxExtractedSizeMb}
                onChange={(e) => setForm({ ...form, maxExtractedSizeMb: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Max File Count</label>
              <input
                type="number"
                min={10}
                max={10000}
                value={form.maxFileCount}
                onChange={(e) => setForm({ ...form, maxFileCount: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.autoListInProducts}
              onChange={(e) => setForm({ ...form, autoListInProducts: e.target.checked })}
              className="w-4 h-4 rounded"
            />
            Automatically list deployed HTML products in the public Products catalog (/products) by default
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-french_blue to-bright_teal_blue text-white text-sm font-semibold shadow-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Deployment Settings
          </button>
        </div>
      </form>
    </div>
  );
}
