import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { NextRequest } from 'next/server';

// Keystatic is not actively used. Force this route dynamic so it is not
// prerendered at build time...
export const dynamic = 'force-dynamic';

// ...and, critically, the keystatic route handler is LAZY-imported inside each
// method below rather than at module top-level. A top-level
// `import { keystaticRouteHandlers }` instantiates Keystatic's GitHub-storage
// handler at import time — which Next.js still does during build-time
// "collect page data" even for a force-dynamic route — and that throws
// "Missing required config ... KEYSTATIC_SECRET / KEYSTATIC_GITHUB_CLIENT_SECRET"
// because those (unused) OAuth secrets are intentionally unset. Deferring the
// import to request time keeps the build green; the route is super-admin gated.
async function getKeystaticHandlers() {
  const { keystaticRouteHandlers } = await import(
    '@kit/keystatic/route-handler'
  );
  return keystaticRouteHandlers;
}

/**
 * Handle GET requests for Keystatic
 * In production, only super admins can access
 */
export async function GET(request: NextRequest) {
  const handlers = await getKeystaticHandlers();

  // In development, allow all access
  if (process.env.NODE_ENV !== 'production') {
    return handlers.GET(request);
  }

  // In production, check if user is super admin
  try {
    const client = getSupabaseServerClient();
    const isAdmin = await isSuperAdmin(client);

    if (!isAdmin) {
      return new Response('Unauthorized', { status: 403 });
    }

    return handlers.GET(request);
  } catch (error) {
    console.error('Error checking admin status:', error);
    return new Response('Unauthorized', { status: 403 });
  }
}

/**
 * Handle POST requests for Keystatic
 * In production, only super admins can access
 */
export async function POST(request: NextRequest) {
  const handlers = await getKeystaticHandlers();

  // In development, allow all access
  if (process.env.NODE_ENV !== 'production') {
    return handlers.POST(request);
  }

  // In production, check if user is super admin
  try {
    const client = getSupabaseServerClient();
    const isAdmin = await isSuperAdmin(client);

    if (!isAdmin) {
      return new Response('Unauthorized', { status: 403 });
    }

    return handlers.POST(request);
  } catch (error) {
    console.error('Error checking admin status:', error);
    return new Response('Unauthorized', { status: 403 });
  }
}
