/**
 * getPendingApprovals matches the signed-in user's email to approver_email without regard to case, and a
 * wildcard character in the address is matched literally (an address with an asterisk, which PostgREST reads as
 * a wildcard whatever the escaping, is matched exactly instead). A user who may not list the whole account's
 * approvals is filtered on their own address, so a case difference must not hide their row and an
 * underscore or percent sign in the address must not match somebody else's.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const state = vi.hoisted(() => ({
  calls: [] as Array<[string, ...unknown[]]>,
}));

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (handler: unknown) => handler,
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => {
    const query: Record<string, unknown> = {};
    for (const method of ['select', 'or', 'in', 'gt', 'eq', 'ilike', 'order']) {
      query[method] = (...args: unknown[]) => {
        state.calls.push([method, ...args]);
        return query;
      };
    }
    query.then = (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null });
    return {
      from: () => query,
      auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
      rpc: async () => ({ data: false }),
    };
  },
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../rate-card-approval-email.service', () => ({ RateCardApprovalEmailService: class {} }));
vi.mock('../rate-card-approval-handler', () => ({ handleRateCardApproval: vi.fn() }));
vi.mock('../get-cached-account-type', () => ({ getCachedAccountType: vi.fn() }));
vi.mock('../rate-card-lane-filter', () => ({ findRateCardIdsByLaneFilters: vi.fn() }));

import { getPendingApprovals } from '../rate-card-vendor-actions';

beforeEach(() => {
  state.calls = [];
});

describe('getPendingApprovals approver email filter', () => {
  it('uses a case-insensitive match, not an exact one', async () => {
    await getPendingApprovals('Approver@Example.com', undefined, false);

    expect(state.calls.some(([m, col]) => m === 'eq' && col === 'approver_email')).toBe(false);
    expect(state.calls).toContainEqual(['ilike', 'approver_email', 'Approver@Example.com']);
  });

  it('matches an underscore, a percent sign and a backslash in the address literally', async () => {
    await getPendingApprovals('a_b%c\\d@example.com', undefined, false);

    expect(state.calls).toContainEqual(['ilike', 'approver_email', 'a\\_b\\%c\\\\d@example.com']);
  });

  it('matches an address with an asterisk exactly, because PostgREST turns an asterisk in an ilike value into a wildcard', async () => {
    await getPendingApprovals('a*b@example.com', undefined, false);

    expect(state.calls.some(([m]) => m === 'ilike')).toBe(false);
    expect(state.calls).toContainEqual(['eq', 'approver_email', 'a*b@example.com']);
  });

  it('does not filter on the email for a user who may approve for the account', async () => {
    await getPendingApprovals('approver@example.com', 'account-1', true);

    expect(state.calls.some(([m]) => m === 'ilike')).toBe(false);
    expect(state.calls).toContainEqual(['eq', 'account_id', 'account-1']);
  });
});
