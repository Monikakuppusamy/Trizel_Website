/**
 * TRZ-CUS · the customer screen's only data path.
 *
 * A LANE-LOCAL FILE ON PURPOSE. `src/admin/api.ts` is shared by five screens and three lanes were
 * editing it in the same wave; the customer screen's calls live here so the merge surface is one
 * import line in App.tsx rather than a hundred lines in the middle of a shared file. It reuses that
 * file's session — `signIn` puts the token there — rather than holding a second one, because two
 * token stores in one tab is two answers to "who is signed in".
 *
 * Every call goes to the demo API on 8802 (nerv/SESSIONS.md wave-8 port allocation) through Vite's
 * proxy, as a real authenticated session with RLS in force. No mock, no fixture layer.
 */
import { ApiError, authedFetch } from './api';

/* ── shapes ───────────────────────────────────────────────────────────── */

export interface CustomerRow {
  customer_id: string;
  customer_code: string;
  customer_name: string;
  customer_status: 'active' | 'inactive' | 'pending' | 'suspended';
  legal_name: string | null;
  gstin: string | null;
  pan: string | null;
  state_of_supply: string | null;
  state_code: string | null;
  registration_type: string | null;
  invoice_format: string | null;
  billing_city: string | null;
  primary_contact_name: string | null;
  primary_contact_email: string | null;
  has_tax_identity: boolean;
  /** Whether a TAX INVOICE can be issued at all: dom070's rule, on the list instead of at the till. */
  invoiceable: boolean;
  contacts: number;
  shipments: number;
  created_at: string;
}

export interface CustomerList {
  account_id: string;
  search: string | null;
  status: string | null;
  can_manage: boolean;
  count: number;
  statuses: Array<{ status: string; count: number }>;
  customers: CustomerRow[];
}

export interface TaxIdentity {
  legal_name: string | null;
  gstin: string | null;
  pan: string | null;
  billing_address: string;
  billing_city: string | null;
  billing_pin: string | null;
  state_of_supply: string;
  /** GENERATED from state_of_supply by the database. Never typed, here or anywhere. */
  state_code: string | null;
  registration_type: string;
  invoice_format: string;
  last_modified: string;
}

export interface Dependents {
  shipments: number; invoices: number; credit_notes: number; bookings: number; provisions: number;
  would_cascade: { tax_identity: number; contacts: number; rate_cards: number; notification_configs: number; spend_authorisations: number };
}

export interface CustomerDetail {
  can_manage: boolean;
  customer: {
    customer_id: string; customer_code: string; customer_name: string;
    customer_status: string; customer_account_id: string;
    primary_contact_name: string | null; primary_contact_email: string | null; primary_contact_phone: string | null;
    created_at: string; updated_at: string;
  };
  tax_identity: TaxIdentity | null;
  invoiceable: boolean;
  not_invoiceable_because: string | null;
  contacts: Array<{ id: string; kind: string; name: string; email: string | null; phone: string | null; is_default: boolean; is_active: boolean }>;
  /** null when this seat holds customers.view and not customers.manage (dom114): the counts were
   *  NOT asked for, which is a different answer from "nothing stands against erasing this". */
  dependents: Dependents | null;
  erasable: false;
  /** The rule always. The counts clause only for a seat holding customers.manage. */
  erasure_refusal: string;
}

export interface FieldRule {
  constraint_name: string; relation: string; field: string; message: string; example: string | null;
}

export interface CustomerReference {
  /** From packages/domain/src/gstStateCodes.ts — the same list the invoice renderer resolves a
   *  place-of-supply code from, and asserted to agree with public.gst_state_code entry by entry. */
  states: Array<{ name: string; code: string }>;
  registration_types: string[];
  invoice_formats: string[];
  statuses: string[];
  field_rules: FieldRule[];
}

/**
 * A refusal the screen can act on. `field` is the input to attach the message to; it is null when
 * the refusal is about the record rather than one box, and then the message goes to the top.
 * Nothing here decides WHETHER a value is acceptable — the database did that, and this carries its
 * answer.
 */
export class CustomerError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly field: string | null,
    readonly example: string | null,
    readonly constraintName: string | null,
    readonly hint: string | null,
    readonly detail: string | null,
    readonly payload: any,
  ) { super(message); this.name = 'CustomerError'; }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await authedFetch(path, init);
  if (!r.ok) {
    const b = await r.json().catch(() => ({} as any));
    throw new CustomerError(
      b.message ?? `The server could not load ${path}.`, r.status,
      b.field ?? null, b.example ?? null, b.constraint ?? null, b.hint ?? null, b.detail ?? null, b);
  }
  return r.json() as Promise<T>;
}

/* ── calls ────────────────────────────────────────────────────────────── */

export const getCustomerReference = () => call<CustomerReference>('/cus/reference');

export const getCustomers = (q?: string, status?: string) => {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  if (status) p.set('status', status);
  return call<CustomerList>(`/cus/customers${p.toString() ? `?${p}` : ''}`);
};

export const getCustomer = (id: string) => call<CustomerDetail>(`/cus/customers/${id}`);

// `| undefined` on every optional, not just `?`. The form passes `draft.x || undefined` to mean
// "leave this out", and the body goes through JSON.stringify, which DROPS a key whose value is
// undefined - so `{customer_code: undefined}` and `{}` are the same two bytes on the wire and the
// distinction exactOptionalPropertyTypes draws does not exist at this boundary. Declaring it is
// accurate rather than lax; the flag keeps its teeth everywhere it means something.
export const createCustomer = (b: {
  customer_code?: string | undefined; customer_name: string;
  primary_contact_name?: string | undefined; primary_contact_email?: string | undefined;
  primary_contact_phone?: string | undefined;
  tax_identity?: Partial<TaxIdentity> | undefined;
}) => call<CustomerDetail>('/cus/customers', { method: 'POST', body: JSON.stringify(b) });

export const updateCustomer = (id: string, patch: Record<string, unknown>) =>
  call<CustomerDetail>(`/cus/customers/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const setCustomerStatus = (customerId: string, status: string) =>
  call<{ customer_id: string; from: string; to: string; kept: Dependents }>(
    '/cus/customers/status', { method: 'POST', body: JSON.stringify({ customer_id: customerId, status }) });

/**
 * ALWAYS THROWS. There is no hard delete; the server answers 409 with what stands in the way and
 * what to do instead, and this surfaces that as an error the screen shows rather than pretending
 * the button does something. It is called on purpose so the refusal is the product's own answer and
 * not a sentence this file made up.
 */
export const attemptDelete = (id: string) =>
  call<never>(`/cus/customers/${id}`, { method: 'DELETE' });
