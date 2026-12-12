'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Globe,
  Eye,
  Rocket,
  RotateCcw,
  FileText,
  History,
  Save,
  Upload,
  Trash2,
  FolderOpen,
  FileCode2,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Package,
} from 'lucide-react';
import {
  DeploymentStatusBadge,
  SslStatusBadge,
  DnsStatusBadge,
  isDeploymentInProgress,
  formatBytes,
} from '@/components/admin/product-deployments/StatusBadges';
import ZipDropzone, { type UploadedZipSummary } from '@/components/admin/product-deployments/ZipDropzone';
import ImageUpload from '@/components/admin/ImageUpload';
import type { Subcategory } from '@/lib/types';

interface FileItem {
  path: string;
  size: number;
  isHtml: boolean;
}

interface DeploymentDetail {
  id: string;
  title: string;
  slug: string;
  subdomain: string;
  originalFilename: string;
  deploymentPath: string;
  mainHtmlFile: string;
  fileCount: number;
  totalBytes: number;
  deploymentUrl: string;
  previewUrl: string;
  status: string;
  sslStatus: string;
  sslExpiresAt: string | null;
  dnsStatus: string;
  cloudflareRecordId: string | null;
  cloudflareManaged: boolean;
  dnsProxied: boolean;
  dnsError: string | null;
  currentVersion: number;
  lastError: string | null;
  price: number;
  shortDescription: string | null;
  coverImage: string | null;
  listInProducts: boolean;
  subcategoryId: string | null;
  productId: string | null;
  deployedAt: string | null;
  updatedAt: string;
}

export default function ProductDeploymentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [deployment, setDeployment] = useState<DeploymentDetail | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [baseDomain, setBaseDomain] = useState('nutritionalreviews.org');
  const [loading, setLoading] = useState(true);

  // Editable fields
  const [title, setTitle] = useState('');
  const [subdomainLabel, setSubdomainLabel] = useState('');
  const [mainHtmlFile, setMainHtmlFile] = useState('index.html');
  const [price, setPrice] = useState('0');
  const [shortDescription, setShortDescription] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [listInProducts, setListInProducts] = useState(true);

  // Single asset upload
  const [assetFolder, setAssetFolder] = useState('css');
  const [assetFile, setAssetFile] = useState<File | null>(null);
  const [uploadingAsset, setUploadingAsset] = useState(false);

  // New ZIP version upload
  const [newZip, setNewZip] = useState<UploadedZipSummary | null>(null);
  const [versionNotes, setVersionNotes] = useState('');

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [detailRes, subsRes] = await Promise.all([
        fetch(`/api/admin/product-deployments/${id}`),
        fetch('/api/subcategories'),
      ]);
      const data = await detailRes.json();
      const subs = await subsRes.json().catch(() => []);
      if (Array.isArray(subs)) setSubcategories(subs);

      if (detailRes.ok && data.deployment) {
        const d: DeploymentDetail = data.deployment;
        setDeployment(d);
        setFiles(data.files || []);
        const bd = data.runtime?.baseDomain || 'nutritionalreviews.org';
        setBaseDomain(bd);

        if (!silent) {
          setTitle(d.title);
          setSubdomainLabel(d.subdomain.replace(new RegExp(`\\.${bd}$`, 'i'), ''));
          setMainHtmlFile(d.mainHtmlFile);
          setPrice(String(d.price ?? 0));
          setShortDescription(d.shortDescription || '');
          setCoverImage(d.coverImage || '');
          setSubcategoryId(d.subcategoryId || subs[0]?.id || '');
          setListInProducts(Boolean(d.listInProducts));
        }
      }
    } catch (err) {
      console.error('Failed to load deployment detail:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load(false);
  }, [load]);

  const active = deployment ? isDeploymentInProgress(deployment.status) : false;
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void load(true), 2500);
    return () => clearInterval(t);
  }, [active, load]);

  const showNotice = (type: 'success' | 'error', message: string) => {
    setNotice({ type, message });
    setTimeout(() => setNotice(null), 5000);
  };

  const handleSaveMetadata = async () => {
    setBusyAction('save');
    try {
      const res = await fetch(`/api/admin/product-deployments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          subdomain: subdomainLabel,
          mainHtmlFile,
          price: parseFloat(price) || 0,
          shortDescription,
          coverImage,
          subcategoryId: subcategoryId || null,
          listInProducts,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save changes');
      showNotice('success', 'Metadata and catalog sync updated.');
      await load(true);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeployAction = async (mode: 'DEPLOY' | 'REDEPLOY' | 'RETRY_SSL' | 'RETRY_DNS') => {
    setBusyAction(mode);
    try {
      const url =
        mode === 'DEPLOY'
          ? `/api/admin/product-deployments/${id}/deploy`
          : `/api/admin/product-deployments/${id}/redeploy`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          mode === 'RETRY_SSL' || mode === 'RETRY_DNS' ? { action: mode } : {}
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to queue job');
      showNotice('success', `Job queued (${mode}). Worker will process automatically.`);
      await load(true);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadNewVersionAndDeploy = async () => {
    if (!newZip) return;
    setBusyAction('new-version');
    try {
      const res = await fetch(`/api/admin/product-deployments/${id}/redeploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stagingKey: newZip.stagingKey,
          originalFilename: newZip.originalFilename,
          detectedHtmlFiles: newZip.detectedHtmlFiles,
          mainHtmlFile: newZip.recommendedMainHtml,
          fileCount: newZip.fileCount,
          totalBytes: newZip.totalBytes,
          checksum: newZip.checksum,
          notes: versionNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create new version');
      setNewZip(null);
      setVersionNotes('');
      showNotice('success', `Version v${data.version} created and queued for deployment!`);
      await load(true);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Version upload failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSingleAssetUpload = async () => {
    if (!assetFile) return;
    setUploadingAsset(true);
    try {
      const fd = new FormData();
      fd.append('file', assetFile);
      fd.append('folder', assetFolder);
      const res = await fetch(`/api/admin/product-deployments/${id}/files`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload asset');
      setAssetFile(null);
      setFiles(data.files || []);
      showNotice('success', `Uploaded "${data.saved.savedPath}". Click Redeploy to push asset live.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Asset upload failed');
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleDeleteAsset = async (relPath: string) => {
    try {
      const res = await fetch(`/api/admin/product-deployments/${id}/files`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relativePath: relPath }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete asset failed');
      setFiles(data.files || []);
      showNotice('success', `Removed "${relPath}".`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  if (loading) return <div className="h-96 bg-gray-100 rounded-2xl animate-pulse" />;
  if (!deployment) {
    return (
      <div className="p-8 bg-white rounded-2xl border border-gray-100 text-center space-y-3">
        <p className="text-red-600 font-semibold">Product deployment not found.</p>
        <button onClick={() => router.push('/admin/product-deployments')} className="text-xs text-french_blue hover:underline cursor-pointer">
          ← Back to Deployments
        </button>
      </div>
    );
  }

  const htmlFiles = files.filter((f) => f.isHtml).map((f) => f.path);

  return (
    <div className="max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/product-deployments"
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-100 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="w-10 h-10 bg-gradient-to-br from-french_blue to-bright_teal_blue rounded-xl flex items-center justify-center shadow-sm">
            <Globe className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold text-gray-900">{deployment.title}</h1>
              <DeploymentStatusBadge status={deployment.status} />
              <DnsStatusBadge status={deployment.dnsStatus || 'NONE'} proxied={deployment.dnsProxied} />
              <SslStatusBadge status={deployment.sslStatus} />
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-bold">
                v{deployment.currentVersion}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-1 font-mono">
              {deployment.subdomain} · {deployment.deploymentPath}
              {deployment.cloudflareRecordId && ` · CF Record: ${deployment.cloudflareRecordId}${deployment.cloudflareManaged ? ' (managed)' : ' (external)'}`}
            </p>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex items-center flex-wrap gap-2">
          <Link
            href={`/admin/product-deployments/${id}/preview`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-gray-200 hover:border-french_blue text-gray-700 hover:text-french_blue text-xs font-semibold transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </Link>
          <Link
            href={`/admin/product-deployments/${id}/logs`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-gray-200 hover:border-french_blue text-gray-700 hover:text-french_blue text-xs font-semibold transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            Logs
          </Link>
          <Link
            href={`/admin/product-deployments/${id}/versions`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-gray-200 hover:border-french_blue text-gray-700 hover:text-french_blue text-xs font-semibold transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            Versions
          </Link>
          {deployment.status === 'DEPLOYED' && (
            <a
              href={deployment.deploymentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Live
            </a>
          )}
          {deployment.dnsStatus === 'FAILED' && (
            <button
              type="button"
              disabled={active || busyAction !== null}
              onClick={() => handleDeployAction('RETRY_DNS')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-orange-50 border border-orange-200 text-orange-800 hover:bg-orange-100 text-xs font-semibold cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              Retry DNS
            </button>
          )}
          {deployment.sslStatus === 'FAILED' && (
            <button
              type="button"
              disabled={active || busyAction !== null}
              onClick={() => handleDeployAction('RETRY_SSL')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-xs font-semibold cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Retry SSL
            </button>
          )}
          <button
            type="button"
            disabled={active || busyAction !== null}
            onClick={() => handleDeployAction(deployment.status === 'DEPLOYED' ? 'REDEPLOY' : 'DEPLOY')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-french_blue to-bright_teal_blue text-white text-xs font-semibold shadow-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {busyAction === 'DEPLOY' || busyAction === 'REDEPLOY' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : deployment.status === 'DEPLOYED' ? (
              <RotateCcw className="w-3.5 h-3.5" />
            ) : (
              <Rocket className="w-3.5 h-3.5" />
            )}
            <span>{deployment.status === 'DEPLOYED' ? 'Redeploy Live' : 'Deploy Now'}</span>
          </button>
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
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{notice.message}</span>
        </div>
      )}

      {deployment.lastError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          <strong>Last Error:</strong> {deployment.lastError}
        </div>
      )}

      {deployment.dnsError && (
        <div className="p-4 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-800">
          <strong>Cloudflare DNS Error:</strong> {deployment.dnsError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Config & Catalog Settings */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
                Product & Domain Configuration
              </h2>
              <button
                type="button"
                disabled={busyAction === 'save'}
                onClick={handleSaveMetadata}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-french_blue hover:bg-deep_twilight text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {busyAction === 'save' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save Settings
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Product Title</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Main HTML Entry</label>
                <select
                  value={mainHtmlFile}
                  onChange={(e) => setMainHtmlFile(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-mono bg-white"
                >
                  {htmlFiles.length > 0 ? (
                    htmlFiles.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))
                  ) : (
                    <option value={mainHtmlFile}>{mainHtmlFile}</option>
                  )}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Subdomain</label>
                <div className="flex rounded-xl border border-gray-200 overflow-hidden">
                  <input
                    value={subdomainLabel}
                    onChange={(e) => setSubdomainLabel(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm font-mono focus:outline-none"
                  />
                  <span className="px-3 py-2 bg-slate-100 text-slate-600 text-xs font-mono border-l border-gray-200">
                    .{baseDomain}
                  </span>
                </div>
              </div>
            </div>

            {/* Catalog Listing Controls */}
            <div className="pt-4 border-t border-gray-100 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-800">
                  <Package className="w-4 h-4 text-french_blue" />
                  Products Catalog Sync (/products)
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={listInProducts}
                    onChange={(e) => setListInProducts(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  List in Public Products Catalog
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Price (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Subcategory</label>
                  <select
                    value={subcategoryId}
                    onChange={(e) => setSubcategoryId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"
                  >
                    {subcategories.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1.5">
                    Cover Image (Upload Local or Paste URL)
                  </label>
                  <div className="bg-slate-50/70 p-3 rounded-xl border border-gray-200">
                    <ImageUpload
                      value={coverImage}
                      onChange={setCoverImage}
                      type="products"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">Short Description</label>
                  <textarea
                    rows={2}
                    value={shortDescription}
                    onChange={(e) => setShortDescription(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Upload New Version ZIP */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
              Update Package (Upload New ZIP Version)
            </h2>
            <ZipDropzone
              onUploaded={setNewZip}
              label="Drop a new .zip archive to create the next version and redeploy"
            />
            {newZip && (
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <input
                  value={versionNotes}
                  onChange={(e) => setVersionNotes(e.target.value)}
                  placeholder="Release notes (e.g. Updated pricing section & images)…"
                  className="flex-1 px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
                />
                <button
                  type="button"
                  disabled={busyAction === 'new-version'}
                  onClick={handleUploadNewVersionAndDeploy}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-french_blue to-bright_teal_blue text-white text-xs font-semibold cursor-pointer"
                >
                  {busyAction === 'new-version' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Rocket className="w-3.5 h-3.5" />
                  )}
                  Deploy New Version
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Manage HTML, CSS, JS, Images & Asset Folders */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-french_blue" />
                Files & Asset Folders ({files.length})
              </h2>
              <span className="text-xs text-gray-400">{formatBytes(deployment.totalBytes)}</span>
            </div>

            {/* Individual File Upload into folder */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-gray-200/70 space-y-2.5">
              <p className="text-xs font-semibold text-gray-700">Add or Replace Asset File</p>
              <div className="flex gap-2">
                <select
                  value={assetFolder}
                  onChange={(e) => setAssetFolder(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white font-mono"
                >
                  <option value="">/ (root)</option>
                  <option value="css">css/</option>
                  <option value="js">js/</option>
                  <option value="images">images/</option>
                  <option value="fonts">fonts/</option>
                  <option value="assets">assets/</option>
                </select>
                <input
                  type="file"
                  onChange={(e) => setAssetFile(e.target.files?.[0] || null)}
                  className="flex-1 text-xs text-gray-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-light_cyan file:text-french_blue file:font-semibold"
                />
              </div>
              <button
                type="button"
                disabled={!assetFile || uploadingAsset}
                onClick={handleSingleAssetUpload}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-french_blue hover:bg-deep_twilight text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {uploadingAsset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                Upload File to {assetFolder ? `${assetFolder}/` : 'root'}
              </button>
            </div>

            {/* File list */}
            <div className="max-h-[420px] overflow-y-auto divide-y divide-gray-100 border border-gray-100 rounded-xl">
              {files.map((f) => (
                <div key={f.path} className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileCode2 className={`w-3.5 h-3.5 shrink-0 ${f.isHtml ? 'text-french_blue' : 'text-gray-400'}`} />
                    <span className="font-mono text-gray-700 truncate" title={f.path}>
                      {f.path}
                    </span>
                    {f.path === deployment.mainHtmlFile && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold shrink-0">
                        MAIN
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-gray-400">{formatBytes(f.size)}</span>
                    {f.path !== deployment.mainHtmlFile && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAsset(f.path)}
                        title="Delete file"
                        className="p-1 text-gray-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {files.length === 0 && (
                <p className="p-6 text-center text-xs text-gray-400">No files found in preview directory.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
