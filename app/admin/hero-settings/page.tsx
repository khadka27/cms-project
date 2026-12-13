'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import {
  ArrowLeft,
  SlidersHorizontal,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Type,
  Image as ImageIcon,
  Eye,
  EyeOff,
  Upload,
  X,
  Palette,
  Monitor,
  Smartphone,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { HeroSettings } from '@/lib/types';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-admin-mono',
});

const inputCls =
  'w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0077B6]/25 focus:border-[#0077B6] bg-slate-50/50 focus:bg-white transition-all';

function renderPreviewTitle(title: string, highlightColor?: string) {
  if (!title) return 'Reseñas de suplementos en español, para comparar antes de comprar';
  if (title.includes(',')) {
    const parts = title.split(',');
    return (
      <>
        {parts[0]},{' '}
        <span style={{ color: highlightColor || '#023e8a' }}>{parts.slice(1).join(',')}</span>
      </>
    );
  }
  if (title.includes('|')) {
    const [first, ...rest] = title.split('|');
    return (
      <>
        {first.trim()}{' '}
        <span style={{ color: highlightColor || '#023e8a' }}>{rest.join('|').trim()}</span>
      </>
    );
  }
  const words = title.split(' ');
  if (words.length >= 5) {
    const midpoint = Math.max(words.length - 4, Math.floor(words.length * 0.5));
    return (
      <>
        {words.slice(0, midpoint).join(' ')}{' '}
        <span style={{ color: highlightColor || '#023e8a' }}>{words.slice(midpoint).join(' ')}</span>
      </>
    );
  }
  return title;
}

function HeroSettingsSkeleton() {
  return (
    <div className="w-full space-y-5 animate-pulse">
      <div className="h-14 w-80 bg-white rounded-2xl border border-slate-200/80" />
      <div className="h-64 bg-white rounded-2xl border border-slate-200/80" />
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 space-y-5">
          <div className="h-72 bg-white rounded-2xl border border-slate-200/80" />
          <div className="h-64 bg-white rounded-2xl border border-slate-200/80" />
        </div>
        <div className="h-80 bg-white rounded-2xl border border-slate-200/80" />
      </div>
    </div>
  );
}

export default function HeroSettingsPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [settings, setSettings] = useState<HeroSettings | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<HeroSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [preview, setPreview] = useState(true);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  const loadSettings = useCallback(async () => {
    setLoadError(null);
    try {
      const r = await fetch('/api/hero-settings', { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok || data?.error) {
        throw new Error(data?.error || 'No se pudieron cargar los ajustes de portada');
      }
      setSettings(data);
      setSavedSnapshot(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Error de conexión con el servidor');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/hero-settings', { cache: 'no-store' })
      .then((r) =>
        r.json().then((data) => {
          if (!r.ok || data?.error) throw new Error(data?.error || 'Error al cargar ajustes');
          return data as HeroSettings;
        })
      )
      .then((data) => {
        if (active) {
          setSettings(data);
          setSavedSnapshot(data);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Error al conectar con el servidor');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const update = (updates: Partial<HeroSettings>) => {
    if (!settings) return;
    setSettings({ ...settings, ...updates });
  };

  const isDirty =
    Boolean(settings && savedSnapshot) && JSON.stringify(settings) !== JSON.stringify(savedSnapshot);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const res = await fetch('/api/hero-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error('Error al guardar');
      const savedRow = await res.json();
      if (savedRow && !savedRow.error) {
        setSettings(savedRow);
        setSavedSnapshot(savedRow);
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3500);
    } catch {
      setError('No se pudieron guardar los cambios. Inténtelo nuevamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('type', 'hero');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al subir la imagen');
      update({ backgroundImage: data.url });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al subir la imagen');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  if (loading) return <HeroSettingsSkeleton />;

  if (loadError || !settings) {
    return (
      <div className={`${jakarta.className} w-full`}>
        <div className="bg-white rounded-2xl border border-rose-200 p-8 flex flex-col items-center text-center gap-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Error al cargar Ajustes de Portada</h2>
            <p className="text-sm text-slate-500 mt-1">{loadError || 'No se encontraron datos.'}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadSettings();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const heroPreviewStyle =
    settings.backgroundType === 'image' && settings.backgroundImage
      ? {
          backgroundImage: `url(${settings.backgroundImage})`,
          backgroundSize: settings.backgroundSize || 'cover',
          backgroundPosition: settings.backgroundPosition || 'center',
        }
      : {
          backgroundColor: '#eef8fb',
        };

  return (
    <div className={`${jakarta.className} ${jetbrainsMono.variable} w-full space-y-5 text-slate-900`}>
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/admin"
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="w-10 h-10 rounded-xl bg-[#0077B6]/10 border border-[#0077B6]/20 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-5 h-5 text-[#0077B6]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Ajustes de Portada (Hero)
              </h1>
              {isDirty && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                  Cambios sin guardar
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Personalice el titular principal, fondo visual y botones de la página de inicio
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            {preview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {preview ? 'Ocultar Vista Previa' : 'Ver Vista Previa'}
          </button>

          <Link
            href="/"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-[#0077B6]/40 hover:text-[#0077B6] text-xs font-semibold text-slate-700 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Ver Sitio
          </Link>
        </div>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div className="flex items-center gap-2.5 bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {saved && (
        <div className="flex items-center gap-2.5 bg-[#0077B6]/10 border border-[#0077B6]/20 text-[#0077B6] px-4 py-3 rounded-xl text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Ajustes de portada guardados y publicados correctamente.</span>
        </div>
      )}

      {/* Live Preview Canvas */}
      {preview && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/60">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-bold text-slate-700">Vista Previa en Tiempo Real</span>
              <span className="hidden sm:inline text-[11px] text-slate-400">
                (Refleja el resaltado automático del titular y colores CTA)
              </span>
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                title="Vista escritorio"
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  previewDevice === 'desktop'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                title="Vista móvil"
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  previewDevice === 'mobile'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5 bg-slate-100/70 flex justify-center">
            <section
              className={`relative rounded-xl border border-slate-200/80 overflow-hidden transition-all duration-300 ${
                previewDevice === 'mobile' ? 'w-full max-w-sm px-5 py-8' : 'w-full px-8 py-10'
              }`}
              style={heroPreviewStyle}
            >
              {settings.backgroundType === 'image' && settings.backgroundImage && (
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ backgroundColor: `rgba(0,0,0,${(settings.overlayOpacity ?? 30) / 100})` }}
                />
              )}

              <div
                className={`relative z-10 ${previewDevice === 'mobile' ? 'text-center' : 'max-w-2xl'}`}
                style={{ color: settings.textColor || '#0f172a' }}
              >
                {settings.subtitle && (
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/95 border border-slate-200/80 shadow-2xs mb-4">
                    <span className="w-2 h-2 rounded-full bg-[#0077B6]" />
                    <span className="text-[11px] font-bold tracking-wider uppercase text-slate-800">
                      {settings.subtitle}
                    </span>
                  </div>
                )}

                <h2
                  className={`font-extrabold leading-tight tracking-tight mb-3 ${
                    previewDevice === 'mobile' ? 'text-2xl' : 'text-3xl sm:text-4xl'
                  }`}
                >
                  {renderPreviewTitle(settings.title, settings.primaryColor)}
                </h2>

                <p className="text-xs sm:text-sm opacity-85 leading-relaxed mb-5">
                  {settings.description || 'Añada una descripción clara para sus lectores.'}
                </p>

                <div className={`flex items-center gap-2.5 flex-wrap ${previewDevice === 'mobile' ? 'justify-center' : ''}`}>
                  <span
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-xs"
                    style={{ backgroundColor: settings.ctaColor || '#023e8a' }}
                  >
                    {settings.buyNowLink ? 'Ver Análisis y Oferta' : 'Explorar Catálogo'}
                  </span>
                  <span className="inline-flex items-center px-4 py-2 rounded-xl text-xs font-semibold bg-white/90 text-slate-800 border border-slate-200/80">
                    Metodología Editorial
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {/* Left 2/3 — Content, Background, Colors */}
          <div className="xl:col-span-2 space-y-5">
            {/* Content */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Type className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Contenido Principal</h3>
                  <p className="text-xs text-slate-500">Titular, etiqueta superior, descripción y enlace CTA</p>
                </div>
              </div>

              <div className="p-6 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Titular Principal <span className="text-rose-500">*</span>
                    </label>
                    <span
                      className={`text-[11px] ${
                        settings.title.length > 75 ? 'text-amber-600 font-semibold' : 'text-slate-400'
                      }`}
                      style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                    >
                      {settings.title.length} caracteres
                    </span>
                  </div>
                  <input
                    required
                    value={settings.title}
                    onChange={(e) => update({ title: e.target.value })}
                    className={inputCls}
                    placeholder="Descubra Productos Destacados con Análisis Claros"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Consejo: use una coma (,) o barra (|) para controlar dónde comienza el color destacado.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Etiqueta Superior <span className="font-normal text-slate-400">(Badge)</span>
                    </label>
                    <input
                      value={settings.subtitle}
                      onChange={(e) => update({ subtitle: e.target.value })}
                      className={inputCls}
                      placeholder="Pruebas Verificadas y Revisiones Editoriales"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Enlace del Botón CTA <span className="font-normal text-slate-400">(Opcional)</span>
                    </label>
                    <input
                      type="url"
                      value={settings.buyNowLink || ''}
                      onChange={(e) => update({ buyNowLink: e.target.value })}
                      className={inputCls}
                      placeholder="https://nutritionalreviews.org/products"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Descripción <span className="text-rose-500">*</span>
                    </label>
                    <span
                      className="text-[11px] text-slate-400"
                      style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                    >
                      {settings.description.length} caracteres
                    </span>
                  </div>
                  <textarea
                    required
                    value={settings.description}
                    onChange={(e) => update({ description: e.target.value })}
                    rows={3}
                    className={`${inputCls} resize-none`}
                    placeholder="Descubra análisis independientes basados en evidencia científica…"
                  />
                </div>
              </div>
            </div>

            {/* Background */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Fondo de Portada</h3>
                    <p className="text-xs text-slate-500">Elija entre fondo editorial limpio o imagen personalizada</p>
                  </div>
                </div>

                <div className="flex gap-1 p-1 bg-slate-100 rounded-xl">
                  {(['gradient', 'image'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => update({ backgroundType: t })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        settings.backgroundType === t
                          ? 'bg-white shadow-2xs text-slate-900'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {t === 'gradient' ? 'Fondo Base' : 'Imagen'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-6">
                {settings.backgroundType === 'gradient' ? (
                  <div className="py-5 px-4 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
                    Usando el fondo limpio editorial predeterminado (<code className="font-mono text-slate-700">#eef8fb</code>). Cambie a <strong>Imagen</strong> si desea cargar una fotografía de fondo.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div
                      onClick={() => !uploading && fileRef.current?.click()}
                      className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                        uploading
                          ? 'border-[#0077B6]/40 bg-[#0077B6]/5'
                          : 'border-slate-200 hover:border-[#0077B6]/50 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUpload(f);
                        }}
                      />
                      {uploading ? (
                        <div className="flex flex-col items-center gap-2">
                          <Loader2 className="w-6 h-6 text-[#0077B6] animate-spin" />
                          <p className="text-xs font-semibold text-[#0077B6]">Subiendo imagen…</p>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1.5">
                          <Upload className="w-6 h-6 text-slate-400" />
                          <p className="text-xs text-slate-600">
                            Arrastre una imagen o{' '}
                            <span className="text-[#0077B6] font-semibold">haga clic para elegir</span>
                          </p>
                          <p className="text-[11px] text-slate-400">JPEG · PNG · WebP — máx. 5 MB</p>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        O ingrese la URL de la imagen
                      </label>
                      <input
                        value={settings.backgroundImage}
                        onChange={(e) => update({ backgroundImage: e.target.value })}
                        className={inputCls}
                        placeholder="https://example.com/hero.jpg"
                      />
                    </div>

                    {settings.backgroundImage && (
                      <div className="relative group rounded-xl overflow-hidden border border-slate-200 h-36 bg-slate-100">
                        <Image
                          src={settings.backgroundImage}
                          alt="Fondo actual"
                          fill
                          unoptimized
                          className="object-cover"
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-all flex items-center justify-center">
                          <button
                            type="button"
                            onClick={() => update({ backgroundImage: '' })}
                            className="opacity-0 group-hover:opacity-100 transition-opacity bg-rose-600 hover:bg-rose-700 text-white rounded-full p-2 cursor-pointer"
                            title="Quitar imagen"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Ajuste</label>
                        <select
                          value={settings.backgroundSize}
                          onChange={(e) => update({ backgroundSize: e.target.value })}
                          className={inputCls}
                        >
                          <option value="cover">Cover</option>
                          <option value="contain">Contain</option>
                          <option value="auto">Auto</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Posición</label>
                        <select
                          value={settings.backgroundPosition}
                          onChange={(e) => update({ backgroundPosition: e.target.value })}
                          className={inputCls}
                        >
                          <option value="center">Centro</option>
                          <option value="top">Superior</option>
                          <option value="bottom">Inferior</option>
                          <option value="top left">Sup. Izquierda</option>
                          <option value="top right">Sup. Derecha</option>
                          <option value="bottom left">Inf. Izquierda</option>
                          <option value="bottom right">Inf. Derecha</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Oscurecido ({settings.overlayOpacity}%)
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="80"
                          value={settings.overlayOpacity}
                          onChange={(e) => update({ overlayOpacity: parseInt(e.target.value, 10) })}
                          className="w-full accent-[#0077B6] mt-2.5"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Colors & Appearance */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Paleta de Colores</h3>
                  <p className="text-xs text-slate-500">Colores para texto principal, resaltado y botón CTA</p>
                </div>
              </div>

              <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { label: 'Color de Texto', key: 'textColor' as const, fallback: '#0f172a' },
                  { label: 'Color de Resaltado', key: 'primaryColor' as const, fallback: '#023e8a' },
                  { label: 'Botón CTA', key: 'ctaColor' as const, fallback: '#023e8a' },
                ].map(({ label, key, fallback }) => (
                  <div key={key}>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{label}</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settings[key] || fallback}
                        onChange={(e) => update({ [key]: e.target.value })}
                        className="w-10 h-10 rounded-xl border border-slate-200 p-1 cursor-pointer bg-white shrink-0"
                      />
                      <input
                        type="text"
                        value={settings[key] || fallback}
                        onChange={(e) => update({ [key]: e.target.value })}
                        className={`${inputCls} font-mono text-xs`}
                        placeholder={fallback}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right 1/3 — Publish & Editorial Guidance */}
          <div className="space-y-5 xl:sticky xl:top-20">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Publicar Cambios</h3>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#0077B6]/10 text-[#0077B6]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0077B6]" />
                  En vivo
                </span>
              </div>

              <div className="p-5 space-y-2.5">
                <button
                  type="submit"
                  disabled={saving || !isDirty}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-slate-900 hover:bg-[#0077B6] disabled:opacity-45 disabled:hover:bg-slate-900 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Guardando…
                    </>
                  ) : (
                    'Guardar Ajustes'
                  )}
                </button>

                {isDirty && savedSnapshot && (
                  <button
                    type="button"
                    onClick={() => setSettings(savedSnapshot)}
                    className="w-full flex items-center justify-center gap-1.5 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Deshacer Cambios
                  </button>
                )}

                <Link
                  href="/admin"
                  className="w-full flex items-center justify-center py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </Link>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0077B6]" />
                <h3 className="text-sm font-bold text-slate-900">Buenas Prácticas</h3>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-600">
                {[
                  'Mantenga el titular bajo 65 caracteres para una lectura limpia en móviles.',
                  'Use texto blanco (#ffffff) si sube una fotografía oscura de fondo.',
                  'Para imágenes de fondo, ajuste el oscurecido entre 30% y 50%.',
                  'Resolución recomendada para imagen de fondo: 1920×600px o superior.',
                ].map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0077B6] shrink-0 mt-0.5" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Sticky Mobile Action Bar */}
        <div className="lg:hidden sticky bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 flex gap-2.5 z-20 shadow-lg -mx-3 sm:-mx-5 md:-mx-6 mt-5">
          <button
            type="submit"
            disabled={saving || !isDirty}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-slate-900 hover:bg-[#0077B6] disabled:opacity-45 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Guardando…
              </>
            ) : (
              'Guardar Ajustes'
            )}
          </button>
          <Link
            href="/admin"
            className="px-4 py-2.5 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center justify-center"
          >
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  );
}
