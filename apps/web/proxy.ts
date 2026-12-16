import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export const config = {
  matcher: ['/((?!_next/static|_next/image|images|locales|assets).*)'],
};

/**
 * Website-only version: no sessions, no database and no protected areas, so the
 * proxy only tags each request with a correlation id for logging.
 */
export function proxy(request: NextRequest) {
  request.headers.set('x-correlation-id', crypto.randomUUID());

  return NextResponse.next();
}
