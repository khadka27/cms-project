import { withAuth, type NextRequestWithAuth } from 'next-auth/middleware';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

const authMiddleware = withAuth(
  function mainSiteProxy(req: NextRequestWithAuth) {
    const url = req.nextUrl;

    // Check if user is trying to access admin routes
    if (req.nextUrl.pathname.startsWith('/admin') && 
        req.nextUrl.pathname !== '/admin/login') {
      
      // Check if user has admin role
      if (req.nextauth.token?.role !== 'admin') {
        return NextResponse.redirect(new URL('/admin/login', req.url));
      }
    }
    
    const response = NextResponse.next();
    if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api')) {
      response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    return response;
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        // Allow access to login page without authentication
        if (req.nextUrl.pathname === '/admin/login') {
          return true;
        }
        
        // For admin routes, require authentication and admin role
        if (req.nextUrl.pathname.startsWith('/admin')) {
          return !!token && token.role === 'admin';
        }
        
        // Allow all other public routes without authentication
        return true;
      },
    },
  }
);

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim();
  const hostname = host.split(':')[0].toLowerCase();
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  const url = req.nextUrl;

  // 1. Canonical consolidation: www -> non-www (301 Permanent Redirect)
  if (host.startsWith('www.')) {
    const nonWwwHost = host.replace(/^www\./i, '');
    return NextResponse.redirect(`https://${nonWwwHost}${url.pathname}${url.search}`, 301);
  }

  // 2. Protocol enforcement: http -> https in production
  if (proto === 'http' && process.env.NODE_ENV === 'production' && !host.includes('localhost')) {
    return NextResponse.redirect(`https://${host}${url.pathname}${url.search}`, 301);
  }

  // 3. Deployed Product Subdomain Routing (Coolify Wildcard Proxy -> /api/live-product/[host])
  const baseDomain = (process.env.PRODUCT_BASE_DOMAIN || 'nutritionalreviews.org').toLowerCase();
  const isProductSubdomain =
    (hostname.endsWith(`.${baseDomain}`) && hostname !== baseDomain && hostname !== `www.${baseDomain}`) ||
    (hostname.endsWith('.localhost') && hostname !== 'localhost');

  if (isProductSubdomain && !url.pathname.startsWith('/api/live-product/')) {
    // Never expose CMS admin or admin APIs on untrusted product HTML subdomains
    if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/admin')) {
      return new NextResponse('Not Found', { status: 404 });
    }
    const targetPath = url.pathname === '/' ? '' : url.pathname;
    return NextResponse.rewrite(new URL(`/api/live-product/${hostname}${targetPath}`, req.url));
  }

  return (authMiddleware as (req: NextRequest, event: NextFetchEvent) => ReturnType<typeof authMiddleware>)(req, event);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static build assets)
     * - _next/image (image optimization pipeline)
     * - Static asset files
     */
    '/((?!_next/static|_next/image).*)',
  ],
};
