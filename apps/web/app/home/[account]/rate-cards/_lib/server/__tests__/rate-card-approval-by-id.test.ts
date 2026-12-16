/**
 * processRateCardApprovalByIdAction decides a rate card approval for the signed-in screens. It must let
 * only the approver the row names (by user id) decide, and refuse everyone else with the same answer:
 * a manager who holds rate_cards.approve but is not the named approver, an approver named by email only
 * (no approver_user_id), and an unrelated signed-in user. The named approver must also still be a member
 * of the rate card's account: one who was removed from the account is refused with the same answer.
 *
 * The admin client is a mock: a fake rate_card_approvals row, rate card and membership for the reads, and
 * a spy for the rpc that records the decision. A refusal must never reach the rpc.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const APPROVAL_ID = '33333333-3333-4333-8333-333333333333';
const TOKEN = '44444444-4444-4444-8444-444444444444';
const NAMED_APPROVER = '55555555-5555-4555-8555-555555555555';
const MANAGER = '66666666-6666-4666-8666-666666666666';
const STRANGER = '77777777-7777-4777-8777-777777777777';
const CARD_ID = '88888888-8888-4888-8888-888888888888';
const CARD_ACCOUNT = '99999999-9999-4999-8999-999999999999';

const REFUSAL = { success: false, error: 'Approval not found or not available to you' };

type SignedInUser = { id: string; email: string };

const state = vi.hoisted(() => ({
  user: { id: '', email: '' } as { id: string; email: string },
  approval: null as Record<string, unknown> | null,
  card: null as Record<string, unknown> | null,
  // The user ids that are members of the card's account.
  members: [] as string[],
  rpc: vi.fn(),
}));

// enhanceAction wraps a handler in auth and schema checks; here it just calls the handler with the user under test.
vi.mock('@kit/next/actions', () => ({
  enhanceAction: (handler: (data: unknown, user: unknown) => unknown) => (data: unknown) => handler(data, state.user),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters[column] = value;
          return query;
        },
        maybeSingle: async () => {
          if (table === 'rate_card_approvals') return { data: state.approval, error: null };
          if (table === 'rate_cards') return { data: state.card, error: null };
          if (table === 'accounts_memberships') {
            const isMember =
              filters.account_id === CARD_ACCOUNT && state.members.includes(filters.user_id as string);
            return { data: isMember ? { user_id: filters.user_id } : null, error: null };
          }
          throw new Error(`unexpected table ${table}`);
        },
      };
      return query;
    },
    rpc: state.rpc,
  }),
}));

vi.mock('@kit/supabase/server-client', () => ({ getSupabaseServerClient: () => ({}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../rate-card-approval-email.service', () => ({ RateCardApprovalEmailService: class {} }));
vi.mock('../rate-card-approval-handler', () => ({ handleRateCardApproval: vi.fn() }));
vi.mock('../get-cached-account-type', () => ({ getCachedAccountType: vi.fn() }));
vi.mock('../rate-card-lane-filter', () => ({ findRateCardIdsByLaneFilters: vi.fn() }));

import { processRateCardApprovalByIdAction } from '../rate-card-vendor-actions';

function signIn(user: SignedInUser) {
  state.user = user;
}

function pendingApproval(overrides: Record<string, unknown>) {
  state.approval = {
    approval_token: TOKEN,
    approver_user_id: null,
    approver_email: 'approver@example.com',
    approval_status: 'pending',
    rate_card_id: CARD_ID,
    ...overrides,
  };
}

const decide = () =>
  (processRateCardApprovalByIdAction as unknown as (data: unknown) => Promise<unknown>)({
    approval_id: APPROVAL_ID,
    action: 'approve',
    comments: 'ok',
  });

beforeEach(() => {
  state.rpc.mockReset();
  state.rpc.mockResolvedValue({ data: { success: true, action: 'approve', is_final: false }, error: null });
  state.approval = null;
  state.card = { account_id: CARD_ACCOUNT };
  state.members = [NAMED_APPROVER];
});

describe('processRateCardApprovalByIdAction', () => {
  it('refuses a manager who is not the named approver', async () => {
    pendingApproval({ approver_user_id: NAMED_APPROVER });
    // A manager holds rate_cards.approve on the account; the action does not look at that, only at who the row names.
    signIn({ id: MANAGER, email: 'manager@example.com' });

    expect(await decide()).toEqual(REFUSAL);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('refuses an approver named by email only, even when the signed-in email matches', async () => {
    pendingApproval({ approver_user_id: null, approver_email: 'approver@example.com' });
    // The session claims the action sees carry no email_confirmed_at, so the email is not verified.
    signIn({ id: STRANGER, email: 'approver@example.com' });

    expect(await decide()).toEqual(REFUSAL);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('refuses an unrelated signed-in user', async () => {
    pendingApproval({ approver_user_id: NAMED_APPROVER });
    signIn({ id: STRANGER, email: 'stranger@example.com' });

    expect(await decide()).toEqual(REFUSAL);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('allows the named approver user, and decides with that row\'s token', async () => {
    pendingApproval({ approver_user_id: NAMED_APPROVER });
    signIn({ id: NAMED_APPROVER, email: 'approver@example.com' });

    expect(await decide()).toEqual({ success: true, data: { success: true, action: 'approve', is_final: false } });
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.rpc).toHaveBeenCalledWith('process_rate_card_approval', {
      p_approval_token: TOKEN,
      p_action: 'approve',
      p_comments: 'ok',
    });
  });

  it('refuses the named approver once they are no longer a member of the card\'s account', async () => {
    pendingApproval({ approver_user_id: NAMED_APPROVER });
    state.members = [];
    signIn({ id: NAMED_APPROVER, email: 'approver@example.com' });

    expect(await decide()).toEqual(REFUSAL);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('refuses when the rate card cannot be read', async () => {
    pendingApproval({ approver_user_id: NAMED_APPROVER });
    state.card = null;
    signIn({ id: NAMED_APPROVER, email: 'approver@example.com' });

    expect(await decide()).toEqual(REFUSAL);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('allows the named approver on a personal account that is their own', async () => {
    pendingApproval({ approver_user_id: NAMED_APPROVER });
    state.card = { account_id: NAMED_APPROVER };
    state.members = [];
    signIn({ id: NAMED_APPROVER, email: 'approver@example.com' });

    expect(await decide()).toEqual({ success: true, data: { success: true, action: 'approve', is_final: false } });
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });

  it('gives the same refusal for an unknown or already decided row', async () => {
    signIn({ id: NAMED_APPROVER, email: 'approver@example.com' });

    state.approval = null;
    expect(await decide()).toEqual(REFUSAL);

    pendingApproval({ approver_user_id: NAMED_APPROVER, approval_status: 'approved' });
    expect(await decide()).toEqual(REFUSAL);
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
