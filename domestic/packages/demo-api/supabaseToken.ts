/**
 * TRZ-334 · ADR-018 D5 and Amendment 1 §5 · verify a Supabase Auth access token, so "the caller's identity comes
 * from the token". Node's own crypto, no dependency.
 *
 * Two ways a project signs its tokens, both accepted:
 *   - HS256 with the project's JWT secret (SUPABASE_JWT_SECRET; the local CLI and older projects);
 *   - ES256 or RS256 with an asymmetric signing key, published at <SUPABASE_URL>/auth/v1/.well-known/jwks.json
 *     (newer projects). The key set is fetched once, cached, and fetched again when a token names a key id it
 *     does not hold, so a rotated key is picked up without a restart. That forced fetch happens at most once per
 *     JWKS_REFETCH_COOLDOWN_MS, and fetches running at the same time are one fetch, so a stream of tokens with made-up
 *     key ids cannot turn this server into a load generator against the project. A fetch that fails keeps the last
 *     good keys in service (and is not retried until the cooldown has passed), but only up to JWKS_MAX_STALE_MS after
 *     the last good fetch: past that the cached set is dropped and verification fails closed until a fetch succeeds.
 *     With no usable key set, a request is refused with JwksUnavailableError (the server answers 503 with a fixed
 *     message; the detail, URL included, goes to the server log only). One key in a set that cannot be used is
 *     skipped and reported, so it cannot stop the rest of the set from being picked up. The intervals run on a
 *     monotonic clock, so a wall-clock step cannot stretch or shorten them.
 *
 * What is checked, and refused otherwise: three segments; an algorithm from the list above (never "none", never
 * an HMAC token verified with a public key); the signature; exp (with 30 s leeway) and nbf; aud includes
 * "authenticated"; role is "authenticated"; sub is a UUID; and, when SUPABASE_URL is configured, iss is that
 * project's auth URL, so a token from another project is refused even if a key matched.
 */
import { createHmac, createPublicKey, timingSafeEqual, verify as cryptoVerify, type KeyObject } from 'node:crypto';
import { performance } from 'node:perf_hooks';

export type TokenClaims = {
  sub: string;
  role: string;
  aud: string | string[];
  exp: number;
  iss?: string;
  email?: string;
  aal?: string;
  session_id?: string;
  user_metadata?: { name?: string; full_name?: string } & Record<string, unknown>;
  [k: string]: unknown;
};

export class TokenError extends Error {
  constructor(public readonly code: 'invalid_token' | 'token_expired', reason: string) {
    super(reason);
    this.name = 'TokenError';
  }
}

/**
 * No usable signing key set: the project's key set could not be fetched and none is cached (or the cached one is past
 * its maximum stale age). Not the caller's fault, so not a 401. The message is fixed; `detail` is for the server log.
 */
export class JwksUnavailableError extends Error {
  constructor(public readonly detail: string) {
    super('the signing keys are unavailable');
    this.name = 'JwksUnavailableError';
  }
}

export type TokenVerifierConfig = {
  /** HS256 secret. */
  jwtSecret?: string | undefined;
  /** The project URL, e.g. https://abc.supabase.co. Enables the JWKS path and the issuer check. */
  supabaseUrl?: string | undefined;
  /** Injected for tests; defaults to global fetch. */
  fetchJwks?: (url: string) => Promise<{ keys: JsonWebKey[] }>;
  /** Injected for tests; seconds since the epoch. */
  now?: () => number;
  /** Injected for tests; a monotonic clock in milliseconds (default performance.now), for the TTL, cooldown and stale age. */
  clockMs?: () => number;
  /** How long after the last good fetch a cached key set may still be used while fetches fail. Default JWKS_MAX_STALE_MS. */
  maxStaleMs?: number;
  /** Told when a fetch fails and stale keys stay in service, when a stale set is dropped, and when one key is skipped. */
  onJwksError?: (error: unknown) => void;
};

const LEEWAY_S = 30;
const JWKS_TTL_MS = 10 * 60_000;
/** The least time between two forced fetches (unknown key id), and between a failed fetch and the next try. */
export const JWKS_REFETCH_COOLDOWN_MS = 30_000;
/** The longest a cached key set is used after its last good fetch while fetches keep failing. */
export const JWKS_MAX_STALE_MS = 6 * 60 * 60_000;
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Three base64url segments: worth trying as a Supabase token (a demo token never has this shape). */
export const looksLikeJwt = (token: string): boolean => /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token);

const b64url = (s: string): Buffer => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const decodeJson = (s: string): any => {
  let v: unknown;
  try { v = JSON.parse(b64url(s).toString('utf8')); } catch { throw new TokenError('invalid_token', 'a token segment is not JSON'); }
  // `null`, a number, a string or an array is valid JSON but not a JWT header or payload; reading a field off it
  // would throw a TypeError, which the server answers with 500 instead of 401.
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new TokenError('invalid_token', 'a token segment is not a JSON object');
  return v;
};

export function createTokenVerifier(cfg: TokenVerifierConfig) {
  const issuer = cfg.supabaseUrl ? `${cfg.supabaseUrl.replace(/\/+$/, '')}/auth/v1` : null;
  const jwksUrl = issuer ? `${issuer}/.well-known/jwks.json` : null;
  const fetchJwks = cfg.fetchJwks ?? (async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`JWKS ${url} answered ${r.status}`);
    return (await r.json()) as { keys: JsonWebKey[] };
  });
  const now = cfg.now ?? (() => Math.floor(Date.now() / 1000));
  const clockMs = cfg.clockMs ?? (() => performance.now());
  const maxStaleMs = cfg.maxStaleMs ?? JWKS_MAX_STALE_MS;
  let keys = new Map<string, { key: KeyObject; alg: string }>();
  /** A key set has been fetched at least once. Not `keys.size`: a project may publish an empty set, and that is a set. */
  let loaded = false;
  let fetchedAt = 0;
  let lastForcedAt = -Infinity;
  let lastFailedAt = -Infinity;
  /** The fetch in flight, if any: every caller that needs the key set while it runs waits on this one. */
  let inflight: Promise<void> | null = null;

  /**
   * Fetch the key set once, shared by every concurrent caller. On failure the last good keys stay; with none ever
   * loaded the failure is thrown (the request fails, as it would have before any key was known).
   */
  function refresh(): Promise<void> {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const set = await fetchJwks(jwksUrl!);
        if (!set || !Array.isArray(set.keys)) throw new Error('the key set has no keys array');
        const next = new Map<string, { key: KeyObject; alg: string }>();
        // Each key on its own: one that cannot be used is skipped and reported, and the rest of the set still lands.
        for (const jwk of set.keys) {
          const kid = (jwk as any)?.kid as string | undefined;
          try {
            const kty = (jwk as any)?.kty as string | undefined;
            const alg = (jwk as any)?.alg as string | undefined ?? (kty === 'EC' ? 'ES256' : kty === 'RSA' ? 'RS256' : '');
            if (typeof kid !== 'string' || !kid) throw new Error('it has no key id');
            if (alg !== 'ES256' && alg !== 'RS256') throw new Error(`algorithm ${String(alg)} is not accepted`);
            if (alg === 'ES256' && (kty !== 'EC' || (jwk as any).crv !== 'P-256')) throw new Error('ES256 needs an EC P-256 key');
            if (alg === 'RS256' && kty !== 'RSA') throw new Error('RS256 needs an RSA key');
            next.set(kid, { key: createPublicKey({ key: jwk, format: 'jwk' }), alg });
          } catch (e) {
            cfg.onJwksError?.(new Error(`signing key ${kid ?? '(no id)'} skipped: ${reason(e)}`));
          }
        }
        keys = next;
        loaded = true;
        fetchedAt = clockMs();
      } catch (e) {
        lastFailedAt = clockMs();
        if (!loaded) throw new JwksUnavailableError(`key set fetch from ${jwksUrl} failed and no usable key set is cached: ${reason(e)}`);
        cfg.onJwksError?.(new Error(`key set fetch failed, the last good keys stay in service: ${reason(e)}`));
      }
    })().finally(() => { inflight = null; });
    return inflight;
  }

  /** The cached set while it is fresh; after the TTL, one fetch, but not again within the cooldown of a failure. */
  async function loadKeys(): Promise<void> {
    if (!jwksUrl) return;
    const t = clockMs();
    if (loaded && t - fetchedAt >= maxStaleMs) {
      // Stale for too long: stop trusting it. Verification fails closed until a fetch succeeds.
      keys = new Map(); loaded = false;
      cfg.onJwksError?.(new Error(`the cached key set is ${Math.round((t - fetchedAt) / 60_000)} min old, past the ${Math.round(maxStaleMs / 60_000)} min limit, and was dropped`));
    }
    if (loaded && t - fetchedAt < JWKS_TTL_MS) return;   // fresh: a forced fetch in flight does not hold this up
    if (inflight) return inflight;
    if (t - lastFailedAt < JWKS_REFETCH_COOLDOWN_MS) {
      if (loaded) return;   // stale keys until the cooldown passes
      throw new JwksUnavailableError(`key set ${jwksUrl} unavailable, last fetch failed ${Math.round((t - lastFailedAt) / 1000)} s ago`);
    }
    await refresh();
  }

  async function publicKeyFor(kid: string, alg: string): Promise<KeyObject> {
    await loadKeys();
    let k = keys.get(kid);
    if (!k) {
      // A rotated key: fetch again, unless a fetch is already running (wait for that one) or one was forced inside
      // the cooldown (refuse without fetching).
      if (inflight) await inflight;
      else if (clockMs() - lastForcedAt >= JWKS_REFETCH_COOLDOWN_MS) { lastForcedAt = clockMs(); await refresh(); }
      k = keys.get(kid);
    }
    if (!k) throw new TokenError('invalid_token', `no signing key with id ${kid}`);
    if (k.alg !== alg) throw new TokenError('invalid_token', `key ${kid} is ${k.alg}, the token says ${alg}`);
    return k.key;
  }

  return {
    /** The project can verify tokens at all (a secret or a project URL is configured). */
    enabled: Boolean(cfg.jwtSecret || cfg.supabaseUrl),

    async verify(token: string): Promise<TokenClaims> {
      if (!looksLikeJwt(token)) throw new TokenError('invalid_token', 'not a JWT');
      const [h, p, s] = token.split('.') as [string, string, string];
      const header = decodeJson(h);
      const signed = Buffer.from(`${h}.${p}`);
      const sig = b64url(s);

      if (header.alg === 'HS256') {
        if (!cfg.jwtSecret) throw new TokenError('invalid_token', 'HS256 token, but no JWT secret is configured');
        const expected = createHmac('sha256', cfg.jwtSecret).update(signed).digest();
        if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) throw new TokenError('invalid_token', 'bad signature');
      } else if (header.alg === 'ES256' || header.alg === 'RS256') {
        if (!jwksUrl) throw new TokenError('invalid_token', `${header.alg} token, but no SUPABASE_URL is configured for its keys`);
        if (typeof header.kid !== 'string') throw new TokenError('invalid_token', 'asymmetric token without a key id');
        const key = await publicKeyFor(header.kid, header.alg);
        const ok = header.alg === 'ES256'
          ? cryptoVerify('sha256', signed, { key, dsaEncoding: 'ieee-p1363' }, sig)
          : cryptoVerify('sha256', signed, key, sig);
        if (!ok) throw new TokenError('invalid_token', 'bad signature');
      } else {
        throw new TokenError('invalid_token', `algorithm ${String(header.alg)} is not accepted`);
      }

      const c = decodeJson(p) as TokenClaims;
      const t = now();
      if (typeof c.exp !== 'number') throw new TokenError('invalid_token', 'no exp');
      if (t > c.exp + LEEWAY_S) throw new TokenError('token_expired', 'expired');
      if (typeof c.nbf === 'number' && t + LEEWAY_S < (c.nbf as number)) throw new TokenError('invalid_token', 'not yet valid');
      const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
      if (!aud.includes('authenticated')) throw new TokenError('invalid_token', 'audience is not authenticated');
      if (c.role !== 'authenticated') throw new TokenError('invalid_token', `role is ${String(c.role)}, not authenticated`);
      if (typeof c.sub !== 'string' || !UUID.test(c.sub)) throw new TokenError('invalid_token', 'sub is not a user id');
      if (issuer && c.iss !== issuer) throw new TokenError('invalid_token', 'issued by another project');
      return c;
    },
  };
}

export type TokenVerifier = ReturnType<typeof createTokenVerifier>;
