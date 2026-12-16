/**
 * TRZ-032 · /join/accept turns an invite token into a sign-in only for a NEW address.
 *
 * An existing user is redirected to the normal sign-in page and never receives a token that would
 * sign them in. The invite token is never written to a log line. Restore the old magic-link branch
 * and the first case fails.
 */
import { NextRequest } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GET } from '../route';

vi.mock('server-only', () => ({}));

const { loggerCalls, generateLinkMock, invitationLookup, queryCalls } =
  vi.hoisted(() => ({
    loggerCalls: [] as unknown[][],
    generateLinkMock: vi.fn(),
    invitationLookup: vi.fn(),
    // What the route asks the query builder for, so a wrong filter fails a test.
    queryCalls: {
      from: [] as unknown[][],
      select: [] as unknown[][],
      eq: [] as unknown[][],
      gte: [] as unknown[][],
    },
  }));

vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => {
    const record = (...args: unknown[]) => {
      loggerCalls.push(args);
    };

    return { info: record, warn: record, error: record };
  },
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({
    from: (...fromArgs: unknown[]) => {
      queryCalls.from.push(fromArgs);

      return {
        select: (...selectArgs: unknown[]) => {
          queryCalls.select.push(selectArgs);

          return {
            eq: (...eqArgs: unknown[]) => {
              queryCalls.eq.push(eqArgs);

              return {
                gte: (...gteArgs: unknown[]) => {
                  queryCalls.gte.push(gteArgs);

                  return { single: invitationLookup };
                },
              };
            },
          };
        },
      };
    },
    auth: { admin: { generateLink: generateLinkMock } },
  }),
}));

const INVITE_TOKEN = 'secret-invite-token-0001';

function requestFor(token: string) {
  return new NextRequest(
    `http://localhost:3000/join/accept?invite_token=${token}`,
  );
}

describe('GET /join/accept', () => {
  beforeEach(() => {
    loggerCalls.length = 0;
    queryCalls.from.length = 0;
    queryCalls.select.length = 0;
    queryCalls.eq.length = 0;
    queryCalls.gte.length = 0;
    generateLinkMock.mockReset();
    invitationLookup.mockReset();
    invitationLookup.mockResolvedValue({
      data: { id: 7, email: 'owner@example.com' },
      error: null,
    });
  });

  it('sends an existing user to sign-in, carrying no sign-in token', async () => {
    generateLinkMock.mockResolvedValue({
      data: null,
      error: {
        code: 'email_exists',
        status: 422,
        message: 'already registered',
      },
    });

    const response = await GET(requestFor(INVITE_TOKEN));
    const location = new URL(response.headers.get('location')!);

    expect(location.pathname).toBe('/auth/sign-in');
    expect(location.searchParams.get('next')).toBe(
      `/join?invite_token=${INVITE_TOKEN}`,
    );
    expect(location.searchParams.has('token_hash')).toBe(false);
    expect(generateLinkMock).toHaveBeenCalledTimes(1);
    expect(generateLinkMock.mock.calls[0]![0]).toMatchObject({
      type: 'invite',
    });
  });

  it('signs a new address in from a fresh invite link', async () => {
    generateLinkMock.mockResolvedValue({
      data: {
        properties: {
          action_link:
            'https://auth.example.com/verify?token=fresh-hash&type=invite',
        },
      },
      error: null,
    });

    const response = await GET(requestFor(INVITE_TOKEN));
    const location = new URL(response.headers.get('location')!);

    expect(location.pathname).toBe('/auth/invite-accept');
    expect(location.searchParams.get('token_hash')).toBe('fresh-hash');
    expect(location.searchParams.get('type')).toBe('invite');
    expect(location.searchParams.get('is_new_user')).toBe('true');
  });

  it('looks the invitation up by its token among those that have not expired', async () => {
    generateLinkMock.mockResolvedValue({
      data: null,
      error: { code: 'email_exists', status: 422, message: 'registered' },
    });

    await GET(requestFor(INVITE_TOKEN));

    expect(queryCalls.from).toEqual([['invitations']]);
    expect(queryCalls.select).toEqual([['id, email']]);
    expect(queryCalls.eq).toEqual([['invite_token', INVITE_TOKEN]]);
    expect(queryCalls.gte).toHaveLength(1);
    expect(queryCalls.gte[0]![0]).toBe('expires_at');
    expect(Math.abs(Date.parse(queryCalls.gte[0]![1] as string) - Date.now()))
      .toBeLessThan(60_000);
    // The address handed to Auth is the one on the invitation, not anything from the request.
    expect(generateLinkMock.mock.calls[0]![0]).toEqual({
      type: 'invite',
      email: 'owner@example.com',
    });
  });

  it('refuses an unknown or expired token without asking Auth for anything', async () => {
    invitationLookup.mockResolvedValue({
      data: null,
      error: { message: 'no rows' },
    });

    const response = await GET(requestFor('not-a-real-token'));
    const location = new URL(response.headers.get('location')!);

    expect(location.pathname).toBe('/join');
    expect(location.searchParams.get('error')).toBe(
      'Invitation not found or expired',
    );
    expect(generateLinkMock).not.toHaveBeenCalled();
  });

  it('never writes the invite token to a log line', async () => {
    generateLinkMock.mockResolvedValue({
      data: null,
      error: {
        code: 'email_exists',
        status: 422,
        message: 'already registered',
      },
    });

    await GET(requestFor(INVITE_TOKEN));
    invitationLookup.mockResolvedValue({
      data: null,
      error: { message: 'no rows' },
    });
    await GET(requestFor(INVITE_TOKEN));

    expect(loggerCalls.length).toBeGreaterThan(0);
    expect(JSON.stringify(loggerCalls)).not.toContain(INVITE_TOKEN);
  });
});
