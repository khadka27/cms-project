import prisma from '@/lib/db';

async function safeRevalidatePaths(paths: string[]) {
  try {
    const mod = await import('next/cache');
    if (typeof mod.revalidatePath === 'function') {
      for (const p of paths) {
        mod.revalidatePath(p);
      }
    }
  } catch {
    // Standalone PM2 worker runs outside Next.js request context; ignore safely
  }
}

async function resolveDefaultSubcategoryId(preferredSubcategoryId?: string | null): Promise<string> {
  if (preferredSubcategoryId) {
    const exists = await prisma.subcategory.findUnique({
      where: { id: preferredSubcategoryId },
      select: { id: true },
    });
    if (exists) return exists.id;
  }

  const firstSub = await prisma.subcategory.findFirst({
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (firstSub) return firstSub.id;

  // Create fallback category & subcategory if DB is completely empty
  let category = await prisma.category.findFirst({
    where: { slug: 'supplements' },
    select: { id: true },
  });
  if (!category) {
    category = await prisma.category.create({
      data: {
        name: 'Suplementos y Productos',
        slug: 'supplements',
        type: 'NUTRA',
        description: 'Catálogo general de productos y suplementos nutricionales.',
      },
      select: { id: true },
    });
  }

  const sub = await prisma.subcategory.create({
    data: {
      name: 'Productos Destacados',
      slug: 'productos-destacados',
      categoryType: 'NUTRA',
      categoryId: category.id,
      description: 'Productos oficiales desplegados y verificados.',
    },
    select: { id: true },
  });

  return sub.id;
}

/**
 * Synchronizes a ProductDeployment with the main Product catalog (`products` table)
 * so deployed HTML product sites appear cleanly in `/products` and `/admin/products`.
 */
export async function syncDeploymentToProduct(deploymentId: string): Promise<string | null> {
  const deployment = await prisma.productDeployment.findUnique({
    where: { id: deploymentId },
    include: { product: true },
  });
  if (!deployment) return null;

  const isLive = deployment.status === 'DEPLOYED';

  // If listing is disabled, unpublish linked product if one exists
  if (!deployment.listInProducts) {
    if (deployment.productId) {
      await prisma.product.update({
        where: { id: deployment.productId },
        data: { status: 'DRAFT' },
      }).catch(() => {});
      await safeRevalidatePaths(['/products', '/', '/sitemap.xml']);
    }
    return deployment.productId;
  }

  const subcategoryId = await resolveDefaultSubcategoryId(deployment.subcategoryId);
  const subRecord = await prisma.subcategory.findUnique({
    where: { id: subcategoryId },
    select: { categoryType: true },
  });

  const targetStatus = isLive ? 'PUBLISHED' : 'DRAFT';
  const summaryText =
    deployment.shortDescription?.trim() ||
    `Sitio oficial y ficha interactiva de ${deployment.title}. Desplegado en ${deployment.subdomain}.`;
  const detailedHtml = `
    <h2>${deployment.title} — Sitio Web Oficial del Producto</h2>
    <p>${summaryText}</p>
    <p>Este producto cuenta con una página oficial dedicada verificada en nuestro dominio de productos:
      <a href="${deployment.deploymentUrl}" target="_blank" rel="noopener noreferrer">${deployment.deploymentUrl}</a>.
    </p>
  `.trim();
  const coverImage =
    deployment.coverImage?.trim() ||
    'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=800&auto=format&fit=crop&q=80';

  if (deployment.productId && deployment.product) {
    await prisma.product.update({
      where: { id: deployment.productId },
      data: {
        name: deployment.title,
        price: deployment.price || 0,
        status: targetStatus,
        subcategoryId,
        categoryType: subRecord?.categoryType || 'ECOM',
        shortDescription: summaryText,
        detailedDescription: detailedHtml,
        image: coverImage,
        featuredImage: coverImage,
        buyNowLink: deployment.deploymentUrl,
        readMoreLink: deployment.deploymentUrl,
        metaTitle: `${deployment.title} | NutritionalReviews`,
        metaDescription: summaryText.slice(0, 160),
      },
    });
    await safeRevalidatePaths(['/products', '/', '/sitemap.xml', `/${deployment.product.slug}`]);
    return deployment.productId;
  }

  // Only create a new Product entry once ready/requested (or as DRAFT while queued)
  // Resolve unique slug for Product table in case an editorial review already uses the same slug
  let candidateSlug = deployment.slug;
  const slugCollision = await prisma.product.findUnique({
    where: { slug: candidateSlug },
    select: { id: true },
  });
  if (slugCollision) {
    candidateSlug = `${deployment.slug}-site`;
    let n = 2;
    while (await prisma.product.findUnique({ where: { slug: candidateSlug }, select: { id: true } })) {
      candidateSlug = `${deployment.slug}-site-${n++}`;
    }
  }

  const createdProduct = await prisma.product.create({
    data: {
      name: deployment.title,
      slug: candidateSlug,
      price: deployment.price || 0,
      categoryType: subRecord?.categoryType || 'ECOM',
      status: targetStatus,
      subcategoryId,
      shortDescription: summaryText,
      detailedDescription: detailedHtml,
      keyFeatures: [
        'Página Oficial HTML Verificada',
        `Subdominio Seguro: ${deployment.subdomain}`,
        deployment.sslStatus === 'ACTIVE' ? 'Certificado SSL HTTPS Activo' : 'Despliegue Gestionado',
      ].join('\n'),
      metaTitle: `${deployment.title} | NutritionalReviews`,
      metaDescription: summaryText.slice(0, 160),
      image: coverImage,
      imageAlt: deployment.title,
      featuredImage: coverImage,
      featuredImageAlt: deployment.title,
      buyNowLink: deployment.deploymentUrl,
      readMoreLink: deployment.deploymentUrl,
    },
  });

  await prisma.productDeployment.update({
    where: { id: deployment.id },
    data: { productId: createdProduct.id },
  });

  await safeRevalidatePaths(['/products', '/', '/sitemap.xml', `/${createdProduct.slug}`]);
  return createdProduct.id;
}
