import { NextRequest } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { POST } from '../route';

/**
 * TRZ-032 · POST /api/team-accounts/[accountId]/partners/invite does not choose the invitation token. The database issues
 * it on insert (dom178) and the route reads it back from the inserted row for the email link. The real
 * enhanceRouteHandler runs; only the Supabase client, the session and the mailer are mocked.
 */

const { rpc, from, requireUser, inserts, sentEmails, inserted } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  requireUser: vi.fn(),
  inserts: [] as Record<string, unknown>[],
  sentEmails: [] as { link: string }[],
  inserted: { row: null as Record<string, unknown> | null },
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({ rpc, from })),
}));

vi.mock('@kit/supabase/require-user', () => ({
  requireUser,
}));

vi.mock('@kit/auth/captcha/server', () => ({
  verifyCaptchaToken: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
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

const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';
/** The token the database issues on the insert, returned by the INSERT's RETURNING. */
const DATABASE_TOKEN = '55555555-5555-4555-8555-555555555555';

function invite() {
  return new NextRequest(`http://localhost:3000/api/team-accounts/${ACCOUNT_ID}/partners/invite`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'partner@example.com', name: 'Partner Co', markup: 10 }),
  });
}

const routeParams = { params: Promise.resolve({ accountId: ACCOUNT_ID }) };

function lspAccountWithNoInvitation() {
  from.mockImplementation((table: string) => {
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      maybeSingle: async () => ({ data: null, error: null }),
      insert: (payload: Record<string, unknown>) => {
        inserts.push(payload);

        return builder;
      },
      single: async () => {
        if (table === 'accounts') return { data: { account_type: 'lsp', name: 'LSP', picture_url: null }, error: null };

        return { data: inserted.row, error: null };
      },
    };

    return builder;
  });
}

describe('POST /api/team-accounts/[accountId]/partners/invite · the token is the database\'s', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    inserts.length = 0;
    sentEmails.length = 0;
    inserted.row = {
      id: '66666666-6666-4666-8666-666666666666',
      partner_email: 'partner@example.com',
      partner_name: 'Partner Co',
      invitation_token: DATABASE_TOKEN,
      expires_at: '2026-11-22T00:00:00.000Z',
    };
    requireUser.mockResolvedValue({ error: null, data: { id: USER_ID, email: 'lsp-admin@example.com' } });
    rpc.mockResolvedValue({ data: true, error: null });
    lspAccountWithNoInvitation();
  });

  it('inserts no token, and mails the link with the token the database issued', async () => {
    const res = await POST(invite(), routeParams);

    expect(res.status).toBe(200);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).not.toHaveProperty('invitation_token');
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]!.link).toContain(`token=${DATABASE_TOKEN}`);
  });

  it('does not return the token to the browser', async () => {
    const res = await POST(invite(), routeParams);

    expect(JSON.stringify(await res.json())).not.toContain(DATABASE_TOKEN);
  });

  it('fails, and mails nothing, when the inserted row comes back without a token', async () => {
    inserted.row = { ...inserted.row, invitation_token: undefined };

    const res = await POST(invite(), routeParams);

    expect(res.status).toBe(500);
    expect(sentEmails).toHaveLength(0);
  });
});
