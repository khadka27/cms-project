import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

interface TrendBucket {
  label: string;
  range: string;
  productos: number;
  articulos: number;
  despliegues: number;
  total: number;
}

function formatShortEs(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, '0');
  const mon = MONTHS_ES[date.getUTCMonth()] || '';
  return `${day} ${mon}`;
}

async function safeQuery<T>(
  name: string,
  fn: () => Promise<T>,
  fallback: T,
  errors: string[]
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[Admin Overview GET] Query "${name}" failed:`, err);
    errors.push(`${name}: ${msg}`);
    return fallback;
  }
}

export async function GET() {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) return auth.response;

    const queryErrors: string[] = [];

    const [
      products,
      articles,
      deployments,
      ingredients,
      categoriesCount,
      subcategories,
      subscribers,
      authors,
    ] = await Promise.all([
      safeQuery(
        'products',
        () =>
          prisma.product.findMany({
            select: {
              id: true,
              name: true,
              slug: true,
              status: true,
              categoryType: true,
              subcategoryId: true,
              createdAt: true,
              updatedAt: true,
            },
            orderBy: { updatedAt: 'desc' },
          }),
        [],
        queryErrors
      ),
      safeQuery(
        'articles',
        () =>
          prisma.article.findMany({
            select: {
              id: true,
              title: true,
              slug: true,
              status: true,
              publishedAt: true,
              authorId: true,
              createdAt: true,
              updatedAt: true,
            },
            orderBy: { updatedAt: 'desc' },
          }),
        [],
        queryErrors
      ),
      safeQuery(
        'deployments',
        () =>
          prisma.productDeployment.findMany({
            select: {
              id: true,
              title: true,
              slug: true,
              subdomain: true,
              deploymentUrl: true,
              status: true,
              sslStatus: true,
              currentVersion: true,
              createdAt: true,
              updatedAt: true,
              deployedAt: true,
            },
            orderBy: { updatedAt: 'desc' },
          }),
        [],
        queryErrors
      ),
      safeQuery(
        'ingredients',
        () =>
          prisma.ingredient.findMany({
            select: { id: true, createdAt: true, updatedAt: true },
          }),
        [],
        queryErrors
      ),
      safeQuery('categories', () => prisma.category.count(), 0, queryErrors),
      safeQuery(
        'subcategories',
        () =>
          prisma.subcategory.findMany({
            select: {
              id: true,
              name: true,
              categoryType: true,
            },
          }),
        [],
        queryErrors
      ),
      safeQuery(
        'subscribers',
        () =>
          prisma.subscriber.findMany({
            select: { id: true, active: true, createdAt: true },
          }),
        [],
        queryErrors
      ),
      safeQuery(
        'authors',
        () =>
          prisma.author.findMany({
            select: { id: true, name: true },
          }),
        [],
        queryErrors
      ),
    ]);

    // If all core tables failed (e.g. DB unreachable), surface 500 so UI shows Error View
    if (
      queryErrors.some((e) => e.startsWith('products:')) &&
      queryErrors.some((e) => e.startsWith('articles:')) &&
      queryErrors.some((e) => e.startsWith('deployments:'))
    ) {
      return NextResponse.json(
        { error: 'No se pudo conectar con la base de datos para cargar el panel.' },
        { status: 500 }
      );
    }

    const subcategoryMap = new Map(subcategories.map((s) => [s.id, s.name]));
    const authorMap = new Map(authors.map((a) => [a.id, a.name]));

    const subcategoryCounts = new Map<string, number>();
    for (const p of products) {
      if (p.subcategoryId) {
        subcategoryCounts.set(p.subcategoryId, (subcategoryCounts.get(p.subcategoryId) || 0) + 1);
      }
    }

    const now = Date.now();
    const weekAgo = now - 7 * DAY_MS;
    const twoWeeksAgo = now - 14 * DAY_MS;

    const toTime = (d: Date | string | null | undefined): number | null => {
      if (!d) return null;
      const t = d instanceof Date ? d.getTime() : new Date(d).getTime();
      return Number.isFinite(t) ? t : null;
    };

    const inRange = (date: Date | string | null | undefined, startMs: number, endMs: number) => {
      const t = toTime(date);
      return t !== null && t >= startMs && t < endMs;
    };

    const publishedProducts = products.filter((p) => p.status === 'PUBLISHED').length;
    const publishedArticles = articles.filter((a) => a.status === 'PUBLISHED').length;
    const deployedSites = deployments.filter((d) => d.status === 'DEPLOYED').length;
    const failedDeployments = deployments.filter(
      (d) => d.status === 'FAILED' || d.sslStatus === 'FAILED'
    ).length;
    const queuedDeployments = deployments.filter((d) =>
      ['QUEUED', 'VALIDATING', 'EXTRACTING', 'DEPLOYING', 'SSL_PENDING'].includes(d.status)
    ).length;

    const totalAssets = products.length + articles.length + deployments.length;
    const liveAssets = publishedProducts + publishedArticles + deployedSites;
    const coveragePct = totalAssets > 0 ? Math.round((liveAssets / totalAssets) * 100) : 0;

    // Weekly deltas (last 7d vs previous 7d)
    const prodThisWeek = products.filter((p) => inRange(p.updatedAt, weekAgo, now + 1)).length;
    const prodPrevWeek = products.filter((p) => inRange(p.updatedAt, twoWeeksAgo, weekAgo)).length;

    const depThisWeek = deployments.filter((d) => inRange(d.updatedAt, weekAgo, now + 1)).length;
    const depPrevWeek = deployments.filter((d) => inRange(d.updatedAt, twoWeeksAgo, weekAgo)).length;

    const artThisWeek =
      articles.filter((a) => inRange(a.updatedAt, weekAgo, now + 1)).length +
      ingredients.filter((i) => inRange(i.updatedAt, weekAgo, now + 1)).length;
    const artPrevWeek =
      articles.filter((a) => inRange(a.updatedAt, twoWeeksAgo, weekAgo)).length +
      ingredients.filter((i) => inRange(i.updatedAt, twoWeeksAgo, weekAgo)).length;

    const heroThisWeek = prodThisWeek + depThisWeek + artThisWeek;
    const heroPrevWeek = prodPrevWeek + depPrevWeek + artPrevWeek;

    const activeSubscribers = subscribers.filter((s) => s.active).length;

    // 8-week velocity trend for line chart
    const weeklyTrend: TrendBucket[] = [];
    for (let i = 7; i >= 0; i--) {
      const bucketEnd = now - i * 7 * DAY_MS;
      const bucketStart = bucketEnd - 7 * DAY_MS;
      const startDate = new Date(bucketStart);
      const endDate = new Date(bucketEnd);

      const pCount = products.filter(
        (p) => inRange(p.createdAt, bucketStart, bucketEnd + 1) || inRange(p.updatedAt, bucketStart, bucketEnd + 1)
      ).length;
      const aCount = articles.filter(
        (a) => inRange(a.createdAt, bucketStart, bucketEnd + 1) || inRange(a.updatedAt, bucketStart, bucketEnd + 1)
      ).length;
      const dCount = deployments.filter(
        (d) =>
          inRange(d.deployedAt || d.createdAt, bucketStart, bucketEnd + 1) ||
          inRange(d.updatedAt, bucketStart, bucketEnd + 1)
      ).length;

      const label = i === 0 ? 'Esta sem.' : formatShortEs(startDate);
      const range = `${formatShortEs(startDate)} – ${formatShortEs(endDate)}`;

      weeklyTrend.push({
        label,
        range,
        productos: pCount,
        articulos: aCount,
        despliegues: dCount,
        total: pCount + aCount + dCount,
      });
    }

    // Category / pillar comparison for bar chart (computed in JS to avoid Prisma adapter _count orderBy issues)
    const subcategoryBars = [...subcategories]
      .map((s) => ({
        name: s.name.length > 16 ? `${s.name.slice(0, 15)}…` : s.name,
        fullName: s.name,
        count: subcategoryCounts.get(s.id) || 0,
        type: s.categoryType,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const pillarBars = [
      { name: 'Productos', fullName: 'Productos en Catálogo', count: products.length },
      { name: 'Sitios HTML', fullName: 'Despliegues HTML', count: deployments.length },
      { name: 'Artículos', fullName: 'Guías y Artículos', count: articles.length },
      { name: 'Ingredientes', fullName: 'Fichas de Ingredientes', count: ingredients.length },
      { name: 'Subcategorías', fullName: 'Subcategorías', count: subcategories.length },
    ];

    // Unified recent activity table
    const records = [
      ...products.map((p) => ({
        id: `prod-${p.id}`,
        title: p.name,
        slug: p.slug,
        kind: 'PRODUCT' as const,
        categoryLabel: subcategoryMap.get(p.subcategoryId) || p.categoryType,
        status: p.status,
        updatedAt: (p.updatedAt instanceof Date ? p.updatedAt : new Date(p.updatedAt)).toISOString(),
        editHref: `/admin/products/${p.id}`,
        externalUrl: `/${p.slug}`,
      })),
      ...deployments.map((d) => ({
        id: `dep-${d.id}`,
        title: d.title,
        slug: d.subdomain,
        kind: 'DEPLOYMENT' as const,
        categoryLabel: `v${d.currentVersion} · HTML Subdomain`,
        status: d.status,
        updatedAt: (d.updatedAt instanceof Date ? d.updatedAt : new Date(d.updatedAt)).toISOString(),
        editHref: `/admin/product-deployments/${d.id}`,
        externalUrl: d.status === 'DEPLOYED' ? d.deploymentUrl : null,
      })),
      ...articles.map((a) => ({
        id: `art-${a.id}`,
        title: a.title,
        slug: a.slug,
        kind: 'ARTICLE' as const,
        categoryLabel: (a.authorId && authorMap.get(a.authorId)) || 'Editorial',
        status: a.status,
        updatedAt: (a.updatedAt instanceof Date ? a.updatedAt : new Date(a.updatedAt)).toISOString(),
        editHref: `/admin/articles/${a.id}`,
        externalUrl: `/article/${a.slug}`,
      })),
    ]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 15);

    return NextResponse.json({
      hero: {
        liveAssets,
        totalAssets,
        coveragePct,
        thisWeekActivity: heroThisWeek,
        prevWeekActivity: heroPrevWeek,
        deltaActivity: heroThisWeek - heroPrevWeek,
      },
      kpis: {
        products: {
          total: products.length,
          published: publishedProducts,
          drafts: products.length - publishedProducts,
          delta7d: prodThisWeek - prodPrevWeek,
          thisWeek: prodThisWeek,
        },
        deployments: {
          total: deployments.length,
          live: deployedSites,
          failed: failedDeployments,
          queued: queuedDeployments,
          delta7d: depThisWeek - depPrevWeek,
          thisWeek: depThisWeek,
        },
        editorial: {
          articlesTotal: articles.length,
          articlesPublished: publishedArticles,
          ingredientsTotal: ingredients.length,
          authorsTotal: authors.length,
          categoriesTotal: categoriesCount,
          subcategoriesTotal: subcategories.length,
          subscribersActive: activeSubscribers,
          delta7d: artThisWeek - artPrevWeek,
          thisWeek: artThisWeek,
        },
      },
      weeklyTrend,
      subcategoryBars,
      pillarBars,
      records,
      warnings: queryErrors.length > 0 ? queryErrors : undefined,
    });
  } catch (err) {
    console.error('[Admin Overview GET] Fatal Error:', err);
    return NextResponse.json(
      { error: 'No se pudo cargar el resumen operativo del panel.' },
      { status: 500 }
    );
  }
}
