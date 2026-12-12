'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Eye, Rocket, ExternalLink } from 'lucide-react';
import DeploymentPreview from '@/components/admin/product-deployments/DeploymentPreview';
import { DeploymentStatusBadge } from '@/components/admin/product-deployments/StatusBadges';

export default function ProductDeploymentPreviewPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<{
    deployment: {
      id: string;
      title: string;
      subdomain: string;
      status: string;
      deploymentUrl: string;
      previewUrl: string;
      mainHtmlFile: string;
    };
    files: Array<{ path: string; isHtml: boolean }>;
  } | null>(null);
  const [selectedHtml, setSelectedHtml] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/admin/product-deployments/${id}`)
      .then((r) => r.json())
      .then((res) => {
        if (res.deployment) {
          setData(res);
          setSelectedHtml(res.deployment.mainHtmlFile);
        }
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="h-[640px] bg-gray-100 rounded-2xl animate-pulse" />;
  if (!data?.deployment) return <div className="p-6 text-red-500 text-sm">Deployment not found.</div>;

  const { deployment, files } = data;
  const htmlFiles = files.filter((f) => f.isHtml).map((f) => f.path);

  const buildPreviewUrlForHtml = (htmlFile: string) => {
    const parts = deployment.previewUrl.split('/');
    const expIndex = parts.findIndex((p, idx) => idx > 4 && /^\d+$/.test(p) && parts[idx - 1]?.length === 64);
    if (expIndex !== -1) {
      return [...parts.slice(0, expIndex + 1), htmlFile].join('/');
    }
    return deployment.previewUrl;
  };

  return (
    <div className="max-w-7xl space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link
            href={`/admin/product-deployments/${id}`}
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-100"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-french_blue to-bright_teal_blue flex items-center justify-center">
            <Eye className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-gray-900">Preview: {deployment.title}</h1>
              <DeploymentStatusBadge status={deployment.status} />
            </div>
            <p className="text-xs text-gray-500 font-mono">{deployment.subdomain}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {htmlFiles.length > 1 && (
            <select
              value={selectedHtml}
              onChange={(e) => setSelectedHtml(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-mono bg-white"
            >
              {htmlFiles.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          )}
          {deployment.status === 'DEPLOYED' && (
            <a
              href={deployment.deploymentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Live
            </a>
          )}
          <Link
            href={`/admin/product-deployments/${id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-french_blue text-white text-xs font-semibold"
          >
            <Rocket className="w-3.5 h-3.5" />
            Manage & Deploy
          </Link>
        </div>
      </div>

      <DeploymentPreview
        previewUrl={buildPreviewUrlForHtml(selectedHtml || deployment.mainHtmlFile)}
        title={`Sandboxed preview for ${deployment.title}`}
        heightClass="h-[72vh]"
      />
    </div>
  );
}
