/**
 * TRZ-032 · the team-invite and role-change dialogs offer only roles the checks will accept.
 *
 * filterGrantableRoles asks the database the same two questions the invitation and role-change
 * checks ask (an outside-party role; `owner` from a seat that is not the primary owner) and hides
 * the role unless both answers are a clear "no". Without it the dialog offered `customer` and a
 * non-primary `owner` and every attempt failed.
 */
import { describe, expect, it, vi } from 'vitest';

import { filterGrantableRoles } from '../../../../../../../../../packages/features/team-accounts/src/components/members/grantable-roles';

type Client = Parameters<typeof filterGrantableRoles>[0];

const ACCOUNT_ID = '11111111-1111-1111-1111-111111111111';

function client(answers: {
  outside?: string[];
  ownerRefused?: boolean;
  failOn?: string;
}) {
  const rpc = vi.fn(async (name: string, args: { p_role: string }) => {
    if (answers.failOn === args.p_role) {
      return { data: null, error: { message: 'boom' } };
    }

    if (name === 'trz_outside_party_grant_refused') {
      return {
        data: (answers.outside ?? []).includes(args.p_role),
        error: null,
      };
    }

    return {
      data: args.p_role === 'owner' && Boolean(answers.ownerRefused),
      error: null,
    };
  });

  return { rpc, client: { rpc } as unknown as Client };
}

describe('filterGrantableRoles', () => {
  it('hides an outside-party role and keeps the rest, in order', async () => {
    const { client: c, rpc } = client({ outside: ['customer'] });

    await expect(
      filterGrantableRoles(c, ACCOUNT_ID, [
        'owner',
        'lsp_account_manager',
        'customer',
      ]),
    ).resolves.toEqual(['owner', 'lsp_account_manager']);
    expect(rpc).toHaveBeenCalledWith('trz_outside_party_grant_refused', {
      p_account: ACCOUNT_ID,
      p_role: 'customer',
    });
  });

  it('hides `owner` when the caller is not the primary owner', async () => {
    const { client: c, rpc } = client({ ownerRefused: true });

    await expect(
      filterGrantableRoles(c, ACCOUNT_ID, ['owner', 'lsp_viewer']),
    ).resolves.toEqual(['lsp_viewer']);
    expect(rpc).toHaveBeenCalledWith('trz_owner_grant_refused', {
      p_account: ACCOUNT_ID,
      p_role: 'owner',
    });
  });

  it('keeps `owner` for the primary owner', async () => {
    const { client: c } = client({ ownerRefused: false });

    await expect(
      filterGrantableRoles(c, ACCOUNT_ID, ['owner', 'lsp_viewer']),
    ).resolves.toEqual(['owner', 'lsp_viewer']);
  });

  it('hides a role whose check fails, as the checks refuse on anything but a clear no', async () => {
    const { client: c } = client({ failOn: 'lsp_viewer' });

    await expect(
      filterGrantableRoles(c, ACCOUNT_ID, ['owner', 'lsp_viewer']),
    ).resolves.toEqual(['owner']);
  });
});
