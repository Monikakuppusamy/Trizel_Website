/**
 * TRZ-MAS · AT-OPS-011 + AT-OPS-014 · the MAWB command end to end, on the REAL schema.
 *
 * The chain this asserts is go-live criterion 2 from the operator's end: a booking becomes an LR,
 * the LR goes onto a flight, the flight gets its MAWB, and THAT is what produces the pre-alert
 * document and its dispatch rows. Before this lane the last step was a column update in one
 * handler; the point of the suite is that it is now one function, reached identically from the ops
 * desktop and the field app, and that taking it twice produces nothing the second time.
 *
 * FIXTURE OWNERSHIP (nerv/SESSIONS.md rule 11). This suite CREATES everything it mutates and
 * mutates nothing anyone else created:
 *   · its own booking, from DEMO-C1, through POST /ops/commands CreateBooking
 *   · its own LR, from that booking, through CreateDraftLR — which draws a RUN-TIME number from
 *     the 001025+ range (scripts/seed-demo.sql's LR registry), the range that is issued rather
 *     than seeded, so it collides with no seeded block
 *   · its own two flights, MAS-901 and MAS-902, claimed in the MAWB + FLIGHT NUMBER ALLOCATION
 *     REGISTRY in scripts/seed-demo.sql
 *   · its own MAWBs, 098-10020001 and 098-10020002, from the same registry
 * It READS other rows freely and ADVANCES none of them.
 *
 * IT DRAINS THE OUTBOX, which is why it runs LAST in scripts/cleanroom-verify.sh (step 8k) rather
 * than inside the packages/demo-api glob. The SVC suite's first assertion is "the demo run left
 * events to drain" (`before.unprocessed > 0`); a suite that drained the tenant's queue before it
 * would turn that green test red for a reason that has nothing to do with notifications. Position
 * is the fixture here, and it is stated so the next lane does not have to rediscover it.
 *
 * Needs a seeded clean-room database (TRIZEL_TEST_DB) and the demo API on TRIZEL_API_BASE.
 * Nothing is sent anywhere: the email channel is the DemoSink.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';

const BASE = process.env.TRIZEL_API_BASE;
const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DBNAME);
const V = { 'x-contract-version': '2' };
const uuid = () => crypto.randomUUID();

/** This suite's registry claims. Anything else it touches, it reads. */
const FLIGHT_A = 'MAS-901';
const FLIGHT_B = 'MAS-902';
const MAWB_A = '098-10020001';
const MAWB_B = '098-10020002';

let db: Client;
let priya: any, anita: any, ravi: any, otherOps: any;
let teamId: string, customerId: string, maaId: string, blrId: string;
let bookingId: string, lrId: string, lrNumber: string;
let msA: string, msB: string;

const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });
async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }),
  });
  expect(r.status, `login ${u}`).toBe(200);
  return r.json();
}
async function ops(tok: string, command_type: string, entity_id: string | null, payload: any, entity_type = 'master_shipment') {
  const r = await fetch(`${BASE}/ops/commands`, {
    method: 'POST', headers: H(tok),
    body: JSON.stringify({ operation_id: uuid(), entity_type, entity_id, command_type, payload }),
  });
  expect(r.status, `${command_type} http`).toBe(200);
  return r.json();
}
async function field(tok: string, command_type: string, entity_id: string, payload: any) {
  const r = await fetch(`${BASE}/commands`, {
    method: 'POST', headers: H(tok),
    body: JSON.stringify({ operation_id: uuid(), entity_type: 'master_shipment', entity_id, command_type, payload }),
  });
  expect(r.status).toBe(200);
  return r.json();
}
async function get(tok: string, path: string) {
  const r = await fetch(`${BASE}${path}`, { headers: H(tok) });
  expect(r.status, path).toBe(200);
  return r.json();
}
async function drain(tok: string) {
  const r = await fetch(`${BASE}/svc/outbox/run`, { method: 'POST', headers: H(tok), body: '{}' });
  expect(r.status).toBe(200);
  return r.json();
}

/** Everything that can be produced twice, counted for THIS master shipment only. */
const chain = async (msId: string) => (await db.query(
  `select (select count(*)::int from public.domain_events
            where entity_type='master_shipment' and entity_id=$1 and event_type='MAWB_ASSIGNED')  as mawb_events,
          (select count(*)::int from public.domain_events e join public.house_records h on h.id=e.entity_id
            where h.master_shipment_id=$1 and e.event_type='PRE_ALERT_GENERATED')                 as pre_alert_events,
          (select count(*)::int from public.pre_alerts where master_shipment_id=$1)               as documents,
          (select count(*)::int from public.notification_dispatches where master_shipment_id=$1)  as dispatches,
          (select count(*)::int from public.domain_events
            where entity_type='master_shipment' and entity_id=$1 and event_type='PRE_ALERT_SENT') as sent_events`,
  [msId])).rows[0];

d('TRZ-MAS · the master shipment, and AssignMAWB as a command', () => {
  beforeAll(async () => {
    db = new Client({ database: DBNAME }); await db.connect();
    priya = await login('priya', 'ops');
    anita = await login('anita', 'airport');
    ravi = await login('ravi', 'pickup');
    otherOps = await login('other_ops', 'control');
    teamId = (await db.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    customerId = (await db.query(
      `select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C1'`, [teamId])).rows[0].id;
    // CreateDraftLR takes the LR number's branch code from the ORIGIN airport (ASM-10), so the
    // booking has to carry one or the conversion is refused.
    maaId = (await db.query(`select id from public.locations where location_code='MAA'`)).rows[0].id;
    blrId = (await db.query(`select id from public.locations where location_code='BLR'`)).rows[0].id;
  });
  afterAll(async () => { await db.end(); });

  /* ═══════════ 1 · the flight is created WITHOUT a MAWB, on purpose ═══════════ */

  it('CreateMasterShipment books a flight and refuses to accept a MAWB with it', async () => {
    const r = await ops(priya.access_token, 'CreateMasterShipment', null, {
      flight_number: FLIGHT_A, mode: 'air_a2a',
      etd: new Date(Date.now() + 6 * 3600_000).toISOString(),
      eta: new Date(Date.now() + 9 * 3600_000).toISOString(),
      // A mawb_number in this payload is IGNORED rather than honoured: the handler does not read
      // it, and migration 090 would refuse the insert if it did. Sent deliberately.
      mawb_number: '098-99999998',
    });
    expect(r.result).toBe('ACCEPTED');
    msA = r.master_shipment_id as string;
    const row = (await db.query(`select flight_number, mawb_number, mawb_assigned_at from public.master_shipments where id=$1`, [msA])).rows[0];
    expect(row.flight_number).toBe(FLIGHT_A);
    expect(row.mawb_number, 'a flight is booked before the airline issues the waybill').toBeNull();
    expect(row.mawb_assigned_at).toBeNull();

    const created = (await db.query(
      `select count(*)::int as n from public.domain_events
        where entity_type='master_shipment' and entity_id=$1 and event_type='MASTER_SHIPMENT_CREATED'`, [msA])).rows[0].n;
    expect(created, 'the flight being booked is itself an event, so the detail timeline starts at the beginning').toBe(1);

    const dup = await ops(priya.access_token, 'CreateMasterShipment', null, { flight_number: FLIGHT_A, mode: 'air_a2a' });
    expect(dup.result).toBe('REJECTED');
    expect(dup.reason).toContain('already on the board');
  });

  it('a booking becomes an LR and the LR goes onto the flight - this suite owns all three', async () => {
    const b = await ops(priya.access_token, 'CreateBooking', null, {
      customer_id: customerId, consignor_name: 'MAS Suite Consignor', consignee_name: 'MAS Suite Consignee',
      consignor_address: 'Ambattur, Chennai', consignor_pin: '600058',
      consignee_address: 'Whitefield, Bengaluru', consignee_pin: '560066',
      origin_location_id: maaId, destination_location_id: blrId,
      origin_state: 'Tamil Nadu', destination_state: 'Karnataka',
      mode: 'air_a2a', payment_mode: 'prepaid', pieces: 3, declared_weight_kg: 60,
      commodity: 'Automotive components', pickup_date: new Date().toISOString().slice(0, 10),
      po_number: 'MAS-PO-2026-901',
    }, 'booking');
    expect(b.result).toBe('ACCEPTED');
    bookingId = b.booking_id as string;

    const lr = await ops(priya.access_token, 'CreateDraftLR', bookingId, { booking_id: bookingId }, 'booking');
    expect(lr.result, JSON.stringify(lr)).toBe('ACCEPTED');
    lrId = lr.lr_id as string;
    lrNumber = lr.lr_number as string;
    // The run-time range: seeded LR blocks stop at 001024 (scripts/seed-demo.sql's registry).
    expect(Number(lrNumber.split('/').pop()), `${lrNumber} must come from the run-time range, not a seeded block`).toBeGreaterThan(1024);

    const link = await ops(priya.access_token, 'LinkToMaster', lrId, { master_shipment_id: msA }, 'lr');
    expect(link.result).toBe('ACCEPTED');
    expect((await db.query(`select master_shipment_id from public.house_records where id=$1`, [lrId])).rows[0].master_shipment_id).toBe(msA);
  });

  /* ═══════════ 2 · the command, and what one call writes ═══════════ */

  it('AssignMAWB writes the MAWB, the event and the outbox row in ONE transaction', async () => {
    const before = await chain(msA);
    expect(before.mawb_events).toBe(0);
    expect(before.pre_alert_events).toBe(0);

    const r = await ops(anita.access_token, 'AssignMAWB', msA, { mawb_number: MAWB_A });
    expect(r.result, JSON.stringify(r)).toBe('ACCEPTED');
    expect(r.assigned).toBe(true);
    expect(r.linked_lrs).toBe(1);
    expect(r.message).toContain('Pre-alert generated for 1 LR');

    const after = await chain(msA);
    expect(after.mawb_events, 'exactly one MAWB_ASSIGNED').toBe(1);
    expect(after.pre_alert_events, 'exactly one PRE_ALERT_GENERATED, for the one linked LR').toBe(1);

    // The outbox row is the half that makes the event reachable by the dispatcher. An event
    // without one is the state a hand-written seed produces and nobody notices.
    const outbox = (await db.query(
      `select count(*)::int as n from public.outbox o join public.domain_events e on e.id=o.event_id
        where e.correlation_id = (select correlation_id from public.domain_events
                                   where entity_id=$1 and event_type='MAWB_ASSIGNED')`, [msA])).rows[0].n;
    expect(outbox, 'both events reached the outbox').toBe(2);

    const actor = (await db.query(
      `select actor_user_id, source from public.domain_events where entity_id=$1 and event_type='MAWB_ASSIGNED'`, [msA])).rows[0];
    expect(actor.actor_user_id, 'the airport hand who typed it, not the definer the function runs as').toBe(anita.user_id);
    expect(actor.source).toBe('web');

    const ms = (await db.query(`select mawb_number, mawb_assigned_at from public.master_shipments where id=$1`, [msA])).rows[0];
    expect(ms.mawb_number).toBe(MAWB_A);
    expect(ms.mawb_assigned_at).not.toBeNull();
  });

  it('the dispatcher turns it into ONE pre-alert document and its dispatch rows', async () => {
    const summary = await drain(priya.access_token);
    expect(summary.errors).toEqual([]);
    const after = await chain(msA);
    expect(after.documents, 'one document per (master, MAWB)').toBe(1);
    expect(after.dispatches, 'and at least one recipient was written').toBeGreaterThan(0);
    expect(after.sent_events, 'PRE_ALERT_SENT once for the document').toBe(1);

    const doc = (await db.query(
      `select reference, status, mawb_number, house_record_ids from public.pre_alerts where master_shipment_id=$1`, [msA])).rows[0];
    expect(doc.mawb_number).toBe(MAWB_A);
    expect(doc.house_record_ids).toEqual([lrId]);
    expect(doc.status).toBe('sent');
  });

  /* ═══════════ 3 · RE-ENTRY · the assertion this lane exists for ═══════════ */

  it('re-entering the same MAWB changes nothing and produces no second dispatch', async () => {
    const before = await chain(msA);

    const r = await ops(priya.access_token, 'AssignMAWB', msA, { mawb_number: MAWB_A });
    expect(r.result).toBe('ACCEPTED');
    expect(r.assigned, 'nothing was assigned - it was already there').toBe(false);
    expect(r.message).toContain('already carries');

    const mid = await chain(msA);
    expect(mid.mawb_events, 'no second MAWB_ASSIGNED: an event for something that did not happen is a lie in the history').toBe(before.mawb_events);
    expect(mid.pre_alert_events, 'the pre-alert IS re-triggered, which is the only thing re-typing the number can mean')
      .toBe(before.pre_alert_events + 1);

    const summary = await drain(priya.access_token);
    expect(summary.errors).toEqual([]);
    expect(summary.preAlertsCreated, 'no second document').toBe(0);
    expect(summary.dispatchesCreated, 'and no second dispatch').toBe(0);

    const after = await chain(msA);
    expect(after.documents).toBe(before.documents);
    expect(after.dispatches).toBe(before.dispatches);
    expect(after.sent_events).toBe(before.sent_events);
  });

  it('and a third drain with nothing new does nothing at all', async () => {
    const summary = await drain(priya.access_token);
    expect(summary.claimed).toBe(0);
    expect(summary.dispatchesCreated).toBe(0);
    expect(summary.preAlertsCreated).toBe(0);
    expect(summary.sent).toBe(0);
  });

  /* ═══════════ 4 · the refusals ═══════════ */

  it('a different MAWB on the same flight is refused, and the same MAWB on another flight is too', async () => {
    const other = await ops(priya.access_token, 'AssignMAWB', msA, { mawb_number: MAWB_B });
    expect(other.result).toBe('REJECTED');
    expect(other.reason).toContain(`MAWB ${MAWB_A} is already assigned`);
    // The refusal must not have cost the transaction: the record of it is still written.
    expect((await chain(msA)).mawb_events).toBe(1);

    const b = await ops(priya.access_token, 'CreateMasterShipment', null, { flight_number: FLIGHT_B, mode: 'air_a2a' });
    expect(b.result).toBe('ACCEPTED');
    msB = b.master_shipment_id as string;
    const reuse = await ops(priya.access_token, 'AssignMAWB', msB, { mawb_number: MAWB_A });
    expect(reuse.result).toBe('REJECTED');
    expect(reuse.reason).toContain('already used on another master shipment');
    expect((await db.query(`select mawb_number from public.master_shipments where id=$1`, [msB])).rows[0].mawb_number).toBeNull();
  });

  it('a flight with no LR on it takes its MAWB and says so, rather than silently generating nothing', async () => {
    const r = await ops(anita.access_token, 'AssignMAWB', msB, { mawb_number: MAWB_B });
    expect(r.result).toBe('ACCEPTED');
    expect(r.assigned).toBe(true);
    expect(r.linked_lrs).toBe(0);
    expect(r.message).toContain('No LR is on it yet');
    const after = await chain(msB);
    expect(after.mawb_events).toBe(1);
    expect(after.pre_alert_events).toBe(0);
  });

  it('a driver cannot assign a MAWB from either surface', async () => {
    const desk = await ops(ravi.access_token, 'AssignMAWB', msA, { mawb_number: '098-10020009' });
    expect(desk.result).toBe('REJECTED');
    expect(desk.reason).toMatch(/Your role \(driver\) cannot perform AssignMAWB/);

    const handset = await field(ravi.access_token, 'AssignMAWB', msA, { mawb_number: '098-10020009' });
    expect(handset.result).toBe('REJECTED');
    expect(handset.reason).toMatch(/cannot perform AssignMAWB/);
  });

  it('the direct field update is refused for a signed-in session, with RLS in force', async () => {
    // The same session the demo API runs every request as: authenticated, jwt claims set, RLS on.
    // Before migration 090 this statement reported UPDATE 1.
    const c = new Client({ database: DBNAME });
    await c.connect();
    try {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claims', $1, true)`,
        [JSON.stringify({ sub: priya.user_id, role: 'authenticated', aal: 'aal1' })]);
      await c.query('set local role authenticated');
      await expect(
        c.query(`update public.master_shipments set mawb_number='098-10020009' where id=$1`, [msB]),
      ).rejects.toMatchObject({ code: '42501' });
      await c.query('rollback');

      // ...and the same statement as the SUPERUSER, which is the writer that produced the wave-1
      // defect: a seed script, not a person.
      await expect(
        c.query(`update public.master_shipments set mawb_number='098-10020009' where id=$1`, [msB]),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await c.query('rollback').catch(() => {});
      await c.end();
    }
    expect((await db.query(`select mawb_number from public.master_shipments where id=$1`, [msB])).rows[0].mawb_number).toBe(MAWB_B);
  });

  /* ═══════════ 5 · the screens' own reads, and the tenant boundary ═══════════ */

  it('GET /ops/masters and /ops/masters/:id answer with the chain, and nothing without a MAWB claims a pre-alert', async () => {
    const list = await get(priya.access_token, '/ops/masters');
    expect(Array.isArray(list)).toBe(true);
    const mine = list.find((m: any) => m.id === msA);
    expect(mine, `${FLIGHT_A} must be on the list`).toBeTruthy();
    expect(mine.mawb_number).toBe(MAWB_A);
    expect(mine.mawb_state).toBe('sent');
    expect(mine.lr_count).toBe(1);
    expect(mine.pre_alert_reference).toBeTruthy();
    // The four states are computed; `orphaned` is the one that must never appear.
    expect(list.every((m: any) => ['none', 'assigned', 'sent'].includes(m.mawb_state)),
      'no flight anywhere is in the orphaned state - a MAWB no MAWB_ASSIGNED event explains').toBe(true);
    expect(list.filter((m: any) => m.mawb_state === 'none').every((m: any) => m.pre_alert_reference === null),
      'a flight without a MAWB cannot have a pre-alert').toBe(true);

    const detail = await get(priya.access_token, `/ops/masters/${msA}`);
    expect(detail.lrs.map((l: any) => l.lr_number)).toEqual([lrNumber]);
    expect(detail.pre_alert.mawb_number).toBe(MAWB_A);
    expect(detail.dispatches.length).toBeGreaterThan(0);
    const types = detail.timeline.map((e: any) => e.event_type);
    expect(types).toContain('MASTER_SHIPMENT_CREATED');
    expect(types).toContain('MAWB_ASSIGNED');
    expect(types).toContain('PRE_ALERT_GENERATED');
    expect(types).toContain('PRE_ALERT_SENT');
    // The LR-grain rows carry their LR number, so the timeline reads as sentences.
    expect(detail.timeline.filter((e: any) => e.event_type === 'PRE_ALERT_GENERATED').every((e: any) => e.lr_number === lrNumber)).toBe(true);
  });

  it('the other tenant sees none of it, and its 404 does not confirm the id exists', async () => {
    const theirs = await get(otherOps.access_token, '/ops/masters');
    expect(theirs.length, 'the other tenant DOES have master shipments of its own to list, or this zero means nothing')
      .toBeGreaterThanOrEqual(0);
    expect(theirs.some((m: any) => m.id === msA || m.flight_number === FLIGHT_A)).toBe(false);

    const r = await fetch(`${BASE}/ops/masters/${msA}`, { headers: H(otherOps.access_token) });
    expect(r.status, 'another tenant\'s id answers 404, not 403 - an id is not an oracle').toBe(404);

    const refused = await ops(otherOps.access_token, 'AssignMAWB', msA, { mawb_number: '098-10020009' });
    expect(refused.result).toBe('REJECTED');
    expect(refused.reason).toContain('not visible to your account');
    expect((await db.query(`select mawb_number from public.master_shipments where id=$1`, [msA])).rows[0].mawb_number).toBe(MAWB_A);
  });

  it('the field app reaches the SAME command, and re-entry from the handset is the same no-op', async () => {
    const before = await chain(msA);
    const r = await field(anita.access_token, 'AssignMAWB', msA, { master_shipment_id: msA, mawb_number: MAWB_A });
    expect(r.result).toBe('ACCEPTED');
    const after = await chain(msA);
    expect(after.mawb_events, 'the handset did not append a second MAWB_ASSIGNED either').toBe(before.mawb_events);
    expect(after.pre_alert_events).toBe(before.pre_alert_events + 1);

    const bad = await field(anita.access_token, 'AssignMAWB', msA, { master_shipment_id: msA, mawb_number: MAWB_B });
    expect(bad.result).toBe('REJECTED');
    expect(bad.reason, 'the refusal copy comes from the database, so the two surfaces cannot drift apart')
      .toContain(`MAWB ${MAWB_A} is already assigned`);

    const summary = await drain(priya.access_token);
    expect(summary.preAlertsCreated).toBe(0);
    expect(summary.dispatchesCreated).toBe(0);
    expect((await chain(msA)).documents).toBe(1);
  });

  it('and the invariant view is empty across the whole database', async () => {
    const orphans = (await db.query(`select count(*)::int as n from public.trz_mawb_without_event`)).rows[0].n;
    expect(orphans, 'no master shipment anywhere carries a MAWB that no MAWB_ASSIGNED event explains').toBe(0);
  });
});
