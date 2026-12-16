/**
 * The one auth client for all five desk surfaces (ops, portal, admin, finance, reports).
 *
 * Until now every surface carried its own copy of this block (about 80 lines each, drifting apart by
 * a few lines), and none of them could really sign out: "sign out" forgot the tokens in the browser
 * and left the refresh token valid on the server. `signOut()` here calls POST /auth/logout first, so a
 * stolen or shared copy of the refresh token stops working the moment the person clicks Sign out.
 *
 * Two ways in. TRZ-335: the platform sign-in (signInWithPlatform), Supabase Auth with the person's Trizel
 * account, used whenever the build was given VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. The demo sign-in
 * (signIn: field_personas username + secret) stays for builds without them and works only against an API in
 * demo mode (TRZ-322). Either way the tokens live in memory for the tab's lifetime, never in localStorage,
 * so a page reload returns to sign-in on purpose.
 *
 * Each surface's own api.ts re-exports the names it used to define (ApiError, signIn, signOut,
 * currentSession, onSessionExpired, authedFetch), so no screen import changed.
 */
import { createPlatformAuth, platformAuthConfigFrom, type PlatformAuth, type PlatformTokens } from './platformAuth';

/** Who the desk is signed in as. `company` and `account_id` are set for a platform sign-in (TRZ-335). */
export interface DeskSession {
  persona: string;
  name: string;
  user_id: string;
  mode: 'demo' | 'platform';
  account_id?: string | null;
  company?: string | null;
}
/** One company the person holds an operations seat at, as the API lists them when it needs a choice. */
export interface Seat { account_id: string; company: string; role: string }

let accessToken: string | null = null;
let refreshToken: string | null = null;
let session: DeskSession | null = null;
let onExpire: (() => void) | null = null;
/**
 * TRZ-335 · a platform sign-in carries a Supabase token pair instead of the demo API's own, refreshes and signs
 * out at Supabase, and names its company to the API with `x-account-id` once the person has chosen one.
 */
let mode: 'demo' | 'platform' = 'demo';
let accountId: string | null = null;
let platformUserId = '';
/** Set between a correct password and the authenticator code, for an account that has an authenticator app. */
let pendingFactor: string | null = null;
/** The companies the API offered last time it asked for a choice, so the user menu can offer "Switch company". */
let knownSeats: Seat[] = [];
/**
 * Bumped by every sign-in and every sign-out. A token refresh remembers the generation it started in and
 * throws its result away if the generation has moved, so a refresh that was in flight when the person
 * signed out cannot write fresh tokens back into the tab afterwards (that would be a signed-out tab holding
 * a live session). Exported only for the unit test.
 */
let generation = 0;
export const sessionGeneration = () => generation;

const V = { 'x-contract-version': '2' };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = 'ApiError'; }
}

export async function signIn(username: string, password: string) {
  const r = await fetch('/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }),
  });
  if (!r.ok) {
    // A non-2xx here is not always a bad password. F1, 24-25 Aug walkthrough: a genuine 500 (this
    // demo-api process pointed at the wrong Postgres) rendered as "That username and password did
    // not match" - the wrong diagnosis to hand someone mid-demo. 401/403 really is the credential
    // check refusing; anything else is the server, not the person typing.
    if (r.status === 401 || r.status === 403) throw new ApiError('That username and password did not match.', r.status);
    throw new ApiError('Something went wrong on our end. Try again in a moment.', r.status);
  }
  const body = await r.json();
  generation++;
  clearPlatformState();
  accessToken = body.access_token;
  refreshToken = body.refresh_token;
  session = { persona: body.persona, name: body.name, user_id: body.user_id, mode: 'demo' };
  return session;
}

/* ── TRZ-335 · the platform sign-in (Supabase Auth, the same account as the Trizel web app) ─────────────── */

let platform: PlatformAuth | null | undefined;
function platformAuth(): PlatformAuth | null {
  if (platform === undefined) {
    const cfg = platformAuthConfigFrom(import.meta.env as unknown as Record<string, unknown>);
    platform = cfg ? createPlatformAuth(cfg) : null;
  }
  return platform;
}
/** Whether this build was given the platform's public sign-in values (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY). */
export const platformSignInAvailable = (): boolean => platformAuth() !== null;
/** The unit tests hand in a faked client. */
export function setPlatformAuthForTests(p: PlatformAuth | null) { platform = p; }

function clearPlatformState() {
  mode = 'demo'; accountId = null; platformUserId = ''; pendingFactor = null; knownSeats = [];
}

function adopt(t: PlatformTokens) {
  accessToken = t.accessToken; refreshToken = t.refreshToken; platformUserId = t.userId;
}

/**
 * Where a platform sign-in stands. `authenticator`: the password was right and the account has an authenticator
 * app, so the six-digit code is owed before anything else (the web app asks for it too). `choose_company`: the
 * person holds seats at more than one company and must say which this tab works for.
 */
export type PlatformStep =
  | { step: 'signed_in'; session: DeskSession }
  | { step: 'authenticator' }
  | { step: 'choose_company'; seats: Seat[] };

export async function signInWithPlatform(email: string, password: string): Promise<PlatformStep> {
  const p = platformAuth();
  if (!p) throw new ApiError('Platform sign-in is not configured for this desk.', 0);
  const t = await p.signInWithPassword(email.trim(), password);
  generation++;
  accessToken = null; refreshToken = null; session = null;
  clearPlatformState();
  mode = 'platform';
  adopt(t);
  if (t.verifiedFactorIds.length > 0 && t.aal !== 'aal2') {
    pendingFactor = t.verifiedFactorIds[0]!;
    return { step: 'authenticator' };
  }
  return resolveSeat();
}

export async function submitAuthenticatorCode(code: string): Promise<PlatformStep> {
  const p = platformAuth();
  if (!p || mode !== 'platform' || !accessToken || !pendingFactor) throw new ApiError('Sign in again.', 401);
  const started = generation;
  const t = await p.verifyTotp(accessToken, pendingFactor, code.replace(/\s+/g, ''));
  if (generation !== started) throw new ApiError('Sign in again.', 401);
  adopt(t);
  pendingFactor = null;
  return resolveSeat();
}

/** The company this tab works for, from the list the API offered. The API checks it is really one of the person's. */
export async function chooseCompany(id: string): Promise<PlatformStep> {
  if (mode !== 'platform' || !accessToken || pendingFactor) throw new ApiError('Sign in again.', 401);
  accountId = id;
  session = null;
  return resolveSeat();
}

/** The companies on offer, for "Switch company"; empty for a person with one seat. */
export const companiesOnOffer = (): Seat[] => (mode === 'platform' ? knownSeats : []);

/**
 * GET /auth/me, refreshing once if the access token has expired. "Switch company" calls this on a sign-in that may be
 * an hour old, and a bare 401 token_expired there is the ordinary case, not a refusal: without the refresh, a person
 * who left the tab open and then switched company was signed out (review of 7790336, point 2).
 */
async function fetchMe(): Promise<Response> {
  const first = await fetch('/auth/me', { headers: authHeaders() });
  if (first.status !== 401) return first;
  const body = (await first.clone().json().catch(() => ({}))) as Record<string, unknown>;
  if (body.error !== 'token_expired' || !(await refreshAccessToken())) return first;
  return fetch('/auth/me', { headers: authHeaders() });
}

/**
 * Ask the API who this token is (GET /auth/me). The API resolves the seat from the person's own memberships; this
 * only relays its answer. Any refusal ends the Supabase session too, so a person turned away holds no live token.
 */
async function resolveSeat(): Promise<PlatformStep> {
  const started = generation;
  let r: Response;
  try {
    r = await fetchMe();
  } catch {
    // Signed out (or in again) while this ran: that newer state is not ours to end.
    if (generation !== started) throw new ApiError('Sign in again.', 401);
    await signOut();
    throw new ApiError('The desk could not reach the server. Check your connection and sign in again.', 0);
  }
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (generation !== started) throw new ApiError('Sign in again.', 401);
  if (r.ok) {
    session = {
      persona: String(body.persona ?? ''), name: String(body.name ?? ''), user_id: platformUserId, mode: 'platform',
      account_id: accountId, company: typeof body.account_name === 'string' ? body.account_name : null,
    };
    return { step: 'signed_in', session };
  }
  if (r.status === 409 && body.error === 'account_selection_required' && Array.isArray(body.accounts)) {
    knownSeats = (body.accounts as Array<Record<string, unknown>>).map((a) => ({
      account_id: String(a.account_id), company: String(a.company), role: String(a.role ?? ''),
    }));
    accountId = null;
    return { step: 'choose_company', seats: knownSeats };
  }
  const message =
    body.error === 'no_domestic_seat' ? 'Your account has no operations seat on this platform. Ask your administrator to add you.'
    : body.error === 'account_not_available' ? 'You do not have a seat at that company.'
    : body.error === 'mfa_required' ? 'Your account uses an authenticator app. Sign in again and enter its code.'
    : r.status === 503 ? 'Sign-in cannot be checked right now. Try again shortly.'
    : 'The desk could not confirm your seat. Sign in again.';
  await signOut();
  throw new ApiError(message, r.status);
}

export const currentSession = () => session;

/**
 * Sign out for real. The local session is cleared FIRST and synchronously, so the screen is signed out
 * whatever the network does; then the server is told to revoke the refresh token and end the access
 * token. The returned promise always resolves (a failed revoke is reported as `false`, never thrown),
 * so a caller can `await` it before showing sign-in without a try/catch.
 */
export async function signOut(): Promise<boolean> {
  const rt = refreshToken, at = accessToken, wasPlatform = mode === 'platform';
  generation++;
  accessToken = null; refreshToken = null; session = null;
  clearPlatformState();
  if (!rt && !at) return true;
  if (wasPlatform) return platformSignOut(at, rt);
  try {
    const r = await fetch('/auth/logout', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(at ? { authorization: `Bearer ${at}` } : {}) },
      body: JSON.stringify({ refresh_token: rt }),
      keepalive: true,
    });
    return r.ok;
  } catch { return false; }
}

/**
 * TRZ-335 · end the sign-in at Supabase. Logout needs a live access token; if the one held has expired (a tab left
 * open), trade the refresh token for a fresh pair first and end that, so the refresh token is dead either way.
 */
async function platformSignOut(at: string | null, rt: string | null): Promise<boolean> {
  const p = platformAuth();
  if (!p) return false;
  if (at && (await p.signOut(at))) return true;
  if (!rt) return false;
  try {
    const fresh = await p.refresh(rt);
    return await p.signOut(fresh.accessToken);
  } catch {
    return false;      // the refresh token is already dead, which is what signing out wanted
  }
}

/**
 * End the sign-in when the page goes away (a reload, a closed tab, navigating off). The tokens live in memory only, so
 * after a reload nothing could revoke them, and the refresh token stayed valid at Supabase until it expired (review of
 * 7790336, point 7). `signOut` sends its revoke with `keepalive`, which the browser lets outlive the page. Returns the
 * function that removes the listeners. A page restored from the back-forward cache had its session ended when it was
 * hidden, so it is told the session expired and shows sign-in, rather than screens that fail with "Not signed in".
 */
export function endSessionOnPageHide(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
  let ended = false;
  const hide = () => { if (accessToken || refreshToken) { ended = true; void signOut(); } };
  const show = (e: Event) => { if (ended && (e as PageTransitionEvent).persisted) { ended = false; onExpire?.(); } };
  target.addEventListener('pagehide', hide);
  target.addEventListener('pageshow', show);
  return () => { target.removeEventListener('pagehide', hide); target.removeEventListener('pageshow', show); };
}

/** Called once, from the shell, when a session dies mid-tab and cannot be refreshed. */
export function onSessionExpired(cb: () => void) { onExpire = cb; }

export function authHeaders(): Record<string, string> {
  if (!accessToken) throw new ApiError('Not signed in.', 401);
  return {
    ...V, authorization: `Bearer ${accessToken}`, 'content-type': 'application/json',
    ...(mode === 'platform' && accountId ? { 'x-account-id': accountId } : {}),
  };
}

let refreshing: Promise<boolean> | null = null;
/** One in-flight refresh at a time; a caller that lands mid-refresh awaits that same attempt. */
function refreshAccessToken(): Promise<boolean> {
  if (!refreshToken) return Promise.resolve(false);
  if (!refreshing) refreshing = (async () => {
    const started = generation;
    try {
      if (mode === 'platform') {
        const p = platformAuth();
        if (!p) return false;
        const t = await p.refresh(refreshToken!);
        if (generation !== started) return false;    // signed out (or in again) while this was in flight: discard it
        adopt(t);
        return true;
      }
      const r = await fetch('/auth/refresh', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!r.ok) return false;
      const body = await r.json();
      if (generation !== started) return false;      // signed out (or in again) while this was in flight: discard it
      accessToken = body.access_token; refreshToken = body.refresh_token;
      session = { persona: body.persona, name: body.name, user_id: body.user_id, mode: 'demo' };
      return true;
    } catch { return false; }
    finally { refreshing = null; }
  })();
  return refreshing;
}

/**
 * Every authenticated call goes through here. A live demo puts real idle gaps between requests (a
 * form filled while someone asks a question, a screen left open) that easily outlast ACCESS_TTL_MS,
 * so a bare 401 on an expired-but-otherwise-good session is the ordinary case, not an edge one:
 * refresh once with the token /auth/login already handed us, retry, and only give up, clearing the
 * session and telling the shell, if the refresh itself is refused.
 */
export async function authedFetch(path: string, init?: RequestInit): Promise<Response> {
  const r = await fetch(path, { ...init, headers: authHeaders() });
  if (r.status === 401) {
    const body = await r.clone().json().catch(() => ({} as any));
    if (body.error === 'token_expired') {
      const started = generation;
      if (await refreshAccessToken()) return fetch(path, { ...init, headers: authHeaders() });
      // a person who signed out while the refresh ran has not "expired": do not clear a newer session or announce one
      if (generation === started) { accessToken = null; refreshToken = null; session = null; clearPlatformState(); generation++; onExpire?.(); }
    }
  }
  return r;
}

/* ── GET /auth/me · who the server says this seat is, and what it will let the seat do ───────── */

/**
 * The server's own answer, derived from the very sets the routes enforce. A `false` here means the
 * route would refuse; hiding the button is a courtesy and the route still decides. When the answer has
 * not arrived (or failed), screens must behave as before and show the button: a missing answer is not
 * a refusal.
 */
export interface Me {
  name: string;
  persona: string;
  /** The role in the client's own words ("Broekman Management"), never the raw role key. */
  role_display: string;
  /** The tenant this seat works in. */
  account_name: string | null;
  permission_count: number;
  /** ISO instant of this sign-in (not of the last token refresh). */
  signed_in_at: string;
  can: {
    read_reports: boolean;
    rebuild_projection: boolean;
    ops_commands: boolean;
    finance_desk: boolean;
    invoice_write: boolean;
    record_receipts: boolean;
  };
  /** The ops command types this seat's role may run, e.g. 'AssignMAWB'. */
  ops_command_types: string[];
  /**
   * Tenant display switches. `receivables` is false for a company that keeps receivables in its own system
   * (Broekman: CargoWise One): the desks then hide receipts, ageing and balances. A DISPLAY decision, not a
   * permission: the receipts routes still exist and the server still decides who may call them.
   */
  features: { receivables: boolean };
}

export async function getMe(): Promise<Me> {
  const r = await authedFetch('/auth/me');
  if (!r.ok) throw new ApiError('Your account details could not be loaded.', r.status);
  return r.json() as Promise<Me>;
}
