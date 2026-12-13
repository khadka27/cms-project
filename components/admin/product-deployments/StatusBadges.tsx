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
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap shrink-0">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          Deployed
        </span>
      );
    case 'FAILED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200/80 whitespace-nowrap shrink-0">
          <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
          Failed
        </span>
      );
    case 'ROLLED_BACK':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200/80 whitespace-nowrap shrink-0">
          <RotateCcw className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          Rolled Back
        </span>
      );
    case 'QUEUED':
    case 'VALIDATING':
    case 'EXTRACTING':
    case 'DEPLOYING':
    case 'SSL_PENDING':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-light_cyan/70 text-french_blue border border-turquoise_surf/40 whitespace-nowrap shrink-0">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-bright_teal_blue shrink-0" />
          {status.replace('_', ' ')}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
          <FileCode2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          Draft
        </span>
      );
  }
}

export function SslStatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'ACTIVE':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50/90 text-emerald-700 border border-emerald-200/80 whitespace-nowrap shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          SSL Active
        </span>
      );
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          SSL Pending
        </span>
      );
    case 'FAILED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200/80 whitespace-nowrap shrink-0">
          <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
          SSL Failed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200 whitespace-nowrap shrink-0">
          <ShieldOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          No SSL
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
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap shrink-0"
        >
          <Cloud className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          Wildcard{proxied ? ' · CF' : ''}
        </span>
      );
    case 'ACTIVE':
      return (
        <span
          title={proxied ? 'Cloudflare Proxied DNS Active' : 'Cloudflare DNS Active (DNS Only)'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200/80 whitespace-nowrap shrink-0"
        >
          <Cloud className="w-3.5 h-3.5 text-orange-500 shrink-0" />
          {proxied ? 'CF Proxied' : 'DNS Active'}
        </span>
      );
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 whitespace-nowrap shrink-0">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />
          DNS Sync
        </span>
      );
    case 'FAILED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200/80 whitespace-nowrap shrink-0">
          <CloudOff className="w-3.5 h-3.5 text-red-600 shrink-0" />
          DNS Failed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200 whitespace-nowrap shrink-0">
          <CloudOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          DNS Pending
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
