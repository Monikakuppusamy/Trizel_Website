/**
 * TRZ-032 · an invitation typed with capitals can still be accepted.
 *
 * Sign-in addresses are lowercase. The service now stores invitation emails lowercase and compares
 * them case-insensitively on accept, so `Ravi@Example.com` invited is `ravi@example.com` signed in.
 * Before, the accept step compared exactly and refused the invitee forever.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createAccountInvitationsService } from '../../../../../../../../../packages/features/team-accounts/src/server/services/account-invitations.service';

vi.mock('server-only', () => ({}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

vi.mock(
  '../../../../../../../../../packages/features/team-accounts/src/server/services/account-invitations-dispatcher.service',
  () => ({
    createAccountInvitationsDispatchService: () => ({
      getAcceptInvitationLink: (token: string) =>
        `http://localhost:3000/join/accept?invite_token=${token}`,
      sendInvitationEmail: async () => ({ success: true }),
    }),
  }),
);

type Service = ReturnType<typeof createAccountInvitationsService>;
type Client = Parameters<typeof createAccountInvitationsService>[0];

function adminClientWithInvitation(email: string) {
  const rpc = vi.fn().mockResolvedValue({ data: 'account-id', error: null });
  const from = vi.fn();
  const select = vi.fn();
  const eq = vi.fn();
  const client = {
    from: (...args: unknown[]) => {
      from(...args);

      return {
        select: (...selectArgs: unknown[]) => {
          select(...selectArgs);

          return {
            eq: (...eqArgs: unknown[]) => {
              eq(...eqArgs);

              return { single: async () => ({ data: { email }, error: null }) };
            },
          };
        },
      };
    },
    rpc,
  };

  return { rpc, from, select, eq, client: client as unknown as Client };
}

describe('acceptInvitationToTeam', () => {
  let service: Service;

  beforeEach(() => {
    service = createAccountInvitationsService({} as Client);
  });

  it('accepts when only the case differs', async () => {
    const { client, rpc, from, select, eq } =
      adminClientWithInvitation('Ravi@Example.com');

    await expect(
      service.acceptInvitationToTeam(client, {
        userId: 'user-1',
        userEmail: 'ravi@example.com',
        inviteToken: 'token',
      }),
    ).resolves.toBe('account-id');
    // The invitation is looked up by its own token and nothing else.
    expect(from).toHaveBeenCalledWith('invitations');
    expect(select).toHaveBeenCalledWith('email');
    expect(eq).toHaveBeenCalledTimes(1);
    expect(eq).toHaveBeenCalledWith('invite_token', 'token');
    expect(rpc).toHaveBeenCalledWith('accept_invitation', {
      token: 'token',
      user_id: 'user-1',
    });
  });

  it('still refuses a different address', async () => {
    const { client, rpc } = adminClientWithInvitation('ravi@example.com');

    await expect(
      service.acceptInvitationToTeam(client, {
        userId: 'user-2',
        userEmail: 'someone.else@example.com',
        inviteToken: 'token',
      }),
    ).rejects.toThrow('This invitation was sent to a different email address');
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('sendInvitations', () => {
  it('stores the email lowercase', async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === 'get_account_members') {
        return { data: [], error: null };
      }

      return { data: [], error: null };
    });

    const client = {
      rpc,
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({ data: { name: 'Team' }, error: null }),
          }),
        }),
      }),
    } as unknown as Client;

    await createAccountInvitationsService(client).sendInvitations({
      accountSlug: 'team',
      invitedBy: 'user-1',
      invitations: [{ email: '  Ravi@Example.com ', role: 'lsp_driver' }],
    });

    expect(rpc).toHaveBeenCalledWith('add_invitations_to_account', {
      account_slug: 'team',
      invited_by: 'user-1',
      invitations: [{ email: 'ravi@example.com', role: 'lsp_driver' }],
    });
  });

  it('treats an existing member with different capitals as already a member', async () => {
    const rpc = vi.fn(async () => ({
      data: [{ email: 'ravi@example.com' }],
      error: null,
    }));

    const client = { rpc, from: vi.fn() } as unknown as Client;

    await expect(
      createAccountInvitationsService(client).sendInvitations({
        accountSlug: 'team',
        invitedBy: 'user-1',
        invitations: [{ email: 'RAVI@example.com', role: 'lsp_driver' }],
      }),
    ).rejects.toThrow('User already member of the team');
  });
});
