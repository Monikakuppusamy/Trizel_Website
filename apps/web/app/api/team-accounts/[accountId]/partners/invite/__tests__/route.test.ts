import { NextRequest } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { POST } from '../route';

/**
 * POST /api/team-accounts/[accountId]/partners/invite asks for partners.manage through
 * enhanceRouteHandler's `permission` option. This runs the REAL enhanceRouteHandler (only the
 * Supabase client and the session are mocked), so removing the option from the route makes the
 * refusal tests below fail: the request would reach the handler and its account lookup instead.
 */

const { rpc, from, requireUser } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  requireUser: vi.fn(),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({ rpc, from })),
}));

vi.mock('@kit/supabase/require-user', () => ({
  requireUser,
}));

vi.mock('@kit/auth/captcha/server', () => ({
  verifyCaptchaToken: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';

function signedIn() {
  requireUser.mockResolvedValue({
    error: null,
    data: { id: USER_ID, email: 'lsp-admin@example.com' },
  });
}

function invite() {
  return new NextRequest(
    `http://localhost:3000/api/team-accounts/${ACCOUNT_ID}/partners/invite`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'partner@example.com',
        name: 'Partner Co',
        markup: 10,
      }),
    },
  );
}

const routeParams = { params: Promise.resolve({ accountId: ACCOUNT_ID }) };

/** The handler's first query: a non-LSP account, so a handler that ran stops at a known 400. */
const accountLookedUp: string[] = [];

function accountIsNotLsp() {
  accountLookedUp.length = 0;
  from.mockImplementation((table: string) => {
    if (table !== 'accounts') throw new Error(`unexpected table ${table}`);
    return {
      select: () => ({
        eq: (_column: string, value: string) => ({
          single: async () => {
            accountLookedUp.push(value);
            return { data: { account_type: 'shipper' }, error: null };
          },
        }),
      }),
    };
  });
}

describe('POST /api/team-accounts/[accountId]/partners/invite · partners.manage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accountIsNotLsp();
  });

  it('refuses a member without partners.manage with the same 403 as before, and touches no table', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: false, error: null });

    const res = await POST(invite(), routeParams);

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: 'You do not have permission to invite partners',
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('asks for partners.manage on the account in the path, as the signed-in user', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: false, error: null });

    await POST(invite(), routeParams);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('has_permission', {
      user_id: USER_ID,
      account_id: ACCOUNT_ID,
      permission_name: 'partners.manage',
    });
  });

  it('refuses when the permission check errors, as the inline check did', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });

    const res = await POST(invite(), routeParams);

    expect(res.status).toBe(403);
    expect(from).not.toHaveBeenCalled();
  });

  it('lets a member with partners.manage through to the handler', async () => {
    signedIn();
    rpc.mockResolvedValue({ data: true, error: null });

    const res = await POST(invite(), routeParams);

    // the handler's own first check, which only a request that passed the permission reaches
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: 'Only LSP accounts can invite partners',
    });
    expect(from).toHaveBeenCalledWith('accounts');
    // and the handler acts on the account the permission was checked on
    expect(accountLookedUp).toEqual([ACCOUNT_ID]);
  });

  it('still sends a signed-out caller to sign in without asking anything', async () => {
    requireUser.mockResolvedValue({
      error: new Error('Authentication required'),
      data: null,
      redirectTo: '/auth/sign-in',
    });

    await expect(POST(invite(), routeParams)).rejects.toThrow(
      'NEXT_REDIRECT /auth/sign-in',
    );
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });
});
