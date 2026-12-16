/**
 * TRZ-032 · changing a member's role goes through the database's checks, as the signed-in user.
 *
 * updateMemberRoleAction used to check the member with can_action_account_member and then write ANY
 * role with the admin client. It now calls public.update_account_member_role (dom136) on the user's
 * own client, which also refuses a role above the caller's and a role of a party outside the account. The admin client is mocked to record any
 * write: if the action ever writes through it again, the first case fails.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { updateMemberRoleAction } from '../../../../../../../../../packages/features/team-accounts/src/server/actions/team-members-server-actions';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (fn: (data: unknown, user: unknown) => unknown) => {
    return async (data: unknown) => fn(data, { id: 'caller' });
  },
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

vi.mock('@kit/otp', () => ({ createOtpApi: () => ({}) }));

vi.mock(
  '../../../../../../../../../packages/features/team-accounts/src/server/services/account-per-seat-billing.service',
  () => ({ createAccountPerSeatBillingService: () => ({}) }),
);

const { userRpc, adminWrites } = vi.hoisted(() => ({
  userRpc: vi.fn(),
  adminWrites: vi.fn(),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({ rpc: userRpc }),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({
    from: (table: string) => {
      adminWrites(table);

      return {
        update: () => ({ match: async () => ({ data: null, error: null }) }),
      };
    },
    rpc: async (name: string) => {
      adminWrites(name);

      return { data: null, error: null };
    },
  }),
}));

const INPUT = {
  accountId: '11111111-1111-1111-1111-111111111111',
  userId: '22222222-2222-2222-2222-222222222222',
  role: 'owner',
};

describe('updateMemberRoleAction', () => {
  beforeEach(() => {
    userRpc.mockReset();
    adminWrites.mockReset();
  });

  it('asks the database as the signed-in user, and never writes with the admin client', async () => {
    userRpc.mockResolvedValue({ data: true, error: null });

    await updateMemberRoleAction(INPUT);

    expect(userRpc).toHaveBeenCalledWith('update_account_member_role', {
      target_account_id: INPUT.accountId,
      target_user_id: INPUT.userId,
      new_role: 'owner',
    });
    expect(adminWrites).not.toHaveBeenCalled();
  });

  it('fails when the database refuses the role', async () => {
    userRpc.mockImplementation(async (name: string) =>
      name === 'update_account_member_role'
        ? {
            data: null,
            error: {
              code: '42501',
              message: "You cannot grant 'owner': it is above your own role",
            },
          }
        : { data: true, error: null },
    );

    await expect(updateMemberRoleAction(INPUT)).rejects.toThrow(
      'Failed to update member role',
    );
    expect(adminWrites).not.toHaveBeenCalled();
  });

  it('passes a role of a party outside the account to the database, which refuses it', async () => {
    userRpc.mockImplementation(async (name: string) =>
      name === 'update_account_member_role'
        ? {
            data: null,
            error: {
              code: '42501',
              message:
                "You cannot grant 'customer' on this account: it belongs to a party outside the account.",
            },
          }
        : { data: true, error: null },
    );

    await expect(
      updateMemberRoleAction({ ...INPUT, role: 'customer' }),
    ).rejects.toThrow('Failed to update member role');
    expect(userRpc).toHaveBeenCalledWith('update_account_member_role', {
      target_account_id: INPUT.accountId,
      target_user_id: INPUT.userId,
      new_role: 'customer',
    });
    expect(adminWrites).not.toHaveBeenCalled();
  });
});
