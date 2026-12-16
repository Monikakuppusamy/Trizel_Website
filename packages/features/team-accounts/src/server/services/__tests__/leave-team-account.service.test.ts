/**
 * TRZ-314 · leaving a team runs on the caller's own session, so row security can hide the membership. The service must
 * report that nothing was removed instead of sending the caller home as if they had left.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { createLeaveTeamAccountService } from '../leave-team-account.service';

const answer = { data: [] as unknown[] | null, error: null as unknown };
const calls: Array<Record<string, string>> = [];

const client = {
  from: () => ({
    delete: () => ({
      match: (m: Record<string, string>) => {
        calls.push(m);
        return { select: async () => answer };
      },
    }),
  }),
};

const params = {
  accountId: '00000000-0000-4000-8000-000000000001',
  userId: '00000000-0000-4000-8000-000000000002',
};

beforeEach(() => {
  answer.data = [{ user_id: params.userId }];
  answer.error = null;
  calls.length = 0;
});

describe('LeaveTeamAccountService', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a minimal stand-in for the Supabase client
  const service = createLeaveTeamAccountService(client as any);

  it("deletes only the caller's own membership in that account", async () => {
    await expect(service.leaveTeamAccount(params)).resolves.toBeUndefined();
    expect(calls).toEqual([{ account_id: params.accountId, user_id: params.userId }]);
  });

  it('refuses when row security leaves nothing removed', async () => {
    answer.data = [];
    await expect(service.leaveTeamAccount(params)).rejects.toThrow('Failed to leave team account');
  });

  it('refuses when the delete fails', async () => {
    answer.data = null;
    answer.error = { message: 'boom' };
    await expect(service.leaveTeamAccount(params)).rejects.toThrow('Failed to leave team account');
  });
});
