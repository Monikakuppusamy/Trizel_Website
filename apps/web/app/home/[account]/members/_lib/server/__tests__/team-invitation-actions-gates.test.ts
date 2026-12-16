/**
 * TRZ-032 · the team invitation actions.
 *
 *   · updateInvitationAction applies the same rule as creating an invitation: invites.manage, no role
 *     above the caller's own, and no role that belongs to a party outside the account (asked of the
 *     database's trz_outside_party_grant_refused, so there is one list). invitations_update (dom135)
 *     enforces it in the database too.
 *   · resendInvitationAction needs invites.manage, not just the ability to see the invitation.
 *
 * Each refusal is asserted by the service call that must NOT happen. Remove a gate and its case fails.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  resendInvitationAction,
  updateInvitationAction,
} from '../../../../../../../../../packages/features/team-accounts/src/server/actions/team-invitations-server-actions';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

const FAKE_USER = {
  id: '00000000-0000-0000-0000-0000000000aa',
  email: 'am@example.com',
};
const ACCOUNT_ID = '11111111-1111-1111-1111-111111111111';

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (fn: (data: unknown, user: typeof FAKE_USER) => unknown) => {
    return async (data: unknown) => fn(data, FAKE_USER);
  },
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

const { rpcResults, rpcCalls, eqCalls, invitationRow, serviceMock } =
  vi.hoisted(() => ({
    rpcResults: new Map<string, { data: unknown; error: unknown }>(),
    rpcCalls: [] as { name: string; args: unknown }[],
    eqCalls: [] as unknown[][],
    invitationRow: {
      current: { data: { account_id: '' } as unknown, error: null as unknown },
    },
    serviceMock: {
      updateInvitation: vi.fn(),
      resendInvitation: vi.fn(),
    },
  }));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    rpc: async (name: string, args: unknown) => {
      rpcCalls.push({ name, args });

      return rpcResults.get(name) ?? { data: null, error: null };
    },
    from: () => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          eqCalls.push(args);

          return { single: async () => invitationRow.current };
        },
      }),
    }),
  }),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({}),
}));

vi.mock(
  '../../../../../../../../../packages/features/team-accounts/src/server/services/account-invitations.service',
  () => ({
    createAccountInvitationsService: () => serviceMock,
  }),
);

vi.mock(
  '../../../../../../../../../packages/features/team-accounts/src/server/services/account-per-seat-billing.service',
  () => ({
    createAccountPerSeatBillingService: () => ({ increaseSeats: vi.fn() }),
  }),
);

vi.mock(
  '../../../../../../../../../packages/features/team-accounts/src/server/policies/invitation-policies',
  () => ({
    createInvitationsPolicyEvaluator: () => ({
      hasPoliciesForStage: async () => false,
    }),
  }),
);

vi.mock(
  '../../../../../../../../../packages/features/team-accounts/src/server/policies/invitation-context-builder',
  () => ({
    createInvitationContextBuilder: () => ({}),
  }),
);

function grant({
  invitesManage,
  outranks,
  sameLevel,
  outsideParty = false,
  ownerRefused = false,
}: {
  invitesManage: boolean;
  outranks: boolean;
  sameLevel: boolean;
  outsideParty?: boolean;
  ownerRefused?: boolean;
}) {
  rpcResults.set('has_permission', { data: invitesManage, error: null });
  rpcResults.set('has_more_elevated_role', { data: outranks, error: null });
  rpcResults.set('has_same_role_hierarchy_level', {
    data: sameLevel,
    error: null,
  });
  rpcResults.set('trz_outside_party_grant_refused', {
    data: outsideParty,
    error: null,
  });
  rpcResults.set('trz_owner_grant_refused', {
    data: ownerRefused,
    error: null,
  });
}

describe('updateInvitationAction', () => {
  beforeEach(() => {
    rpcResults.clear();
    rpcCalls.length = 0;
    eqCalls.length = 0;
    serviceMock.updateInvitation.mockReset();
    invitationRow.current = { data: { account_id: ACCOUNT_ID }, error: null };
  });

  it('refuses a role above the caller, and changes nothing', async () => {
    grant({ invitesManage: true, outranks: false, sameLevel: false });

    await expect(
      updateInvitationAction({ invitationId: 1, role: 'owner' }),
    ).rejects.toThrow('You cannot invite members with the "owner" role');
    expect(serviceMock.updateInvitation).not.toHaveBeenCalled();
  });

  it('refuses a caller without invites.manage, and changes nothing', async () => {
    grant({ invitesManage: false, outranks: true, sameLevel: false });

    await expect(
      updateInvitationAction({ invitationId: 1, role: 'lsp_driver' }),
    ).rejects.toThrow('You do not have permission to invite members');
    expect(serviceMock.updateInvitation).not.toHaveBeenCalled();
  });

  it('refuses a role of a party outside the account even when the caller out-ranks it', async () => {
    grant({
      invitesManage: true,
      outranks: true,
      sameLevel: false,
      outsideParty: true,
    });

    await expect(
      updateInvitationAction({ invitationId: 1, role: 'customer' }),
    ).rejects.toThrow('You cannot grant the "customer" role on this account');
    expect(serviceMock.updateInvitation).not.toHaveBeenCalled();
    expect(rpcCalls).toContainEqual({
      name: 'trz_outside_party_grant_refused',
      args: { p_account: ACCOUNT_ID, p_role: 'customer' },
    });
  });

  it('refuses `owner` from a seat that out-ranks it but is not the primary owner', async () => {
    grant({
      invitesManage: true,
      outranks: false,
      sameLevel: true,
      ownerRefused: true,
    });

    await expect(
      updateInvitationAction({ invitationId: 1, role: 'owner' }),
    ).rejects.toThrow('Only the primary owner can grant the "owner" role');
    expect(serviceMock.updateInvitation).not.toHaveBeenCalled();
    expect(rpcCalls).toContainEqual({
      name: 'trz_owner_grant_refused',
      args: { p_account: ACCOUNT_ID, p_role: 'owner' },
    });
  });

  it('lets the primary owner grant `owner`, as before', async () => {
    grant({
      invitesManage: true,
      outranks: false,
      sameLevel: true,
      ownerRefused: false,
    });

    await expect(
      updateInvitationAction({ invitationId: 1, role: 'owner' }),
    ).resolves.toEqual({ success: true });
    expect(serviceMock.updateInvitation).toHaveBeenCalledWith({
      invitationId: 1,
      role: 'owner',
    });
  });

  it('refuses when the owner check itself fails, rather than granting', async () => {
    grant({ invitesManage: true, outranks: true, sameLevel: false });
    rpcResults.set('trz_owner_grant_refused', {
      data: null,
      error: { message: 'boom' },
    });

    await expect(
      updateInvitationAction({ invitationId: 1, role: 'lsp_driver' }),
    ).rejects.toThrow('Only the primary owner can grant');
    expect(serviceMock.updateInvitation).not.toHaveBeenCalled();
  });

  it('refuses when the outside-party check itself fails, rather than granting', async () => {
    grant({ invitesManage: true, outranks: true, sameLevel: false });
    rpcResults.set('trz_outside_party_grant_refused', {
      data: null,
      error: { message: 'boom' },
    });

    await expect(
      updateInvitationAction({ invitationId: 1, role: 'lsp_driver' }),
    ).rejects.toThrow('You cannot grant the "lsp_driver" role on this account');
    expect(serviceMock.updateInvitation).not.toHaveBeenCalled();
  });

  it('refuses an invitation the caller cannot see', async () => {
    grant({ invitesManage: true, outranks: true, sameLevel: false });
    invitationRow.current = { data: null, error: { message: 'no rows' } };

    await expect(
      updateInvitationAction({ invitationId: 1, role: 'lsp_driver' }),
    ).rejects.toThrow('Invitation not found');
    expect(serviceMock.updateInvitation).not.toHaveBeenCalled();
  });

  it('changes the role when the caller out-ranks it', async () => {
    grant({ invitesManage: true, outranks: true, sameLevel: false });

    await expect(
      updateInvitationAction({ invitationId: 1, role: 'lsp_driver' }),
    ).resolves.toEqual({
      success: true,
    });
    expect(serviceMock.updateInvitation).toHaveBeenCalledWith({
      invitationId: 1,
      role: 'lsp_driver',
    });
    // The account is looked up by the invitation's own id, and the checks ask about that account.
    expect(eqCalls).toEqual([['id', 1]]);
    expect(rpcCalls).toContainEqual({
      name: 'has_permission',
      args: {
        user_id: FAKE_USER.id,
        account_id: ACCOUNT_ID,
        permission_name: 'invites.manage',
      },
    });
  });
});

describe('resendInvitationAction', () => {
  beforeEach(() => {
    rpcResults.clear();
    rpcCalls.length = 0;
    eqCalls.length = 0;
    serviceMock.resendInvitation.mockReset();
    invitationRow.current = { data: { account_id: ACCOUNT_ID }, error: null };
  });

  it('refuses a member without invites.manage, and sends nothing', async () => {
    grant({ invitesManage: false, outranks: false, sameLevel: false });

    await expect(resendInvitationAction({ invitationId: 5 })).rejects.toThrow(
      'You do not have permission to resend this invitation',
    );
    expect(serviceMock.resendInvitation).not.toHaveBeenCalled();
  });

  it('refuses when the permission check itself fails', async () => {
    rpcResults.set('has_permission', {
      data: null,
      error: { message: 'boom' },
    });

    await expect(resendInvitationAction({ invitationId: 5 })).rejects.toThrow();
    expect(serviceMock.resendInvitation).not.toHaveBeenCalled();
  });

  it('resends for a seat holding invites.manage', async () => {
    grant({ invitesManage: true, outranks: false, sameLevel: false });

    await expect(resendInvitationAction({ invitationId: 5 })).resolves.toEqual({
      success: true,
    });
    expect(serviceMock.resendInvitation).toHaveBeenCalledTimes(1);
    expect(eqCalls).toEqual([['id', 5]]);
    expect(rpcCalls).toContainEqual({
      name: 'has_permission',
      args: {
        user_id: FAKE_USER.id,
        account_id: ACCOUNT_ID,
        permission_name: 'invites.manage',
      },
    });
  });
});
