/**
 * The customer portal's only data path: the demo API on 8791, called as a real authenticated
 * CUSTOMER session (RLS in force server-side). Vite proxies /auth and /portal to it, so this file
 * has no base URL and no mock anywhere.
 *
 * Every shape below comes from public.portal_* — the customer-safe projection (ADR-007, ADR-012).
 * There is no field here for a cost, a buy rate, a vendor or a gross profit, because there is no
 * such column in anything the server route selects from. That is the whole point of the lane, and
 * it is asserted in migrations/tests/portal_projection.test.sql, not merely intended here.
 *
 * DEMO ONLY: sign-in is field_personas username + secret. DEC-19 puts web users (ops, accounts,
 * management, customer portal) on Makerkit email + MFA on landing; that swap replaces this file's
 * signIn and nothing else. The token lives in memory for the tab's lifetime, never in localStorage.
 */
// The auth client (tokens, refresh, sign-out) is shared by all five desk surfaces: ../shell/session.ts.
// These names are re-exported so no screen import changes.
import { ApiError, authedFetch } from '../shell/session';
export { ApiError, authedFetch, authHeaders, signIn, signOut, currentSession, onSessionExpired } from '../shell/session';

async function apiGet<T>(path: string): Promise<T> {
  const r = await authedFetch(path);
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new ApiError((body as any).message ?? 'We could not load that just now.', r.status);
  }
  return r.json() as Promise<T>;
}

/* ── shapes ──────────────────────────────────────────────────────────────── */

export interface Carrier {
  customer_relationship_id: string; lsp_account_id: string; customer_account_id: string;
  customer_code: string; customer_name: string; carrier_name: string;
}
export interface Me {
  name: string; persona: string; carriers: Carrier[];
  counts: { active: number; total: number; open_requests: number };
}
export interface Shipment {
  id: string; lr_number: string; lr_date: string | null; status: string; status_label: string; is_active: boolean;
  mode: string; payment_mode: string | null;
  origin_code: string | null; origin: string | null; destination_code: string | null; destination: string | null;
  consignor_name: string | null; consignee_name: string | null; consignee_address: string | null; commodity: string | null;
  pieces: number | null; declared_weight_kg: number | null; actual_weight_kg: number | null; chargeable_weight_kg: number | null;
  flight_number: string | null; mawb_number: string | null;
  etd: string | null; atd: string | null; eta: string | null; ata: string | null;
  pickup_date: string | null; picked_up_at: string | null;
  delivered_at: string | null; recipient_name: string | null; pod_received_at: string | null;
  booking_id: string | null; po_number: string | null;
  last_event_type: string | null; last_event_at: string | null; projected_at: string;
  steps_done: number; steps_total: number; current_step: string | null; next_step: string | null; documents_ready: number;
}
export interface Step { sequence: number; step: string; label: string; occurred_at: string | null; is_done: boolean }
export interface PortalDocument {
  id: string; kind: 'lr' | 'mawb' | 'tax_invoice' | 'pod'; title: string;
  available: boolean; unavailable_reason: string | null;
  content_type: string | null; byte_size: number | null; issued_at: string | null;
}
export interface BookingRef { customer_invoice_number: string | null; e_way_bill_number: string | null; part_numbers: string[]; quantities: number[] }
export interface BookingRequest {
  id: string; reference: string; status: string; status_label: string; submitted_at: string;
  mode: string | null; payment_mode: string | null; origin_code: string | null; destination_code: string | null;
  consignor_name: string | null; consignee_name: string | null; pieces: number | null; declared_weight_kg: number | null;
  commodity: string | null; pickup_date: string | null; po_number: string | null; refs: BookingRef[];
  decline_reason: string | null; converted_lr_number: string | null; converted_portal_shipment_id: string | null;
  source_booking_id: string;
}
export interface Reference {
  name: string; carriers: Carrier[];
  airports: Array<{ id: string; location_code: string; city_name: string | null; state_province: string | null }>;
  modes: Array<{ value: string; label: string }>;
  payment_modes: Array<{ value: string; label: string }>;
}

export const getMe = () => apiGet<Me>('/portal/me');
export const getReference = () => apiGet<Reference>('/portal/reference');
export const getShipments = (scope: string, q: string) =>
  apiGet<{ count: number; shipments: Shipment[] }>(
    `/portal/shipments?scope=${scope}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
export const getShipment = (id: string) =>
  apiGet<{ shipment: Shipment; steps: Step[]; documents: PortalDocument[]; request: BookingRequest | null }>(`/portal/shipments/${id}`);
export const getRequests = () => apiGet<{ count: number; requests: BookingRequest[] }>('/portal/bookings');

/** The document link. The server refuses anything the caller's own projection does not contain. */
export const documentHref = (id: string) => `/portal/documents/${id}/file`;

/* ── the customer's own money · ADR-015 §5 ───────────────────────────────
 * Only sell-side, and only issued. Every paise here is a number the carrier has already printed and
 * sent to this customer on a tax invoice — so there is no disclosure; the customer holds the paper.
 * What the portal adds is the arithmetic the customer currently does by hand.
 *
 * There is no cost, no buy rate, no vendor, no margin and no gross profit in these shapes, and that
 * is not because they are filtered out here: those columns do not exist in portal_invoices,
 * portal_credit_notes or portal_spend_authorisations. A `_paise` column added to the wrong portal
 * relation fails pgTAP ST-01c on the day it appears.
 */

export interface PortalInvoice {
  customer_invoice_id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string | null;
  invoice_total_paise: number;
  credited_paise: number;
  /** Paid, outstanding, due and ageing are null for an invoice of a carrier that keeps receivables in its own system. */
  paid_paise: number | null;
  outstanding_paise: number | null;
  /** false: this carrier keeps receivables elsewhere (the server has already withheld the figures above). */
  receivables?: boolean;
  /** From public.ar_ageing_bucket() — the same definition the carrier's own register reads. */
  ageing_bucket: string | null;
  lr_numbers: string[] | null;
  po_reference: string | null;
}

export interface PortalCreditNote {
  credit_note_id: string;
  credit_note_number: string;
  credit_note_date: string;
  against_invoice_number: string | null;
  credit_total_paise: number;
  scope: string | null;
  reason_code: string | null;
  /** false: this credit note belongs to a carrier that keeps receivables elsewhere (the "Credited back" tile leaves it out). */
  receivables?: boolean;
}

export interface PortalSpendAuthorisation {
  po_number: string;
  status: string;
  authorised_paise: number;
  consumed_paise: number;
  remaining_paise: number;
  effective_date: string | null;
  expiry_date: string | null;
}

export interface PortalFinance {
  totals: {
    invoiced_paise: number; credited_paise: number; paid_paise: number;
    outstanding_paise: number; invoice_count: number; open_invoice_count: number;
  };
  ageing: Array<{ ageing_bucket: string; invoice_count: number; outstanding_paise: number }>;
  invoices: PortalInvoice[];
  credit_notes: PortalCreditNote[];
  spend_authorisations: PortalSpendAuthorisation[];
  /**
   * Does ANY of this customer's carriers keep receivables in Trizel? false when every one of them keeps them elsewhere
   * (Broekman: CargoWise One), and the screen then shows no balance at all. Resolved server-side, one boolean per carrier.
   */
  receivables: boolean;
  carriers: Array<{ customer_relationship_id: string; carrier_name: string; receivables: boolean }>;
}

export const getFinance = () => apiGet<PortalFinance>('/portal/finance');

/** Open a document in a new tab, carrying the session's bearer token (the harness has no cookie). */
export async function openDocument(doc: PortalDocument) {
  const r = await authedFetch(documentHref(doc.id));
  if (!r.ok) throw new ApiError('That document is not available yet.', r.status);
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Submit one booking request. operation_id is minted here and is the idempotency key: a double
 * click or a retried request returns the original request and raises nothing new (migration 035).
 */
export async function submitBooking(payload: Record<string, unknown>): Promise<{ request: BookingRequest & { replayed?: boolean }; carrier: string }> {
  const r = await authedFetch('/portal/bookings', {
    method: 'POST',
    body: JSON.stringify({ operation_id: crypto.randomUUID(), payload }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((body as any).message ?? 'We could not send that request.', r.status);
  return body;
}
