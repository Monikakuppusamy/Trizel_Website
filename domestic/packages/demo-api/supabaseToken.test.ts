/**
 * TRZ-334 · the Supabase Auth token check (supabaseToken.ts). Pure: tokens are minted here with Node's crypto, and
 * the asymmetric key set is injected, so nothing touches a network or a database.
 */
import { describe, it, expect, vi } from 'vitest';
import { createHmac, generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { createTokenVerifier, JWKS_MAX_STALE_MS, JWKS_REFETCH_COOLDOWN_MS, JwksUnavailableError, looksLikeJwt, TokenError } from './supabaseToken';

const SECRET = 'test-secret-at-least-32-characters-long!!';
const URL_ = 'https://proj.supabase.test';
const ISS = `${URL_}/auth/v1`;
const NOW = 1_800_000_000;
const USER = '11111111-2222-4333-8444-555555555555';

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const claims = (over: Record<string, unknown> = {}) => ({
  sub: USER, role: 'authenticated', aud: 'authenticated', exp: NOW + 3600, iat: NOW, iss: ISS, aal: 'aal1', email: 'a@b.test', ...over,
});
function hs256(payload: object, secret = SECRET, header: object = { alg: 'HS256', typ: 'JWT' }) {
  const data = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  return `${data}.${b64url(createHmac('sha256', secret).update(data).digest())}`;
}
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const ecJwk = { ...(ec.publicKey.export({ format: 'jwk' }) as object), kid: 'key-1', alg: 'ES256', use: 'sig' };
function es256(payload: object, kid = 'key-1', key = ec.privateKey) {
  const data = `${b64url(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid }))}.${b64url(JSON.stringify(payload))}`;
  return `${data}.${b64url(cryptoSign('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' }))}`;
}

const hsVerifier = () => createTokenVerifier({ jwtSecret: SECRET, now: () => NOW });
const refused = async (p: Promise<unknown>, code: 'invalid_token' | 'token_expired') => {
  const e = await p.then(() => null, (err) => err);
  expect(e, 'the token is refused').toBeInstanceOf(TokenError);
  expect((e as TokenError).code).toBe(code);
};

describe('TRZ-334 · verifying a Supabase Auth access token', () => {
  it('accepts a well-formed HS256 token and returns its claims', async () => {
    const c = await hsVerifier().verify(hs256(claims()));
    expect(c.sub).toBe(USER);
    expect(c.aal).toBe('aal1');
  });

  it('refuses a bad signature, a token signed with another secret, and a tampered payload', async () => {
    await refused(hsVerifier().verify(hs256(claims(), 'another-secret-at-least-32-characters!!')), 'invalid_token');
    const [h, , s] = hs256(claims()).split('.');
    await refused(hsVerifier().verify(`${h}.${b64url(JSON.stringify(claims({ sub: '99999999-2222-4333-8444-555555555555' })))}.${s}`), 'invalid_token');
  });

  it('refuses alg none and an algorithm it does not accept', async () => {
    const none = `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify(claims()))}.`;
    expect(looksLikeJwt(none)).toBe(false);
    await refused(hsVerifier().verify(none), 'invalid_token');
    await refused(hsVerifier().verify(hs256(claims(), SECRET, { alg: 'HS512' })), 'invalid_token');
  });

  it('says token_expired for an expired token (beyond 30 s of leeway), and accepts one inside the leeway', async () => {
    await refused(hsVerifier().verify(hs256(claims({ exp: NOW - 31 }))), 'token_expired');
    await expect(hsVerifier().verify(hs256(claims({ exp: NOW - 10 })))).resolves.toBeTruthy();
  });

  it('refuses a token that is not for a signed-in user: wrong audience, the anon or service role, a sub that is not a user id', async () => {
    await refused(hsVerifier().verify(hs256(claims({ aud: 'other' }))), 'invalid_token');
    await refused(hsVerifier().verify(hs256(claims({ role: 'service_role' }))), 'invalid_token');
    await refused(hsVerifier().verify(hs256(claims({ role: 'anon' }))), 'invalid_token');
    await refused(hsVerifier().verify(hs256(claims({ sub: 'not-a-uuid' }))), 'invalid_token');
    await refused(hsVerifier().verify(hs256(claims({ nbf: NOW + 3600 }))), 'invalid_token');
  });

  it('with a project URL, refuses a token issued by another project', async () => {
    const v = createTokenVerifier({ jwtSecret: SECRET, supabaseUrl: URL_, now: () => NOW });
    await expect(v.verify(hs256(claims()))).resolves.toBeTruthy();
    await refused(v.verify(hs256(claims({ iss: 'https://other.supabase.test/auth/v1' }))), 'invalid_token');
  });

  it('accepts an ES256 token from the published key set, and refuses one signed by a key that is not in it', async () => {
    let fetches = 0;
    const v = createTokenVerifier({ supabaseUrl: URL_, now: () => NOW, fetchJwks: async () => { fetches += 1; return { keys: [ecJwk as JsonWebKey] }; } });
    expect((await v.verify(es256(claims()))).sub).toBe(USER);
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    await refused(v.verify(es256(claims(), 'key-1', other.privateKey)), 'invalid_token');
    await refused(v.verify(es256(claims(), 'unknown-kid')), 'invalid_token');
    expect(fetches, 'an unknown key id fetches the set again once (key rotation)').toBe(2);
  });

  it('refuses an HS256 token when only asymmetric keys are configured, so a public key is never used as an HMAC secret', async () => {
    const v = createTokenVerifier({ supabaseUrl: URL_, now: () => NOW, fetchJwks: async () => ({ keys: [ecJwk as JsonWebKey] }) });
    await refused(v.verify(hs256(claims())), 'invalid_token');
  });

  it('is disabled when neither a secret nor a project URL is configured', () => {
    expect(createTokenVerifier({}).enabled).toBe(false);
    expect(createTokenVerifier({ jwtSecret: SECRET }).enabled).toBe(true);
  });
});

describe('TRZ-334 · the key set: one forced fetch per cooldown, merged fetches, and stale keys when the fetch fails', () => {
  /** A verifier on a clock the test moves, whose key set fetch the test controls and counts. */
  function rig(fetchImpl?: () => Promise<{ keys: JsonWebKey[] }>) {
    const state = { clock: 1_000_000, fetches: 0, errors: 0 };
    const v = createTokenVerifier({
      supabaseUrl: URL_, now: () => NOW, clockMs: () => state.clock,
      fetchJwks: async () => { state.fetches += 1; return fetchImpl ? fetchImpl() : { keys: [ecJwk as JsonWebKey] }; },
      onJwksError: () => { state.errors += 1; },
    });
    return { v, state };
  }

  it('many tokens with unknown key ids cause ONE forced fetch per cooldown, each refused 401 invalid_token', async () => {
    const { v, state } = rig();
    await v.verify(es256(claims()));
    expect(state.fetches, 'the first token loads the set').toBe(1);
    for (let i = 0; i < 25; i++) await refused(v.verify(es256(claims(), `made-up-${i}`)), 'invalid_token');
    expect(state.fetches, 'one forced fetch for twenty-five unknown key ids').toBe(2);
    state.clock += JWKS_REFETCH_COOLDOWN_MS - 1;
    await refused(v.verify(es256(claims(), 'made-up-again')), 'invalid_token');
    expect(state.fetches, 'still inside the cooldown').toBe(2);
    state.clock += 1;
    await refused(v.verify(es256(claims(), 'made-up-after')), 'invalid_token');
    expect(state.fetches, 'the cooldown has passed: one more').toBe(3);
    expect(JWKS_REFETCH_COOLDOWN_MS).toBeGreaterThanOrEqual(30_000);
    expect(JWKS_REFETCH_COOLDOWN_MS).toBeLessThanOrEqual(60_000);
  });

  it('merges concurrent fetches into one, cold and forced', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const { v, state } = rig(async () => { await gate; return { keys: [ecJwk as JsonWebKey] }; });
    const cold = Array.from({ length: 10 }, () => v.verify(es256(claims())));
    release();
    const out = await Promise.all(cold);
    expect(out.every((c) => c.sub === USER)).toBe(true);
    expect(state.fetches, 'ten concurrent first tokens, one fetch').toBe(1);

    const unknown = await Promise.all(Array.from({ length: 10 }, (_, i) => v.verify(es256(claims(), `rotated-${i}`)).then(() => null, (e) => e)));
    expect(unknown.every((e) => e instanceof TokenError && e.code === 'invalid_token')).toBe(true);
    expect(state.fetches, 'ten concurrent unknown key ids, one forced fetch').toBe(2);
  });

  it('keeps serving the last good keys when a fetch fails, and does not retry inside the cooldown', async () => {
    let up = true;
    const { v, state } = rig(async () => { if (!up) throw new Error('JWKS answered 503'); return { keys: [ecJwk as JsonWebKey] }; });
    await v.verify(es256(claims()));
    up = false;
    state.clock += 11 * 60_000;   // past the ten minute TTL
    expect((await v.verify(es256(claims()))).sub, 'stale key, still verified').toBe(USER);
    expect(state.fetches).toBe(2);
    expect(state.errors, 'the failure is reported').toBe(1);
    await v.verify(es256(claims()));
    expect(state.fetches, 'no retry inside the cooldown of a failure').toBe(2);
    await refused(v.verify(es256(claims(), 'unknown-while-down')), 'invalid_token');
    await refused(v.verify(es256(claims(), 'unknown-while-down-2')), 'invalid_token');
    expect(state.fetches, 'the forced fetch also fails once, and is not repeated').toBe(3);
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    await refused(v.verify(es256(claims(), 'key-1', other.privateKey)), 'invalid_token');
    up = true;
    state.clock += JWKS_REFETCH_COOLDOWN_MS;
    await v.verify(es256(claims()));
    expect(state.fetches, 'after the cooldown it tries again').toBe(4);
  });

  it('with no keys ever loaded, a failed fetch fails the request rather than passing it, and is not retried at once', async () => {
    const { v, state } = rig(async () => { throw new Error('JWKS answered 503'); });
    const e = await v.verify(es256(claims())).then(() => null, (err) => err);
    expect(e).toBeInstanceOf(JwksUnavailableError);
    expect(e).not.toBeInstanceOf(TokenError);
    expect((e as Error).message, 'a fixed message, no URL').toBe('the signing keys are unavailable');
    expect((e as JwksUnavailableError).detail, 'the detail is for the log').toContain(URL_);
    const again = await v.verify(es256(claims())).then(() => null, (err) => err);
    expect(again).toBeInstanceOf(JwksUnavailableError);
    expect((again as Error).message).not.toContain(URL_);
    expect(state.fetches).toBe(1);
  });

  it('refuses a header or payload that is valid JSON but not an object (null, a number, an array) with invalid_token', async () => {
    const payload = b64url(JSON.stringify(claims()));
    for (const bad of ['null', '0', '"x"', '[]']) {
      await refused(hsVerifier().verify(`${b64url(bad)}.${payload}.${b64url('sig')}`), 'invalid_token');
    }
    const data = `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url('null')}`;
    await refused(hsVerifier().verify(`${data}.${b64url(createHmac('sha256', SECRET).update(data).digest())}`), 'invalid_token');
  });
});

describe('TRZ-334 · the key set: a bound on stale keys, one bad key skipped, a monotonic clock', () => {
  const ec2 = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const ec2Jwk = { ...(ec2.publicKey.export({ format: 'jwk' }) as object), kid: 'key-2', alg: 'ES256', use: 'sig' };

  it('drops a stale set once it is older than the maximum stale age, and fails closed until a fetch succeeds', async () => {
    let up = true;
    const state = { clock: 5_000, fetches: 0, errors: [] as string[] };
    const v = createTokenVerifier({
      supabaseUrl: URL_, now: () => NOW, clockMs: () => state.clock,
      fetchJwks: async () => { state.fetches += 1; if (!up) throw new Error('JWKS answered 503'); return { keys: [ecJwk as JsonWebKey] }; },
      onJwksError: (e) => { state.errors.push((e as Error).message); },
    });
    await v.verify(es256(claims()));
    up = false;
    state.clock += JWKS_MAX_STALE_MS - 1;
    expect((await v.verify(es256(claims()))).sub, 'one millisecond inside the bound, the stale key still verifies').toBe(USER);
    state.clock += 1;
    const e = await v.verify(es256(claims())).then(() => null, (err) => err);
    expect(e, 'past the bound the set is dropped').toBeInstanceOf(JwksUnavailableError);
    expect((e as Error).message).toBe('the signing keys are unavailable');
    expect(state.errors.some((m) => m.includes('was dropped')), 'the drop is reported').toBe(true);
    const within = await v.verify(es256(claims())).then(() => null, (err) => err);
    expect(within, 'still closed inside the failure cooldown').toBeInstanceOf(JwksUnavailableError);
    up = true;
    state.clock += JWKS_REFETCH_COOLDOWN_MS;
    expect((await v.verify(es256(claims()))).sub, 'a good fetch opens it again').toBe(USER);
    expect(JWKS_MAX_STALE_MS).toBe(6 * 60 * 60_000);
  });

  it('takes the maximum stale age from the configuration', async () => {
    let up = true;
    const state = { clock: 5_000 };
    const v = createTokenVerifier({
      supabaseUrl: URL_, now: () => NOW, clockMs: () => state.clock, maxStaleMs: 15 * 60_000,
      fetchJwks: async () => { if (!up) throw new Error('down'); return { keys: [ecJwk as JsonWebKey] }; },
    });
    await v.verify(es256(claims()));
    up = false;
    state.clock += 15 * 60_000;
    await expect(v.verify(es256(claims()))).rejects.toBeInstanceOf(JwksUnavailableError);
  });

  it('skips a malformed or unsupported key and reports it, and still picks up the good keys in the same set', async () => {
    const bad = [
      { kty: 'EC', crv: 'P-256', kid: 'broken', alg: 'ES256', x: 'AAAA', y: 'AAAA' },          // not a point on the curve
      { kty: 'oct', kid: 'symmetric', alg: 'HS256', k: 'c2VjcmV0' },                          // an algorithm not accepted
      { ...(ec2.publicKey.export({ format: 'jwk' }) as object), alg: 'ES256' },                 // no key id
      { ...(ec2.publicKey.export({ format: 'jwk' }) as object), kid: 'mislabelled', alg: 'RS256' },  // EC key labelled RSA
      null,
    ];
    let set: unknown[] = [ecJwk];
    const errors: string[] = [];
    const state = { clock: 5_000 };
    const v = createTokenVerifier({
      supabaseUrl: URL_, now: () => NOW, clockMs: () => state.clock,
      fetchJwks: async () => ({ keys: set as JsonWebKey[] }),
      onJwksError: (e) => { errors.push((e as Error).message); },
    });
    await v.verify(es256(claims()));
    // The project rotates to key-2 and the published set also carries keys this server cannot use.
    set = [...bad, ec2Jwk];
    expect((await v.verify(es256(claims(), 'key-2', ec2.privateKey))).sub, 'the rotated key is picked up').toBe(USER);
    expect(errors.filter((m) => m.includes('skipped')).length, 'each unusable key is reported').toBe(bad.length);
    await refused(v.verify(es256(claims(), 'mislabelled', ec2.privateKey)), 'invalid_token');
    await refused(v.verify(es256(claims(), 'key-1')), 'invalid_token');   // key-1 left the set
  });

  it('runs its intervals on a monotonic clock: a wall clock jump does not expire the cache', async () => {
    let fetches = 0;
    const v = createTokenVerifier({ supabaseUrl: URL_, now: () => NOW, fetchJwks: async () => { fetches += 1; return { keys: [ecJwk as JsonWebKey] }; } });
    await v.verify(es256(claims()));
    const wall = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(wall + JWKS_MAX_STALE_MS + 60_000);
    try {
      await v.verify(es256(claims()));
    } finally {
      spy.mockRestore();
    }
    expect(fetches, 'the wall clock moved seven hours, the cache did not age').toBe(1);
  });
});
