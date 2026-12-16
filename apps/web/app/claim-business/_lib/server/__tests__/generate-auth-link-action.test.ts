/**
 * TRZ-032 · generateAuthLinkAction signs in only the address the claim invitation was sent to.
 *
 * It used to take the email from the caller and mint a magic link for it, with no session required,
 * so anyone could sign in as anyone. Now the address comes from the invitation found by its token,
 * an existing user is sent to the normal sign-in, and a token that matches nothing gets nothing.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { generateAuthLinkAction } from '../server-actions';

vi.mock('server-only', () => ({}));

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (fn: (data: unknown) => unknown) => {
    return async (data: unknown) => fn(data);
  },
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({}),
}));

const { generateLinkMock, invitationLookup, accountsLookup, queryCalls } =
  vi.hoisted(() => ({
    generateLinkMock: vi.fn(),
    invitationLookup: vi.fn(),
    accountsLookup: vi.fn(),
    // What the action asks the query builder for, so a wrong filter fails a test.
    queryCalls: {
      from: [] as unknown[][],
      select: [] as unknown[][],
      eq: [] as unknown[][],
      gte: [] as unknown[][],
    },
  }));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({
    from: (table: string) => {
      queryCalls.from.push([table]);

      const chain = {
        select: (...args: unknown[]) => {
          queryCalls.select.push(args);

          return chain;
        },
        eq: (...args: unknown[]) => {
          queryCalls.eq.push(args);

          return chain;
        },
        gte: (...args: unknown[]) => {
          queryCalls.gte.push(args);

          return chain;
        },
        maybeSingle:
          table === 'invitations' ? invitationLookup : accountsLookup,
      };

      return chain;
    },
    auth: { admin: { generateLink: generateLinkMock } },
  }),
}));

type ActionInput = Parameters<typeof generateAuthLinkAction>[0];

const CLAIM_TOKEN = 'claim-token-0001';
const OWNER = 'owner@business.example';

function call(input: Record<string, string>) {
  return generateAuthLinkAction(input as unknown as ActionInput);
}

describe('generateAuthLinkAction', () => {
  beforeEach(() => {
    generateLinkMock.mockReset();
    invitationLookup.mockReset();
    accountsLookup.mockReset();
    queryCalls.from.length = 0;
    queryCalls.select.length = 0;
    queryCalls.eq.length = 0;
    queryCalls.gte.length = 0;
    invitationLookup.mockResolvedValue({ data: { email: OWNER }, error: null });
    accountsLookup.mockResolvedValue({ data: null, error: null });
  });

  it("uses the invitation's address, never the one the caller sends", async () => {
    generateLinkMock.mockResolvedValue({
      data: {
        properties: {
          action_link:
            'https://auth.example.com/verify?token=fresh&type=invite',
        },
      },
      error: null,
    });

    await call({ inviteToken: CLAIM_TOKEN, email: 'someone.else@example.com' });

    expect(generateLinkMock).toHaveBeenCalledTimes(1);
    expect(generateLinkMock.mock.calls[0]![0]).toEqual({
      type: 'invite',
      email: OWNER,
    });
  });

  it('looks for an unexpired account-owner invitation with this token, and nothing looser', async () => {
    generateLinkMock.mockResolvedValue({
      data: null,
      error: { code: 'email_exists', status: 422, message: 'registered' },
    });

    await call({ inviteToken: CLAIM_TOKEN });

    expect(queryCalls.from).toEqual([['invitations']]);
    expect(queryCalls.select).toEqual([['email']]);
    expect(queryCalls.eq).toEqual([
      ['invite_token', CLAIM_TOKEN],
      ['invitation_type', 'account_owner'],
    ]);
    expect(queryCalls.gte).toHaveLength(1);
    expect(queryCalls.gte[0]![0]).toBe('expires_at');
    expect(Math.abs(Date.parse(queryCalls.gte[0]![1] as string) - Date.now()))
      .toBeLessThan(60_000);
  });

  it('gives nothing for a token that matches no live claim invitation', async () => {
    invitationLookup.mockResolvedValue({ data: null, error: null });

    const result = await call({
      inviteToken: 'made-up',
      email: 'someone.else@example.com',
    });

    expect(result).toHaveProperty('error');
    expect(generateLinkMock).not.toHaveBeenCalled();
  });

  it('sends an existing user to sign-in, returning to the claim page', async () => {
    generateLinkMock.mockResolvedValue({
      data: null,
      error: {
        code: 'email_exists',
        status: 422,
        message: 'already registered',
      },
    });

    const result = await call({ inviteToken: CLAIM_TOKEN });

    expect(result).toHaveProperty('redirectUrl');
    const url = new URL(
      (result as { redirectUrl: string }).redirectUrl,
      'http://localhost:3000',
    );

    expect(url.pathname).toBe('/auth/sign-in');
    expect(url.searchParams.get('next')).toBe(`/claim-business/${CLAIM_TOKEN}`);
    expect(url.searchParams.has('token_hash')).toBe(false);
  });

  it('signs a new address in through verify-email', async () => {
    generateLinkMock.mockResolvedValue({
      data: {
        properties: {
          action_link:
            'https://auth.example.com/verify?token=fresh&type=invite',
        },
      },
      error: null,
    });

    const result = await call({ inviteToken: CLAIM_TOKEN });
    const url = new URL(
      (result as { redirectUrl: string }).redirectUrl,
      'http://localhost:3000',
    );

    expect(url.pathname).toBe('/auth/verify-email');
    expect(url.searchParams.get('token_hash')).toBe('fresh');
    expect(url.searchParams.get('type')).toBe('invite');
    expect(url.searchParams.get('next')).toBe(`/claim-business/${CLAIM_TOKEN}`);
  });
});
