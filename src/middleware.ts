import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isStaffStillActive, staffIdFromAuthHeader } from '@/lib/activeStaff';

// Define public routes that don't require authentication
const publicRoutes = ['/login', '/api/auth/login'];

// Define routes that should redirect to dashboard if authenticated
const _authRoutes = ['/login'];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Admin API: a deactivated admin or packer loses access at once, even with a sign-in that has not expired.
  // Requests without a valid staff token pass through; each route still checks the token itself.
  if (pathname.startsWith('/api/admin')) {
    const staffId = staffIdFromAuthHeader(request.headers.get('authorization'));
    if (staffId) {
      try {
        if (!(await isStaffStillActive(staffId))) {
          return NextResponse.json({ error: 'Your access has been turned off. Ask an admin to turn it back on.', code: 'ACCOUNT_DEACTIVATED' }, { status: 401 });
        }
      } catch (err) {
        // the database could not be reached: let the request through (the route will most likely fail on its own)
        console.error('[middleware] staff check failed:', err);
      }
    }
    return NextResponse.next();
  }

  // Skip middleware for static files, images, and Next.js internal routes
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/static') ||
    pathname.startsWith('/images') ||
    pathname.startsWith('/favicon.ico') ||
    pathname.includes('.') // Files with extensions
  ) {
    return NextResponse.next();
  }

  // Note: Since we're using localStorage for tokens (not cookies),
  // middleware cannot access them. We rely on client-side auth guards instead.
  // Middleware only handles basic routing logic.

  // Check if route is public
  const _isPublicRoute = publicRoutes.some(route => pathname.startsWith(route));

  // Allow all routes to pass through
  // Client-side auth guards in AdminLayout will handle authentication checks
  return NextResponse.next();
}

// Configure which routes should be handled by this middleware
export const config = {
  runtime: 'nodejs',
  matcher: [
    '/api/admin/:path*',
    /*
     * Match all request paths except:
     * - api routes (handled separately)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (images, etc.)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)',
  ],
};
