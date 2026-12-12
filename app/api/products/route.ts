import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import prisma from '@/lib/db';
// Diagnostic: Force rebuild v3 after successful pnpm prisma generate



export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const subcategoryId = searchParams.get('subcategoryId');
    const slug = searchParams.get('slug');

    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '12');
    const skip = (page - 1) * limit;

    const isAdmin = searchParams.get('admin') === 'true';

    // Single product by slug
    if (slug) {
      const product = await (prisma.product.findFirst as any)({
        where: isAdmin ? { slug } : { slug, status: 'PUBLISHED' },
        include: {
          subcategory: {
            include: { category: true },
          },
          author: true,
          deployment: {
            select: {
              id: true,
              subdomain: true,
              deploymentUrl: true,
              status: true,
              sslStatus: true,
            },
          },
        },
      });
      if (!product) return NextResponse.json({ error: 'Not found' }, { status: 404 });
      return NextResponse.json(product);
    }
    
    // Construct where clause
    const where: any = {};
    if (!isAdmin) {
      where.status = 'PUBLISHED';
    }

    const subcategorySlug = searchParams.get('subcategory');
    if (subcategoryId) {
      where.subcategoryId = subcategoryId;
    } else if (subcategorySlug) {
      where.subcategory = { slug: subcategorySlug };
    } else if (type && type.toLowerCase() !== 'all') {
      if (['NUTRA', 'ECOM'].includes(type.toUpperCase())) {
        where.categoryType = type.toUpperCase();
      } else {
        where.subcategory = { slug: type.toLowerCase() };
      }
    }

    // Fetch products and total count
    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          subcategory: {
            include: {
              category: true,
            },
          },
          deployment: {
            select: {
              id: true,
              subdomain: true,
              deploymentUrl: true,
              status: true,
              sslStatus: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.product.count({ where }),
    ]);
    
    return NextResponse.json({
      products,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      }
    });
  } catch (error) {
    console.error('Products GET error:', error);
    // Return empty array during build time or when database is not available
    if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
      return NextResponse.json([]);
    }
    return NextResponse.json({ error: 'Failed to fetch products' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const sanitizedSlug = (body.slug || body.name || '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '')
      .replace(/-+/g, '-');

    if (!sanitizedSlug) {
      return NextResponse.json({ error: 'A valid slug or product name is required' }, { status: 400 });
    }

    const productData = {
      name: body.name,
      slug: sanitizedSlug,
      price: parseFloat(body.price),
      categoryType: body.categoryType.toUpperCase() as any,
      status: (body.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT') as any,
      subcategoryId: body.subcategoryId,
      authorId: body.authorId || null,
      shortDescription: body.shortDescription || '',
      detailedDescription: body.detailedDescription || '',
      keyFeatures: body.keyFeatures || '',
      metaTitle: body.metaTitle || body.name,
      metaDescription: body.metaDescription || body.shortDescription || '',
      image: body.image || '',
      featuredImage: body.featuredImage || '',
      readMoreLink: body.readMoreLink || '',
      buyNowLink: body.buyNowLink || '',
    };
    
    const created = await prisma.product.create({
      data: {
        ...productData,
        ingredients: body.ingredientIds?.length ? {
          connect: body.ingredientIds.map((id: string) => ({ id }))
        } : undefined
      },
    });

    // Notify registered subscribers in background if product is PUBLISHED
    if (created.status === 'PUBLISHED') {
      (async () => {
        try {
          const subscribers = await prisma.subscriber.findMany({
            where: { active: true },
            select: { email: true },
          });
          if (subscribers.length > 0) {
            const { sendNewProductNotificationToSubscribers } = await import('@/lib/mail');
            await sendNewProductNotificationToSubscribers(
              {
                id: created.id,
                name: created.name,
                slug: created.slug,
                price: created.price,
                shortDescription: created.shortDescription,
                detailedDescription: created.detailedDescription,
                buyNowLink: created.buyNowLink || undefined,
              },
              subscribers.map((s) => s.email)
            );
          }
        } catch (mailErr) {
          console.error('[Products POST] Error notifying subscribers:', mailErr);
        }
      })();
    }

    // Invalidate sitemap & catalog caches so new product is immediately indexed
    revalidatePath('/sitemap.xml');
    revalidatePath('/products');
    revalidatePath('/');
    if (created?.slug) {
      revalidatePath(`/${created.slug}`);
    }
    
    return NextResponse.json(created, { status: 201 });
  } catch (error: any) {
    console.error('Products POST error:', error);
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { error: 'A product with this URL slug already exists. Please choose a different slug.' },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: 'Failed to create product' }, { status: 500 });
  }
}
