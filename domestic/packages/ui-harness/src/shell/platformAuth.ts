/**
 * TRZ-335 · the platform sign-in for the desks: Supabase Auth, the same accounts, passwords and authenticator apps
 * as the Trizel web app, spoken to directly over its REST API (no SDK, so the desks keep no copy of the session in
 * localStorage: the tokens stay in memory, as the demo tokens always did).
 *
 * This module only talks to Supabase. Which company and which persona a signed-in person works as is decided by
 * the domestic API from their own memberships (TRZ-334, `GET /auth/me`, `x-account-id`), never here.
 *
 * Configured by two public values Vite bakes in at build time: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. The
 * anon key is public by design (it is in every browser that opens the web app); RLS and the API decide what a
 * token may do. Without both, the desk keeps the demo sign-in it had before; a production build refuses to be made
 * that way (vite.ops.config.ts, src/shell/deskBuild.ts), so only a deliberate `--mode demo` bundle has it.
 */

export interface PlatformAuthConfig {
  /** The Supabase project URL, e.g. https://xyz.supabase.co (no trailing slash). */
  url: string;
  anonKey: string;
}

export interface PlatformTokens {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string | null;
  /** Verified authenticator factors. If there is one and the token is aal1, the second step is still owed. */
  verifiedFactorIds: string[];
  /** The assurance level the access token carries ('aal1' after a password, 'aal2' after the authenticator code). */
  aal: string;
}

export class PlatformAuthError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
    this.name = 'PlatformAuthError';
  }
}

/** The two public build-time values, or null when this build has no platform sign-in. */
export function platformAuthConfigFrom(env: Record<string, unknown>): PlatformAuthConfig | null {
  const url = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim().replace(/\/+$/, '') : '';
  const anonKey = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : '';
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

/** Reads `aal` from a token's payload for display decisions only. The API verifies the signature; this does not. */
export function aalOf(accessToken: string): string {
  try {
    const part = accessToken.split('.')[1] ?? '';
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
    const aal = (JSON.parse(json) as { aal?: unknown }).aal;
    return typeof aal === 'string' ? aal : 'aal1';
  } catch {
    return 'aal1';
  }
}

/** Plain words for what Supabase said, so a person is never shown "invalid_grant". */
function refusal(status: number, body: Record<string, unknown>): PlatformAuthError {
  const code = String(body.error_code ?? body.code ?? body.error ?? 'unknown');
  const said = String(body.error_description ?? body.msg ?? body.message ?? '').toLowerCase();
  if (status === 429 || code === 'over_request_rate_limit') {
    return new PlatformAuthError('Too many attempts. Wait a minute and try again.', status, code);
  }
  if (code === 'email_not_confirmed' || said.includes('email not confirmed')) {
    return new PlatformAuthError('Confirm your email address first, using the link we sent you.', status, code);
  }
  if (code === 'mfa_verification_failed' || said.includes('invalid totp') || said.includes('invalid mfa')) {
    return new PlatformAuthError('That code did not match. Check your authenticator app and try again.', status, code);
  }
  if (code === 'mfa_challenge_expired' || said.includes('expired')) {
    return new PlatformAuthError('That code has expired. Enter the one your app shows now.', status, code);
  }
  if (status === 400 || status === 401 || status === 403 || code === 'invalid_credentials' || code === 'invalid_grant') {
    return new PlatformAuthError('That email and password did not match.', status, code);
  }
  return new PlatformAuthError('The sign-in service had a problem. Try again in a moment.', status, code);
}

type Fetch = typeof fetch;

export function createPlatformAuth(cfg: PlatformAuthConfig, fetchImpl: Fetch = (...a) => fetch(...a)) {
  const base = `${cfg.url}/auth/v1`;
  const headers = (accessToken?: string): Record<string, string> => ({
    apikey: cfg.anonKey,
    'content-type': 'application/json',
    ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
  });

  async function call(path: string, init: RequestInit): Promise<Record<string, unknown>> {
    let r: Response;
    try {
      r = await fetchImpl(`${base}${path}`, init);
    } catch {
      throw new PlatformAuthError('The sign-in service could not be reached. Check your connection and try again.', 0, 'network');
    }
    const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw refusal(r.status, body);
    return body;
  }

  function tokensFrom(body: Record<string, unknown>): PlatformTokens {
    const user = (body.user ?? {}) as { id?: unknown; email?: unknown; factors?: unknown };
    const factors = Array.isArray(user.factors) ? (user.factors as Array<{ id?: unknown; status?: unknown; factor_type?: unknown }>) : [];
    const accessToken = String(body.access_token ?? '');
    const refreshToken = String(body.refresh_token ?? '');
    if (!accessToken || !refreshToken || typeof user.id !== 'string') {
      throw new PlatformAuthError('The sign-in service had a problem. Try again in a moment.', 502, 'malformed');
    }
    return {
      accessToken,
      refreshToken,
      userId: user.id,
      email: typeof user.email === 'string' ? user.email : null,
      verifiedFactorIds: factors
        .filter((f) => f.status === 'verified' && f.factor_type === 'totp' && typeof f.id === 'string')
        .map((f) => f.id as string),
      aal: aalOf(accessToken),
    };
  }

  return {
    /** Email and password, exactly as the web app's sign-in page. */
    async signInWithPassword(email: string, password: string): Promise<PlatformTokens> {
      return tokensFrom(await call('/token?grant_type=password', {
        method: 'POST', headers: headers(), body: JSON.stringify({ email, password }),
      }));
    },

    /** Trade the refresh token for a fresh pair. Supabase rotates refresh tokens: the old one stops working. */
    async refresh(refreshToken: string): Promise<PlatformTokens> {
      return tokensFrom(await call('/token?grant_type=refresh_token', {
        method: 'POST', headers: headers(), body: JSON.stringify({ refresh_token: refreshToken }),
      }));
    },

    /**
     * The second step for an account with an authenticator app: a challenge, then the six-digit code. The answer is
     * a new token pair at aal2, the same level the web app demands before it lets such an account in.
     */
    async verifyTotp(accessToken: string, factorId: string, code: string): Promise<PlatformTokens> {
      const id = encodeURIComponent(factorId);
      const challenge = await call(`/factors/${id}/challenge`, { method: 'POST', headers: headers(accessToken), body: '{}' });
      return tokensFrom(await call(`/factors/${id}/verify`, {
        method: 'POST', headers: headers(accessToken),
        body: JSON.stringify({ challenge_id: String(challenge.id ?? ''), code }),
      }));
    },

    /**
     * End this session at Supabase (scope=local: this sign-in only, not the person's other devices). After it, the
     * refresh token is dead; the access token still verifies until it expires, as every JWT does, which is why the
     * desk forgets it first. Returns false, never throws, so sign-out always completes on screen.
     */
    async signOut(accessToken: string): Promise<boolean> {
      try {
        const r = await fetchImpl(`${base}/logout?scope=local`, { method: 'POST', headers: headers(accessToken), keepalive: true });
        return r.ok;
      } catch {
        return false;
      }
    },
  };
}

export type PlatformAuth = ReturnType<typeof createPlatformAuth>;
