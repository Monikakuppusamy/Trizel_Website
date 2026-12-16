/**
 * TRZ-201 · a command whose UPDATE the write gate hides is refused, not reported as done. Black-box over HTTP against a
 * running demo API (TRIZEL_API_BASE) on the database with scripts/seed-demo.sql applied (TRIZEL_TEST_DB), with Postgres
 * peeks as the superuser for what the API will not say.
 *
 * THE DEFECT. The restrictive write gates (dom122 to dom126: one policy per command, keyed on public.trz_may_see) refuse an
 * INSERT with 42501 and refuse an UPDATE or a DELETE by HIDING the row: the statement matches nothing, returns success and
 * changes no row. The field and ops command handlers admit a seat by its PERSONA (server.ts ALLOWED, routes/ops.ts
 * OPS_ALLOWED), which the database never looks at. A seat whose platform role no longer matches its persona (the drift
 * dom062 defines and counts) therefore passed the route and was hidden from the row, and the handler carried on: it emitted
 * PICKUP_COMPLETED or DELIVERY_COMPLETED, the ledger recorded the operation as ACCEPTED, and the row had not changed.
 * Measured on the base (fd2e428, 18 Oct 2026, 15:59 IST) with a seat whose persona is `operations` and whose role was moved
 * to lsp_management: ConfirmPickup, ConfirmAirportArrival, ConfirmAirlineWeight, ConfirmDelivery, MarkPODReceived,
 * DepartForAirport and DeclineBooking all answered HTTP 200 ACCEPTED with the row unchanged, and after the role was put back
 * the same operation_id came back ACCEPTED and replayed, still unchanged. DepartAirport on a seat that holds
 * shipments.deliver moved the LRs to departed and left the master's ATD unset.
 *
 * WHAT IT ASSERTS, per write. A seat the route admits and the gate refuses gets HTTP 500 carrying the message that names the
 * table and the statement (the same answer a refused first photo chunk gets); the rows the command would have changed are
 * identical to before; there is no domain event and no processed_operations row for its operation_id; and once the seat is
 * repaired the SAME operation_id is ACCEPTED (not replayed), changes the rows and records its events. The refusal is
 * HTTP 500 and not a REJECTED result because a REJECTED result is recorded and replayed, which would spend the operation_id
 * on a fault that lies in how the seat is set up and not in the command. A later mapping to 403 would change the status on
 * purpose.
 *
 * THE FIXTURE is a private tenant: two users, one team account provisioned like the demo tenants, one seat with persona
 * `operations` (ALLOWED and OPS_ALLOWED give that persona every command), and LRs, bookings, masters, a driver and a vehicle
 * made for each case. The seat's ROLE is moved with an UPDATE of accounts_memberships, which is what makes it drift. The
 * seeded seats are never re-seated (ROLE ASSIGNMENT OWNERSHIP, scripts/seed-demo-rol.sql), and everything is removed in
 * afterAll by deleting the account (its LRs, events, outbox rows, ledger rows, personas and memberships go with it) and the
 * two users. Two cases need a statement the real gates cannot hide from a seat that got that far (the second UPDATE of one
 * command; the conversion of a booking after the LR insert that needs the same permission), so they hide it with a
 * temporary restrictive policy that names one value and is dropped in a finally. The clean room runs the write-gate census
 * (step 8p) after the demo suites, never beside them, and a run killed between a create and a drop is cleaned up by the
 * drop at the start of the next one.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DB);
const V = { 'x-contract-version': '2' };
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

/** The role an `operations` persona rests on (dom062): every gate admits it. */
const RIGHTFUL = 'lsp_operations_manager';
/** Holds none of the permissions dom124 asks for on house_records, bookings or master_shipments. */
const NO_SHIPMENT_ROLE = 'lsp_management';
/** Holds shipments.deliver: admitted to UPDATE house_records, refused on master_shipments and on bookings. */
const LR_ONLY_ROLE = 'lsp_delivery_staff';

const sfx = randomUUID().slice(0, 8);
let acct: string, owner: string, seatUser: string, token: string;
let driver1: string, vehicle1: string, driver2: string, vehicle2: string, customer: string, maa: string;

/** Move the seat's platform role. kit.prevent_memberships_update refuses an UPDATE that leaves the role unchanged, so skip that case. */
const setRole = (role: string) => withDb((pg) => pg.query(
  `update public.accounts_memberships set account_role = $3 where user_id = $1 and account_id = $2 and account_role <> $3`, [seatUser, acct, role]));

async function send(lane: 'field' | 'ops', body: unknown) {
  const r = await fetch(`${BASE}${lane === 'field' ? '/commands' : '/ops/commands'}`, { method: 'POST', headers: H(token), body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json()) as any };
}
const field = (type: string, lr: string, payload: Record<string, unknown> = {}) =>
  ({ operation_id: randomUUID(), entity_type: 'lr', entity_id: lr, command_type: type, payload: { lr_id: lr, ...payload } });
const ops = (type: string, entityType: string, entity: string, payload: Record<string, unknown> = {}) =>
  ({ operation_id: randomUUID(), entity_type: entityType, entity_id: entity, command_type: type, payload });

let seq = 0;
const mkLr = (status: string, extra: { master?: string; driver?: string; vehicle?: string } = {}) => withDb(async (pg) => (await pg.query(
  `insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, status, declared_pieces, gross_weight_declared, master_shipment_id, driver_id, vehicle_id)
   values ($1,$2,'RCW Shipper','RCW Receiver',$3::public.lr_status,2,50,$4,$5,$6) returning id`,
  [acct, `RCW/${sfx}/${String(++seq).padStart(3, '0')}`, status, extra.master ?? null, extra.driver ?? null, extra.vehicle ?? null])).rows[0].id as string);
const mkMaster = () => withDb(async (pg) => (await pg.query(
  `insert into public.master_shipments (account_id, flight_number) values ($1,$2) returning id`, [acct, `RCW${sfx.slice(0, 4)}${++seq}`])).rows[0].id as string);
const mkBooking = () => withDb(async (pg) => (await pg.query(
  `insert into public.bookings (account_id, customer_id, origin_location_id, consignor_name, consignee_name) values ($1,$2,$3,'RCW Shipper','RCW Receiver') returning id`,
  [acct, customer, maa])).rows[0].id as string);
/** One row, whole, so "nothing changed" is a comparison of everything including last_modified. Table names here are constants. */
const row = (table: 'house_records' | 'bookings' | 'master_shipments', id: string) => withDb(async (pg) => (await pg.query(`select * from public.${table} where id = $1`, [id])).rows[0]);
/** What the command left behind for this operation_id: its events (by correlation id) and its ledger row. */
const trace = (op: string) => withDb(async (pg) => ({
  events: (await pg.query(`select event_type from public.domain_events where account_id = $1 and correlation_id = $2 order by id`, [acct, op])).rows.map((r: any) => r.event_type as string),
  ledger: ((await pg.query(`select result->>'result' as r from public.processed_operations where account_id = $1 and operation_id = $2`, [acct, op])).rows[0]?.r ?? null) as string | null,
}));

/** The 500 a refused write gets: the table and the statement are named, and the count is 0. */
function expectRefused(r: { status: number; json: any }, table: string, what: string, why: string) {
  expect(r.status, `${why}: HTTP status`).toBe(500);
  expect(r.json.error, why).toBe('internal');
  expect(r.json.message, why).toContain(`${table}: the ${what} changed 0 rows, not 1`);
}

/** A restrictive UPDATE policy that hides what `using` names and lets every new row through, dropped in a finally. */
async function withPolicy<T>(name: string, table: 'house_records' | 'bookings', using: string, fn: () => Promise<T>): Promise<T> {
  await withDb((pg) => pg.query(
    `drop policy if exists ${name} on public.${table};
     create policy ${name} on public.${table} as restrictive for update to authenticated using (${using}) with check (true)`));
  try { return await fn(); } finally { await withDb((pg) => pg.query(`drop policy if exists ${name} on public.${table}`)); }
}

d('TRZ-201 · a command the write gate hides from its seat is refused, records nothing, and works once the seat is repaired', () => {
  beforeAll(async () => {
    await withDb(async (pg) => {
      const user = async (name: string) => (await pg.query(`select tests.create_supabase_user($1, $2) as id`, [`rcw_${name}_${sfx}`, `rcw_${name}_${sfx}@svaan.local`])).rows[0].id as string;
      owner = await user('owner'); seatUser = await user('seat');
      await pg.query(`select public.create_team_account($1::text, $2::uuid)`, [`RCW ${sfx}`, owner]);
      acct = (await pg.query(`select id from public.accounts where primary_owner_user_id = $1 and not is_personal_account`, [owner])).rows[0].id;
      await pg.query(`select public.trz_provision_tenant($1)`, [acct]);
      // membership first, persona second: dom062's trigger then has a role to check the persona against
      await pg.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1, $2, $3)`, [seatUser, acct, RIGHTFUL]);
      await pg.query(
        `insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash) values ($1, $2, 'operations', 'RCW seat', $3, $4)`,
        [acct, seatUser, `rcw_seat_${sfx}`, sha256('rcw')]);
      customer = (await pg.query(
        `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code) values ($1, $2, 'RCW Customer', $3) returning id`,
        [acct, owner, `RCW-${sfx}`])).rows[0].id;
      const drv = async (n: number) => (await pg.query(`insert into public.drivers (account_id, full_name, phone) values ($1, $2, $3) returning id`, [acct, `RCW Driver ${n}`, `+9198400010${n}`])).rows[0].id as string;
      const veh = async (n: number) => (await pg.query(`insert into public.vehicles (account_id, vehicle_number) values ($1, $2) returning id`, [acct, `RCW ${sfx.slice(0, 4)} ${n}`])).rows[0].id as string;
      driver1 = await drv(1); driver2 = await drv(2); vehicle1 = await veh(1); vehicle2 = await veh(2);
      maa = (await pg.query(`select id from public.locations where location_code = 'MAA'`)).rows[0].id;
    });
    const login = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: `rcw_seat_${sfx}`, password: 'rcw' }) });
    expect(login.status).toBe(200);
    const j = await login.json();
    expect(j.persona).toBe('operations'); expect(j.account_id).toBe(acct);
    token = j.access_token;
  });

  afterAll(async () => {
    if (!acct) return;
    await withDb(async (pg) => {
      await pg.query(`drop policy if exists zz_rcw_recompute on public.house_records`);
      await pg.query(`drop policy if exists zz_rcw_booking on public.bookings`);
      // a driver or vehicle that is on a lorry receipt cannot be erased (dom093), so the LRs go first and the account takes the rest with it
      await pg.query(`delete from public.house_records where account_id = $1`, [acct]);
      await pg.query(`delete from public.accounts where id = $1`, [acct]);
      await pg.query(`delete from auth.users where id = any($1::uuid[])`, [[owner, seatUser]]);
    });
  });

  it('the premise: a role the gate refuses is hidden from the UPDATE and not from the SELECT, and changes no row without raising', async () => {
    // Stated here so the cases below cannot pass for a reason other than the one they are about: which role is refused on which table
    // is read from the live catalogue, and the statement is run as the seat with RLS in force, in a transaction that is rolled back.
    const perms = (role: string) => withDb(async (pg) => (await pg.query(`select permission::text as p from public.role_permissions where role = $1`, [role])).rows.map((r: any) => r.p as string));
    const LR_SET = ['shipments.manage', 'shipments.pickup', 'shipments.weigh', 'shipments.flight', 'shipments.deliver', 'invoices.create', 'invoices.admin'];
    const hits = (have: string[], want: string[]) => want.filter((p) => have.includes(p));
    expect(hits(await perms(NO_SHIPMENT_ROLE), LR_SET), `${NO_SHIPMENT_ROLE} must hold none of the house_records UPDATE set`).toEqual([]);
    expect(hits(await perms(LR_ONLY_ROLE), LR_SET), `${LR_ONLY_ROLE} must be admitted to UPDATE house_records`).toContain('shipments.deliver');
    expect(hits(await perms(LR_ONLY_ROLE), ['shipments.manage', 'shipments.flight']), `${LR_ONLY_ROLE} must be refused on master_shipments and bookings`).toEqual([]);
    expect(await perms(RIGHTFUL)).toContain('shipments.manage');

    const lr = await mkLr('assigned'), ms = await mkMaster(), bk = await mkBooking();
    const asSeat = (sql: string, params: unknown[]) => withDb(async (pg) => {
      await pg.query('begin');
      try {
        await pg.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: seatUser, role: 'authenticated', aal: 'aal1' })]);
        await pg.query('set local role authenticated');
        const r = await pg.query(sql, params);
        return r.rowCount as number;
      } finally { await pg.query('rollback'); }
    });
    const touch = (table: string, id: string) => asSeat(`update public.${table} set last_modified = last_modified where id = $1`, [id]);
    const sees = (table: string, id: string) => asSeat(`select 1 from public.${table} where id = $1`, [id]);
    const expected: Array<[string, string, Record<string, number>]> = [
      ['house_records', lr, { [NO_SHIPMENT_ROLE]: 0, [LR_ONLY_ROLE]: 1, [RIGHTFUL]: 1 }],
      ['bookings', bk, { [NO_SHIPMENT_ROLE]: 0, [LR_ONLY_ROLE]: 0, [RIGHTFUL]: 1 }],
      ['master_shipments', ms, { [NO_SHIPMENT_ROLE]: 0, [LR_ONLY_ROLE]: 0, [RIGHTFUL]: 1 }],
    ];
    try {
      for (const [table, id, byRole] of expected) {
        for (const [role, rows] of Object.entries(byRole)) {
          await setRole(role);
          expect(await sees(table, id), `${role} can see the ${table} row`).toBe(1);
          expect(await touch(table, id), `${role}: rows an UPDATE of ${table} changes`).toBe(rows);
        }
      }
    } finally { await setRole(RIGHTFUL); }
  });

  type Arranged = { body: any; read: () => Promise<unknown>; applied: (after: any, before: any) => void };
  type Case = { title: string; lane: 'field' | 'ops'; role: string; table: string; what: string; event: string; arrange: () => Promise<Arranged> };
  const lrRead = (id: string) => () => row('house_records', id);

  const cases: Case[] = [
    // ── the field commands (server.ts handleCommand): the persona gate is ALLOWED, the database gate is dom124 ──
    { title: 'ConfirmPickup', lane: 'field', role: NO_SHIPMENT_ROLE, table: 'house_records', what: 'update that records the pickup', event: 'PICKUP_COMPLETED',
      arrange: async () => { const lr = await mkLr('assigned'); return { body: field('ConfirmPickup', lr, { actual_pieces: 2, actual_gross_weight: 100, customer_refs: [] }), read: lrRead(lr),
        applied: (a) => { expect(a.status).toBe('picked_up'); expect(Number(a.gross_weight_actual)).toBe(100); } }; } },
    { title: 'ConfirmAirportArrival', lane: 'field', role: NO_SHIPMENT_ROLE, table: 'house_records', what: 'update that records the arrival at the airport', event: 'AIRPORT_RECEIVED',
      arrange: async () => { const lr = await mkLr('in_transit_airport'); return { body: field('ConfirmAirportArrival', lr), read: lrRead(lr), applied: (a) => expect(a.status).toBe('at_airport') }; } },
    { title: 'ConfirmAirlineWeight', lane: 'field', role: NO_SHIPMENT_ROLE, table: 'house_records', what: 'update that records the airline weight', event: 'WEIGHT_UPDATED',
      arrange: async () => { const lr = await mkLr('at_airport'); return { body: field('ConfirmAirlineWeight', lr, { airline_confirmed_gross_weight: 55 }), read: lrRead(lr),
        applied: (a) => expect(Number(a.airline_confirmed_weight)).toBe(55) }; } },
    { title: 'ConfirmDelivery', lane: 'field', role: NO_SHIPMENT_ROLE, table: 'house_records', what: 'update that records the delivery', event: 'DELIVERY_COMPLETED',
      arrange: async () => { const lr = await mkLr('out_for_delivery'); return { body: field('ConfirmDelivery', lr, { delivered_at: new Date().toISOString(), recipient_name: 'R Kumar' }), read: lrRead(lr),
        applied: (a) => { expect(a.status).toBe('delivered'); expect(a.recipient_name).toBe('R Kumar'); } }; } },
    { title: 'MarkPODReceived', lane: 'field', role: NO_SHIPMENT_ROLE, table: 'house_records', what: 'update that records the POD', event: 'POD_RECEIVED',
      arrange: async () => { const lr = await mkLr('delivered'); return { body: field('MarkPODReceived', lr), read: lrRead(lr), applied: (a) => expect(a.status).toBe('pod_received') }; } },

    // ── the ops commands (routes/ops.ts handleOpsCommand): the persona gate is OPS_ALLOWED ──
    { title: 'AssignDriver, draft to assigned (the status write in moveLr, with the driver and vehicle columns)', lane: 'ops', role: NO_SHIPMENT_ROLE, table: 'house_records', what: 'status update', event: 'LR_ASSIGNED',
      arrange: async () => { const lr = await mkLr('draft'); return { body: ops('AssignDriver', 'lr', lr, { driver_id: driver1, vehicle_id: vehicle1 }), read: lrRead(lr),
        applied: (a) => { expect(a.status).toBe('assigned'); expect(a.driver_id).toBe(driver1); expect(a.vehicle_id).toBe(vehicle1); } }; } },
    { title: 'AssignDriver, re-assigning an assigned LR (its own UPDATE)', lane: 'ops', role: NO_SHIPMENT_ROLE, table: 'house_records', what: 'update of the driver and vehicle', event: 'LR_ASSIGNED',
      arrange: async () => { const lr = await mkLr('assigned', { driver: driver1, vehicle: vehicle1 }); return { body: ops('AssignDriver', 'lr', lr, { driver_id: driver2, vehicle_id: vehicle2 }), read: lrRead(lr),
        applied: (a) => { expect(a.status).toBe('assigned'); expect(a.driver_id).toBe(driver2); expect(a.vehicle_id).toBe(vehicle2); } }; } },
    { title: 'LinkToMaster', lane: 'ops', role: NO_SHIPMENT_ROLE, table: 'house_records', what: 'update that links the flight', event: 'LR_LINKED_TO_MASTER',
      arrange: async () => { const lr = await mkLr('assigned'), ms = await mkMaster(); return { body: ops('LinkToMaster', 'lr', lr, { master_shipment_id: ms }), read: lrRead(lr),
        applied: (a) => expect(a.master_shipment_id).toBe(ms) }; } },
    { title: 'DepartForAirport (the status write in moveLr)', lane: 'ops', role: NO_SHIPMENT_ROLE, table: 'house_records', what: 'status update', event: 'TRUCK_DEPARTED',
      arrange: async () => { const lr = await mkLr('picked_up'); return { body: ops('DepartForAirport', 'lr', lr), read: lrRead(lr), applied: (a) => expect(a.status).toBe('in_transit_airport') }; } },
    { title: 'DeclineBooking', lane: 'ops', role: NO_SHIPMENT_ROLE, table: 'bookings', what: 'update that declines the booking', event: 'BOOKING_DECLINED',
      arrange: async () => { const bk = await mkBooking(); return { body: ops('DeclineBooking', 'booking', bk, { reason: 'RCW: no capacity' }), read: () => row('bookings', bk),
        applied: (a) => { expect(a.status).toBe('declined'); expect(a.decline_reason).toBe('RCW: no capacity'); } }; } },

    // ── a flight: the LRs move under the LR gate and the master is written under its own, narrower one. A seat that holds
    //    shipments.deliver moves every LR and is then hidden from the master, so the LR moves must roll back with it ──
    { title: 'DepartAirport on a flight: LR rows admitted, master row refused (the LR moves roll back)', lane: 'ops', role: LR_ONLY_ROLE, table: 'master_shipments', what: 'update that records the ATD', event: 'FLIGHT_DEPARTED',
      arrange: async () => { const ms = await mkMaster(); const a = await mkLr('at_airport', { master: ms }), b = await mkLr('at_airport', { master: ms });
        const read = async () => ({ a: await row('house_records', a), b: await row('house_records', b), master: await row('master_shipments', ms) });
        return { body: ops('DepartAirport', 'master_shipment', ms, { atd: '2026-10-18T10:00:00.000Z' }), read,
          applied: (after: any) => { expect(after.a.status).toBe('departed'); expect(after.b.status).toBe('departed'); expect(new Date(after.master.atd).toISOString()).toBe('2026-10-18T10:00:00.000Z'); } }; } },
    { title: 'ArriveDestination on a flight: LR rows admitted, master row refused (the LR moves roll back)', lane: 'ops', role: LR_ONLY_ROLE, table: 'master_shipments', what: 'update that records the ATA', event: 'FLIGHT_ARRIVED',
      arrange: async () => { const ms = await mkMaster(); const a = await mkLr('departed', { master: ms });
        const read = async () => ({ a: await row('house_records', a), master: await row('master_shipments', ms) });
        return { body: ops('ArriveDestination', 'master_shipment', ms, { ata: '2026-10-18T12:00:00.000Z' }), read,
          applied: (after: any) => { expect(after.a.status).toBe('arrived'); expect(new Date(after.master.ata).toISOString()).toBe('2026-10-18T12:00:00.000Z'); } }; } },
  ];

  it.each(cases)('$title: a seat the route admits and the gate refuses is refused, and the rightful seat then succeeds with the same operation_id', async (c) => {
    const a = await c.arrange();
    const op: string = a.body.operation_id;
    const before = await a.read();
    try {
      await setRole(c.role);
      const refused = await send(c.lane, a.body);
      expectRefused(refused, c.table, c.what, c.title);
      expect(await a.read(), `${c.title}: nothing the command would have changed is changed (an earlier write of the same command was rolled back too)`).toEqual(before);
      expect(await trace(op), `${c.title}: no event and no ledger row for the refused operation`).toEqual({ events: [], ledger: null });
    } finally { await setRole(RIGHTFUL); }
    const done = await send(c.lane, a.body);
    expect(done.status, `${c.title}: the rightful seat`).toBe(200);
    expect(done.json.result).toBe('ACCEPTED');
    expect(done.json.replayed, 'a fresh run of the command, not the replay of a recorded one').toBeUndefined();
    a.applied(await a.read(), before);
    const t = await trace(op);
    expect(t.ledger).toBe('ACCEPTED');
    expect(t.events).toContain(c.event);
  });

  it('the chargeable-weight UPDATE after the airline weight is counted too: hidden, it refuses the command and takes the airline weight back out', async () => {
    // The first UPDATE of ConfirmAirlineWeight and the one in recomputeChargeable are under the same gate, so no role refuses one and
    // admits the other. A restrictive policy keyed on the value the first UPDATE writes does: the first passes (the row does not hold
    // 777.5 yet) and the second is hidden (it does). The command is refused, and so is the first write, which is rolled back.
    const lr = await mkLr('at_airport');
    const body = field('ConfirmAirlineWeight', lr, { airline_confirmed_gross_weight: 777.5 });
    const before = await row('house_records', lr);
    await withPolicy('zz_rcw_recompute', 'house_records', 'airline_confirmed_weight is distinct from 777.5', async () => {
      expectRefused(await send('field', body), 'house_records', 'update of the chargeable weight', 'recomputeChargeable');
      expect(await row('house_records', lr), 'the airline weight written by the first UPDATE was rolled back').toEqual(before);
      expect(await trace(body.operation_id)).toEqual({ events: [], ledger: null });
    });
    const done = await send('field', body);   // the control: with the policy gone the same operation_id is accepted
    expect(done.status).toBe(200); expect(done.json.result).toBe('ACCEPTED'); expect(done.json.replayed).toBeUndefined();
    const after = await row('house_records', lr);
    expect(Number(after.airline_confirmed_weight)).toBe(777.5); expect(Number(after.chargeable_weight)).toBeGreaterThanOrEqual(777.5);
  });

  it('CreateDraftLR counts the conversion of its booking too: hidden, the command is refused and no LR is left beside a booking that stayed requested', async () => {
    // The INSERT of the LR and the UPDATE of the booking are gated by the same permission, so a real role cannot be admitted to one and
    // refused the other. A restrictive policy that hides this one booking from UPDATE does, for the length of the test.
    const bk = await mkBooking();
    const body = ops('CreateDraftLR', 'booking', bk, { packages: [{ pieces: 2, length_cm: 50, breadth_cm: 40, height_cm: 30, packaging: 'Carton' }] });
    const lrsOf = () => withDb(async (pg) => (await pg.query(`select count(*)::int as n from public.house_records where booking_id = $1`, [bk])).rows[0].n as number);
    const before = await row('bookings', bk);
    await withPolicy('zz_rcw_booking', 'bookings', `id <> '${bk}'::uuid`, async () => {
      expectRefused(await send('ops', body), 'bookings', 'update that marks the booking converted', 'CreateDraftLR');
      expect(await lrsOf(), 'the LR made before the refused UPDATE was rolled back with it').toBe(0);
      expect(await row('bookings', bk)).toEqual(before);
      expect(await trace(body.operation_id)).toEqual({ events: [], ledger: null });
    });
    const done = await send('ops', body);
    expect(done.status).toBe(200); expect(done.json.result).toBe('ACCEPTED'); expect(done.json.replayed).toBeUndefined();
    expect(await lrsOf()).toBe(1);
    expect((await row('bookings', bk)).status).toBe('converted');
    expect((await trace(body.operation_id)).events).toEqual(expect.arrayContaining(['LR_CREATED', 'BOOKING_CONVERTED']));
  });
});
