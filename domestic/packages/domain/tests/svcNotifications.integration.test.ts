/**
 * TRZ-SVC · go-live criterion 2 end to end on the REAL schema:
 * MAWB entry → PRE_ALERT_GENERATED → one rendered document per master → dispatch rows for the
 * configured recipients (customer + destination agent) → PRE_ALERT_SENT, plus milestone routing,
 * idempotency and cross-tenant isolation.
 *
 * Needs a seeded clean-room database (TRIZEL_TEST_DB) and the demo API on TRIZEL_API_BASE, exactly
 * like packages/demo-api/demoApi.integration.test.ts. It runs AFTER that suite in
 * scripts/cleanroom-verify.sh, in its own vitest invocation, so the two never race on fixtures.
 * That ordering is belt and braces, not the guarantee. Every fixture this suite touches is its own,
 * in both directions: the LRs it ADVANCES are 000956 and 000958, and the Delhi master it READS a
 * pre-alert from is AI-717 with its LR 000957 - all from the 000956-000959 block it claims. It moves
 * nothing another suite asserts about, and needs nothing another suite produces.
 * Nothing is sent anywhere: the email channel is the DemoSink.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';

const BASE = process.env.TRIZEL_API_BASE;
const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DBNAME);
const V = { 'x-contract-version': '2' };
const uuid = () => crypto.randomUUID();

let db: Client;
let ops: any, otherOps: any, ravi: any;
let ms2: string, msDel: string, teamId: string;
let lrOutForDelivery: { id: string; lr_number: string; billing_customer_id: string };
let lrPickedUp: { id: string; lr_number: string; billing_customer_id: string };

const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });
async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) });
  expect(r.status, `login ${u}`).toBe(200);
  return r.json();
}
async function cmd(tok: string, body: any) {
  const r = await fetch(`${BASE}/commands`, { method: 'POST', headers: H(tok), body: JSON.stringify(body) });
  expect(r.status).toBe(200); return r.json();
}
/** The ops desktop's own command surface (routes/ops.ts) - DepartForAirport lives here, not /commands. */
async function opsCmd(tok: string, body: any) {
  const r = await fetch(`${BASE}/ops/commands`, { method: 'POST', headers: H(tok), body: JSON.stringify(body) });
  expect(r.status).toBe(200); return r.json();
}
async function get(tok: string, path: string) {
  const r = await fetch(`${BASE}${path}`, { headers: H(tok) });
  expect(r.status, path).toBe(200); return r.json();
}
async function runProcessor(tok: string) {
  const r = await fetch(`${BASE}/svc/outbox/run`, { method: 'POST', headers: H(tok), body: '{}' });
  expect(r.status).toBe(200); return r.json();
}
const counts = async () => (await db.query(
  `select (select count(*)::int from public.pre_alerts) as pre_alerts,
          (select count(*)::int from public.notification_dispatches) as dispatches,
          (select count(*)::int from public.domain_events where event_type='PRE_ALERT_SENT') as sent_events,
          (select count(*)::int from public.outbox where processed_at is null) as unprocessed`)).rows[0];

d('SVC · pre-alert dispatch, notifications and the DSR', () => {
  beforeAll(async () => {
    db = new Client({ database: DBNAME }); await db.connect();
    ops = await login('ops', 'control');
    otherOps = await login('other_ops', 'control');
    ravi = await login('ravi', 'pickup');
    teamId = (await db.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    ms2 = (await db.query(`select id from public.master_shipments where account_id=$1 and flight_number='6E-332'`, [teamId])).rows[0].id;
    // The Delhi master for the routing case, and this lane's own (seed-demo-svc.sql, MAWB already on
    // it). It used to be AI-101, the base/mobile master, which is seeded with NO MAWB - the mobile
    // suite's AssignMAWB case is the only thing that gives it one, so this suite silently required
    // that suite to have run first and failed "expected 0 to be greater than 0" when it had not.
    msDel = (await db.query(`select id from public.master_shipments where account_id=$1 and flight_number='AI-717'`, [teamId])).rows[0].id;
    // This lane's OWN delivery fixture, seeded by scripts/seed-demo-svc.sql from the 000956-000959
    // block it claims. It used to take "the lowest-numbered out_for_delivery LR", which resolved to
    // 000953 - a PORTAL row - and delivered it out from under the portal suite's journey case, which
    // asserts that LR still reads "Out for delivery". Nothing collided at seed time; only the order
    // the two suites happened to run in kept both green. See LR MUTATION OWNERSHIP in seed-demo.sql.
    lrOutForDelivery = (await db.query(
      `select id, lr_number, billing_customer_id from public.house_records
        where account_id=$1 and lr_number=$2 and status='out_for_delivery'`,
      [teamId, 'BLIS/MAA/26/000956'])).rows[0];
    if (!lrOutForDelivery) throw new Error('fixture: BLIS/MAA/26/000956 is missing or is no longer out_for_delivery - this suite owns it, so nothing else should have moved it');
    // This lane's OWN picked_up fixture (AT-DECA-007), from the same 000956-000959 block: the one
    // event DepartForAirport can legally emit needs a picked_up LR, distinct from the delivery
    // fixture above which is already past that state.
    lrPickedUp = (await db.query(
      `select id, lr_number, billing_customer_id from public.house_records
        where account_id=$1 and lr_number=$2 and status='picked_up'`,
      [teamId, 'BLIS/MAA/26/000958'])).rows[0];
    if (!lrPickedUp) throw new Error('fixture: BLIS/MAA/26/000958 is missing or is no longer picked_up - this suite owns it, so nothing else should have moved it');
  });
  afterAll(async () => { await db.end(); });

  it('the other tenant\'s processor sees none of this tenant\'s backlog', async () => {
    const before = await counts();
    expect(before.unprocessed, 'the demo run left events to drain').toBeGreaterThan(0);
    const summary = await runProcessor(otherOps.access_token);
    expect(summary.claimed).toBe(0);
    expect(summary.dispatchesCreated).toBe(0);
    expect(summary.preAlertsCreated).toBe(0);
    const after = await counts();
    expect(after.unprocessed).toBe(before.unprocessed);       // the backlog is untouched: RLS, not luck
  });

  it('MAWB entry emits PRE_ALERT_GENERATED per linked LR (the producer\'s grain, unchanged)', async () => {
    const mawb = (await db.query(`select mawb_number from public.master_shipments where id=$1`, [ms2])).rows[0].mawb_number;
    const linked = (await db.query(`select count(*)::int as n from public.house_records where master_shipment_id=$1`, [ms2])).rows[0].n;
    expect(linked).toBeGreaterThan(1);                        // a master carrying several LRs is the point
    const before = (await db.query(`select count(*)::int as n from public.domain_events where event_type='PRE_ALERT_GENERATED'`)).rows[0].n;
    const r = await cmd(ops.access_token, { operation_id: uuid(), entity_type: 'master_shipment', entity_id: ms2, command_type: 'AssignMAWB', payload: { master_shipment_id: ms2, mawb_number: mawb } });
    expect(r.result).toBe('ACCEPTED');
    const after = (await db.query(`select count(*)::int as n from public.domain_events where event_type='PRE_ALERT_GENERATED'`)).rows[0].n;
    expect(after - before).toBe(linked);
  });

  it('the processor folds them into ONE document per master, dispatches to the customer AND the destination agent, and emits PRE_ALERT_SENT once', async () => {
    const summary = await runProcessor(ops.access_token);
    expect(summary.errors).toEqual([]);
    expect(summary.preAlertsCreated).toBeGreaterThan(0);

    // exactly one pre-alert per (master, MAWB), whatever the grain of the events that triggered it
    const perMaster = (await db.query(`select master_shipment_id, count(*)::int as n from public.pre_alerts group by 1`)).rows;
    for (const row of perMaster) expect(row.n, `master ${row.master_shipment_id}`).toBe(1);

    const pa = (await db.query(`select * from public.pre_alerts where master_shipment_id=$1`, [ms2])).rows[0];
    expect(pa.reference).toMatch(/^PA\/\d{2}\/\d{6}$/);
    const lrNumbers = (await db.query(`select lr_number from public.house_records where master_shipment_id=$1 order by lr_number`, [ms2])).rows.map((r) => r.lr_number);
    for (const n of lrNumbers) expect(pa.rendered_body, `document must carry ${n}`).toContain(n);
    expect(pa.rendered_body).toContain(pa.mawb_number);
    expect(pa.house_record_ids.length).toBe(lrNumbers.length);
    expect(pa.source_event_ids.length).toBeGreaterThanOrEqual(lrNumbers.length);   // the per-LR events it was folded from

    const dispatches = (await db.query(
      `select d.recipient, d.recipient_role, d.channel::text as channel, d.status::text as status, d.rendered_body, d.rendered_subject
       from public.notification_dispatches d where d.pre_alert_id=$1 order by d.recipient`, [pa.id])).rows;
    const agents = dispatches.filter((x) => x.recipient_role === 'destination_agent');
    const customers = dispatches.filter((x) => x.recipient_role === 'customer');
    expect(agents.length, 'the destination agent is a recipient (docs/pre-alert-template.md A.4)').toBe(1);
    expect(customers.length, 'every customer with LRs on this master').toBeGreaterThanOrEqual(2);
    expect(dispatches.every((x) => x.status === 'sent')).toBe(true);

    // the agent handles the whole MAWB; a customer sees only its own LRs
    for (const n of lrNumbers) expect(agents[0]!.rendered_body).toContain(n);
    for (const c of customers) {
      const mine = (await db.query(
        `select hr.lr_number from public.house_records hr
         join public.customer_contacts ct on ct.customer_id = hr.billing_customer_id
         where hr.master_shipment_id=$1 and lower(ct.email)=$2`, [ms2, c.recipient])).rows.map((r) => r.lr_number);
      expect(mine.length).toBeGreaterThan(0);
      for (const n of mine) expect(c.rendered_body).toContain(n);
      for (const n of lrNumbers.filter((x) => !mine.includes(x))) expect(c.rendered_body, 'no other customer\'s LR leaks into this copy').not.toContain(n);
    }

    // PRE_ALERT_SENT: once per document, carrying its recipients
    const sent = (await db.query(`select payload from public.domain_events where event_type='PRE_ALERT_SENT' and entity_id=$1`, [ms2])).rows;
    expect(sent.length).toBe(1);
    expect(sent[0]!.payload.pre_alert_id).toBe(pa.id);
    expect(sent[0]!.payload.recipients.length).toBe(dispatches.length);
    // TRZ-297: the event names the dispatch, channel, role and status, and NEVER the address. domain_events is readable by every seat
    // of the tenant, so an address copied into the payload is an address a driver reads.
    const addresses = dispatches.map((x: any) => x.recipient).filter(Boolean) as string[];
    expect(addresses.length, 'there are addresses to look for').toBeGreaterThan(0);
    for (const r of sent[0]!.payload.recipients) expect(Object.keys(r).sort()).toEqual(['channel', 'dispatch_id', 'role', 'status']);
    for (const a of addresses) expect(JSON.stringify(sent[0]!.payload), `the PRE_ALERT_SENT payload must not hold ${a}`).not.toContain(a);
    expect((await db.query(`select status, sent_at from public.pre_alerts where id=$1`, [pa.id])).rows[0]).toMatchObject({ status: 'sent' });
  });

  it('routes by lane: the Mumbai destination agent is not sent the Delhi master\'s pre-alert', async () => {
    const del = (await db.query(
      `select d.recipient_role from public.notification_dispatches d
       join public.pre_alerts pa on pa.id = d.pre_alert_id where pa.master_shipment_id=$1`, [msDel])).rows;
    expect(del.length, 'the Delhi master was dispatched too').toBeGreaterThan(0);
    expect(del.some((r) => r.recipient_role === 'destination_agent'), 'no agent is configured for DEL').toBe(false);
  });

  it('a delivery milestone produces one dispatch per enabled config for that customer', async () => {
    const before = (await db.query(`select count(*)::int as n from public.notification_dispatches`)).rows[0].n;
    const r = await cmd(ops.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrOutForDelivery.id, command_type: 'ConfirmDelivery',
      payload: { lr_id: lrOutForDelivery.id, delivered_at: new Date().toISOString(), recipient_name: 'Dr Meera Iyer' } });
    expect(r.result).toBe('ACCEPTED');
    const summary = await runProcessor(ops.access_token);
    expect(summary.errors).toEqual([]);

    const enabled = (await db.query(
      `select channel::text as channel from public.notification_configs
        where customer_id=$1 and event_type='DELIVERY_COMPLETED' and enabled order by channel`, [lrOutForDelivery.billing_customer_id])).rows.map((x) => x.channel);
    expect(enabled.length).toBeGreaterThan(0);
    const made = (await db.query(
      `select channel::text as channel, recipient, status::text as status, rendered_body
       from public.notification_dispatches where event_id=$1 order by channel`, [r.server_version])).rows;
    expect(made.map((x) => x.channel)).toEqual(enabled);       // one per enabled channel, no more
    expect(made.every((x) => x.status === 'sent')).toBe(true);
    for (const m of made) {
      expect(m.rendered_body).toContain(lrOutForDelivery.lr_number);
      expect(m.rendered_body).toContain('Dr Meera Iyer');
    }
    expect((await db.query(`select count(*)::int as n from public.notification_dispatches`)).rows[0].n).toBe(before + made.length);
  });

  it('AT-DECA-007 · TRUCK_DEPARTED dispatches to the configured recipients on in_app only, none on email, and renders the LR and the flight', async () => {
    const before = (await db.query(`select count(*)::int as n from public.notification_dispatches`)).rows[0].n;
    const r = await opsCmd(ops.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrPickedUp.id, command_type: 'DepartForAirport', payload: {} });
    expect(r.result).toBe('ACCEPTED');
    const summary = await runProcessor(ops.access_token);
    expect(summary.errors).toEqual([]);

    // docs/01 §19 "In transit to airport": airport team, ops · in-app only - no email config exists
    const configs = (await db.query(
      `select channel::text as channel from public.notification_configs
        where customer_id=$1 and event_type='TRUCK_DEPARTED' and enabled`, [lrPickedUp.billing_customer_id])).rows.map((x) => x.channel);
    expect(configs).toEqual(['in_app']);

    const made = (await db.query(
      `select channel::text as channel, recipient_role, status::text as status, rendered_body, rendered_subject
       from public.notification_dispatches where event_id=$1 order by recipient_role`, [r.server_version])).rows;
    // one dispatch per configured, reachable recipient (the ops contact + the destination agent) - none for
    // an unconfigured channel (email) or an unconfigured contact (finance)
    expect(made.length, 'one dispatch per configured recipient: ops + destination agent').toBe(2);
    expect(made.every((x) => x.channel === 'in_app'), 'no email dispatch for an unconfigured channel').toBe(true);
    expect(made.every((x) => x.status === 'sent')).toBe(true);
    expect(made.some((x) => x.recipient_role === 'customer'), 'ops contact resolves to role customer').toBe(true);
    expect(made.some((x) => x.recipient_role === 'destination_agent')).toBe(true);
    expect(made.some((x) => x.recipient_role === 'finance'), 'the finance contact is not configured for TRUCK_DEPARTED').toBe(false);
    for (const m of made) {
      expect(m.rendered_body).toContain(lrPickedUp.lr_number);
      expect(m.rendered_body).toContain('6E-332');   // the flight this LR's master carries (acceptance: "renders with the LR and the flight on it")
    }
    expect((await db.query(`select count(*)::int as n from public.notification_dispatches`)).rows[0].n).toBe(before + made.length);
  });

  it('is idempotent: a second processor run creates nothing (docs/06 §3.3)', async () => {
    const before = await counts();
    const summary = await runProcessor(ops.access_token);
    expect(summary.dispatchesCreated).toBe(0);
    expect(summary.preAlertsCreated).toBe(0);
    expect(summary.preAlertSentEmitted).toBe(0);
    expect(summary.sent).toBe(0);
    expect(await counts()).toEqual(before);
  });

  it('re-entering the same MAWB does not produce a second pre-alert document or a second send', async () => {
    const mawb = (await db.query(`select mawb_number from public.master_shipments where id=$1`, [ms2])).rows[0].mawb_number;
    const before = await counts();
    const r = await cmd(ops.access_token, { operation_id: uuid(), entity_type: 'master_shipment', entity_id: ms2, command_type: 'AssignMAWB', payload: { master_shipment_id: ms2, mawb_number: mawb } });
    expect(r.result).toBe('ACCEPTED');
    const summary = await runProcessor(ops.access_token);
    expect(summary.errors).toEqual([]);
    expect(summary.preAlertsCreated).toBe(0);
    expect(summary.dispatchesCreated).toBe(0);
    const after = await counts();
    expect(after.pre_alerts).toBe(before.pre_alerts);
    expect(after.dispatches).toBe(before.dispatches);
    expect(after.sent_events).toBe(before.sent_events);
  });

  it('cross-tenant: the other account sees no document, no dispatch and no DSR row of ours', async () => {
    const summary = await runProcessor(otherOps.access_token);
    expect(summary.claimed).toBe(0);
    expect(summary.dispatchesCreated).toBe(0);
    const theirs = await get(otherOps.access_token, '/svc/dispatches');
    expect(theirs.count).toBe(0);
    const theirPa = await get(otherOps.access_token, '/svc/pre-alerts');
    expect(theirPa.count).toBe(0);
    const theirDsr = await get(otherOps.access_token, '/svc/dsr');
    expect(theirDsr.rows.every((r: any) => !r.lr_number.startsWith('BLIS/'))).toBe(true);
    const ourDsr = await get(ops.access_token, '/svc/dsr');
    expect(ourDsr.rows.some((r: any) => r.lr_number.startsWith('BLIS/'))).toBe(true);
    expect(ourDsr.rows.every((r: any) => r.lr_number.startsWith('BLIS/'))).toBe(true);
  });

  it('SVC-05 · the DSR is the live operational data, filterable by date, customer, mode and status', async () => {
    const all = await get(ops.access_token, '/svc/dsr');
    expect(all.count).toBeGreaterThan(0);
    const withMawb = all.rows.filter((r: any) => r.mawb_number);
    expect(withMawb.length).toBeGreaterThan(0);
    expect(withMawb.every((r: any) => r.pre_alert_reference)).toBe(true);           // the pre-alert shows on the DSR row
    const sample = withMawb[0];
    for (const k of ['customer_name', 'mode', 'status', 'flight_number', 'etd', 'pieces', 'declared_weight', 'chargeable_weight', 'last_event_at']) {
      expect(sample, `DSR row must carry ${k}`).toHaveProperty(k);
    }
    const byStatus = await get(ops.access_token, `/svc/dsr?status=${sample.status}`);
    expect(byStatus.rows.every((r: any) => r.status === sample.status)).toBe(true);
    const byCustomer = await get(ops.access_token, `/svc/dsr?customer=${encodeURIComponent(sample.customer_code)}`);
    expect(byCustomer.count).toBeGreaterThan(0);
    expect(byCustomer.rows.every((r: any) => r.customer_code === sample.customer_code)).toBe(true);
    const byMode = await get(ops.access_token, `/svc/dsr?mode=${sample.mode}`);
    expect(byMode.rows.every((r: any) => r.mode === sample.mode)).toBe(true);
    const byDate = await get(ops.access_token, `/svc/dsr?date=${sample.activity_date_ist}`);
    expect(byDate.rows.some((r: any) => r.lr_number === sample.lr_number)).toBe(true);
    const none = await get(ops.access_token, '/svc/dsr?status=draft&mode=rail');
    expect(none.count).toBe(0);
  });

  it('SVC-02 · /svc/dispatches shows what each recipient was sent, and the processor is refused to a driver', async () => {
    const byLr = await get(ops.access_token, `/svc/dispatches?lr=${encodeURIComponent(lrOutForDelivery.lr_number)}`);
    expect(byLr.count).toBeGreaterThan(0);
    expect(byLr.rows.some((r: any) => r.kind === 'pre_alert')).toBe(true);          // the master's pre-alert reaches the LR view
    expect(byLr.rows.some((r: any) => r.kind === 'milestone')).toBe(true);
    expect(byLr.rows.every((r: any) => r.rendered_subject && r.rendered_body)).toBe(true);

    const denied = await fetch(`${BASE}/svc/outbox/run`, { method: 'POST', headers: H(ravi.access_token), body: '{}' });
    expect(denied.status).toBe(403);
    expect((await denied.json()).message).toMatch(/driver.*cannot run the notification processor/);
  });
});

if (!BASE || !DBNAME) describe('SVC notifications integration', () => { it.skip('set TRIZEL_API_BASE and TRIZEL_TEST_DB', () => {}); });
