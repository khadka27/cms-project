'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  Globe,
  Plus,
  Search,
  Settings,
  Eye,
  Rocket,
  RotateCcw,
  FileText,
  History,
  Trash2,
  ExternalLink,
  Wrench,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Package,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  DeploymentStatusBadge,
  SslStatusBadge,
  DnsStatusBadge,
  isDeploymentInProgress,
  formatBytes,
} from '@/components/admin/product-deployments/StatusBadges';

interface ProductDeploymentRow {
  id: string;
  title: string;
  slug: string;
  subdomain: string;
  originalFilename: string;
  mainHtmlFile: string;
  fileCount: number;
  totalBytes: number;
  deploymentUrl: string;
  previewUrl: string;
  status: string;
  sslStatus: string;
  dnsStatus: string;
  dnsProxied: boolean;
  cloudflareManaged: boolean;
  dnsError: string | null;
  currentVersion: number;
  listInProducts: boolean;
  lastError: string | null;
  updatedAt: string;
  deployedAt: string | null;
  product?: { id: string; slug: string; status: string } | null;
  _count?: { versions: number; logs: number };
}

interface RuntimeSummary {
  baseDomain: string;
  deploymentRoot: string;
  mode: string;
  sslMode: string;
}

export default function ProductDeploymentsDashboard() {
  const [deployments, setDeployments] = useState<ProductDeploymentRow[]>([]);
  const [settings, setSettings] = useState<RuntimeSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);

      const res = await fetch(`/api/admin/product-deployments?${params.toString()}`);
      const data = await res.json();
      if (res.ok && data.deployments) {
        setDeployments(data.deployments);
        setSettings(data.settings || null);
      }
    } catch (err) {
      console.error('Failed to load product deployments:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  // Auto-poll when any deployment job is active
  const hasActive = deployments.some((d) => isDeploymentInProgress(d.status));
  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(() => {
      void load(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [hasActive, load]);

  const showNotice = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  };

  const handleDeployOrRedeploy = async (dep: ProductDeploymentRow, isRedeploy: boolean) => {
    setBusyId(dep.id);
    try {
      const endpoint = isRedeploy
        ? `/api/admin/product-deployments/${dep.id}/redeploy`
        : `/api/admin/product-deployments/${dep.id}/deploy`;
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to enqueue deployment');
      }
      showNotice('success', `${isRedeploy ? 'Redeploy' : 'Deploy'} job queued for ${dep.subdomain}`);
      await load(true);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (dep: ProductDeploymentRow) => {
    setBusyId(dep.id);
    try {
      const res = await fetch(`/api/admin/product-deployments/${dep.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete deployment');
      showNotice('success', `Deleted deployment "${dep.title}" and cleaned up configuration.`);
      await load();
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusyId(null);
    }
  };

  const totalCount = deployments.length;
  const deployedCount = deployments.filter((d) => d.status === 'DEPLOYED').length;
  const queuedCount = deployments.filter((d) => isDeploymentInProgress(d.status)).length;
  const failedCount = deployments.filter((d) => d.status === 'FAILED' || d.sslStatus === 'FAILED').length;

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-french_blue to-bright_teal_blue flex items-center justify-center shadow-sm">
            <Globe className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">Product HTML Deployments</h1>
            <p className="text-gray-500 text-xs mt-0.5">
              {settings
                ? `Base Domain: *.${settings.baseDomain} · Mode: ${settings.mode.toUpperCase()} · Root: ${settings.deploymentRoot}`
                : 'Upload ZIP static product sites and deploy to isolated subdomains'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/admin/product-deployments/settings"
            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-gray-200 hover:border-bright_teal_blue text-gray-700 hover:text-french_blue rounded-xl text-sm font-medium transition-colors shadow-2xs"
          >
            <Settings className="w-4 h-4" />
            <span>Settings</span>
          </Link>
          <Link
            href="/admin/product-deployments/new"
            className="flex items-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-french_blue to-bright_teal_blue hover:from-deep_twilight hover:to-french_blue text-white rounded-xl text-sm font-medium transition-all shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Product ZIP</span>
          </Link>
        </div>
      </div>

      {/* Toast Notice */}
      {toast && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-xs font-medium shadow-xs ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Products', value: totalCount, accent: 'from-french_blue to-bright_teal_blue' },
          { label: 'Live Subdomains', value: deployedCount, accent: 'from-emerald-500 to-teal-500' },
          { label: 'Worker Queue', value: queuedCount, accent: 'from-bright_teal_blue to-turquoise_surf' },
          { label: 'Failures / Alerts', value: failedCount, accent: 'from-red-500 to-amber-500' },
        ].map((stat) => (
          <div key={stat.label} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className={`h-1 bg-gradient-to-r ${stat.accent}`} />
            <div className="p-4">
              <p className="text-2xl font-bold text-gray-900 tabular-nums">{stat.value}</p>
              <p className="text-xs text-gray-500 mt-0.5">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Search & Status Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <div className="relative flex-1 min-w-56">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product title, slug, or subdomain…"
            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-bright_teal_blue bg-white"
          />
        </div>

        <div className="flex gap-1 p-1 bg-gray-100 rounded-xl overflow-x-auto">
          {[
            ['ALL', 'All'],
            ['DEPLOYED', 'Deployed'],
            ['QUEUED', 'Queued'],
            ['DRAFT', 'Draft'],
            ['FAILED', 'Failed'],
          ].map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                statusFilter === val
                  ? 'bg-white shadow text-gray-900'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 bg-gray-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="h-0.5 bg-gradient-to-r from-french_blue via-bright_teal_blue to-turquoise_surf" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[1040px]">
              <thead className="bg-gray-50 border-b border-gray-100 text-xs">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Product</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Slug</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Subdomain</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Deployment URL</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Status</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Cloudflare DNS</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">SSL</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Version</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Last Updated</th>
                  <th className="text-right px-4 py-3 font-semibold text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {deployments.map((dep) => {
                  const busy = busyId === dep.id;
                  const active = isDeploymentInProgress(dep.status);

                  return (
                    <tr key={dep.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5 max-w-[240px]">
                        <Link
                          href={`/admin/product-deployments/${dep.id}`}
                          className="font-semibold text-gray-900 hover:text-french_blue line-clamp-1 block"
                        >
                          {dep.title}
                        </Link>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-gray-400">
                          <span>{dep.fileCount} files ({formatBytes(dep.totalBytes)})</span>
                          {dep.listInProducts && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-light_cyan/50 text-french_blue font-medium">
                              <Package className="w-2.5 h-2.5" /> Listed
                            </span>
                          )}
                        </div>
                        {dep.lastError && (
                          <p className="text-[11px] text-red-500 line-clamp-1 mt-0.5" title={dep.lastError}>
                            {dep.lastError}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 font-mono text-xs text-gray-600">{dep.slug}</td>

                      <td className="px-4 py-3.5 font-mono text-xs text-slate-700">{dep.subdomain}</td>

                      <td className="px-4 py-3.5">
                        {dep.status === 'DEPLOYED' ? (
                          <a
                            href={dep.deploymentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-bright_teal_blue hover:underline max-w-[200px] truncate"
                          >
                            <span className="truncate">{dep.deploymentUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <span className="text-xs text-gray-400">{dep.deploymentUrl}</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <DeploymentStatusBadge status={dep.status} />
                      </td>

                      <td className="px-4 py-3.5">
                        <DnsStatusBadge status={dep.dnsStatus || 'NONE'} proxied={dep.dnsProxied} />
                      </td>

                      <td className="px-4 py-3.5">
                        <SslStatusBadge status={dep.sslStatus} />
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-semibold">
                          v{dep.currentVersion}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-xs text-gray-500 whitespace-nowrap">
                        {new Date(dep.updatedAt).toLocaleString('es-ES', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/admin/product-deployments/${dep.id}/preview`}
                            title="Preview Sandboxed Site"
                            className="p-1.5 rounded-lg text-gray-500 hover:text-french_blue hover:bg-light_cyan/30 transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </Link>

                          <button
                            type="button"
                            disabled={busy || active}
                            onClick={() => handleDeployOrRedeploy(dep, dep.status === 'DEPLOYED')}
                            title={dep.status === 'DEPLOYED' ? 'Redeploy' : 'Deploy'}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 disabled:opacity-40 transition-colors cursor-pointer"
                          >
                            {busy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : dep.status === 'DEPLOYED' ? (
                              <RotateCcw className="w-4 h-4" />
                            ) : (
                              <Rocket className="w-4 h-4" />
                            )}
                          </button>

                          <Link
                            href={`/admin/product-deployments/${dep.id}`}
                            title="Manage / Update / Files"
                            className="p-1.5 rounded-lg text-gray-500 hover:text-bright_teal_blue hover:bg-light_cyan/30 transition-colors"
                          >
                            <Wrench className="w-4 h-4" />
                          </Link>

                          {dep.status === 'DEPLOYED' && (
                            <a
                              href={dep.deploymentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open Live Product"
                              className="p-1.5 rounded-lg text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}

                          <Link
                            href={`/admin/product-deployments/${dep.id}/logs`}
                            title="Deployment Logs"
                            className="p-1.5 rounded-lg text-gray-500 hover:text-french_blue hover:bg-light_cyan/30 transition-colors"
                          >
                            <FileText className="w-4 h-4" />
                          </Link>

                          <Link
                            href={`/admin/product-deployments/${dep.id}/versions`}
                            title="Version History"
                            className="p-1.5 rounded-lg text-gray-500 hover:text-french_blue hover:bg-light_cyan/30 transition-colors"
                          >
                            <History className="w-4 h-4" />
                          </Link>

                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <button
                                type="button"
                                title="Delete Deployment"
                                className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="rounded-2xl">
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete product deployment?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This will remove Nginx config, deployed files, uploaded archives, logs, and the linked catalog listing for{' '}
                                  <strong>{dep.subdomain}</strong>.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDelete(dep)}
                                  className="rounded-xl bg-red-500 hover:bg-red-600 text-white border-0"
                                >
                                  Delete Permanently
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {deployments.length === 0 && (
            <div className="py-16 flex flex-col items-center gap-3 text-gray-400">
              <div className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center">
                <Globe className="w-6 h-6 text-gray-300" />
              </div>
              <p className="text-sm font-medium">
                {search || statusFilter !== 'ALL'
                  ? 'No product deployments match your filters'
                  : 'No HTML product deployments yet'}
              </p>
              <Link
                href="/admin/product-deployments/new"
                className="text-xs font-semibold text-bright_teal_blue hover:underline"
              >
                Upload your first HTML product ZIP →
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
