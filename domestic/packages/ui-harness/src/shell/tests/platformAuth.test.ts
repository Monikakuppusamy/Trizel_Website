/**
 * TRZ-335 · the desks' Supabase Auth client (src/shell/platformAuth.ts), with fetch faked: no browser, no Supabase.
 */
import { describe, it, expect, vi } from 'vitest';
import { aalOf, createPlatformAuth, platformAuthConfigFrom, PlatformAuthError } from '../platformAuth';

const cfg = { url: 'https://proj.supabase.co', anonKey: 'anon-key' };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const jwt = (payload: object) => `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.s`;
const grant = (aal: string, factors: unknown[] = []) => ({
  access_token: jwt({ sub: 'u1', aal }), refresh_token: `rt-${aal}`, user: { id: 'u1', email: 'a@b.c', factors },
});

describe('platformAuthConfigFrom', () => {
  it('needs both public values, and trims a trailing slash', () => {
    expect(platformAuthConfigFrom({})).toBeNull();
    expect(platformAuthConfigFrom({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull();
    expect(platformAuthConfigFrom({ VITE_SUPABASE_URL: 'https://x.supabase.co/', VITE_SUPABASE_ANON_KEY: 'k' }))
      .toEqual({ url: 'https://x.supabase.co', anonKey: 'k' });
  });
});

describe('aalOf', () => {
  it('reads the assurance level, and treats anything unreadable as aal1', () => {
    expect(aalOf(jwt({ aal: 'aal2' }))).toBe('aal2');
    expect(aalOf('not-a-jwt')).toBe('aal1');
  });
});

describe('createPlatformAuth', () => {
  it('signs in with the password grant, sending the anon key, and reports verified authenticator factors', async () => {
    const f = vi.fn(async () => json(200, grant('aal1', [
      { id: 'f1', factor_type: 'totp', status: 'verified' },
      { id: 'f2', factor_type: 'totp', status: 'unverified' },
    ])));
    const t = await createPlatformAuth(cfg, f).signInWithPassword('a@b.c', 'pw');
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://proj.supabase.co/auth/v1/token?grant_type=password');
    expect((init.headers as Record<string, string>).apikey).toBe('anon-key');
    expect(JSON.parse(String(init.body))).toEqual({ email: 'a@b.c', password: 'pw' });
    expect(t).toMatchObject({ userId: 'u1', refreshToken: 'rt-aal1', aal: 'aal1', verifiedFactorIds: ['f1'] });
  });

  it('turns Supabase refusals into plain words', async () => {
    const run = (status: number, body: object) =>
      createPlatformAuth(cfg, async () => json(status, body)).signInWithPassword("a@b.c", "x").then(() => { throw new Error("expected a refusal"); }, (e: PlatformAuthError) => e);
    expect((await run(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' })).message).toBe('That email and password did not match.');
    expect((await run(400, { code: 'email_not_confirmed' })).message).toMatch(/Confirm your email/);
    expect((await run(429, {})).message).toMatch(/Too many attempts/);
    expect((await run(500, {})).message).toMatch(/sign-in service had a problem/);
    const offline = await createPlatformAuth(cfg, async () => { throw new TypeError('fetch failed'); }).signInWithPassword('a', 'b').catch((e) => e);
    expect(offline.message).toMatch(/could not be reached/);
  });

  it('the authenticator step is a challenge then a verify with the code, and returns an aal2 pair', async () => {
    const f = vi.fn(async (url: string | URL | Request) => (String(url).endsWith('/challenge') ? json(200, { id: 'ch1' }) : json(200, grant('aal2'))));
    const t = await createPlatformAuth(cfg, f).verifyTotp('at1', 'f1', '123456');
    expect(f.mock.calls.map((c) => c[0])).toEqual([
      'https://proj.supabase.co/auth/v1/factors/f1/challenge',
      'https://proj.supabase.co/auth/v1/factors/f1/verify',
    ]);
    const verify = f.mock.calls[1] as unknown as [string, RequestInit];
    expect((verify[1].headers as Record<string, string>).authorization).toBe('Bearer at1');
    expect(JSON.parse(String(verify[1].body))).toEqual({ challenge_id: 'ch1', code: '123456' });
    expect(t.aal).toBe('aal2');
  });

  it('a wrong authenticator code is said as such', async () => {
    const f = async (url: string) => (url.endsWith('/challenge') ? json(200, { id: 'ch1' }) : json(422, { code: 'mfa_verification_failed' }));
    const e = await createPlatformAuth(cfg, f as typeof fetch).verifyTotp('at1', 'f1', '000000').catch((x) => x);
    expect(e.message).toMatch(/code did not match/);
  });

  it('signs out this session only (scope=local) and never throws', async () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await createPlatformAuth(cfg, f).signOut('at1')).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://proj.supabase.co/auth/v1/logout?scope=local');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer at1');
    expect(await createPlatformAuth(cfg, async () => { throw new Error('down'); }).signOut('at1')).toBe(false);
    expect(await createPlatformAuth(cfg, async () => json(401, {})).signOut('at1')).toBe(false);
  });
});
