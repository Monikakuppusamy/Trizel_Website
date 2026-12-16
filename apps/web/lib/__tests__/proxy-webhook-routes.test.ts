import { NextRequest } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TRZ-360: proxy.ts lets exactly the routes in lib/webhook-paths.ts past its request-forgery check: the database
 * webhook's POST to /api/invoices/trigger-validation reaches the route, and a path that only starts with a webhook route
 * meets the check like any other POST.
 */

const csrfChecked: string[] = [];

vi.mock('@edge-csrf/nextjs', () => {
  class CsrfError extends Error {}
  return {
    CsrfError,
    createCsrfProtect: () => async (request: NextRequest) => {
      csrfChecked.push(request.nextUrl.pathname);
      throw new CsrfError('missing token');
    },
  };
});
vi.mock('@kit/admin', () => ({ isSuperAdmin: async () => false }));
vi.mock('@kit/shared/utils', () => ({ getSafeRedirectPath: (p: string | null, d: string) => p ?? d }));
vi.mock('@kit/supabase/check-requires-mfa', () => ({ checkRequiresMultiFactorAuthentication: async () => false }));
vi.mock('@kit/supabase/middleware-client', () => ({ createMiddlewareClient: () => ({}) }));
vi.mock('~/config/app.config', () => ({ default: { production: false } }));
vi.mock('~/config/paths.config', () => ({
  default: { auth: { signIn: '/auth/sign-in', verifyMfa: '/auth/verify' }, app: { home: '/home' } },
}));

import { proxy } from '../../proxy';

function post(path: string) {
  return new NextRequest(`http://localhost${path}`, { method: 'POST', body: '{}' });
}

beforeEach(() => {
  csrfChecked.length = 0;
});

describe('proxy and the webhook routes', () => {
  it('lets the database webhook reach trigger-validation without a request-forgery token', async () => {
    const res = await proxy(post('/api/invoices/trigger-validation'));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-middleware-next')).toBe('1');
    expect(csrfChecked).toEqual([]);
  });

  it('lets the database webhook reach /api/db/webhook the same way', async () => {
    const res = await proxy(post('/api/db/webhook'));
    expect(res.headers.get('x-middleware-next')).toBe('1');
    expect(csrfChecked).toEqual([]);
  });

  it('checks a path that only starts with a webhook route like any other POST', async () => {
    const res = await proxy(post('/api/db/webhook-test'));
    expect(csrfChecked).toEqual(['/api/db/webhook-test']);
    expect(res.status).toBe(401);
  });
});
