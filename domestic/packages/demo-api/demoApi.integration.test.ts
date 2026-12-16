/**
 * Demo API · black-box integration over HTTP against a running server
 * (TRIZEL_API_BASE) backed by the clean-room db with seed-demo applied.
 * Exercises the exact mobile contract end to end with REAL RLS sessions.
 */
import { describe, it, expect, beforeAll } from 'vitest';

const BASE = process.env.TRIZEL_API_BASE;
const d = describe.runIf(!!BASE);
const V = { 'x-contract-version': '2' };

async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) });
  expect(r.status).toBe(200); return r.json();
}
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });
async function changes(tok: string, cursor = 0, limit = 50) {
  const r = await fetch(`${BASE}/changes?cursor=${cursor}&limit=${limit}`, { headers: H(tok) }); expect(r.status).toBe(200); return r.json();
}
async function cmd(tok: string, body: any) {
  const r = await fetch(`${BASE}/commands`, { method: 'POST', headers: H(tok), body: JSON.stringify(body) }); expect(r.status).toBe(200); return r.json();
}
const uuid = () => crypto.randomUUID();

let ravi: any, anita: any, suresh: any, maya: any;
let lrAssigned: any, lrAssigned2: any, lrAssigned3: any, lrTransit: any, lrAirport: any, lrOut: any, lrDelivered: any, msId: string;
const DB = process.env.TRIZEL_TEST_DB;
/** Superuser connection to the clean-room db: the tenant-admin / auditor seat, never the API's session. */
async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB }); await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}
const lrPayload = async (tok: string, serverVersion: number, lrId: string) =>
  (await changes(tok, serverVersion - 1, 5)).changes.find((c: any) => c.entity_id === lrId).payload;

d('Demo API · the mobile contract over the real schema', () => {
  beforeAll(async () => {
    ravi = await login('ravi', 'pickup'); anita = await login('anita', 'airport'); suresh = await login('suresh', 'deliver'); maya = await login('maya', 'other');
    const page = await changes(ravi.access_token);
    const cards = page.changes.filter((c: any) => c.entity_type === 'lr' && c.op === 'upsert').map((c: any) => c.payload);
    lrAssigned  = cards.find((c: any) => c.lrNumber === 'BLIS/MAA/26/001001');
    lrAssigned2 = cards.find((c: any) => c.lrNumber === 'BLIS/MAA/26/001002');
    lrAssigned3 = cards.find((c: any) => c.lrNumber === 'BLIS/MAA/26/001003');
    lrTransit   = cards.find((c: any) => c.lrNumber === 'BLIS/MAA/26/000997');
    lrAirport   = cards.find((c: any) => c.lrNumber === 'BLIS/MAA/26/000998');
    lrOut       = cards.find((c: any) => c.lrNumber === 'BLIS/MAA/26/000990');
    lrDelivered = cards.find((c: any) => c.lrNumber === 'BLIS/MAA/26/000985');
    msId = lrAirport.masterShipmentId;
  });

  it('resolves persona SERVER-side from field_personas', () => {
    expect(ravi.persona).toBe('driver'); expect(anita.persona).toBe('airport'); expect(suresh.persona).toBe('delivery');
  });

  it('refuses a stale contract with 426 and an unknown token with 401', async () => {
    const r1 = await fetch(`${BASE}/changes?cursor=0`, { headers: { 'x-contract-version': '1', authorization: `Bearer ${ravi.access_token}` } });
    expect(r1.status).toBe(426);
    const r2 = await fetch(`${BASE}/changes?cursor=0`, { headers: { ...V, authorization: 'Bearer nope' } });
    expect(r2.status).toBe(401); expect((await r2.json()).error).toBe('invalid_token');
  });

  it('pulls the seeded LRs as LrCard payloads with both camelCase and the cached_lr snake_case fields', async () => {
    expect(lrAssigned).toBeTruthy();
    expect(lrAssigned.status).toBe('assigned');
    expect(lrAssigned.consignor.name).toBe('Adyar Gearworks Pvt Ltd');
    expect(lrAssigned.lr_number).toBe('BLIS/MAA/26/001001');    // pull.ts column mapping
    expect(lrAssigned.packages.length).toBeGreaterThan(0);
    expect(lrAssigned.masterShipmentRef).toBe('AI-101');
  });

  it('isolates tenants: the other account sees none of the demo LRs', async () => {
    const page = await changes(maya.access_token);
    const nums = page.changes.filter((c: any) => c.op === 'upsert').map((c: any) => c.payload.lrNumber);
    expect(nums).not.toContain('BLIS/MAA/26/001001');
  });

  it('ConfirmPickup: accepted, advances to picked_up, emits a change, and is idempotent on replay', async () => {
    const op = uuid();
    const body = { operation_id: op, entity_type: 'lr', entity_id: lrAssigned.lrId, command_type: 'ConfirmPickup',
      payload: { lr_id: lrAssigned.lrId, actual_pieces: 6, actual_gross_weight: 186.5, customer_refs: [{ kind: 'eway_bill', value: '881234567890' }] } };
    const first = await cmd(ravi.access_token, body);
    expect(first.result).toBe('ACCEPTED');
    const replay = await cmd(ravi.access_token, body);
    expect(replay.result).toBe('ACCEPTED'); expect(replay.replayed).toBe(true); expect(replay.server_version).toBe(first.server_version);
    const page = await changes(ravi.access_token, first.server_version - 1, 5);
    const after = page.changes.find((c: any) => c.entity_id === lrAssigned.lrId);
    expect(after.payload.status).toBe('picked_up');
    expect(after.payload.actualGrossKg).toBe(186.5);
    expect(after.payload.customerRefs.some((r: any) => r.kind === 'eway_bill' && r.value === '881234567890')).toBe(true);
    // neither payload.picked_up_at nor captured_at was sent: the pickup time stays unknown, never stamped with the drain time
    expect(after.payload.pickedUpAt).toBeUndefined();
  });

  it('ConfirmPickup stores the CLIENT capture moment: picked_up_at = the command\'s captured_at, not the drain time (proposal row M1)', async () => {
    const capturedAt = '2026-08-22T03:10:00.000Z';   // an offline capture from hours ago, draining only now
    const r = await cmd(ravi.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrAssigned2.lrId, command_type: 'ConfirmPickup',
      payload: { lr_id: lrAssigned2.lrId, actual_pieces: 12, actual_gross_weight: 341, customer_refs: [] }, device_id: 'device-test-7', captured_at: capturedAt });
    expect(r.result).toBe('ACCEPTED');
    const after = await lrPayload(ravi.access_token, r.server_version, lrAssigned2.lrId);
    expect(after.status).toBe('picked_up');
    expect(Date.parse(after.pickedUpAt)).toBe(Date.parse(capturedAt));
    expect(Date.now() - Date.parse(after.pickedUpAt)).toBeGreaterThan(60 * 60 * 1000);   // visibly not "now"
    if (!DB) return;   // HTTP half proven; the stored column and the event need the db
    await withDb(async (pg) => {
      const row = (await pg.query(`select picked_up_at, extract(epoch from (last_modified - picked_up_at)) as lag_s from public.house_records where id=$1`, [lrAssigned2.lrId])).rows[0];
      expect(new Date(row.picked_up_at).toISOString()).toBe(capturedAt);
      expect(Number(row.lag_s)).toBeGreaterThan(3600);   // the stored instant precedes the server's own write by hours
      const ev = (await pg.query(`select payload, occurred_at from public.domain_events where id=$1 and event_type='PICKUP_COMPLETED'`, [r.server_version])).rows[0];
      expect(ev.payload.picked_up_at).toBe(capturedAt);                                         // emitted in the event payload
      expect(new Date(ev.occurred_at).getTime() - Date.parse(capturedAt)).toBeGreaterThan(3600_000);   // occurred_at stays the drain time; the capture rides in the payload
    });
  });

  it('an explicit payload.picked_up_at wins over captured_at; a malformed timestamp is REJECTED with the reason, not a 500', async () => {
    const bad = await cmd(ravi.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrAssigned3.lrId, command_type: 'ConfirmPickup',
      payload: { lr_id: lrAssigned3.lrId, actual_pieces: 4, actual_gross_weight: 73, customer_refs: [] }, captured_at: 'yesterday-ish' });
    expect(bad.result).toBe('REJECTED'); expect(bad.reason).toMatch(/captured_at "yesterday-ish" is not a valid timestamp/);
    const explicit = '2026-08-22T02:45:00.000Z', capturedAt = '2026-08-22T03:20:00.000Z';
    const r = await cmd(ravi.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrAssigned3.lrId, command_type: 'ConfirmPickup',
      payload: { lr_id: lrAssigned3.lrId, actual_pieces: 4, actual_gross_weight: 73, customer_refs: [], picked_up_at: explicit }, captured_at: capturedAt });
    expect(r.result).toBe('ACCEPTED');
    const after = await lrPayload(ravi.access_token, r.server_version, lrAssigned3.lrId);
    expect(after.status).toBe('picked_up');
    expect(Date.parse(after.pickedUpAt)).toBe(Date.parse(explicit));
  });

  it('rejects a command the persona may not run, decided by the server', async () => {
    const r = await cmd(ravi.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrOut.lrId, command_type: 'ConfirmDelivery', payload: { lr_id: lrOut.lrId, delivered_at: new Date().toISOString(), recipient_name: 'X' } });
    expect(r.result).toBe('REJECTED'); expect(r.reason).toMatch(/driver.*cannot perform ConfirmDelivery/);
  });

  it('rejects a precondition failure with the LR state named, routed through the same guardLrTransition the desktop uses', async () => {
    const r = await cmd(ravi.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrDelivered.lrId, command_type: 'ConfirmPickup', payload: { lr_id: lrDelivered.lrId, actual_pieces: 1, actual_gross_weight: 1, customer_refs: [] } });
    expect(r.result).toBe('REJECTED');
    expect(r.reason).toMatch(/is delivered; it cannot become picked_up/);
    expect(r.reason).toMatch(/illegal transition: "delivered" -> "picked_up" is not allowed/);
  });

  it('ConfirmAirportArrival: the one legal predecessor (in_transit_airport) is accepted', async () => {
    const r = await cmd(anita.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrTransit.lrId, command_type: 'ConfirmAirportArrival', payload: { lr_id: lrTransit.lrId } });
    expect(r.result).toBe('ACCEPTED');
    const after = await lrPayload(anita.access_token, r.server_version, lrTransit.lrId);
    expect(after.status).toBe('at_airport');
  });

  it('ConfirmAirportArrival: a field command may no longer skip in_transit_airport (the bug: picked_up used to be accepted too)', async () => {
    const r = await cmd(anita.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrAssigned3.lrId, command_type: 'ConfirmAirportArrival', payload: { lr_id: lrAssigned3.lrId } });
    expect(r.result).toBe('REJECTED');
    expect(r.reason).toMatch(/is picked_up; it cannot become at_airport/);
    expect(r.reason).toMatch(/illegal transition: "picked_up" -> "at_airport" is not allowed/);
  });

  it.skipIf(!DB)('ConfirmDelivery on a draft LR is refused naming the illegal transition, and a replay returns the identical refusal', async () => {
    await withDb(async (pg) => {
      const before = (await pg.query(`select status from public.house_records where id=$1`, [lrAssigned3.lrId])).rows[0].status;
      await pg.query(`update public.house_records set status='draft' where id=$1`, [lrAssigned3.lrId]);
      try {
        const op = uuid();
        const body = { operation_id: op, entity_type: 'lr', entity_id: lrAssigned3.lrId, command_type: 'ConfirmDelivery',
          payload: { lr_id: lrAssigned3.lrId, delivered_at: new Date().toISOString(), recipient_name: 'X' } };
        const r = await cmd(suresh.access_token, body);
        expect(r.result).toBe('REJECTED');
        expect(r.reason).toMatch(/is draft; it cannot become delivered/);
        expect(r.reason).toMatch(/illegal transition: "draft" -> "delivered" is not allowed/);
        const replay = await cmd(suresh.access_token, body);
        expect(replay.result).toBe('REJECTED'); expect(replay.replayed).toBe(true); expect(replay.reason).toBe(r.reason);
        const po = (await pg.query(`select result from public.processed_operations where operation_id=$1`, [op])).rows[0];
        expect(po.result.result).toBe('REJECTED');
        const still = (await pg.query(`select status from public.house_records where id=$1`, [lrAssigned3.lrId])).rows[0].status;
        expect(still).toBe('draft');   // a REJECTED command must never touch the row
      } finally {
        await pg.query(`update public.house_records set status=$2 where id=$1`, [lrAssigned3.lrId, before]);
      }
    });
  });

  it('airline weight recomputes chargeable weight server-side (ASM-03: airline wins)', async () => {
    const r = await cmd(anita.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrAirport.lrId, command_type: 'ConfirmAirlineWeight', payload: { lr_id: lrAirport.lrId, airline_confirmed_gross_weight: 420 } });
    expect(r.result).toBe('ACCEPTED');
    const page = await changes(anita.access_token, r.server_version - 1, 5);
    const after = page.changes.find((c: any) => c.entity_id === lrAirport.lrId);
    expect(after.payload.airlineConfirmedGrossKg).toBe(420);
    expect(after.payload.chargeableWeightKg).toBeGreaterThanOrEqual(420);   // max(authoritative, volumetric)
  });

  it.skipIf(!DB)('the tenant\'s configured divisor drives the recompute: change tenant_config and the chargeable weight moves (no compiled-in 6000)', async () => {
    await withDb(async (pg) => {
      const hr = (await pg.query(`select account_id, mode from public.house_records where id=$1`, [lrAirport.lrId])).rows[0];
      const key = `volumetric_divisor.${String(hr.mode).toUpperCase()}`;
      const seeded = (await pg.query(`select value from public.tenant_config where account_id=$1 and key=$2`, [hr.account_id, key])).rows[0]?.value;
      expect(seeded).toBe(6000);   // migration 004's default, seeded for the demo tenant by seed-demo.sql
      const volumeCm3 = lrAirport.packages.reduce((s: number, p: any) => s + p.pieces * p.lengthCm * p.widthCm * p.heightCm, 0);
      const expectedAt = (divisor: number) => Math.max(420, Math.round((volumeCm3 / divisor) * 100) / 100);
      expect(expectedAt(3000)).not.toBe(expectedAt(6000));   // the fixture is chosen so the divisor is decisive
      const setDivisor = (v: number) => pg.query(`update public.tenant_config set value=$3::jsonb, updated_at=now() where account_id=$1 and key=$2`, [hr.account_id, key, String(v)]);
      const recompute = async () => {
        const r = await cmd(anita.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrAirport.lrId, command_type: 'ConfirmAirlineWeight', payload: { lr_id: lrAirport.lrId, airline_confirmed_gross_weight: 420 } });
        expect(r.result).toBe('ACCEPTED');
        const ev = (await pg.query(`select payload from public.domain_events where id=$1`, [r.server_version])).rows[0];
        return { chargeable: (await lrPayload(anita.access_token, r.server_version, lrAirport.lrId)).chargeableWeightKg, divisorInEvent: ev.payload.divisor };
      };
      try {
        await setDivisor(3000);
        const a = await recompute();
        expect(a.chargeable).toBe(expectedAt(3000)); expect(a.divisorInEvent).toBe(3000);
      } finally { await setDivisor(6000); }
      const b = await recompute();
      expect(b.chargeable).toBe(expectedAt(6000)); expect(b.divisorInEvent).toBe(6000);
    });
  });

  it.skipIf(!DB)('no divisor configured for the tenant: the command fails loudly (500), records nothing, and the same operation_id succeeds once the key is restored', async () => {
    await withDb(async (pg) => {
      const hr = (await pg.query(`select account_id, mode from public.house_records where id=$1`, [lrAirport.lrId])).rows[0];
      const key = `volumetric_divisor.${String(hr.mode).toUpperCase()}`;
      const saved = (await pg.query(`select value from public.tenant_config where account_id=$1 and key=$2`, [hr.account_id, key])).rows[0];
      expect(saved).toBeTruthy();
      const body = { operation_id: uuid(), entity_type: 'lr', entity_id: lrAirport.lrId, command_type: 'ConfirmAirlineWeight', payload: { lr_id: lrAirport.lrId, airline_confirmed_gross_weight: 420 } };
      try {
        await pg.query(`delete from public.tenant_config where account_id=$1 and key=$2`, [hr.account_id, key]);
        const r = await fetch(`${BASE}/commands`, { method: 'POST', headers: H(anita.access_token), body: JSON.stringify(body) });
        expect(r.status).toBe(500);
        const j = await r.json();
        expect(j.error).toBe('internal'); expect(j.message).toContain(`No stored value for config key "${key}"`);
        expect((await pg.query(`select 1 from public.processed_operations where operation_id=$1`, [body.operation_id])).rowCount).toBe(0);   // rolled back, not remembered
      } finally {
        await pg.query(`insert into public.tenant_config (account_id, key, value) values ($1,$2,$3::jsonb) on conflict (account_id, key) do update set value=excluded.value`, [hr.account_id, key, JSON.stringify(saved.value)]);
      }
      const ok = await cmd(anita.access_token, body);   // same operation_id: a fresh attempt, not a replay of a failure
      expect(ok.result).toBe('ACCEPTED'); expect(ok.replayed).toBeUndefined();
    });
  });

  it('AssignMAWB targets the master shipment and generates pre-alerts server-side', async () => {
    const r = await cmd(anita.access_token, { operation_id: uuid(), entity_type: 'master_shipment', entity_id: msId, command_type: 'AssignMAWB', payload: { master_shipment_id: msId, mawb_number: '098-12345678' } });
    expect(r.result).toBe('ACCEPTED');
    const page = await changes(anita.access_token, r.server_version, 10);
    expect(page.changes.some((c: any) => c.entity_type === 'lr' && c.payload?.mawbNumber === '098-12345678')).toBe(true);
    // second, different MAWB on the same master shipment is refused
    const r2 = await cmd(anita.access_token, { operation_id: uuid(), entity_type: 'master_shipment', entity_id: msId, command_type: 'AssignMAWB', payload: { master_shipment_id: msId, mawb_number: '098-99999999' } });
    expect(r2.result).toBe('REJECTED');
  });

  it('delivery chain: ConfirmDelivery -> CapturePOD -> MarkPODReceived', async () => {
    const d1 = await cmd(suresh.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrOut.lrId, command_type: 'ConfirmDelivery', payload: { lr_id: lrOut.lrId, delivered_at: new Date().toISOString(), recipient_name: 'R Kumar' } });
    expect(d1.result).toBe('ACCEPTED');
    const photoOp = uuid();
    const d2 = await cmd(suresh.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrOut.lrId, command_type: 'CapturePOD', payload: { lr_id: lrOut.lrId, photo_operation_id: photoOp } });
    expect(d2.result).toBe('ACCEPTED');
    const d3 = await cmd(suresh.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrOut.lrId, command_type: 'MarkPODReceived', payload: { lr_id: lrOut.lrId, pod_received_date: '2026-08-22' } });
    expect(d3.result).toBe('ACCEPTED');
    const page = await changes(suresh.access_token, d3.server_version - 1, 5);
    expect(page.changes.find((c: any) => c.entity_id === lrOut.lrId).payload.status).toBe('pod_received');
  });

  it('photos: chunked upload with 409 realign, stored as a document, served to the owner, denied cross-account', async () => {
    const op = uuid();
    const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(50, 0x41), Buffer.from([0xFF, 0xD9])]);  // 54 bytes
    const part = (from: number, to: number) => jpeg.subarray(from, to).toString('base64');
    const chunk = (offset: number, b64: string) => fetch(`${BASE}/photos/chunk?op=${op}&lr=${lrDelivered.lrId}&offset=${offset}&total=${jpeg.length}`, { method: 'POST', headers: { ...V, authorization: `Bearer ${suresh.access_token}`, 'content-type': 'text/plain', 'x-compression': 'test' }, body: b64 });
    expect((await chunk(0, part(0, 20))).status).toBe(200);
    const wrong = await chunk(40, part(40, 54)); expect(wrong.status).toBe(409); expect((await wrong.json()).received).toBe(20);
    expect((await chunk(20, part(20, 54))).status).toBe(200);
    const st = await (await fetch(`${BASE}/photos/status?op=${op}`, { headers: H(suresh.access_token) })).json();
    expect(st.complete).toBe(true); expect(st.received).toBe(54);
    const mine = await fetch(`${BASE}/photos/file?op=${op}`, { headers: H(suresh.access_token) });
    expect(mine.status).toBe(200); expect(Buffer.from(await mine.arrayBuffer()).equals(jpeg)).toBe(true);
    const theirs = await fetch(`${BASE}/photos/file?op=${op}`, { headers: H(maya.access_token) });
    expect(theirs.status).toBe(403);
  });

  // A chunk the route refuses because a write to its staging row changed no row. Today a refusal is the answer to any error thrown
  // inside the handler's transaction, HTTP 500 {error:'internal', message}, the same as a refused first chunk; a later mapping to
  // 403 would change the status on purpose. The message is checked as well as the status, so a chunk refused for some other
  // reason cannot pass for the refusal these two tests are about.
  const refusedByRowCount = async (r: Response, write: 'update' | 'delete', why: string) => {
    expect(r.status, why).toBe(500);
    const j = await r.json();
    expect(j.error, why).toBe('internal');
    expect(j.message, why).toContain(`photo_upload_staging: the ${write} changed 0 rows, not 1`);
  };

  it('photos: a seat that may not write the staging row cannot finish another seat\'s upload; a seat that may, can (a refused UPDATE changes no row and raises nothing)', async () => {
    // dom126 gates photo_upload_staging on shipments.deliver, and every member can READ a staging row. So the chunk that completes
    // an upload another seat started is the one case the first-chunk refusal does not reach: the gate hides the row from the UPDATE
    // and the DELETE, both change nothing, and a handler that does not count them reports the upload complete with the bytes staged
    // so far. The route now requires each write to change exactly the one row it names.
    const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(8, 0x43), Buffer.from([0xFF, 0xD9])]);   // 12 bytes
    const send = (who: any, op: string, from: number, to: number) => fetch(
      `${BASE}/photos/chunk?op=${op}&lr=${lrDelivered.lrId}&offset=${from}&total=${jpeg.length}`,
      { method: 'POST', headers: { ...V, authorization: `Bearer ${who.access_token}`, 'content-type': 'text/plain' }, body: jpeg.subarray(from, to).toString('base64') });
    const stored = (op: string) => withDb(async (pg) => ({
      document: (await pg.query(`select byte_size from public.lr_documents where operation_id=$1`, [op])).rows[0]?.byte_size ?? null,
      staged: (await pg.query(`select received_bytes from public.photo_upload_staging where operation_id=$1`, [op])).rows[0]?.received_bytes ?? null,
    }));
    const priya = await login('priya', 'ops'), raghav = await login('raghav', 'ledger');

    // The refused seats: the driver, the airport seat, and a finance seat (it holds documents.generate, which a gate on the
    // document store alone would admit, and not shipments.deliver). Two cases each. A chunk in the MIDDLE of the upload is
    // refused only by the count on the UPDATE: nothing else would stop it being reported as received. The FINAL chunk is refused
    // by the same count, before the document is inserted. The count on the DELETE is not reached by a refused seat (the UPDATE
    // and the DELETE are gated by one permission), so the next test makes the DELETE fail on purpose. Each refusal is followed
    // by its control: the rightful seat carries on and the stored photo is whole.
    for (const [name, who] of [['ravi', ravi], ['anita', anita], ['raghav', raghav]] as const) {
      const op = uuid();
      expect((await send(suresh, op, 0, 4)).status, 'the delivery seat stages the first third').toBe(200);
      const middle = await send(who, op, 4, 8);
      await refusedByRowCount(middle, 'update', `${name} sending a chunk in the middle of the upload is refused and not reported as received`);
      expect(await stored(op), `${name}: the middle chunk staged nothing`).toEqual({ document: null, staged: 4 });
      expect((await send(suresh, op, 4, 8)).status, 'the rightful seat carries on').toBe(200);
      const refused = await send(who, op, 8, 12);
      await refusedByRowCount(refused, 'update', `${name} sending the final chunk is refused and not reported complete`);
      expect(await stored(op), `${name}: nothing is stored and the staging row is untouched`).toEqual({ document: null, staged: 8 });
      const finished = await send(suresh, op, 8, 12);
      expect(finished.status).toBe(200); expect((await finished.json()).received).toBe(jpeg.length);
      expect(await stored(op), `${name}: the rightful seat's upload completes whole`).toEqual({ document: jpeg.length, staged: null });
    }

    // A seat that DOES hold shipments.deliver may still resume an upload another seat started: the gate is the permission, and
    // binding an upload to the seat that began it is not part of this change.
    const op = uuid();
    expect((await send(suresh, op, 0, 6)).status).toBe(200);
    const resumed = await send(priya, op, 6, 12);
    expect(resumed.status).toBe(200); expect((await resumed.json()).complete).toBe(true);
    expect(await stored(op)).toEqual({ document: jpeg.length, staged: null });
  });

  it('photos: the final DELETE of the staging row is counted too, so a document is never stored beside a staging row that could not be removed', async () => {
    // The UPDATE and the DELETE are gated by the same permission, so no seat is refused one and admitted the other. This makes
    // it happen on purpose, for the length of the test, with a restrictive policy that hides THIS upload's staging row from the
    // DELETE and no other row, so the check on the DELETE can fail without touching anything else that runs against the same
    // database. Without that check the document would be stored and the staging row left behind. The write-gate census
    // (clean-room step 8p) fails on any other restrictive write policy on a gated table, so this test must not run beside it:
    // the clean room runs the two one after the other, as it does for the tests here that switch a trigger off for a moment,
    // and a run killed between the create and the drop is cleaned up by the drop at the start of the next run.
    const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(8, 0x44), Buffer.from([0xFF, 0xD9])]);   // 12 bytes
    const send = (op: string, from: number, to: number) => fetch(
      `${BASE}/photos/chunk?op=${op}&lr=${lrDelivered.lrId}&offset=${from}&total=${jpeg.length}`,
      { method: 'POST', headers: { ...V, authorization: `Bearer ${suresh.access_token}`, 'content-type': 'text/plain' }, body: jpeg.subarray(from, to).toString('base64') });
    const stored = (op: string) => withDb(async (pg) => ({
      document: (await pg.query(`select byte_size from public.lr_documents where operation_id=$1`, [op])).rows[0]?.byte_size ?? null,
      staged: (await pg.query(`select received_bytes from public.photo_upload_staging where operation_id=$1`, [op])).rows[0]?.received_bytes ?? null,
    }));
    const op = uuid(), neighbour = uuid();
    expect((await send(op, 0, 6)).status).toBe(200);
    expect((await send(neighbour, 0, 6)).status).toBe(200);
    // `op` is a UUID this test just generated, so it is safe to put in the statement (DDL takes no bind parameters). The drop
    // first keeps a run that follows an aborted one from failing on a policy the aborted run left behind.
    await withDb((pg) => pg.query(
      `drop policy if exists zz_photo_delete_refused on public.photo_upload_staging;
       create policy zz_photo_delete_refused on public.photo_upload_staging as restrictive for delete to authenticated using (operation_id <> '${op}'::uuid)`));
    try {
      const refused = await send(op, 6, 12);
      await refusedByRowCount(refused, 'delete', 'a final chunk whose staging row cannot be removed is refused, not reported complete');
      expect(await stored(op), 'the whole transaction rolled back: no document beside a staging row that stayed').toEqual({ document: null, staged: 6 });
      // The policy names one upload. Another upload's staging row can still be removed while it is in place, which is what
      // keeps it from disturbing anything else that runs against this database.
      const other = await send(neighbour, 6, 12);
      expect(other.status, 'an upload the policy does not name completes').toBe(200);
      expect(await stored(neighbour)).toEqual({ document: jpeg.length, staged: null });
    } finally {
      await withDb((pg) => pg.query(`drop policy if exists zz_photo_delete_refused on public.photo_upload_staging`));
    }
    const finished = await send(op, 6, 12);   // the control: with the policy gone the same chunk completes
    expect(finished.status).toBe(200); expect((await finished.json()).received).toBe(jpeg.length);
    expect(await stored(op)).toEqual({ document: jpeg.length, staged: null });
  });

  it('device attribution: device_id from the command body and x-device-id on photo chunks land in Postgres', async () => {
    // Found on device 22-Aug: the engine never populated device_meta, so every command and photo
    // arrived with device_id = null. Server side must persist what the client sends, untouched.
    const DEV = 'device-test-7';
    const podOp = uuid();
    const c = await cmd(suresh.access_token, { operation_id: uuid(), entity_type: 'lr', entity_id: lrDelivered.lrId, command_type: 'CapturePOD',
      payload: { lr_id: lrDelivered.lrId, photo_operation_id: podOp }, device_id: DEV });
    expect(c.result).toBe('ACCEPTED');
    const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(10, 0x42), Buffer.from([0xFF, 0xD9])]);
    const up = await fetch(`${BASE}/photos/chunk?op=${podOp}&lr=${lrDelivered.lrId}&offset=0&total=${jpeg.length}`,
      { method: 'POST', headers: { ...V, authorization: `Bearer ${suresh.access_token}`, 'content-type': 'text/plain', 'x-device-id': DEV }, body: jpeg.toString('base64') });
    expect(up.status).toBe(200); expect((await up.json()).complete).toBe(true);
    if (!process.env.TRIZEL_TEST_DB) return;   // HTTP half proven; the stored values need the db
    const { Client } = await import('pg');
    const pg = new Client({ database: process.env.TRIZEL_TEST_DB }); await pg.connect();
    try {
      const po = await pg.query(`select device_id from public.processed_operations where operation_id=$1`, [c.operation_id ?? null]);
      const po2 = await pg.query(`select device_id from public.processed_operations where command_type='CapturePOD' and result->>'server_version'=$1`, [String(c.server_version)]);
      expect((po.rows[0] ?? po2.rows[0])?.device_id).toBe(DEV);
      const doc = await pg.query(`select device_id, byte_size from public.lr_documents where operation_id=$1`, [podOp]);
      expect(doc.rows[0]?.device_id).toBe(DEV); expect(doc.rows[0]?.byte_size).toBe(jpeg.length);
    } finally { await pg.end(); }
  });

  it('DEC-19: phone + one-time code signs a field user in; unknown numbers get the same answer and no code', async () => {
    const req = async (phone: string) => (await fetch(`${BASE}/auth/otp/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone }) })).json();
    const known = await req('98400 12345');                 // Ravi, without country code → +91 assumed
    expect(known.sent).toBe(true); expect(known.demo).toBe(true); expect(typeof known.demo_code).toBe('string');
    const unknown = await req('+919999999999');
    expect(unknown.sent).toBe(true); expect(unknown.demo_code).toBeUndefined();
    const bad = await fetch(`${BASE}/auth/otp/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '+919840012345', code: '000000' }) });
    expect(bad.status).toBe(401);
    const ok = await fetch(`${BASE}/auth/otp/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '+919840012345', code: known.demo_code }) });
    expect(ok.status).toBe(200); const sess = await ok.json();
    expect(sess.persona).toBe('driver'); expect(sess.name).toBe(ravi.name);
    const page = await fetch(`${BASE}/changes?cursor=0&limit=1`, { headers: H(sess.access_token) });
    expect(page.status).toBe(200);
    const reuse = await fetch(`${BASE}/auth/otp/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '+919840012345', code: known.demo_code }) });
    expect(reuse.status).toBe(401);                          // a code works once
  });

  /**
   * DEC-19 · THE SAME NUMBER IN TWO TENANTS. phone is unique per ACCOUNT, not globally
   * (migration 051's field_personas_account_phone_uq), so one handset registered by two companies
   * is a legitimate state rather than a corrupt one, and it arrives for real the day a second
   * tenant is onboarded. Until this test the resolver in /auth/otp/request took `rows[0]` off an
   * unordered scan: the driver was signed into whichever tenant the heap surfaced first, and RLS
   * then scoped every read and write downstream correctly to the WRONG company.
   *
   * The collision is built by giving the OTHER tenant's existing seat the same number - one UPDATE,
   * no new rows - so both candidates are fully provisioned personas with a membership and a role,
   * which is the real shape of the clash and not a half-seeded approximation of it. The number is
   * put back in `finally`, because seed-demo.sql only fills it `where phone is null` and would not
   * repair it on a re-run with CLEANROOM_KEEP_DB=1.
   */
  it('DEC-19: a number two tenants have registered is disambiguated by the driver, never guessed', async () => {
    const SHARED = '+919840012345';          // ravi's, in Broekman Demo
    const SINGLE = '+919840012346';          // anita's, in Broekman Demo and nowhere else
    const askFor = async (phone: string) => (await fetch(`${BASE}/auth/otp/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone }) })).json();
    const verify = async (phone: string, code: string) => fetch(`${BASE}/auth/otp/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone, code }) });
    const select = async (selection_token: string, account_id: string) => fetch(`${BASE}/auth/otp/select`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ selection_token, account_id }) });

    try {
      const tenants = await withDb(async (pg) => {
        await pg.query(`update public.field_personas set phone=$1 where demo_username='maya'`, [SHARED]);
        return (await pg.query(
          `select a.name as company, fp.account_id, fp.demo_username, fp.user_id, fp.display_name, fp.persona::text as persona
             from public.field_personas fp join public.accounts a on a.id = fp.account_id
            where fp.phone=$1 and fp.is_active order by a.name, fp.demo_username`, [SHARED])).rows;
      });
      // The ambiguity is REAL before anything is asserted about how it is handled. Two accounts,
      // two different people, one number - and the two seats are in different tenants.
      expect(tenants.length).toBe(2);
      expect(new Set(tenants.map((t: any) => t.account_id)).size).toBe(2);
      expect(tenants.map((t: any) => t.demo_username)).toEqual(['ravi', 'maya']);

      /* 1 · the request is unchanged. Two tenants must look exactly like one, or the count of
       *     companies a number belongs to becomes the very probe the endpoint refuses to be. */
      const ambiguous = await askFor(SHARED);
      const single = await askFor(SINGLE);
      const unknown = await askFor('+919999999999');
      // TRZ-322 · every request draws its own code now, so the two codes differ; everything else must not.
      const shape = (r: any) => ({ ...r, demo_code: typeof r.demo_code === 'string' && /^\d{6}$/.test(r.demo_code) ? 'six digits' : r.demo_code });
      expect(shape(ambiguous)).toEqual(shape(single));
      expect(ambiguous.sent).toBe(true);
      expect(unknown).toEqual({ sent: true });               // DEMO_MODE withholds the code only here

      /* 2 · a CORRECT code does not open a session. It asks, and names both companies. */
      const amb = await verify(SHARED, ambiguous.demo_code);
      expect(amb.status).toBe(409);
      const pick = await amb.json();
      expect(pick.error).toBe('account_selection_required');
      expect(pick.access_token).toBeUndefined();             // fails CLOSED, never an arbitrary tenant
      expect(typeof pick.selection_token).toBe('string');
      expect(pick.accounts.map((a: any) => a.company)).toEqual(tenants.map((t: any) => t.company));
      expect(pick.accounts.map((a: any) => a.account_id)).toEqual(tenants.map((t: any) => t.account_id));

      /* 3 · the driver names a company and lands in THAT one. Both ways round, deterministically:
       *     the defect was that one of these two outcomes was returned for both requests. */
      for (const t of tenants as any[]) {
        const a = await askFor(SHARED);
        const v = await (await verify(SHARED, a.demo_code)).json();
        const r = await select(v.selection_token, t.account_id);
        expect(r.status).toBe(200);
        const sess = await r.json();
        expect(sess.user_id).toBe(t.user_id);                // the seat in the chosen tenant
        expect(sess.name).toBe(t.display_name);
        expect(sess.persona).toBe(t.persona);
        // And the session really is scoped to that company: the consequence the defect had, not
        // just the shape of the token it handed back.
        const page = await changes(sess.access_token);
        const nums = page.changes.filter((c: any) => c.op === 'upsert' && c.entity_type === 'lr').map((c: any) => c.payload.lrNumber);
        if (t.demo_username === 'ravi') expect(nums.filter((n: string) => n?.startsWith('BLIS/')).length).toBeGreaterThan(0);
        else expect(nums.filter((n: string) => n?.startsWith('BLIS/'))).toEqual([]);
      }

      /* 4 · the ticket is single use, and it cannot be pointed at a tenant that did not match. */
      const a2 = await askFor(SHARED);
      const v2 = await (await verify(SHARED, a2.demo_code)).json();
      const elsewhere = await select(v2.selection_token, uuid());
      expect(elsewhere.status).toBe(403);
      expect((await elsewhere.json()).error).toBe('account_not_offered');
      expect((await select(v2.selection_token, (tenants as any[])[0].account_id)).status).toBe(200);
      expect((await select(v2.selection_token, (tenants as any[])[0].account_id)).status).toBe(401);
      // The code itself is still single use: the second verify finds no outstanding request.
      expect((await verify(SHARED, a2.demo_code)).status).toBe(401);
    } finally {
      const restored = await withDb(async (pg) =>
        (await pg.query(`update public.field_personas set phone='+919000000001' where demo_username='maya'`)).rowCount);
      if (restored !== 1) console.error(`DEC-19 ambiguity test could not restore maya's phone (rowCount=${restored})`);
    }
  });

  it('refresh issues a new access token for the same persona', async () => {
    const r = await fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: ravi.refresh_token }) });
    expect(r.status).toBe(200); const b = await r.json(); expect(b.persona).toBe('driver'); expect(b.access_token).not.toBe(ravi.access_token);
  });

  /**
   * The session answer names the COMPANY, on every path that issues one.
   *
   * The device files every queued command, photo, cached lorry receipt and sync cursor under
   * (company, person) since its schema v8, because one person can hold work for two companies on one
   * handset and those two pools must never merge. Until this field was returned the device had
   * nothing to file under: it wrote everything under an unknown company and adopted it later, which
   * works but leaves the separation dormant.
   *
   * It is not a capability. The device never asserts it back, and every request is still authorised
   * from the bearer token alone.
   */
  it.skipIf(!DB)('every path that opens a session names the company, and names the right one', async () => {
    const seat = await withDb(async (pg) => (await pg.query(
      `select fp.account_id, fp.user_id, a.name as company
         from public.field_personas fp join public.accounts a on a.id = fp.account_id
        where fp.demo_username='ravi'`)).rows[0]);

    // 1 · password login, which is how the ops desktop and the harnesses sign in.
    expect(ravi.account_id).toBe(seat.account_id);
    expect(ravi.user_id).toBe(seat.user_id);

    // 2 · the OTP path, which is how a driver signs in.
    const asked = await (await fetch(`${BASE}/auth/otp/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '+919840012345' }) })).json();
    const verified = await (await fetch(`${BASE}/auth/otp/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '+919840012345', code: asked.demo_code }) })).json();
    expect(verified.account_id).toBe(seat.account_id);

    // 3 · refresh, which must RENEW the session and so must name the same company, not re-resolve it.
    const refreshed = await (await fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: verified.refresh_token }) })).json();
    expect(refreshed.account_id).toBe(seat.account_id);

    // 4 · and a second seat at a DIFFERENT company names that one, so the field is not a constant.
    const other = await withDb(async (pg) => (await pg.query(
      `select account_id from public.field_personas where demo_username='maya'`)).rows[0]);
    expect(maya.account_id).toBe(other.account_id);
    expect(maya.account_id).not.toBe(seat.account_id);
  });

  /**
   * ONE PERSON WITH A SEAT AT TWO COMPANIES, and a refresh that must not move between them.
   *
   * `field_personas` is `unique (account_id, user_id)` and has NO unique constraint on user_id alone,
   * so this is a legitimate state: the same person employed by two tenants, each seat with its own
   * persona and its own role. The refresh path used to resolve with `where user_id = $1 limit 1`,
   * which returns whichever of the two rows the planner happened to surface. A refresh could
   * therefore renew a driver's session into the OTHER company, and RLS would then scope every read
   * and write downstream correctly to the wrong tenant - the same shape as the /auth/otp/request
   * defect the test above this one was written for.
   *
   * WHY THIS IS NOT A FLAKY ASSERTION ABOUT PLANNER ORDER. `limit 1` returns ONE row, so on the old
   * code both refreshes below answer with the SAME company. They cannot both be right. Whichever row
   * the planner prefers, one of the two assertions fails, which makes the ablation deterministic
   * without depending on which one it picks.
   *
   * The collision is built by moving maya's seat onto ravi's user id, which needs a membership on
   * that account whose role projects to maya's persona (dom062's trigger refuses a persona that
   * disagrees with the platform role). Both are put back in `finally`.
   */
  it.skipIf(!DB)('a refresh renews the seat it was minted for, never the same person at another company', async () => {
    const seats = await withDb(async (pg) => (await pg.query(
      `select demo_username, account_id, user_id, persona::text as persona
         from public.field_personas where demo_username in ('ravi','maya')`)).rows);
    const r = seats.find((x: any) => x.demo_username === 'ravi');
    const m = seats.find((x: any) => x.demo_username === 'maya');
    const mayasOwnUserId = m.user_id;

    try {
      await withDb(async (pg) => {
        await pg.query(
          `insert into public.accounts_memberships (user_id, account_id, account_role)
           values ($1, $2, 'lsp_delivery_staff')
           on conflict (user_id, account_id) do update set account_role='lsp_delivery_staff'`,
          [r.user_id, m.account_id]);
        await pg.query(`update public.field_personas set user_id=$1 where demo_username='maya'`, [r.user_id]);
      });

      // The two-seat state is REAL before anything is asserted about how it behaves.
      const bothSeats = await withDb(async (pg) => (await pg.query(
        `select account_id, persona::text as persona from public.field_personas where user_id=$1 and is_active order by account_id`,
        [r.user_id])).rows);
      expect(bothSeats.length).toBe(2);
      expect(new Set(bothSeats.map((x: any) => x.account_id)).size).toBe(2);

      // Each seat signs in by its own globally unique demo_username, so each sign-in is unambiguous.
      const asRavi = await login('ravi', 'pickup');
      const asMaya = await login('maya', 'other');
      expect(asRavi.user_id).toBe(asMaya.user_id);           // the SAME person
      expect(asRavi.account_id).not.toBe(asMaya.account_id); // at two companies

      const refresh = async (rt: string) => (await fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: rt }) })).json();

      // THE POINT. Each refresh stays in its own company. On `limit 1` these two answers are equal,
      // so at least one of them is the wrong tenant.
      expect((await refresh(asRavi.refresh_token)).account_id).toBe(r.account_id);
      expect((await refresh(asMaya.refresh_token)).account_id).toBe(m.account_id);
      // And the persona travels with the seat, not with the person.
      expect((await refresh(asRavi.refresh_token)).persona).toBe('driver');
      expect((await refresh(asMaya.refresh_token)).persona).toBe('delivery');
    } finally {
      const restored = await withDb(async (pg) => {
        const n = (await pg.query(`update public.field_personas set user_id=$1 where demo_username='maya'`, [mayasOwnUserId])).rowCount;
        await pg.query(`delete from public.accounts_memberships where user_id=$1 and account_id=$2`, [r.user_id, m.account_id]);
        return n;
      });
      if (restored !== 1) console.error(`two-seat refresh test could not restore maya's user_id (rowCount=${restored})`);
    }
  });
});
if (!BASE) describe('Demo API integration', () => { it.skip('set TRIZEL_API_BASE', () => {}); });
