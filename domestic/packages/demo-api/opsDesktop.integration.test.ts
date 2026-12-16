/**
 * TRZ-WEB-OPS · the ops desktop over HTTP, black-box, against a running demo API
 * (TRIZEL_API_BASE) on the clean-room database with scripts/seed-demo.sql applied.
 *
 * Every command is proven three ways, per the lane brief: the happy path (with the Postgres row
 * and the domain event it produced), a wrong-state rejection in the operator's own words, and a
 * replay of the same operation_id that returns the original result and changes nothing.
 *
 * Like the mobile suite, this ADVANCES the seeded fixtures, so it runs once per fresh database.
 *
 * Every fixture it touches is its OWN: the 000970-000982 block seed-demo-ops.sql creates, plus the
 * LRs and bookings this suite creates through the API. It shares no LR with the mobile suite
 * (demoApi.integration.test.ts) or the portal suite, in either direction - see the LR MUTATION
 * OWNERSHIP note in scripts/seed-demo.sql. It borrowed 000998 and 000985 from the mobile suite until
 * 23 Aug, and its DepartAirport on 000998 left that LR departed when the mobile suite needed it
 * at_airport; run in file order rather than interleaved, three mobile cases failed every time.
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
  expect(r.status).toBe(200);
  return r.json();
}
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });
const get = async (tok: string, path: string) => {
  const r = await fetch(`${BASE}${path}`, { headers: H(tok) });
  expect(r.status).toBe(200);
  return r.json();
};
async function ops(tok: string, body: Record<string, unknown>) {
  const r = await fetch(`${BASE}/ops/commands`, { method: 'POST', headers: H(tok), body: JSON.stringify(body) });
  expect(r.status).toBe(200);
  return r.json();
}
/** One command with a fresh operation_id, plus the body so a replay can resend it verbatim. */
const command = (type: string, entityType: string, entityId: string | null, payload: Record<string, unknown> = {}) =>
  ({ operation_id: uuid(), entity_type: entityType, entity_id: entityId, command_type: type, payload });

/** Superuser connection: the tenant-admin / auditor seat, never the API's own session. */
async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}
const lrRow = (pg: any, lrId: string) => pg.query(`select * from public.house_records where id=$1`, [lrId]).then((r: any) => r.rows[0]);
const eventsFor = (pg: any, entityId: string) =>
  pg.query(`select id, event_type, source, payload from public.domain_events where entity_id=$1 order by id`, [entityId]).then((r: any) => r.rows);

let priya: any, ravi: any, anita: any, maya: any;
let ref: any;
let lrIds: Record<string, string> = {};
let flights: Record<string, string> = {};

/** Resolve the seeded fixtures by their stable LR numbers / flight numbers. */
async function loadFixtures() {
  ref = await get(priya.access_token, '/ops/reference');
  const all = await get(priya.access_token, '/ops/lrs');
  for (const h of all) lrIds[h.lr_number] = h.id;
  for (const f of ref.flights) if (f.flight_number) flights[f.flight_number] = f.id;
}

d('Ops desktop · the commands behind the desktop LR form and the control tower', () => {
  beforeAll(async () => {
    priya = await login('priya', 'ops');
    ravi = await login('ravi', 'pickup');
    anita = await login('anita', 'airport');
    maya = await login('maya', 'other');
    await loadFixtures();
  });

  it('resolves the ops persona SERVER-side and lists only this account\'s reference data', () => {
    expect(priya.persona).toBe('operations');
    expect(ref.customers.length).toBeGreaterThan(0);
    expect(ref.drivers.length).toBeGreaterThan(0);
    expect(ref.vehicles.length).toBeGreaterThan(0);
    expect(ref.config.lr_number_format).toBe('BLIS/{branch}/{yy}/{seq6}');   // ASM-10, from tenant_config
  });

  it('refuses an ops command from a persona that may not run it, decided by the server', async () => {
    const r = await ops(ravi.access_token, command('CreateDraftLR', 'booking', null, {}));
    expect(r.result).toBe('REJECTED');
    expect(r.reason).toMatch(/driver.*cannot perform CreateDraftLR/);
  });

  it('CreateBooking: ops records a request that came in by phone, with its customer references', async () => {
    const cust = ref.customers[0];
    const maa = ref.airports.find((a: any) => a.location_code === 'MAA');
    const blr = ref.airports.find((a: any) => a.location_code === 'BLR');
    const body = command('CreateBooking', 'booking', null, {
      customer_id: cust.id, source: 'ops', mode: 'air_a2a', payment_mode: 'prepaid',
      origin_location_id: maa.id, destination_location_id: blr.id, origin_state: 'Tamil Nadu', destination_state: 'Karnataka',
      consignor_name: 'Suite Consignor Ltd', consignor_address: 'Ambattur, Chennai', consignor_pin: '600058',
      consignee_name: 'Suite Consignee Works', consignee_address: 'Peenya, Bengaluru', consignee_pin: '560058',
      pieces: 4, declared_weight_kg: 88, commodity: 'Test cargo', pickup_date: '2026-08-24', po_number: 'SUITE-PO-1',
      refs: [{ customer_invoice_number: 'SUITE/INV/1', e_way_bill_number: '891234567001', part_numbers: ['SP-1', 'SP-2'], quantities: [5, 6] }],
      notes: 'Booked over the phone by the suite.',
    });
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    expect(r.booking_id).toBeTruthy();

    const detail = await get(priya.access_token, `/ops/bookings/${r.booking_id}`);
    expect(detail.status).toBe('requested');
    expect(detail.source).toBe('ops');
    expect(detail.po_number).toBe('SUITE-PO-1');
    expect(detail.refs[0].part_numbers).toEqual(['SP-1', 'SP-2']);
    expect(detail.refs[0].quantities).toEqual([5, 6]);

    // replay: the original result, no second booking
    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);
    expect(again.booking_id).toBe(r.booking_id);
    if (!DB) return;
    await withDb(async (pg) => {
      expect((await pg.query(`select count(*)::int as n from public.bookings where po_number='SUITE-PO-1'`)).rows[0].n).toBe(1);
      const ev = await eventsFor(pg, r.booking_id);
      expect(ev.map((e: any) => e.event_type)).toEqual(['BOOKING_CREATED']);
      expect(ev[0].source).toBe('web');
    });
    lrIds['__suiteBooking'] = r.booking_id;   // reused by the conversion test below
  });

  it('CreateBooking rejects a customer that is not ours, and a part number without its quantity', async () => {
    const bad = await ops(priya.access_token, command('CreateBooking', 'booking', null, {
      customer_id: crypto.randomUUID(), consignor_name: 'A', consignee_name: 'B',
    }));
    expect(bad.result).toBe('REJECTED');
    expect(bad.reason).toMatch(/not in your customer list/);

    const unpaired = await ops(priya.access_token, command('CreateBooking', 'booking', null, {
      customer_id: ref.customers[0].id, consignor_name: 'A', consignee_name: 'B',
      refs: [{ part_numbers: ['P1', 'P2'], quantities: [1] }],
    }));
    expect(unpaired.result).toBe('REJECTED');
    expect(unpaired.reason).toMatch(/part number needs its quantity/);
  });

  it('CreateDraftLR: a booking becomes a numbered draft LR with the customer\'s details already in it (ASM-10, ASM-01)', async () => {
    const bookings = await get(priya.access_token, '/ops/bookings?status=requested');
    const booking = bookings.find((b: any) => b.po_number === 'ST-PO-0092');
    expect(booking).toBeTruthy();

    const body = command('CreateDraftLR', 'booking', booking.id, {
      packages: [{ pieces: 15, length_cm: 100, breadth_cm: 80, height_cm: 60, packaging: 'Pallet' }],
    });
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    expect(r.lr_number).toMatch(/^BLIS\/MAA\/26\/\d{6}$/);          // ASM-10 format from tenant_config
    lrIds['__converted'] = r.lr_id;

    const lr = await get(priya.access_token, `/ops/lrs/${r.lr_id}`);
    expect(lr.status).toBe('draft');
    expect(lr.consignor_name).toBe('Southern Textiles');            // pre-populated from the booking
    expect(lr.consignee_name).toBe('Western Garments Hub');
    expect(lr.customer_name).toBe('Southern Textiles');             // billing customer carried over
    expect(lr.pickup_date).toBe(booking.pickup_date);
    expect(lr.mode).toBe('air_d2d');
    expect(lr.payment_mode).toBe('to_be_billed');
    expect(lr.declared_pieces).toBe(15);
    expect(lr.packages).toHaveLength(1);
    expect(lr.refs[0].part_numbers).toEqual(['KG-TEE-M', 'KG-TEE-L']);   // refs copied 1:1 from the booking
    expect(lr.refs[0].quantities).toEqual([600, 400]);
    expect(lr.refs[0].e_way_bill_number).toBe('831234567002');
    expect(lr.timeline.map((e: any) => e.event_type)).toEqual(['LR_CREATED']);

    // the booking is converted and says which LR it became
    const after = await get(priya.access_token, `/ops/bookings/${booking.id}`);
    expect(after.status).toBe('converted');
    expect(after.converted_lr_number).toBe(r.lr_number);

    // replay: same result, no second LR
    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);
    expect(again.lr_id).toBe(r.lr_id);
    // a NEW operation_id on an already-converted booking is refused and names the LR
    const twice = await ops(priya.access_token, command('CreateDraftLR', 'booking', booking.id, {}));
    expect(twice.result).toBe('REJECTED');
    expect(twice.reason).toContain(r.lr_number);
    if (!DB) return;
    await withDb(async (pg) => {
      expect((await pg.query(`select count(*)::int as n from public.house_records where booking_id=$1`, [booking.id])).rows[0].n).toBe(1);
      const row = await lrRow(pg, r.lr_id);
      expect(row.status).toBe('draft');
      expect(row.lr_date).toBeTruthy();
    });
  });

  it('the SFR field is offered in reference data, and stored, only for a customer the tenant configured for it (REQ-PLT-06)', async () => {
    if (!DB) return;
    await withDb(async (pg) => {
      const acct = (await pg.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
      const cust = ref.customers[0];
      const key = `customer:${cust.id}:lr.sfr_field.enabled`;

      // before configuring: reference data says this customer does not get the field
      const before = await get(priya.access_token, '/ops/reference');
      expect(before.customers.find((c: any) => c.id === cust.id).sfr_field_enabled).toBe(false);

      try {
        await pg.query(
          `insert into public.tenant_config (account_id, key, value) values ($1,$2,'true'::jsonb)
           on conflict (account_id, key) do update set value=excluded.value`,
          [acct, key]);
        const after = await get(priya.access_token, '/ops/reference');
        expect(after.customers.find((c: any) => c.id === cust.id).sfr_field_enabled).toBe(true);

        const body = command('CreateDraftLR', 'booking', null, {
          billing_customer_id: cust.id, consignor_name: 'SFR Co', consignee_name: 'SFR Recipient',
          origin_location_id: ref.airports.find((a: any) => a.location_code === 'MAA').id,
          sfr_number: 'SFR/ZF/2026/7788',
        });
        const r = await ops(priya.access_token, body);
        expect(r.result).toBe('ACCEPTED');

        const lr = await get(priya.access_token, `/ops/lrs/${r.lr_id}`);
        expect(lr.sfr_number).toBe('SFR/ZF/2026/7788');
        const row = await lrRow(pg, r.lr_id);
        expect(row.sfr_number).toBe('SFR/ZF/2026/7788');
      } finally {
        await pg.query(`delete from public.tenant_config where account_id=$1 and key=$2`, [acct, key]);
      }

      // and back off: the field is gone from reference data again
      const restored = await get(priya.access_token, '/ops/reference');
      expect(restored.customers.find((c: any) => c.id === cust.id).sfr_field_enabled).toBe(false);
    });
  });

  it('LR numbers run in sequence per branch, and a number already used is never re-issued', async () => {
    const cust = ref.customers[0];
    const maa = ref.airports.find((a: any) => a.location_code === 'MAA');
    const mk = () => ops(priya.access_token, command('CreateDraftLR', 'booking', null, {
      billing_customer_id: cust.id, consignor_name: 'Sequence Co', consignee_name: 'Sequence Recipient',
      origin_location_id: maa.id, mode: 'air_a2a',
    }));
    const a = await mk(); const b = await mk();
    expect(a.result).toBe('ACCEPTED'); expect(b.result).toBe('ACCEPTED');
    const seq = (n: string) => Number(n.split('/').pop());
    expect(seq(b.lr_number)).toBe(seq(a.lr_number) + 1);
    lrIds['__seqA'] = a.lr_id; lrIds['__seqB'] = b.lr_id;
    if (!DB) return;
    await withDb(async (pg) => {
      const n = (await pg.query(`select count(distinct lr_number)::int as n, count(*)::int as total from public.house_records`)).rows[0];
      expect(n.n).toBe(n.total);   // every LR number in the account is unique
    });
  });

  it('CreateDraftLR needs an origin airport (the LR number takes its branch from it) and a billing customer', async () => {
    const noOrigin = await ops(priya.access_token, command('CreateDraftLR', 'booking', null, {
      billing_customer_id: ref.customers[0].id, consignor_name: 'A', consignee_name: 'B',
    }));
    expect(noOrigin.result).toBe('REJECTED');
    expect(noOrigin.reason).toMatch(/origin airport/);

    const noCustomer = await ops(priya.access_token, command('CreateDraftLR', 'booking', null, {
      consignor_name: 'A', consignee_name: 'B', origin_location_id: ref.airports[0].id,
    }));
    expect(noCustomer.result).toBe('REJECTED');
    expect(noCustomer.reason).toMatch(/billing customer/);
  });

  it('AssignDriver: draft -> assigned, and the vehicle number is emitted for the customer (REQ-OPS-12)', async () => {
    const lrId = lrIds['__converted']!;
    const driver = ref.drivers[0], vehicle = ref.vehicles[0];
    const body = command('AssignDriver', 'lr', lrId, { driver_id: driver.id, vehicle_id: vehicle.id });
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    expect(r.vehicle_number).toBe(vehicle.vehicle_number);

    const lr = await get(priya.access_token, `/ops/lrs/${lrId}`);
    expect(lr.status).toBe('assigned');
    expect(lr.driver_name).toBe(driver.full_name);
    expect(lr.vehicle_number).toBe(vehicle.vehicle_number);
    const kinds = lr.timeline.map((e: any) => e.event_type);
    expect(kinds).toContain('LR_ASSIGNED');
    expect(kinds).toContain('VEHICLE_NUMBER_NOTIFICATION');

    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);
    if (!DB) return;
    await withDb(async (pg) => {
      const ev = await eventsFor(pg, lrId);
      // docs/event-contracts.md: SVC's outbox processor renders the customer's message straight from
      // these payloads, so the driver and the vehicle must be IN them, not joined for afterwards.
      const assigned = ev.find((e: any) => e.event_type === 'LR_ASSIGNED');
      expect(assigned.payload.vehicle_number).toBe(vehicle.vehicle_number);
      expect(assigned.payload.driver_name).toBe(driver.full_name);
      expect(assigned.payload.driver_id).toBe(driver.id);
      expect(assigned.payload.vehicle_id).toBe(vehicle.id);
      expect(assigned.payload.lr_number).toBeTruthy();
      const notif = ev.find((e: any) => e.event_type === 'VEHICLE_NUMBER_NOTIFICATION');
      expect(notif.payload.vehicle_number).toBe(vehicle.vehicle_number);
      expect(notif.payload.customer_name).toBe('Southern Textiles');   // who to tell
      expect(notif.payload.driver_name).toBe(driver.full_name);
      expect(notif.payload.reason).toBe('assignment');
      expect(notif.correlation_id ?? true).toBeTruthy();
      // the notification rides the outbox, so the SVC lane's processor will see it
      const out = await pg.query(`select processed_at from public.outbox where event_id=$1`, [notif.id]);
      expect(out.rows[0]).toBeTruthy();
      expect(out.rows[0].processed_at).toBeNull();
      // exactly one assignment happened despite the replay
      expect(ev.filter((e: any) => e.event_type === 'LR_ASSIGNED')).toHaveLength(1);
    });
  });

  it('AssignDriver re-assigns while still assigned (a second event, no illegal transition) and refuses a stranger\'s driver', async () => {
    const lrId = lrIds['__converted']!;
    const other = ref.drivers[1] ?? ref.drivers[0];
    const vehicle = ref.vehicles[1] ?? ref.vehicles[0];
    const r = await ops(priya.access_token, command('AssignDriver', 'lr', lrId, { driver_id: other.id, vehicle_id: vehicle.id }));
    expect(r.result).toBe('ACCEPTED');
    const lr = await get(priya.access_token, `/ops/lrs/${lrId}`);
    expect(lr.status).toBe('assigned');
    expect(lr.driver_name).toBe(other.full_name);

    const unknown = await ops(priya.access_token, command('AssignDriver', 'lr', lrId, { driver_id: crypto.randomUUID(), vehicle_id: vehicle.id }));
    expect(unknown.result).toBe('REJECTED');
    expect(unknown.reason).toMatch(/driver list/);
    if (!DB) return;
    await withDb(async (pg) => {
      const ev = await eventsFor(pg, lrId);
      expect(ev.filter((e: any) => e.event_type === 'LR_ASSIGNED')).toHaveLength(2);
      expect(ev.filter((e: any) => e.event_type === 'VEHICLE_NUMBER_NOTIFICATION').pop().payload.reason).toBe('vehicle_changed');
    });
  });

  it('AssignDriver refuses an LR that has moved past draft, in the operator\'s own words', async () => {
    const lrId = lrIds['BLIS/MAA/26/000977']!;   // delivered in the seed, and this lane's own fixture
    const r = await ops(priya.access_token, command('AssignDriver', 'lr', lrId, { driver_id: ref.drivers[0].id, vehicle_id: ref.vehicles[0].id }));
    expect(r.result).toBe('REJECTED');
    expect(r.reason).toMatch(/needs a draft LR; BLIS\/MAA\/26\/000977 is delivered/);
  });

  it('LinkToMaster puts the LR on a flight, and re-pointing it is recorded as a reroute (ASM-02)', async () => {
    const lrId = lrIds['__seqA']!;
    const first = flights['AI-505']!, second = flights['AI-202']!;
    const body = command('LinkToMaster', 'lr', lrId, { master_shipment_id: first });
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    expect(r.flight_number).toBe('AI-505');

    const same = await ops(priya.access_token, command('LinkToMaster', 'lr', lrId, { master_shipment_id: first }));
    expect(same.result).toBe('REJECTED');
    expect(same.reason).toMatch(/already on AI-505/);

    const moved = await ops(priya.access_token, command('LinkToMaster', 'lr', lrId, { master_shipment_id: second }));
    expect(moved.result).toBe('ACCEPTED');

    const replay = await ops(priya.access_token, body);
    expect(replay.replayed).toBe(true);
    if (!DB) return;
    await withDb(async (pg) => {
      const row = await lrRow(pg, lrId);
      expect(row.master_shipment_id).toBe(second);   // one master per LR, the FK not a join table
      const links = (await eventsFor(pg, lrId)).filter((e: any) => e.event_type === 'LR_LINKED_TO_MASTER');
      expect(links).toHaveLength(2);
      expect(links[1].payload.rerouted).toBe(true);
      expect(links[1].payload.previous_flight_number).toBe('AI-505');
    });
  });

  it('DepartForAirport gives docs/01 §8 step 5 an owner: picked_up -> in_transit_airport', async () => {
    const lrId = lrIds['BLIS/MAA/26/000982']!;   // picked_up in the seed
    const body = command('DepartForAirport', 'lr', lrId, {});
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    expect((await get(priya.access_token, `/ops/lrs/${lrId}`)).status).toBe('in_transit_airport');
    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);
    const wrong = await ops(priya.access_token, command('DepartForAirport', 'lr', lrIds['BLIS/MAA/26/000977']!, {}));
    expect(wrong.result).toBe('REJECTED');
    expect(wrong.reason).toMatch(/needs a picked up LR/);
  });

  it('DepartAirport on ONE LR: at_airport -> departed, and the flight gets its ATD', async () => {
    const lrId = lrIds['BLIS/MAA/26/000981']!;   // at_airport on AI-202
    const atd = '2026-08-22T09:15:00.000Z';
    const body = command('DepartAirport', 'lr', lrId, { atd });
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    expect((await get(priya.access_token, `/ops/lrs/${lrId}`)).status).toBe('departed');
    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);
    if (!DB) return;
    await withDb(async (pg) => {
      // Index access is `string | undefined` under noUncheckedIndexedAccess: fail loudly on a
      // missing fixture rather than assert it away, so a broken seed names itself.
      const flightId = flights['AI-202'];
      if (!flightId) throw new Error('fixture flight AI-202 is missing from the seed');
      const ms = (await pg.query(`select atd from public.master_shipments where id=$1`, [flightId])).rows[0];
      expect(new Date(ms.atd).toISOString()).toBe(atd);   // the client's instant, not the server's clock
      // FLIGHT_DEPARTED is a master_shipment event by contract, even when one LR moved: it is
      // published against the flight, and names the LRs that actually went in house_record_ids[].
      expect((await eventsFor(pg, lrId)).filter((e: any) => e.event_type === 'FLIGHT_DEPARTED')).toHaveLength(0);
      const ev = (await eventsFor(pg, flightId)).filter((e: any) => e.event_type === 'FLIGHT_DEPARTED');
      expect(ev).toHaveLength(1);
      expect(ev[0].payload.flight_number).toBe('AI-202');
      expect(ev[0].payload.master_shipment_id).toBe(flightId);
      expect(ev[0].payload.house_record_ids).toEqual([lrId]);
    });
    // ... and the LR's own timeline still shows it, because the detail screen reads the master's
    // events for the flight this LR is on (docs/event-contracts.md grain note).
    const detail = await get(priya.access_token, `/ops/lrs/${lrId}`);
    expect(detail.timeline.map((e: any) => e.event_type)).toContain('FLIGHT_DEPARTED');
  });

  it('DepartAirport on a FLIGHT moves every LR that is ready and names the ones that are not', async () => {
    const msId = flights['AI-505']!;
    const body = command('DepartAirport', 'master_shipment', msId, { atd: '2026-08-22T10:00:00.000Z' });
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    expect(r.moved.length).toBeGreaterThanOrEqual(3);                       // the three at_airport houses
    expect(r.skipped.some((s: any) => s.status === 'picked up')).toBe(true); // the one still on the truck, in plain words

    const board = await get(priya.access_token, '/ops/board');
    const flight = board.flights.find((f: any) => f.flight_number === 'AI-505');
    for (const n of r.moved) expect(flight.lrs.find((h: any) => h.lr_number === n).status).toBe('departed');

    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);
    const nothingLeft = await ops(priya.access_token, command('DepartAirport', 'master_shipment', msId, {}));
    expect(nothingLeft.result).toBe('REJECTED');
    expect(nothingLeft.reason).toMatch(/No LR on AI-505 is at the airport/);
  });

  it('ArriveDestination: departed -> arrived, on one LR and on a whole flight, with the ATA on the master', async () => {
    const lrId = lrIds['BLIS/MAA/26/000978']!;   // departed in the seed
    const ata = '2026-08-22T11:30:00.000Z';
    const one = await ops(priya.access_token, command('ArriveDestination', 'lr', lrId, { ata }));
    expect(one.result).toBe('ACCEPTED');
    expect((await get(priya.access_token, `/ops/lrs/${lrId}`)).status).toBe('arrived');

    const body = command('ArriveDestination', 'master_shipment', flights['AI-505']!, { ata });
    const flight = await ops(priya.access_token, body);
    expect(flight.result).toBe('ACCEPTED');
    expect(flight.moved.length).toBeGreaterThanOrEqual(3);
    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);

    const wrong = await ops(priya.access_token, command('ArriveDestination', 'lr', lrIds['BLIS/MAA/26/000972']!, {}));
    expect(wrong.result).toBe('REJECTED');
    expect(wrong.reason).toMatch(/needs a departed LR/);
    if (!DB) return;
    await withDb(async (pg) => {
      const ms = (await pg.query(`select ata from public.master_shipments where id=$1`, [flights['AI-505']])).rows[0];
      expect(new Date(ms.ata).toISOString()).toBe(ata);
    });
  });

  it('ArriveDestination rejects a malformed timestamp with the reason, never a 500', async () => {
    const r = await ops(priya.access_token, command('ArriveDestination', 'lr', lrIds['BLIS/MAA/26/000976']!, { ata: 'this morning' }));
    expect(r.result).toBe('REJECTED');
    expect(r.reason).toMatch(/ata "this morning" is not a valid timestamp/);
  });

  it('DispatchForDelivery: arrived -> out_for_delivery, ready for the delivery persona', async () => {
    const lrId = lrIds['BLIS/MAA/26/000976']!;   // arrived in the seed
    const body = command('DispatchForDelivery', 'lr', lrId, { driver_id: ref.drivers[0].id, vehicle_id: ref.vehicles[0].id });
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    const lr = await get(priya.access_token, `/ops/lrs/${lrId}`);
    expect(lr.status).toBe('out_for_delivery');
    expect(lr.timeline.map((e: any) => e.event_type)).toContain('DELIVERY_STARTED');
    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);
    const wrong = await ops(priya.access_token, command('DispatchForDelivery', 'lr', lrIds['BLIS/MAA/26/000972']!, {}));
    expect(wrong.result).toBe('REJECTED');
    expect(wrong.reason).toMatch(/needs an arrived LR/);
  });

  it('CloseLR closes an invoiced LR, and says plainly that invoicing is the Finance step for a POD-received one', async () => {
    const lrId = lrIds['BLIS/MAA/26/000974']!;      // invoiced in the seed
    const body = command('CloseLR', 'lr', lrId, {});
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    const lr = await get(priya.access_token, `/ops/lrs/${lrId}`);
    expect(lr.status).toBe('closed');
    expect(lr.closed_at).toBeTruthy();
    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);

    // pod_received -> invoiced is the FIN lane's transition: not built here, and not blocked here
    const notYet = await ops(priya.access_token, command('CloseLR', 'lr', lrIds['BLIS/MAA/26/000975']!, {}));
    expect(notYet.result).toBe('REJECTED');
    expect(notYet.reason).toMatch(/POD received.*Finance step/);
    if (!DB) return;
    await withDb(async (pg) => {
      const row = await lrRow(pg, lrId);
      expect(row.status).toBe('closed');
      expect(row.closed_at).toBeTruthy();
      expect((await eventsFor(pg, lrId)).filter((e: any) => e.event_type === 'LR_CLOSED')).toHaveLength(1);
      // the state machine's own table still allows pod_received -> invoiced: the slot is held, not closed
      const { LR_ALLOWED_TRANSITIONS } = await import('../domain/src/lrStateMachine');
      expect(LR_ALLOWED_TRANSITIONS.pod_received).toContain('invoiced');
    });
  });

  it('DeclineBooking needs a reason, records it, and only applies to a requested booking', async () => {
    const noReason = await ops(priya.access_token, command('DeclineBooking', 'booking', lrIds['__suiteBooking']!, {}));
    expect(noReason.result).toBe('REJECTED');
    expect(noReason.reason).toMatch(/reason for declining/);

    const body = command('DeclineBooking', 'booking', lrIds['__suiteBooking']!, { reason: 'No capacity on tomorrow morning\'s flight.' });
    const r = await ops(priya.access_token, body);
    expect(r.result).toBe('ACCEPTED');
    const after = await get(priya.access_token, `/ops/bookings/${lrIds['__suiteBooking']}`);
    expect(after.status).toBe('declined');
    expect(after.decline_reason).toMatch(/No capacity/);
    const again = await ops(priya.access_token, body);
    expect(again.replayed).toBe(true);
    const twice = await ops(priya.access_token, command('DeclineBooking', 'booking', lrIds['__suiteBooking']!, { reason: 'again' }));
    expect(twice.result).toBe('REJECTED');
    expect(twice.reason).toMatch(/Only a requested booking can be declined/);
  });

  it('every transition runs through the domain state machine: an illegal jump is refused even with a legal-looking command', async () => {
    // 000972 is picked_up: DispatchForDelivery would be picked_up -> out_for_delivery, which the
    // domain table (lrStateMachine.ts) does not allow, so the precondition and the guard agree.
    const r = await ops(priya.access_token, command('DispatchForDelivery', 'lr', lrIds['BLIS/MAA/26/000972']!, {}));
    expect(r.result).toBe('REJECTED');
    const { guardLrTransition } = await import('../domain/src/lrStateMachine');
    expect(guardLrTransition('picked_up', 'out_for_delivery', { occurredAt: new Date().toISOString(), actor: 'x', note: 'n' }).ok).toBe(false);
  });

  it('the board shows today\'s flights with their LRs, and the exceptions the thresholds define', async () => {
    const board = await get(priya.access_token, '/ops/board');
    expect(board.thresholds).toEqual({ weight_variance_pct: 5, pod_pending_hours: 48, booking_waiting_hours: 4 });
    expect(board.kpis.flights).toBeGreaterThan(0);
    expect(board.flights.every((f: any) => Array.isArray(f.lrs))).toBe(true);
    // weight variance: seeded 000973 is airline 150 vs CFS 120 = 25%, over the 5% threshold
    const variance = board.exceptions.find((e: any) => e.kind === 'weight_variance' && e.lr_number === 'BLIS/MAA/26/000973');
    expect(variance).toBeTruthy();
    expect(variance.detail).toMatch(/25\.0% apart, threshold 5%/);
    // POD pending: seeded 000977 was delivered three days ago with no POD
    const pod = board.exceptions.find((e: any) => e.kind === 'pod_pending' && e.lr_number === 'BLIS/MAA/26/000977');
    expect(pod).toBeTruthy();
    expect(pod.severity).toBe('critical');
    // bookings awaiting conversion appear too, and the count matches the inbox
    const waiting = await get(priya.access_token, '/ops/bookings?status=requested');
    expect(board.kpis.bookings_waiting).toBe(waiting.length);
    expect(board.exceptions.filter((e: any) => e.kind === 'booking_waiting')).toHaveLength(waiting.length);
    expect(board.head_seq).toBeGreaterThan(0);   // what the screen polls /changes against
  });

  it('the exception thresholds are the tenant\'s configuration, not numbers in the code', async () => {
    if (!DB) return;
    await withDb(async (pg) => {
      const acct = (await pg.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
      const set = (v: number) => pg.query(
        `update public.tenant_config set value=$3::jsonb, updated_at=now() where account_id=$1 and key=$2`,
        [acct, 'ops.exceptions.weight_variance_pct', String(v)]);
      const before = (await get(priya.access_token, '/ops/board')).exceptions.filter((e: any) => e.kind === 'weight_variance').length;
      expect(before).toBeGreaterThan(0);
      try {
        await set(50);   // 25% variance no longer clears the bar
        const relaxed = await get(priya.access_token, '/ops/board');
        expect(relaxed.thresholds.weight_variance_pct).toBe(50);
        expect(relaxed.exceptions.filter((e: any) => e.kind === 'weight_variance')).toHaveLength(0);
      } finally { await set(5); }
      expect((await get(priya.access_token, '/ops/board')).exceptions.filter((e: any) => e.kind === 'weight_variance')).toHaveLength(before);
    });
  });

  it('CreateDraftLR refuses to number an LR when the tenant has no configured format (ASM-10 swap point)', async () => {
    if (!DB) return;
    await withDb(async (pg) => {
      const acct = (await pg.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
      const saved = (await pg.query(`select value from public.tenant_config where account_id=$1 and key='lr.number_format'`, [acct])).rows[0];
      const body = command('CreateDraftLR', 'booking', null, {
        billing_customer_id: ref.customers[0].id, consignor_name: 'No Format Co', consignee_name: 'No Format Recipient',
        origin_location_id: ref.airports.find((a: any) => a.location_code === 'MAA').id,
      });
      try {
        await pg.query(`delete from public.tenant_config where account_id=$1 and key='lr.number_format'`, [acct]);
        const r = await fetch(`${BASE}/ops/commands`, { method: 'POST', headers: H(priya.access_token), body: JSON.stringify(body) });
        expect(r.status).toBe(500);
        expect((await r.json()).message).toContain('No stored value for config key "lr.number_format"');
        // rolled back: no LR, and the operation is not remembered, so the same id can succeed later
        expect((await pg.query(`select count(*)::int as n from public.house_records where consignor_name='No Format Co'`)).rows[0].n).toBe(0);
        expect((await pg.query(`select 1 from public.processed_operations where operation_id=$1`, [body.operation_id])).rowCount).toBe(0);
      } finally {
        await pg.query(`insert into public.tenant_config (account_id, key, value) values ($1,'lr.number_format',$2::jsonb)
                        on conflict (account_id, key) do update set value=excluded.value`, [acct, JSON.stringify(saved.value)]);
      }
      const ok = await ops(priya.access_token, body);   // same operation_id: a fresh attempt, not a replay of a failure
      expect(ok.result).toBe('ACCEPTED');
      expect(ok.replayed).toBeUndefined();
    });
  });

  it('the seed leaves no LR without a billing customer (the DEMO-C2 defect stays fixed)', async () => {
    if (!DB) return;
    // customer_relationships is UNIQUE(lsp_account_id, customer_account_id) and seed-demo.sql used to
    // insert BOTH demo customers against the tenant's own id, so the second silently vanished and four
    // LRs carried a null billing_customer_id. An LR with no billing customer cannot be invoiced, so
    // this is a guard, not a tidy-up: it fails loudly if the root fix is ever reverted.
    await withDb(async (pg) => {
      const team = (await pg.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
      const customers = await pg.query(`select customer_code from public.customer_relationships where lsp_account_id=$1 order by customer_code`, [team]);
      expect(customers.rows.map((r: any) => r.customer_code)).toEqual(expect.arrayContaining(['DEMO-C1', 'DEMO-C2']));
      const orphans = await pg.query(
        `select lr_number from public.house_records where account_id=$1 and billing_customer_id is null order by lr_number`, [team]);
      expect(orphans.rows.map((r: any) => r.lr_number)).toEqual([]);
    });
  });

  it('isolates tenants: another LSP sees none of this account\'s board, bookings or LRs', async () => {
    const board = await get(maya.access_token, '/ops/board');
    expect(board.flights).toHaveLength(0);
    expect(board.exceptions).toHaveLength(0);
    expect(await get(maya.access_token, '/ops/bookings')).toHaveLength(0);
    const theirLr = await fetch(`${BASE}/ops/lrs/${lrIds['__converted']}`, { headers: H(maya.access_token) });
    expect(theirLr.status).toBe(404);
    const forge = await ops(maya.access_token, command('AssignDriver', 'lr', lrIds['__converted']!, { driver_id: ref.drivers[0].id, vehicle_id: ref.vehicles[0].id }));
    expect(forge.result).toBe('REJECTED');   // not visible, and the persona has no ops rights either
  });

  it('the airport persona may mark a flight departed but may not create or convert bookings', async () => {
    const denied = await ops(anita.access_token, command('CreateBooking', 'booking', null, { customer_id: ref.customers[0].id, consignor_name: 'A', consignee_name: 'B' }));
    expect(denied.result).toBe('REJECTED');
    expect(denied.reason).toMatch(/airport.*cannot perform CreateBooking/);
    const permitted = await ops(anita.access_token, command('DepartAirport', 'lr', lrIds['BLIS/MAA/26/000971']!, {}));
    expect(permitted.result).toBe('ACCEPTED');   // 000971 is this suite's own at_airport house on AI-202
  });
});
if (!BASE) describe('Ops desktop integration', () => { it.skip('set TRIZEL_API_BASE', () => {}); });
