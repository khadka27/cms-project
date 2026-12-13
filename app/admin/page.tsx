'use client';

import { useState, useCallback, useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Plus,
  RefreshCw,
  AlertCircle,
  Search,
  ExternalLink,
  ArrowUpRight,
  Package,
  Globe,
  FileText,
  Layers,
  Inbox,
} from 'lucide-react';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-admin-mono',
});

interface TrendPoint {
  label: string;
  range: string;
  productos: number;
  articulos: number;
  despliegues: number;
  total: number;
}

interface BarPoint {
  name: string;
  fullName: string;
  count: number;
}

interface RecordRow {
  id: string;
  title: string;
  slug: string;
  kind: 'PRODUCT' | 'DEPLOYMENT' | 'ARTICLE';
  categoryLabel: string;
  status: string;
  updatedAt: string;
  editHref: string;
  externalUrl: string | null;
}

interface OverviewPayload {
  hero: {
    liveAssets: number;
    totalAssets: number;
    coveragePct: number;
    thisWeekActivity: number;
    prevWeekActivity: number;
    deltaActivity: number;
  };
  kpis: {
    products: {
      total: number;
      published: number;
      drafts: number;
      delta7d: number;
      thisWeek: number;
    };
    deployments: {
      total: number;
      live: number;
      failed: number;
      queued: number;
      delta7d: number;
      thisWeek: number;
    };
    editorial: {
      articlesTotal: number;
      articlesPublished: number;
      ingredientsTotal: number;
      authorsTotal: number;
      categoriesTotal: number;
      subcategoriesTotal: number;
      subscribersActive: number;
      delta7d: number;
      thisWeek: number;
    };
  };
  weeklyTrend: TrendPoint[];
  subcategoryBars: BarPoint[];
  pillarBars: BarPoint[];
  records: RecordRow[];
}

const subscribeNoop = () => () => {};

function useIsClient() {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
}

function DeltaPill({
  delta,
  suffix = 'vs. sem. ant.',
  invertNegativeBad = true,
}: {
  delta: number;
  suffix?: string;
  invertNegativeBad?: boolean;
}) {
  if (delta === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
        <Minus className="w-3.5 h-3.5 text-slate-400" />
        Sin cambios {suffix}
      </span>
    );
  }
  const positive = delta > 0;
  const isGood = invertNegativeBad ? positive : !positive;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold ${
        isGood ? 'text-emerald-600' : 'text-rose-600'
      }`}
    >
      {positive ? (
        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <TrendingDown className="w-3.5 h-3.5 shrink-0" />
      )}
      {positive ? `+${delta}` : delta} {suffix}
    </span>
  );
}

function StatusFlag({ status }: { status: string }) {
  const s = status.toUpperCase();
  if (s === 'PUBLISHED' || s === 'DEPLOYED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#0077B6]/10 text-[#0077B6] border border-[#0077B6]/20 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-[#0077B6]" />
        {s === 'DEPLOYED' ? 'Desplegado' : 'Publicado'}
      </span>
    );
  }
  if (s === 'FAILED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
        Error
      </span>
    );
  }
  if (['QUEUED', 'VALIDATING', 'EXTRACTING', 'DEPLOYING', 'SSL_PENDING'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#0077B6]/10 text-[#0077B6] border border-[#0077B6]/20 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-[#0077B6] animate-pulse" />
        En cola
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
      Borrador
    </span>
  );
}

function KindLabel({ kind }: { kind: RecordRow['kind'] }) {
  if (kind === 'DEPLOYMENT') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <Globe className="w-3.5 h-3.5 text-slate-400" />
        Sitio HTML
      </span>
    );
  }
  if (kind === 'ARTICLE') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <FileText className="w-3.5 h-3.5 text-slate-400" />
        Artículo
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
      <Package className="w-3.5 h-3.5 text-slate-400" />
      Producto
    </span>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[1.35fr_1fr_1fr_1fr] gap-4">
        <div className="h-36 bg-white rounded-2xl border border-slate-200/80 p-5" />
        <div className="h-36 bg-white rounded-2xl border border-slate-200/80 p-5" />
        <div className="h-36 bg-white rounded-2xl border border-slate-200/80 p-5" />
        <div className="h-36 bg-white rounded-2xl border border-slate-200/80 p-5" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 h-80 bg-white rounded-2xl border border-slate-200/80 p-5" />
        <div className="lg:col-span-1 h-80 bg-white rounded-2xl border border-slate-200/80 p-5" />
      </div>
      <div className="h-72 bg-white rounded-2xl border border-slate-200/80 p-5" />
    </div>
  );
}

export default function AdminDashboard() {
  const isClient = useIsClient();
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [barMode, setBarMode] = useState<'subcategory' | 'pillar'>('subcategory');
  const [recordFilter, setRecordFilter] = useState<'ALL' | 'PRODUCT' | 'DEPLOYMENT' | 'ARTICLE'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchOverview = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/overview', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || `Error HTTP ${res.status}`);
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de conexión al cargar métricas');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/overview', { cache: 'no-store' })
      .then((res) =>
        res.json().then((json) => {
          if (!res.ok) throw new Error(json.error || `Error HTTP ${res.status}`);
          return json as OverviewPayload;
        })
      )
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Error al cargar el panel');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredRecords = (data?.records ?? []).filter((rec) => {
    const matchesKind = recordFilter === 'ALL' || rec.kind === recordFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      rec.title.toLowerCase().includes(q) ||
      rec.slug.toLowerCase().includes(q) ||
      rec.categoryLabel.toLowerCase().includes(q);
    return matchesKind && matchesQuery;
  });

  const activeBars =
    barMode === 'subcategory' && (data?.subcategoryBars.length ?? 0) > 0
      ? data!.subcategoryBars
      : data?.pillarBars ?? [];

  const hasTrendData = (data?.weeklyTrend ?? []).some((p) => p.total > 0);
  const hasBarData = activeBars.some((b) => b.count > 0);

  return (
    <div className={`${jakarta.className} ${jetbrainsMono.variable} space-y-5 w-full text-slate-900`}>
      {/* Top Operational Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Operaciones Editoriales y Despliegues
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Decida qué reseñas, artículos y sitios HTML publicar, actualizar o revisar hoy.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void fetchOverview(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualizar
          </button>

          <Link
            href="/admin/product-deployments/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-[#0077B6]/40 hover:text-[#0077B6] text-xs font-semibold text-slate-700 transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            Subir ZIP HTML
          </Link>

          <Link
            href="/admin/products/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuevo Producto
          </Link>
        </div>
      </div>

      {/* State 1: Loading */}
      {loading && <DashboardSkeleton />}

      {/* State 2: Error */}
      {!loading && error && (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 flex flex-col items-center text-center gap-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">No se pudieron cargar los datos del panel</h2>
            <p className="text-sm text-slate-500 mt-1 max-w-md">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void fetchOverview(true);
            }}
            className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reintentar carga
          </button>
        </div>
      )}

      {/* Loaded Views */}
      {!loading && !error && data && (
        <>
          {/* Row 1: KPI Row (Hero Top-Left + 3 Supporting KPIs) */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[1.35fr_1fr_1fr_1fr] gap-4">
            {/* Hero Metric — Top Left */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between relative overflow-hidden">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Activos en Línea (Métrica Principal)
                  </span>
                  <div className="flex items-baseline gap-2.5 mt-2">
                    <span
                      className="text-4xl font-extrabold tracking-tight text-slate-900 tabular-nums"
                      style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                    >
                      {data.hero.liveAssets}
                    </span>
                    <span className="text-xs font-medium text-slate-400">
                      / {data.hero.totalAssets} totales
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#0077B6]/10 text-[#0077B6] border border-[#0077B6]/20">
                  {data.hero.coveragePct}% publicado
                </span>
              </div>

              <div className="mt-4 space-y-2">
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0077B6] transition-all duration-500"
                    style={{ width: `${Math.min(data.hero.coveragePct, 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <DeltaPill delta={data.hero.deltaActivity} suffix="cambios vs. sem. ant." />
                  <span className="text-[11px] text-slate-400">Objetivo: 100%</span>
                </div>
              </div>
            </div>

            {/* Supporting KPI 1: Productos en Catálogo */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500">Productos en Catálogo</p>
                  <p
                    className="text-3xl font-bold text-slate-900 tabular-nums mt-2"
                    style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                  >
                    {data.kpis.products.total}
                  </p>
                </div>
                <Link
                  href="/admin/products"
                  className="text-xs font-medium text-slate-400 hover:text-[#0077B6] inline-flex items-center gap-0.5 transition-colors"
                >
                  Ver <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <DeltaPill delta={data.kpis.products.delta7d} />
                <span className="text-[11px] font-medium text-slate-500">
                  {data.kpis.products.published} pub · {data.kpis.products.drafts} borrador
                </span>
              </div>
            </div>

            {/* Supporting KPI 2: Despliegues HTML */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500">Subdominios HTML</p>
                  <p
                    className="text-3xl font-bold text-slate-900 tabular-nums mt-2"
                    style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                  >
                    {data.kpis.deployments.live}
                    <span className="text-base font-medium text-slate-400">
                      /{data.kpis.deployments.total}
                    </span>
                  </p>
                </div>
                <Link
                  href="/admin/product-deployments"
                  className="text-xs font-medium text-slate-400 hover:text-[#0077B6] inline-flex items-center gap-0.5 transition-colors"
                >
                  Ver <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                {data.kpis.deployments.failed > 0 ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600">
                    <TrendingDown className="w-3.5 h-3.5" />
                    {data.kpis.deployments.failed} con error
                  </span>
                ) : (
                  <DeltaPill delta={data.kpis.deployments.delta7d} />
                )}
                <span className="text-[11px] font-medium text-slate-500">
                  {data.kpis.deployments.queued} en cola
                </span>
              </div>
            </div>

            {/* Supporting KPI 3: Guías e Ingredientes */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500">Artículos e Ingredientes</p>
                  <p
                    className="text-3xl font-bold text-slate-900 tabular-nums mt-2"
                    style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                  >
                    {data.kpis.editorial.articlesTotal + data.kpis.editorial.ingredientsTotal}
                  </p>
                </div>
                <Link
                  href="/admin/articles"
                  className="text-xs font-medium text-slate-400 hover:text-[#0077B6] inline-flex items-center gap-0.5 transition-colors"
                >
                  Ver <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <DeltaPill delta={data.kpis.editorial.delta7d} />
                <span className="text-[11px] font-medium text-slate-500">
                  {data.kpis.editorial.articlesPublished} art · {data.kpis.editorial.ingredientsTotal} ing
                </span>
              </div>
            </div>
          </div>

          {/* Row 2: Two-thirds Trend Line Chart beside One-third Category Bar Chart (No pie, No 3D) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* 2/3 Trend Line Chart */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col">
              <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Actividad Editorial y Despliegues (Últimas 8 Semanas)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Total semanal de creaciones y actualizaciones en productos, artículos y sitios HTML
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0077B6] bg-[#0077B6]/10 px-2.5 py-1 rounded-full">
                  <span className="w-2 h-2 rounded-full bg-[#0077B6]" />
                  {data.hero.thisWeekActivity} esta semana
                </span>
              </div>

              {!hasTrendData ? (
                <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center text-slate-400 border border-dashed border-slate-200 rounded-xl p-6">
                  <Layers className="w-7 h-7 text-slate-300 mb-2" />
                  <p className="text-sm font-medium text-slate-600">Sin actividad registrada en las últimas 8 semanas</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Publique un producto o despliegue un sitio HTML para ver la tendencia semanal.
                  </p>
                </div>
              ) : (
                <div className="h-[250px] w-full">
                  {isClient && (
                    <ResponsiveContainer width="100%" height={250} minWidth={0}>
                      <LineChart data={data.weeklyTrend} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis
                          dataKey="label"
                          tick={{ fill: '#64748B', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fill: '#64748B', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0].payload as TrendPoint;
                            return (
                              <div className="bg-slate-900 text-white rounded-xl px-3 py-2 text-xs shadow-lg border border-slate-800 space-y-1">
                                <p className="font-semibold text-slate-200">{row.range}</p>
                                <p className="font-bold text-white">Total actividad: {row.total}</p>
                                <div className="text-[11px] text-slate-300 space-y-0.5 pt-1 border-t border-slate-700/80">
                                  <p>Productos: {row.productos}</p>
                                  <p>Sitios HTML: {row.despliegues}</p>
                                  <p>Artículos: {row.articulos}</p>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="total"
                          stroke="#0F172A"
                          strokeWidth={2.5}
                          dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#0F172A', strokeWidth: 2 }}
                          activeDot={{ r: 5.5, fill: '#0077B6', stroke: '#FFFFFF', strokeWidth: 2 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              )}
            </div>

            {/* 1/3 Breakdown Bar Chart */}
            <div className="lg:col-span-1 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col">
              <div className="flex items-start justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Desglose por Categoría</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Comparativa de volumen</p>
                </div>

                <div className="flex p-0.5 bg-slate-100 rounded-lg text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setBarMode('subcategory')}
                    className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                      barMode === 'subcategory'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Subcat.
                  </button>
                  <button
                    type="button"
                    onClick={() => setBarMode('pillar')}
                    className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                      barMode === 'pillar'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Pilares
                  </button>
                </div>
              </div>

              {!hasBarData ? (
                <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center text-slate-400 border border-dashed border-slate-200 rounded-xl p-6">
                  <Package className="w-7 h-7 text-slate-300 mb-2" />
                  <p className="text-sm font-medium text-slate-600">Sin categorías con contenido</p>
                </div>
              ) : (
                <div className="h-[250px] w-full">
                  {isClient && (
                    <ResponsiveContainer width="100%" height={250} minWidth={0}>
                      <BarChart
                        data={activeBars}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 6, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={{ fill: '#64748B', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={108}
                          tick={{ fill: '#334155', fontSize: 11, fontWeight: 500 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: '#F1F5F9' }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0].payload as BarPoint;
                            return (
                              <div className="bg-slate-900 text-white rounded-xl px-3 py-2 text-xs shadow-lg border border-slate-800">
                                <p className="font-semibold">{row.fullName}</p>
                                <p className="text-slate-300 mt-0.5">{row.count} elementos</p>
                              </div>
                            );
                          }}
                        />
                        <Bar dataKey="count" fill="#334155" radius={[0, 6, 6, 0]} barSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Row 3: Records Table Below */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 sm:px-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Registros Recientes (Catálogo, HTML y Artículos)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Últimos elementos actualizados para revisión, publicación o despliegue
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filtrar registros…"
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0077B6]/30 focus:border-[#0077B6]"
                  />
                </div>

                <div className="flex p-0.5 bg-slate-100 rounded-xl text-xs font-medium">
                  {(
                    [
                      ['ALL', 'Todos'],
                      ['PRODUCT', 'Productos'],
                      ['DEPLOYMENT', 'Sitios HTML'],
                      ['ARTICLE', 'Artículos'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRecordFilter(key)}
                      className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                        recordFilter === key
                          ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Table Empty State */}
            {filteredRecords.length === 0 ? (
              <div className="py-14 px-6 flex flex-col items-center text-center gap-3 text-slate-400">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center">
                  <Inbox className="w-6 h-6 text-slate-400" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-700">
                    {searchQuery || recordFilter !== 'ALL'
                      ? 'No hay registros que coincidan con este filtro'
                      : 'Aún no hay productos, artículos ni despliegues creados'}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {searchQuery || recordFilter !== 'ALL'
                      ? 'Pruebe limpiando la búsqueda o cambiando de pestaña.'
                      : 'Comience añadiendo un producto o subiendo un paquete ZIP HTML.'}
                  </p>
                </div>
                {searchQuery || recordFilter !== 'ALL' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setRecordFilter('ALL');
                    }}
                    className="px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                ) : (
                  <Link
                    href="/admin/products/new"
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    Crear primer producto
                  </Link>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/80 border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="text-left px-5 py-3 font-semibold">Elemento</th>
                      <th className="text-left px-4 py-3 font-semibold">Tipo</th>
                      <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">
                        Categoría / Detalle
                      </th>
                      <th className="text-left px-4 py-3 font-semibold">Estado</th>
                      <th className="text-left px-4 py-3 font-semibold hidden sm:table-cell">
                        Actualizado
                      </th>
                      <th className="text-right px-5 py-3 font-semibold">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRecords.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5 max-w-[280px]">
                          <Link
                            href={rec.editHref}
                            className="font-semibold text-slate-900 hover:text-[#0077B6] truncate block"
                          >
                            {rec.title}
                          </Link>
                          <p
                            className="text-[11px] text-slate-400 truncate mt-0.5"
                            style={{ fontFamily: 'var(--font-admin-mono), monospace' }}
                          >
                            {rec.slug}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <KindLabel kind={rec.kind} />
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500 hidden md:table-cell max-w-[200px] truncate">
                          {rec.categoryLabel}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusFlag status={rec.status} />
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap hidden sm:table-cell">
                          {new Date(rec.updatedAt).toLocaleString('es-ES', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {rec.externalUrl && (
                              <a
                                href={rec.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Ver en vivo"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#0077B6] hover:bg-slate-100 transition-colors"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <Link
                              href={rec.editHref}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:border-[#0077B6]/40 hover:text-[#0077B6] transition-colors"
                            >
                              Gestionar
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
