/**
 * TRZ-032 · renewing a partner invitation (resendPartnerInvitationAction).
 *
 *   · the renewal sends NO token: the database issues a new one on every renewal (dom178) and refuses a signed-in
 *     caller that sets or changes it, so the action reads the new token back from the updated row;
 *   · the email carries the token the database issued, not the one the invitation held;
 *   · the new expiry is exactly one lifetime (7 days) from the renewal, inside the cap the database holds (dom177).
 *
 * The database rules are proven on their own in domestic/migrations/tests/plt_partner_invitation_limits.test.sql; this
 * pins what the action sends and what it reads back.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resendPartnerInvitationAction } from '../partner-actions';

const DAY_MS = 24 * 60 * 60 * 1000;

const FAKE_USER = {
  id: '00000000-0000-4000-8000-0000000000aa',
  email: 'manager@example.com',
};
const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const INVITATION = {
  id: '22222222-2222-4222-8222-222222222222',
  primary_lsp_account_id: ACCOUNT_ID,
  partner_email: 'partner@example.com',
  partner_name: 'Partner',
  invitation_message: null,
  invitation_token: '33333333-3333-4333-8333-333333333333',
  status: 'pending',
  expires_at: '2026-11-01T00:00:00.000Z',
};
/** The token the database issues on the renewal, returned by the UPDATE's RETURNING. */
const DATABASE_TOKEN = '44444444-4444-4444-8444-444444444444';

vi.mock('server-only', () => ({}));

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (fn: (data: unknown, user: typeof FAKE_USER) => unknown) => {
    return async (data: unknown) => fn(data, FAKE_USER);
  },
}));

const { updates, sentEmails, returned } = vi.hoisted(() => ({
  updates: [] as { table: string; payload: Record<string, unknown>; selected?: string }[],
  sentEmails: [] as { link: string }[],
  returned: { rows: [] as unknown[] },
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => {
      let op: 'select' | 'update' = 'select';
      const builder: Record<string, unknown> = {
        select: (columns?: string) => {
          if (op === 'update') updates[updates.length - 1]!.selected = columns;

          return builder;
        },
        eq: () => builder,
        update: (payload: Record<string, unknown>) => {
          op = 'update';
          updates.push({ table, payload });

          return builder;
        },
        single: async () =>
          table === 'partner_invitations'
            ? { data: INVITATION, error: null }
            : { data: { name: 'LSP', picture_url: null }, error: null },
        then: (resolve: (value: unknown) => unknown) =>
          resolve(op === 'update' ? { data: returned.rows, error: null } : { data: [], error: null }),
      };

      return builder;
    },
  }),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({}),
}));

vi.mock('@kit/email-templates', () => ({
  renderPartnerInviteEmail: async (params: { link: string }) => {
    sentEmails.push({ link: params.link });

    return { html: '<p>invite</p>', subject: 'Invitation' };
  },
}));

vi.mock('@kit/mailers', () => ({
  getMailer: async () => ({ sendEmail: vi.fn(async () => undefined) }),
}));

describe('resendPartnerInvitationAction', () => {
  beforeEach(() => {
    updates.length = 0;
    sentEmails.length = 0;
    returned.rows = [{ id: INVITATION.id, invitation_token: DATABASE_TOKEN }];
  });

  it('sends no token in the renewal: the database issues it', async () => {
    const result = await resendPartnerInvitationAction({ invitationId: INVITATION.id, accountId: ACCOUNT_ID });

    expect(result).toMatchObject({ success: true });
    expect(updates).toHaveLength(1);
    expect(updates[0]!.table).toBe('partner_invitations');
    expect(updates[0]!.payload).not.toHaveProperty('invitation_token');
  });

  it('reads the new token back from the updated row', async () => {
    await resendPartnerInvitationAction({ invitationId: INVITATION.id, accountId: ACCOUNT_ID });

    expect(updates[0]!.selected ?? '').toMatch(/\binvitation_token\b/);
  });

  it('sends the link with the token the database issued, not the one the invitation held', async () => {
    await resendPartnerInvitationAction({ invitationId: INVITATION.id, accountId: ACCOUNT_ID });

    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]!.link).toContain(`token=${DATABASE_TOKEN}`);
    expect(sentEmails[0]!.link).not.toContain(INVITATION.invitation_token);
  });

  it('fails, and sends nothing, when the updated row comes back without a token', async () => {
    returned.rows = [{ id: INVITATION.id }];

    const result = await resendPartnerInvitationAction({ invitationId: INVITATION.id, accountId: ACCOUNT_ID });

    expect(result).toMatchObject({ success: false });
    expect(sentEmails).toHaveLength(0);
  });

  it('sets the expiry exactly one 7-day lifetime from the renewal, inside the database cap', async () => {
    const before = Date.now();
    await resendPartnerInvitationAction({ invitationId: INVITATION.id, accountId: ACCOUNT_ID });
    const after = Date.now();

    const expires = Date.parse(updates[0]!.payload.expires_at as string);
    expect(expires).toBeGreaterThanOrEqual(before + 7 * DAY_MS);
    expect(expires).toBeLessThanOrEqual(after + 7 * DAY_MS);
  });
});
