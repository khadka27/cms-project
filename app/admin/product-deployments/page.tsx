'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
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
  Copy,
  Check,
  RefreshCw,
  LayoutGrid,
  List,
  ShieldCheck,
  Activity,
  Cloud,
  AlertTriangle,
  Layers,
  FileCode2,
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

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-admin-mono',
});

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
  coverImage: string | null;
  shortDescription: string | null;
  price: number;
  lastError: string | null;
  updatedAt: string;
  deployedAt: string | null;
  product?: { id: string; slug: string; status: string } | null;
  _count?: { versions: number; logs: number };
}

interface RuntimeSummary {
  baseDomain: string;
  deploymentRoot: string;
  storageRoot?: string;
  isPersistentMount?: boolean;
  persistentMountPoint?: string | null;
  mode: string;
  sslMode: string;
  dnsMode?: string;
  cloudflareConfigured?: boolean;
}

function ProductThumb({
  title,
  coverImage,
  size = 'sm',
}: {
  title: string;
  coverImage: string | null;
  size?: 'sm' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (coverImage && !imgFailed) {
    return (
      <div
        className={
          size === 'lg'
            ? 'relative w-full h-full bg-slate-900'
            : 'relative w-11 h-11 rounded-xl overflow-hidden border border-slate-200/80 shrink-0 bg-slate-100'
        }
      >
        <Image
          src={coverImage}
          alt={title}
          fill
          unoptimized
          onError={() => setImgFailed(true)}
          className="object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={
        size === 'lg'
          ? 'w-full h-full bg-gradient-to-br from-deep_twilight via-french_blue to-bright_teal_blue flex items-center justify-center'
          : 'w-11 h-11 rounded-xl bg-gradient-to-br from-french_blue/10 via-bright_teal_blue/15 to-light_cyan/60 border border-bright_teal_blue/20 flex items-center justify-center shrink-0'
      }
    >
      <Globe className={size === 'lg' ? 'w-10 h-10 text-white/80' : 'w-5 h-5 text-french_blue'} />
    </div>
  );
}

function DeleteDeploymentDialog({
  dep,
  onConfirm,
}: {
  dep: ProductDeploymentRow;
  onConfirm: (dep: ProductDeploymentRow) => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <button
          type="button"
          title="Delete Deployment"
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent className="rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete product deployment?</AlertDialogTitle>
          <AlertDialogDescription>
            This will remove deployed files, uploaded archives, logs, Cloudflare managed DNS records (if any), and the
            linked catalog listing for <strong>{dep.subdomain}</strong>.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => onConfirm(dep)}
            className="rounded-xl bg-red-500 hover:bg-red-600 text-white border-0"
          >
            Delete Permanently
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeploymentActionBar({
  dep,
  busy,
  active,
  onDeploy,
  onDelete,
}: {
  dep: ProductDeploymentRow;
  busy: boolean;
  active: boolean;
  onDeploy: (dep: ProductDeploymentRow, isRedeploy: boolean) => void;
  onDelete: (dep: ProductDeploymentRow) => void;
}) {
  const isDeployed = dep.status === 'DEPLOYED';

  return (
    <div className="flex items-center justify-end gap-1 flex-wrap">
      {isDeployed ? (
        <a
          href={dep.deploymentUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Open Live Product"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <span>Live</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      ) : (
        <button
          type="button"
          disabled={busy || active}
          onClick={() => onDeploy(dep, false)}
          title="Deploy Now"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-french_blue hover:bg-deep_twilight disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
        >
          {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Rocket className="w-3 h-3" />}
          <span>Deploy</span>
        </button>
      )}

      <div className="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-50/70 p-0.5">
        <Link
          href={`/admin/product-deployments/${dep.id}/preview`}
          title="Preview Sandboxed Site"
          className="p-1.5 rounded-md text-slate-600 hover:text-french_blue hover:bg-white transition-colors"
        >
          <Eye className="w-3.5 h-3.5" />
        </Link>

        {isDeployed && (
          <button
            type="button"
            disabled={busy || active}
            onClick={() => onDeploy(dep, true)}
            title="Redeploy"
            className="p-1.5 rounded-md text-slate-600 hover:text-emerald-600 hover:bg-white disabled:opacity-40 transition-colors cursor-pointer"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
          </button>
        )}

        <Link
          href={`/admin/product-deployments/${dep.id}`}
          title="Manage / Update / Files"
          className="p-1.5 rounded-md text-slate-600 hover:text-bright_teal_blue hover:bg-white transition-colors"
        >
          <Wrench className="w-3.5 h-3.5" />
        </Link>

        <Link
          href={`/admin/product-deployments/${dep.id}/logs`}
          title="Deployment Logs"
          className="p-1.5 rounded-md text-slate-600 hover:text-french_blue hover:bg-white transition-colors"
        >
          <FileText className="w-3.5 h-3.5" />
        </Link>

        <Link
          href={`/admin/product-deployments/${dep.id}/versions`}
          title="Version History"
          className="p-1.5 rounded-md text-slate-600 hover:text-french_blue hover:bg-white transition-colors"
        >
          <History className="w-3.5 h-3.5" />
        </Link>

        <DeleteDeploymentDialog dep={dep} onConfirm={onDelete} />
      </div>
    </div>
  );
}

export default function ProductDeploymentsDashboard() {
  const [deployments, setDeployments] = useState<ProductDeploymentRow[]>([]);
  const [settings, setSettings] = useState<RuntimeSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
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
        setLoading(false);
        setRefreshing(false);
      }
    },
    [search, statusFilter]
  );

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (statusFilter !== 'ALL') params.set('status', statusFilter);

    fetch(`/api/admin/product-deployments?${params.toString()}`)
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok && data.deployments) {
          setDeployments(data.deployments);
          setSettings(data.settings || null);
        }
      })
      .catch((err) => {
        console.error('Failed to load product deployments:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [search, statusFilter]);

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

  const handleCopyUrl = async (dep: ProductDeploymentRow) => {
    try {
      await navigator.clipboard.writeText(dep.deploymentUrl);
      setCopiedId(dep.id);
      setTimeout(() => setCopiedId((curr) => (curr === dep.id ? null : curr)), 1800);
    } catch {
      showNotice('error', 'Could not copy URL to clipboard');
    }
  };

  const handleDeployOrRedeploy = async (dep: ProductDeploymentRow, isRedeploy: boolean) => {
    setBusyId(dep.id);
    try {
      const endpoint = isRedeploy
        ? `/api/admin/product-deployments/${dep.id}/redeploy`
        : `/api/admin/product-deployments/${dep.id}/deploy`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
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
  const totalStorageBytes = deployments.reduce((sum, d) => sum + (d.totalBytes || 0), 0);
  const catalogListedCount = deployments.filter((d) => d.listInProducts).length;

  return (
    <div className={`${jakarta.className} ${jetbrainsMono.variable} space-y-5 w-full text-slate-900`}>
      {/* Crisp Full-Width Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#0077B6]/10 border border-[#0077B6]/20 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5 text-[#0077B6]" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Product HTML Deployments
              </h1>
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#0077B6]/10 border border-[#0077B6]/20 text-[#0077B6]"
                style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#0077B6]" />
                {settings ? `*.${settings.baseDomain}` : '*.nutritionalreviews.org'}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap mt-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                <Activity className="w-3.5 h-3.5 text-[#0077B6]" />
                Mode: <strong className="uppercase">{settings?.mode || 'proxy'}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                <Cloud className="w-3.5 h-3.5 text-orange-500" />
                {settings?.cloudflareConfigured ? 'Cloudflare DNS Ready' : 'DNS Wildcard'}
              </span>
              {settings?.deploymentRoot && (
                <span
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px]"
                  style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                  title={
                    settings.isPersistentMount
                      ? `Persisted on mounted volume (${settings.persistentMountPoint})`
                      : 'Storage folder (mount /app/storage in Coolify Persistent Storage)'
                  }
                >
                  {settings.deploymentRoot}
                </span>
              )}
              {settings?.isPersistentMount && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Persistent Volume ({settings.persistentMountPoint})
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <Link
            href="/admin/product-deployments/settings"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold transition-all"
          >
            <Settings className="w-4 h-4" />
            <span>Settings</span>
          </Link>
          <Link
            href="/admin/product-deployments/new"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-[#0077B6] text-white text-xs font-semibold shadow-xs transition-colors"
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

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-4 flex items-center justify-between gap-3 hover:border-bright_teal_blue/40 transition-colors">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Products</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{totalCount}</p>
            <p className="text-[11px] text-slate-400 mt-1">
              {catalogListedCount} catalog listed · {formatBytes(totalStorageBytes)}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-french_blue/15 to-bright_teal_blue/20 text-french_blue flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-4 flex items-center justify-between gap-3 hover:border-emerald-300/70 transition-colors">
          <div>
            <p className="text-xs font-medium text-slate-500">Live Subdomains</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{deployedCount}</p>
            <p className="text-[11px] text-emerald-600 font-medium mt-1">
              {totalCount > 0 ? `${Math.round((deployedCount / totalCount) * 100)}% online` : 'Ready to deploy'}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-4 flex items-center justify-between gap-3 hover:border-sky-300/70 transition-colors">
          <div>
            <p className="text-xs font-medium text-slate-500">Worker Queue</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{queuedCount}</p>
            <p className="text-[11px] text-slate-400 mt-1">
              {queuedCount > 0 ? 'Processing deployments…' : 'Worker idle & ready'}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-sky-50 text-bright_teal_blue border border-sky-100 flex items-center justify-center shrink-0">
            {queuedCount > 0 ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Activity className="w-5 h-5" />
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-4 flex items-center justify-between gap-3 hover:border-amber-300/70 transition-colors">
          <div>
            <p className="text-xs font-medium text-slate-500">Health / Alerts</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{failedCount}</p>
            <p className={`text-[11px] font-medium mt-1 ${failedCount > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
              {failedCount > 0 ? `${failedCount} need attention` : 'All SSL & sites healthy'}
            </p>
          </div>
          <div
            className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
              failedCount > 0
                ? 'bg-red-50 text-red-600 border-red-100'
                : 'bg-emerald-50 text-emerald-600 border-emerald-100'
            }`}
          >
            {failedCount > 0 ? <AlertTriangle className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
          </div>
        </div>
      </div>

      {/* Search, Filter Tabs, Refresh & View Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-3 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product title, slug, or subdomain…"
            className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-bright_teal_blue/50 focus:border-bright_teal_blue bg-slate-50/50 focus:bg-white transition-colors"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-between md:justify-end">
          <div className="flex gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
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
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  statusFilter === val
                    ? 'bg-white shadow-xs text-french_blue'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              title="Refresh list"
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <div className="hidden md:flex items-center p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="Compact Table View"
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'table' ? 'bg-white shadow-xs text-french_blue' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title="Visual Card Grid"
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'grid' ? 'bg-white shadow-xs text-french_blue' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-white border border-slate-100 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : deployments.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs py-16 flex flex-col items-center gap-3 text-slate-400">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center">
            <Globe className="w-7 h-7 text-slate-300" />
          </div>
          <p className="text-sm font-semibold text-slate-600">
            {search || statusFilter !== 'ALL'
              ? 'No product deployments match your filters'
              : 'No HTML product deployments yet'}
          </p>
          <Link
            href="/admin/product-deployments/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-french_blue text-white text-xs font-semibold hover:bg-deep_twilight transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload your first HTML product ZIP
          </Link>
        </div>
      ) : (
        <>
          {/* Desktop Zero-Overflow Table */}
          {viewMode === 'table' && (
            <div className="hidden md:block bg-white rounded-2xl border border-slate-200/70 shadow-sm overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-deep_twilight via-french_blue to-turquoise_surf" />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/90 border-b border-slate-200/70 text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Product</th>
                      <th className="text-left px-4 py-3 font-semibold">Subdomain &amp; Live URL</th>
                      <th className="text-left px-4 py-3 font-semibold">Status</th>
                      <th className="text-left px-4 py-3 font-semibold">Network &amp; SSL</th>
                      <th className="text-left px-4 py-3 font-semibold">Release</th>
                      <th className="text-right px-4 py-3 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deployments.map((dep) => {
                      const busy = busyId === dep.id;
                      const active = isDeploymentInProgress(dep.status);
                      const copied = copiedId === dep.id;

                      return (
                        <tr key={dep.id} className="hover:bg-sky-50/35 transition-colors group">
                          {/* Product + Slug + Files + Catalog */}
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <ProductThumb title={dep.title} coverImage={dep.coverImage} />
                              <div className="min-w-0">
                                <Link
                                  href={`/admin/product-deployments/${dep.id}`}
                                  className="font-semibold text-slate-900 hover:text-[#0077B6] line-clamp-1 block leading-snug"
                                  title={dep.title}
                                >
                                  {dep.title}
                                </Link>
                                <div className="flex items-center gap-1.5 mt-1 flex-wrap text-[11px]">
                                  <span
                                    className="text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded"
                                    style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                                  >
                                    /{dep.slug}
                                  </span>
                                  <span className="text-slate-400 whitespace-nowrap">
                                    {dep.fileCount} files · {formatBytes(dep.totalBytes)}
                                  </span>
                                  {dep.listInProducts && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#0077B6]/10 text-[#0077B6] font-semibold whitespace-nowrap">
                                      <Package className="w-2.5 h-2.5" /> Listed
                                    </span>
                                  )}
                                </div>
                                {dep.lastError && (
                                  <p className="text-[11px] text-red-500 line-clamp-1 mt-1" title={dep.lastError}>
                                    {dep.lastError}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Subdomain & Copyable URL */}
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-1.5">
                              {dep.status === 'DEPLOYED' ? (
                                <a
                                  href={dep.deploymentUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={dep.deploymentUrl}
                                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0077B6] hover:underline"
                                >
                                  <span>{dep.subdomain}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              ) : (
                                <span
                                  className="text-xs text-slate-500"
                                  style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                                  title={dep.subdomain}
                                >
                                  {dep.subdomain}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleCopyUrl(dep)}
                                title="Copy full deployment URL"
                                className="p-1 rounded-md text-slate-400 hover:text-[#0077B6] hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                              >
                                {copied ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-400">
                              <FileCode2 className="w-3 h-3 shrink-0 text-slate-400" />
                              <span style={{ fontFamily: 'var(--font-admin-mono), monospace' }}>
                                {dep.mainHtmlFile}
                              </span>
                            </div>
                          </td>

                          {/* Status */}
                          <td className="px-4 py-3.5">
                            <DeploymentStatusBadge status={dep.status} />
                          </td>

                          {/* Cloudflare DNS + SSL */}
                          <td className="px-4 py-3.5">
                            <div className="flex flex-col 2xl:flex-row 2xl:items-center items-start gap-1.5">
                              <DnsStatusBadge status={dep.dnsStatus || 'NONE'} proxied={dep.dnsProxied} />
                              <SslStatusBadge status={dep.sslStatus} />
                            </div>
                          </td>

                          {/* Version & Updated */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-bold border border-slate-200/70">
                                v{dep.currentVersion}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {new Date(dep.updatedAt).toLocaleString('en-GB', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          </td>

                          {/* Always-Visible Actions */}
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <DeploymentActionBar
                              dep={dep}
                              busy={busy}
                              active={active}
                              onDeploy={handleDeployOrRedeploy}
                              onDelete={handleDelete}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Visual Cards View (shown on mobile always, or on desktop when grid toggle selected) */}
          <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4' : 'grid grid-cols-1 gap-4 md:hidden'}>
            {deployments.map((dep) => {
              const busy = busyId === dep.id;
              const active = isDeploymentInProgress(dep.status);
              const copied = copiedId === dep.id;

              return (
                <div
                  key={dep.id}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md hover:border-bright_teal_blue/40 transition-all overflow-hidden flex flex-col"
                >
                  {/* Visual Top Header */}
                  <div className="relative h-24 bg-slate-900 overflow-hidden">
                    <ProductThumb title={dep.title} coverImage={dep.coverImage} size="lg" />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/25 to-transparent" />
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-black/45 backdrop-blur-sm text-white font-mono text-[11px] font-bold border border-white/15">
                        v{dep.currentVersion}
                      </span>
                      {dep.listInProducts && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/90 text-deep_twilight text-[11px] font-semibold">
                          <Package className="w-3 h-3 text-french_blue" /> Catalog Listed
                        </span>
                      )}
                    </div>
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                      <Link
                        href={`/admin/product-deployments/${dep.id}`}
                        className="text-white font-bold text-base truncate hover:underline"
                      >
                        {dep.title}
                      </Link>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="p-4 space-y-3 flex-1">
                    {/* Subdomain Bar */}
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70">
                      <a
                        href={dep.deploymentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-mono font-semibold text-french_blue hover:underline truncate"
                        title={dep.deploymentUrl}
                      >
                        {dep.subdomain}
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(dep)}
                        className="p-1 rounded-md text-slate-400 hover:text-french_blue hover:bg-white cursor-pointer shrink-0"
                        title="Copy URL"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {/* Status & Network Badges */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <DeploymentStatusBadge status={dep.status} />
                      <DnsStatusBadge status={dep.dnsStatus || 'NONE'} proxied={dep.dnsProxied} />
                      <SslStatusBadge status={dep.sslStatus} />
                    </div>

                    {dep.lastError && (
                      <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-2.5 py-1.5 line-clamp-2">
                        {dep.lastError}
                      </p>
                    )}

                    {/* Meta row */}
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                      <span>
                        {dep.fileCount} files · {formatBytes(dep.totalBytes)}
                      </span>
                      <span>
                        {new Date(dep.updatedAt).toLocaleString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>

                  {/* Card Action Footer */}
                  <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100">
                    <DeploymentActionBar
                      dep={dep}
                      busy={busy}
                      active={active}
                      onDeploy={handleDeployOrRedeploy}
                      onDelete={handleDelete}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
