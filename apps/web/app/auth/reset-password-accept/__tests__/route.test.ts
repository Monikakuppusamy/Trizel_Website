/**
 * TRZ-032 · /auth/reset-password-accept forwards the email's own recovery token and creates nothing.
 *
 * It used to mint a fresh recovery token for whatever `email` was in the query string, without
 * checking the token it was given, so anyone who knew an address could sign in as that user. The
 * admin client is mocked to hand out a "fresh" token: if the route ever mints again, the first case
 * sees that token instead of the one in the link and fails.
 */
import { NextRequest } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GET } from '../route';

vi.mock('server-only', () => ({}));

const { loggerCalls, generateLinkMock } = vi.hoisted(() => ({
  loggerCalls: [] as unknown[][],
  generateLinkMock: vi.fn(),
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
    auth: { admin: { generateLink: generateLinkMock } },
  }),
}));

const EMAIL_TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c';

function request(query: string) {
  return new NextRequest(
    `http://localhost:3000/auth/reset-password-accept?${query}`,
  );
}

describe('GET /auth/reset-password-accept', () => {
  beforeEach(() => {
    loggerCalls.length = 0;
    generateLinkMock.mockReset();
    generateLinkMock.mockResolvedValue({
      data: {
        properties: {
          action_link:
            'https://auth.example.com/verify?token=minted-for-anyone&type=recovery',
        },
      },
      error: null,
    });
  });

  it('forwards the token from the email, and mints none', async () => {
    const response = await GET(
      request(
        `token_hash=${EMAIL_TOKEN}&type=recovery&email=victim%40example.com`,
      ),
    );
    const location = new URL(response.headers.get('location')!);

    expect(location.pathname).toBe('/auth/verify-email');
    expect(location.searchParams.get('token_hash')).toBe(EMAIL_TOKEN);
    expect(location.searchParams.get('type')).toBe('recovery');
    expect(location.searchParams.get('next')).toBe('/update-password');
    expect(generateLinkMock).not.toHaveBeenCalled();
  });

  it('does not create a sign-in from an email address alone', async () => {
    const response = await GET(
      request(
        'token_hash=anything-at-all&type=recovery&email=victim%40example.com',
      ),
    );
    const location = new URL(response.headers.get('location')!);

    expect(location.searchParams.get('token_hash')).toBe('anything-at-all');
    expect(location.searchParams.get('token_hash')).not.toBe(
      'minted-for-anyone',
    );
    expect(generateLinkMock).not.toHaveBeenCalled();
  });

  it('refuses a link without a token', async () => {
    const response = await GET(
      request('type=recovery&email=victim%40example.com'),
    );
    const location = new URL(response.headers.get('location')!);

    expect(location.pathname).toBe('/auth/verify-email');
    expect([...location.searchParams.keys()]).toEqual([]);
  });

  it('refuses a type other than recovery', async () => {
    const response = await GET(
      request(`token_hash=${EMAIL_TOKEN}&type=magiclink`),
    );
    const location = new URL(response.headers.get('location')!);

    expect([...location.searchParams.keys()]).toEqual([]);
  });

  it('never writes the token to a log line', async () => {
    await GET(request(`token_hash=${EMAIL_TOKEN}&type=recovery`));

    expect(loggerCalls.length).toBeGreaterThan(0);
    expect(JSON.stringify(loggerCalls)).not.toContain(EMAIL_TOKEN);
  });
});
