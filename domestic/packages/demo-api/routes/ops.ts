/**
 * TRZ-WEB-OPS · the ops desktop's server half, mounted into the demo API without editing its
 * handler (LANE MOUNTS, nerv/SESSIONS.md wave-1 rule). Everything here runs as the caller's
 * AUTHENTICATED session through ctx.asUser — RLS in force, never service-role.
 *
 * POST /ops/commands  · the missing half of go-live criterion 1 (docs/15 rows 1, 2, 12, G1):
 *   CreateBooking        ops records a request that came by phone or mail (docs/01 §8 step 1)
 *   DeclineBooking       requested -> declined, with the customer-facing reason
 *   CreateDraftLR        booking -> pre-populated draft LR, numbered per ASM-10 (docs/01 §8 step 2)
 *   AssignDriver         draft -> assigned (re-assign allowed while still assigned); emits the
 *                        VEHICLE_NUMBER_NOTIFICATION event REQ-OPS-12 asks for (docs/01 §8 step 3)
 *   LinkToMaster         puts the LR on a flight; re-pointing is the ASM-02 reroute, logged
 *   DepartForAirport     picked_up -> in_transit_airport (docs/01 §8 step 5, previously ownerless)
 *   DepartAirport        at_airport -> departed (LR, or every eligible LR of one flight); ATD on the master
 *   ArriveDestination    departed -> arrived; ATA on the master
 *   DispatchForDelivery  arrived -> out_for_delivery (the delivery persona's screenful)
 *   CloseLR              invoiced -> closed. pod_received -> invoiced is the FIN lane's transition:
 *                        not built here, not blocked here — the state machine holds the slot.
 *   CreateMasterShipment TRZ-MAS · the desk books a flight (AT-OPS-014). Deliberately takes no
 *                        MAWB: migration 090 refuses a master created with one.
 *   AssignMAWB           TRZ-MAS · the desk assigns the MAWB (AT-OPS-011), through
 *                        public.assign_mawb — the same function the field app's command of the
 *                        same name now calls, so the act that generates the pre-alert has ONE
 *                        implementation rather than one per screen.
 *
 * Same idempotency contract as /commands: operation_id -> processed_operations; a replay returns
 * the original result and performs nothing. Every transition goes through lrStateMachine.ts
 * (guardLrTransition) — the table in the domain package is the single source of legality — and
 * every accepted command publishes through packages/domain/src/events.ts `publishEvent`, the one
 * publisher the SVC notification engine consumes: it validates the payload against
 * docs/event-contracts.md, enforces the entity grain and the correlation_id, and writes the event
 * and its outbox row on THIS transaction. The command's operation_id is the correlation_id.
 *
 * Grain, per that contract: FLIGHT_DEPARTED and FLIGHT_ARRIVED are master_shipment events, so they
 * are published against the flight even when the operator moved one LR; `house_record_ids[]` names
 * the LRs that actually moved. The LR detail timeline reads master events for the LR's flight too.
 *
 * GET /ops/board · the control tower: flights with their LRs, KPI numbers, and a "needs a decision"
 * list computed from tenant-configured thresholds (packages/domain/src/opsConfig.ts). Exceptions
 * come to the operator; healthy shipments stay quiet.
 * GET /ops/bookings, /ops/bookings/:id, /ops/lrs, /ops/lrs/:id (detail + event timeline),
 * GET /ops/reference (pick-lists + thresholds).
 * GET /ops/masters, /ops/masters/:id · TRZ-MAS, AT-OPS-014. A master shipment is what a MAWB
 * attaches to and what a pre-alert is generated for, and until this lane it had no list and no
 * detail: the entity at the centre of go-live criterion 2 could only be seen sideways, through the
 * flight rows on the control tower. The detail carries the chain end to end - the flight, its LRs,
 * the MAWB, the pre-alert document, who it was dispatched to, and the event timeline that connects
 * them - because that chain is the thing an operations team is being asked to confirm.
 */
import type pg from 'pg';
import type { LaneCtx, LaneMount } from '../server';
import { ConfigService } from '../../domain/src/configService';
import {
  OPS_CONFIG_KEYS, LR_NUMBER_FORMAT_KEY, WEIGHT_VARIANCE_PCT_KEY, POD_PENDING_HOURS_KEY, BOOKING_WAITING_HOURS_KEY,
} from '../../domain/src/opsConfig';
import { guardLrTransition, type LrStatus } from '../../domain/src/lrStateMachine';
import { publishEvent, type EntityType, type EventType } from '../../domain/src/events';
import { autoRateNewLr } from '../../domain/src/rateCardService';   // TRZ-COM · AT-COM-010, one import
import { requireOneRow } from '../changedRows';   // TRZ-201 · a write the gate hides changes no row and raises nothing

type Sess = LaneCtx['sess'];
type Q = (sql: string, p?: unknown[]) => Promise<pg.QueryResult<any>>;
type Outcome =
  | { result: 'ACCEPTED'; server_version: number; [extra: string]: unknown }
  | { result: 'REJECTED'; reason: string };

/** Server-side persona gate, same shape as the mobile ALLOWED map. Decided here, never by the screen. */
export const OPS_ALLOWED: Record<string, readonly string[]> = {
  operations: ['CreateBooking', 'DeclineBooking', 'CreateDraftLR', 'AssignDriver', 'LinkToMaster', 'DepartForAirport', 'DepartAirport', 'ArriveDestination', 'DispatchForDelivery', 'CloseLR', 'CreateMasterShipment', 'AssignMAWB'],
  supervisor: ['CreateBooking', 'DeclineBooking', 'CreateDraftLR', 'AssignDriver', 'LinkToMaster', 'DepartForAirport', 'DepartAirport', 'ArriveDestination', 'DispatchForDelivery', 'CloseLR', 'CreateMasterShipment', 'AssignMAWB'],
  // The airport hand reaches AssignMAWB and NOT CreateMasterShipment: the airline hands them the
  // MAWB, the desk decides which flights exist. Same split as migration 060's `shipments.mawb`,
  // which is its own permission for exactly this reason, and migration 091 records the pair.
  airport:    ['DepartAirport', 'ArriveDestination', 'AssignMAWB'],
  delivery:   ['DispatchForDelivery'],
  driver:     ['DepartForAirport'],
};

/** Plain-English status labels for rejection copy — the operator reads sentences, not enum values. */
const STATUS_LABEL: Record<LrStatus, string> = {
  draft: 'a draft', assigned: 'assigned', picked_up: 'picked up', in_transit_airport: 'on the way to the airport',
  at_airport: 'at the airport', departed: 'departed', arrived: 'arrived', out_for_delivery: 'out for delivery',
  delivered: 'delivered', pod_received: 'POD received', invoiced: 'invoiced', closed: 'closed',
};
const label = (s: string): string => STATUS_LABEL[s as LrStatus] ?? s;
const rej = (reason: string): Outcome => ({ result: 'REJECTED', reason });
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isDateStr = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const DEMO_MODES = ['air_a2a', 'air_d2d'] as const;

/** ISO instant from the client, validated before SQL; null passes through, garbage is reported. */
function clientInstant(v: unknown): { iso: string | null } | { bad: string } {
  if (v === null || v === undefined || v === '') return { iso: null };
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? { bad: String(v) } : { iso: d.toISOString() };
}

/** Tenant configuration over THIS session's connection (RLS scopes tenant_config); built per transaction. */
const configFor = (q: Q) =>
  new ConfigService(async (accountId) =>
    (await q(`select key, value from public.tenant_config where account_id=$1`, [accountId])).rows, OPS_CONFIG_KEYS);

/**
 * Publish one event through the shared catalogue. A payload that does not meet
 * docs/event-contracts.md throws BEFORE the database is touched, so the whole command rolls back
 * and nothing is recorded in processed_operations — the same failure shape as a missing config key.
 */
async function emit(q: Q, sess: Sess, entityType: EntityType, entityId: string, eventType: EventType, payload: any, opId: string): Promise<number> {
  const { id } = await publishEvent(q, {
    accountId: sess.account_id, entityType, entityId, eventType, payload, correlationId: opId, source: 'web',
  });
  return id;
}

/**
 * One legal step for one LR. The friendly precondition copy is the caller's job; this is the hard
 * gate: guardLrTransition (the domain table) decides legality and demands a non-blank note.
 *
 * TRZ-201 · a command here is admitted by PERSONA (OPS_ALLOWED) and the dom124 gates on house_records,
 * bookings and master_shipments look at the seat's platform ROLE. A seat whose role no longer matches its
 * persona passes the route and is hidden from the row: the UPDATE changes no row and raises nothing. Every
 * UPDATE in this file therefore goes through requireOneRow (../changedRows.ts), which refuses the command, rolls
 * the transaction back (a flight's earlier LR moves included) and records nothing, and the answer is HTTP 500.
 */
async function moveLr(
  q: Q, sess: Sess, row: any, to: LrStatus, note: string, eventType: EventType | null, payload: Record<string, unknown>, opId: string,
  extraSetSql = '', extraParams: unknown[] = [],
): Promise<Outcome> {
  const guard = guardLrTransition(row.status as LrStatus, to, { occurredAt: new Date().toISOString(), actor: sess.user_id, note });
  if (!guard.ok) return rej(`${row.lr_number} is ${label(row.status)}; it cannot become ${label(to)}. (${guard.reason})`);
  requireOneRow(await q(`update public.house_records set status=$2::public.lr_status, last_modified=now()${extraSetSql} where id=$1`,
    [row.id, to, ...extraParams]), 'house_records', 'status update');
  // eventType null: the step is real but its event belongs to another grain (FLIGHT_* are master
  // events per docs/event-contracts.md), so the caller publishes it once for the whole move.
  const v = eventType === null ? 0 : await emit(q, sess, 'lr', row.id, eventType,
    { ...payload, lr_number: row.lr_number, from: row.status, to, note }, opId);
  return { result: 'ACCEPTED', server_version: v };
}

/** Reference rows shaped like booking_customer_refs / lr_customer_refs; parts and quantities must pair. */
function normaliseRefs(raw: unknown): { rows: Array<{ inv: string | null; ewb: string | null; parts: string[]; qtys: number[] }> } | { bad: string } {
  if (raw === undefined || raw === null) return { rows: [] };
  if (!Array.isArray(raw)) return { bad: 'refs must be a list' };
  const rows = [];
  for (const r of raw) {
    const parts: string[] = Array.isArray(r?.part_numbers) ? r.part_numbers.map(String).filter((s: string) => s.trim() !== '') : [];
    const qtysRaw = Array.isArray(r?.quantities) ? r.quantities : [];
    const qtys: number[] = qtysRaw.map((n: unknown) => Number(n));
    if (parts.length !== qtys.length || qtys.some((n) => !Number.isFinite(n) || n < 0)) {
      return { bad: 'Each part number needs its quantity (they pair up, one for one).' };
    }
    const inv = isStr(r?.customer_invoice_number) ? r.customer_invoice_number.trim() : null;
    const ewb = isStr(r?.e_way_bill_number) ? r.e_way_bill_number.trim() : null;
    if (!inv && !ewb && parts.length === 0) continue;
    rows.push({ inv, ewb, parts, qtys });
  }
  return { rows };
}

async function insertLrRefs(q: Q, sess: Sess, lrId: string, rows: Array<{ inv: string | null; ewb: string | null; parts: string[]; qtys: number[] }>) {
  for (const r of rows) {
    await q(`insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
             values ($1,$2,$3,$4,$5,$6)`, [sess.account_id, lrId, r.inv, r.ewb, r.parts, r.qtys]);
  }
}

/* ───────────────────────────── commands ───────────────────────────── */

async function handleOpsCommand(q: Q, sess: Sess, cmd: any): Promise<Outcome> {
  const { command_type: type, entity_id: id, payload: p = {}, operation_id: op } = cmd;
  if (!(OPS_ALLOWED[sess.persona] ?? []).includes(type)) {
    return rej(`Your role (${sess.persona}) cannot perform ${type}. This was decided by the server, not the screen.`);
  }

  const lr = async (lrId: unknown) => (await q(
    `select h.*, ms.flight_number as ms_flight, ms.mawb_number as ms_mawb
     from public.house_records h left join public.master_shipments ms on ms.id = h.master_shipment_id
     where h.id = $1`, [lrId])).rows[0];
  const needLr = (row: any): Outcome | null => (row ? null : rej('This LR is not visible to your account.'));

  switch (type) {
    /* ── the booking inbox ─────────────────────────────────────────── */
    case 'CreateBooking': {
      const customer = (await q(`select id, customer_name from public.customer_relationships where id=$1 and lsp_account_id=$2`,
        [p.customer_id ?? null, sess.account_id])).rows[0];
      if (!customer) return rej('Pick the customer: the one on this booking is not in your customer list.');
      if (!isStr(p.consignor_name)) return rej('The consignor (who hands over the cargo) needs a name.');
      if (!isStr(p.consignee_name)) return rej('The consignee (who receives it) needs a name.');
      const mode = p.mode ?? 'air_a2a';
      if (!DEMO_MODES.includes(mode)) return rej('Phase 1A covers the two air service modes: airport to airport, or door to door.');
      if (p.pieces != null && !(Number(p.pieces) > 0)) return rej('Pieces must be a positive count.');
      if (p.declared_weight_kg != null && !(Number(p.declared_weight_kg) > 0)) return rej('Declared weight must be a positive number of kilograms.');
      if (p.pickup_date != null && !isDateStr(p.pickup_date)) return rej('Pickup date must be a calendar date (YYYY-MM-DD).');
      const refs = normaliseRefs(p.refs);
      if ('bad' in refs) return rej(refs.bad);
      for (const [field, name] of [['origin_location_id', 'origin'], ['destination_location_id', 'destination']] as const) {
        if (p[field] != null && !(await q(`select 1 from public.locations where id=$1`, [p[field]])).rows[0]) {
          return rej(`The ${name} airport is not in the location list.`);
        }
      }
      const ins = await q(
        `insert into public.bookings (account_id, customer_id, source, mode, payment_mode, origin_location_id, destination_location_id,
           origin_state, destination_state, consignor_name, consignor_address, consignor_pin, consignor_gstin,
           consignee_name, consignee_address, consignee_pin, consignee_gstin, pieces, declared_weight_kg, commodity,
           pickup_date, po_number, notes)
         values ($1,$2,$3,$4::public.transport_mode,$5::public.payment_mode,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::date,$22,$23)
         returning id, requested_at`,
        [sess.account_id, customer.id, p.source === 'portal' ? 'portal' : 'ops', mode, p.payment_mode ?? 'prepaid',
         p.origin_location_id ?? null, p.destination_location_id ?? null, p.origin_state ?? null, p.destination_state ?? null,
         p.consignor_name.trim(), p.consignor_address ?? null, p.consignor_pin ?? null, p.consignor_gstin ?? null,
         p.consignee_name.trim(), p.consignee_address ?? null, p.consignee_pin ?? null, p.consignee_gstin ?? null,
         p.pieces ?? null, p.declared_weight_kg ?? null, p.commodity ?? null, p.pickup_date ?? null, p.po_number ?? null, p.notes ?? null]);
      const bookingId = ins.rows[0].id;
      for (const r of refs.rows) {
        await q(`insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
                 values ($1,$2,$3,$4,$5,$6)`, [sess.account_id, bookingId, r.inv, r.ewb, r.parts, r.qtys]);
      }
      const v = await emit(q, sess, 'booking', bookingId, 'BOOKING_CREATED', {
        booking_id: bookingId, customer_id: customer.id, requested_at: new Date(ins.rows[0].requested_at).toISOString(),
        notes: p.notes ?? null, customer_name: customer.customer_name,
        source: p.source === 'portal' ? 'portal' : 'ops', po_number: p.po_number ?? null,
      }, op);
      return { result: 'ACCEPTED', server_version: v, booking_id: bookingId };
    }

    case 'DeclineBooking': {
      const b = (await q(`select * from public.bookings where id=$1`, [id])).rows[0];
      if (!b) return rej('This booking is not visible to your account.');
      if (b.status !== 'requested') return rej(`Only a requested booking can be declined; this one is ${b.status}.`);
      if (!isStr(p.reason)) return rej('Give the reason for declining — the customer will be told.');
      requireOneRow(await q(`update public.bookings set status='declined', decline_reason=$2, last_modified=now() where id=$1`, [id, p.reason.trim()]), 'bookings', 'update that declines the booking');
      const v = await emit(q, sess, 'booking', id, 'BOOKING_DECLINED',
        { booking_id: id, customer_id: b.customer_id, reason: p.reason.trim(), po_number: b.po_number }, op);
      return { result: 'ACCEPTED', server_version: v };
    }

    /* ── booking -> draft LR (docs/01 §8 step 2, ASM-01, ASM-10) ───── */
    case 'CreateDraftLR': {
      const bookingId = (cmd.entity_type === 'booking' ? id : null) ?? p.booking_id ?? null;
      let booking: any = null;
      if (bookingId) {
        booking = (await q(`select * from public.bookings where id=$1`, [bookingId])).rows[0];
        if (!booking) return rej('This booking is not visible to your account.');
        if (booking.status === 'converted') {
          const done = (await q(`select lr_number from public.house_records where booking_id=$1 order by created_at desc limit 1`, [bookingId])).rows[0];
          return rej(`This booking was already converted${done ? ` into ${done.lr_number}` : ''}.`);
        }
        if (booking.status !== 'requested') return rej(`Only a requested booking can be converted; this one is ${booking.status}.`);
      }
      // the form's values win over the booking's; the booking pre-populates what the form left alone
      const f = (name: string, fromBooking?: unknown) => (p[name] !== undefined ? p[name] : (fromBooking ?? null));
      const consignorName = f('consignor_name', booking?.consignor_name);
      const consigneeName = f('consignee_name', booking?.consignee_name);
      const billingCustomerId = f('billing_customer_id', booking?.customer_id);
      const mode = f('mode', booking?.mode) ?? 'air_a2a';
      const paymentMode = f('payment_mode', booking?.payment_mode) ?? 'prepaid';
      const originLocationId = f('origin_location_id', booking?.origin_location_id);
      if (!isStr(consignorName)) return rej('The consignor needs a name.');
      if (!isStr(consigneeName)) return rej('The consignee needs a name.');
      if (!DEMO_MODES.includes(mode)) return rej('Phase 1A covers the two air service modes: airport to airport, or door to door.');
      if (!['prepaid', 'to_be_billed', 'to_pay'].includes(paymentMode)) return rej('Payment mode must be prepaid, to be billed, or to pay.');
      const customer = (await q(`select id, customer_name from public.customer_relationships where id=$1 and lsp_account_id=$2`,
        [billingCustomerId ?? null, sess.account_id])).rows[0];
      if (!customer) return rej('Pick the billing customer: every LR is billed to someone in your customer list.');
      if (!originLocationId) return rej('Pick the origin airport: the LR number takes its branch code from it (ASM-10).');
      const origin = (await q(`select id, location_code from public.locations where id=$1`, [originLocationId])).rows[0];
      if (!origin) return rej('The origin airport is not in the location list.');
      const destinationLocationId = f('destination_location_id', booking?.destination_location_id);
      if (destinationLocationId && !(await q(`select 1 from public.locations where id=$1`, [destinationLocationId])).rows[0]) {
        return rej('The destination airport is not in the location list.');
      }
      const declaredPieces = f('declared_pieces', booking?.pieces);
      if (declaredPieces != null && !(Number(declaredPieces) > 0)) return rej('Pieces must be a positive count.');
      const declaredWeight = f('gross_weight_declared', booking?.declared_weight_kg);
      if (declaredWeight != null && !(Number(declaredWeight) > 0)) return rej('Declared weight must be a positive number of kilograms.');
      const lrDate = p.lr_date ?? null;
      if (lrDate !== null && !isDateStr(lrDate)) return rej('LR date must be a calendar date (YYYY-MM-DD).');
      const pickupDate = f('pickup_date', booking?.pickup_date);
      if (pickupDate != null && !isDateStr(pickupDate)) return rej('Pickup date must be a calendar date (YYYY-MM-DD).');
      const packages: any[] = Array.isArray(p.packages) ? p.packages : [];
      for (const pk of packages) {
        if (!(Number(pk?.pieces) > 0) || !(Number(pk?.length_cm) > 0) || !(Number(pk?.breadth_cm) > 0) || !(Number(pk?.height_cm) > 0)) {
          return rej('Each package line needs pieces and all three dimensions, all positive.');
        }
      }
      const refs = normaliseRefs(p.refs);
      if ('bad' in refs) return rej(refs.bad);
      const insured = !!p.insured;
      const insurerName = insured && isStr(p.insurer_name) ? p.insurer_name.trim() : null;
      const insurancePolicyNumber = insured && isStr(p.insurance_policy_number) ? p.insurance_policy_number.trim() : null;
      const insuredValuePaise = insured && p.insured_value_paise != null ? Number(p.insured_value_paise) : null;
      if (insuredValuePaise !== null && !(Number.isFinite(insuredValuePaise) && insuredValuePaise >= 0)) {
        return rej('Insured value must be a non-negative amount.');
      }

      // ASM-10: the number format is the tenant's configuration — REQUIRED, never a compiled-in default
      const format = await configFor(q).getRequired<string>(LR_NUMBER_FORMAT_KEY, { accountId: sess.account_id });
      const lrNumber = (await q(`select public.next_lr_number($1, $2, $3, to_char(coalesce($4::date, current_date), 'YY')) as n`,
        [sess.account_id, origin.location_code, format, lrDate])).rows[0].n as string;

      const ins = await q(
        `insert into public.house_records (account_id, lr_number, booking_id, billing_customer_id,
           consignor_name, consignor_address, consignor_pin, consignor_gstin,
           consignee_name, consignee_address, consignee_pin, consignee_gstin,
           mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
           declared_pieces, gross_weight_declared, commodity, sfr_number, lr_date, pickup_date,
           insured, insurer_name, insurance_policy_number, insured_value_paise)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::public.transport_mode,$14::public.payment_mode,'draft',
                 $15,$16,$17,$18,$19,$20,$21,$22,coalesce($23::date, current_date),$24::date,$25,$26,$27,$28)
         returning id, lr_number, lr_date`,
        [sess.account_id, lrNumber, bookingId, customer.id,
         consignorName.trim(), f('consignor_address', booking?.consignor_address), f('consignor_pin', booking?.consignor_pin), f('consignor_gstin', booking?.consignor_gstin),
         consigneeName.trim(), f('consignee_address', booking?.consignee_address), f('consignee_pin', booking?.consignee_pin), f('consignee_gstin', booking?.consignee_gstin),
         mode, paymentMode, f('origin_state', booking?.origin_state), f('destination_state', booking?.destination_state),
         origin.id, destinationLocationId ?? null, declaredPieces ?? null, declaredWeight ?? null,
         f('commodity', booking?.commodity), p.sfr_number ?? null, lrDate, pickupDate ?? null,
         insured, insurerName, insurancePolicyNumber, insuredValuePaise]);
      const lrId = ins.rows[0].id as string;

      for (const pk of packages) {
        await q(`insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm, packaging)
                 values ($1,$2,$3,$4,$5,$6,$7)`,
          [sess.account_id, lrId, pk.pieces, pk.length_cm, pk.breadth_cm, pk.height_cm, pk.packaging ?? null]);
      }
      // references: the form's rows, or the booking's rows copied 1:1 (same shape by design, migration 030)
      if (refs.rows.length > 0) {
        await insertLrRefs(q, sess, lrId, refs.rows);
      } else if (bookingId) {
        await q(`insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
                 select account_id, $2, customer_invoice_number, e_way_bill_number, part_numbers, quantities
                 from public.booking_customer_refs where booking_id=$1 order by created_at`, [bookingId, lrId]);
      }
      if (bookingId) {
        // The INSERT of the LR above and this UPDATE are gated by the same permission (shipments.manage), so for a booking of this
        // account a seat that got here is not hidden from it. Counted all the same, as every UPDATE in this file is: a booking
        // left 'requested' beside the LR made from it would be offered for conversion again.
        requireOneRow(await q(`update public.bookings set status='converted', converted_at=now(), last_modified=now() where id=$1`, [bookingId]), 'bookings', 'update that marks the booking converted');
      }
      const v = await emit(q, sess, 'lr', lrId, 'LR_CREATED', {
        lr_number: lrNumber, booking_id: bookingId, customer_id: customer.id,
        lr_date: ins.rows[0].lr_date, screen: 'ops_desktop',
      }, op);
      if (bookingId) {
        await emit(q, sess, 'booking', bookingId, 'BOOKING_CONVERTED', { booking_id: bookingId, lr_id: lrId, lr_number: lrNumber }, op);
      }
      // TRZ-COM · AT-COM-010: "when a shipment is created, charges auto-populate from the rate
      // card". Runs on this transaction, as this operator; deliberately non-fatal, so a mis-typed
      // rate card cannot stop a shipment being created. The outcome is reported, never swallowed.
      const rating = await autoRateNewLr((sql, params) => q(sql, params as unknown[]), sess.account_id, lrId);
      return { result: 'ACCEPTED', server_version: v, lr_id: lrId, lr_number: lrNumber, rating };
    }

    /* ── draft -> assigned (docs/01 §8 steps 2-3, REQ-OPS-12) ──────── */
    case 'AssignDriver': {
      const row = await lr(id); const missing = needLr(row); if (missing) return missing;
      if (row.status !== 'draft' && row.status !== 'assigned') {
        return rej(`Assign driver needs a draft LR; ${row.lr_number} is ${label(row.status)}.`);
      }
      const d = (await q(`select id, full_name, phone from public.drivers where id=$1 and is_active`, [p.driver_id ?? null])).rows[0];
      if (!d) return rej('Pick a driver from your driver list.');
      const veh = (await q(`select id, vehicle_number, vehicle_type from public.vehicles where id=$1 and is_active`, [p.vehicle_id ?? null])).rows[0];
      if (!veh) return rej('Pick a vehicle from your vehicle list.');
      const customer = row.billing_customer_id
        ? (await q(`select customer_name from public.customer_relationships where id=$1`, [row.billing_customer_id])).rows[0]
        : null;
      const note = isStr(p.note) ? p.note.trim() : `Driver ${d.full_name}, vehicle ${veh.vehicle_number}`;
      const reassigned = row.status === 'assigned';
      // docs/event-contracts.md LR_ASSIGNED: the notification engine renders the customer's message
      // straight from this payload, so the driver and the vehicle must be IN it, not joined for later.
      const assignment = {
        lr_number: row.lr_number,
        driver_id: d.id, driver_name: d.full_name, driver_phone: d.phone ?? null,
        vehicle_id: veh.id, vehicle_number: veh.vehicle_number, vehicle_type: veh.vehicle_type ?? null,
        planned_pickup_at: row.pickup_date ? String(row.pickup_date) : null,
        customer_id: row.billing_customer_id, customer_name: customer?.customer_name ?? null,
      };
      let v: number;
      if (reassigned) {
        requireOneRow(await q(`update public.house_records set driver_id=$2, vehicle_id=$3, last_modified=now() where id=$1`, [row.id, d.id, veh.id]), 'house_records', 'update of the driver and vehicle');
        v = await emit(q, sess, 'lr', row.id, 'LR_ASSIGNED', { ...assignment, reassigned: true, note }, op);
      } else {
        const moved = await moveLr(q, sess, row, 'assigned', note, 'LR_ASSIGNED',
          { ...assignment, reassigned: false }, op, ', driver_id=$3, vehicle_id=$4', [d.id, veh.id]);
        if (moved.result === 'REJECTED') return moved;
        v = moved.server_version;
      }
      // docs/01 §8 step 3 · REQ-OPS-12: the vehicle number goes to the customer. `reason` is the
      // contract's field; the engine picks the wording from it.
      await emit(q, sess, 'lr', row.id, 'VEHICLE_NUMBER_NOTIFICATION', {
        lr_number: row.lr_number, vehicle_number: veh.vehicle_number, vehicle_type: veh.vehicle_type ?? null,
        driver_name: d.full_name, driver_phone: d.phone ?? null,
        reason: reassigned ? 'vehicle_changed' : 'assignment',
        customer_id: row.billing_customer_id, customer_name: customer?.customer_name ?? null,
        planned_pickup_at: row.pickup_date ? String(row.pickup_date) : null,
      }, op);
      return { result: 'ACCEPTED', server_version: v, vehicle_number: veh.vehicle_number, driver_name: d.full_name };
    }

    /* ── LR onto a flight (ASM-02: one master per LR; re-point = reroute, logged) ── */
    case 'LinkToMaster': {
      const row = await lr(id); const missing = needLr(row); if (missing) return missing;
      if (!['draft', 'assigned', 'picked_up', 'in_transit_airport', 'at_airport'].includes(row.status)) {
        return rej(`${row.lr_number} is ${label(row.status)}; it cannot change flights now.`);
      }
      const ms = (await q(`select id, flight_number, mawb_number from public.master_shipments where id=$1`, [p.master_shipment_id ?? null])).rows[0];
      if (!ms) return rej('That flight is not visible to your account.');
      if (row.master_shipment_id === ms.id) return rej(`${row.lr_number} is already on ${ms.flight_number ?? 'that flight'}.`);
      requireOneRow(await q(`update public.house_records set master_shipment_id=$2, last_modified=now() where id=$1`, [row.id, ms.id]), 'house_records', 'update that links the flight');
      const v = await emit(q, sess, 'lr', row.id, 'LR_LINKED_TO_MASTER', {
        lr_number: row.lr_number, master_shipment_id: ms.id, flight_number: ms.flight_number, mawb_number: ms.mawb_number,
        previous_master_shipment_id: row.master_shipment_id, previous_flight_number: row.ms_flight,
        rerouted: row.master_shipment_id != null,
      }, op);
      return { result: 'ACCEPTED', server_version: v, flight_number: ms.flight_number };
    }

    /* ── picked_up -> in_transit_airport (docs/01 §8 step 5, previously no owner) ── */
    case 'DepartForAirport': {
      const row = await lr(id); const missing = needLr(row); if (missing) return missing;
      if (row.status !== 'picked_up') return rej(`Truck departure needs a picked up LR; ${row.lr_number} is ${label(row.status)}.`);
      const note = isStr(p.note) ? p.note.trim() : 'Truck left for the airport';
      return moveLr(q, sess, row, 'in_transit_airport', note, 'TRUCK_DEPARTED', {}, op);
    }

    /* ── at_airport -> departed · ATD on the master (docs/01 §8 step 10) ── */
    case 'DepartAirport': {
      const atd = clientInstant(p.atd);
      if ('bad' in atd) return rej(`atd "${atd.bad}" is not a valid timestamp.`);
      const when = atd.iso ?? new Date().toISOString();
      const note = isStr(p.note) ? p.note.trim() : null;
      const spec = {
        fromStatus: 'at_airport' as LrStatus, toStatus: 'departed' as LrStatus, eventType: 'FLIGHT_DEPARTED' as EventType,
        when, whenField: 'atd' as const, note,
        noneEligible: (fl: string) => `No LR on ${fl} is at the airport yet.`,
      };
      if (cmd.entity_type === 'master_shipment') return moveFlight(q, sess, id, op, spec);
      const row = await lr(id); const missing = needLr(row); if (missing) return missing;
      if (row.status !== 'at_airport') return rej(`Departed needs the LR to be at the airport; ${row.lr_number} is ${label(row.status)}.`);
      if (!row.master_shipment_id) return rej(`Link ${row.lr_number} to a flight before marking it departed.`);
      return moveFlight(q, sess, row.master_shipment_id, op, { ...spec, onlyLrId: row.id });
    }

    /* ── departed -> arrived · ATA on the master (docs/01 §8 step 11) ── */
    case 'ArriveDestination': {
      const ata = clientInstant(p.ata);
      if ('bad' in ata) return rej(`ata "${ata.bad}" is not a valid timestamp.`);
      const when = ata.iso ?? new Date().toISOString();
      const note = isStr(p.note) ? p.note.trim() : null;
      const spec = {
        fromStatus: 'departed' as LrStatus, toStatus: 'arrived' as LrStatus, eventType: 'FLIGHT_ARRIVED' as EventType,
        when, whenField: 'ata' as const, note,
        noneEligible: (fl: string) => `No LR on ${fl} has departed yet.`,
      };
      if (cmd.entity_type === 'master_shipment') return moveFlight(q, sess, id, op, spec);
      const row = await lr(id); const missing = needLr(row); if (missing) return missing;
      if (row.status !== 'departed') return rej(`Arrived needs a departed LR; ${row.lr_number} is ${label(row.status)}.`);
      if (!row.master_shipment_id) return rej(`${row.lr_number} is not on a flight, so there is no arrival to record.`);
      return moveFlight(q, sess, row.master_shipment_id, op, { ...spec, onlyLrId: row.id });
    }

    /* ── arrived -> out_for_delivery (docs/01 §8 step 12 begins) ────── */
    case 'DispatchForDelivery': {
      const row = await lr(id); const missing = needLr(row); if (missing) return missing;
      if (row.status !== 'arrived') return rej(`Dispatch needs an arrived LR; ${row.lr_number} is ${label(row.status)}.`);
      let driver: any = null, vehicle: any = null;
      if (p.driver_id != null) {
        driver = (await q(`select id, full_name, phone from public.drivers where id=$1 and is_active`, [p.driver_id])).rows[0];
        if (!driver) return rej('Pick the delivery driver from your driver list.');
      }
      if (p.vehicle_id != null) {
        vehicle = (await q(`select id, vehicle_number from public.vehicles where id=$1 and is_active`, [p.vehicle_id])).rows[0];
        if (!vehicle) return rej('Pick the delivery vehicle from your vehicle list.');
      }
      const note = isStr(p.note) ? p.note.trim()
        : `Out for delivery${driver ? ` with ${driver.full_name}` : ''}${vehicle ? ` (${vehicle.vehicle_number})` : ''}`;
      return moveLr(q, sess, row, 'out_for_delivery', note, 'DELIVERY_STARTED',
        { driver_id: driver?.id ?? null, driver_name: driver?.full_name ?? null, vehicle_number: vehicle?.vehicle_number ?? null }, op);
    }

    /* ── TRZ-MAS · the flight, and the MAWB that starts the pre-alert chain ────────── */
    case 'CreateMasterShipment': {
      if (!isStr(p.flight_number)) return rej('A flight number is needed - the airline\'s, for example AI-505.');
      const flight = p.flight_number.trim().toUpperCase();
      const clash = (await q(`select id from public.master_shipments where account_id=$1 and flight_number=$2`, [sess.account_id, flight])).rows[0];
      if (clash) return rej(`${flight} is already on the board. Open it rather than creating a second one.`);
      let carrier: any = null;
      if (p.carrier_id != null) {
        // No account filter: public.carriers is a GLOBAL registry (see referenceData below).
        carrier = (await q(`select id, carrier_name from public.carriers where id=$1 and status='active' and merged_into_carrier_id is null`, [p.carrier_id])).rows[0];
        if (!carrier) return rej('Pick the airline from your carrier list.');
      }
      const airport = async (id: unknown, which: string) => {
        if (id == null) return null;
        const row = (await q(`select id, location_code from public.locations where id=$1 and location_type='AIRPORT' and is_active`, [id])).rows[0];
        if (!row) return { bad: `Pick the ${which} airport from the list.` };
        return row;
      };
      const from = await airport(p.origin_location_id, 'origin');
      if (from && 'bad' in from) return rej(from.bad as string);
      const to = await airport(p.destination_location_id, 'destination');
      if (to && 'bad' in to) return rej(to.bad as string);
      const mode = DEMO_MODES.includes(p.mode) ? p.mode : 'air_a2a';
      const etd = clientInstant(p.etd); if ('bad' in etd) return rej(`etd "${etd.bad}" is not a valid date and time.`);
      const eta = clientInstant(p.eta); if ('bad' in eta) return rej(`eta "${eta.bad}" is not a valid date and time.`);
      if (etd.iso && eta.iso && new Date(eta.iso) < new Date(etd.iso)) {
        return rej('The arrival is before the departure. Check the two times.');
      }
      // No mawb_number in this insert, and that is the module's whole point: migration 090 refuses
      // one, because a master created with a MAWB has no event explaining it and generates no
      // pre-alert. The MAWB arrives through AssignMAWB, below. No job_number either: the database
      // issues it as the row goes in (dom139, TRZ-271) and refuses one supplied here.
      const ms = (await q(
        `insert into public.master_shipments (account_id, carrier_id, flight_number, origin_location_id, destination_location_id, mode, etd, eta)
         values ($1,$2,$3,$4,$5,$6::public.transport_mode,$7,$8) returning *`,
        [sess.account_id, carrier?.id ?? null, flight, (from as any)?.id ?? null, (to as any)?.id ?? null, mode, etd.iso, eta.iso])).rows[0];
      const v = await emit(q, sess, 'master_shipment', ms.id, 'MASTER_SHIPMENT_CREATED', {
        master_shipment_id: ms.id, flight_number: flight, carrier_id: carrier?.id ?? null, carrier_name: carrier?.carrier_name ?? null,
        origin_code: (from as any)?.location_code ?? null, destination_code: (to as any)?.location_code ?? null,
        mode, etd: etd.iso, eta: eta.iso,
      }, op);
      return { result: 'ACCEPTED', server_version: v, master_shipment_id: ms.id, flight_number: flight, job_number: ms.job_number };
    }

    case 'AssignMAWB': {
      const ms = (await q(`select id, flight_number, mawb_number from public.master_shipments where id=$1`, [id])).rows[0];
      if (!ms) return rej('That flight is not visible to your account.');
      if (!isStr(p.mawb_number)) return rej('Type the master air waybill the airline issued, for example 098-12345678.');
      // A SAVEPOINT, and it is not decoration. The command runs inside ctx.asUser's transaction, and
      // a refusal from public.assign_mawb is a Postgres EXCEPTION - which aborts that transaction,
      // so catching it in JavaScript and returning REJECTED would then fail on the very next
      // statement ("current transaction is aborted"), including the processed_operations insert
      // that records the rejection. The handler this replaces had the same latent defect: it caught
      // 23505 from the unique index and no test ever made the index fire.
      await q('savepoint assign_mawb');
      try {
        // ONE call. public.assign_mawb (migration 089) writes the MAWB, MAWB_ASSIGNED and one
        // PRE_ALERT_GENERATED per linked LR with their outbox rows, in this transaction. Nothing
        // here re-implements any of that, which is the difference between this lane and the
        // handler it replaces in server.ts.
        const out = (await q(`select public.assign_mawb($1::uuid,$2::uuid,$3::text,$4::uuid,'web',null) as r`,
          [sess.account_id, ms.id, p.mawb_number.trim(), op])).rows[0].r;
        await q('release savepoint assign_mawb');
        const lrs = (out.house_record_ids ?? []).length;
        return {
          result: 'ACCEPTED', server_version: Number(out.event_id ?? 0),
          assigned: out.assigned === true, mawb_number: out.mawb_number, linked_lrs: lrs,
          message: out.assigned === true
            ? `MAWB ${out.mawb_number} assigned to ${ms.flight_number ?? 'the flight'}. ${lrs === 0 ? 'No LR is on it yet, so no pre-alert was generated.' : `Pre-alert generated for ${lrs} LR${lrs === 1 ? '' : 's'}.`}`
            : `${ms.flight_number ?? 'This flight'} already carries ${out.mawb_number}. Nothing changed; the pre-alert was generated again for ${lrs} LR${lrs === 1 ? '' : 's'}.`,
        };
      } catch (e: any) {
        await q('rollback to savepoint assign_mawb');
        if (['23505', '23514', '42501', 'P0002'].includes(String(e?.code))) return rej(String(e.message));
        throw e;
      }
    }

    /* ── invoiced -> closed. pod_received -> invoiced belongs to Finance. ── */
    case 'CloseLR': {
      const row = await lr(id); const missing = needLr(row); if (missing) return missing;
      if (row.status === 'pod_received') {
        return rej(`Close needs an invoiced LR; ${row.lr_number} is POD received. Raising the invoice is the Finance step.`);
      }
      if (row.status !== 'invoiced') return rej(`Close needs an invoiced LR; ${row.lr_number} is ${label(row.status)}.`);
      const note = isStr(p.note) ? p.note.trim() : 'Closed by operations';
      return moveLr(q, sess, row, 'closed', note, 'LR_CLOSED', {}, op, ', closed_at=now()');
    }

    default:
      return rej(`Unknown command ${String(type)}.`);
  }
}

/**
 * Departed / Arrived, for one LR or for a whole flight.
 *
 * FLIGHT_DEPARTED and FLIGHT_ARRIVED are master_shipment events (docs/event-contracts.md §3), so both
 * routes end in ONE event published against the flight, naming in `house_record_ids[]` the LRs that
 * actually moved. `onlyLrId` is the single-LR route: the same code path, restricted to one house.
 * LRs that are not ready are named back to the operator rather than silently skipped.
 */
async function moveFlight(q: Q, sess: Sess, msId: unknown, op: string, spec: {
  fromStatus: LrStatus; toStatus: LrStatus; eventType: EventType; when: string; whenField: 'atd' | 'ata';
  noneEligible: (flight: string) => string; note: string | null; onlyLrId?: string;
}): Promise<Outcome> {
  const ms = (await q(`select id, flight_number, mawb_number from public.master_shipments where id=$1`, [msId])).rows[0];
  if (!ms) return rej('That flight is not visible to your account.');
  const flight = ms.flight_number ?? 'this flight';
  const houses = (await q(`select id, lr_number, status from public.house_records where master_shipment_id=$1 order by lr_number`, [ms.id])).rows
    .filter((h: any) => spec.onlyLrId === undefined || h.id === spec.onlyLrId);
  const eligible = houses.filter((h: any) => h.status === spec.fromStatus);
  if (eligible.length === 0) return rej(spec.noneEligible(flight));

  const moved: string[] = [];
  const movedIds: string[] = [];
  const skipped: Array<{ lr_number: string; status: string }> = [];
  const defaultNote = spec.eventType === 'FLIGHT_DEPARTED' ? `Departed on ${flight}` : `Arrived with ${flight}`;
  for (const h of houses) {
    if (h.status !== spec.fromStatus) { skipped.push({ lr_number: h.lr_number, status: label(h.status) }); continue; }
    // eventType null: the LR's status moves here, the event is published once below, at the flight grain
    const out = await moveLr(q, sess, { ...h, ms_flight: flight }, spec.toStatus, spec.note ?? defaultNote, null, {}, op);
    if (out.result === 'REJECTED') return out;   // the guard and the precondition agree; a mismatch is a defect
    moved.push(h.lr_number); movedIds.push(h.id);
  }
  // The master has its own gate (shipments.manage or shipments.flight), narrower than the LR's, so a seat that moved every LR above
  // (a delivery seat holds shipments.deliver and neither of these) can still be hidden from this row. Counted, and the LR moves roll back with it.
  requireOneRow(await q(`update public.master_shipments set ${spec.whenField}=coalesce(${spec.whenField}, $2::timestamptz), last_modified=now() where id=$1`, [ms.id, spec.when]), 'master_shipments', `update that records the ${spec.whenField.toUpperCase()}`);
  const v = await emit(q, sess, 'master_shipment', ms.id, spec.eventType, {
    master_shipment_id: ms.id, mawb_number: ms.mawb_number, flight_number: ms.flight_number,
    [spec.whenField]: spec.when, house_record_ids: movedIds, lrs: moved, skipped,
  }, op);
  return { result: 'ACCEPTED', server_version: v, flight_number: ms.flight_number, moved, skipped };
}

/* ───────────────────────────── the board ───────────────────────────── */

async function boardPayload(q: Q, sess: Sess) {
  const cfg = configFor(q);
  const scope = { accountId: sess.account_id };
  const variancePct = await cfg.get<number>(WEIGHT_VARIANCE_PCT_KEY, scope);
  const podHours = await cfg.get<number>(POD_PENDING_HOURS_KEY, scope);
  const bookingHours = await cfg.get<number>(BOOKING_WAITING_HOURS_KEY, scope);

  const masters = (await q(
    `select ms.id, ms.job_number, ms.flight_number, ms.mawb_number, ms.mawb_assigned_at, ms.mode, ms.etd, ms.atd, ms.eta, ms.ata,
            c.carrier_name, lo.location_code as origin_code, lo.city_name as origin_city,
            ld.location_code as dest_code, ld.city_name as dest_city,
            (coalesce(ms.atd, ms.etd)::date = current_date) as is_today
     from public.master_shipments ms
     left join public.carriers c on c.id = ms.carrier_id
     left join public.locations lo on lo.id = ms.origin_location_id
     left join public.locations ld on ld.id = ms.destination_location_id
     where ms.account_id = $1
       and (exists (select 1 from public.house_records h where h.master_shipment_id = ms.id and h.status <> 'closed')
            or coalesce(ms.atd, ms.etd)::date = current_date)
     order by coalesce(ms.atd, ms.etd) asc nulls last`, [sess.account_id])).rows;

  const lrs = (await q(
    `select h.id, h.lr_number, h.status, h.master_shipment_id, h.booking_id, h.consignor_name, h.consignee_name,
            h.payment_mode, h.mode, h.declared_pieces, h.gross_weight_declared, h.gross_weight_actual,
            h.airport_weight, h.airline_confirmed_weight, h.chargeable_weight, h.pickup_date, h.picked_up_at,
            h.delivered_at, h.pod_received_at, h.closed_at, h.lr_date, h.last_modified,
            cr.customer_name, d.full_name as driver_name, v.vehicle_number
     from public.house_records h
     left join public.customer_relationships cr on cr.id = h.billing_customer_id
     left join public.drivers d on d.id = h.driver_id
     left join public.vehicles v on v.id = h.vehicle_id
     where h.account_id = $1 and (h.status <> 'closed' or h.closed_at::date = current_date)
     order by h.lr_number`, [sess.account_id])).rows;

  const bookings = (await q(
    `select b.id, b.po_number, b.status, b.source, b.mode, b.pieces, b.declared_weight_kg, b.commodity,
            b.pickup_date, b.requested_at, cr.customer_name,
            lo.location_code as origin_code, ld.location_code as dest_code
     from public.bookings b
     left join public.customer_relationships cr on cr.id = b.customer_id
     left join public.locations lo on lo.id = b.origin_location_id
     left join public.locations ld on ld.id = b.destination_location_id
     where b.account_id = $1 and b.status = 'requested'
     order by b.requested_at asc`, [sess.account_id])).rows;

  const headSeq = Number((await q(`select coalesce(max(id), 0) as head from public.domain_events`)).rows[0].head);

  const hoursSince = (t: unknown) => (Date.now() - new Date(t as string).getTime()) / 3_600_000;
  type Exception = {
    kind: 'weight_variance' | 'pod_pending' | 'booking_waiting'; severity: 'info' | 'warn' | 'critical';
    title: string; detail: string; lr_id?: string; lr_number?: string; booking_id?: string; since: string | null;
  };
  const exceptions: Exception[] = [];
  for (const h of lrs) {
    if (h.airline_confirmed_weight != null && h.airport_weight != null && Number(h.airport_weight) > 0) {
      const variance = (Math.abs(Number(h.airline_confirmed_weight) - Number(h.airport_weight)) / Number(h.airport_weight)) * 100;
      if (variance > variancePct) {
        exceptions.push({
          kind: 'weight_variance', severity: 'warn',
          title: `${h.lr_number} · airline weight differs from CFS weight`,
          detail: `Airline ${h.airline_confirmed_weight} kg vs CFS ${h.airport_weight} kg (${variance.toFixed(1)}% apart, threshold ${variancePct}%). Billing uses ${h.chargeable_weight ?? '?'} kg.`,
          lr_id: h.id, lr_number: h.lr_number, since: h.last_modified,
        });
      }
    }
    if (h.status === 'delivered' && h.pod_received_at == null && h.delivered_at != null && hoursSince(h.delivered_at) > podHours) {
      exceptions.push({
        kind: 'pod_pending', severity: 'critical',
        title: `${h.lr_number} · POD still not in hand`,
        detail: `Delivered ${Math.floor(hoursSince(h.delivered_at))} h ago to ${h.consignee_name}; no POD yet (threshold ${podHours} h). Invoicing waits on the POD.`,
        lr_id: h.id, lr_number: h.lr_number, since: h.delivered_at,
      });
    }
  }
  for (const b of bookings) {
    const waited = hoursSince(b.requested_at);
    exceptions.push({
      kind: 'booking_waiting', severity: waited > bookingHours ? 'warn' : 'info',
      title: `Booking from ${b.customer_name ?? 'a customer'}${b.po_number ? ` · PO ${b.po_number}` : ''}`,
      detail: `${b.pieces ?? '?'} pcs · ${b.declared_weight_kg ?? '?'} kg · ${b.origin_code ?? '?'} to ${b.dest_code ?? '?'} · pickup ${b.pickup_date ?? 'unset'} · waiting ${waited < 1 ? `${Math.round(waited * 60)} min` : `${waited.toFixed(1)} h`}${waited > bookingHours ? ` (over the ${bookingHours} h mark)` : ''}`,
      booking_id: b.id, since: b.requested_at,
    });
  }
  const rank = { critical: 0, warn: 1, info: 2 } as const;
  exceptions.sort((a, b) => rank[a.severity] - rank[b.severity] || String(a.since ?? '').localeCompare(String(b.since ?? '')));

  const weightOf = (h: any) => Number(h.chargeable_weight ?? h.airline_confirmed_weight ?? h.airport_weight ?? h.gross_weight_actual ?? h.gross_weight_declared ?? 0);
  const flightRows = masters.map((m: any) => {
    const under = lrs.filter((h: any) => h.master_shipment_id === m.id);
    return {
      ...m,
      lr_count: under.length,
      pieces: under.reduce((s: number, h: any) => s + Number(h.declared_pieces ?? 0), 0),
      weight_kg: Math.round(under.reduce((s: number, h: any) => s + weightOf(h), 0) * 100) / 100,
      lrs: under,
    };
  });
  const unassigned = lrs.filter((h: any) => h.master_shipment_id == null);

  return {
    generated_at: new Date().toISOString(),
    head_seq: headSeq,
    thresholds: { weight_variance_pct: variancePct, pod_pending_hours: podHours, booking_waiting_hours: bookingHours },
    kpis: {
      flights: flightRows.length,
      flights_today: flightRows.filter((m: any) => m.is_today).length,
      active_lrs: lrs.filter((h: any) => h.status !== 'closed').length,
      bookings_waiting: bookings.length,
      pod_pending: exceptions.filter((e) => e.kind === 'pod_pending').length,
      needs_decision: exceptions.length,
    },
    flights: flightRows,
    unassigned_lrs: unassigned,
    exceptions,
  };
}

/* ───────────────────────────── reads ───────────────────────────── */

async function bookingList(q: Q, sess: Sess, one?: string, status?: string) {
  const rows = (await q(
    `select b.*, cr.customer_name, cr.customer_code,
            lo.location_code as origin_code, lo.city_name as origin_city,
            ld.location_code as dest_code, ld.city_name as dest_city,
            coalesce(json_agg(json_build_object(
              'customer_invoice_number', r.customer_invoice_number, 'e_way_bill_number', r.e_way_bill_number,
              'part_numbers', r.part_numbers, 'quantities', r.quantities) order by r.created_at)
              filter (where r.id is not null), '[]'::json) as refs,
            (select h.lr_number from public.house_records h where h.booking_id = b.id order by h.created_at desc limit 1) as converted_lr_number,
            (select h.id from public.house_records h where h.booking_id = b.id order by h.created_at desc limit 1) as converted_lr_id
     from public.bookings b
     left join public.customer_relationships cr on cr.id = b.customer_id
     left join public.locations lo on lo.id = b.origin_location_id
     left join public.locations ld on ld.id = b.destination_location_id
     left join public.booking_customer_refs r on r.booking_id = b.id
     where b.account_id = $1 and ($2::uuid is null or b.id = $2::uuid) and ($3::text is null or b.status = $3::text)
     group by b.id, cr.customer_name, cr.customer_code, lo.location_code, lo.city_name, ld.location_code, ld.city_name
     order by b.requested_at desc`, [sess.account_id, one ?? null, status ?? null])).rows;
  return rows;
}

/**
 * TRZ-297 · the ONE place an event row leaves the API. PRE_ALERT_SENT events stored before the processor stopped copying addresses carried
 * recipients[].recipient; migration dom189 (20260823200129) removed it from the stored rows. domain_events is readable by every seat of the
 * tenant and is not gated, so this stays as the second line behind that redaction (and covers an environment where dom189 has not run yet):
 * every route that returns an event payload passes its rows through here and the address is not returned. The routes that do
 * are lrDetail (GET /ops/lrs/:id) and masterDetail (GET /ops/masters/:id); a new route that returns `payload` must use this too. The
 * addresses are on the dispatches, which sit behind the notifications gate. Nothing else of the payload changes.
 */
function eventsForResponse(rows: any[]): any[] {
  return rows.map((e) => {
    const recipients = e?.payload?.recipients;
    if (!Array.isArray(recipients)) return e;
    return { ...e, payload: { ...e.payload, recipients: recipients.map((r: any) => {
      if (r === null || typeof r !== 'object') return r;
      const { recipient: _address, ...rest } = r;
      return rest;
    }) } };
  });
}

async function lrDetail(q: Q, sess: Sess, lrId: string) {
  const row = (await q(
    `select h.*, cr.customer_name, d.full_name as driver_name, d.phone as driver_phone, v.vehicle_number, v.vehicle_type,
            ms.flight_number, ms.mawb_number as ms_mawb, ms.etd as ms_etd, ms.atd as ms_atd, ms.eta as ms_eta, ms.ata as ms_ata,
            lo.location_code as origin_code, lo.city_name as origin_city,
            ld.location_code as dest_code, ld.city_name as dest_city,
            b.po_number as booking_po_number, b.source as booking_source
     from public.house_records h
     left join public.customer_relationships cr on cr.id = h.billing_customer_id
     left join public.drivers d on d.id = h.driver_id
     left join public.vehicles v on v.id = h.vehicle_id
     left join public.master_shipments ms on ms.id = h.master_shipment_id
     left join public.locations lo on lo.id = h.origin_location_id
     left join public.locations ld on ld.id = h.destination_location_id
     left join public.bookings b on b.id = h.booking_id
     where h.id = $1`, [lrId])).rows[0];
  if (!row) return null;
  const packages = (await q(`select pieces, length_cm, breadth_cm, height_cm, packaging from public.lr_packages where house_record_id=$1`, [lrId])).rows;
  const refs = (await q(`select customer_invoice_number, e_way_bill_number, part_numbers, quantities, captured_at from public.lr_customer_refs where house_record_id=$1 order by captured_at`, [lrId])).rows;
  const documents = (await q(`select id, kind, content_type, byte_size, captured_at, device_id from public.lr_documents where house_record_id=$1 order by captured_at`, [lrId])).rows;
  // The LR's own events, PLUS the flight-level events for the master it rides: FLIGHT_DEPARTED,
  // FLIGHT_ARRIVED, MAWB_ASSIGNED and PRE_ALERT_GENERATED are master_shipment events by contract
  // (docs/event-contracts.md), and a master event only belongs on this LR's timeline when this LR
  // was one of the houses it moved (house_record_ids), or when it is about the flight as a whole.
  const timeline = eventsForResponse((await q(
    `select e.id, e.event_type, e.occurred_at, e.source, e.payload, e.correlation_id, e.entity_type,
            coalesce(fp.display_name, dr.full_name) as actor_name
     from public.domain_events e
     left join public.field_personas fp on fp.user_id = e.actor_user_id and fp.account_id = e.account_id
     left join public.drivers dr on dr.user_id = e.actor_user_id and dr.account_id = e.account_id
     where (e.entity_type = 'lr' and e.entity_id = $1)
        or (e.entity_type = 'master_shipment' and e.entity_id = $2::uuid
            and (not (e.payload ? 'house_record_ids')
                 or e.payload->'house_record_ids' @> to_jsonb($1::text)))
     order by e.id`, [lrId, row.master_shipment_id])).rows);
  return { ...row, packages, refs, documents, timeline };
}

/**
 * TRZ-MAS · AT-OPS-014 · the master shipment list.
 *
 * One row per flight, with the three things the desk actually decides on: whether it has a MAWB,
 * how much is riding on it, and whether the pre-alert went out. `mawb_state` is computed rather
 * than stored - `none` (no MAWB yet), `assigned` (MAWB, pre-alert generated, nothing sent),
 * `sent` (the pre-alert document was dispatched) and `orphaned`, which after migrations 089-090
 * cannot happen and is surfaced anyway: it is a MAWB no MAWB_ASSIGNED event explains, the exact
 * state the wave-1 merge produced four times, and a screen that cannot show it is a screen that
 * would not have caught it.
 */
async function masterList(q: Q, sess: Sess, one?: string) {
  const rows = (await q(
    `select ms.id, ms.job_number, ms.flight_number, ms.mawb_number, ms.mawb_assigned_at, ms.mode::text as mode,
            ms.etd, ms.atd, ms.eta, ms.ata, ms.created_at,
            c.carrier_name,
            lo.location_code as origin_code, lo.city_name as origin_city,
            ld.location_code as dest_code,   ld.city_name as dest_city,
            (select count(*)::int from public.house_records h where h.master_shipment_id = ms.id) as lr_count,
            (select coalesce(sum(h.declared_pieces), 0)::int from public.house_records h where h.master_shipment_id = ms.id) as pieces,
            (select coalesce(sum(coalesce(h.chargeable_weight, h.airline_confirmed_weight, h.airport_weight, h.gross_weight_actual, h.gross_weight_declared, 0)), 0)::numeric
               from public.house_records h where h.master_shipment_id = ms.id) as weight_kg,
            pa.id as pre_alert_id, pa.reference as pre_alert_reference, pa.status as pre_alert_status, pa.sent_at as pre_alert_sent_at,
            (select count(*)::int from public.domain_events e
              where e.entity_type = 'master_shipment' and e.entity_id = ms.id and e.event_type = 'MAWB_ASSIGNED') as mawb_events,
            -- TRZ-297 (dom142): the dispatches and the pre-alert are readable only with a notifications permission. A seat without one counts
            -- ZERO of them and sees no pre-alert row, which is the gate working and not a count of zero. So the answer is null for that seat,
            -- and pre_alert_visible says why, instead of a "0 recipients" beside a MAWB that is marked sent.
            case when public.trz_may_read_message_text(ms.account_id)
                 then (select count(*)::int from public.notification_dispatches d where d.master_shipment_id = ms.id) end as dispatch_count,
            public.trz_may_read_message_text(ms.account_id) as pre_alert_visible,
            -- the document itself may be hidden, the event that it was sent is not: this is what keeps mawb_state true for such a seat
            (select count(*)::int from public.domain_events e
              where e.entity_type = 'master_shipment' and e.entity_id = ms.id and e.event_type = 'PRE_ALERT_SENT') as pre_alert_sent_events
       from public.master_shipments ms
       left join public.carriers c  on c.id  = ms.carrier_id
       left join public.locations lo on lo.id = ms.origin_location_id
       left join public.locations ld on ld.id = ms.destination_location_id
       left join public.pre_alerts pa on pa.master_shipment_id = ms.id
      where ms.account_id = $1 and ($2::uuid is null or ms.id = $2::uuid)
      order by coalesce(ms.atd, ms.etd, ms.created_at) desc nulls last`, [sess.account_id, one ?? null])).rows;
  return rows.map(({ pre_alert_sent_events, ...r }: any) => ({
    ...r,
    weight_kg: Math.round(Number(r.weight_kg) * 100) / 100,
    mawb_state: r.mawb_number == null ? 'none'
      : r.mawb_events === 0 ? 'orphaned'
      : (r.pre_alert_visible ? r.pre_alert_status === 'sent' : pre_alert_sent_events > 0) ? 'sent' : 'assigned',
  }));
}

/**
 * One master shipment: the flight, the LRs riding it, the pre-alert document and who it reached,
 * and the timeline that connects them.
 *
 * The timeline deliberately mixes two grains. MASTER_SHIPMENT_CREATED, MAWB_ASSIGNED, PRE_ALERT_SENT,
 * FLIGHT_DEPARTED and FLIGHT_ARRIVED are master events by contract (docs/event-contracts.md §3);
 * PRE_ALERT_GENERATED is emitted per linked LR by today's producer. Showing only the master's own
 * events would hide the step this whole lane is about, so the LR-grain pre-alert rows are included
 * and NAMED with their LR number.
 */
async function masterDetail(q: Q, sess: Sess, msId: string) {
  const head = (await masterList(q, sess, msId))[0];
  if (!head) return null;
  const lrs = (await q(
    `select h.id, h.lr_number, h.status::text as status, h.consignor_name, h.consignee_name, h.payment_mode::text as payment_mode,
            h.declared_pieces, h.gross_weight_declared, h.gross_weight_actual, h.airport_weight, h.airline_confirmed_weight, h.chargeable_weight,
            h.picked_up_at, h.delivered_at, h.pod_received_at, cr.customer_name, cr.customer_code,
            ld.location_code as dest_code,
            (select count(*)::int from public.domain_events e
              where e.entity_id = h.id and e.event_type = 'PRE_ALERT_GENERATED') as pre_alert_events
       from public.house_records h
       left join public.customer_relationships cr on cr.id = h.billing_customer_id
       left join public.locations ld on ld.id = h.destination_location_id
      where h.master_shipment_id = $1 and h.account_id = $2
      order by h.lr_number`, [msId, sess.account_id])).rows;
  const dispatches = (await q(
    `select d.id, d.recipient, d.recipient_name, d.recipient_role, d.channel::text as channel, d.status::text as status,
            d.kind, d.sent_at, d.rendered_subject, d.error
       from public.notification_dispatches d
      where d.master_shipment_id = $1 and d.account_id = $2
      order by d.created_at, d.recipient`, [msId, sess.account_id])).rows;
  const preAlert = (await q(
    `select id, reference, status, generated_at, sent_at, mawb_number, house_record_ids, rendered_subject, rendered_body
       from public.pre_alerts where master_shipment_id = $1 and account_id = $2`, [msId, sess.account_id])).rows[0] ?? null;
  const timeline = eventsForResponse((await q(
    `select e.id, e.event_type, e.occurred_at, e.source, e.payload, e.correlation_id, e.entity_type,
            h.lr_number,
            coalesce(fp.display_name, dr.full_name) as actor_name
       from public.domain_events e
       left join public.house_records h on h.id = e.entity_id and e.entity_type = 'lr'
       left join public.field_personas fp on fp.user_id = e.actor_user_id and fp.account_id = e.account_id
       left join public.drivers dr on dr.user_id = e.actor_user_id and dr.account_id = e.account_id
      where (e.entity_type = 'master_shipment' and e.entity_id = $1::uuid)
         or (e.entity_type = 'lr' and e.event_type in ('PRE_ALERT_GENERATED', 'LR_LINKED_TO_MASTER')
             and h.master_shipment_id = $1::uuid)
      order by e.id`, [msId])).rows);
  return { ...head, lrs, dispatches, pre_alert: preAlert, timeline };
}

async function referenceData(q: Q, sess: Sess) {
  const cfg = configFor(q);
  const scope = { accountId: sess.account_id };
  let numberFormat: string | null = null;
  try { numberFormat = await cfg.getRequired<string>(LR_NUMBER_FORMAT_KEY, scope); } catch { numberFormat = null; }
  const customerRows = (await q(`select id, customer_name, customer_code from public.customer_relationships where lsp_account_id=$1 and customer_status='active' order by customer_name`, [sess.account_id])).rows;
  // REQ-PLT-06: whether the SFR field shows on the LR form is per-customer configuration
  // (lr.sfr_field.enabled, a BUILT_IN key in configService.ts), never a customer name in code.
  const customers = await Promise.all(customerRows.map(async (c: any) => ({
    ...c,
    sfr_field_enabled: await cfg.get<boolean>('lr.sfr_field.enabled', { accountId: sess.account_id, customerId: c.id }),
  })));
  return {
    persona: sess.persona,
    name: sess.name,
    customers,
    drivers: (await q(`select id, full_name, phone from public.drivers where account_id=$1 and is_active order by full_name`, [sess.account_id])).rows,
    vehicles: (await q(`select id, vehicle_number, vehicle_type from public.vehicles where account_id=$1 and is_active order by vehicle_number`, [sess.account_id])).rows,
    airports: (await q(`select id, location_code, city_name, state_province from public.locations where location_type='AIRPORT' and is_active order by location_code`)).rows,
    // TRZ-MAS · the airline pick-list the CreateMasterShipment form needs.
    // MEASURED, not assumed: public.carriers has NO account_id. The inaudit schema created it
    // per-organisation and a later platform migration made it a GLOBAL registry with a review
    // status (carrier_code unique across the whole database, submitted_by_account_id, merged_into_
    // carrier_id). So every tenant picks from one shared airline list, and a superseded carrier is
    // excluded rather than offered. That is a fact about the platform worth writing down here,
    // because master_shipments.carrier_id points at it and nothing else says so.
    carriers: (await q(
      `select id, carrier_name, carrier_code from public.carriers
        where status = 'active' and merged_into_carrier_id is null order by carrier_name`)).rows,
    flights: (await q(
      `select ms.id, ms.flight_number, ms.mawb_number, ms.etd, ms.atd, ms.eta, ms.ata, ms.mode,
              lo.location_code as origin_code, ld.location_code as dest_code
       from public.master_shipments ms
       left join public.locations lo on lo.id = ms.origin_location_id
       left join public.locations ld on ld.id = ms.destination_location_id
       where ms.account_id = $1 and (ms.ata is null or ms.ata::date = current_date
             or exists (select 1 from public.house_records h where h.master_shipment_id = ms.id and h.status <> 'closed'))
       order by coalesce(ms.atd, ms.etd) nulls last`, [sess.account_id])).rows,
    config: { lr_number_format: numberFormat },
  };
}

/* ───────────────────────────── the mount ───────────────────────────── */

export const mountOps: LaneMount = async ({ req, res, url, sess, asUser, json, rec }) => {
  if (!url.pathname.startsWith('/ops/')) return false;

  if (req.method === 'POST' && url.pathname === '/ops/commands') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const cmd = JSON.parse(body || '{}');
    const out = await asUser(sess, async (q) => {
      // Read by the pair the row is stored under, with the SESSION's account: see the same lookup in
      // server.ts /commands (dom120). An unscoped read would let RLS, which follows the person, hand a
      // person with seats at two companies the other company's stored result.
      const prior = (await q(`select result from public.processed_operations where account_id=$1 and operation_id=$2`, [sess.account_id, cmd.operation_id])).rows[0];
      if (prior) {
        rec(`REPLAY   ${cmd.command_type} ${String(cmd.operation_id).slice(0, 8)} -> original, NO new effect`);
        return { ...prior.result, replayed: true };
      }
      const o = await handleOpsCommand(q, sess, cmd);
      await q(`insert into public.processed_operations (operation_id, account_id, device_id, command_type, result) values ($1,$2,$3,$4,$5::jsonb)`,
        [cmd.operation_id, sess.account_id, cmd.device_id ?? null, cmd.command_type, JSON.stringify(o)]);
      rec(`${o.result === 'ACCEPTED' ? 'ACCEPT  ' : 'REJECT  '} ${cmd.command_type} ${String(cmd.entity_id ?? '-').slice(0, 8)} ${String(cmd.operation_id).slice(0, 8)}${o.result === 'ACCEPTED' ? ` -> seq=${o.server_version}` : ` · ${o.reason.slice(0, 70)}`}`);
      return o;
    });
    json(res, 200, out);
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/ops/board') {
    json(res, 200, await asUser(sess, (q) => boardPayload(q, sess)));
    return true;
  }
  if (req.method === 'GET' && url.pathname === '/ops/bookings') {
    const status = url.searchParams.get('status');
    json(res, 200, await asUser(sess, (q) => bookingList(q, sess, undefined, status ?? undefined)));
    return true;
  }
  if (req.method === 'GET' && /^\/ops\/bookings\/[0-9a-f-]{36}$/.test(url.pathname)) {
    const one = url.pathname.split('/')[3]!;
    const rows = await asUser(sess, (q) => bookingList(q, sess, one));
    if (!rows[0]) { json(res, 404, { error: 'not_found' }); return true; }
    json(res, 200, rows[0]);
    return true;
  }
  if (req.method === 'GET' && url.pathname === '/ops/lrs') {
    const status = url.searchParams.get('status');
    const rows = await asUser(sess, async (q) => (await q(
      `select h.id, h.lr_number, h.status, h.consignee_name, h.lr_date, cr.customer_name, ms.flight_number
       from public.house_records h
       left join public.customer_relationships cr on cr.id = h.billing_customer_id
       left join public.master_shipments ms on ms.id = h.master_shipment_id
       where h.account_id = $1 and ($2::text is null or h.status = $2::public.lr_status)
       order by h.last_modified desc limit 200`, [sess.account_id, status])).rows);
    json(res, 200, rows);
    return true;
  }
  if (req.method === 'GET' && /^\/ops\/lrs\/[0-9a-f-]{36}$/.test(url.pathname)) {
    const lrId = url.pathname.split('/')[3]!;
    const detail = await asUser(sess, (q) => lrDetail(q, sess, lrId));
    if (!detail) { json(res, 404, { error: 'not_found' }); return true; }
    json(res, 200, detail);
    return true;
  }
  if (req.method === 'GET' && url.pathname === '/ops/masters') {
    json(res, 200, await asUser(sess, (q) => masterList(q, sess)));
    return true;
  }
  if (req.method === 'GET' && /^\/ops\/masters\/[0-9a-f-]{36}$/.test(url.pathname)) {
    const msId = url.pathname.split('/')[3]!;
    const detail = await asUser(sess, (q) => masterDetail(q, sess, msId));
    if (!detail) { json(res, 404, { error: 'not_found' }); return true; }
    json(res, 200, detail);
    return true;
  }
  if (req.method === 'GET' && url.pathname === '/ops/reference') {
    json(res, 200, await asUser(sess, (q) => referenceData(q, sess)));
    return true;
  }

  json(res, 404, { error: 'not_found' });
  return true;
};
