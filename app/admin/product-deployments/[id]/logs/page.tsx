'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, FileText, RefreshCw } from 'lucide-react';
import { DeploymentStatusBadge, isDeploymentInProgress } from '@/components/admin/product-deployments/StatusBadges';

interface LogItem {
  id: string;
  version: number | null;
  level: 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS';
  step: string | null;
  message: string;
  details: string | null;
  createdAt: string;
}

export default function ProductDeploymentLogsPage() {
  const { id } = useParams<{ id: string }>();
  const [deployment, setDeployment] = useState<{ title: string; subdomain: string; status: string } | null>(null);
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [level, setLevel] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const qs = level ? `?level=${level}` : '';
      const res = await fetch(`/api/admin/product-deployments/${id}/logs${qs}`);
      const data = await res.json();
      if (res.ok) {
        setDeployment(data.deployment);
        setLogs(data.logs || []);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id, level]);

  useEffect(() => {
    void load(false);
  }, [load]);

  const active = deployment ? isDeploymentInProgress(deployment.status) : false;
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void load(true), 2500);
    return () => clearInterval(t);
  }, [active, load]);

  const levelStyles: Record<string, string> = {
    INFO: 'bg-slate-100 text-slate-700',
    SUCCESS: 'bg-emerald-100 text-emerald-800',
    WARN: 'bg-amber-100 text-amber-800',
    ERROR: 'bg-red-100 text-red-800',
  };

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link
            href={`/admin/product-deployments/${id}`}
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-100"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-french_blue to-bright_teal_blue flex items-center justify-center">
            <FileText className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-gray-900">
                Deployment Logs {deployment ? `— ${deployment.title}` : ''}
              </h1>
              {deployment && <DeploymentStatusBadge status={deployment.status} />}
            </div>
            {deployment && <p className="text-xs text-gray-500 font-mono">{deployment.subdomain}</p>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white font-medium"
          >
            <option value="">All Levels</option>
            <option value="INFO">INFO</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="WARN">WARN</option>
            <option value="ERROR">ERROR</option>
          </select>
          <button
            type="button"
            onClick={() => void load(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold text-gray-700 hover:text-french_blue cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      <div className="bg-[#010226] text-slate-200 rounded-2xl border border-french_blue/30 shadow-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-white/10 text-xs font-mono text-sky_aqua flex items-center justify-between">
          <span>Deployment Audit & Worker Execution Stream</span>
          <span>{logs.length} entries</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading logs…</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No log entries recorded yet.</div>
        ) : (
          <div className="divide-y divide-white/5 max-h-[68vh] overflow-y-auto font-mono text-xs">
            {logs.map((log) => (
              <div key={log.id} className="p-3.5 hover:bg-white/[0.03] space-y-1.5">
                <div className="flex items-center flex-wrap gap-2">
                  <span className="text-slate-400">
                    {new Date(log.createdAt).toLocaleString('es-ES')}
                  </span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${levelStyles[log.level] || ''}`}>
                    {log.level}
                  </span>
                  {log.version && (
                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-sky_aqua text-[10px]">
                      v{log.version}
                    </span>
                  )}
                  {log.step && (
                    <span className="px-1.5 py-0.5 rounded bg-bright_teal_blue/25 text-white text-[10px]">
                      {log.step}
                    </span>
                  )}
                  <span className="text-white font-sans font-medium">{log.message}</span>
                </div>
                {log.details && (
                  <pre className="p-2.5 rounded-lg bg-black/40 text-[11px] text-slate-300 overflow-x-auto whitespace-pre-wrap">
                    {log.details}
                  </pre>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
