/**
 * TRZ-031 · the reference slice · the customer master end to end through the backend API, signed in with a real
 * Supabase Auth access token (ADR-018 Amendment 1 §5 and §6).
 *
 * Every other customer test signs in through the demo sign-in. This one never does: each request carries a token this
 * file mints the way the local Supabase CLI does (HS256, the secret cleanroom step 8 hands the server), and the server
 * has to verify it, resolve the seat AS THE CALLER, and run the declared route (routes/cus.ts CUS_ROUTES) under RLS.
 *
 * What it proves, at Broekman Demo (the Broekman-shaped tenant the seed builds):
 *   - a management seat creates a customer, edits it (name, contact, and its GST identity), finds it in the list and
 *     reads it, and every answer is the contract 3 envelope with the request id the client sent;
 *   - the permission matrix per platform role, from the token alone: customers.view reads, customers.manage writes, a
 *     driver does neither, and a refused write leaves the row exactly as it was;
 *   - the permission is the SELECTED SEAT's: a person who manages customers at another company and only reads them at
 *     Broekman cannot write at Broekman, and from the other company cannot see, read, change or delete Broekman's
 *     customer. x-account-id only selects among the caller's own seats;
 *   - the declared table and public.trz_write_paths (dom088) agree row for row, in both directions.
 *
 * Every 200 here is also evidence that the request ran as the caller: runDeclared (declaredRoutes.ts) refuses a
 * transaction whose role is not `authenticated` or whose auth.uid() is not the token's user, before any query. Remove
 * the role drop from server.ts asUser and every customer route here answers 500.
 *
 * STATE (scripts/seed-demo.sql, CUSTOMER MUTATION OWNERSHIP). It creates ONE customer (TRZ031-<sfx>, with its
 * counterparty account) and ONE person (trz031_two_seats_<sfx>, a seat at each demo tenant), and removes both in
 * afterAll, asserting they are gone; afterAll also removes any customer a refused create wrongly made (its code starts
 * TRZ031-<sfx>). It refuses to run on anything but a seeded test database (assertTestDatabase). It changes no
 * seeded customer and no seeded seat, so it may run in any order with the other demo suites, and before step 8m,
 * which owns DEMO-C8.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHmac, randomUUID } from 'node:crypto';
import { CUS_ROUTES } from './routes/cus';
import { routeKey } from './declaredRoutes';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const SECRET = process.env.TRIZEL_TEST_JWT_SECRET;
const ISSUER = process.env.TRIZEL_TEST_SUPABASE_URL ? `${process.env.TRIZEL_TEST_SUPABASE_URL.replace(/\/+$/, '')}/auth/v1` : undefined;
const d = describe.runIf(!!BASE && !!DB && !!SECRET);

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB }); await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
/** A token shaped like the one Supabase Auth issues to a signed-in user (same shape as supabaseSession.integration). */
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
/** Contract 3 throughout: the envelope is what the desks move to, so it is what the template is proved on. */
async function call(method: string, path: string, token: string, opts: { body?: unknown; account?: string; requestId?: string } = {}): Promise<Call> {
  const headers: Record<string, string> = { 'x-contract-version': '3', authorization: `Bearer ${token}` };
  if (opts.account) headers['x-account-id'] = opts.account;
  if (opts.requestId) headers['x-request-id'] = opts.requestId;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(`${BASE}${path}`, opts.body === undefined ? { method, headers } : { method, headers, body: JSON.stringify(opts.body) });
  const text = await r.text();
  return { status: r.status, headers: r.headers, body: text ? JSON.parse(text) : null };
}

const sfx = randomUUID().slice(0, 8);
const CODE = `TRZ031-${sfx}`.toUpperCase();
// A GSTIN the CHECKs accept: state 33 (Tamil Nadu), the PAN embedded, entity 1, Z, any check character. Four random
// digits keep it clear of the seed's and of another run's on the same database (the index is unique per account).
const DIGITS = String(1000 + Math.floor(Math.random() * 9000));
const PAN = `AAACT${DIGITS}Q`;
const IDENTITY = {
  legal_name: `Reference Slice ${sfx} Private Limited`, gstin: `33${PAN}1ZQ`, pan: PAN,
  billing_address: '12 Mount Road', billing_city: 'Chennai', billing_pin: '600002',
  state_of_supply: 'Tamil Nadu', registration_type: 'regular', invoice_format: 'individual',
};

const seats: Record<'deepa' | 'priya' | 'raghav' | 'ravi', string> = { deepa: '', priya: '', raghav: '', ravi: '' };
/** Set by assertTestDatabase: afterAll changes nothing on a database the guard never passed. */
let guarded = false;
let broekman = '', otherLsp = '', twoSeats: string | undefined, customerId: string | undefined, counterparty: string | undefined;

/** The row as the database holds it, read on the owner connection: the refusals below are judged on this. */
const rowNow = () => withDb(async (pg) => (await pg.query(
  `select cr.customer_name, cr.primary_contact_email, cr.customer_status, t.gstin
     from public.customer_relationships cr left join public.customer_tax_identities t on t.customer_id = cr.id
    where cr.id = $1`, [customerId])).rows[0]);

/**
 * Refuse to write unless this is a throwaway test database. The only marker the repository stamps is the clean room's
 * step 5 comment on the database, and a demo database built by scripts/build-demo-db.sh does not carry it, so the check
 * is three things both kinds of test database have and a deployed one does not: it is not named `postgres` (every
 * hosted or local Supabase project's database is), it carries the test harness's `tests.create_supabase_user` (the
 * clean room's shim and scripts/build-demo-db.sh install it; no migration does), and it holds both demo tenants
 * scripts/seed-demo.sql creates. Called before the first write in beforeAll and again inside afterAll's transaction,
 * before the trigger is lifted.
 */
async function assertTestDatabase(pg: any): Promise<void> {
  const r = (await pg.query(
    `select current_database() as db,
            exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'tests' and p.proname = 'create_supabase_user') as harness,
            to_regclass('public.accounts') is not null as accounts`)).rows[0];
  const demo = r.accounts ? (await pg.query(
    `select count(*)::int as n from public.accounts where slug in ('broekman-demo', 'other-lsp-demo')`)).rows[0].n : 0;
  if (r.db === 'postgres' || !r.harness || demo !== 2) {
    throw new Error(`refusing to change ${r.db}: it does not look like a seeded test database (harness ${r.harness}, demo tenants ${demo} of 2)`);
  }
  guarded = true;
}

d('TRZ-031 · the customer master through the backend API, signed in with Supabase', () => {
  beforeAll(async () => {
    await withDb(async (pg) => {
      await assertTestDatabase(pg);
      broekman = (await pg.query(`select id from public.accounts where slug = 'broekman-demo'`)).rows[0].id;
      otherLsp = (await pg.query(`select id from public.accounts where slug = 'other-lsp-demo'`)).rows[0].id;
      expect(broekman).not.toBe(otherLsp);
      // Each seat is looked up AT BROEKMAN with the role the matrix below expects, so a reseeded role fails here, by name.
      const roles = { deepa: 'lsp_management', priya: 'lsp_operations_manager', raghav: 'lsp_accounts', ravi: 'lsp_driver' } as const;
      for (const [who, role] of Object.entries(roles) as Array<[keyof typeof roles, string]>) {
        const s = (await pg.query(
          `select u.id from auth.users u join public.accounts_memberships m on m.user_id = u.id
            where u.email = $1 and m.account_role = $2 and m.account_id = $3`, [`${who}@svaan.local`, role, broekman])).rows[0];
        expect(s, `${who} holds ${role} at Broekman in the seed`).toBeTruthy();
        seats[who] = s.id;
      }

      // The person who manages customers somewhere else and only reads them at Broekman.
      twoSeats = (await pg.query(`select tests.create_supabase_user($1, $2) as id`,
        [`trz031_two_seats_${sfx}`, `trz031_two_seats_${sfx}@svaan.local`])).rows[0].id;
      await pg.query(
        `insert into public.accounts_memberships (user_id, account_id, account_role) values ($1, $2, 'lsp_accounts'), ($1, $3, 'lsp_management')`,
        [twoSeats, broekman, otherLsp]);
    });
  });

  afterAll(async () => {
    if (!guarded) return;
    await withDb(async (pg) => {
      // EVERY customer this run made, not only the one it meant to: a refused create that wrongly succeeded (the matrix
      // and the two-seat test each try one) would otherwise outlive the failure that reported it. All of them carry this
      // run's code as a prefix, at either demo tenant.
      const made = (await pg.query(
        `select id, customer_account_id from public.customer_relationships
          where lsp_account_id = any($1::uuid[]) and (customer_code ilike $2 or id = $3::uuid)`,
        [[broekman, otherLsp].filter(Boolean), `${CODE}%`, customerId ?? null])).rows as Array<{ id: string; customer_account_id: string }>;
      if (made.length) {
        const ids = made.map((m) => m.id), accounts = made.map((m) => m.customer_account_id);
        // There is no delete route, by design (dom085). The rows this run made are removed on the owner connection with
        // the no-hard-delete trigger lifted, in ONE transaction: if any statement fails, the rollback puts the trigger
        // back too, so a failed cleanup can never leave the table without its rule.
        await pg.query('begin');
        try {
          await assertTestDatabase(pg);
          await pg.query(`alter table public.customer_relationships disable trigger trz_customer_no_hard_delete_trg`);
          await pg.query(`delete from public.customer_relationships where id = any($1::uuid[])`, [ids]);
          await pg.query(`alter table public.customer_relationships enable trigger trz_customer_no_hard_delete_trg`);
          await pg.query(`delete from public.accounts where id = any($1::uuid[])`, [accounts]);
          await pg.query('commit');
        } catch (e) { await pg.query('rollback'); throw e; }
        const left = (await pg.query(
          `select (select count(*)::int from public.customer_relationships where id = any($1::uuid[]))
                + (select count(*)::int from public.customer_tax_identities where customer_id = any($1::uuid[]))
                + (select count(*)::int from public.accounts where id = any($2::uuid[])) as n`, [ids, accounts])).rows[0].n;
        expect(left, 'every customer this run made, its GST identity and its counterparty account are gone').toBe(0);
        const armed = (await pg.query(
          `select tgenabled from pg_trigger where tgname = 'trz_customer_no_hard_delete_trg'`)).rows[0]?.tgenabled;
        expect(armed, 'and the no-hard-delete trigger is armed again').toBe('O');
      }
      const stray = (await pg.query(
        `select count(*)::int as n from public.customer_relationships where customer_code ilike $1`, [`${CODE}%`])).rows[0].n;
      expect(stray, 'no customer carrying this run\'s code is left at any company').toBe(0);
      if (twoSeats) {
        await pg.query(`delete from public.accounts_memberships where user_id = $1`, [twoSeats]);
        await pg.query(`delete from auth.users where id = $1`, [twoSeats]);
        expect((await pg.query(`select count(*)::int as n from auth.users where id = $1`, [twoSeats])).rows[0].n).toBe(0);
      }
    });
  });

  /* ═══════════ 1 · CREATE, EDIT, LIST, READ ═══════════ */

  it('a Broekman manager signed in with Supabase creates a customer, in the envelope, under the request id it sent', async () => {
    const rid = `trz031-create-${sfx}`;
    const r = await call('POST', '/cus/customers', mint(seats.deepa), {
      requestId: rid,
      body: { customer_code: CODE, customer_name: `Reference Slice ${sfx}`, primary_contact_name: 'Asha', primary_contact_email: `asha.${sfx}@example.com` },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.headers.get('x-request-id')).toBe(rid);
    expect(r.body.meta.requestId).toBe(rid);
    expect(typeof r.body.meta.timestamp).toBe('string');
    expect(r.body.data.customer.customer_code).toBe(CODE);
    expect(r.body.data.invoiceable, 'no GST identity yet, so no tax invoice').toBe(false);
    customerId = r.body.data.customer.customer_id;
    counterparty = r.body.data.customer.customer_account_id;
    const db = await withDb(async (pg) => (await pg.query(
      `select lsp_account_id, customer_code from public.customer_relationships where id = $1`, [customerId])).rows[0]);
    expect(db, 'the row is at Broekman, the company the token resolved to').toEqual({ lsp_account_id: broekman, customer_code: CODE });
  });

  it('edits it: the name, the contact and the GST identity, after which it can be invoiced', async () => {
    const r = await call('PATCH', `/cus/customers/${customerId}`, mint(seats.deepa), {
      body: { customer_name: `Reference Slice ${sfx} Renamed`, primary_contact_email: `billing.${sfx}@example.com`, tax_identity: IDENTITY },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.data.customer.customer_name).toBe(`Reference Slice ${sfx} Renamed`);
    expect(r.body.data.tax_identity.gstin).toBe(IDENTITY.gstin);
    expect(r.body.data.tax_identity.state_code, 'generated by the database from the state').toBe('33');
    expect(r.body.data.invoiceable).toBe(true);
    expect(await rowNow()).toEqual({
      customer_name: `Reference Slice ${sfx} Renamed`, primary_contact_email: `billing.${sfx}@example.com`, customer_status: 'active', gstin: IDENTITY.gstin,
    });
  });

  it('a value the database refuses comes back as a sentence under its field, inside the error envelope', async () => {
    const r = await call('PATCH', `/cus/customers/${customerId}`, mint(seats.deepa), { body: { tax_identity: { ...IDENTITY, pan: 'AAACX9999X' } } });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('BAD_REQUEST');
    expect(r.body.error.field).toBe('pan');
    expect(r.body.error.constraint).toBe('customer_tax_identities_gstin_embeds_pan_chk');
    expect(typeof r.body.meta.requestId).toBe('string');
    expect((await rowNow()).gstin, 'and nothing changed').toBe(IDENTITY.gstin);
  });

  it('lists it by its code and by its GSTIN, and reads it back', async () => {
    for (const q of [CODE, IDENTITY.gstin]) {
      const l = await call('GET', `/cus/customers?q=${encodeURIComponent(q)}`, mint(seats.deepa));
      expect(l.status).toBe(200);
      expect(l.body.data.account_id).toBe(broekman);
      expect(l.body.data.customers.map((c: any) => c.customer_id), `search ${q}`).toEqual([customerId]);
      expect(l.body.data.customers[0].customer_name).toBe(`Reference Slice ${sfx} Renamed`);
      expect(l.body.data.can_manage).toBe(true);
    }
    const one = await call('GET', `/cus/customers/${customerId}`, mint(seats.deepa));
    expect(one.status).toBe(200);
    expect(one.body.data.customer.customer_code).toBe(CODE);
    expect(one.body.data.tax_identity.pan).toBe(PAN);
  });

  /* ═══════════ 2 · WHO MAY DO WHAT, FROM THE TOKEN ALONE ═══════════ */

  it('customers.view reads and customers.manage writes, per platform role, and a refused write changes nothing', async () => {
    const before = await rowNow();
    const table: Array<[keyof typeof seats, number, number]> = [
      // seat     reads (list, detail)   writes (create, edit, status, delete)
      ['priya',  200,                   403],   // lsp_operations_manager · customers.view
      ['raghav', 200,                   403],   // lsp_accounts           · customers.view
      ['ravi',   403,                   403],   // lsp_driver             · neither
    ];
    for (const [who, read, write] of table) {
      const t = mint(seats[who]);
      expect((await call('GET', '/cus/customers', t)).status, `${who} list`).toBe(read);
      expect((await call('GET', `/cus/customers/${customerId}`, t)).status, `${who} detail`).toBe(read);
      const writes = [
        await call('POST', '/cus/customers', t, { body: { customer_code: `${CODE}-${who}`, customer_name: `Not for ${who}` } }),
        await call('PATCH', `/cus/customers/${customerId}`, t, { body: { customer_name: `Changed by ${who}` } }),
        await call('POST', '/cus/customers/status', t, { body: { customer_id: customerId, status: 'inactive' } }),
        await call('DELETE', `/cus/customers/${customerId}`, t),
      ];
      for (const w of writes) {
        expect(w.status, `${who} write`).toBe(write);
        expect(w.body.error.code).toBe('FORBIDDEN');
        expect(w.body.error.message, 'the refusal names the permission').toContain('customers.manage');
      }
    }
    expect(await rowNow(), 'no refused write reached the row').toEqual(before);
    const strays = await withDb(async (pg) => (await pg.query(
      `select count(*)::int as n from public.customer_relationships where customer_code like $1`, [`${CODE}-%`])).rows[0].n);
    expect(strays, 'and no refused create made a customer').toBe(0);
  });

  it('a token that does not verify is refused before any customer route runs', async () => {
    const forged = await call('GET', '/cus/customers', mint(seats.deepa, {}, `${SECRET}-not-it`));
    expect(forged.status).toBe(401);
    expect(forged.body.error.code).toBe('INVALID_TOKEN');
  });

  /* ═══════════ 3 · THE SEAT DECIDES, NOT THE HEADER ═══════════ */

  it('a person with a seat at each company must choose one', async () => {
    const r = await call('GET', '/cus/customers', mint(twoSeats!));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('ACCOUNT_SELECTION_REQUIRED');
  });

  it('managing customers at another company gives no write at Broekman, where the seat only reads', async () => {
    const before = await rowNow();
    const t = mint(twoSeats!);
    const list = await call('GET', '/cus/customers', t, { account: broekman });
    expect(list.status, 'lsp_accounts reads at Broekman').toBe(200);
    expect(list.body.data.can_manage).toBe(false);
    expect(list.body.data.customers.some((c: any) => c.customer_id === customerId)).toBe(true);
    const create = await call('POST', '/cus/customers', t, { account: broekman, body: { customer_code: `${CODE}-X`, customer_name: 'Not allowed' } });
    expect(create.status).toBe(403);
    const edit = await call('PATCH', `/cus/customers/${customerId}`, t, { account: broekman, body: { customer_name: 'Not allowed' } });
    expect(edit.status).toBe(403);
    expect(await rowNow()).toEqual(before);
  });

  it('from the other company, Broekman\'s customer is not in the list and cannot be read, changed or deleted', async () => {
    const before = await rowNow();
    const t = mint(twoSeats!);
    const list = await call('GET', `/cus/customers?q=${encodeURIComponent(CODE)}`, t, { account: otherLsp });
    expect(list.status).toBe(200);
    expect(list.body.data.account_id, 'the list is the selected company').toBe(otherLsp);
    expect(list.body.data.can_manage, 'where this seat does manage').toBe(true);
    expect(list.body.data.count).toBe(0);
    const all = await call('GET', '/cus/customers', t, { account: otherLsp });
    const broekmanIds = await withDb(async (pg) => (await pg.query(
      `select id from public.customer_relationships where lsp_account_id = $1`, [broekman])).rows.map((r: any) => r.id));
    expect(all.body.data.customers.filter((c: any) => broekmanIds.includes(c.customer_id)), 'no Broekman customer at all').toEqual([]);

    const read = await call('GET', `/cus/customers/${customerId}`, t, { account: otherLsp });
    expect(read.status, 'another company\'s customer is not found, not forbidden').toBe(404);
    const edit = await call('PATCH', `/cus/customers/${customerId}`, t, { account: otherLsp, body: { customer_name: 'Taken over' } });
    expect(edit.status).toBe(404);
    const off = await call('POST', '/cus/customers/status', t, { account: otherLsp, body: { customer_id: customerId, status: 'inactive' } });
    expect(off.status, JSON.stringify(off.body)).toBe(404);
    const del = await call('DELETE', `/cus/customers/${customerId}`, t, { account: otherLsp });
    expect(del.status).toBe(404);
    expect(await rowNow(), 'Broekman\'s row is exactly as it was').toEqual(before);
  });

  it('naming a company the caller has no seat at is refused before the route, the same as one that does not exist', async () => {
    const other = await call('GET', '/cus/customers', mint(seats.deepa), { account: otherLsp });
    expect(other.status).toBe(403);
    expect(other.body.error.code).toBe('ACCOUNT_NOT_AVAILABLE');
    const none = await call('GET', '/cus/customers', mint(seats.deepa), { account: randomUUID() });
    expect(none.status).toBe(403);
    expect(none.body.error).toEqual(other.body.error);
  });

  /* ═══════════ 4 · THE DECLARED TABLE IS THE REGISTRY ═══════════ */

  it('every declared customer route is registered with exactly its permissions, and the registry has no other', async () => {
    const rows = await withDb(async (pg) => (await pg.query(
      `select path_key, method, command, required_permissions from public.trz_write_paths
        where (path_key like '/cus/%' or path_key like 're:/cus/%') and path_key <> '/cus/*'`)).rows as
      Array<{ path_key: string; method: string; command: string; required_permissions: string[] }>);
    const registry = new Map(rows.map((r) => [`${r.method} ${r.path_key}`, [...r.required_permissions].sort()]));
    const declared = new Map(CUS_ROUTES.map((r) => [routeKey(r), [...r.access].sort()]));
    expect(rows.every((r) => r.command === ''), 'no command-level rows for the customer routes').toBe(true);
    expect([...registry.keys()].sort()).toEqual([...declared.keys()].sort());
    for (const [k, perms] of declared) expect(registry.get(k), k).toEqual(perms);
  });
});
