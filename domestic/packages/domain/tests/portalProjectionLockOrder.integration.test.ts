/**
 * dom154 · two portal reads at once must not deadlock the database.
 *
 * THE DEFECT. Every customer portal read runs public.refresh_portal_projection(relationship) first, in
 * the request transaction, and the portal page fires several reads together. The function (dom035)
 * walked the customer's lorry receipts with no ORDER BY and upserted each into public.portal_shipments.
 * Without an ORDER BY the order is whatever the query plan happens to produce, and a pooled connection
 * changes plan after its fifth call (custom plan, then a reusable one). Two connections at different
 * points of that warm-up lock the same projection rows in opposite orders, and Postgres kills one of
 * them with SQLSTATE 40P01 ("deadlock detected"); the demo API turns that into HTTP 500. Measured on the
 * seeded database before the fix: 35 of 2,640 burst requests, all on one customer's seat.
 *
 * WHY THIS FILE STEERS THE PLANNER INSTEAD OF WAITING FOR IT. Whether the custom and the reusable plan
 * disagree depends on table statistics, which differ between a database that was just seeded and one that
 * has been analysed. A test that only passes the defect through when the statistics happen to be unlucky
 * would be silent on a good day. So the sessions below are put on different but equally valid plans with
 * planner switches (and with plan_cache_mode, the real mechanism), which is what any two pooled
 * connections can end up on.
 *
 * WHAT IT PROVES, in eight layers, each of which fails on the dom035 body and passes on dom154:
 *   1. the CAUSE   · the shipment rows are written in ONE order, whatever plan the connection is on;
 *   2. the CRASH   · two refreshes of the same customer, caught mid-flight on purpose so that each holds
 *                    the row the other wants next, take turns instead of deadlocking. Deterministic: a
 *                    third session holds one row so the first refresh stops at a known place;
 *   3. the NEIGHBOURS · the same, for a customer with invoices and a blanket PO but NO shipments. The
 *                    finance upserts (refresh_portal_finance, which dom154 deliberately does not touch)
 *                    have no ORDER BY either, and the shipment row lock was the only thing serialising
 *                    them; this customer has no shipment rows, so the per-customer lock is all it has;
 *   4. the VOLUME  · many concurrent rounds on both surfaces with the two plans, none dies with 40P01;
 *   5. the REAL THING · a connection past its fifth call and a fresh one, no steering at all;
 *   6. the WRAPPER · refresh_portal_projection_for_lsp rebuilds every customer of a carrier by calling the
 *                    function above once per customer. With a per-customer lock, two of those visiting the
 *                    customers in different orders would deadlock on the locks themselves, so its loop is
 *                    ordered by id too. Pinned by the order the customers are visited in (ascending id on
 *                    every plan; without the ORDER BY it is the table's physical order, which is not). The
 *                    carrier-wide collision and burst are run as well, on whichever two plans disagree; on
 *                    this schema no planner switch makes the unordered loop disagree with itself (it always
 *                    scans the heap), so those two are guards for the day one does, and the order test is
 *                    the one that fails today without the ORDER BY;
 *   7. the API     · the demo API refreshes a seat's customers in ascending id order (a seat with roles on
 *                    two customer accounts of one carrier has two rows under one carrier name);
 *   8. the SIDE DOOR · refresh_portal_finance is granted to service_role and can be called directly, so it
 *                    takes the same per-customer lock itself, and a caller who is refused at its first write
 *                    (every customer seat) is shown to leave no lock behind even if it never rolls back.
 *
 * RUN THIS FILE ALONE. Its cleanup removes every projection row created during the run, for any customer (a
 * carrier-wide refresh projects all of a carrier's customers), and it counts rows in the tables it touches; a
 * suite running at the same time against the same database would have its own rows removed or counted as
 * residue. The clean-room gate already runs it in its own step (8b1).
 *
 * Requires a clean-room database with scripts/seed-demo.sql applied (TRIZEL_TEST_DB); skips otherwise.
 * Several sessions must run at once, so this cannot sit inside one rolled-back transaction. It commits a
 * refreshed projection (which every portal read does anyway) and one throwaway customer with its own account,
 * and takes both back out in afterAll (and at the start of the next run, if a crash left them). It counts the
 * rows of every table it touches before and after, and fails the run if any count differs.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { refreshOwn, relationships } from '../../demo-api/routes/portal';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

const DEADLOCK = '40P01';
// sorts BEFORE the seeded DEMO-* codes but is stored AFTER them, so heap order and code-index order disagree for the carrier-wide loop
const FIXTURE_CODE = 'A154-NOSHIP';
// the fixture customer has its OWN account, so no real account (a personal one, another carrier's) is ever made a portal customer
const FIXTURE_ACCOUNT = 'dom154 lock-order fixture customer';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Ways to put a session on a different, valid plan. The middle two are the real cache switch; the rest are plan shapes. */
type Profile = { name: string; sets: string[] };
const P_DEFAULT: Profile = { name: 'default planner', sets: [] };
const P_CUSTOM: Profile = { name: 'custom plan', sets: ['plan_cache_mode = force_custom_plan'] };
const P_GENERIC: Profile = { name: 'generic plan', sets: ['plan_cache_mode = force_generic_plan'] };
const PROFILES: Profile[] = [
  P_DEFAULT, P_CUSTOM, P_GENERIC,
  { name: 'no hash joins', sets: ['enable_hashjoin = off'] },
  { name: 'no nested loops', sets: ['enable_nestloop = off'] },
  { name: 'no sequential scans', sets: ['enable_seqscan = off'] },
  { name: 'merge joins only', sets: ['enable_hashjoin = off', 'enable_nestloop = off'] },
];

/** One projection table seen through one session: where it is written, by whom, and which key says "which row". */
type Surface = { label: string; table: string; key: string; rel: string; userId?: string; fn?: string };
const fnOf = (s: Surface) => s.fn ?? 'refresh_portal_projection';

async function open(): Promise<Client> {
  const c = new Client({ database: DBNAME });
  await c.connect();
  return c;
}

/** Begin a transaction as one authenticated seat, the way the demo API's asUser does, on a given plan. No userId: as the test's own session (the owner, who can write the projection), which is how service code calls the writers directly. */
async function beginAs(c: Client, userId: string | undefined, profile?: Profile) {
  await c.query('begin');
  if (userId) {
    await c.query(`select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' })]);
    await c.query('set local role authenticated');
  }
  for (const s of profile?.sets ?? []) await c.query(`set local ${s}`);
}

type Outcome = { ok: true } | { ok: false; code: string | undefined; message: string };

/** Start a refresh without waiting for it, and turn its result into data so a deadlock victim is counted, not thrown. */
function refresh(c: Client, rel: string, fn = 'refresh_portal_projection'): Promise<Outcome> {
  return c.query(`select public.${fn}($1)`, [rel]).then(
    () => ({ ok: true }) as Outcome,
    (e: any) => ({ ok: false, code: e?.code, message: String(e?.message) }) as Outcome);
}

/** Finish a transaction a refresh may have left aborted; a victim of 40P01 can only be rolled back. */
async function finish(c: Client, o: Outcome) {
  await c.query(o.ok ? 'commit' : 'rollback').catch(() => {});
}

/** A whole portal request: refresh, then commit (or roll a victim back) the moment it returns, as the API does. Another session may be waiting on that commit. */
function request(c: Client, rel: string, fn = 'refresh_portal_projection'): Promise<Outcome> {
  return refresh(c, rel, fn).then(async (o) => { await finish(c, o); return o; });
}

/** Wait until backend `pid` is blocked by something, and say what it is waiting on and who holds it. */
async function waitBlocked(monitor: Client, pid: number, ms = 20_000) {
  const until = Date.now() + ms;
  for (;;) {
    const r = await monitor.query(
      `select pg_blocking_pids($1) as b, wait_event_type as t, wait_event as e from pg_stat_activity where pid=$1`, [pid]);
    const row = r.rows[0];
    if (row && (row.b as number[]).length > 0) return { type: row.t as string, event: row.e as string, blockers: row.b as number[] };
    if (Date.now() > until) throw new Error(`backend ${pid} never blocked within ${ms} ms (saw ${JSON.stringify(row)})`);
    await sleep(25);
  }
}

/** The order one refresh upserted this surface's rows in, read back by command id inside the same transaction, then rolled back. */
async function writeOrder(s: Surface, profile: Profile): Promise<string[]> {
  const c = await open();
  try {
    await beginAs(c, s.userId, profile);
    const o = await refresh(c, s.rel, fnOf(s));
    if (!o.ok) throw new Error(`probe refresh failed on ${s.label} / ${profile.name}: ${o.message}`);
    await c.query('reset role');          // system columns are read as the test's own session
    const r = await c.query(
      `select ${s.key}::text as k from public.${s.table}
        where customer_relationship_id=$1 and xmin::text = (txid_current() % 4294967296)::text
        order by cmin::text::int`, [s.rel]);
    return r.rows.map((x) => x.k as string);
  } finally { await c.query('rollback').catch(() => {}); await c.end(); }
}

async function allOrders(s: Surface): Promise<Map<string, string[]>> {
  const m = new Map<string, string[]>();
  for (const p of PROFILES) m.set(p.name, await writeOrder(s, p));
  // the evidence, in the run's own output: which rows each plan wrote first (last 4 hex digits of each key)
  console.log(`[dom154] write order on ${s.label}:\n` +
    PROFILES.map((p) => `    ${p.name.padEnd(20)} ${m.get(p.name)!.map((k) => k.slice(-4)).join(' ')}`).join('\n'));
  return m;
}

/**
 * Pick two plans and one row y that make the deadlock certain when nothing prevents it.
 * Both sessions are stopped at y (a third session holds it), each having written the rows that come before y in
 * ITS order. Let y go and one of them takes it and carries on into the other's rows: A needs a row B already holds,
 * and B, still waiting for y, needs A to finish. That is a cycle whichever of the two wins y, provided
 * (rows A writes after y) meets (rows B wrote before y) and (rows B writes after y) meets (rows A wrote before y).
 * That needs the two plans to disagree on the order. When no pair does (the fixed function: every plan writes in
 * id order) the same procedure runs with the custom and the generic plan and the middle row, which is the case the
 * fix has to survive; on the old function the search below finds a pair on any database measured, and the
 * 'cause' test above fails first if it did not.
 */
function pickCollision(orders: Map<string, string[]>) {
  for (const a of PROFILES) for (const b of PROFILES) {
    if (a === b) continue;
    const oa = orders.get(a.name)!, ob = orders.get(b.name)!;
    for (const y of oa) {
      const ia = oa.indexOf(y), ib = ob.indexOf(y);
      if (ib < 0) continue;
      const beforeA = new Set(oa.slice(0, ia)), afterA = oa.slice(ia + 1);
      const beforeB = new Set(ob.slice(0, ib)), afterB = ob.slice(ib + 1);
      if (afterA.some((k) => beforeB.has(k)) && afterB.some((k) => beforeA.has(k))) return { a, b, y, steered: true };
    }
  }
  const agreed = orders.get(P_DEFAULT.name)!;
  return { a: P_CUSTOM, b: P_GENERIC, y: agreed[Math.floor(agreed.length / 2)]!, steered: false };
}

type Collision = {
  first: Outcome; second: Outcome;
  /** what the session that started second waited on, before the held row was let go */
  waitedOn: { type: string; event: string };
  rowsAfter: number;
};

/** Run the certain-deadlock procedure of pickCollision on one surface. */
async function collide(monitor: Client, s: Surface, pick: ReturnType<typeof pickCollision>): Promise<Collision> {
  console.log(`[dom154] ${s.label}: B on "${pick.b.name}", A on "${pick.a.name}", ${pick.steered ? 'the two plans write in opposite directions' : 'no pair of plans writes in opposite directions'}`);
  const holder = await open(), a = await open(), b = await open();
  let aOut: Outcome = { ok: false, code: 'unset', message: '' }, bOut: Outcome = aOut;
  let pendingA: Promise<Outcome> | undefined, pendingB: Promise<Outcome> | undefined;
  try {
    const pid = async (c: Client) => (await c.query('select pg_backend_pid() as p')).rows[0].p as number;
    const [aPid, bPid] = [await pid(a), await pid(b)];

    // 1. a third session holds one row, so any refresh that reaches it stops there
    await holder.query('begin');
    await holder.query(`select 1 from public.${s.table} where customer_relationship_id=$1 and ${s.key}::text=$2 for update`, [s.rel, pick.y]);

    // 2. B starts and runs into the holder, having written every row that comes before it in B's order
    await beginAs(b, s.userId, pick.b);
    pendingB = request(b, s.rel, fnOf(s));
    await waitBlocked(monitor, bPid);

    // 3. A starts. With the fix A queues at the per-customer lock behind B, having written nothing. Without it
    //    A writes its own rows up to the holder as well.
    await beginAs(a, s.userId, pick.a);
    pendingA = request(a, s.rel, fnOf(s));
    const waitedOn = await waitBlocked(monitor, aPid);

    // 4. let the holder go: the sessions now run into each other's rows
    await holder.query('commit');
    [aOut, bOut] = await Promise.all([pendingA, pendingB]);
    const rowsAfter = (await monitor.query(`select count(*)::int as n from public.${s.table} where customer_relationship_id=$1`, [s.rel])).rows[0].n;
    return { first: bOut, second: aOut, waitedOn: { type: waitedOn.type, event: waitedOn.event }, rowsAfter };
  } finally {
    await holder.query('rollback').catch(() => {});
    await Promise.all([pendingA, pendingB].map((x) => x?.catch(() => {})));
    await Promise.all([a.query('rollback').catch(() => {}), b.query('rollback').catch(() => {})]);
    await Promise.all([holder.end(), a.end(), b.end()]);
  }
}

/** Many concurrent rounds of two sessions on two plans refreshing the same customer; the victims of 40P01 and any other failure. */
async function burst(s: Surface, rounds: number, pick: ReturnType<typeof pickCollision>) {
  const a = await open(), b = await open();
  let deadlocks = 0; const failures: string[] = [];
  try {
    for (let r = 0; r < rounds; r++) {
      await beginAs(a, s.userId, pick.a); await beginAs(b, s.userId, pick.b);
      const [oa, ob] = await Promise.all([request(a, s.rel, fnOf(s)), request(b, s.rel, fnOf(s))]);
      for (const o of [oa, ob]) if (!o.ok) { failures.push(`${o.code}: ${o.message}`); if (o.code === DEADLOCK) deadlocks++; }
    }
  } finally { await Promise.all([a.end(), b.end()]); }
  return { deadlocks, failures };
}

/** Every table this file touches, directly or through the projection; the residue check counts exactly these. */
const TOUCHED = [
  'accounts', 'accounts_memberships', 'customer_relationships', 'customer_activities', 'customer_invoices', 'provision_entries',
  'spend_authorisations', 'portal_shipments', 'portal_shipment_steps', 'portal_documents', 'portal_booking_requests',
  'portal_invoices', 'portal_credit_notes', 'portal_spend_authorisations', 'domain_events', 'outbox', 'usage_tracking',
] as const;

async function countRows(c: Client): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of TOUCHED) out[t] = (await c.query(`select count(*)::int as n from public.${t}`)).rows[0].n;
  return out;
}

/**
 * Remove the throwaway customer, its account, and everything made from it. Matched by the carrier AND the fixture's own
 * account, never by the customer code alone (unique only per carrier). Issued invoices are sealed and the foreign keys
 * would cascade, so this runs with triggers off, in one transaction, deleting children first by hand. A failure throws.
 */
async function removeFixture(c: Client, lsp: string) {
  await c.query('begin');
  try {
    await c.query('set local session_replication_role = replica');
    const acct = (await c.query(`select id from public.accounts where name=$1`, [FIXTURE_ACCOUNT])).rows.map((r) => r.id as string);
    const rels = (await c.query(
      `select id from public.customer_relationships where lsp_account_id=$1 and customer_code=$2 and customer_account_id = any($3::uuid[])`,
      [lsp, FIXTURE_CODE, acct])).rows.map((r) => r.id as string);
    for (const t of ['portal_invoices', 'portal_credit_notes', 'portal_spend_authorisations', 'portal_booking_requests', 'customer_activities'])
      await c.query(`delete from public.${t} where customer_relationship_id = any($1::uuid[])`, [rels]);
    await c.query(`delete from public.spend_authorisations where customer_id = any($1::uuid[])`, [rels]);
    await c.query(`delete from public.provision_entries where customer_invoice_id in (select id from public.customer_invoices where billing_customer_id = any($1::uuid[]))`, [rels]);
    await c.query(`delete from public.customer_invoices where billing_customer_id = any($1::uuid[])`, [rels]);
    await c.query(`delete from public.customer_relationships where id = any($1::uuid[])`, [rels]);
    await c.query(`delete from public.accounts_memberships where account_id = any($1::uuid[])`, [acct]);
    await c.query(`delete from public.usage_tracking where account_id = any($1::uuid[])`, [acct]);   // the membership insert logs one
    await c.query(`delete from public.accounts where id = any($1::uuid[])`, [acct]);
    await c.query('commit');
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; }
}

/** The projection tables a refresh writes, children first (so a delete in this order never meets a row that still points at it). */
const PROJECTION = ['portal_documents', 'portal_shipment_steps', 'portal_shipments', 'portal_booking_requests', 'portal_invoices', 'portal_credit_notes', 'portal_spend_authorisations'] as const;

/** The id of every projection row there is. A refresh commits rows for customers that had none, as any portal read does; the carrier-wide ones commit them for all of a carrier's customers. */
async function projectionIds(c: Client): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const t of PROJECTION) out[t] = (await c.query(`select id::text as id from public.${t}`)).rows.map((r) => r.id as string);
  return out;
}

/** Take back the projection rows this run created, whichever customer they belong to. Rows that already existed stay (they were only refreshed). */
async function removeNewProjection(c: Client, before: Record<string, string[]>) {
  await c.query('begin');
  try {
    await c.query('set local session_replication_role = replica');
    for (const t of PROJECTION) {
      // a refresh deletes and re-inserts a shipment's documents under new ids, so those are matched by their shipment, which keeps its id
      if (t === 'portal_documents' || t === 'portal_shipment_steps')
        await c.query(`delete from public.${t} where portal_shipment_id <> all($1::uuid[])`, [before['portal_shipments']]);
      else
        await c.query(`delete from public.${t} where id <> all($1::uuid[])`, [before[t]]);
    }
    await c.query('commit');
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; }
}

/** The order one carrier-wide refresh visited the carrier's customers in (first row written for each), then rolled back. */
async function lspVisitOrder(lsp: string, userId: string, profile: Profile): Promise<string[]> {
  const c = await open();
  try {
    await beginAs(c, userId, profile);
    const o = await refresh(c, lsp, 'refresh_portal_projection_for_lsp');
    if (!o.ok) throw new Error(`carrier-wide probe failed on ${profile.name}: ${o.message}`);
    await c.query('reset role');
    const r = await c.query(
      `select x.rel::text as k
         from (select customer_relationship_id as rel, min(cmin::text::int) as first_cmd
                 from (select customer_relationship_id, cmin from public.portal_shipments where xmin::text = (txid_current() % 4294967296)::text
                       union all
                       select customer_relationship_id, cmin from public.portal_invoices  where xmin::text = (txid_current() % 4294967296)::text) u
                group by 1) x
        order by x.first_cmd`);
    return r.rows.map((x) => x.k as string);
  } finally { await c.query('rollback').catch(() => {}); await c.end(); }
}

/** The certain-deadlock procedure of pickCollision, carrier-wide: a third session holds one CUSTOMER's lock, the way a single-customer refresh would. */
async function collideCarrier(monitor: Client, lsp: string, userId: string, pick: ReturnType<typeof pickCollision>): Promise<Pick<Collision, 'first' | 'second'>> {
  console.log(`[dom154] carrier-wide: B on "${pick.b.name}", A on "${pick.a.name}", ${pick.steered ? 'the two plans visit the customers in opposite directions' : 'no pair of plans visits the customers in opposite directions'}`);
  const holder = await open(), a = await open(), b = await open();
  let aOut: Outcome = { ok: false, code: 'unset', message: '' }, bOut: Outcome = aOut;
  let pendingA: Promise<Outcome> | undefined, pendingB: Promise<Outcome> | undefined;
  try {
    const pid = async (c: Client) => (await c.query('select pg_backend_pid() as p')).rows[0].p as number;
    const [aPid, bPid] = [await pid(a), await pid(b)];
    await holder.query('begin');
    await holder.query(`select pg_advisory_xact_lock(hashtextextended('portal_projection:' || $1::text, 0))`, [pick.y]);
    await beginAs(b, userId, pick.b);
    pendingB = request(b, lsp, 'refresh_portal_projection_for_lsp');
    await waitBlocked(monitor, bPid);
    await beginAs(a, userId, pick.a);
    pendingA = request(a, lsp, 'refresh_portal_projection_for_lsp');
    await waitBlocked(monitor, aPid);
    await holder.query('commit');
    [aOut, bOut] = await Promise.all([pendingA, pendingB]);
    return { first: bOut, second: aOut };
  } finally {
    await holder.query('rollback').catch(() => {});
    await Promise.all([pendingA, pendingB].map((x) => x?.catch(() => {})));
    await Promise.all([a.query('rollback').catch(() => {}), b.query('rollback').catch(() => {})]);
    await Promise.all([holder.end(), a.end(), b.end()]);
  }
}

let monitor: Client;
let nilgiriUser: string, meenaUser: string;
let nilgiriRel: string;
let shipments: Surface;          // the seeded customer with six lorry receipts
let finance: Surface;            // a throwaway customer with five issued invoices, a PO and no shipments
let financeDirect: Surface;      // the same customer, the finance writer called directly
let shipmentOrders: Map<string, string[]>;
let financeOrders: Map<string, string[]>;
let financeDirectOrders: Map<string, string[]>;
let lspId: string;               // the carrier both surfaces belong to
let lspOrders: Map<string, string[]>;
let rowsBefore: Record<string, number>;
let projectionBefore: Record<string, string[]>;

d('dom154 · concurrent portal refreshes take turns (refresh_portal_projection lock order)', () => {
  beforeAll(async () => {
    monitor = await open();
    nilgiriUser = (await monitor.query(`select user_id from public.field_personas where demo_username='nilgiri'`)).rows[0].user_id;
    meenaUser = (await monitor.query(`select user_id from public.field_personas where demo_username='meena'`)).rows[0].user_id;

    // the seeded customer, found the way the portal finds it: through the seat, never by a code typed here.
    // Looked up BEFORE the fixture gives this seat a second customer account.
    const c = await open();
    try {
      await beginAs(c, nilgiriUser);
      nilgiriRel = (await c.query(`select customer_relationship_id from public.portal_carriers()`)).rows[0].customer_relationship_id;
      await c.query('commit');
    } finally { await c.end(); }
    shipments = { label: 'customer with shipments', table: 'portal_shipments', key: 'source_house_record_id', rel: nilgiriRel, userId: nilgiriUser };
    lspId = (await monitor.query(`select lsp_account_id from public.customer_relationships where id=$1`, [nilgiriRel])).rows[0].lsp_account_id;

    // a crash may have left the fixture behind; clear it, THEN take the picture the run must return to
    await removeFixture(monitor, lspId);
    rowsBefore = await countRows(monitor);
    projectionBefore = await projectionIds(monitor);

    // the throwaway customer: its own account (the seeded Nilgiri seat holds a role on it, so that seat has two customer
    // accounts of one carrier), five issued invoices numbered in the opposite order to the one they are stored in (so heap
    // order and index order disagree), and one blanket PO. It is projected by the carrier's own staff, which the function allows.
    const acct = (await monitor.query(
      `insert into public.accounts (name, primary_owner_user_id, account_type) values ($1, $2, 'shipper') returning id`,
      [FIXTURE_ACCOUNT, meenaUser])).rows[0].id;
    await monitor.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1, $2, 'member')`, [nilgiriUser, acct]);
    const finRel = (await monitor.query(
      `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
       values ($1, $2, 'Lock order fixture', $3) returning id`, [lspId, acct, FIXTURE_CODE])).rows[0].id;
    await monitor.query(`
      insert into public.customer_invoices (id, account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
          origin_state, destination_state, place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
      select ('00000154-0000-4000-8000-00000000000' || n)::uuid, $1, 'individual', 'issued', 'T154/INV/0000' || n, '2026-27', current_date - n, $2,
             'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 100000 * n, 18000 * n, 18000 * n, 118000 * n, now()
        from generate_series(5, 1, -1) n`, [lspId, finRel]);
    await monitor.query(`
      insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
      values ($1, $2, 'T154-PO-1', 5000.00, current_date - 60, current_date + 300, 80)`, [lspId, finRel]);
    finance = { label: 'customer with invoices and no shipments', table: 'portal_invoices', key: 'source_customer_invoice_id', rel: finRel, userId: meenaUser };
    financeDirect = { label: 'customer with invoices and no shipments, finance writer called directly', table: 'portal_invoices', key: 'source_customer_invoice_id', rel: finRel, fn: 'refresh_portal_finance' };

    // one committed refresh of each, so every projection row exists before the timing tests lock them
    for (const s of [shipments, finance]) {
      const w = await open();
      try {
        await beginAs(w, s.userId);
        const o = await refresh(w, s.rel);
        if (!o.ok) throw new Error(`warm-up refresh failed on ${s.label}: ${o.message}`);
        await w.query('commit');
      } finally { await w.end(); }
    }
    shipmentOrders = await allOrders(shipments);
    financeOrders = await allOrders(finance);
    financeDirectOrders = await allOrders(financeDirect);

    lspOrders = new Map();
    for (const p of PROFILES) lspOrders.set(p.name, await lspVisitOrder(lspId, meenaUser, p));
    console.log('[dom154] carrier-wide visit order:\n' +
      PROFILES.map((p) => `    ${p.name.padEnd(20)} ${lspOrders.get(p.name)!.map((k) => k.slice(0, 4)).join(' ')}`).join('\n'));
  }, 120_000);

  // A cleanup that fails, or leaves anything behind, fails the run: a test that quietly litters the database it is
  // run against is a hazard for every suite after it.
  afterAll(async () => {
    if (!monitor) return;
    try {
      await removeFixture(monitor, lspId);
      await removeNewProjection(monitor, projectionBefore);
      const after = await countRows(monitor);
      const left = TOUCHED.filter((t) => after[t] !== rowsBefore[t]).map((t) => `${t}: ${rowsBefore[t]} before, ${after[t]} after`);
      if (left.length) throw new Error(`dom154 test left residue behind: ${left.join('; ')}`);
    } finally { await monitor.end(); }
  });

  /* ── 1 · the cause ───────────────────────────────────────────────────────────────────────── */
  describe('the order the shipment rows are written in', () => {
    it('is one fixed order, ascending by house record, on every plan the planner can be pushed to', async () => {
      const expected = (await monitor.query(
        `select hr.id::text as id from public.house_records hr where hr.billing_customer_id=$1 order by hr.id`, [shipments.rel])).rows.map((x) => x.id);
      expect(expected.length, 'the seeded customer has several lorry receipts').toBeGreaterThan(2);
      for (const p of PROFILES) {
        expect(shipmentOrders.get(p.name), `rows written on the "${p.name}" plan`).toEqual(expected);
      }
    });
  });

  /* ── 2 · the crash, made to happen on purpose ────────────────────────────────────────────── */
  describe('two refreshes of the same customer, each caught holding the row the other wants next', () => {
    let result: Collision;
    beforeAll(async () => { result = await collide(monitor, shipments, pickCollision(shipmentOrders)); }, 60_000);

    it('neither is killed as a deadlock victim, and both complete', () => {
      const codes = [result.first, result.second].map((o) => (o.ok ? 'ok' : `${o.code}: ${o.message}`));
      expect(codes).toEqual(['ok', 'ok']);
    });

    it('the later one queued at the per-customer lock before it wrote anything', () => {
      expect(result.waitedOn).toEqual({ type: 'Lock', event: 'advisory' });
    });

    it('left the projection whole', () => {
      expect(result.rowsAfter).toBe(shipmentOrders.get(P_DEFAULT.name)!.length);
    });
  });

  /* ── 3 · the neighbours: no shipment rows to serialise on ────────────────────────────────── */
  describe('the same for a customer with invoices and no shipments', () => {
    let result: Collision;
    beforeAll(async () => { result = await collide(monitor, finance, pickCollision(financeOrders)); }, 60_000);

    it('neither is killed as a deadlock victim, and both complete', () => {
      const codes = [result.first, result.second].map((o) => (o.ok ? 'ok' : `${o.code}: ${o.message}`));
      expect(codes).toEqual(['ok', 'ok']);
    });

    it('the later one queued at the per-customer lock before it wrote anything', () => {
      expect(result.waitedOn).toEqual({ type: 'Lock', event: 'advisory' });
    });

    it('left all five invoices projected', () => {
      expect(result.rowsAfter).toBe(5);
    });
  });

  /* ── 4 · volume ──────────────────────────────────────────────────────────────────────────── */
  describe('many concurrent rounds on two different plans', () => {
    for (const which of ['shipments', 'finance'] as const) {
      it(`produce no deadlock for the customer with ${which === 'shipments' ? 'shipments' : 'invoices and no shipments'}`, async () => {
        const s = which === 'shipments' ? shipments : finance;
        const { deadlocks, failures } = await burst(s, 40, pickCollision(which === 'shipments' ? shipmentOrders : financeOrders));
        expect(deadlocks, `deadlock victims in 40 rounds on ${s.label}`).toBe(0);
        expect(failures).toEqual([]);
      }, 120_000);
    }
  });

  /* ── 5 · the real thing: one connection past its fifth call, one fresh, no steering ───────── */
  describe('a pooled connection past its fifth call, and a fresh one, refreshing together', () => {
    it('never produces a deadlock over 40 rounds', async () => {
      const ROUNDS = 40;
      const warm = await open();
      let deadlocks = 0; const failures: string[] = [];
      try {
        // past the five custom-plan calls, so this connection is on the reusable plan from here on
        for (let i = 0; i < 7; i++) {
          await beginAs(warm, nilgiriUser);
          expect((await refresh(warm, shipments.rel)).ok).toBe(true);
          await warm.query('commit');
        }
        for (let r = 0; r < ROUNDS; r++) {
          const fresh = await open();                       // a connection on its first call: custom plan
          try {
            await beginAs(warm, nilgiriUser); await beginAs(fresh, nilgiriUser);
            const [w, f] = await Promise.all([request(warm, shipments.rel), request(fresh, shipments.rel)]);
            for (const o of [w, f]) if (!o.ok) { failures.push(`${o.code}: ${o.message}`); if (o.code === DEADLOCK) deadlocks++; }
          } finally { await fresh.end(); }
        }
      } finally { await warm.end(); }
      expect(deadlocks, `deadlock victims in ${ROUNDS} rounds`).toBe(0);
      expect(failures).toEqual([]);
    }, 120_000);
  });
  /* ── 6 · the wrapper: the carrier-wide refresh takes the per-customer locks in one order ───── */
  describe('the carrier-wide refresh (refresh_portal_projection_for_lsp)', () => {
    it('visits the carrier\'s customers in ascending id order on every plan', async () => {
      const expected = (await monitor.query(
        `select cr.id::text as id from public.customer_relationships cr
          where cr.lsp_account_id=$1 and cr.customer_status='active' and cr.lsp_account_id <> cr.customer_account_id
            and cr.id in (select billing_customer_id from public.house_records union select billing_customer_id from public.customer_invoices where status='issued')
          order by cr.id`, [lspId])).rows.map((x) => x.id);
      expect(expected.length, 'the carrier has several customers with something to project, among them the fixture').toBeGreaterThan(3);
      expect(expected).toContain(finance.rel);
      for (const p of PROFILES) {
        expect(lspOrders.get(p.name), `customers visited on the "${p.name}" plan`).toEqual(expected);
      }
    });

    it('two carrier-wide refreshes, each caught holding the customer the other wants next, take turns', async () => {
      const r = await collideCarrier(monitor, lspId, meenaUser, pickCollision(lspOrders));
      const codes = [r.first, r.second].map((o) => (o.ok ? 'ok' : `${o.code}: ${o.message}`));
      expect(codes).toEqual(['ok', 'ok']);
    }, 60_000);

    it('many concurrent rounds on two different plans produce no deadlock', async () => {
      const a = await open(), b = await open();
      const pick = pickCollision(lspOrders);
      let deadlocks = 0; const failures: string[] = [];
      try {
        for (let r = 0; r < 20; r++) {
          await beginAs(a, meenaUser, pick.a); await beginAs(b, meenaUser, pick.b);
          const [oa, ob] = await Promise.all([request(a, lspId, 'refresh_portal_projection_for_lsp'), request(b, lspId, 'refresh_portal_projection_for_lsp')]);
          for (const o of [oa, ob]) if (!o.ok) { failures.push(`${o.code}: ${o.message}`); if (o.code === DEADLOCK) deadlocks++; }
        }
      } finally { await Promise.all([a.end(), b.end()]); }
      expect(deadlocks, 'deadlock victims in 20 carrier-wide rounds').toBe(0);
      expect(failures).toEqual([]);
    }, 120_000);
  });
  /* ── 7 · the demo API: a seat with two customers refreshes them in one order ──────────────── */
  describe('the demo API refreshing a seat that is a customer twice over (refreshOwn)', () => {
    it('a seat with a role on two customer accounts of one carrier holds two relationships under one carrier name', async () => {
      const c = await open();
      try {
        await beginAs(c, nilgiriUser);
        const rels = await relationships((sql, p) => c.query(sql, p as any[]));
        expect(rels.map((r: any) => r.customer_relationship_id).sort()).toEqual([nilgiriRel, finance.rel].sort());
        expect(new Set(rels.map((r: any) => r.carrier_name)).size, 'one carrier name over both rows, so carrier_name order does not fix their order').toBe(1);
      } finally { await c.query('rollback').catch(() => {}); await c.end(); }
    });

    it('two page reads that hold those relationships in opposite orders take turns', async () => {
      const [lo, hi] = [nilgiriRel, finance.rel].sort() as [string, string];
      const a = await open(), b = await open();
      let release!: () => void; const gate = new Promise<void>((r) => { release = r; });
      let firstDone!: () => void; const firstRefreshed = new Promise<void>((r) => { firstDone = r; });
      let calls = 0;
      // read A stops, holding what it has taken, right after its first refresh: the moment a second read can arrive
      const qA = async (sql: string, p?: unknown[]) => { const r = await a.query(sql, p as any[]); if (++calls === 1) { firstDone(); await gate; } return r; };
      const qB = (sql: string, p?: unknown[]) => b.query(sql, p as any[]);
      const whole = async (c: Client, q: typeof qA, order: string[]): Promise<Outcome> => {
        let o: Outcome;
        try { await refreshOwn(q, order.map((customer_relationship_id) => ({ customer_relationship_id }))); o = { ok: true }; }
        catch (e: any) { o = { ok: false, code: e?.code, message: String(e?.message) }; }
        await finish(c, o);
        return o;
      };
      try {
        const bPid = (await b.query('select pg_backend_pid() as p')).rows[0].p as number;
        await beginAs(a, nilgiriUser); await beginAs(b, nilgiriUser);
        const pa = whole(a, qA, [lo, hi]);          // ascending, as a plan might hand them out
        await firstRefreshed;
        const pb = whole(b, qB, [hi, lo]);          // descending, as another plan might
        await waitBlocked(monitor, bPid);
        release();
        const codes = (await Promise.all([pa, pb])).map((o) => (o.ok ? 'ok' : `${o.code}: ${o.message}`));
        expect(codes).toEqual(['ok', 'ok']);
      } finally {
        release();
        await Promise.all([a.query('rollback').catch(() => {}), b.query('rollback').catch(() => {})]);
        await Promise.all([a.end(), b.end()]);
      }
    }, 60_000);
  });

  /* ── 8 · the side door: the finance writer called directly ───────────────────────────────── */
  describe('the finance writer (refresh_portal_finance) called directly for a customer with invoices and no shipments', () => {
    let result: Collision;
    beforeAll(async () => { result = await collide(monitor, financeDirect, pickCollision(financeDirectOrders)); }, 60_000);

    it('two direct calls, each caught holding the invoice the other wants next, take turns', () => {
      const codes = [result.first, result.second].map((o) => (o.ok ? 'ok' : `${o.code}: ${o.message}`));
      expect(codes).toEqual(['ok', 'ok']);
    });

    it('the later one queued at the per-customer lock before it wrote anything', () => {
      expect(result.waitedOn).toEqual({ type: 'Lock', event: 'advisory' });
    });

    it('many concurrent direct calls on two different plans produce no deadlock', async () => {
      const { deadlocks, failures } = await burst(financeDirect, 40, pickCollision(financeDirectOrders));
      expect(deadlocks, 'deadlock victims in 40 direct rounds').toBe(0);
      expect(failures).toEqual([]);
    }, 120_000);

    it('a seat without write rights, left idle in the aborted transaction, holds no lock: another session refreshes the same customer within seconds', async () => {
      // The seats that can see this relationship but cannot write the projection: the carrier's staff, and a seat with a role on the customer account.
      for (const seat of [meenaUser, nilgiriUser]) {
        const x = await open(), y = await open();
        try {
          const xPid = (await x.query('select pg_backend_pid() as p')).rows[0].p as number;
          await beginAs(x, seat);
          const refused = await refresh(x, finance.rel, 'refresh_portal_finance');
          expect(refused.ok).toBe(false);
          expect(refused.ok ? '' : refused.code, 'refused at its first write').toBe('42501');
          // X now sits idle in the aborted transaction, as a client that never sends ROLLBACK would
          const state = (await monitor.query(`select state from pg_stat_activity where pid=$1`, [xPid])).rows[0].state;
          expect(state).toBe('idle in transaction (aborted)');
          // Y, the owner, refreshes the same customer. It must not queue behind X.
          const yDone = y.query(`select public.refresh_portal_finance($1)`, [finance.rel]).then(() => 'completed' as const);
          const verdict = await Promise.race([yDone, sleep(5_000).then(() => 'blocked' as const)]);
          const waits = verdict === 'blocked'
            ? (await monitor.query(`select wait_event_type as t, wait_event as e from pg_stat_activity where state='active' and query like '%refresh_portal_finance%'`)).rows
            : [];
          expect(verdict, `a refresh by the owner while a seat is left in an aborted transaction (waiting on: ${JSON.stringify(waits)})`).toBe('completed');
          expect((await monitor.query(`select count(*)::int as n from pg_locks where pid=$1 and locktype='advisory'`, [xPid])).rows[0].n,
            'advisory locks held by the refused seat').toBe(0);
        } finally {
          await x.query('rollback').catch(() => {});
          await Promise.all([x.end(), y.end()]);
        }
      }
    }, 60_000);
  });
});
