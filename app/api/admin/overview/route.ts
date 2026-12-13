import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { requireAdminSession } from '@/lib/product-deployment/auth';

const DAY_MS = 24 * 60 * 60 * 1000;

interface TrendBucket {
  label: string;
  range: string;
  productos: number;
  articulos: number;
  despliegues: number;
  total: number;
}

export async function GET() {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  try {
    const [
      products,
      articles,
      deployments,
      ingredientsCount,
      ingredientsRecent,
      categoriesCount,
      subcategories,
      subscribers,
      authorsCount,
    ] = await Promise.all([
      prisma.product.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          categoryType: true,
          createdAt: true,
          updatedAt: true,
          subcategory: { select: { name: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.article.findMany({
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          publishedAt: true,
          createdAt: true,
          updatedAt: true,
          author: { select: { name: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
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
      prisma.ingredient.count(),
      prisma.ingredient.findMany({
        select: { createdAt: true, updatedAt: true },
      }),
      prisma.category.count(),
      prisma.subcategory.findMany({
        select: {
          id: true,
          name: true,
          categoryType: true,
          _count: { select: { products: true } },
        },
        orderBy: { products: { _count: 'desc' } },
      }),
      prisma.subscriber.findMany({
        select: { id: true, active: true, createdAt: true },
      }),
      prisma.author.count(),
    ]);

    const now = Date.now();
    const weekAgo = now - 7 * DAY_MS;
    const twoWeeksAgo = now - 14 * DAY_MS;

    const inRange = (date: Date | null | undefined, startMs: number, endMs: number) => {
      if (!date) return false;
      const t = date.getTime();
      return t >= startMs && t < endMs;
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
      ingredientsRecent.filter((i) => inRange(i.updatedAt, weekAgo, now + 1)).length;
    const artPrevWeek =
      articles.filter((a) => inRange(a.updatedAt, twoWeeksAgo, weekAgo)).length +
      ingredientsRecent.filter((i) => inRange(i.updatedAt, twoWeeksAgo, weekAgo)).length;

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

      const label =
        i === 0
          ? 'Esta sem.'
          : startDate.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
      const range = `${startDate.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} – ${endDate.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}`;

      weeklyTrend.push({
        label,
        range,
        productos: pCount,
        articulos: aCount,
        despliegues: dCount,
        total: pCount + aCount + dCount,
      });
    }

    // Category / pillar comparison for bar chart (no pie, no 3D)
    const subcategoryBars = subcategories.slice(0, 6).map((s) => ({
      name: s.name.length > 16 ? `${s.name.slice(0, 15)}…` : s.name,
      fullName: s.name,
      count: s._count.products,
      type: s.categoryType,
    }));

    const pillarBars = [
      { name: 'Productos', fullName: 'Productos en Catálogo', count: products.length },
      { name: 'Sitios HTML', fullName: 'Despliegues HTML', count: deployments.length },
      { name: 'Artículos', fullName: 'Guías y Artículos', count: articles.length },
      { name: 'Ingredientes', fullName: 'Fichas de Ingredientes', count: ingredientsCount },
      { name: 'Subcategorías', fullName: 'Subcategorías', count: subcategories.length },
    ];

    // Unified recent activity table
    const records = [
      ...products.map((p) => ({
        id: `prod-${p.id}`,
        title: p.name,
        slug: p.slug,
        kind: 'PRODUCT' as const,
        categoryLabel: p.subcategory?.name || p.categoryType,
        status: p.status,
        updatedAt: p.updatedAt.toISOString(),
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
        updatedAt: d.updatedAt.toISOString(),
        editHref: `/admin/product-deployments/${d.id}`,
        externalUrl: d.status === 'DEPLOYED' ? d.deploymentUrl : null,
      })),
      ...articles.map((a) => ({
        id: `art-${a.id}`,
        title: a.title,
        slug: a.slug,
        kind: 'ARTICLE' as const,
        categoryLabel: a.author?.name || 'Editorial',
        status: a.status,
        updatedAt: a.updatedAt.toISOString(),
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
          ingredientsTotal: ingredientsCount,
          authorsTotal: authorsCount,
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
    });
  } catch (err) {
    console.error('[Admin Overview GET] Error:', err);
    return NextResponse.json(
      { error: 'No se pudo cargar el resumen operativo del panel.' },
      { status: 500 }
    );
  }
}
