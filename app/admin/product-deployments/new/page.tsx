'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Globe,
  Rocket,
  Save,
  Eye,
  AlertCircle,
  Loader2,
  Package,
} from 'lucide-react';
import ZipDropzone, { type UploadedZipSummary } from '@/components/admin/product-deployments/ZipDropzone';
import DeploymentPreview from '@/components/admin/product-deployments/DeploymentPreview';
import ImageUpload from '@/components/admin/ImageUpload';
import type { Subcategory } from '@/lib/types';

function slugify(val: string) {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

export default function NewProductDeploymentPage() {
  const router = useRouter();
  const [upload, setUpload] = useState<UploadedZipSummary | null>(null);
  const [baseDomain, setBaseDomain] = useState('nutritionalreviews.org');
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [subdomainLabel, setSubdomainLabel] = useState('');
  const [subdomainTouched, setSubdomainTouched] = useState(false);
  const [mainHtmlFile, setMainHtmlFile] = useState('index.html');
  const [price, setPrice] = useState('0');
  const [shortDescription, setShortDescription] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [listInProducts, setListInProducts] = useState(true);

  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch('/api/admin/product-deployments/settings').then((r) => r.json()).catch(() => null),
      fetch('/api/subcategories').then((r) => r.json()).catch(() => []),
    ]).then(([settingsRes, subs]) => {
      if (settingsRes?.settings?.baseDomain) {
        setBaseDomain(settingsRes.settings.baseDomain);
      }
      if (settingsRes?.settings?.autoListInProducts !== undefined) {
        setListInProducts(Boolean(settingsRes.settings.autoListInProducts));
      }
      if (Array.isArray(subs)) {
        setSubcategories(subs);
        if (subs[0]?.id) setSubcategoryId(subs[0].id);
      }
    });
  }, []);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugTouched) {
      const nextSlug = slugify(val);
      setSlug(nextSlug);
      if (!subdomainTouched) setSubdomainLabel(nextSlug);
    }
  };

  const handleUploaded = (summary: UploadedZipSummary) => {
    setUpload(summary);
    setMainHtmlFile(summary.recommendedMainHtml || 'index.html');
    setShowPreview(true);
    if (!title) {
      const baseName = summary.originalFilename.replace(/\.zip$/i, '').replace(/[_-]+/g, ' ');
      handleTitleChange(baseName);
    }
  };

  const getSelectedPreviewUrl = () => {
    if (!upload) return '';
    // Replace trailing html filename in signed previewUrl with chosen mainHtmlFile
    const parts = upload.previewUrl.split('/');
    const expIndex = parts.findIndex((p, idx) => idx > 4 && /^\d+$/.test(p) && parts[idx - 1]?.length === 64);
    if (expIndex !== -1) {
      return [...parts.slice(0, expIndex + 1), mainHtmlFile].join('/');
    }
    return upload.previewUrl;
  };

  const handleSubmit = async (deployNow: boolean) => {
    setError(null);
    if (!upload) {
      setError('Please upload a ZIP archive first.');
      return;
    }
    if (!title.trim()) {
      setError('Product title is required.');
      return;
    }
    if (!slug.trim() || !subdomainLabel.trim()) {
      setError('Slug and subdomain are required.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/product-deployments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          slug: slug.trim(),
          subdomain: subdomainLabel.trim(),
          stagingKey: upload.stagingKey,
          originalFilename: upload.originalFilename,
          detectedHtmlFiles: upload.detectedHtmlFiles,
          mainHtmlFile,
          fileCount: upload.fileCount,
          totalBytes: upload.totalBytes,
          checksum: upload.checksum,
          price: parseFloat(price) || 0,
          shortDescription: shortDescription.trim(),
          coverImage: coverImage.trim(),
          subcategoryId: subcategoryId || null,
          listInProducts,
          deployNow,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create deployment');
      }
      router.push(`/admin/product-deployments/${data.deployment.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create deployment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          href="/admin/product-deployments"
          className="w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div className="w-9 h-9 bg-gradient-to-br from-french_blue to-bright_teal_blue rounded-xl flex items-center justify-center shadow-sm">
          <Globe className="w-4 h-4 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Upload & Deploy HTML Product</h1>
          <p className="text-xs text-gray-500">
            Upload a ZIP website package, verify isolated preview, and deploy to an automated HTTPS subdomain.
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Step 1: Upload ZIP */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
        <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
          1. Upload Product Website ZIP
        </h2>
        <ZipDropzone onUploaded={handleUploaded} />
      </div>

      {/* Step 2: Product & Subdomain Config */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
        <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
          2. Product Details & Subdomain Routing
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Product Title *</label>
            <input
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="e.g. Magnesio Quelado Pro Landing"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-bright_teal_blue"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Slug *</label>
            <input
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                const next = slugify(e.target.value);
                setSlug(next);
                if (!subdomainTouched) setSubdomainLabel(next);
              }}
              placeholder="magnesio-quelado-pro"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-bright_teal_blue"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Subdomain *</label>
            <div className="flex rounded-xl border border-gray-200 overflow-hidden focus-within:ring-2 focus-within:ring-bright_teal_blue">
              <input
                value={subdomainLabel}
                onChange={(e) => {
                  setSubdomainTouched(true);
                  setSubdomainLabel(slugify(e.target.value));
                }}
                placeholder="magnesio-quelado-pro"
                className="flex-1 px-3.5 py-2.5 text-sm font-mono focus:outline-none"
              />
              <span className="px-3 py-2.5 bg-slate-100 text-slate-600 text-xs font-mono border-l border-gray-200 flex items-center">
                .{baseDomain}
              </span>
            </div>
            <p className="text-[11px] text-gray-400 mt-1">
              Live URL: <span className="font-mono">https://{subdomainLabel || 'your-product'}.{baseDomain}</span>
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Main HTML Entry File *</label>
            {upload && upload.detectedHtmlFiles.length > 0 ? (
              <select
                value={mainHtmlFile}
                onChange={(e) => setMainHtmlFile(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-bright_teal_blue"
              >
                {upload.detectedHtmlFiles.map((html) => (
                  <option key={html} value={html}>
                    {html}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={mainHtmlFile}
                onChange={(e) => setMainHtmlFile(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-mono bg-slate-50"
              />
            )}
          </div>
        </div>

        {/* Public Product Catalog Listing Section */}
        <div className="pt-4 border-t border-gray-100 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-french_blue" />
              <span className="text-sm font-bold text-gray-900">List in Public Products Catalog (/products)</span>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-gray-700">
              <input
                type="checkbox"
                checked={listInProducts}
                onChange={(e) => setListInProducts(e.target.checked)}
                className="w-4 h-4 rounded text-french_blue focus:ring-bright_teal_blue"
              />
              Publish in /products once live
            </label>
          </div>

          {listInProducts && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/70 p-4 rounded-xl border border-gray-100">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Price (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Subcategory</label>
                <select
                  value={subcategoryId}
                  onChange={(e) => setSubcategoryId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"
                >
                  {subcategories.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} ({sub.categoryType})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Cover Image (Upload Local or Paste URL, optional)
                </label>
                <div className="bg-white p-3 rounded-xl border border-gray-200">
                  <ImageUpload
                    value={coverImage}
                    onChange={setCoverImage}
                    type="products"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Short Catalog Description</label>
                <textarea
                  rows={2}
                  value={shortDescription}
                  onChange={(e) => setShortDescription(e.target.value)}
                  placeholder="Resumen breve para la tarjeta del catálogo de productos..."
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Step 3: Preview */}
      {upload && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <Eye className="w-4 h-4 text-french_blue" />
              3. Pre-Deployment Isolated Preview
            </h2>
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="text-xs font-semibold text-french_blue hover:underline cursor-pointer"
            >
              {showPreview ? 'Hide Preview' : 'Show Preview'}
            </button>
          </div>
          {showPreview && (
            <DeploymentPreview
              previewUrl={getSelectedPreviewUrl()}
              title={`Preview: ${title || upload.originalFilename}`}
              heightClass="h-[520px]"
            />
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <Link
          href="/admin/product-deployments"
          className="px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-100 transition-colors"
        >
          Cancel
        </Link>
        <button
          type="button"
          disabled={submitting || !upload}
          onClick={() => handleSubmit(false)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-french_blue text-french_blue hover:bg-light_cyan/30 text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>Save Draft</span>
        </button>
        <button
          type="button"
          disabled={submitting || !upload}
          onClick={() => handleSubmit(true)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-french_blue to-bright_teal_blue hover:from-deep_twilight hover:to-french_blue text-white text-sm font-semibold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
          <span>Save & Deploy Product</span>
        </button>
      </div>
    </div>
  );
}
