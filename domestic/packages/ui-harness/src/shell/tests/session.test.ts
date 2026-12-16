/**
 * The shared auth client (src/shell/session.ts), with fetch faked: no browser, no API.
 *
 * Pins the client half of "sign out really ends the session": a token refresh that is still in flight when the
 * person signs out must not write its fresh tokens back into the tab. Without the generation counter the
 * refresh resumed after signOut() had cleared everything and restored a live session in a signed-out tab.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { authHeaders, authedFetch, currentSession, onSessionExpired, sessionGeneration, signIn, signOut } from '../session';

type Call = { url: string; body: any };
let calls: Call[];
let refreshGate: { resolve: (v: Response) => void } | null;

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const tokens = (n: number) => ({ access_token: `at${n}`, refresh_token: `rt${n}`, persona: 'finance', name: 'Meena R', user_id: 'u1' });

beforeEach(() => {
  calls = []; refreshGate = null;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, body });
    if (url === '/auth/login') return json(200, tokens(1));
    if (url === '/auth/logout') return json(200, { ok: true });
    if (url === '/auth/refresh') return new Promise<Response>((resolve) => { refreshGate = { resolve }; });   // held open by the test
    return json(401, { error: 'token_expired' });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('session · sign out while a refresh is in flight', () => {
  it('discards the refresh result: the tab stays signed out and no "session expired" is announced', async () => {
    const expired = vi.fn();
    onSessionExpired(expired);
    await signIn('meena', 'invoice');
    expect(currentSession()?.name).toBe('Meena R');

    const pending = authedFetch('/fin/invoices');                       // 401 token_expired, so it starts a refresh
    await vi.waitFor(() => expect(refreshGate).not.toBeNull());          // the refresh is now in flight
    const before = sessionGeneration();
    const out = signOut();                                               // the person signs out right now
    expect(sessionGeneration()).toBeGreaterThan(before);
    expect(currentSession(), 'cleared synchronously, whatever the network does').toBeNull();

    refreshGate!.resolve(json(200, tokens(2)));                          // ...and only then does the refresh come back with fresh tokens
    await out;
    const res = await pending;

    expect(res.status, 'the caller gets the 401 it started with, not a retry on a resurrected session').toBe(401);
    expect(currentSession()).toBeNull();
    expect(() => authHeaders(), 'no access token was written back').toThrow(/Not signed in/);
    expect(expired, 'signing out is not an expiry').not.toHaveBeenCalled();
    expect(calls.some((c) => c.url === '/auth/logout' && c.body?.refresh_token === 'rt1')).toBe(true);
  });

  it('a refresh that is NOT overtaken still works, and a sign-in starts a new generation', async () => {
    await signIn('meena', 'invoice');
    const g1 = sessionGeneration();
    const pending = authedFetch('/fin/invoices');
    await vi.waitFor(() => expect(refreshGate).not.toBeNull());
    refreshGate!.resolve(json(200, tokens(2)));
    await pending;                                                       // retried with the refreshed token
    expect(authHeaders().authorization).toBe('Bearer at2');
    expect(sessionGeneration(), 'a successful refresh is not a new session').toBe(g1);
    await signIn('meena', 'invoice');
    expect(sessionGeneration()).toBeGreaterThan(g1);
  });
});
