/**
 * TRZ-335 · the platform sign-in through the shared session (src/shell/session.ts): Supabase faked by a stub client,
 * the API's GET /auth/me faked by a stubbed fetch. Pins the order of the steps (password, authenticator code when the
 * account has one, company when there are several), that the company travels as x-account-id, that every refusal
 * ends the Supabase session, and that sign-out and refresh go to Supabase, not to the demo routes.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { PlatformAuth, PlatformTokens } from '../platformAuth';
import {
  authHeaders, authedFetch, chooseCompany, companiesOnOffer, currentSession, endSessionOnPageHide, onSessionExpired,
  setPlatformAuthForTests, signInWithPlatform, signOut, submitAuthenticatorCode,
} from '../session';

const BROEKMAN = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const pair = (n: number, over: Partial<PlatformTokens> = {}): PlatformTokens =>
  ({ accessToken: `at${n}`, refreshToken: `rt${n}`, userId: 'u1', email: 'm@t.ai', verifiedFactorIds: [], aal: 'aal1', ...over });

let seats: Array<{ account_id: string; company: string; role: string }>;
let meCalls: Array<Record<string, string>>;
let fake: { [K in keyof PlatformAuth]: ReturnType<typeof vi.fn> };
/** When set, /auth/me answers 401 token_expired to the first access token (at1), as the API does an hour later. */
let at1Expired: boolean;
/** When set, /auth/me refuses with this body (403). */
let meRefusal: Record<string, unknown> | null;

beforeEach(() => {
  seats = [{ account_id: BROEKMAN, company: 'Broekman Demo', role: 'lsp_operations_manager' }];
  meCalls = [];
  at1Expired = false;
  meRefusal = null;
  fake = {
    signInWithPassword: vi.fn(async () => pair(1)),
    refresh: vi.fn(async () => pair(2)),
    verifyTotp: vi.fn(async () => pair(3, { aal: 'aal2' })),
    signOut: vi.fn(async () => true),
  };
  setPlatformAuthForTests(fake as unknown as PlatformAuth);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    if (url === '/auth/me') {
      meCalls.push(h);
      if (at1Expired && h.authorization === 'Bearer at1') return json(401, { error: 'token_expired' });
      if (meRefusal) return json(403, meRefusal);
      const wanted = h['x-account-id'];
      const seat = wanted ? seats.find((s) => s.account_id === wanted) : seats.length === 1 ? seats[0] : undefined;
      if (wanted && !seat) return json(403, { error: 'account_not_available' });
      if (!wanted && seats.length === 0) return json(403, { error: 'no_domestic_seat' });
      if (!seat) return json(409, { error: 'account_selection_required', accounts: seats });
      return json(200, { name: 'Member', persona: 'operations', account_name: seat.company });
    }
    if (url === '/ops/board') return h.authorization === 'Bearer at1' ? json(401, { error: 'token_expired' }) : json(200, {});
    if (url === '/auth/logout' || url === '/auth/refresh') throw new Error(`demo route ${url} must not be called`);
    return json(404, {});
  }));
});
afterEach(async () => { await signOut(); vi.unstubAllGlobals(); setPlatformAuthForTests(null); });

describe('platform sign-in', () => {
  it('one seat: straight in, with the company the API named and no x-account-id', async () => {
    const out = await signInWithPlatform(' m@t.ai ', 'pw');
    expect(fake.signInWithPassword).toHaveBeenCalledWith('m@t.ai', 'pw');
    expect(out).toMatchObject({ step: 'signed_in', session: { persona: 'operations', company: 'Broekman Demo', user_id: 'u1', mode: 'platform' } });
    expect(meCalls[0]!.authorization).toBe('Bearer at1');
    expect(meCalls[0]!['x-account-id']).toBeUndefined();
    expect(companiesOnOffer()).toEqual([]);
  });

  it('several seats: asks for the company, then sends it as x-account-id on every call', async () => {
    seats.push({ account_id: OTHER, company: 'Other LSP Demo', role: 'lsp_operations_manager' });
    const first = await signInWithPlatform('m@t.ai', 'pw');
    expect(first).toEqual({ step: 'choose_company', seats });
    expect(currentSession(), 'not signed in until a company is chosen').toBeNull();
    const second = await chooseCompany(OTHER);
    expect(second).toMatchObject({ step: 'signed_in', session: { company: 'Other LSP Demo', account_id: OTHER } });
    expect(authHeaders()['x-account-id']).toBe(OTHER);
    expect(companiesOnOffer()).toHaveLength(2);
  });

  it('an account with an authenticator app owes the code before the API is asked anything', async () => {
    fake.signInWithPassword.mockResolvedValueOnce(pair(1, { verifiedFactorIds: ['f1'] }));
    expect(await signInWithPlatform('m@t.ai', 'pw')).toEqual({ step: 'authenticator' });
    expect(meCalls, 'no seat lookup on an aal1 token that still owes its second step').toHaveLength(0);
    const out = await submitAuthenticatorCode('123 456');
    expect(fake.verifyTotp).toHaveBeenCalledWith('at1', 'f1', '123456');
    expect(out.step).toBe('signed_in');
    expect(meCalls[0]!.authorization).toBe('Bearer at3');
  });

  it('a person with no operations seat is refused, and their Supabase session is ended on the spot', async () => {
    seats = [];
    await expect(signInWithPlatform('m@t.ai', 'pw')).rejects.toThrow(/no operations seat/);
    expect(fake.signOut).toHaveBeenCalledWith('at1');
    expect(currentSession()).toBeNull();
    expect(() => authHeaders()).toThrow(/Not signed in/);
  });

  it('a wrong password leaves nothing behind', async () => {
    fake.signInWithPassword.mockRejectedValueOnce(new Error('That email and password did not match.'));
    await expect(signInWithPlatform('m@t.ai', 'bad')).rejects.toThrow(/did not match/);
    expect(() => authHeaders()).toThrow(/Not signed in/);
  });
});

describe('platform session after sign-in', () => {
  it('an expired access token is refreshed at Supabase and the call retried', async () => {
    await signInWithPlatform('m@t.ai', 'pw');
    const r = await authedFetch('/ops/board');
    expect(fake.refresh).toHaveBeenCalledWith('rt1');
    expect(r.status).toBe(200);
    expect(authHeaders().authorization).toBe('Bearer at2');
  });

  it('switch company an hour later refreshes the expired token once and does not sign the person out', async () => {
    seats.push({ account_id: OTHER, company: 'Other LSP Demo', role: 'lsp_operations_manager' });
    await signInWithPlatform('m@t.ai', 'pw');
    await chooseCompany(BROEKMAN);
    at1Expired = true;
    const out = await chooseCompany(OTHER);
    expect(out).toMatchObject({ step: 'signed_in', session: { company: 'Other LSP Demo', account_id: OTHER } });
    expect(fake.refresh).toHaveBeenCalledTimes(1);
    expect(fake.refresh).toHaveBeenCalledWith('rt1');
    expect(meCalls.at(-1)!.authorization, 'retried with the fresh token').toBe('Bearer at2');
    expect(fake.signOut, 'an expired token is not a refusal').not.toHaveBeenCalled();
    expect(authHeaders()['x-account-id']).toBe(OTHER);
  });

  it('switch company whose refresh is refused ends the sign-in, as before', async () => {
    seats.push({ account_id: OTHER, company: 'Other LSP Demo', role: 'lsp_operations_manager' });
    await signInWithPlatform('m@t.ai', 'pw');
    await chooseCompany(BROEKMAN);
    at1Expired = true;
    fake.refresh.mockRejectedValueOnce(new Error('refresh token revoked'));
    await expect(chooseCompany(OTHER)).rejects.toThrow(/could not confirm your seat/);
    expect(currentSession()).toBeNull();
    expect(() => authHeaders()).toThrow(/Not signed in/);
  });

  it('the API asking for the authenticator step is said in plain words, and ends the sign-in', async () => {
    meRefusal = { error: 'mfa_required' };
    await expect(signInWithPlatform('m@t.ai', 'pw')).rejects.toThrow(/authenticator app/);
    expect(fake.signOut).toHaveBeenCalledWith('at1');
  });

  it('sign-out ends the session at Supabase, never through the demo route', async () => {
    await signInWithPlatform('m@t.ai', 'pw');
    expect(await signOut()).toBe(true);
    expect(fake.signOut).toHaveBeenCalledWith('at1');
    expect(currentSession()).toBeNull();
  });

  it('sign-out with an expired access token refreshes first, so the refresh token is dead either way', async () => {
    await signInWithPlatform('m@t.ai', 'pw');
    fake.signOut.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await signOut()).toBe(true);
    expect(fake.refresh).toHaveBeenCalledWith('rt1');
    expect(fake.signOut.mock.calls.map((c) => c[0])).toEqual(['at1', 'at2']);
  });
});

describe('leaving the page (review of 7790336, point 7)', () => {
  const persisted = (type: string) => Object.defineProperty(new Event(type), 'persisted', { value: true });

  it('a reload or a closed tab ends the sign-in at Supabase, not only in memory', async () => {
    const page = new EventTarget();
    const stop = endSessionOnPageHide(page as unknown as Window);
    await signInWithPlatform('m@t.ai', 'pw');
    page.dispatchEvent(new Event('pagehide'));
    await vi.waitFor(() => expect(fake.signOut).toHaveBeenCalledWith('at1'));
    expect(currentSession()).toBeNull();
    stop();
  });

  it('hiding a signed-out page sends nothing', () => {
    const page = new EventTarget();
    const stop = endSessionOnPageHide(page as unknown as Window);
    page.dispatchEvent(new Event('pagehide'));
    expect(fake.signOut).not.toHaveBeenCalled();
    stop();
  });

  it('a page restored from the back-forward cache is told its session ended, so it shows sign-in', async () => {
    const page = new EventTarget();
    const expired = vi.fn();
    onSessionExpired(expired);
    const stop = endSessionOnPageHide(page as unknown as Window);
    await signInWithPlatform('m@t.ai', 'pw');
    page.dispatchEvent(persisted('pagehide'));
    page.dispatchEvent(persisted('pageshow'));
    expect(expired).toHaveBeenCalledTimes(1);
    stop();
    onSessionExpired(() => {});
  });
});
