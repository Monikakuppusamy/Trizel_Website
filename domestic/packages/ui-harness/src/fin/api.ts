/**
 * The finance desk's only data path: the demo API on 8794, called as a real authenticated session
 * with RLS in force server-side. Vite proxies /auth, /fin and /cfg to it, so this file has no base
 * URL and no mock anywhere.
 *
 * DEMO ONLY: sign-in is field_personas username + secret (Supabase Auth replaces it on landing,
 * T-1602). The token lives in memory for the tab's lifetime, never in localStorage.
 *
 * The types below are not invented. Each was read off the running API against the clean-room
 * database and matches what the route actually returns — a hand-written interface that has drifted
 * from its server is the same defect as a stale count in a report.
 */
// The auth client (tokens, refresh, sign-out) is shared by all five desk surfaces: ../shell/session.ts.
// These names are re-exported so no screen import changes.
import { ApiError, authedFetch } from '../shell/session';
export { ApiError, authedFetch, authHeaders, signIn, signOut, currentSession, onSessionExpired } from '../shell/session';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await authedFetch(path, init);
  if (!r.ok) {
    const body = await r.json().catch(() => ({} as any));
    // The server's sentence, not ours. Every refusal in this chain — FN001..FN012, the persona gate,
    // the permission check — arrives already phrased for an operator, and rewording it here would
    // put a second vocabulary in front of the same rule.
    throw new ApiError(body.message ?? `The server could not load ${path}.`, r.status);
  }
  return r.json() as Promise<T>;
}

/* ── invoices ────────────────────────────────────────────────────────── */

export type InvoiceStatus = 'draft' | 'issued' | 'cancelled';
export type GstType = 'igst' | 'cgst_sgst';

export interface InvoiceRow {
  id: string;
  kind: 'individual' | 'consolidated';
  status: InvoiceStatus;
  invoice_number: string | null;
  financial_year: string | null;
  invoice_date: string | null;
  billing_customer_id: string;
  customer_name: string;
  customer_code: string;
  period_start: string | null;
  period_end: string | null;
  origin_state: string | null;
  destination_state: string | null;
  place_of_supply: string | null;
  gst_type: GstType;
  po_reference: string | null;
  taxable_paise: number;
  disbursement_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_tax_paise: number;
  grand_total_paise: number;
  issued_at: string | null;
  created_at: string;
  lr_count: number;
}

export interface PrintLine {
  line_no: number;
  lr_number: string;
  charge_code: string;
  description: string;
  sac_code: string | null;
  quantity: number | null;
  unit: string | null;
  rate_paise: number | null;
  taxable_paise: number;
  is_disbursement: boolean;
  gst_rate_pct: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  line_total_paise: number;
  display: Record<string, string>;
}

export interface PrintModel {
  schema: string;
  invoice: {
    id: string; number: string | null; kind: string; status: InvoiceStatus; date: string | null;
    financial_year: string | null; period: { start: string; end: string } | null; currency: string;
    gst_type: GstType; origin_state: string | null; destination_state: string | null;
    place_of_supply: { name: string; code: string | null };
    /** ASM-08: IRN-ready, not IRN-issued. No GSP is integrated, and the screen says so. */
    irn: { value: string | null; status: string; label: string; gsp: string };
    po_reference: string | null; spend_authorisation_id: string | null;
    issued_at: string | null; total_in_words: string | null;
  };
  supplier: Record<string, string | null>;
  recipient: Record<string, string | null>;
  shipments: Array<Record<string, unknown>>;
  lines: PrintLine[];
  tax_summary: Array<Record<string, unknown>>;
  totals: {
    taxable_paise: number; disbursement_paise: number; cgst_paise: number; sgst_paise: number;
    igst_paise: number; total_tax_paise: number; grand_total_paise: number;
    display: Record<string, string>; in_words: string;
  };
  assumptions: unknown;
  /** Open questions the generator could not settle. Shown, never swallowed. */
  warnings: string[];
}

export const listInvoices = (f: { customer?: string; status?: string } = {}) => {
  const q = new URLSearchParams();
  if (f.customer) q.set('customer', f.customer);
  if (f.status) q.set('status', f.status);
  const s = q.toString();
  return call<{ invoices: InvoiceRow[] }>(`/fin/invoices${s ? `?${s}` : ''}`).then((r) => r.invoices);
};

export const printModel = (id: string) => call<PrintModel>(`/fin/invoices/${id}/print-model`);

/* ── the stored tax-invoice document · spec/finance-desk-invoice-document.md ──
 * AC1-AC3: the print model above is a live recomputation, never the actual stored bytes a
 * customer would receive. These two functions are the chain that already exists in
 * packages/demo-api/routes/doc.ts — no backend change, the gap was that the finance UI never
 * called it.
 */
export interface StoredDocumentMeta {
  id: string;
  kind: string;
  content_type: string;
  byte_size: number;
  document_number: string | null;
  source_invoice_id: string | null;
  withdrawn_at: string | null;
}
/** Every document held against one LR (GET /doc/lr/:lrId/documents — metadata only). */
export const documentsForLr = (lrId: string) =>
  call<{ count: number; documents: StoredDocumentMeta[] }>(`/doc/lr/${lrId}/documents`)
    .then((r) => r.documents);

/**
 * Fetches the stored bytes and opens them in a new tab. Not a bare `<a href>`: the file route
 * (GET /doc/documents/:id/file) needs the bearer token the same way every other call in this
 * file does, and a plain navigation would not carry it — this session's token lives in memory
 * only (see the file header), never a cookie a simple link could ride on.
 */
export async function openStoredDocument(documentId: string): Promise<void> {
  const r = await authedFetch(`/doc/documents/${documentId}/file`);
  if (!r.ok) throw new ApiError('Could not open the stored document.', r.status);
  const blob = await r.blob();
  window.open(URL.createObjectURL(blob), '_blank');
}

export const raiseIndividual = (lrId: string) =>
  call<{ invoice: InvoiceRow }>('/fin/invoices', {
    method: 'POST', body: JSON.stringify({ kind: 'individual', lr_id: lrId }),
  }).then((r) => r.invoice);

export const raiseConsolidated = (b: {
  customer_id: string; period_start: string; period_end: string;
  origin_state?: string; destination_state?: string;
}) =>
  call<{ invoice: InvoiceRow }>('/fin/invoices', {
    method: 'POST', body: JSON.stringify({ kind: 'consolidated', ...b }),
  }).then((r) => r.invoice);

/**
 * The raise-invoice picker. GET /fin/billable-lrs lists the LRs `generateIndividual` would accept right
 * now (same eligibility rules, tenant taken from the session), so nobody has to type a database id.
 */
export interface BillableLr {
  id: string; lr_number: string; status: string; customer_id: string; customer_name: string; customer_code: string;
  consignee_name: string | null; origin_state: string; destination_state: string; delivered_on: string | null;
}
export const billableLrs = (text = '', customerId?: string) => {
  const q = new URLSearchParams();
  if (text.trim()) q.set('q', text.trim());
  if (customerId) q.set('customer', customerId);
  const s = q.toString();
  return call<{ lrs: BillableLr[]; withheld: number; examined: number; more: boolean; scan_truncated: boolean; limit: number }>(`/fin/billable-lrs${s ? `?${s}` : ''}`);
};

/** The customers this account bills, from the same reference list the ops desk uses (id is the customer relationship id). */
export interface CustomerOption { id: string; customer_name: string; customer_code: string }
export const billingCustomers = () =>
  call<{ customers: CustomerOption[] }>('/ops/reference').then((r) => r.customers);

export interface IssueResult {
  invoice: InvoiceRow & { invoice_number: string };
  drawdown?: { balance_after_paise: number; status_after: string } | null;
}
export const issueInvoice = (id: string, invoiceDate?: string) =>
  call<IssueResult>(`/fin/invoices/${id}/issue`, {
    method: 'POST', body: JSON.stringify(invoiceDate ? { invoice_date: invoiceDate } : {}),
  });

/**
 * AT-FIN-017 · discard a DRAFT. Only a draft: the server refuses an issued one with the sentence
 * migration dom017's trigger raises, and this client does not pre-empt that refusal — the screen
 * hides the control on an issued invoice because the act is meaningless there, not because it is
 * guarding a rule it has copied.
 */
export const cancelDraftInvoice = (id: string, reason: string) =>
  call<{ invoice: InvoiceRow }>(`/fin/invoices/${id}/cancel`, {
    method: 'POST', body: JSON.stringify({ reason }),
  }).then((r) => r.invoice);

/* ── the AR register · ADR-015 §4 ────────────────────────────────────── */

/**
 * `submission_state` is the act an operator performed. `submission_status` is COMPUTED from the
 * receipts and the credit notes by public.provision_submission_status(). There is no setStatus, in
 * the service or in the schema, so this screen offers no control that would write one: PAID and
 * CREDITED are conclusions, and a button that sets them is how a tracker becomes fiction.
 */
export type SubmissionStatus = 'PENDING' | 'SUBMITTED' | 'COURIERED' | 'PAID' | 'CREDITED' | 'CANCELLED';
export type AgeingBucket = '0-30' | '31-60' | '61-90' | '90+';

export interface ProvisionRow {
  customer_invoice_id: string;
  invoice_number: string | null;
  invoice_date: string;
  invoice_kind: string;
  invoice_status: InvoiceStatus;
  customer_id: string;
  customer_code: string;
  customer_name: string;
  lr_count: number;
  lr_numbers: string[];
  grand_total_paise: number;
  taxable_paise: number;
  total_tax_paise: number;
  disbursement_paise: number;
  credited_paise: number;
  paid_paise: number;
  outstanding_paise: number;
  submission_state: string;
  submission_status: SubmissionStatus;
  submission_date: string | null;
  submission_reference: string | null;
  courier_date: string | null;
  courier_vendor: string | null;
  courier_reference: string | null;
  payment_date: string | null;
  credit_days: number | null;
  due_date: string | null;
  notes: string | null;
  days_outstanding: number | null;
  days_overdue: number | null;
  /** Computed by public.ar_ageing_bucket(). Rendered, never recomputed here — ADR-015 §4. */
  ageing_bucket: AgeingBucket | null;
  receipt_count: number;
  last_receipt_date: string | null;
  credit_note_count: number;
  spend_authorisation_id: string | null;
  po_reference: string | null;
  po_status: string | null;
  po_authorised_paise: number | null;
  po_consumed_paise: number | null;
  po_remaining_paise: number | null;
  po_drawn_by_this_invoice_paise: number | null;
  issued_at: string | null;
}

export interface ProvisionSummary {
  totals: { invoice_count: number; outstanding_paise: number };
  ageing: Array<{ ageing_bucket: AgeingBucket; invoice_count: number; outstanding_paise: number; invoiced_paise: number }>;
  by_status: Array<{ submission_status: SubmissionStatus; invoice_count: number; invoiced_paise: number; outstanding_paise: number }>;
  spend_authorisations: Array<Record<string, unknown>>;
}

export interface ProvisionFilters {
  customer?: string; status?: string; ageing?: string; outstanding?: string; from?: string; to?: string;
}

export const listProvision = (f: ProvisionFilters = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) q.set(k, v);
  const s = q.toString();
  return call<{ count: number; entries: ProvisionRow[] }>(`/fin/provision${s ? `?${s}` : ''}`);
};

export const provisionSummary = (f: ProvisionFilters = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) q.set(k, v);
  const s = q.toString();
  return call<ProvisionSummary>(`/fin/provision/summary${s ? `?${s}` : ''}`);
};

export interface ReceiptRow {
  id: string;
  /** 'receipt' or 'reversal'. A bounced cheque is a second row, never an edit of the first. */
  direction: 'receipt' | 'reversal';
  amount_paise: number; method: string;
  receipt_date: string; reference: string | null; remarks: string | null; created_at: string;
}
export const listReceipts = (invoiceId: string) =>
  call<{ receipts: ReceiptRow[] }>(`/fin/provision/${invoiceId}/receipts`).then((r) => r.receipts);

const post = <T,>(path: string, body: unknown) =>
  call<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) });

export const markSubmitted = (id: string, b: { submission_date?: string; reference?: string; notes?: string }) =>
  post<unknown>(`/fin/provision/${id}/submit`, b);
export const markCouriered = (id: string, b: { courier_date?: string; vendor?: string; reference?: string; notes?: string }) =>
  post<unknown>(`/fin/provision/${id}/courier`, b);
export const recordReceipt = (id: string, b: { amount_paise: number; method: string; receipt_date?: string; reference?: string; remarks?: string }) =>
  post<unknown>(`/fin/provision/${id}/receipt`, b);
/** A bounced cheque is a row, never an edit of the receipt it reverses (ADR-015 §4). */
export const reverseReceipt = (id: string, b: { amount_paise: number; method: string; receipt_date?: string; reference?: string; remarks?: string }) =>
  post<unknown>(`/fin/provision/${id}/reverse-receipt`, b);

/* ── credit notes · ADR-015 §2 ───────────────────────────────────────── */

export interface CreditNoteRow {
  id: string;
  credit_note_number: string | null;
  credit_note_date: string | null;
  status: 'draft' | 'issued' | 'cancelled';
  scope: 'full' | 'partial';
  reason_code: string;
  grand_total_paise: number;
  total_tax_paise: number;
  taxable_paise: number;
  customer_invoice_id: string;
  against_invoice_number: string;
  billing_customer_id: string;
  customer_code: string;
  customer_name: string;
  drawdown_reversed_paise: number | null;
  po_reference: string | null;
  documents_withdrawn: number;
  issued_at: string | null;
  created_at: string;
}

export interface CreditableLine {
  invoice_line_id: string;
  house_record_id: string | null;
  line_no: number;
  charge_code: string;
  description: string;
  sac_code: string | null;
  quantity: number | null;
  unit: string | null;
  is_disbursement: boolean;
  gst_rate_pct: number;
  invoiced_paise: number;
  credited_paise: number;
  /** The cap FN009 enforces per line. The form below cannot be made to exceed it. */
  remaining_paise: number;
}
export interface Creditable {
  invoice: {
    id: string; invoice_number: string; status: InvoiceStatus;
    grand_total_paise: number;
    credited_paise: number;
    /** The cumulative cap FN008 enforces across every credit note against this invoice. */
    remaining_paise: number;
  };
  lines: CreditableLine[];
}

export const listCreditNotes = (f: { customer?: string; invoice?: string; status?: string } = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) q.set(k, v);
  const s = q.toString();
  return call<{ count: number; credit_notes: CreditNoteRow[] }>(`/fin/credit-notes${s ? `?${s}` : ''}`);
};

export const creditableFor = (invoiceId: string) =>
  call<Creditable>(`/fin/invoices/${invoiceId}/creditable`);

export const raiseCreditNote = (b: {
  invoice_id: string; scope: 'full' | 'partial'; reason_code: string; reason?: string;
  lines?: Array<{ invoice_line_id: string; taxable_paise: number }>;
}) => call<{ credit_note: CreditNoteRow }>('/fin/credit-notes', { method: 'POST', body: JSON.stringify(b) });

export const issueCreditNote = (id: string, date?: string) =>
  post<{ credit_note: CreditNoteRow }>(`/fin/credit-notes/${id}/issue`, date ? { credit_note_date: date } : {});

/* ── the supplier's identity · ONBOARDING §3, docs/14 ASM-11 ─────────── */

export interface SupplierIdentity {
  legal_name: string | null; gstin: string | null; pan: string | null; cin: string | null;
  address: string | null; city: string | null; state: string | null; pin: string | null;
  is_configured: boolean;
  /** True while the GSTIN/PAN/CIN on every generated document are invented. */
  is_placeholder: boolean;
  identifiers_verified?: boolean;
  show_placeholder_banner?: boolean;
  swap_point: string | null;
}
export const supplierIdentity = () => call<SupplierIdentity>('/cfg/supplier-identity');
