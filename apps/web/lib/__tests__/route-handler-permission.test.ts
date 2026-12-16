import { NextRequest, NextResponse } from 'next/server';

import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { z } from 'zod';

import { type RoutePermission, enhanceRouteHandler } from '@kit/next/routes';

/**
 * The `permission` option of enhanceRouteHandler. It is an access check, so every test here is
 * about what happens when the answer is anything other than a plain yes: the handler must not run.
 *
 * It lives in apps/web because @kit/next has no test runner of its own; the alias for
 * '@kit/next/routes' in apps/web/vitest.config.ts points at the package's source.
 */

const { rpc, adminClient, requireUser } = vi.hoisted(() => ({
  rpc: vi.fn(),
  adminClient: vi.fn(() => {
    throw new Error('the permission check must never use the admin client');
  }),
  requireUser: vi.fn(),
}));
const userClient = { rpc };

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => userClient),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: adminClient,
}));

vi.mock('@kit/supabase/require-user', () => ({
  requireUser,
}));

vi.mock('@kit/auth/captcha/server', () => ({
  verifyCaptchaToken: vi.fn(),
}));

// next/navigation's redirect throws to end the request; the test setup's mock of the module has no
// redirect at all, so give it one that throws something recognisable.
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

function signedIn() {
  requireUser.mockResolvedValue({
    error: null,
    data: { id: USER_ID, email: 'member@example.com' },
  });
}

function signedOut() {
  requireUser.mockResolvedValue({
    error: new Error('Authentication required'),
    data: null,
    redirectTo: '/auth/sign-in',
  });
}

function request(body: unknown = { name: 'x' }) {
  return new NextRequest(`http://localhost:3000/api/things/${ACCOUNT_ID}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const routeParams = { params: Promise.resolve({ accountId: ACCOUNT_ID }) };

function buildRoute(permission?: RoutePermission) {
  const handler = vi.fn(async () => NextResponse.json({ ran: true }));
  const route = enhanceRouteHandler(handler, {
    schema: z.object({ name: z.string() }),
    permission,
  });
  return { handler, route };
}

const partnersManage: RoutePermission = {
  name: 'partners.manage',
  accountId: ({ params }) => params.accountId!,
};

describe('enhanceRouteHandler · permission option', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('signed out: ends the request at sign-in as it always has, and never asks or runs the handler', async () => {
    signedOut();
    const { handler, route } = buildRoute(partnersManage);

    await expect(route(request(), routeParams)).rejects.toThrow(
      'NEXT_REDIRECT /auth/sign-in',
    );
    expect(rpc).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it('a member without the permission gets 403 and the handler is not called', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: false, error: null });
    const { handler, route } = buildRoute(partnersManage);

    const res = await route(request(), routeParams);

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: 'You do not have permission to perform this action',
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('asks has_permission for the signed-in user, the named account and the named permission, with the user client', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: false, error: null });
    const { route } = buildRoute(partnersManage);

    await route(request(), routeParams);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('has_permission', {
      user_id: USER_ID,
      account_id: ACCOUNT_ID,
      permission_name: 'partners.manage',
    });
    expect(adminClient).not.toHaveBeenCalled();
  });

  it('a member with the permission reaches the handler', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: true, error: null });
    const { handler, route } = buildRoute(partnersManage);

    const res = await route(request(), routeParams);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ran: true });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('hands the handler the account it checked, so the handler can act on that one', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: true, error: null });
    const { handler, route } = buildRoute(partnersManage);

    await route(request(), routeParams);

    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ checkedAccountId: ACCOUNT_ID }),
    );
  });

  it('types the checked account as a string with the option and undefined without it', () => {
    enhanceRouteHandler(
      ({ checkedAccountId }) => {
        expectTypeOf(checkedAccountId).toEqualTypeOf<string>();
        return NextResponse.json({});
      },
      { permission: partnersManage },
    );
    enhanceRouteHandler(
      ({ checkedAccountId }) => {
        expectTypeOf(checkedAccountId).toEqualTypeOf<undefined>();
        return NextResponse.json({});
      },
      { auth: true },
    );
  });

  it('fails closed when the RPC returns an error', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const { handler, route } = buildRoute(partnersManage);

    const res = await route(request(), routeParams);

    expect(res.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it('fails closed when the RPC returns an error alongside a true', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: true, error: { message: 'boom' } });
    const { handler, route } = buildRoute(partnersManage);

    const res = await route(request(), routeParams);

    expect(res.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it('fails closed when the RPC call throws', async () => {
    signedIn();
    rpc.mockRejectedValue(new Error('network'));
    const { handler, route } = buildRoute(partnersManage);

    const res = await route(request(), routeParams);

    expect(res.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it('fails closed on an answer that is truthy but not true', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: 'yes', error: null });
    const { handler, route } = buildRoute(partnersManage);

    const res = await route(request(), routeParams);

    expect(res.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it('fails closed without asking when the account id is empty or the getter throws', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: true, error: null });

    const empty = buildRoute({ name: 'partners.manage', accountId: () => '' });
    expect((await empty.route(request(), routeParams)).status).toBe(403);
    expect(empty.handler).not.toHaveBeenCalled();

    const throws = buildRoute({
      name: 'partners.manage',
      accountId: () => {
        throw new Error('no account in this request');
      },
    });
    expect((await throws.route(request(), routeParams)).status).toBe(403);
    expect(throws.handler).not.toHaveBeenCalled();

    expect(rpc).not.toHaveBeenCalled();
  });

  it('fails closed on a route with auth turned off, since nobody is signed in to hold it', async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const handler = vi.fn(async () => NextResponse.json({ ran: true }));
    const route = enhanceRouteHandler(handler, {
      auth: false,
      permission: partnersManage,
    });

    const res = await route(request(), routeParams);

    expect(res.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("uses the route's own refusal text when it gives one", async () => {
    signedIn();
    rpc.mockResolvedValue({ data: false, error: null });
    const { route } = buildRoute({
      ...partnersManage,
      message: 'No partners for you',
    });

    const res = await route(request(), routeParams);

    expect(await res.json()).toEqual({ error: 'No partners for you' });
  });

  it('validates the body first, so the getter can read it, and a bad body is still a 400', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: true, error: null });
    const { handler, route } = buildRoute(partnersManage);

    const res = await route(request({ name: 42 }), routeParams);

    expect(res.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it('passes the validated body, the params and the user to the getter', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: true, error: null });
    const accountId = vi.fn(() => ACCOUNT_ID);
    const { route } = buildRoute({ name: 'partners.manage', accountId });

    await route(request({ name: 'from-the-body' }), routeParams);

    expect(accountId).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { name: 'from-the-body' },
        params: { accountId: ACCOUNT_ID },
        user: expect.objectContaining({ id: USER_ID }),
      }),
    );
  });

  it('a route without the option does not ask anything, as before', async () => {
    signedIn();
    const { handler, route } = buildRoute(undefined);

    const res = await route(request(), routeParams);

    expect(res.status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ checkedAccountId: undefined }),
    );
  });
});
