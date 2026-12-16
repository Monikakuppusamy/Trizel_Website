/**
 * AT-COM-002 / AT-COM-003 · the customer master over HTTP: one list of states, one sentence per
 * refusal, and no hard delete.
 *
 * THE THREE CLAIMS THIS FILE EXISTS TO MAKE, none of which the pgTAP suite can:
 *
 * 1 · ONE LIST OF STATES, NOT THREE. dom070's `public.gst_state_code` and
 *     packages/domain/src/gstStateCodes.ts are two renderings of the same statutory table, and the
 *     customer form's state picker is built from the second. Two lists that agree today and drift
 *     next wave is exactly what `customer_tax_identities_gstin_state_chk` refuses — a form offering
 *     a state the CHECK does not know produces a refusal nobody can act on. So every entry is
 *     resolved through the DATABASE and compared, in BOTH directions: no name the module knows is
 *     unknown to the function, and no code the function accepts is missing from the module.
 *     Before this file, the agreement was spot-checked at seven states in pgTAP and six in vitest.
 *
 * 2 · EVERY CONSTRAINT HAS A SENTENCE, AND IT IS THE RIGHT ONE. The pgTAP suite proves dom086 has a
 *     row for every constraint. That is not the same as the API returning it: a route can map the
 *     wrong field, or lose `e.constraint`, or catch the error one layer too high and answer 500.
 *     Section 2 provokes each constraint over HTTP and asserts the response carries the stored
 *     message, the stored field and the constraint name — and that the set of constraints exercised
 *     here EQUALS the set dom086 declares provokable, so a new one cannot be added without a test.
 *
 * 3 · THE DELETE IS REFUSED AND THE REFUSAL IS USEFUL. 409, naming what exists against the
 *     customer, offering deactivation — and the customer still there afterwards.
 *
 * FIXTURES (nerv/SESSIONS.md rule 11 · a suite owns what it mutates):
 *   · It CREATES DEMO-C8 — the code the wave-8 brief allocates to this lane — through the real API,
 *     once, idempotently: the second run finds it and reuses it, so the file is re-runnable on one
 *     database. Nothing else in the build references DEMO-C8.
 *   · Every constraint probe is a PATCH that FAILS, and a failed request rolls back inside the demo
 *     API's own transaction, so it leaves no row and no orphan counterparty account.
 *   · It deactivates and REACTIVATES DEMO-C8, and touches no other customer's status. DEMO-C1 is
 *     only ever READ and DELETE-attempted, and the delete is refused by design, so it leaves
 *     nothing to restore.
 *
 * Requires a seeded clean-room database (TRIZEL_TEST_DB) and the demo API on TRIZEL_API_BASE.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { GST_STATES, gstStateCode } from '../src/gstStateCodes';

const DBNAME = process.env.TRIZEL_TEST_DB;
const BASE = process.env.TRIZEL_API_BASE ?? 'http://127.0.0.1:8802';
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId: string;
const tokens: Record<string, string> = {};

/** A seat `beforeAll` never signed in reads back `undefined`; `Bearer undefined` returns 401 and the
 *  failure blames the route for what the fixture did. This names the missing seat - which is what
 *  the seventeen `tokens.deepa!` assertions it replaces were silently declining to do. */
const tok = (who: string): string => {
  const t = tokens[who];
  if (t === undefined) throw new Error(`no access token for '${who}' - beforeAll did not sign that seat in`);
  return t;
};
let c8: string;          // DEMO-C8's customer id
let c1: string;          // DEMO-C1, the traded customer

/* ─────────────────────────── HTTP ─────────────────────────── */
async function login(username: string, password: string) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  expect(r.status, `sign-in for ${username}`).toBe(200);
  return (await r.json()) as { access_token: string };
}
const H = (t: string) => ({ 'x-contract-version': '2', authorization: `Bearer ${t}`, 'content-type': 'application/json' });
const get = (t: string, p: string) => fetch(`${BASE}${p}`, { headers: H(t) });
const send = (t: string, method: string, p: string, b?: unknown) =>
  // `body: undefined` and no body key at all are different things under exactOptionalPropertyTypes,
  // and RequestInit means the second. The key is omitted rather than set to undefined.
  fetch(`${BASE}${p}`, b === undefined
    ? { method, headers: H(t) }
    : { method, headers: H(t), body: JSON.stringify(b) });

/** The GST identity DEMO-C8 is created with and restored to after every probe. */
const C8_IDENTITY = {
  legal_name: 'Vellore Auto Components Private Limited',
  gstin: '33AAACV8888V1ZQ',
  pan: 'AAACV8888V',
  billing_address: 'Plot 14, SIPCOT Industrial Park, Ranipet',
  billing_city: 'Ranipet',
  billing_pin: '632403',
  state_of_supply: 'Tamil Nadu',
  registration_type: 'regular',
  invoice_format: 'individual',
};

/**
 * The refusals a FORM can produce, and the payload that produces each. Every entry names a
 * constraint from dom086; the set is compared against dom086's own declaration below, so a
 * constraint added later cannot quietly go untested.
 */
const PROVOCATIONS: Array<{ constraint: string; field: string; status: number; patch: Record<string, unknown> }> = [
  { constraint: 'customer_tax_identities_gstin_chk', field: 'gstin', status: 400,
    patch: { gstin: '333456789012345' } },
  { constraint: 'customer_tax_identities_pan_chk', field: 'pan', status: 400,
    patch: { gstin: null, pan: 'AAACP1234', registration_type: 'unregistered' } },
  { constraint: 'customer_tax_identities_gstin_embeds_pan_chk', field: 'pan', status: 400,
    patch: { pan: 'AAACX9999X' } },
  { constraint: 'customer_tax_identities_gstin_state_chk', field: 'state_of_supply', status: 400,
    patch: { state_of_supply: 'Karnataka' } },
  { constraint: 'customer_tax_identities_state_known_chk', field: 'state_of_supply', status: 400,
    patch: { gstin: null, pan: null, registration_type: 'unregistered', state_of_supply: 'Wakanda' } },
  { constraint: 'customer_tax_identities_pin_chk', field: 'billing_pin', status: 400,
    patch: { billing_pin: '060002' } },
  { constraint: 'customer_tax_identities_address_chk', field: 'billing_address', status: 400,
    patch: { billing_address: '   ' } },
  { constraint: 'customer_tax_identities_registration_type_chk', field: 'registration_type', status: 400,
    patch: { registration_type: 'quarterly' } },
  { constraint: 'customer_tax_identities_invoice_format_chk', field: 'invoice_format', status: 400,
    patch: { invoice_format: 'quarterly' } },
  { constraint: 'customer_tax_identities_registered_has_gstin_chk', field: 'gstin', status: 400,
    patch: { gstin: null, pan: null, registration_type: 'regular' } },
  // A unique violation rather than a check violation, and 409 rather than 400: the value is
  // well formed and belongs to somebody else. DEMO-C1's GSTIN, taken from the seed.
  { constraint: 'customer_tax_identities_account_gstin_idx', field: 'gstin', status: 409,
    patch: { gstin: '33AAACS1111S1Z2', pan: 'AAACS1111S' } },
];

/**
 * The two dom086 declares that a FORM cannot reach, named here rather than left as a gap:
 *   · customer_tax_identities_one_per_customer — the write path is an upsert on that very key, so a
 *     second identity for one customer becomes an UPDATE. The message exists for a caller that
 *     inserts directly.
 *   · customer_relationships_lsp_account_id_customer_account_id_key — the create path allocates a
 *     FRESH counterparty account every time, so no form can present a duplicate one.
 * `customer_relationships_customer_status_check` is unreachable for the same shape of reason: the
 * status write path validates against the CHECK's own list before it reaches SQL (dom088), which is
 * asserted in section 5.
 */
const NOT_FORM_REACHABLE = [
  'customer_tax_identities_one_per_customer',
  'customer_relationships_lsp_account_id_customer_account_id_key',
  'customer_relationships_customer_status_check',
  // Reachable, but from the CREATE path rather than the PATCH table above, so it has its own test.
  'customer_relationships_lsp_account_id_customer_code_key',
];

d('AT-COM-002 / AT-COM-003 · the customer master', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    // A string[][] literal gives `string | undefined` per element under noUncheckedIndexedAccess,
    // which is true of an array and false of this table. A tuple list says so.
    const SEATS: ReadonlyArray<readonly [string, string]> =
      [['deepa', 'board'], ['priya', 'ops'], ['raghav', 'ledger'], ['ravi', 'pickup']];
    for (const [u, p] of SEATS) {
      tokens[u] = (await login(u, p)).access_token;
    }
    c1 = (await client.query(
      `select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C1'`, [teamId])).rows[0].id;

    // DEMO-C8, created THROUGH THE PRODUCT rather than by a seed - which is the point of the lane.
    const existing = await client.query(
      `select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C8'`, [teamId]);
    if (existing.rows[0]) {
      c8 = existing.rows[0].id;
    } else {
      const r = await send(tok('deepa'), 'POST', '/cus/customers', {
        customer_code: 'DEMO-C8',
        customer_name: 'Vellore Auto Components Pvt Ltd',
        primary_contact_name: 'Latha Narayanan',
        primary_contact_email: 'ap@velloreauto.example',
        primary_contact_phone: '+914162200110',
        tax_identity: C8_IDENTITY,
      });
      expect(r.status, 'DEMO-C8 is created through the API').toBe(201);
      c8 = (await r.json()).customer.customer_id;
    }
  });

  afterAll(async () => {
    // Put DEMO-C8's identity and status back exactly as this file found them, so the file is
    // re-runnable on one database (rule 11).
    if (tokens.deepa && c8) {
      await send(tokens.deepa, 'PATCH', `/cus/customers/${c8}`, { tax_identity: C8_IDENTITY });
      await send(tokens.deepa, 'POST', '/cus/customers/status', { customer_id: c8, status: 'active' });
    }
    await client.end();
  });

  /* ═══════════ 1 · ONE LIST OF STATES ═══════════ */

  it('every state the form can offer resolves to the same code in the database', async () => {
    expect(GST_STATES.length, 'the module knows the statutory set, not a handful').toBeGreaterThan(30);
    const rows = await client.query(
      `select s.name, public.gst_state_code(s.name) as db_code
         from unnest($1::text[]) as s(name)`, [GST_STATES.map((s) => s.name)]);
    const disagree = rows.rows
      .map((r: any, i: number) => ({ name: r.name, db: r.db_code, module: GST_STATES[i]!.code }))
      .filter((x) => x.db !== x.module);
    expect(disagree, 'gstStateCodes.ts and public.gst_state_code must agree on EVERY state').toEqual([]);
  });

  it('and the database knows no state code the form is missing', async () => {
    // 01..38, asked of the function itself. Whatever it accepts, the picker must be able to offer;
    // 25 and 28 are absent from both (merged and bifurcated), which is the answer, not a gap.
    const codes = Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, '0'));
    const rows = await client.query(
      `select c, public.gst_state_code(c) as ok from unnest($1::text[]) as t(c)`, [codes]);
    const accepted = rows.rows.filter((r: any) => r.ok !== null).map((r: any) => r.c);
    const offered = new Set(GST_STATES.map((s) => s.code));
    expect(accepted.filter((c: string) => !offered.has(c)),
      'a code the CHECK accepts but the picker cannot offer is a customer nobody can enter').toEqual([]);
    expect(accepted.length, 'and the probe actually found a set, rather than matching nothing').toBe(GST_STATES.length);
    // The two the statute removed, asserted so "36 states" is a fact and not a coincidence.
    expect(gstStateCode('25')).toBeNull();
    expect(gstStateCode('28')).toBeNull();
  });

  it('/cus/reference serves that one list, and the pick-lists come from the CHECK constraints', async () => {
    const r = await get(tok('deepa'), '/cus/reference');
    expect(r.status).toBe(200);
    const b = await r.json();
    expect(b.states).toEqual(GST_STATES.map((s) => ({ name: s.name, code: s.code })));
    // Derived a SECOND way, here, from the same constraint the route read: two independent
    // derivations of one authority, rather than one derivation and one expectation typed in.
    for (const [key, relation, constraint] of [
      ['registration_types', 'public.customer_tax_identities', 'customer_tax_identities_registration_type_chk'],
      ['invoice_formats', 'public.customer_tax_identities', 'customer_tax_identities_invoice_format_chk'],
      ['statuses', 'public.customer_relationships', 'customer_relationships_customer_status_check'],
    ] as const) {
      const def = (await client.query(
        `select pg_get_constraintdef(oid) as def from pg_constraint where conrelid=$1::regclass and conname=$2`,
        [relation, constraint])).rows[0].def as string;
      const expected = [...def.matchAll(/'([^']+)'::text/g)].map((m) => m[1]);
      expect(b[key], `${key} must be the CHECK's own list`).toEqual(expected);
      expect(expected.length).toBeGreaterThan(1);
    }
  });

  /* ═══════════ 2 · ONE SENTENCE PER CONSTRAINT ═══════════ */

  it('the constraints this suite provokes are exactly the ones dom086 declares form-reachable', async () => {
    const declared = (await client.query(`select constraint_name from public.trz_customer_field_rules`))
      .rows.map((r: any) => r.constraint_name as string);
    const covered = new Set(PROVOCATIONS.map((p) => p.constraint));
    const excused = new Set(NOT_FORM_REACHABLE);
    const untested = declared.filter((c) => !covered.has(c) && !excused.has(c)).sort();
    expect(untested,
      'a constraint with a message and no test is a message nobody has ever seen; add a provocation or say why it is unreachable').toEqual([]);
    const phantom = [...covered].filter((c) => !declared.includes(c)).sort();
    expect(phantom, 'and a provocation for a constraint with no message would answer with a raw Postgres string').toEqual([]);
    expect(declared.length, 'the message table is not empty').toBeGreaterThan(10);
  });

  for (const p of PROVOCATIONS) {
    it(`${p.constraint} answers ${p.status} with its own sentence, under "${p.field}"`, async () => {
      const stored = (await client.query(
        `select field, message, example from public.trz_customer_field_rules where constraint_name=$1`,
        [p.constraint])).rows[0];
      expect(stored, `dom086 has a rule for ${p.constraint}`).toBeTruthy();

      const r = await send(tok('deepa'), 'PATCH', `/cus/customers/${c8}`, {
        tax_identity: { ...C8_IDENTITY, ...p.patch },
      });
      expect(r.status, `${p.constraint} is refused, not accepted`).toBe(p.status);
      const b = await r.json();
      expect(b.constraint, 'the response names the rule that refused').toBe(p.constraint);
      expect(b.field, 'and the form field to put the sentence under').toBe(stored.field);
      expect(b.field).toBe(p.field);
      expect(b.message, 'and the message is dom086\'s, not a Postgres string').toBe(stored.message);
      expect(b.message).not.toContain('violates check constraint');
      // The database's own words are kept beside the translation rather than replaced by it.
      expect(b.detail, 'the raw Postgres error is still there as evidence').toContain(p.constraint);

      // AND THE ROW IS UNCHANGED. A refusal that half-applied would be worse than one that failed.
      const after = (await client.query(
        `select gstin, pan, state_of_supply, billing_pin, registration_type, invoice_format
           from public.customer_tax_identities where customer_id=$1`, [c8])).rows[0];
      expect(after.gstin).toBe(C8_IDENTITY.gstin);
      expect(after.state_of_supply).toBe(C8_IDENTITY.state_of_supply);
    });
  }

  it('a customer code already in use is refused on CREATE, with its own sentence under "customer_code"', async () => {
    // The create path's own refusal, which the PATCH table above cannot reach: a code is not
    // patchable at all (dom088), so the only way to collide with one is to create.
    const stored = (await client.query(
      `select field, message from public.trz_customer_field_rules where constraint_name='customer_relationships_lsp_account_id_customer_code_key'`)).rows[0];
    const r = await send(tok('deepa'), 'POST', '/cus/customers',
      { customer_code: 'DEMO-C1', customer_name: 'A second Sample Industries' });
    expect(r.status).toBe(409);
    const b = await r.json();
    expect(b.constraint).toBe('customer_relationships_lsp_account_id_customer_code_key');
    expect(b.field).toBe(stored.field);
    expect(b.field).toBe('customer_code');
    expect(b.message).toBe(stored.message);
    // AND NO ORPHAN. The create path allocates a counterparty ACCOUNT before the relationship row,
    // so a refusal after that point would leave a shell account behind if the request were not one
    // transaction. It is; this is the assertion that says so.
    expect((await client.query(`select count(*)::int n from public.accounts where name=$1`,
      ['A second Sample Industries'])).rows[0].n, 'the counterparty account rolled back with the refusal').toBe(0);
  });

  it('a lower-case GSTIN is stored upper case, which is transcription and not correction', async () => {
    const r = await send(tok('deepa'), 'PATCH', `/cus/customers/${c8}`, {
      tax_identity: { ...C8_IDENTITY, gstin: C8_IDENTITY.gstin.toLowerCase(), pan: C8_IDENTITY.pan.toLowerCase() },
    });
    expect(r.status).toBe(200);
    expect((await r.json()).tax_identity.gstin).toBe(C8_IDENTITY.gstin);
    // ...and one character different is still a different registration, still refused.
    const bad = C8_IDENTITY.gstin.slice(0, 14) + (C8_IDENTITY.gstin.endsWith('Q') ? 'q' : 'Q');
    const r2 = await send(tok('deepa'), 'PATCH', `/cus/customers/${c8}`, {
      tax_identity: { ...C8_IDENTITY, gstin: bad.slice(0, 2) + 'x' + bad.slice(3) },
    });
    expect(r2.status).toBe(400);
  });

  it('the state code on the stored row is GENERATED, so the form cannot disagree with it', async () => {
    const row = (await client.query(
      `select state_of_supply, state_code from public.customer_tax_identities where customer_id=$1`, [c8])).rows[0];
    expect(row.state_code).toBe(gstStateCode(row.state_of_supply));
    expect(row.state_code).toBe('33');
  });

  /* ═══════════ 3 · WHO MAY DO WHAT, AT THE API ═══════════ */

  it('customers.view reads and customers.manage writes, per seat', async () => {
    const table: Array<[string, number, number]> = [
      // seat        GET /cus/customers   POST /cus/customers
      ['deepa', 200, 201],     // lsp_management        · customers.view + customers.manage
      ['priya', 200, 403],     // lsp_operations_manager · customers.view only, and settings.manage
      ['raghav', 200, 403],    // lsp_accounts          · customers.view only
      ['ravi', 403, 403],      // lsp_driver            · neither
    ];
    for (const [seat, readStatus, writeStatus] of table) {
      const g = await get(tokens[seat]!, '/cus/customers');
      expect(g.status, `${seat} GET /cus/customers`).toBe(readStatus);

      const w = await send(tokens[seat]!, 'POST', '/cus/customers',
        { customer_code: `CUSQA-${seat}`, customer_name: `Should only exist for deepa (${seat})` });
      expect(w.status, `${seat} POST /cus/customers`).toBe(writeStatus);
      if (w.status === 403) {
        expect((await w.json()).message, 'the refusal names the permission').toContain('customers.manage');
      } else {
        // deepa's create is real; roll it back at the database, because there is no delete route.
        // This is the ONE place this file removes a row, it removes only the row it just made, and
        // it does so as the service side precisely because the product refuses to.
        const id = (await w.json()).customer.customer_id;
        await client.query(`alter table public.customer_relationships disable trigger trz_customer_no_hard_delete_trg`);
        await client.query(`delete from public.customer_relationships where id=$1`, [id]);
        await client.query(`alter table public.customer_relationships enable trigger trz_customer_no_hard_delete_trg`);
        expect((await client.query(`select count(*)::int n from public.customer_relationships where id=$1`, [id])).rows[0].n).toBe(0);
      }
    }
  });

  it('a view-only seat opens a customer and gets the page WITHOUT the erasure block (dom114)', async () => {
    // dom114 made trz_customer_dependents a customers.manage act, because the counts are the
    // erasure question. trz_customer_detail reads them, so without its matching change this GET
    // would have become a 42501 on a page priya is entitled to. This is the API half of that; the
    // database half is migrations/tests/plt_definer_gates.test.sql SCR-01..06.
    const r = await get(tokens.priya!, `/cus/customers/${c8}`);
    expect(r.status, 'priya holds customers.view, so the page is hers to read').toBe(200);
    const b = await r.json();
    expect(b.customer.customer_code).toBe('DEMO-C8');
    expect(b.can_manage, 'and she may not manage it').toBe(false);
    // null, NOT an object of zeros. "You may not ask" and "this customer has never traded" are
    // different answers, and the second would be false here: DEMO-C8 carries a GST identity that a
    // delete would have taken with it.
    expect(b.dependents, 'the counts need customers.manage').toBeNull();
    expect(b.erasure_refusal, 'the rule still, without enumerating what she cannot read')
      .toBe('A customer is deactivated, never erased.');
    expect(b.erasable, 'erasable is false for everybody: a fact about the product, not the caller').toBe(false);
    // THE CONTROL · the same page for the seat that may ask, so the nulls above are the gate and
    // not an empty customer.
    const m = await (await get(tok('deepa'), `/cus/customers/${c8}`)).json();
    expect(m.can_manage).toBe(true);
    expect(m.dependents.would_cascade.tax_identity, 'management still gets the whole block').toBe(1);
  });

  it('a seat without customers.manage is refused the write at Postgres too, not only at the route', async () => {
    // The half a route test cannot make: remove the route and the hole underneath must still be
    // closed. Run as priya's OWN authenticated session, RLS in force, and rolled back.
    const priya = (await client.query(
      `select u.id from auth.users u where u.email='priya@svaan.local'`)).rows[0].id;
    await client.query('begin');
    try {
      await client.query(`select set_config('request.jwt.claims', $1, true)`,
        [JSON.stringify({ sub: priya, role: 'authenticated', aal: 'aal1' })]);
      await client.query('set local role authenticated');
      // A CONTROL first: priya can read, so the session is real and the refusal below is about the
      // permission and not about a broken session.
      const seen = (await client.query(`select count(*)::int n from public.customer_relationships where lsp_account_id=$1`, [teamId])).rows[0].n;
      expect(seen, 'the session works - priya reads the customer list').toBeGreaterThan(0);
      // An INSERT refused by a policy RAISES. A savepoint, because a raised error poisons the
      // transaction and the next statement would fail for the wrong reason.
      await client.query('savepoint p');
      await expect(client.query(
        `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
         values ($1, $1, 'Priya direct insert', 'CUSQA-DIRECT')`, [teamId]))
        .rejects.toThrow(/row-level security/);
      await client.query('rollback to savepoint p');

      // AN UPDATE REFUSED BY A POLICY RAISES NOTHING. The USING clause filters the row out, so the
      // statement succeeds against zero rows - the silent shape every isolation suite in this build
      // asserts against. So the proof is the row afterwards, not the absence of an error.
      const before = (await client.query(`select gstin from public.customer_tax_identities where customer_id=$1`, [c8])).rows[0].gstin;
      const upd = await client.query(
        `update public.customer_tax_identities set gstin='33AAACQ0000Q1ZA' where customer_id=$1`, [c8]);
      expect(upd.rowCount, 'priya\'s UPDATE matches no rows - silently').toBe(0);
      expect((await client.query(`select gstin from public.customer_tax_identities where customer_id=$1`, [c8])).rows[0].gstin,
        'and the GSTIN is exactly what management left').toBe(before);
    } finally { await client.query('rollback'); }
  });

  /* ═══════════ 4 · NO HARD DELETE ═══════════ */

  it('deleting a customer that has traded is refused, and the refusal says what stands in the way', async () => {
    const r = await send(tok('deepa'), 'DELETE', `/cus/customers/${c1}`);
    expect(r.status).toBe(409);
    const b = await r.json();
    expect(b.error).toBe('no_hard_delete');
    expect(b.instead).toMatchObject({ action: 'deactivate', status: 'inactive' });
    expect(b.dependents.shipments).toBeGreaterThan(0);
    // The count in the sentence is the count in the data, not a number the message carries.
    const shipments = (await client.query(
      `select count(*)::int n from public.house_records where account_id=$1 and billing_customer_id=$2`,
      [teamId, c1])).rows[0].n;
    expect(b.dependents.shipments).toBe(shipments);
    expect(b.message).toContain(`${shipments} shipment(s)`);
    // ...and it is still there.
    expect((await client.query(`select count(*)::int n from public.customer_relationships where id=$1`, [c1])).rows[0].n).toBe(1);
  });

  it('and so is deleting one that has traded NOTHING - which is the case that used to succeed', async () => {
    const r = await send(tok('deepa'), 'DELETE', `/cus/customers/${c8}`);
    expect(r.status).toBe(409);
    const b = await r.json();
    expect(b.dependents.shipments).toBe(0);
    expect(b.dependents.invoices).toBe(0);
    expect(b.message).toContain('never erased');
    // The GST identity that a cascade would have taken with it.
    expect(b.dependents.would_cascade.tax_identity).toBe(1);
    expect((await client.query(`select count(*)::int n from public.customer_tax_identities where customer_id=$1`, [c8])).rows[0].n).toBe(1);
  });

  it('a seat without customers.manage is told it may not delete, rather than lectured about erasure', async () => {
    const r = await send(tokens.priya!, 'DELETE', `/cus/customers/${c8}`);
    expect(r.status).toBe(403);
    expect((await r.json()).message).toContain('customers.manage');
  });

  /* ═══════════ 5 · DEACTIVATE, THE ACT THAT EXISTS INSTEAD ═══════════ */

  it('deactivating removes nothing, and is reversible', async () => {
    const before = (await client.query(
      `select public.trz_customer_dependents($1,$2) as d`, [teamId, c8])).rows[0].d;

    const off = await send(tok('deepa'), 'POST', '/cus/customers/status', { customer_id: c8, status: 'inactive' });
    expect(off.status).toBe(200);
    expect((await off.json()).to).toBe('inactive');
    expect((await client.query(`select customer_status from public.customer_relationships where id=$1`, [c8])).rows[0].customer_status)
      .toBe('inactive');

    const after = (await client.query(
      `select public.trz_customer_dependents($1,$2) as d`, [teamId, c8])).rows[0].d;
    expect(after, 'nothing already issued was removed by deactivating').toEqual(before);

    // It leaves the default list and appears under the inactive filter, which is what "stops
    // appearing on new work" has to mean on a screen.
    const inactive = await (await get(tok('deepa'), '/cus/customers?status=inactive')).json();
    expect(inactive.customers.map((c: any) => c.customer_code)).toContain('DEMO-C8');

    const on = await send(tok('deepa'), 'POST', '/cus/customers/status', { customer_id: c8, status: 'active' });
    expect(on.status).toBe(200);
    expect((await on.json()).to).toBe('active');
  });

  it('"deleted" is not a status, so the no-delete rule cannot be routed around by writing it in', async () => {
    const r = await send(tok('deepa'), 'POST', '/cus/customers/status', { customer_id: c8, status: 'deleted' });
    expect(r.status).toBe(400);
    expect((await r.json()).message).toContain('customer status');
  });

  /* ═══════════ 6 · THE CUSTOMER THIS LANE ENTERED ═══════════ */

  it('DEMO-C8 exists, carries a real GSTIN and is invoiceable - entered through the product, not a seed', async () => {
    const b = await (await get(tok('deepa'), `/cus/customers/${c8}`)).json();
    expect(b.customer.customer_code).toBe('DEMO-C8');
    expect(b.tax_identity.gstin).toBe(C8_IDENTITY.gstin);
    expect(b.tax_identity.pan).toBe(C8_IDENTITY.pan);
    expect(b.tax_identity.state_code).toBe('33');
    expect(b.invoiceable).toBe(true);
    expect(b.erasable).toBe(false);
    // It came from the API, so the counterparty account exists and belongs to nobody as a member:
    // ADR-013 §2.1 - a customer principal holds owner on its OWN account, and the operator who
    // created the shell must not hold a seat inside it.
    const memberships = (await client.query(
      `select count(*)::int n from public.accounts_memberships where account_id=$1`,
      [b.customer.customer_account_id])).rows[0].n;
    expect(memberships, 'no membership is created on the counterparty account').toBe(0);
  });

  it('the list marks a customer with no GST identity as not invoiceable, and says why', async () => {
    const b = await (await get(tok('deepa'), '/cus/customers')).json();
    const c5 = b.customers.find((c: any) => c.customer_code === 'DEMO-C5');
    expect(c5, 'DEMO-C5 is the seed fixture with no GST identity').toBeTruthy();
    expect(c5.invoiceable).toBe(false);
    expect(c5.gstin).toBeNull();
    const detail = await (await get(tok('deepa'), `/cus/customers/${c5.customer_id}`)).json();
    expect(detail.not_invoiceable_because).toContain('no GST identity');
  });

  it('search finds a customer by code, trading name, legal name and GSTIN', async () => {
    for (const q of ['DEMO-C8', 'Vellore', 'Vellore Auto Components Private Limited', C8_IDENTITY.gstin]) {
      const b = await (await get(tok('deepa'), `/cus/customers?q=${encodeURIComponent(q)}`)).json();
      expect(b.customers.map((c: any) => c.customer_code), `search "${q}"`).toContain('DEMO-C8');
    }
    const none = await (await get(tok('deepa'), '/cus/customers?q=zzzz-no-such-customer')).json();
    expect(none.count, 'and finds nothing when there is nothing').toBe(0);
  });

  it('every /cus route is registered in the write-path registry with the permission it demands', async () => {
    const rows = (await client.query(
      `select path_key, method, required_permissions from public.trz_write_paths where path_key like '/cus/%' or path_key like 're:/cus/%'`)).rows;
    expect(rows.length, 'the eight routes this lane serves').toBe(8);
    for (const r of rows) {
      if (['POST', 'PATCH', 'DELETE'].includes(r.method) && r.path_key !== '/cus/*') {
        expect(r.required_permissions, `${r.method} ${r.path_key}`).toContain('customers.manage');
      }
    }
  });
});
