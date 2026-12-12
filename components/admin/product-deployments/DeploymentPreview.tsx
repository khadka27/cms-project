'use client';

import { useState } from 'react';
import { Monitor, Tablet, Smartphone, RefreshCw, ShieldCheck, ExternalLink } from 'lucide-react';

interface Props {
  previewUrl: string;
  title?: string;
  heightClass?: string;
}

export default function DeploymentPreview({
  previewUrl,
  title = 'Product Preview',
  heightClass = 'h-[620px]',
}: Props) {
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [reloadKey, setReloadKey] = useState(0);

  const widthClass =
    viewport === 'mobile'
      ? 'max-w-[390px]'
      : viewport === 'tablet'
        ? 'max-w-[768px]'
        : 'w-full';

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
      {/* Toolbar */}
      <div className="px-4 py-3 bg-slate-50 border-b border-gray-200 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            Sandboxed Opaque Origin
          </span>
          <span className="hidden sm:inline text-slate-400">
            Admin cookies & session isolated
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-white rounded-lg border border-gray-200 p-0.5">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              title="Desktop"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewport === 'desktop' ? 'bg-french_blue text-white' : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              title="Tablet"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewport === 'tablet' ? 'bg-french_blue text-white' : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              <Tablet className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              title="Mobile"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewport === 'mobile' ? 'bg-french_blue text-white' : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            title="Reload preview"
            className="p-2 rounded-lg bg-white border border-gray-200 text-gray-600 hover:text-french_blue hover:border-turquoise_surf transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <a
            href={previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-medium text-gray-700 hover:text-french_blue hover:border-turquoise_surf transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Open Raw</span>
          </a>
        </div>
      </div>

      {/* Sandboxed Iframe Container */}
      <div className={`bg-slate-200/70 p-3 sm:p-4 flex justify-center ${heightClass}`}>
        <iframe
          key={`${previewUrl}-${reloadKey}`}
          src={previewUrl}
          title={title}
          sandbox="allow-scripts allow-forms"
          referrerPolicy="no-referrer"
          className={`${widthClass} h-full bg-white rounded-xl border border-slate-300 shadow-lg transition-all duration-200`}
        />
      </div>
    </div>
  );
}
