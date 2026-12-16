import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PERMISSIONS } from '~/lib/permissions';

/**
 * The permission gate on the two vendors actions that did not have one.
 *
 * WHY THIS TEST EXISTS. `app/home/[account]/vendors` is a hand copy of the customers reference
 * slice made before ADR-019 existed, and the security half did not survive the copy: 8 actions, 1
 * calling `has_permission`. TRZ-033 read the SECURITY DEFINER bodies and the RLS policies behind
 * all 7 of the rest, and 5 turned out to be properly gated in SQL. The 2 below were gated in none
 * of the three places ADR-019 section 9.3 allows, and this file is the evidence for the checks that
 * closed them.
 *
 * WHAT MAKES EACH ASSERTION NOT A TAUTOLOGY. The repo's existing suites in
 * `invoices/_lib/server/__tests__` mostly assert that a mock returned what the mock was told to
 * return. None of the assertions below can pass that way, and each one was ABLATED: the production
 * line it depends on was broken on purpose and the test was confirmed to fail. The ablation log is
 * in the TRZ-033 pull request.
 *
 *   1 the permission is checked with the caller's own id and the database enum value;
 *   2 the account the gate CHECKED is the same account the invitation is WRITTEN TO, so a gate that
 *     guards one account while the write targets another fails here;
 *   3 a failed check means the RLS-BYPASSING admin client is never reached. This is the whole
 *     hazard: `invitations` has no INSERT RLS policy, so the admin write had no gate behind it;
 *   4 the check happens BEFORE the admin client is first touched, so it cannot be reordered below;
 *   5 for resend, the subject of the check is the account read from the INVITATION ROW and never
 *     `data.shipper_account_id`. That key is an OPTIONAL MEMBER of the schema, so unlike an unknown
 *     key it is not stripped by zod and really does arrive in the body. Trusting it would let a
 *     caller who holds invites.manage on their own account resend somebody else's invitation;
 *   6 a failed resend check sends no email either.
 *
 * It is a unit test over the actions' control flow. It proves the gates are called correctly, with
 * the right subject, and in the right order. It does NOT prove the database enforces anything: that
 * is pgTAP's job, and no conclusion about RLS should be drawn from a passing run here.
 */

// ── a chainable Supabase mock that records what the production code asked for ────────────────────
type Result = { data: unknown; error: unknown };

/**
 * Results are QUEUES, not single values. `inviteVendorAction` reads `vendor_invitations` to look
 * for a duplicate and then writes to the same table, and those two calls must return different
 * things or the happy path cannot be reached at all. A non-array entry is reused for every call.
 */
type Entry = Result | Result[];

function take(entry: Entry | undefined): Result {
  if (entry === undefined) return { data: null, error: null };
  if (Array.isArray(entry)) return entry.shift() ?? { data: null, error: null };
  return entry;
}

/** A thenable that also answers `.single()`, because the code uses both shapes. */
function resultHandle(result: Result) {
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
  // so `await client.from(x).insert(y)` and `await client.rpc(n, a)` resolve without .single()
  o.then = (resolve: (v: Result) => unknown) => Promise.resolve(result).then(resolve);
  return o;
}

const CALLER_USER_ID = 'user-1';
const SHIPPER_ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const ATTACKER_ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
const INVITATION_ID = '33333333-3333-4333-8333-333333333333';

let tableResults: Record<string, Entry>;
let rpcResults: Record<string, Entry>;
let sessionFrom: ReturnType<typeof vi.fn>;
let sessionRpc: ReturnType<typeof vi.fn>;
let adminFrom: ReturnType<typeof vi.fn>;
let adminRpc: ReturnType<typeof vi.fn>;
let adminListUsers: ReturnType<typeof vi.fn>;
let sendEmail: ReturnType<typeof vi.fn>;

/** Order of events, so "the gate ran before the bypass" can be asserted rather than assumed. */
let trace: string[];

vi.mock('@kit/supabase/require-user', () => ({
  requireUser: vi.fn(async () => ({
    data: { id: CALLER_USER_ID },
    redirectTo: '/auth/sign-in',
  })),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    from: sessionFrom,
    rpc: sessionRpc,
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: CALLER_USER_ID } } })) },
  })),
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

vi.mock('../send-vendor-invitation-email-simple', () => ({
  sendVendorInvitationEmail: vi.fn(async (...args: unknown[]) => {
    trace.push('email');
    void args;
    return { success: true };
  }),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('redirect called: the test user should have been authenticated');
  }),
}));

beforeEach(async () => {
  vi.clearAllMocks();
  trace = [];

  tableResults = {
    // first call looks for a duplicate and must find none; the second call is the INSERT
    vendor_invitations: [
      { data: null, error: null },
      {
        data: {
          id: INVITATION_ID,
          vendor_email: 'ops@vendor.example',
          vendor_name: 'A Vendor',
          invitation_message: null,
          shipper_account_id: SHIPPER_ACCOUNT_ID,
        },
        error: null,
      },
    ],
    accounts: {
      data: { id: SHIPPER_ACCOUNT_ID, email: 'ops@shipper.example', slug: 'shipper', name: 'A Shipper' },
      error: null,
    },
    customer_invitations: { data: null, error: null },
  };
  rpcResults = {
    has_permission: { data: true, error: null },
    check_subscription_access: { data: { has_access: true, message: null }, error: null },
  };

  sessionFrom = vi.fn((table: string) => {
    trace.push(`session:${table}`);
    return resultHandle(take(tableResults[table]));
  });
  sessionRpc = vi.fn((name: string) => {
    trace.push(`rpc:${name}`);
    return resultHandle(take(rpcResults[name]));
  });
  adminFrom = vi.fn((table: string) => {
    trace.push(`ADMIN:${table}`);
    return resultHandle({ data: [], error: null });
  });
  adminRpc = vi.fn(() => {
    trace.push('ADMIN:rpc');
    return resultHandle({ data: [], error: null });
  });
  adminListUsers = vi.fn(async () => {
    trace.push('ADMIN:listUsers');
    return { data: { users: [] }, error: null };
  });

  const mod = await import('../send-vendor-invitation-email-simple');
  sendEmail = mod.sendVendorInvitationEmail as unknown as ReturnType<typeof vi.fn>;
});

/** Every way these actions could reach the RLS-bypassing client. */
function adminClientWasUsed() {
  return (
    adminFrom.mock.calls.length > 0 ||
    adminRpc.mock.calls.length > 0 ||
    adminListUsers.mock.calls.length > 0
  );
}

function permissionCall() {
  return sessionRpc.mock.calls.find((c) => c[0] === 'has_permission')?.[1];
}

/** Everything either client was ever asked for, as text, for "this id never appeared" assertions. */
function everyCallAsText() {
  return JSON.stringify([
    sessionRpc.mock.calls,
    sessionFrom.mock.calls,
    adminRpc.mock.calls,
    adminFrom.mock.calls,
    sendEmail.mock.calls,
  ]);
}

async function invite(overrides: Record<string, unknown> = {}) {
  const { inviteVendorAction } = await import('../vendor-actions');
  return inviteVendorAction({
    shipper_account_id: SHIPPER_ACCOUNT_ID,
    vendor_email: 'ops@vendor.example',
    vendor_name: 'A Vendor',
    ...overrides,
  } as Parameters<typeof inviteVendorAction>[0]);
}

async function resend(overrides: Record<string, unknown> = {}) {
  const { resendInvitationAction } = await import('../vendor-actions');
  return resendInvitationAction({
    invitation_id: INVITATION_ID,
    ...overrides,
  } as Parameters<typeof resendInvitationAction>[0]);
}

describe('inviteVendorAction · the permission gate (ADR-019 section 4)', () => {
  it('checks invites.manage for the calling user, using the database enum value', async () => {
    await invite();

    expect(permissionCall()).toEqual({
      user_id: CALLER_USER_ID,
      account_id: SHIPPER_ACCOUNT_ID,
      permission_name: PERMISSIONS.invitesManage,
    });
    // the enum value itself, so a rename away from PERMISSIONS fails here rather than silently
    // refusing every user at runtime
    expect(permissionCall()).toMatchObject({ permission_name: 'invites.manage' });
  });

  it('guards the SAME account the invitation is written to', async () => {
    // The hazard a gate on the wrong subject creates: `invitations` has no INSERT RLS policy, so
    // if the check guarded one account while the admin write targeted another, nothing downstream
    // would notice. This reads the account id out of the actual INSERT payload and compares.
    await invite();

    const invitationsInsert = adminFrom.mock.results
      .map((r) => r.value as Record<string, ReturnType<typeof vi.fn>>)
      .find((handle) => (handle.insert?.mock.calls.length ?? 0) > 0);

    const written = invitationsInsert?.insert?.mock.calls[0]?.[0] as { account_id?: string };

    expect(written?.account_id).toBe(SHIPPER_ACCOUNT_ID);
    expect(written?.account_id).toBe((permissionCall() as { account_id: string }).account_id);
  });

  it('refuses when the check fails, and NEVER reaches the RLS-bypassing admin client', async () => {
    rpcResults.has_permission = { data: false, error: null };

    const result = await invite();

    expect(result).toMatchObject({ error: expect.stringContaining('permission') });
    expect(adminClientWasUsed()).toBe(false);
  });

  it('checks the permission BEFORE the admin client is first touched', async () => {
    await invite();

    const gateAt = trace.indexOf('rpc:has_permission');
    const firstBypassAt = trace.findIndex((t) => t.startsWith('ADMIN:'));

    expect(gateAt).toBeGreaterThanOrEqual(0);
    expect(firstBypassAt).toBeGreaterThanOrEqual(0);
    expect(gateAt).toBeLessThan(firstBypassAt);
  });
});

describe('resendInvitationAction · the permission gate (ADR-019 section 4)', () => {
  it('checks the account on the INVITATION ROW, never the one in the payload', async () => {
    // WHY THIS IS A REAL ATTACK AND NOT A CEREMONY. `shipper_account_id` is declared optional on
    // ResendInvitationSchema, so zod keeps it: it is not an unknown key and is not stripped. A
    // caller with invites.manage on their own account could pass it and, if the gate trusted it,
    // resend an invitation belonging to the victim account read from the row above.
    tableResults.vendor_invitations = {
      data: {
        id: INVITATION_ID,
        vendor_email: 'ops@vendor.example',
        vendor_name: 'A Vendor',
        invitation_message: null,
        shipper_account_id: SHIPPER_ACCOUNT_ID,
      },
      error: null,
    };

    await resend({ shipper_account_id: ATTACKER_ACCOUNT_ID });

    expect(permissionCall()).toMatchObject({
      user_id: CALLER_USER_ID,
      account_id: SHIPPER_ACCOUNT_ID,
      permission_name: PERMISSIONS.invitesManage,
    });
    expect(everyCallAsText()).not.toContain(ATTACKER_ACCOUNT_ID);
  });

  it('refuses when the check fails, reaching neither the admin client nor the mailer', async () => {
    tableResults.vendor_invitations = {
      data: {
        id: INVITATION_ID,
        vendor_email: 'ops@vendor.example',
        vendor_name: 'A Vendor',
        invitation_message: null,
        shipper_account_id: SHIPPER_ACCOUNT_ID,
      },
      error: null,
    };
    rpcResults.has_permission = { data: false, error: null };

    const result = await resend();

    expect(result).toMatchObject({ error: expect.stringContaining('permission') });
    expect(adminClientWasUsed()).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

// ── dom138: writing a vendor invitation needs invites.manage, and RLS FILTERS rather than raises ──
// A member without invites.manage updates ZERO rows and gets no error. These cases pin that the
// actions read the changed rows back and refuse on none. Like the rest of this file they prove the
// control flow only: that the database filters is pgTAP's job (plt_invite_only_sign_up WG-04).
describe('cancel and resend · a write that RLS filtered to zero rows is a failure', () => {
  const ROW = {
    id: INVITATION_ID,
    vendor_email: 'ops@vendor.example',
    vendor_name: 'A Vendor',
    invitation_message: null,
    shipper_account_id: SHIPPER_ACCOUNT_ID,
  };

  async function cancel() {
    const { cancelInvitationAction } = await import('../vendor-actions');
    return cancelInvitationAction({
      invitation_id: INVITATION_ID,
    } as Parameters<typeof cancelInvitationAction>[0]);
  }

  it('cancel: zero rows updated is reported as a failure, and the team invitation is not touched', async () => {
    tableResults.vendor_invitations = [
      { data: { vendor_email: ROW.vendor_email, shipper_account_id: SHIPPER_ACCOUNT_ID }, error: null },
      { data: [], error: null },
    ];

    const result = await cancel();

    expect(result).toMatchObject({ success: false, error: expect.stringContaining('permission') });
    expect(trace).not.toContain('session:invitations');
  });

  it('cancel: one row updated is a success and removes the team invitation', async () => {
    tableResults.vendor_invitations = [
      { data: { vendor_email: ROW.vendor_email, shipper_account_id: SHIPPER_ACCOUNT_ID }, error: null },
      { data: [{ id: INVITATION_ID }], error: null },
    ];

    const result = await cancel();

    expect(result).toMatchObject({ success: true });
    expect(trace).toContain('session:invitations');
  });

  it('resend: zero rows updated is a failure and no email is sent', async () => {
    tableResults.vendor_invitations = [
      { data: ROW, error: null },
      { data: [], error: null },
    ];

    const result = await resend();

    expect(result).toMatchObject({ success: false });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
