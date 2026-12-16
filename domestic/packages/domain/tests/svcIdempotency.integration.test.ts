/**
 * SVC-01 · the outbox contract itself, proven against the REAL consumer (outboxProcessor.ts) and
 * REAL effect tables (pre_alerts, notification_dispatches) — not a synthetic test consumer. Four
 * acceptance criteria, one runnable suite:
 *
 *   1. Atomic commit    - a business mutation and its public.emit_domain_event() call live in one
 *                         raw session transaction (mirroring makeSessionTx); ROLLBACK loses both
 *                         together, never one without the other.
 *   2. Crash-after-commit delivery - a command commits an outbox row with processed_at still null
 *                         and produces no pre-alert; a LATER, separate POST /svc/outbox/run call is
 *                         what actually delivers it. Commit and delivery are two different moments.
 *   3. Idempotent consumer under forced redelivery - after (2) has delivered, the outbox row is
 *                         forced back to unprocessed (`update outbox set processed_at = null`, the
 *                         literal redelivery svcNotifications.integration.test.ts never does) and
 *                         the processor is run again. The effect count does not move.
 *   4. Ordered delivery within one correlation_id - AssignMAWB emits MAWB_ASSIGNED then one
 *                         PRE_ALERT_GENERATED per linked LR, all under the command's operation_id as
 *                         correlation_id; domain_events for that correlation_id come back in strictly
 *                         increasing id order, and the PRE_ALERT_SENT the processor derives from them
 *                         carries the same correlation_id with a higher id than every event that fed it.
 *
 * Needs a seeded clean-room database (TRIZEL_TEST_DB) and the demo API on TRIZEL_API_BASE, exactly
 * like svcNotifications.integration.test.ts, and runs after it in scripts/cleanroom-verify.sh, in
 * its own vitest invocation.
 *
 * Fixture ownership: this suite reuses NO seeded row. Every LR and master shipment it touches is
 * created fresh, through the ops command API, inside beforeAll — a booking-less draft LR trio and
 * one master shipment with a flight/MAWB number generated per run. That is deliberate: by the time
 * this step runs, svcNotifications.integration.test.ts has already finalised every seeded master to
 * 'sent', at which point AssignMAWB re-entry is a no-op for pre_alerts (the upsert's `if
 * (!up.inserted) return` in outboxProcessor.ts) — useless for proving criteria 2 and 4, which need a
 * pre-alert that has never been generated before. Fresh fixtures sidestep that collision entirely,
 * so this suite needs nothing another suite produced and moves nothing another suite asserts about.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';

const BASE = process.env.TRIZEL_API_BASE;
const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DBNAME);
const V = { 'x-contract-version': '2' };
const uuid = () => crypto.randomUUID();

let db: Client;
let ops: any;
let teamId: string;
let opsUserId: string;

const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });
async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) });
  expect(r.status, `login ${u}`).toBe(200);
  return r.json();
}
async function get(tok: string, path: string) {
  const r = await fetch(`${BASE}${path}`, { headers: H(tok) });
  expect(r.status, path).toBe(200); return r.json();
}
/** The ops desktop's command surface: CreateDraftLR, CreateMasterShipment, LinkToMaster and
 * AssignMAWB all live here (routes/ops.ts), not on the generic /commands used by the field app. */
async function opsCmd(tok: string, body: any) {
  const r = await fetch(`${BASE}/ops/commands`, { method: 'POST', headers: H(tok), body: JSON.stringify(body) });
  expect(r.status, JSON.stringify(body)).toBe(200); return r.json();
}
async function runProcessor(tok: string) {
  const r = await fetch(`${BASE}/svc/outbox/run`, { method: 'POST', headers: H(tok), body: '{}' });
  expect(r.status).toBe(200); return r.json();
}

d('SVC-01 · atomic commit, crash-after-commit delivery, forced-redelivery idempotency, ordered correlation', () => {
  let lr1Id: string, lr2Id: string, lr3Id: string;
  let masterId: string;
  let assignMawbOpId: string;
  let preAlertGeneratedIds: number[];

  beforeAll(async () => {
    db = new Client({ database: DBNAME }); await db.connect();
    ops = await login('ops', 'control');
    teamId = (await db.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    opsUserId = (await db.query(`select user_id from public.field_personas where demo_username='ops'`)).rows[0].user_id;

    const ref = await get(ops.access_token, '/ops/reference');
    // DEMO-C1 specifically: seed-demo-svc.sql only wires notification_configs (PRE_ALERT_GENERATED
    // included) for DEMO-C1/DEMO-C2. ref.customers[0] is whichever active customer sorts first by
    // name and is NOT guaranteed to be one of those two, which silently starves criteria 2/4 of any
    // dispatch to send — the pre-alert then never leaves status='generated' and PRE_ALERT_SENT never
    // fires, since finalisePreAlerts only flips a document once every dispatch it created is 'sent'.
    const cust = ref.customers.find((c: any) => c.customer_code === 'DEMO-C1');
    const origin = ref.airports.find((a: any) => a.location_code === 'MAA');
    const destination = ref.airports.find((a: any) => a.location_code !== 'MAA');
    if (!cust || !origin || !destination) throw new Error('fixture: /ops/reference is missing DEMO-C1 or the airports this suite needs');

    const mkLr = async (label: string, commodity: string) => {
      const r = await opsCmd(ops.access_token, {
        operation_id: uuid(), entity_type: 'booking', entity_id: null, command_type: 'CreateDraftLR',
        payload: {
          billing_customer_id: cust.id, consignor_name: `SVC-IDEM ${label} Consignor`, consignee_name: `SVC-IDEM ${label} Consignee`,
          origin_location_id: origin.id, destination_location_id: destination.id, mode: 'air_a2a', commodity,
        },
      });
      expect(r.result, `CreateDraftLR ${label}`).toBe('ACCEPTED');
      return r.lr_id as string;
    };
    lr1Id = await mkLr('A', 'SVC-IDEM freight, LR A');
    lr2Id = await mkLr('B', 'SVC-IDEM freight, LR B');
    lr3Id = await mkLr('C', 'SVC-IDEM original commodity, LR C');

    const flightNumber = `SI-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const ms = await opsCmd(ops.access_token, {
      operation_id: uuid(), entity_type: 'master_shipment', entity_id: null, command_type: 'CreateMasterShipment',
      payload: { flight_number: flightNumber, origin_location_id: origin.id, destination_location_id: destination.id, mode: 'air_a2a' },
    });
    expect(ms.result, 'CreateMasterShipment').toBe('ACCEPTED');
    masterId = ms.master_shipment_id;

    for (const lrId of [lr1Id, lr2Id]) {
      const r = await opsCmd(ops.access_token, {
        operation_id: uuid(), entity_type: 'lr', entity_id: lrId, command_type: 'LinkToMaster',
        payload: { master_shipment_id: masterId },
      });
      expect(r.result, `LinkToMaster ${lrId}`).toBe('ACCEPTED');
    }
  });
  afterAll(async () => { await db.end(); });

  it('atomic commit: a business mutation and its emit_domain_event() share one transaction — ROLLBACK loses both', async () => {
    const before = (await db.query(`select commodity from public.house_records where id=$1`, [lr3Id])).rows[0].commodity;
    expect(before).toBe('SVC-IDEM original commodity, LR C');

    // Raw session transaction, on its own connection so a mistake here can never corrupt `db`'s
    // state for later assertions: begin -> the same JWT-claims + role dance makeSessionTx does in
    // outboxProcessor.ts -> a mutation plus the SQL function that writes domain_events AND outbox in
    // one call -> ROLLBACK instead of commit.
    const tx = new Client({ database: DBNAME }); await tx.connect();
    try {
      await tx.query('begin');
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: opsUserId, role: 'authenticated', aal: 'aal1' })]);
      await tx.query('set local role authenticated');
      await tx.query(`update public.house_records set commodity=$2 where id=$1`, [lr3Id, 'SVC-IDEM commodity that must never stick']);
      await tx.query(
        `select public.emit_domain_event($1,'lr',$2,'CUSTOMER_REFS_UPDATED','{}'::jsonb,'web',null,$3) as r`,
        [teamId, lr3Id, uuid()]);
      await tx.query('rollback');
    } finally {
      await tx.end();
    }

    const after = (await db.query(`select commodity from public.house_records where id=$1`, [lr3Id])).rows[0].commodity;
    expect(after, 'the mutation row is absent: the rolled-back commodity never stuck').toBe(before);
    const events = (await db.query(
      `select count(*)::int as n from public.domain_events where entity_id=$1 and event_type='CUSTOMER_REFS_UPDATED'`, [lr3Id])).rows[0].n;
    expect(events, 'the domain_events row is absent').toBe(0);
    const outboxRows = (await db.query(
      `select count(*)::int as n from public.outbox o join public.domain_events e on e.id=o.event_id
        where e.entity_id=$1 and e.event_type='CUSTOMER_REFS_UPDATED'`, [lr3Id])).rows[0].n;
    expect(outboxRows, 'the outbox row is absent — it cannot exist without the domain_events row it was written with').toBe(0);
  });

  it('crash-after-commit: AssignMAWB commits an unprocessed outbox row with no pre-alert yet; only a LATER /svc/outbox/run delivers it', async () => {
    const mawb = `999-${Math.floor(10000000 + Math.random() * 89999999)}`;
    assignMawbOpId = uuid();
    const r = await opsCmd(ops.access_token, {
      operation_id: assignMawbOpId, entity_type: 'master_shipment', entity_id: masterId, command_type: 'AssignMAWB',
      payload: { mawb_number: mawb },
    });
    expect(r.result).toBe('ACCEPTED');
    expect(r.linked_lrs).toBe(2);

    const generated = (await db.query(
      `select id from public.domain_events where correlation_id=$1 and event_type='PRE_ALERT_GENERATED' order by id`, [assignMawbOpId])).rows;
    expect(generated.length, 'one PRE_ALERT_GENERATED per linked LR').toBe(2);
    preAlertGeneratedIds = generated.map((row: any) => Number(row.id));

    // The commit is visible; delivery is not. This is the moment a crash between the two would land.
    const unprocessed = (await db.query(
      `select processed_at from public.outbox where event_id = any($1::bigint[])`, [preAlertGeneratedIds])).rows;
    expect(unprocessed.every((row: any) => row.processed_at === null), 'committed but not yet claimed by any processor run').toBe(true);
    const paBefore = (await db.query(`select count(*)::int as n from public.pre_alerts where master_shipment_id=$1`, [masterId])).rows[0].n;
    expect(paBefore, 'no pre-alert exists before the processor ever runs').toBe(0);

    // A SEPARATE, later request is what actually delivers it.
    const summary = await runProcessor(ops.access_token);
    expect(summary.errors).toEqual([]);
    expect(summary.preAlertsCreated).toBeGreaterThan(0);

    const pa = (await db.query(`select id from public.pre_alerts where master_shipment_id=$1`, [masterId])).rows[0];
    expect(pa, 'the pre-alert now exists').toBeTruthy();
    const dispatches = (await db.query(`select count(*)::int as n from public.notification_dispatches where pre_alert_id=$1`, [pa.id])).rows[0].n;
    expect(dispatches, 'and it was dispatched').toBeGreaterThan(0);
  });

  it('idempotent under forced redelivery: the outbox row is put back to unprocessed and re-run, and the effect count stays 1', async () => {
    const before = {
      preAlerts: (await db.query(`select count(*)::int as n from public.pre_alerts where master_shipment_id=$1`, [masterId])).rows[0].n,
      dispatches: (await db.query(
        `select count(*)::int as n from public.notification_dispatches d
          join public.pre_alerts pa on pa.id = d.pre_alert_id where pa.master_shipment_id=$1`, [masterId])).rows[0].n,
    };
    expect(before.preAlerts).toBe(1);

    // Forced redelivery: not a second command, not a fresh event — the SAME already-processed outbox
    // row put back to unclaimed, exactly what svcNotifications.integration.test.ts never does.
    await db.query(`update public.outbox set processed_at = null where event_id = any($1::bigint[])`, [preAlertGeneratedIds]);

    const summary = await runProcessor(ops.access_token);
    expect(summary.errors).toEqual([]);

    const after = {
      preAlerts: (await db.query(`select count(*)::int as n from public.pre_alerts where master_shipment_id=$1`, [masterId])).rows[0].n,
      dispatches: (await db.query(
        `select count(*)::int as n from public.notification_dispatches d
          join public.pre_alerts pa on pa.id = d.pre_alert_id where pa.master_shipment_id=$1`, [masterId])).rows[0].n,
    };
    expect(after.preAlerts, 'still exactly one pre-alert document for this master').toBe(1);
    expect(after.dispatches, 'no duplicate dispatch from the forced redelivery').toBe(before.dispatches);
  });

  it('ordered delivery within one correlation_id: domain_events come back monotonic, and PRE_ALERT_SENT carries the same correlation_id at a higher id', async () => {
    const events = (await db.query(
      `select id, event_type, correlation_id from public.domain_events where correlation_id=$1 order by id`, [assignMawbOpId])).rows;
    expect(events.every((e: any) => e.correlation_id === assignMawbOpId), 'every event in this batch shares the command\'s operation_id').toBe(true);
    for (let i = 1; i < events.length; i++) {
      expect(Number(events[i].id), `event ${i} out of order`).toBeGreaterThan(Number(events[i - 1].id));
    }
    expect(events[0].event_type, 'MAWB_ASSIGNED is the first event of the batch').toBe('MAWB_ASSIGNED');
    expect(events.filter((e: any) => e.event_type === 'PRE_ALERT_GENERATED').map((e: any) => Number(e.id)))
      .toEqual(preAlertGeneratedIds);

    const sent = events.find((e: any) => e.event_type === 'PRE_ALERT_SENT');
    expect(sent, 'the processor\'s PRE_ALERT_SENT rides the same correlation_id').toBeTruthy();
    expect(sent.correlation_id).toBe(assignMawbOpId);
    expect(Number(sent.id), 'PRE_ALERT_SENT is downstream of every event that triggered it').toBeGreaterThan(Math.max(...preAlertGeneratedIds));
  });
});

if (!BASE || !DBNAME) describe('SVC idempotency integration', () => { it.skip('set TRIZEL_API_BASE and TRIZEL_TEST_DB', () => {}); });
