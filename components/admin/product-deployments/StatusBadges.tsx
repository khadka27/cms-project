'use client';

import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  ShieldCheck,
  ShieldAlert,
  ShieldOff,
  RotateCcw,
  FileCode2,
  Cloud,
  CloudOff,
} from 'lucide-react';

const IN_PROGRESS_STATUSES = new Set([
  'QUEUED',
  'VALIDATING',
  'EXTRACTING',
  'DEPLOYING',
  'SSL_PENDING',
]);

export function isDeploymentInProgress(status: string): boolean {
  return IN_PROGRESS_STATUSES.has(status);
}

export function DeploymentStatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'DEPLOYED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          Deployed
        </span>
      );
    case 'FAILED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
          <AlertCircle className="w-3.5 h-3.5 text-red-600" />
          Failed
        </span>
      );
    case 'ROLLED_BACK':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
          Rolled Back
        </span>
      );
    case 'QUEUED':
    case 'VALIDATING':
    case 'EXTRACTING':
    case 'DEPLOYING':
    case 'SSL_PENDING':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-light_cyan/60 text-french_blue border border-turquoise_surf/40">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-bright_teal_blue" />
          {status.replace('_', ' ')}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
          <FileCode2 className="w-3.5 h-3.5 text-slate-500" />
          Draft
        </span>
      );
  }
}

export function SslStatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'ACTIVE':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          SSL Active
        </span>
      );
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          <Clock className="w-3.5 h-3.5 text-amber-600" />
          Pending
        </span>
      );
    case 'FAILED':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
          <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
          Failed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200">
          <ShieldOff className="w-3.5 h-3.5 text-slate-400" />
          None
        </span>
      );
  }
}

export function DnsStatusBadge({
  status,
  proxied = true,
}: {
  status: string;
  proxied?: boolean;
}) {
  switch (status) {
    case 'WILDCARD':
      return (
        <span
          title="Routed through wildcard DNS (*.domain)"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200"
        >
          <Cloud className="w-3.5 h-3.5 text-sky-600" />
          Wildcard{proxied ? ' · CF' : ''}
        </span>
      );
    case 'ACTIVE':
      return (
        <span
          title={proxied ? 'Cloudflare Proxied DNS Active' : 'Cloudflare DNS Active (DNS Only)'}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200"
        >
          <Cloud className="w-3.5 h-3.5 text-orange-500" />
          {proxied ? 'CF Proxied' : 'DNS Active'}
        </span>
      );
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
          DNS Sync
        </span>
      );
    case 'FAILED':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
          <CloudOff className="w-3.5 h-3.5 text-red-600" />
          DNS Failed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200">
          <CloudOff className="w-3.5 h-3.5 text-slate-400" />
          Pending
        </span>
      );
  }
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
