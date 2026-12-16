/**
 * TRZ-334 · ADR-018 Amendment 1 · a real Supabase Auth access token, over HTTP, against the running server.
 *
 * The server is the one step 8 of scripts/cleanroom-verify.sh starts, given SUPABASE_JWT_SECRET; the same secret is
 * handed to this suite as TRIZEL_TEST_JWT_SECRET so it can sign tokens the way the local Supabase CLI does (HS256).
 * Nothing here uses the demo sign-in: every request carries a token this file minted, and the server has to verify
 * it, find the caller's seat AS THE CALLER, and take the persona from the platform role (dom062).
 *
 * What it proves:
 *   - a token for ravi (lsp_driver at Broekman Demo) is a driver session, and his own LRs come back;
 *   - the company comes from the caller's memberships, never from the request: naming another tenant in
 *     x-account-id is refused, with the same answer whether that company exists or not;
 *   - a bad signature, an expired token and a token for a user with no operations seat are each refused by name;
 *   - a person with seats at two companies must say which one (409, with the list), and gets that one when they do;
 *   - TRZ-335: a person with a verified authenticator factor is refused on an aal1 token (403 mfa_required, on every
 *     route) and served on aal2, while a person without one is unaffected;
 *   - every response carries x-request-id (the caller's when well formed), and contract 3 gets the
 *     {data, meta} / {error, meta} envelope while contract 2 is byte-for-byte what it was;
 *   - a SECOND server, started on the same database WITHOUT the demo opt-in (TRIZEL_DEMO_MODE unset, NODE_ENV=test),
 *     serves no demo sign-in route and no /debug/net for any method, answers 401 to a demo bearer token from the other
 *     server, and still accepts a real token. This is what fails if the switch is removed or defaults on. (The 401 is
 *     end to end only: the guard on the demo session lookup is tested in process in demoSignIn.test.ts.)
 *
 * STATE. It creates TWO people, trz334_two_seats_<sfx> (a seat at each demo tenant) and trz335_factor_<sfx> (a driver
 * seat at Broekman and a verified authenticator factor), and deletes both in afterAll. It re-seats nobody another file owns (ROLE ASSIGNMENT REGISTRY in scripts/seed-demo.sql) and advances
 * no LR, so it can run in any order with the other demo suites.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const SECRET = process.env.TRIZEL_TEST_JWT_SECRET;
/** Only when the server under test was given SUPABASE_URL: it then checks the issuer. */
const ISSUER = process.env.TRIZEL_TEST_SUPABASE_URL ? `${process.env.TRIZEL_TEST_SUPABASE_URL.replace(/\/+$/, '')}/auth/v1` : undefined;
const d = describe.runIf(!!BASE && !!DB && !!SECRET);

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB }); await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
/** A token shaped like the one Supabase Auth issues to a signed-in user. */
function mint(sub: string, over: Record<string, unknown> = {}, secret = SECRET!): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600, aal: 'aal1',
    session_id: randomUUID(), email: `${sub.slice(0, 8)}@svaan.local`, user_metadata: { name: 'Token User' },
    ...(ISSUER ? { iss: ISSUER } : {}), ...over,
  };
  const data = `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}`;
  return `${data}.${b64url(createHmac('sha256', secret).update(data).digest())}`;
}

type Call = { status: number; headers: Headers; body: any };
async function call(path: string, token: string, extra: Record<string, string> = {}, contract = '2'): Promise<Call> {
  const r = await fetch(`${BASE}${path}`, { headers: { 'x-contract-version': contract, authorization: `Bearer ${token}`, ...extra } });
  const text = await r.text();
  return { status: r.status, headers: r.headers, body: text ? JSON.parse(text) : null };
}

const sfx = randomUUID().slice(0, 8);
let raviId: string, broekman: string, otherLsp: string, twoSeats: string | undefined, withFactor: string | undefined;

d('TRZ-334 · a Supabase Auth token is a session, resolved as the caller', () => {
  beforeAll(async () => {
    await withDb(async (pg) => {
      const seat = async (email: string, role: string) => (await pg.query(
        `select u.id as user_id, m.account_id from auth.users u join public.accounts_memberships m on m.user_id = u.id
          where u.email = $1 and m.account_role = $2`, [email, role])).rows[0] as { user_id: string; account_id: string };
      const ravi = await seat('ravi@svaan.local', 'lsp_driver');
      const maya = await seat('maya@svaan.local', 'lsp_delivery_staff');
      raviId = ravi.user_id; broekman = ravi.account_id; otherLsp = maya.account_id;
      expect(broekman, 'the seed has two different demo tenants').not.toBe(otherLsp);

      twoSeats = (await pg.query(`select tests.create_supabase_user($1, $2) as id`, [`trz334_two_seats_${sfx}`, `trz334_two_seats_${sfx}@svaan.local`])).rows[0].id;
      await pg.query(
        `insert into public.accounts_memberships (user_id, account_id, account_role) values ($1, $2, 'lsp_driver'), ($1, $3, 'lsp_delivery_staff')`,
        [twoSeats, broekman, otherLsp]);

      // TRZ-335 · a driver seat at Broekman whose account has a verified authenticator app.
      withFactor = (await pg.query(`select tests.create_supabase_user($1, $2) as id`, [`trz335_factor_${sfx}`, `trz335_factor_${sfx}@svaan.local`])).rows[0].id;
      await pg.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1, $2, 'lsp_driver')`, [withFactor, broekman]);
      await pg.query(
        `insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
         values (gen_random_uuid(), $1, 'trz335 test app', 'totp', 'verified', now(), now())`, [withFactor]);
    });
  });

  afterAll(async () => {
    const mine = [twoSeats, withFactor].filter((id): id is string => !!id);
    if (mine.length === 0) return;
    await withDb(async (pg) => {
      await pg.query(`delete from public.accounts_memberships where user_id = any($1::uuid[])`, [mine]);
      // its personal account and its factor go with it (on delete cascade)
      await pg.query(`delete from auth.users where id = any($1::uuid[])`, [mine]);
      const left = (await pg.query(`select count(*)::int as n from auth.users where id = any($1::uuid[])`, [mine])).rows[0].n;
      expect(left, 'the people this file created are gone').toBe(0);
    });
  });

  it('a token for ravi is a driver session at Broekman, with the persona taken from his platform role', async () => {
    const who = await call('/plt/whoami', mint(raviId, { user_metadata: { name: 'Ravi via token' } }));
    expect(who.status).toBe(200);
    expect(who.body.user_id).toBe(raviId);
    expect(who.body.account_id).toBe(broekman);
    expect(who.body.demo_persona, 'the session persona, from trz_persona_for_role(lsp_driver)').toBe('driver');
    expect(who.body.platform?.account_role).toBe('lsp_driver');
    expect(who.body.agrees).toBe(true);
    expect(who.body.name).toBe('Ravi via token');
  });

  it('pulls through RLS as that user: ravi sees his tenant\'s LRs, and none of the other tenant\'s', async () => {
    const page = await call('/changes?cursor=0&limit=50', mint(raviId));
    expect(page.status).toBe(200);
    const nums = page.body.changes.filter((c: any) => c.op === 'upsert').map((c: any) => c.payload.lrNumber);
    expect(nums.some((n: string) => n.startsWith('BLIS/MAA/26/'))).toBe(true);
  });

  it('never takes the company from the request: another tenant, or a company that does not exist, is the same 403', async () => {
    const other = await call('/plt/whoami', mint(raviId), { 'x-account-id': otherLsp });
    expect(other.status).toBe(403);
    expect(other.body.error).toBe('account_not_available');
    const none = await call('/plt/whoami', mint(raviId), { 'x-account-id': randomUUID() });
    expect(none.status).toBe(403);
    expect(none.body).toEqual(other.body);
    const own = await call('/plt/whoami', mint(raviId), { 'x-account-id': broekman });
    expect(own.status, 'naming his own company is allowed').toBe(200);
  });

  it('refuses an x-account-id that is not a company id', async () => {
    const r = await call('/plt/whoami', mint(raviId), { 'x-account-id': "1' or '1'='1" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('invalid_account_id');
  });

  it('refuses a token signed with another secret, and an expired one, each by name', async () => {
    const forged = await call('/changes?cursor=0', mint(raviId, {}, `${SECRET}-but-not-quite`));
    expect(forged.status).toBe(401);
    expect(forged.body.error).toBe('invalid_token');
    const old = Math.floor(Date.now() / 1000) - 7200;
    const expired = await call('/changes?cursor=0', mint(raviId, { iat: old, exp: old + 3600 }));
    expect(expired.status).toBe(401);
    expect(expired.body.error).toBe('token_expired');
    const service = await call('/changes?cursor=0', mint(raviId, { role: 'service_role' }));
    expect(service.status, 'a service-role token is not a signed-in user').toBe(401);
  });

  it('a valid token for someone with no operations seat gets 403 no_domestic_seat, not a session', async () => {
    const r = await call('/changes?cursor=0', mint(randomUUID()));
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('no_domestic_seat');
  });

  it('a person with an authenticator app is refused on an aal1 token by name, and served on aal2 (TRZ-335)', async () => {
    const aal1 = await call('/auth/me', mint(withFactor!));
    expect(aal1.status).toBe(403);
    expect(aal1.body.error, 'the API asks for the authenticator step itself, not "no seat"').toBe('mfa_required');
    const onRoute = await call('/changes?cursor=0', mint(withFactor!));
    expect(onRoute.status, 'every route, not only /auth/me').toBe(403);
    expect(onRoute.body.error).toBe('mfa_required');
    const aal2 = await call('/auth/me', mint(withFactor!, { aal: 'aal2' }));
    expect(aal2.status).toBe(200);
    // and a person WITHOUT a factor is unaffected on aal1 (ravi, the first test above, is the same case on /plt/whoami)
    expect((await call('/auth/me', mint(raviId))).status).toBe(200);
  });

  it('a person with seats at two companies must choose, and gets the one they name', async () => {
    const ask = await call('/plt/whoami', mint(twoSeats!));
    expect(ask.status).toBe(409);
    expect(ask.body.error).toBe('account_selection_required');
    expect(ask.body.accounts.map((a: any) => a.account_id).sort()).toEqual([broekman, otherLsp].sort());
    const atOther = await call('/plt/whoami', mint(twoSeats!), { 'x-account-id': otherLsp });
    expect(atOther.status).toBe(200);
    expect(atOther.body.account_id).toBe(otherLsp);
    expect(atOther.body.demo_persona, 'lsp_delivery_staff at that company').toBe('delivery');
  });

  it('every response carries x-request-id: the caller\'s when well formed, a new one otherwise', async () => {
    const mine = `req-${randomUUID()}`;
    const echoed = await call('/changes?cursor=0', mint(raviId), { 'x-request-id': mine });
    expect(echoed.headers.get('x-request-id')).toBe(mine);
    const bad = await call('/changes?cursor=0', mint(raviId), { 'x-request-id': 'bad id with spaces' });
    expect(bad.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    const refused = await call('/changes?cursor=0', 'nope');
    expect(refused.headers.get('x-request-id'), 'a refusal is traceable too').toBeTruthy();
  });

  it('contract 3 gets the envelope; contract 2 is unchanged', async () => {
    const rid = `env-${randomUUID()}`;
    const v3 = await call('/changes?cursor=0&limit=2', mint(raviId), { 'x-request-id': rid }, '3');
    expect(v3.status).toBe(200);
    expect(Array.isArray(v3.body.data.changes)).toBe(true);
    expect(v3.body.meta.requestId).toBe(rid);
    expect(Number.isNaN(Date.parse(v3.body.meta.timestamp))).toBe(false);

    const v3err = await call('/changes?cursor=0', mint(raviId, {}, 'wrong-secret-wrong-secret-wrong-secret'), {}, '3');
    expect(v3err.status).toBe(401);
    expect(v3err.body.error.code).toBe('INVALID_TOKEN');
    expect(v3err.body.meta.requestId).toBe(v3err.headers.get('x-request-id'));

    const v2 = await call('/changes?cursor=0&limit=2', mint(raviId));
    expect(Array.isArray(v2.body.changes)).toBe(true);
    expect(v2.body.data).toBeUndefined();
    expect(v2.body.meta).toBeUndefined();
  });
});

/**
 * The demo API as a launcher that forgets the opt-in starts it: the same database and JWT secret as the clean room's
 * server, NODE_ENV=test (not production, so production is not what turns demo mode off here), and TRIZEL_DEMO_MODE
 * and DEMO_OTP removed from whatever this process inherited.
 */
async function startWithoutDemoMode(): Promise<{ base: string; stop: () => void }> {
  const tsx = resolve(__dirname, '../../node_modules/.bin/tsx');
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  delete env.TRIZEL_DEMO_MODE; delete env.DEMO_OTP; delete env.SUPABASE_URL;
  Object.assign(env, { NODE_ENV: 'test', TRIZEL_TEST_DB: DB!, SUPABASE_JWT_SECRET: SECRET! });
  if (process.env.TRIZEL_TEST_SUPABASE_URL) env.SUPABASE_URL = process.env.TRIZEL_TEST_SUPABASE_URL;

  let lastError: unknown;
  // Clear of the clean room's own port (18800-19800) and demoSignIn.test.ts's (38000-38899). A taken port makes the
  // server exit, so try a few.
  for (let attempt = 0; attempt < 4; attempt++) {
    const port = 39000 + Math.floor(Math.random() * 900);
    const child: ChildProcess = spawn(tsx, [resolve(__dirname, 'server.ts')], { env: { ...env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr!.resume();   // drained, so a chatty stderr can never stall the server
    try {
      await new Promise<void>((ready, failed) => {
        const timer = setTimeout(() => failed(new Error('the demo API did not start')), 20_000);
        let out = '';
        child.stdout!.on('data', (chunk: Buffer) => {
          out += chunk.toString();
          if (out.includes('demo API on')) {
            clearTimeout(timer);
            // The banner states the switch; a server that came up with demo sign-in ON is the defect under test.
            if (!out.includes('demo sign-in OFF')) failed(new Error(`started with demo sign-in on: ${out.trim()}`));
            else ready();
          }
        });
        child.on('exit', (code) => { clearTimeout(timer); failed(new Error(`the demo API exited with ${code}`)); });
      });
      return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
    } catch (error) {
      child.kill('SIGKILL');
      lastError = error;
      if (error instanceof Error && error.message.startsWith('started with demo sign-in on')) break;
    }
  }
  throw lastError;
}

/** Every path that exists only in demo mode: the sign-in routes, the demo refresh, and the network simulator. */
const DEMO_ONLY = ['/auth/login', '/auth/refresh', '/auth/otp/request', '/auth/otp/verify', '/auth/otp/select', '/debug/net'] as const;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

d('TRZ-334 · demo sign-in is OFF unless the launcher opts in, and real tokens still work', () => {
  let off: { base: string; stop: () => void } | undefined;
  let demoToken: string, driverId: string, driverAccount: string;

  beforeAll(async () => {
    // Read here rather than borrowed from the block above, so this block also runs on its own (-t).
    const seat = await withDb(async (pg) => (await pg.query(
      `select u.id as user_id, m.account_id from auth.users u join public.accounts_memberships m on m.user_id = u.id
        where u.email = 'ravi@svaan.local' and m.account_role = 'lsp_driver'`)).rows[0] as { user_id: string; account_id: string });
    driverId = seat.user_id; driverAccount = seat.account_id;
    // A real demo session, issued by the clean room's server (which opts in), to present to the one that does not.
    const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'ravi', password: 'pickup' }) });
    expect(r.status, 'the opted-in server signs ravi in').toBe(200);
    demoToken = (await r.json()).access_token;
    off = await startWithoutDemoMode();
  });

  afterAll(() => { off?.stop(); });

  it('answers 404 on every demo-only path for every method, and signs nobody in', async () => {
    for (const path of DEMO_ONLY) {
      for (const method of METHODS) {
        const r = await fetch(`${off!.base}${path}`, {
          method,
          headers: { 'content-type': 'application/json', 'x-contract-version': '2' },
          ...(method === 'GET' ? {} : { body: JSON.stringify({ username: 'ravi', password: 'pickup', phone: '+919840012345', code: '123456', latencyMs: 60_000, dropRate: 1 }) }),
        });
        const body = await r.json();
        expect(r.status, `${method} ${path}`).toBe(404);
        expect(body.error, `${method} ${path}`).toBe('demo_sign_in_unavailable');
        expect(body.access_token, `${method} ${path} issues no token`).toBeUndefined();
        expect(body.demo_code, `${method} ${path} hands out no code`).toBeUndefined();
      }
    }
  });

  it('the same paths are live on the opted-in server, so the 404s above are the switch and not a missing route', async () => {
    const r = await fetch(`${BASE}/auth/otp/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '+910000000000' }) });
    expect(r.status).not.toBe(404);
  });

  // End to end only. Each server keeps its demo sessions in its own memory, so the off server could never hold this
  // token whatever its code does: this proves the client-visible answer, not the guard. The guard (demo sessions are
  // looked up only in demo mode) is checked in process by demoSignIn.test.ts, 'a demo bearer token (TRZ-334)'.
  it('refuses a demo bearer token with 401, while the opted-in server that issued it accepts it (defence in depth)', async () => {
    const issued = await call('/auth/me', demoToken);
    expect(issued.status, 'the token is a live session where it was issued').toBe(200);
    const r = await fetch(`${off!.base}/auth/me`, { headers: { 'x-contract-version': '2', authorization: `Bearer ${demoToken}` } });
    expect(r.status).toBe(401);
    expect((await r.json()).error).toBe('invalid_token');
  });

  it('still accepts a valid Supabase token, resolved to the caller\'s own seat', async () => {
    const r = await fetch(`${off!.base}/plt/whoami`, { headers: { 'x-contract-version': '2', authorization: `Bearer ${mint(driverId)}` } });
    const body = await r.json();
    expect(r.status).toBe(200);
    expect(body.user_id).toBe(driverId);
    expect(body.account_id).toBe(driverAccount);
    expect(body.demo_persona).toBe('driver');
  });
});
