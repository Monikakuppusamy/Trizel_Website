/**
 * The ops desktop's only data path: the demo API on 8790, called as a real authenticated session
 * (RLS in force server-side). Vite proxies /auth, /ops and /changes to it, so this file has no
 * base URL and no mock anywhere.
 *
 * DEMO ONLY: sign-in is field_personas username + secret (Supabase Auth replaces it on landing,
 * T-1602). The token lives in memory for the tab's lifetime, never in localStorage.
 */
// The auth client (tokens, refresh, sign-out) is shared by all five desk surfaces: ../shell/session.ts.
// These names are re-exported so no screen import changes.
import { ApiError, authedFetch } from '../shell/session';
export { ApiError, authedFetch, authHeaders, signIn, signOut, currentSession, onSessionExpired } from '../shell/session';

export async function apiGet<T>(path: string): Promise<T> {
  const r = await authedFetch(path);
  if (!r.ok) throw new ApiError(`The server could not load ${path}.`, r.status);
  return r.json() as Promise<T>;
}

export type CommandResult =
  | { result: 'ACCEPTED'; server_version: number; replayed?: boolean; [k: string]: unknown }
  | { result: 'REJECTED'; reason: string };

/**
 * One ops command. The operation_id is minted here and is the idempotency key: if the screen resends
 * it (a double click, a retried request), the server returns the original result and does nothing new.
 */
export async function sendCommand(
  commandType: string, entityType: string, entityId: string | null, payload: Record<string, unknown> = {},
): Promise<CommandResult> {
  const r = await authedFetch('/ops/commands', {
    method: 'POST',
    body: JSON.stringify({ operation_id: crypto.randomUUID(), entity_type: entityType, entity_id: entityId, command_type: commandType, payload }),
  });
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new ApiError((body as any).message ?? 'The server could not complete that.', r.status);
  }
  return r.json() as Promise<CommandResult>;
}

/**
 * The change feed the field app already uses: everything that has happened since `cursor`.
 * The desktop polls it to know WHEN to refresh, so the operator never hunts for a refresh button.
 * Realtime replaces the poll later without changing anything above this line.
 */
export async function changesSince(cursor: number): Promise<{ next_cursor: number; count: number }> {
  const r = await authedFetch(`/changes?cursor=${cursor}&limit=50`);
  if (!r.ok) throw new ApiError('Could not check for changes.', r.status);
  const body = await r.json();
  return { next_cursor: body.next_cursor, count: body.changes.length };
}

/* ── shapes the screens read ─────────────────────────────────────────── */

export interface BoardLr {
  id: string; lr_number: string; status: string; master_shipment_id: string | null;
  consignor_name: string; consignee_name: string; customer_name: string | null;
  payment_mode: string; declared_pieces: number | null; chargeable_weight: number | null;
  airport_weight: number | null; airline_confirmed_weight: number | null;
  driver_name: string | null; vehicle_number: string | null;
  pickup_date: string | null; delivered_at: string | null; pod_received_at: string | null;
}
export interface BoardFlight {
  id: string; job_number: string; flight_number: string | null; mawb_number: string | null; carrier_name: string | null;
  origin_code: string | null; dest_code: string | null; origin_city: string | null; dest_city: string | null;
  etd: string | null; atd: string | null; eta: string | null; ata: string | null;
  is_today: boolean; lr_count: number; pieces: number; weight_kg: number; lrs: BoardLr[];
}
export interface BoardException {
  kind: 'weight_variance' | 'pod_pending' | 'booking_waiting';
  severity: 'info' | 'warn' | 'critical';
  title: string; detail: string; lr_id?: string; lr_number?: string; booking_id?: string; since: string | null;
}
export interface Board {
  generated_at: string; head_seq: number;
  thresholds: { weight_variance_pct: number; pod_pending_hours: number; booking_waiting_hours: number };
  kpis: { flights: number; flights_today: number; active_lrs: number; bookings_waiting: number; pod_pending: number; needs_decision: number };
  flights: BoardFlight[]; unassigned_lrs: BoardLr[]; exceptions: BoardException[];
}
export interface BookingRef { customer_invoice_number: string | null; e_way_bill_number: string | null; part_numbers: string[]; quantities: number[] }
export interface Booking {
  id: string; po_number: string | null; status: string; source: string; mode: string; payment_mode: string;
  customer_name: string | null; customer_id: string;
  consignor_name: string | null; consignor_address: string | null; consignor_pin: string | null; consignor_gstin: string | null;
  consignee_name: string | null; consignee_address: string | null; consignee_pin: string | null; consignee_gstin: string | null;
  origin_code: string | null; dest_code: string | null; origin_city: string | null; dest_city: string | null;
  origin_location_id: string | null; destination_location_id: string | null; origin_state: string | null; destination_state: string | null;
  pieces: number | null; declared_weight_kg: number | null; commodity: string | null;
  pickup_date: string | null; requested_at: string; notes: string | null;
  decline_reason: string | null; converted_lr_number: string | null; converted_lr_id: string | null;
  refs: BookingRef[];
}
export interface Reference {
  persona: string; name: string;
  customers: Array<{ id: string; customer_name: string; customer_code: string; sfr_field_enabled: boolean }>;
  drivers: Array<{ id: string; full_name: string; phone: string | null }>;
  vehicles: Array<{ id: string; vehicle_number: string; vehicle_type: string | null }>;
  airports: Array<{ id: string; location_code: string; city_name: string | null; state_province: string | null }>;
  carriers: Array<{ id: string; carrier_name: string }>;
  flights: Array<{ id: string; flight_number: string | null; mawb_number: string | null; origin_code: string | null; dest_code: string | null; etd: string | null; atd: string | null }>;
  config: { lr_number_format: string | null };
}
export interface TimelineEvent {
  id: number; event_type: string; occurred_at: string; source: string; actor_name: string | null; payload: Record<string, any>;
}
export interface LrDetail extends BoardLr {
  lr_date: string; mode: string; commodity: string | null; booking_id: string | null; booking_po_number: string | null; booking_source: string | null;
  consignor_address: string | null; consignor_pin: string | null; consignor_gstin: string | null;
  consignee_address: string | null; consignee_pin: string | null; consignee_gstin: string | null;
  origin_code: string | null; dest_code: string | null; origin_city: string | null; dest_city: string | null;
  origin_state: string | null; destination_state: string | null;
  flight_number: string | null; ms_mawb: string | null; ms_etd: string | null; ms_atd: string | null; ms_ata: string | null;
  gross_weight_declared: number | null; gross_weight_actual: number | null; picked_up_at: string | null; closed_at: string | null;
  driver_phone: string | null; vehicle_type: string | null; sfr_number: string | null;
  // dom109 · section 8 of the LR (1A-LR-003, 1A-LR-014). insured_value_paise is a bigint, which pg sends as a string.
  insured: boolean | null; insurer_name: string | null; insurance_policy_number: string | null; insured_value_paise: number | string | null;
  packages: Array<{ pieces: number; length_cm: number; breadth_cm: number; height_cm: number; packaging: string | null }>;
  refs: Array<{ customer_invoice_number: string | null; e_way_bill_number: string | null; part_numbers: string[]; quantities: number[]; captured_at: string }>;
  documents: Array<{ id: string; kind: string; byte_size: number; captured_at: string; device_id: string | null }>;
  timeline: TimelineEvent[];
}

/* ── TRZ-MAS · AT-OPS-014 · the master shipment (the flight a MAWB attaches to) ────────── */

/**
 * `mawb_state` is computed server-side, not stored, and it has four values on purpose:
 *   none      · no MAWB yet — the flight is booked, the airline has not issued the waybill
 *   assigned  · the MAWB is on, the pre-alert has been generated, nothing has gone out
 *   sent      · the pre-alert document was dispatched
 *   orphaned  · a MAWB that no MAWB_ASSIGNED event explains. After migrations 089-090 this
 *               cannot be produced; it is shown because the demo had four of them before, and a
 *               screen that cannot show the bad state is a screen that would not have caught it.
 */
export type MawbState = 'none' | 'assigned' | 'sent' | 'orphaned';

export interface MasterShipment {
  /** TRZ-271 · the master-level job number vendors quote (1A-LR-023). Issued by the database; never changes. */
  id: string; job_number: string; flight_number: string | null; mawb_number: string | null; mawb_assigned_at: string | null;
  mode: string; etd: string | null; atd: string | null; eta: string | null; ata: string | null; created_at: string;
  carrier_name: string | null;
  origin_code: string | null; origin_city: string | null; dest_code: string | null; dest_city: string | null;
  lr_count: number; pieces: number; weight_kg: number;
  pre_alert_id: string | null; pre_alert_reference: string | null; pre_alert_status: string | null; pre_alert_sent_at: string | null;
  mawb_events: number; mawb_state: MawbState;
  /** TRZ-297 · null, not 0, when the seat holds no notifications permission: it may not read the dispatches, so it cannot count them. */
  dispatch_count: number | null;
  /** false when the seat holds none of notifications.view, .manage, .dispatch: the pre-alert and its dispatches are not readable for it. */
  pre_alert_visible: boolean;
}
export interface MasterLr {
  id: string; lr_number: string; status: string; consignor_name: string; consignee_name: string; payment_mode: string;
  declared_pieces: number | null; gross_weight_declared: number | null; gross_weight_actual: number | null;
  airport_weight: number | null; airline_confirmed_weight: number | null; chargeable_weight: number | null;
  picked_up_at: string | null; delivered_at: string | null; pod_received_at: string | null;
  customer_name: string | null; customer_code: string | null; dest_code: string | null; pre_alert_events: number;
}
export interface MasterDispatch {
  id: string; recipient: string; recipient_name: string | null; recipient_role: string; channel: string;
  status: string; kind: string; sent_at: string | null; rendered_subject: string; error: string | null;
}
export interface MasterDetail extends MasterShipment {
  lrs: MasterLr[];
  dispatches: MasterDispatch[];
  pre_alert: {
    id: string; reference: string; status: string; generated_at: string; sent_at: string | null;
    mawb_number: string; house_record_ids: string[]; rendered_subject: string; rendered_body: string;
  } | null;
  timeline: Array<TimelineEvent & { entity_type: string; lr_number: string | null }>;
}

/* ── AT-DECA-003 · the pre-alert as a READABLE document ───────────────────────────────────────
 * The platform has generated a pre-alert body since wave 1 and stored it in `pre_alerts.
 * rendered_body`, plus one SEPARATELY RENDERED copy per recipient in `notification_dispatches.
 * rendered_body`. Neither reached a screen: `/ops/masters/:id` selects the dispatch SUBJECT and
 * not its body, and nothing in this harness called `/svc/`. Both live behind the SVC lane's
 * routes, so vite.ops.config.ts now proxies `^/svc/` as well.
 *
 * TWO endpoints and not one, because they answer two different questions:
 *   · /svc/pre-alerts  the MASTER document — every LR under the MAWB, which is what the operator
 *                      checks before the dispatch run goes out.
 *   · /svc/dispatches  what each recipient was ACTUALLY sent. A customer's copy is filtered to
 *                      that customer's own LRs; the destination agent's copy carries the whole
 *                      MAWB (packages/domain/src/notificationRender.ts, renderPreAlert audience).
 *                      They are different text, not one body under two labels, and the screen has
 *                      to show both or the operator cannot check the difference.
 */
export interface PreAlertDocument {
  id: string; reference: string; status: string; mawb_number: string;
  generated_at: string; sent_at: string | null;
  house_record_ids: string[]; source_event_ids: string[] | number[];
  rendered_subject: string; rendered_body: string;
  flight_number: string | null; dispatch_count: number; sent_count: number;
}
export interface DispatchCopy {
  id: string; event_type: string; kind: string; channel: string;
  recipient: string; recipient_name: string | null; recipient_role: string;
  status: string; attempts: number; sent_at: string | null; error: string | null;
  rendered_subject: string; rendered_body: string; created_at: string;
  pre_alert_reference: string | null; mawb_number: string | null; lr_number: string | null;
}

export const getPreAlerts = (masterId: string) =>
  apiGet<{ count: number; rows: PreAlertDocument[] }>(`/svc/pre-alerts?master=${encodeURIComponent(masterId)}`);
export const getDispatchCopies = (mawb: string) =>
  apiGet<{ count: number; rows: DispatchCopy[] }>(`/svc/dispatches?mawb=${encodeURIComponent(mawb)}`);

export const getMasters = () => apiGet<MasterShipment[]>('/ops/masters');
export const getMaster = (id: string) => apiGet<MasterDetail>(`/ops/masters/${id}`);

export const getBoard = () => apiGet<Board>('/ops/board');
export const getReference = () => apiGet<Reference>('/ops/reference');
export const getBookings = (status?: string) => apiGet<Booking[]>(`/ops/bookings${status ? `?status=${status}` : ''}`);
export const getBooking = (id: string) => apiGet<Booking>(`/ops/bookings/${id}`);
export const getLr = (id: string) => apiGet<LrDetail>(`/ops/lrs/${id}`);

/* ── TRZ-MONEY · AT-FIN-023 + AT-DECA-004 · what an LR is worth ─────────────────────────── */

/**
 * `GET /com/lrs/:id/rating`, proxied from this harness by the one line added to
 * vite.ops.config.ts. Until wave 10 nothing on this desktop could reach `/com/` at all, so the
 * ops desk could open an LR and see everything about it except what it earned.
 *
 * THE SHAPE IS THE AUTHORISATION ANSWER. `charge_lines`, `cost_lines` and `gross_profit` are
 * OPTIONAL because the server omits what this seat may not see, rather than sending an empty
 * array or a zero. A screen that reads `cost_lines.length === 0` cannot tell "this shipment had
 * no costs" from "you are not allowed to know"; a screen that reads `cost_visible` can, and must.
 */
export interface RatingChargeLine {
  id: string; line_no: number; charge_code: string; description: string; sac_code: string | null;
  is_disbursement: boolean; quantity: number; unit: string; rate_paise: number; amount_paise: number;
  is_auto_rated: boolean; override_reason: string | null; rate_source: string | null;
  rate_card_code: string | null; rate_card_name: string | null;
  rate_line_charge_code: string | null; rate_line_basis: string | null;
}
export interface RatingCostLine {
  id: string; line_no: number; cost_code: string; description: string;
  quantity: number; unit: string; rate_paise: number; amount_paise: number;
  vendor_name: string | null; vendor_reference: string | null; incurred_on: string | null; is_late: boolean;
  is_auto_rated: boolean; override_reason: string | null; rate_source: string | null;
  vendor_code: string | null; vendor_category: string | null;
  vendor_rate_cost_code: string | null; vendor_rate_basis: string | null;
}
export interface GrossProfit {
  revenue_paise: number; cost_paise: number; gross_profit_paise: number; gp_pct: number | null;
  sources: { sell_lines: number; sell_auto_rated: number; buy_lines: number; buy_auto_rated: number; rate_sources: string[] };
}
export interface LrRating {
  lr_number: string; status: string;
  sell_visible: boolean; cost_visible: boolean; cost_permissions: string[];
  charge_lines?: RatingChargeLine[];
  cost_lines?: RatingCostLine[];
  gross_profit?: GrossProfit;
}

export const getRating = (lrId: string) => apiGet<LrRating>(`/com/lrs/${lrId}/rating`);
