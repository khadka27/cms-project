'use client';

import { useState, useRef } from 'react';
import { UploadCloud, FileArchive, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { formatBytes } from './StatusBadges';

export interface UploadedZipSummary {
  stagingKey: string;
  originalFilename: string;
  uploadArchivePath: string;
  previewPath: string;
  checksum: string;
  fileCount: number;
  totalBytes: number;
  detectedHtmlFiles: string[];
  recommendedMainHtml: string;
  unwrappedTopFolder: string | null;
  files: Array<{ path: string; size: number }>;
  previewUrl: string;
}

interface Props {
  onUploaded: (summary: UploadedZipSummary) => void;
  label?: string;
}

export default function ZipDropzone({
  onUploaded,
  label = 'Drop your static HTML product .zip archive here, or click to browse',
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadedInfo, setUploadedInfo] = useState<UploadedZipSummary | null>(null);

  const uploadFile = (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setError('Please select a valid .zip archive containing your HTML website.');
      return;
    }

    setUploading(true);
    setProgress(5);

    const formData = new FormData();
    formData.append('file', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/product-deployments/upload');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        const pct = Math.min(92, Math.round((evt.loaded / evt.total) * 90));
        setProgress(pct);
      }
    };

    xhr.onload = () => {
      setUploading(false);
      try {
        const res = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && res.success) {
          setProgress(100);
          setUploadedInfo(res);
          onUploaded(res);
        } else {
          setError(res.error || `Upload failed (${xhr.status})`);
          setProgress(0);
        }
      } catch {
        setError('Invalid response from upload endpoint.');
        setProgress(0);
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      setProgress(0);
      setError('Network error while uploading ZIP archive.');
    };

    xhr.send(formData);
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) uploadFile(file);
        }}
        onClick={() => !uploading && inputRef.current?.click()}
        className={`relative rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer ${
          dragging
            ? 'border-bright_teal_blue bg-light_cyan/30 scale-[1.01]'
            : 'border-slate-300 hover:border-bright_teal_blue bg-slate-50/70 hover:bg-light_cyan/15'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) uploadFile(file);
          }}
        />

        {uploading ? (
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-10 h-10 text-bright_teal_blue animate-spin" />
            <div className="w-full max-w-xs">
              <div className="flex justify-between text-xs font-semibold text-french_blue mb-1">
                <span>Uploading & validating archive…</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-french_blue to-turquoise_surf transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-french_blue to-bright_teal_blue flex items-center justify-center shadow-md shadow-bright_teal_blue/20">
              <UploadCloud className="w-6 h-6 text-white" />
            </div>
            <p className="text-sm font-semibold text-slate-800">{label}</p>
            <p className="text-xs text-slate-500 max-w-md">
              Supports <code className="bg-slate-200/70 px-1 rounded">index.html</code>,{' '}
              <code className="bg-slate-200/70 px-1 rounded">css/</code>,{' '}
              <code className="bg-slate-200/70 px-1 rounded">js/</code>,{' '}
              <code className="bg-slate-200/70 px-1 rounded">images/</code>,{' '}
              <code className="bg-slate-200/70 px-1 rounded">fonts/</code>, and{' '}
              <code className="bg-slate-200/70 px-1 rounded">assets/</code>. Validated against ZIP Slip & ZIP bombs.
            </p>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {uploadedInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <p className="font-bold flex items-center gap-1.5">
                <FileArchive className="w-3.5 h-3.5" />
                {uploadedInfo.originalFilename}
              </p>
              <p className="text-emerald-700 mt-0.5">
                {uploadedInfo.fileCount} files · {formatBytes(uploadedInfo.totalBytes)} · Main HTML:{' '}
                <strong>{uploadedInfo.recommendedMainHtml}</strong>
              </p>
            </div>
          </div>
          {uploadedInfo.unwrappedTopFolder && (
            <span className="px-2 py-0.5 rounded-md bg-white/80 text-[11px] font-medium border border-emerald-200">
              Auto-unwrapped folder: {uploadedInfo.unwrappedTopFolder}/
            </span>
          )}
        </div>
      )}
    </div>
  );
}
