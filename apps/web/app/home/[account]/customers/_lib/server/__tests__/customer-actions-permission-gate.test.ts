import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PERMISSIONS } from '~/lib/permissions';

/**
 * The permission gate on the reference slice.
 *
 * WHY THIS TEST EXISTS AND WHAT IT IS FOR. `app/home/[account]/customers` is the reference slice
 * ADR-019 names, and eleven queued port tasks copy it. On 14 October it had ZERO tests, and the one
 * slice that had already been copied from it by hand, `app/home/[account]/vendors`, arrived with
 * none of the permission checks: 7 of its 7 actions call `has_permission` zero times, including
 * `inviteVendorAction`, whose customers equivalent does check. The security half of the pattern did
 * not survive being copied by a person. This test is the half that can survive being copied.
 *
 * WHAT IT ASSERTS, and why each one is not a tautology. The repo's existing tests in
 * `invoices/_lib/server/__tests__` mostly assert that a mock returned what the mock was told to
 * return. None of the assertions below can pass that way:
 *
 *   1 the account is resolved from the ROUTE SLUG and the permission is checked against THAT id,
 *     so a client-supplied account id cannot be the subject of the check;
 *   2 the permission name is exactly the database enum value, so a rename away from PERMISSIONS
 *     fails here rather than silently refusing every user at runtime;
 *   3 when the permission check fails, the RLS-BYPASSING admin client is never touched. This is
 *     the one that catches a real cross-tenant regression: `getSupabaseServerAdminClient()` has
 *     `bypassrls = true`, so reaching it without the gate is the whole hazard;
 *   4 a non-LSP account is refused BEFORE the permission check, so the account-type gate cannot be
 *     quietly reordered below it.
 *
 * It is a unit test over the action's control flow. It proves the gate is called correctly and in
 * the right order. It does NOT prove the database enforces anything: that is pgTAP's job, and no
 * conclusion about RLS should be drawn from a passing run here.
 */

// ── a chainable Supabase mock that records what the production code asked for ────────────────────
type Result = { data: unknown; error: unknown };

function queryChain(result: Result) {
  const chainable = [
    'select',
    'eq',
    'neq',
    'in',
    'or',
    'order',
    'limit',
    'insert',
    'update',
    'delete',
  ] as const;
  const o: Record<string, unknown> = {};
  for (const m of chainable) o[m] = vi.fn(() => o);
  o.single = vi.fn(async () => result);
  o.maybeSingle = vi.fn(async () => result);
  // so `await client.from(x).insert(y)` resolves without .single()
  o.then = (resolve: (v: Result) => unknown) => Promise.resolve(result).then(resolve);
  return o;
}

const LSP_ACCOUNT_ID = 'acc-lsp-0000-0000-0000-000000000001';
const OTHER_ACCOUNT_ID = 'acc-other-0000-0000-0000-00000002';

let tableResults: Record<string, Result>;
let rpcResults: Record<string, Result>;
let sessionFrom: ReturnType<typeof vi.fn>;
let sessionRpc: ReturnType<typeof vi.fn>;
let adminFrom: ReturnType<typeof vi.fn>;
let adminRpc: ReturnType<typeof vi.fn>;
let adminListUsers: ReturnType<typeof vi.fn>;

vi.mock('@kit/supabase/require-user', () => ({
  requireUser: vi.fn(async () => ({ data: { id: 'user-1' }, redirectTo: '/auth/sign-in' })),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({ from: sessionFrom, rpc: sessionRpc })),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(() => ({
    from: adminFrom,
    rpc: adminRpc,
    auth: { admin: { listUsers: adminListUsers } },
  })),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn(async () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  })),
}));

vi.mock('@kit/team-accounts/server/services', () => ({
  createAccountInvitationsService: vi.fn(() => ({
    sendInvitations: vi.fn(async () => ({ data: [], error: null })),
  })),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('redirect called: the test user should have been authenticated');
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();

  tableResults = {
    accounts: {
      data: { id: LSP_ACCOUNT_ID, name: 'Broekman India', slug: 'broekman', account_type: 'lsp' },
      error: null,
    },
    customer_invitations: { data: null, error: null },
    vendor_invitations: { data: null, error: null },
  };
  rpcResults = { has_permission: { data: true, error: null } };

  sessionFrom = vi.fn((table: string) => queryChain(tableResults[table] ?? { data: null, error: null }));
  sessionRpc = vi.fn(async (name: string) => rpcResults[name] ?? { data: null, error: null });
  adminFrom = vi.fn(() => queryChain({ data: null, error: null }));
  adminRpc = vi.fn(async () => ({ data: [], error: null }));
  adminListUsers = vi.fn(async () => ({ data: { users: [] }, error: null }));
});

/** Every way this action could reach the RLS-bypassing client. */
function adminClientWasUsed() {
  return (
    adminFrom.mock.calls.length > 0 ||
    adminRpc.mock.calls.length > 0 ||
    adminListUsers.mock.calls.length > 0
  );
}

async function invite(overrides: Record<string, unknown> = {}) {
  const { inviteCustomerAction } = await import('../customer-actions');
  return inviteCustomerAction({
    accountSlug: 'broekman',
    email: 'ops@customer.example',
    customerName: 'A Customer',
    ...overrides,
  } as Parameters<typeof inviteCustomerAction>[0]);
}

describe('inviteCustomerAction · the permission gate (ADR-019 section 4)', () => {
  it('checks the permission against the account resolved from the route slug, not from the payload',
    async () => {
      await invite();

      expect(sessionFrom).toHaveBeenCalledWith('accounts');
      expect(sessionRpc).toHaveBeenCalledWith('has_permission', {
        user_id: 'user-1',
        account_id: LSP_ACCOUNT_ID,
        permission_name: PERMISSIONS.invitesManage,
      });
    });

  it('uses the database enum value for the permission name', async () => {
    await invite();

    const call = sessionRpc.mock.calls.find((c) => c[0] === 'has_permission');
    expect(call?.[1]).toMatchObject({ permission_name: 'invites.manage' });
  });

  it('never lets a caller-supplied account id reach any client call', async () => {
    // WHAT DEFENDS THIS, precisely, because the first version of this test took credit for the
    // wrong thing. The defence is UPSTREAM of the action body: `enhanceAction` parses the payload
    // with `InviteCustomerSchema`, and a zod object strips unknown keys by default, so
    // `account_id` is gone before the function runs. Verified directly: parsing
    // { accountSlug, email, customerName, account_id, accountId } yields exactly
    // ['accountSlug','email','customerName'].
    //
    // CONSEQUENCE FOR ABLATION, so a reviewer is not misled. Rewriting one line of the body to
    // read `(data as any).account_id` does NOT break this test, and that is correct rather than a
    // gap: the key is not there to read. Breaking it takes two changes together, the schema
    // becoming `.passthrough()` AND the body reading the key, and that pair is exactly what this
    // assertion catches.
    await invite({ account_id: OTHER_ACCOUNT_ID, accountId: OTHER_ACCOUNT_ID });

    const call = sessionRpc.mock.calls.find((c) => c[0] === 'has_permission');
    expect(call?.[1]).toMatchObject({ account_id: LSP_ACCOUNT_ID });

    const everyCall = JSON.stringify([
      sessionRpc.mock.calls,
      sessionFrom.mock.calls,
      adminRpc.mock.calls,
      adminFrom.mock.calls,
    ]);
    expect(everyCall).not.toContain(OTHER_ACCOUNT_ID);
  });

  it('refuses when the permission check fails, and NEVER reaches the RLS-bypassing admin client',
    async () => {
      rpcResults.has_permission = { data: false, error: null };

      const result = await invite();

      expect(result).toMatchObject({ error: expect.stringContaining('permission') });
      expect(adminClientWasUsed()).toBe(false);
    });

  it('refuses a non-LSP account before the permission is checked', async () => {
    tableResults.accounts = {
      data: { id: OTHER_ACCOUNT_ID, name: 'A Shipper', slug: 'shipper', account_type: 'shipper' },
      error: null,
    };

    const result = await invite();

    expect(result).toMatchObject({ error: expect.stringContaining('LSP') });
    expect(sessionRpc).not.toHaveBeenCalledWith('has_permission', expect.anything());
    expect(adminClientWasUsed()).toBe(false);
  });

  it('refuses when the account slug resolves to nothing, and reaches neither gate nor admin client',
    async () => {
      tableResults.accounts = { data: null, error: { message: 'no rows' } };

      const result = await invite();

      expect(result).toMatchObject({ error: expect.stringContaining('not found') });
      expect(sessionRpc).not.toHaveBeenCalledWith('has_permission', expect.anything());
      expect(adminClientWasUsed()).toBe(false);
    });
});
