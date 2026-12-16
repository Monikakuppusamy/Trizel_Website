/**
 * TRZ-316 · the sign-up page shows its form only for the token of an open invitation.
 *
 * The admin client is a fake that records every query and answers from a fixed set of open
 * invitations, so each case checks both the answer and that the expiry/status filters were applied.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { describe, expect, it, vi } from 'vitest';

import type { Database } from '~/lib/database.types';

import { loadSignUpInvitation } from '../_lib/server/load-sign-up-invitation';

vi.mock('server-only', () => ({}));

const TEAM_TOKEN = 'team-token-abc123';
const PARTNER_TOKEN = '5b0d3c1e-8a4f-4a52-9a7e-3f1c2d4b5e6f';
const VENDOR_TOKEN = '9c8b7a6d-5e4f-4321-8765-0fedcba98765';

type Query = { table: string; filters: string[] };

function fakeAdminClient(open: Record<string, Record<string, unknown>>) {
  const queries: Query[] = [];

  const client = {
    from(table: string) {
      const query: Query = { table, filters: [] };
      queries.push(query);
      let token: unknown;

      const builder = {
        select: () => builder,
        eq(column: string, value: unknown) {
          query.filters.push(`${column}=${String(value)}`);
          if (column === 'invite_token' || column === 'invitation_token') {
            token = value;
          }
          return builder;
        },
        gt(column: string) {
          query.filters.push(`${column}>now`);
          return builder;
        },
        lte(column: string, value: unknown) {
          const days = Math.round(
            (Date.parse(String(value)) - Date.now()) / 86_400_000,
          );
          query.filters.push(`${column}<=now+${days}d`);
          return builder;
        },
        maybeSingle: async () => ({
          data: open[table]?.[String(token)] ?? null,
          error: null,
        }),
      };

      return builder;
    },
  };

  return { client: client as unknown as SupabaseClient<Database>, queries };
}

const OPEN = {
  invitations: { [TEAM_TOKEN]: { email: 'team@example.com' } },
  partner_invitations: {
    [PARTNER_TOKEN]: { partner_email: 'partner@example.com' },
  },
  vendor_invitations: {
    [VENDOR_TOKEN]: { vendor_email: 'vendor@example.com' },
  },
};

describe('loadSignUpInvitation', () => {
  it('refuses a link with no invitation token, without asking the database', async () => {
    const { client, queries } = fakeAdminClient(OPEN);

    await expect(
      loadSignUpInvitation(client, {
        email: 'anyone@example.com',
        next: '/home',
      }),
    ).resolves.toBeNull();
    expect(queries).toHaveLength(0);
  });

  it('accepts an open team invitation and only one that has not expired', async () => {
    const { client, queries } = fakeAdminClient(OPEN);

    await expect(
      loadSignUpInvitation(client, { invite_token: TEAM_TOKEN }),
    ).resolves.toEqual({ kind: 'team', email: 'team@example.com' });
    expect(queries).toEqual([
      {
        table: 'invitations',
        filters: [`invite_token=${TEAM_TOKEN}`, 'expires_at>now'],
      },
    ]);
  });

  it('refuses an unknown team token', async () => {
    const { client } = fakeAdminClient(OPEN);

    await expect(
      loadSignUpInvitation(client, { invite_token: 'not-a-real-token' }),
    ).resolves.toBeNull();
  });

  it('accepts a pending, unexpired partner invitation', async () => {
    const { client, queries } = fakeAdminClient(OPEN);

    await expect(
      loadSignUpInvitation(client, { token: PARTNER_TOKEN }),
    ).resolves.toEqual({ kind: 'partner', email: 'partner@example.com' });
    expect(queries[0]).toEqual({
      table: 'partner_invitations',
      filters: [
        `invitation_token=${PARTNER_TOKEN}`,
        'status=pending',
        'expires_at>now',
      ],
    });
  });

  it('accepts a pending, unexpired vendor invitation', async () => {
    const { client, queries } = fakeAdminClient(OPEN);

    await expect(
      loadSignUpInvitation(client, { vendor_token: VENDOR_TOKEN }),
    ).resolves.toEqual({ kind: 'vendor', email: 'vendor@example.com' });
    expect(queries[0]).toEqual({
      table: 'vendor_invitations',
      filters: [
        `invitation_token=${VENDOR_TOKEN}`,
        'status=pending',
        'expires_at>now',
        // a vendor row that expires more than 30 days ahead is not open (the database hook ignores it too)
        'expires_at<=now+30d',
      ],
    });
  });

  it('refuses a partner or vendor token that is not a UUID, without asking the database', async () => {
    const { client, queries } = fakeAdminClient(OPEN);

    await expect(
      loadSignUpInvitation(client, { token: "x' or 1=1", vendor_token: 'abc' }),
    ).resolves.toBeNull();
    expect(queries).toHaveLength(0);
  });

  it('reads only the first value of a repeated parameter', async () => {
    const { client } = fakeAdminClient(OPEN);

    await expect(
      loadSignUpInvitation(client, { token: [PARTNER_TOKEN, 'second'] }),
    ).resolves.toEqual({ kind: 'partner', email: 'partner@example.com' });
  });
});
