/**
 * TRZ-031 · ADR-018 Amendment 1 §5(a) · the customer routes' access census, with no database.
 *
 * routes/cus.ts is the reference slice: its routes are a declared table (CUS_ROUTES) and ../declaredRoutes.ts runDeclared
 * is the only way a row reaches the database. This file holds it to that, for EVERY row, by driving the real mount with a
 * recording stand-in for asUser and the query function:
 *
 *   1. every route declares a non-empty rule, and every route has a sample request here, so a new row with no sample, or
 *      a sample with no row, fails;
 *   2. the identity check and then the permission check are the first two queries, and a refusal stops everything else;
 *   3. the permission is asked on the SESSION's account (the verified seat), whatever account the request names in its
 *      header, query string or body, and the handler's own queries use that same account;
 *   4. a transaction that is not the caller (wrong role, wrong user) or a session with no account is refused before the
 *      permission is even asked;
 *   5. an undeclared path or method under /cus/ answers 404 and issues no query;
 *   6. cus.ts itself opens no transaction and holds no other way to the database, so a handler cannot skip the runner;
 *   7. a lane's extra arguments cannot replace the account, path, body or URL the runner checked, by type or by cast;
 *   8. no declared-route file changes the role or the request's claims (reset role, set role, set_config or set local
 *      of request.jwt). Items 6 and 8 are LEXICAL: they read the source, so they catch those spellings in those files,
 *      not a statement assembled at run time or a helper imported from elsewhere.
 *
 * What this does NOT prove: that the real asUser drops the role and sets the claims, or that Postgres enforces the same
 * rule. Those are proved against the running server by customerMaster.integration.test.ts (the identity check turns a
 * lost role drop into a refusal there) and by migrations/tests/cus_customer_master.test.sql.
 *
 * Pure: no DB, no server, always runs (cleanroom step 5b, and step 8 with the rest of packages/demo-api).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUS_ROUTES, mountCus } from './routes/cus';
import { findRoute, routeKey, runDeclared, RequestIdentityError, UndeclaredAccessError, type DeclaredRoute, type RouteExtra } from './declaredRoutes';

const HERE = dirname(fileURLToPath(import.meta.url));
const ACCOUNT = '11111111-1111-4111-8111-111111111111';   // the verified seat's company
const SPOOF = '99999999-9999-4999-8999-999999999999';     // a company the request names, and must not get
const USER = '22222222-2222-4222-8222-222222222222';
const CUSTOMER = '33333333-3333-4333-8333-333333333333';

/** One request per declared route. Its keys must equal the table's keys (test 1). */
const SAMPLES: Record<string, { path: string; body?: unknown }> = {
  'GET /cus/reference':            { path: '/cus/reference' },
  'GET /cus/customers':            { path: `/cus/customers?q=acme&status=active&account_id=${SPOOF}` },
  'POST /cus/customers':           { path: '/cus/customers', body: { customer_name: 'Acme', account_id: SPOOF, lsp_account_id: SPOOF } },
  'POST /cus/customers/status':    { path: '/cus/customers/status', body: { customer_id: CUSTOMER, status: 'inactive', account_id: SPOOF } },
  'GET re:/cus/customers/(':       { path: `/cus/customers/${CUSTOMER}` },
  'PATCH re:/cus/customers/(':     { path: `/cus/customers/${CUSTOMER}`, body: { customer_name: 'Acme Two' } },
  'DELETE re:/cus/customers/(':    { path: `/cus/customers/${CUSTOMER}` },
};

/** A result rich enough for every handler's log line. */
const ANY_RESULT = {
  count: 0, can_manage: true, customers: [], customer_id: CUSTOMER, from: 'active', to: 'inactive',
  customer: { customer_id: CUSTOMER, customer_code: 'C1', customer_name: 'Acme', customer_status: 'active' },
  tax_identity: null, invoiceable: false, contacts: [], dependents: null, erasure_refusal: 'A customer is deactivated, never erased.',
};

type Seen = { sql: string; params: unknown[]; inTx: boolean };

/** Drive the real mount once. `allow` is the permission answer; `who` the identity the transaction reports. */
async function drive(method: string, path: string, opts: {
  allow?: boolean; body?: unknown; who?: { role: string; uid: string }; sessAccount?: string;
} = {}) {
  const seen: Seen[] = [];
  let inTx = false;
  let replied: { status: number; body: any } | null = null;
  const q = async (sql: string, p: unknown[] = []) => {
    seen.push({ sql, params: p, inTx });
    if (/current_user/.test(sql)) return { rows: [opts.who ?? { role: 'authenticated', uid: USER }] };
    if (/trz_has_any/.test(sql)) return { rows: [{ ok: opts.allow ?? true }] };
    return { rows: [{ r: ANY_RESULT }] };
  };
  const ctx: any = {
    req: { method, headers: { 'x-account-id': SPOOF } },
    res: {},
    url: new URL(path, 'http://x'),
    sess: { user_id: USER, account_id: opts.sessAccount ?? ACCOUNT, persona: 'management', name: 'T', expires_at: Date.now() + 60_000, refresh_token: '', signed_in_at: Date.now() },
    asUser: async (_sess: unknown, fn: (qq: typeof q) => Promise<unknown>) => { inTx = true; try { return await fn(q); } finally { inTx = false; } },
    json: (_res: unknown, status: number, body: unknown) => { replied = { status, body }; },
    rec: () => {},
    readBody: async () => (opts.body === undefined ? '' : JSON.stringify(opts.body)),
    tenantFlag: async () => { throw new Error('the customer routes never read another tenant'); },
  };
  let thrown: unknown = null;
  try { await mountCus(ctx); } catch (e) { thrown = e; }
  return { seen, replied: replied as { status: number; body: any } | null, thrown };
}

describe('TRZ-031 · every customer route is a declared row, and the runner enforces it', () => {
  it('every route declares a non-empty rule, and the table and the samples name the same routes', () => {
    const keys = CUS_ROUTES.map(routeKey);
    expect(new Set(keys).size, 'no route is declared twice').toBe(keys.length);
    expect([...keys].sort()).toEqual(Object.keys(SAMPLES).sort());
    for (const r of CUS_ROUTES) {
      expect(r.access.length, `${routeKey(r)} declares who may call it`).toBeGreaterThan(0);
      expect(r.what.length, `${routeKey(r)} says what it does in its refusal`).toBeGreaterThan(0);
      // Writes need customers.manage, never customers.view: the read permission must not open a write.
      if (r.method !== 'GET') expect([...r.access], `${routeKey(r)} is a write`).toEqual(['customers.manage']);
      else expect([...r.access].sort(), `${routeKey(r)} is a read`).toEqual(['customers.manage', 'customers.view']);
    }
  });

  it('each sample request is matched by its own route and no other', () => {
    for (const [key, s] of Object.entries(SAMPLES)) {
      const method = key.split(' ')[0]!;
      const url = new URL(s.path, 'http://x');
      const hit = findRoute(CUS_ROUTES, method, url);
      expect(hit && routeKey(hit.route), s.path).toBe(key);
      const all = CUS_ROUTES.filter((r) => r.method === method && r.match(url) !== null).map(routeKey);
      expect(all, `${s.path} matches one row only, so the table's order cannot change who answers`).toEqual([key]);
    }
  });

  for (const [key, s] of Object.entries(SAMPLES)) {
    const method = key.split(' ')[0]!;
    const route = CUS_ROUTES.find((r) => routeKey(r) === key)!;

    it(`${key}: refused seat · identity, then the permission, then NOTHING, and a 403`, async () => {
      const { seen, replied, thrown } = await drive(method, s.path, { allow: false, body: s.body });
      expect(thrown).toBeNull();
      expect(replied?.status).toBe(403);
      expect(String(replied?.body.message), 'the refusal names the permission').toContain(route.access[0]);
      expect(seen.map((x) => x.sql.match(/current_user|trz_has_any/)?.[0] ?? x.sql), 'no query after the refusal')
        .toEqual(['current_user', 'trz_has_any']);
      expect(seen[1]!.params, 'asked on the verified seat, never on the account the request named')
        .toEqual([ACCOUNT, [...route.access]]);
      expect(seen.every((x) => x.inTx), 'inside the one transaction').toBe(true);
    });

    it(`${key}: allowed seat · the handler runs after the checks, on the session's account`, async () => {
      const { seen, replied, thrown } = await drive(method, s.path, { allow: true, body: s.body });
      expect(thrown).toBeNull();
      expect(replied?.status, 'the handler answered').toBe(method === 'POST' && key === 'POST /cus/customers' ? 201 : method === 'DELETE' ? 409 : 200);
      expect(seen[0]!.sql).toMatch(/current_user/);
      expect(seen[1]!.sql).toMatch(/trz_has_any/);
      expect(seen.length, 'and then the handler queried').toBeGreaterThan(2);
      expect(seen.every((x) => x.inTx), 'every query inside the one transaction').toBe(true);
      for (const x of seen.slice(2)) {
        if (/public\.trz_\w+\(\$1::uuid/.test(x.sql)) expect(x.params[0], x.sql).toBe(ACCOUNT);
        if (!/trz_update_customer/.test(x.sql)) expect(JSON.stringify(x.params), x.sql).not.toContain(SPOOF);
      }
    });
  }

  it('a transaction that is not the caller is refused before the permission is asked', async () => {
    for (const who of [{ role: 'postgres', uid: USER }, { role: 'authenticated', uid: SPOOF }, { role: 'service_role', uid: USER }]) {
      const { seen, replied, thrown } = await drive('GET', '/cus/customers', { allow: true, who });
      expect(thrown, `${who.role}/${who.uid.slice(0, 4)}`).toBeInstanceOf(RequestIdentityError);
      expect(replied, 'nothing was answered from the handler').toBeNull();
      expect(seen.map((x) => x.sql), 'only the identity probe ran').toHaveLength(1);
    }
  });

  it('a session with no account is refused before any query', async () => {
    const { seen, thrown } = await drive('GET', '/cus/customers', { sessAccount: '' });
    expect(thrown).toBeInstanceOf(RequestIdentityError);
    expect(seen).toHaveLength(0);
  });

  it('a route declared with no rule is refused by the runner, whatever the type said', async () => {
    const bare = { ...CUS_ROUTES[0]!, access: [] } as unknown as DeclaredRoute<any>;
    let queried = 0;
    const ctx: any = {
      req: { method: 'GET', headers: {} }, url: new URL('/cus/reference', 'http://x'), readBody: async () => '',
      sess: { user_id: USER, account_id: ACCOUNT },
      asUser: async (_s: unknown, fn: any) => fn(async () => { queried++; return { rows: [{ ok: true }] }; }),
    };
    await expect(runDeclared(ctx, bare, [], { loadRules: async () => new Map() })).rejects.toBeInstanceOf(UndeclaredAccessError);
    expect(queried).toBe(0);
  });

  it('an undeclared path or method under /cus/ is a 404 with no query; another prefix is not this lane', async () => {
    for (const [method, path] of [['GET', '/cus/nope'], ['PUT', '/cus/customers'], ['GET', '/cus/customers/status'],
      ['POST', `/cus/customers/${CUSTOMER}`], ['GET', '/cus/customers/not-a-uuid']] as const) {
      const { seen, replied } = await drive(method, path);
      expect(replied?.status, `${method} ${path}`).toBe(404);
      expect(seen, `${method} ${path}`).toHaveLength(0);
    }
    const ctx: any = { req: { method: 'GET' }, url: new URL('/fin/invoices', 'http://x') };
    expect(await mountCus(ctx)).toBe(false);
  });

  it('a lane extra cannot replace the checked account, path, body or URL the handler is given', async () => {
    // The type refuses an extra with these keys (RouteExtra); this is the cast that gets past the type, and the runner
    // must still hand the handler what it checked. Fails if runDeclared spreads the extra after its own values.
    let got: any = null;
    const probe: DeclaredRoute<any> = {
      method: 'POST', pathKey: '/cus/probe', readsBody: true, access: ['customers.manage'], what: 'probe',
      match: () => [], run: async (_q, a) => { got = a; return { status: 200, body: {}, log: '' }; },
    };
    const asked: unknown[][] = [];
    const url = new URL('/cus/probe', 'http://x');
    const ctx: any = {
      req: { method: 'POST', headers: {} }, url, readBody: async () => JSON.stringify({ customer_name: 'Real' }),
      sess: { user_id: USER, account_id: ACCOUNT },
      asUser: async (_s: unknown, fn: any) => fn(async (sql: string, p: unknown[] = []) => {
        if (/current_user/.test(sql)) return { rows: [{ role: 'authenticated', uid: USER }] };
        asked.push(p); return { rows: [{ ok: true }] };
      }),
    };
    // @ts-expect-error the type refuses an extra that names the account (tsc fails here if RouteExtra stops refusing it)
    const typed: RouteExtra = { accountId: SPOOF };
    void typed;
    const hostile = { accountId: SPOOF, params: ['planted'], body: { customer_name: 'Planted' }, url: new URL('/elsewhere', 'http://x'), loadRules: 'kept' };
    await runDeclared(ctx, probe, ['real'], hostile as any);
    expect(asked[0]?.[0], 'the permission was asked on the seat').toBe(ACCOUNT);
    expect(got.accountId, 'and the handler got that same account').toBe(ACCOUNT);
    expect(got.params).toEqual(['real']);
    expect(got.body).toEqual({ customer_name: 'Real' });
    expect(got.url).toBe(url);
    expect(got.loadRules, 'a lane\'s own extra still arrives').toBe('kept');
  });

  /* ── the lexical census over declared-route files ───────────────────────────────────────────────────── */

  /** Block comments and `//` comments out, so prose about a door is not a door. */
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');

  /**
   * Ways a declared-route file could reach the database without the runner. Only routes/cus.ts is held to these: the
   * runner itself (declaredRoutes.ts) is the one place that calls asUser.
   */
  const DATABASE_DOORS: Array<[string, RegExp]> = [
    ['asUser', /\basUser\b/], ['pool', /\bpool\b/], ['tenantFlag', /\btenantFlag\b/], ['requireAny', /\brequireAny\b/],
    ['new Client or Pool', /\bnew\s+(pg\.)?(Client|Pool)\b/], ['pg import', /from 'pg'/],
  ];

  /**
   * Ways to stop being the caller after the runner checked it: change the role, or rewrite the claims auth.uid() reads.
   * server.ts asUser sets both before the runner runs; nothing in a declared-route file, the runner included, may touch
   * either. Lexical: it reads the source, so it catches these spellings and not a statement assembled at run time.
   */
  const IDENTITY_DOORS: Array<[string, RegExp]> = [
    ['reset role', /\breset\s+role\b/i],
    ['set role', /\bset\s+(?:local\s+|session\s+)?role\b/i],
    ['set_config of request.jwt', /\bset_config\s*\([\s\S]{0,200}?request\.jwt/i],
    ['set local request.jwt', /\bset\s+(?:local\s+|session\s+)?"?request\.jwt/i],
  ];

  /** The files built on the runner. A lane that moves onto it adds its routes file here. */
  const DECLARED_FILES = ['routes/cus.ts', 'declaredRoutes.ts'];

  /** One planted line per door, each written as a lane would write it in code. */
  const PLANTED: Record<string, string> = {
    'asUser': `const n = await ctx.asUser(ctx.sess, async (q) => q('select 1'));`,
    'pool': `await pool.query('select 1');`,
    'tenantFlag': `await ctx.tenantFlag(id, 'receivables', false);`,
    'requireAny': `await requireAny(q, id, ['customers.view'], 'read');`,
    'new Client or Pool': `const c = new pg.Client({ database: 'x' });`,
    'pg import': `import pg from 'pg';`,
    'reset role': "await q(`reset role`);",
    'set role': "await q('SET LOCAL ROLE postgres');",
    'set_config of request.jwt': "await q(`select set_config('request.jwt.claims', $1, true)`, [claims]);",
    'set local request.jwt': `await q("set local request.jwt.claims = '{}'");`,
  };

  it('each door pattern bites its planted line, and none bites a clean handler', () => {
    const doors = [...DATABASE_DOORS, ...IDENTITY_DOORS];
    expect(Object.keys(PLANTED).sort(), 'one planted line per door').toEqual(doors.map(([n]) => n).sort());
    for (const [name, re] of doors) expect(re.test(code(PLANTED[name]!)), `${name} bites its planted line`).toBe(true);
    const clean = "const out = (await q(`select public.trz_customer_detail($1::uuid, $2::uuid) as r`, [accountId, id])).rows[0].r;";
    for (const [name, re] of doors) expect(re.test(code(clean)), `${name} on a clean handler`).toBe(false);
    // A door named in a comment is not a door.
    for (const [name, re] of doors) expect(re.test(code(`/* ${PLANTED[name]} */\n// ${PLANTED[name]}`)), `${name} in a comment`).toBe(false);
  });

  it('routes/cus.ts opens no transaction of its own and holds no other way to the database', () => {
    const src = code(readFileSync(join(HERE, 'routes', 'cus.ts'), 'utf8'));
    for (const [name, door] of DATABASE_DOORS) {
      expect(door.test(src), `cus.ts must not use ${name}`).toBe(false);
    }
    expect(src.match(/\brunDeclared\(/g)?.length, 'one runner call, in the mount').toBe(1);
  });

  it('no declared-route file changes the role or the claims after the runner checked them', () => {
    for (const f of DECLARED_FILES) {
      const src = code(readFileSync(join(HERE, f), 'utf8'));
      for (const [name, door] of IDENTITY_DOORS) expect(door.test(src), `${f} must not ${name}`).toBe(false);
    }
  });
});
