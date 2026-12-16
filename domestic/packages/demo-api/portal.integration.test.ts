/**
 * TRZ-PORTAL · the customer portal over HTTP, black-box, against a running demo API
 * (TRIZEL_API_BASE) on the clean-room database with scripts/seed-demo.sql applied.
 *
 * The database-level proof that a customer cannot reach cost or another customer's rows lives in
 * migrations/tests/portal_projection.test.sql, where it belongs: 76 assertions over a sweep of
 * every relation in the schema. This suite proves the OTHER half — that the API in front of it
 * behaves, over real HTTP, as the same customer a browser would be:
 *
 *   P1  a booking request goes into the CARRIER's own inbox (public.bookings, source=portal),
 *       carries its references, is idempotent on a resend, and is refused in sentences when wrong
 *   P2  every shipment, active and historical, with the journey shaped done / now / next
 *   P3  the POD downloads as real bytes; every document row either has bytes or says why not
 *   --  and none of it is reachable by the customer next door
 *
 * Unlike the ops and mobile suites this one does NOT advance the seeded lifecycle: its fixtures are
 * the portal customers' own LRs (000950-000955, seed-demo-portal.sql), so it can share a database
 * with the other suites in the same vitest run without racing them for a fixture's state.
 */
import { describe, it, expect, beforeAll } from 'vitest';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE);
const V = { 'x-contract-version': '2' };
const uuid = () => crypto.randomUUID();

async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }),
  });
  expect(r.status, `login ${u}`).toBe(200);
  return r.json();
}
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });
const get = async (tok: string, path: string) => {
  const r = await fetch(`${BASE}${path}`, { headers: H(tok) });
  expect(r.status, path).toBe(200);
  return r.json();
};
const raw = (tok: string, path: string) => fetch(`${BASE}${path}`, { headers: H(tok) });
const post = (tok: string, path: string, body: unknown) =>
  fetch(`${BASE}${path}`, { method: 'POST', headers: H(tok), body: JSON.stringify(body) });

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

let coastal: any, kaveri: any;
let shipments: any[] = [];
const byLr = (n: string) => {
  const s = shipments.find((x) => x.lr_number === n);
  if (!s) throw new Error(`fixture ${n} missing from the projection`);
  return s;
};

d('TRZ-PORTAL · the customer portal (docs/15 A.3 P1-P3, go-live criterion 4)', () => {
  beforeAll(async () => {
    coastal = await login('coastal', 'portal');
    kaveri = await login('kaveri', 'portal');
    shipments = (await get(coastal.access_token, '/portal/shipments')).shipments;
  });

  /* ── who the caller is ──────────────────────────────────────────────────── */
  describe('the session', () => {
    it('resolves the customer to the carriers it is actually a customer of, and to nothing else', async () => {
      const me = await get(coastal.access_token, '/portal/me');
      expect(me.persona).toBe('customer');
      expect(me.carriers).toHaveLength(1);
      expect(me.carriers[0].customer_code).toBe('DEMO-C3');
      const theirs = await get(kaveri.access_token, '/portal/me');
      expect(theirs.carriers[0].customer_code).toBe('DEMO-C4');
    });

    it('a customer session cannot run an ops command, and is told so by the server', async () => {
      const r = await post(coastal.access_token, '/ops/commands', {
        operation_id: uuid(), entity_type: 'booking', entity_id: null, command_type: 'CreateBooking', payload: {},
      });
      const body = await r.json();
      expect(body.result).toBe('REJECTED');
      expect(body.reason).toMatch(/cannot perform CreateBooking/);
    });

    it('and reaches nothing through the ops read endpoints either', async () => {
      expect(await get(coastal.access_token, '/ops/bookings')).toHaveLength(0);
      const board = await get(coastal.access_token, '/ops/board');
      expect(board.flights).toHaveLength(0);
      expect(board.unassigned_lrs).toHaveLength(0);
      expect(board.kpis.active_lrs).toBe(0);
    });
  });

  /* ── P2 · live tracking ─────────────────────────────────────────────────── */
  describe('P2 · live shipment tracking', () => {
    it('lists every shipment of this customer and no other, active and historical alike', () => {
      for (const n of ['000950', '000951', '000952', '000953', '000954']) {
        expect(shipments.map((s) => s.lr_number)).toContain(`BLIS/MAA/26/${n}`);
      }
      expect(shipments.some((s) => s.lr_number === 'BLIS/MAA/26/000955')).toBe(false);   // the other customer's
      expect(shipments.every((s) => s.customer_relationship_id === shipments[0]!.customer_relationship_id)).toBe(true);
    });

    it('carries no cost, no vendor, no gross profit and no money at all — asserted over the payload the browser receives', () => {
      const forbidden = /(cost|vendor|supplier|buy_|margin|gross_profit|purchase|payable|_paise|amount|price|rate_|_rate)/;
      const leaked = Object.keys(shipments[0]!).filter((k) => forbidden.test(k));
      expect(leaked, `the wire payload leaked ${leaked.join(', ')}`).toEqual([]);
      // and the same assertion over the whole JSON body, not only its keys
      expect(JSON.stringify(shipments)).not.toMatch(/vendor|gross_profit|_paise/);
    });

    it('splits active from past the way a customer means it: delivered is done', async () => {
      const active = (await get(coastal.access_token, '/portal/shipments?scope=active')).shipments;
      const past = (await get(coastal.access_token, '/portal/shipments?scope=past')).shipments;
      expect(active.map((s: any) => s.lr_number)).not.toContain('BLIS/MAA/26/000954');
      expect(past.map((s: any) => s.lr_number)).toContain('BLIS/MAA/26/000954');
      expect(past.every((s: any) => !s.is_active)).toBe(true);
      expect(active.length + past.length).toBe(shipments.length);
    });

    it('finds a shipment by LR number, by MAWB and by PO number', async () => {
      expect((await get(coastal.access_token, '/portal/shipments?q=000952')).count).toBe(1);
      expect((await get(coastal.access_token, '/portal/shipments?q=098-44556677')).count).toBe(3);
      expect((await get(coastal.access_token, '/portal/shipments?q=PO/CP/2026/0441')).count).toBe(1);
    });

    it('shapes the journey done / now / next, in plain words, with no system vocabulary', async () => {
      const { shipment, steps } = await get(coastal.access_token, `/portal/shipments/${byLr('BLIS/MAA/26/000953').id}`);
      expect(shipment.status_label).toBe('Out for delivery');
      expect(steps.map((s: any) => s.label)).toEqual([
        'Booked', 'Picked up', 'At the airport', 'In the air', 'Out for delivery', 'Delivered',
      ]);
      expect(steps.filter((s: any) => s.is_done).map((s: any) => s.step))
        .toEqual(['booked', 'picked_up', 'at_airport', 'in_flight', 'out_for_delivery']);
      expect(steps[5].is_done).toBe(false);                       // Delivered is still ahead of it
      expect(steps.every((s: any) => !/_/.test(s.label))).toBe(true);   // labels are words; the keys keep the underscores
    });

    it('shows the whole journey even for a shipment that has barely started', async () => {
      const { steps } = await get(coastal.access_token, `/portal/shipments/${byLr('BLIS/MAA/26/000950').id}`);
      expect(steps).toHaveLength(6);
      expect(steps.filter((s: any) => s.is_done)).toHaveLength(1);
      expect(steps[0].occurred_at).toBeTruthy();
    });

    it('a shipment id belonging to the customer next door is a 404, not a 403 — the id is not an oracle', async () => {
      const mine = byLr('BLIS/MAA/26/000954').id;
      const r = await raw(kaveri.access_token, `/portal/shipments/${mine}`);
      expect(r.status).toBe(404);
      expect((await r.json()).message).toMatch(/not on your account/);
    });

    it('the projection follows the LR: an ops-side change appears on the next portal read', async () => {
      const LR = 'BLIS/MAA/26/000951';
      const find = (rows: any[]) => rows.find((s: any) => s.lr_number === LR);
      const before = find((await get(coastal.access_token, '/portal/shipments')).shipments);
      const original = await withDb((pg) => pg.query(
        `select status from public.house_records where lr_number=$1`, [LR]).then((r: any) => r.rows[0].status));
      const target = original === 'picked_up' ? 'in_transit_airport' : 'picked_up';
      const expected = { picked_up: 'Picked up', in_transit_airport: 'On the way to the airport' }[target]!;
      try {
        await withDb((pg) => pg.query(
          `update public.house_records set status=$2::public.lr_status, picked_up_at=coalesce(picked_up_at, now()) where lr_number=$1`, [LR, target]));
        // ?refresh=0 skips the projector, which is what the customer would see between the ops
        // change and the outbox worker catching up: the write-then-project latency ADR-007 accepts
        const stale = find((await get(coastal.access_token, '/portal/shipments?refresh=0')).shipments);
        expect(stale.status_label).toBe(before.status_label);
        const fresh = find((await get(coastal.access_token, '/portal/shipments')).shipments);
        expect(fresh.status_label).toBe(expected);
        expect(fresh.id).toBe(before.id);                        // the same row, updated, not a second one
        const { steps } = await get(coastal.access_token, `/portal/shipments/${before.id}`);
        expect(steps.find((s: any) => s.step === 'picked_up').is_done).toBe(true);
      } finally {
        await withDb((pg) => pg.query(
          `update public.house_records set status=$2::public.lr_status where lr_number=$1`, [LR, original]));
        await get(coastal.access_token, '/portal/shipments');    // put the projection back as we found it
      }
    });
  });

  /* ── P3 · document access ───────────────────────────────────────────────── */
  describe('P3 · document access', () => {
    it('offers all four documents the proposal names, and every row either has bytes or says why not', async () => {
      const { documents } = await get(coastal.access_token, `/portal/shipments/${byLr('BLIS/MAA/26/000954').id}`);
      expect(documents.map((x: any) => x.kind).sort()).toEqual(['lr', 'mawb', 'pod', 'tax_invoice']);
      // Asserted as a SHAPE, not as a count of what is missing. Until 23 Aug this said "three of
      // them are not there", which was true only while no generator existed; TRZ-DOC's committing
      // suite renders documents for every LR in the tenant (POST /doc/backfill), so a count here
      // would decide this suite's result by which of the two ran first - the order-dependence the
      // LR MUTATION OWNERSHIP note in scripts/seed-demo.sql exists to keep out.
      for (const d of documents) {
        expect(typeof d.title, d.kind).toBe('string');
        if (d.available) {
          expect(d.source_document_id ?? d.byte_size, `${d.kind} claims to be available`).toBeTruthy();
          expect(d.unavailable_reason, `${d.kind} is available and must not apologise`).toBeNull();
        } else {
          expect((d.unavailable_reason ?? '').length, `${d.kind} must say why not`).toBeGreaterThan(20);
        }
      }
    });

    it('downloads the POD as real bytes, because the delivery module really uploaded it', async () => {
      const { documents } = await get(coastal.access_token, `/portal/shipments/${byLr('BLIS/MAA/26/000954').id}`);
      const pod = documents.find((x: any) => x.kind === 'pod');
      expect(pod.available).toBe(true);
      const r = await raw(coastal.access_token, `/portal/documents/${pod.id}/file`);
      expect(r.status).toBe(200);
      expect(r.headers.get('content-type')).toBe('image/jpeg');
      const bytes = Buffer.from(await r.arrayBuffer());
      expect(bytes.length).toBe(pod.byte_size);
      expect(bytes[0]).toBe(0xFF); expect(bytes[1]).toBe(0xD8);                       // a JPEG, intact
      expect(bytes[bytes.length - 2]).toBe(0xFF); expect(bytes[bytes.length - 1]).toBe(0xD9);
    });

    it('refuses the same document to the customer next door, named by its exact id', async () => {
      const { documents } = await get(coastal.access_token, `/portal/shipments/${byLr('BLIS/MAA/26/000954').id}`);
      const pod = documents.find((x: any) => x.kind === 'pod');
      const r = await raw(kaveri.access_token, `/portal/documents/${pod.id}/file`);
      expect(r.status).toBe(403);
      expect((await r.json()).message).toMatch(/not yours/);
    });

    it('an unavailable document is a 404 and never an empty file', async () => {
      // 000950 has only been booked, so its air waybill and tax invoice cannot exist on any run.
      const { documents } = await get(coastal.access_token, `/portal/shipments/${byLr('BLIS/MAA/26/000950').id}`);
      const missing = documents.filter((x: any) => !x.available);
      expect(missing.length, 'a booked shipment has documents that cannot exist yet').toBeGreaterThan(0);
      for (const d of missing) {
        const r = await raw(coastal.access_token, `/portal/documents/${d.id}/file`);
        expect(r.status, d.kind).toBe(404);
      }
    });
  });

  /* ── P1 · booking request ───────────────────────────────────────────────── */
  describe('P1 · booking request', () => {
    const opId = uuid();
    let reference = '';

    it("submits the proposal's whole payload and lands it in the carrier's own inbox", async () => {
      const reference_data = await get(coastal.access_token, '/portal/reference');
      const airport = (code: string) => reference_data.airports.find((a: any) => a.location_code === code).id;
      const r = await post(coastal.access_token, '/portal/bookings', {
        operation_id: opId,
        payload: {
          consignor_name: 'Coastal Polymers Pvt Ltd', consignor_address: 'Sipcot Phase II, Hosur', consignor_pin: '635109',
          consignee_name: 'Northern Moulding Works', consignee_address: 'Sector 63, Noida', consignee_pin: '201301',
          origin_location_id: airport('MAA'), destination_location_id: airport('DEL'),
          origin_state: 'Tamil Nadu', destination_state: 'Delhi',
          mode: 'air_a2a', payment_mode: 'prepaid', pieces: '5', declared_weight_kg: '151',
          commodity: 'Polymer granules', pickup_date: '2026-09-02', po_number: 'PO/CP/2026/0455',
          refs: [{ customer_invoice_number: 'CP/INV/26-27/0999', e_way_bill_number: '551122334455',
                   part_numbers: ['CP-RES-4410', 'CP-RES-4412'], quantities: [3, 2] }],
        },
      });
      expect(r.status).toBe(201);
      const body = await r.json();
      reference = body.request.reference;
      expect(reference).toMatch(/^REQ-[0-9A-F]{8}$/);
      expect(body.request.status_label).toBe('With the team');
      expect(body.carrier).toBe('Coastal Polymers Pvt Ltd');

      await withDb(async (pg) => {
        const b = (await pg.query(
          `select b.*, cr.customer_code from public.bookings b join public.customer_relationships cr on cr.id=b.customer_id
            where b.id=$1`, [body.request.booking_id])).rows[0];
        expect(b.source).toBe('portal');
        expect(b.status).toBe('requested');
        expect(b.customer_code).toBe('DEMO-C3');
        expect(b.po_number).toBe('PO/CP/2026/0455');
        expect(b.pieces).toBe(5);
        expect(b.origin_state).toBe('Tamil Nadu');
        // the row is owned by the CARRIER, which is what makes it visible in the ops inbox
        expect(b.account_id).toBe((await pg.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id);
        const refs = (await pg.query(`select * from public.booking_customer_refs where booking_id=$1`, [b.id])).rows;
        expect(refs).toHaveLength(1);
        expect(refs[0].part_numbers).toEqual(['CP-RES-4410', 'CP-RES-4412']);
        expect(refs[0].quantities).toEqual([3, 2]);
        const ev = (await pg.query(
          `select * from public.domain_events where entity_id=$1 and event_type='BOOKING_CREATED'`, [b.id])).rows;
        expect(ev).toHaveLength(1);
        expect(ev[0].payload.source).toBe('portal');
        expect(ev[0].actor_user_id).toBe(coastal.user_id);     // the customer, not the definer's owner
        expect((await pg.query(`select count(*)::int as n from public.outbox where event_id=$1`, [ev[0].id])).rows[0].n).toBe(1);
      });
    });

    it('shows the customer their own request, and never the LSP row behind it', async () => {
      const { requests } = await get(coastal.access_token, '/portal/bookings');
      const mine = requests.find((x: any) => x.reference === reference);
      expect(mine.status_label).toBe('With the team');
      expect(mine.refs).toHaveLength(1);
      expect(mine.refs[0].part_numbers).toEqual(['CP-RES-4410', 'CP-RES-4412']);
      expect(await get(coastal.access_token, '/ops/bookings')).toHaveLength(0);
    });

    it('is idempotent: the same operation_id returns the original request and raises nothing new', async () => {
      const before = await withDb((pg) =>
        pg.query(`select count(*)::int as n from public.bookings where source='portal'`).then((r: any) => r.rows[0].n));
      const r = await post(coastal.access_token, '/portal/bookings', {
        operation_id: opId, payload: { consignor_name: 'Different', consignee_name: 'Different' },
      });
      expect(r.status).toBe(200);
      const body = await r.json();
      expect(body.request.reference).toBe(reference);
      expect(body.request.replayed).toBe(true);
      const after = await withDb((pg) =>
        pg.query(`select count(*)::int as n from public.bookings where source='portal'`).then((r: any) => r.rows[0].n));
      expect(after).toBe(before);
    });

    it("refuses a request that is not one, in the customer's language and with a 400", async () => {
      for (const [payload, expected] of [
        [{ consignee_name: 'Y' }, /consignor needs a name/],
        [{ consignor_name: 'X' }, /consignee needs a name/],
        [{ consignor_name: 'X', consignee_name: 'Y', pieces: '0' }, /count of one or more/],
        [{ consignor_name: 'X', consignee_name: 'Y', declared_weight_kg: '-4' }, /more than zero kilograms/],
        [{ consignor_name: 'X', consignee_name: 'Y', mode: 'sea' }, /airport to airport, or door to door/],
        [{ consignor_name: 'X', consignee_name: 'Y', refs: [{ part_numbers: ['A', 'B'], quantities: [1] }] }, /pair up, one for one/],
      ] as Array<[Record<string, unknown>, RegExp]>) {
        const r = await post(coastal.access_token, '/portal/bookings', { operation_id: uuid(), payload });
        expect(r.status, JSON.stringify(payload)).toBe(400);
        expect((await r.json()).message).toMatch(expected);
      }
    });

    it("cannot be submitted in another customer's name, even with their relationship id", async () => {
      const theirs = (await get(kaveri.access_token, '/portal/me')).carriers[0].customer_relationship_id;
      const r = await post(coastal.access_token, '/portal/bookings', {
        customer_relationship_id: theirs, operation_id: uuid(),
        payload: { consignor_name: 'X', consignee_name: 'Y' },
      });
      expect(r.status).toBe(400);                                  // not one of MY carriers
      expect((await r.json()).error).toBe('no_carrier');
    });

    it('converts into an LR through the ops desk, carrying what the customer typed', async () => {
      const before = (await get(coastal.access_token, '/portal/bookings')).requests
        .find((x: any) => x.reference === reference);
      expect(before.status).toBe('requested');
      const priya = await login('priya', 'ops');
      const r = await post(priya.access_token, '/ops/commands', {
        operation_id: uuid(), entity_type: 'booking', entity_id: before.source_booking_id,
        command_type: 'CreateDraftLR', payload: {},
      });
      const out = await r.json();
      expect(out.result, out.reason).toBe('ACCEPTED');
      const after = (await get(coastal.access_token, '/portal/bookings')).requests
        .find((x: any) => x.reference === before.reference);
      expect(after.status_label).toBe('Accepted');
      expect(after.converted_lr_number).toBe(out.lr_number);
      // and the new LR is now a shipment the customer can track, with the references they typed
      const tracked = (await get(coastal.access_token, '/portal/shipments')).shipments
        .find((s: any) => s.lr_number === out.lr_number);
      expect(tracked.status_label).toBe('Booked');
      expect(tracked.po_number).toBe('PO/CP/2026/0455');
      await withDb(async (pg) => {
        const refs = (await pg.query(
          `select * from public.lr_customer_refs where house_record_id=$1`, [out.lr_id])).rows;
        expect(refs).toHaveLength(1);
        expect(refs[0].e_way_bill_number).toBe('551122334455');   // the E-Way Bill the CUSTOMER typed
        expect(refs[0].part_numbers).toEqual(['CP-RES-4410', 'CP-RES-4412']);
      });
    });
  });
});
