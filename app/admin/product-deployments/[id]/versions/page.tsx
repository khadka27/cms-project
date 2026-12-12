'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, History, Eye, RotateCcw, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { DeploymentStatusBadge, formatBytes } from '@/components/admin/product-deployments/StatusBadges';

interface VersionItem {
  id: string;
  version: number;
  originalFilename: string;
  mainHtmlFile: string;
  fileCount: number;
  totalBytes: number;
  checksum: string | null;
  status: string;
  notes: string | null;
  createdAt: string;
  deployedAt: string | null;
  previewUrl: string;
}

export default function ProductDeploymentVersionsPage() {
  const { id } = useParams<{ id: string }>();
  const [deployment, setDeployment] = useState<{
    title: string;
    subdomain: string;
    currentVersion: number;
    status: string;
  } | null>(null);
  const [versions, setVersions] = useState<VersionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyVersion, setBusyVersion] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/product-deployments/${id}/versions`);
      const data = await res.json();
      if (res.ok) {
        setDeployment(data.deployment);
        setVersions(data.versions || []);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRollbackOrRedeploy = async (version: number) => {
    setBusyVersion(version);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/product-deployments/${id}/redeploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to queue rollback');
      setNotice({ type: 'success', message: `Queued deployment of version v${version}.` });
      await load();
    } catch (err) {
      setNotice({ type: 'error', message: err instanceof Error ? err.message : 'Rollback failed' });
    } finally {
      setBusyVersion(null);
    }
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
            <History className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900">
              Version History {deployment ? `— ${deployment.title}` : ''}
            </h1>
            {deployment && (
              <p className="text-xs text-gray-500 font-mono">
                {deployment.subdomain} · Active: v{deployment.currentVersion}
              </p>
            )}
          </div>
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

      {loading ? (
        <div className="h-64 bg-gray-100 rounded-2xl animate-pulse" />
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="h-0.5 bg-gradient-to-r from-french_blue via-bright_teal_blue to-turquoise_surf" />
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[780px]">
              <thead className="bg-gray-50 border-b border-gray-100 text-xs">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Version</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Archive</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Main HTML</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Size / Files</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Status</th>
                  <th className="text-left px-4 py-3 font-semibold text-gray-500">Created</th>
                  <th className="text-right px-4 py-3 font-semibold text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {versions.map((ver) => {
                  const isCurrent = deployment?.currentVersion === ver.version;
                  return (
                    <tr key={ver.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 font-mono font-bold text-gray-900">
                        v{ver.version}
                        {isCurrent && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-light_cyan text-french_blue text-[10px]">
                            CURRENT
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-gray-800">{ver.originalFilename}</p>
                        {ver.notes && <p className="text-xs text-gray-400">{ver.notes}</p>}
                        {ver.checksum && (
                          <p className="text-[10px] font-mono text-gray-400">sha256:{ver.checksum.slice(0, 12)}…</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-gray-600">{ver.mainHtmlFile}</td>
                      <td className="px-4 py-3.5 text-xs text-gray-600">
                        {ver.fileCount} files · {formatBytes(ver.totalBytes)}
                      </td>
                      <td className="px-4 py-3.5">
                        <DeploymentStatusBadge status={ver.status} />
                      </td>
                      <td className="px-4 py-3.5 text-xs text-gray-500">
                        {new Date(ver.createdAt).toLocaleString('es-ES')}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={ver.previewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-medium text-gray-700 hover:text-french_blue"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </a>
                          <button
                            type="button"
                            disabled={busyVersion === ver.version}
                            onClick={() => handleRollbackOrRedeploy(ver.version)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-french_blue hover:bg-deep_twilight text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {busyVersion === ver.version ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            {isCurrent ? 'Redeploy' : 'Rollback'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
