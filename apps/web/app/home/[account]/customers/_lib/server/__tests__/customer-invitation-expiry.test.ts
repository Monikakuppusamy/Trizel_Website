import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * #429 · the customer invitation expires when its link does.
 *
 * One customer invitation is two rows. The LSP's Pending Invitations list and the invitee's in-app card read
 * `customer_invitations` (30 days by its default and by `resend_customer_invitation`); the emailed link reads
 * `invitations` (7 days, capped there by `invitations_update_expiry_cap`). The list said "30 days" for a link that
 * stopped working after 7. Invite and Resend now copy the link's expiry onto the customer invitation.
 *
 * Each case fails if the copy is taken out of the action: no update reaches `customer_invitations` with the link's
 * date.
 */

type Result = { data: unknown; error: unknown };

function queryChain(result: Result) {
  const chainable = ['select', 'eq', 'neq', 'in', 'or', 'order', 'limit', 'insert', 'update', 'delete'] as const;
  const o: Record<string, ReturnType<typeof vi.fn> | unknown> = {};
  for (const m of chainable) o[m] = vi.fn(() => o);
  o.single = vi.fn(async () => result);
  o.maybeSingle = vi.fn(async () => result);
  o.then = (resolve: (v: Result) => unknown) => Promise.resolve(result).then(resolve);
  return o as Record<(typeof chainable)[number] | 'single' | 'maybeSingle', ReturnType<typeof vi.fn>>;
}

const LSP_ACCOUNT_ID = 'acc-lsp-0000-0000-0000-000000000001';
const CUSTOMER_INVITATION_ID = '5a429000-0000-4000-8000-000000000001';
const LINK_EXPIRES_AT = '2026-12-02T10:00:00.000Z';

let customerInvitationResults: Result[];
let customerInvitationChains: ReturnType<typeof queryChain>[];
let sessionFrom: ReturnType<typeof vi.fn>;
let sessionRpc: ReturnType<typeof vi.fn>;
let adminFrom: ReturnType<typeof vi.fn>;
let adminRpc: ReturnType<typeof vi.fn>;

vi.mock('server-only', () => ({}));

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
    auth: { admin: { listUsers: vi.fn(async () => ({ data: { users: [] }, error: null })) } },
  })),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn(async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() })),
}));

vi.mock('@kit/team-accounts/server/services', () => ({
  createAccountInvitationsService: vi.fn(() => ({})),
}));

vi.mock('@kit/email-templates', () => ({
  renderCustomerInviteEmail: vi.fn(async () => ({ html: '', subject: '' })),
}));

vi.mock('@kit/mailers', () => ({
  getMailer: vi.fn(async () => ({ sendEmail: vi.fn(async () => undefined) })),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('redirect called: the test user should have been authenticated');
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  customerInvitationChains = [];

  sessionFrom = vi.fn((table: string) => {
    if (table === 'customer_invitations') {
      const chain = queryChain(customerInvitationResults.shift() ?? { data: null, error: null });
      customerInvitationChains.push(chain);
      return chain;
    }

    if (table === 'accounts') {
      return queryChain({
        data: { id: LSP_ACCOUNT_ID, name: 'Broekman India', slug: 'broekman', account_type: 'lsp' },
        error: null,
      });
    }

    return queryChain({ data: null, error: null });
  });

  sessionRpc = vi.fn(async (name: string) =>
    name === 'has_permission' ? { data: true, error: null } : { data: 'new-token', error: null },
  );

  adminFrom = vi.fn((table: string) =>
    queryChain(
      table === 'invitations'
        ? { data: { id: 'team-invite-1', invite_token: 'link-token', expires_at: LINK_EXPIRES_AT }, error: null }
        : { data: null, error: null },
    ),
  );

  adminRpc = vi.fn(async () => ({ data: [{ id: 'team-invite-1' }], error: null }));
});

/** The update that set the customer invitation's expiry, with the row it was aimed at. */
function expiryUpdate() {
  const chain = customerInvitationChains.find((c) => c.update.mock.calls.length > 0);

  return {
    values: chain?.update.mock.calls[0]?.[0],
    target: chain?.eq.mock.calls.find((call) => call[0] === 'id')?.[1],
  };
}

describe('customer invitation expiry · #429', () => {
  it('Invite gives the customer invitation the link\'s expiry', async () => {
    customerInvitationResults = [
      { data: null, error: null }, // no pending invitation for this address yet
      { data: { id: CUSTOMER_INVITATION_ID }, error: null }, // the insert
      { data: [{ id: CUSTOMER_INVITATION_ID }], error: null }, // the expiry update
    ];

    const { inviteCustomerAction } = await import('../customer-actions');
    const result = await inviteCustomerAction({
      accountSlug: 'broekman',
      email: 'ops@customer.example',
      customerName: 'Global Trade Co',
    } as Parameters<typeof inviteCustomerAction>[0]);

    expect(result).toMatchObject({ success: true, invitationId: CUSTOMER_INVITATION_ID });
    expect(expiryUpdate()).toEqual({
      values: { expires_at: LINK_EXPIRES_AT },
      target: CUSTOMER_INVITATION_ID,
    });
  });

  it('Resend gives the customer invitation the new link\'s expiry, after the 30-day renewal', async () => {
    customerInvitationResults = [
      {
        data: {
          id: CUSTOMER_INVITATION_ID,
          lsp_account_id: LSP_ACCOUNT_ID,
          customer_email: 'ops@customer.example',
          customer_name: 'Global Trade Co',
          invitation_message: null,
        },
        error: null,
      },
      { data: [{ id: CUSTOMER_INVITATION_ID }], error: null }, // the expiry update
    ];

    const { resendCustomerInvitationAction } = await import('../customer-actions');
    const result = await resendCustomerInvitationAction({
      invitationId: CUSTOMER_INVITATION_ID,
    } as Parameters<typeof resendCustomerInvitationAction>[0]);

    expect(result).toMatchObject({ success: true });
    expect(expiryUpdate()).toEqual({
      values: { expires_at: LINK_EXPIRES_AT },
      target: CUSTOMER_INVITATION_ID,
    });

    // The copy comes after resend_customer_invitation, which sets 30 days, so it is the date that stays.
    const renewal = sessionRpc.mock.invocationCallOrder[
      sessionRpc.mock.calls.findIndex((call) => call[0] === 'resend_customer_invitation')
    ];
    const copy = sessionFrom.mock.invocationCallOrder[sessionFrom.mock.calls.length - 1];
    expect(renewal).toBeLessThan(copy!);
  });

  it('reports an update that reached no row, which RLS returns without an error', async () => {
    const { matchCustomerInvitationExpiry } = await import('../match-customer-invitation-expiry');
    customerInvitationResults = [{ data: [], error: null }];

    const { error } = await matchCustomerInvitationExpiry(
      { from: sessionFrom } as never,
      { customerInvitationId: CUSTOMER_INVITATION_ID, linkExpiresAt: LINK_EXPIRES_AT },
    );

    expect(error).toBeInstanceOf(Error);
  });
});
