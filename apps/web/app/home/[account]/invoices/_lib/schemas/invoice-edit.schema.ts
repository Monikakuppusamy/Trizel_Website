/**
 * Phase 50 (Plan 50-03) — Zod schemas for inline invoice editing.
 *
 * Each section save action on `/invoices/[id]` validates its payload against
 * one of the schemas exported from this file. All schemas share the two
 * required fields `invoiceId` + `accountSlug` via `InvoiceRefSchema.extend`;
 * every other field is `.optional()` so the UI can submit partial updates.
 *
 * ---------------------------------------------------------------------------
 * W-02 — currency-code semantics
 * ---------------------------------------------------------------------------
 * The header schema does NOT carry a `currency` (or `currency_id`) field.
 * Currency is edited via the dedicated currency-info-card component which
 * submits `currencyCode: z.string().length(3)` (ISO 4217). The server resolves
 * that code to a `currencies.id` UUID inside `updateInvoiceHeaderAction`
 * (see `resolveCurrencyIdByCode`). This keeps DB UUIDs out of the wire
 * format and ensures unknown codes are silently skipped rather than violating
 * the `invoices.currency_id` foreign key.
 *
 * ---------------------------------------------------------------------------
 * W-06 — id contract for array-of-objects payloads
 * ---------------------------------------------------------------------------
 * For schemas that include `id` on array items (line items, containers,
 * route segments, multi-currency lines), the server interprets:
 *   - `id === undefined`  → INSERT (new row, server assigns id)
 *   - `id === <existing>` → UPDATE
 *   - `id === <unknown>`  → INSERT-with-warning (server logs and inserts)
 *   - existing rows NOT present in payload → DELETE (full-replace semantics)
 *
 * UI components should omit `id` when adding a new row; never send `null`
 * or an empty string.
 *
 * ---------------------------------------------------------------------------
 * Field names
 * ---------------------------------------------------------------------------
 * The field names below mirror the JSONB keys used by the existing detail-page
 * components and the `EnhancedExtractedData` schema in
 * `enhanced-extracted-data.schema.ts`. They use snake_case to match the
 * extracted_data payloads on the database side; the section save actions in
 * `invoice-edit-actions.ts` map them directly into the JSONB sections without
 * camel/snake conversion.
 */

import { z } from 'zod';

// ============================================================================
// SHARED PRIMITIVES
// ============================================================================

const InvoiceRefSchema = z.object({
  invoiceId: z.string().uuid(),
  accountSlug: z.string().min(1),
});

// ============================================================================
// HEADER (invoices table direct columns)
// W-02: `currencyCode` (3-letter ISO) is resolved to `currency_id` inside the
// server action. No UUID is exposed to clients.
// ============================================================================

export const UpdateInvoiceHeaderSchema = InvoiceRefSchema.extend({
  invoiceNumber: z.string().min(1).max(120).optional(),
  invoiceDate: z.string().min(1).optional(), // ISO date (YYYY-MM-DD)
  bolDate: z.string().min(1).optional(), // ISO date — relevant for freight invoices
  vendorName: z.string().min(1).max(255).optional(),
  totalAmount: z.number().min(0).optional(),
  currencyCode: z.string().length(3).optional(), // ISO 4217; resolved to currency_id
});
export type UpdateInvoiceHeaderInput = z.infer<typeof UpdateInvoiceHeaderSchema>;

// ============================================================================
// LINE ITEMS — full CRUD (D-06)
// id: omitted (undefined) for new rows; server treats `id === undefined` as
// INSERT. Matching id => UPDATE. Existing ids NOT present in payload =>
// DELETE.
// ============================================================================

const LineItemSchema = z.object({
  id: z.string().uuid().optional(), // omit for new rows
  description: z.string().min(1).max(500),
  quantity: z.number().min(0),
  rate: z.number().min(0),
  amount: z.number().min(0),
  activityCode: z.string().nullable().optional(),
  unitOfMeasurement: z.string().nullable().optional(),
  currencyCode: z.string().length(3).nullable().optional(),
});

export const UpdateInvoiceLineItemsSchema = InvoiceRefSchema.extend({
  // Full-replace semantics: client sends complete desired list.
  // Server diffs against current list to derive INSERT / UPDATE / DELETE.
  lineItems: z.array(LineItemSchema).max(500),
});
export type UpdateInvoiceLineItemsInput = z.infer<
  typeof UpdateInvoiceLineItemsSchema
>;

// ============================================================================
// TAX BREAKDOWN (extracted_data.tax_breakdown JSONB)
// Mirrors the `TaxBreakdown` shape in enhanced-extracted-data.schema.ts so
// the action can write straight back into the same key path.
// ============================================================================

export const UpdateInvoiceTaxSchema = InvoiceRefSchema.extend({
  total_before_tax: z.number().min(0).nullable().optional(),
  tax_amount: z.number().min(0).nullable().optional(),
  taxable_amount: z.number().min(0).nullable().optional(),
  non_taxable_amount: z.number().min(0).nullable().optional(),
  // Per-invoice (not per-line-item) tax rate + category for the summary.
  tax_rate: z.number().min(0).max(100).nullable().optional(),
  tax_category: z.string().max(50).nullable().optional(),
  gst_amount: z.number().min(0).nullable().optional(),
});
export type UpdateInvoiceTaxInput = z.infer<typeof UpdateInvoiceTaxSchema>;

// ============================================================================
// VOYAGE DETAILS (extracted_data.voyage_details)
// Mirrors `VoyageDetails` in enhanced-extracted-data.schema.ts. Field names
// are vessel_name / voyage_number / hawb / mawb / hbl / mbl — NOT etd / eta
// (those live on route_information / departure_date / arrival_date below).
// ============================================================================

export const UpdateInvoiceVoyageSchema = InvoiceRefSchema.extend({
  vessel_name: z.string().max(255).nullable().optional(),
  voyage_number: z.string().max(120).nullable().optional(),
  hawb: z.string().max(120).nullable().optional(),
  mawb: z.string().max(120).nullable().optional(),
  hbl: z.string().max(120).nullable().optional(),
  mbl: z.string().max(120).nullable().optional(),
});
export type UpdateInvoiceVoyageInput = z.infer<typeof UpdateInvoiceVoyageSchema>;

// ============================================================================
// CONTAINER DETAILS (extracted_data.containers[])
// W-06: id omitted (undefined) => INSERT. Same semantics as line items.
// Mirrors `ContainerDetail` in enhanced-extracted-data.schema.ts.
// ============================================================================

const ContainerSchema = z.object({
  id: z.string().optional(), // client-side row id; omit for new rows
  container_number: z.string().max(40).nullable().optional(),
  seal_number: z.string().max(40).nullable().optional(),
  container_type: z.string().max(20).nullable().optional(),
  container_size: z.string().max(20).nullable().optional(),
});
export const UpdateInvoiceContainerSchema = InvoiceRefSchema.extend({
  containers: z.array(ContainerSchema).max(200),
});
export type UpdateInvoiceContainerInput = z.infer<
  typeof UpdateInvoiceContainerSchema
>;

// ============================================================================
// PURCHASE ORDERS (extracted_data.purchase_orders[])
// Full-replace semantics on the array (same as containers / line items).
// Each PO is a free-text reference string from the invoice (or manually
// added by the user); we trim and dedupe at the action boundary.
// ============================================================================

export const UpdateInvoicePurchaseOrdersSchema = InvoiceRefSchema.extend({
  purchase_orders: z.array(z.string().trim().min(1).max(120)).max(200),
});
export type UpdateInvoicePurchaseOrdersInput = z.infer<
  typeof UpdateInvoicePurchaseOrdersSchema
>;

// ============================================================================
// EXCHANGE RATE (extracted_data multi-currency / line_items[].currency_code,
// exchange_rate, exchange_rate_formula). This section captures the
// per-invoice base-currency conversion meta — the line-level details are
// edited via UpdateInvoiceMultiCurrencySchema below.
// ============================================================================

export const UpdateInvoiceExchangeSchema = InvoiceRefSchema.extend({
  source_currency: z.string().length(3).optional(),
  target_currency: z.string().length(3).optional(),
  exchange_rate: z.number().min(0).optional(),
  exchange_rate_formula: z.string().max(255).nullable().optional(),
  conversion_date: z.string().optional(),
});
export type UpdateInvoiceExchangeInput = z.infer<
  typeof UpdateInvoiceExchangeSchema
>;

// ============================================================================
// ROUTE TIMELINE (extracted_data.route_information)
// Mirrors `RouteInformation` in enhanced-extracted-data.schema.ts.
// ============================================================================

export const UpdateInvoiceRouteSchema = InvoiceRefSchema.extend({
  origin_port: z.string().max(255).nullable().optional(),
  origin_location_code: z.string().max(20).nullable().optional(),
  destination_port: z.string().max(255).nullable().optional(),
  destination_location_code: z.string().max(20).nullable().optional(),
  departure_date: z.string().nullable().optional(),
  arrival_date: z.string().nullable().optional(),
  service_scope: z.string().max(50).nullable().optional(),
});
export type UpdateInvoiceRouteInput = z.infer<typeof UpdateInvoiceRouteSchema>;

// ============================================================================
// MULTI-CURRENCY LINE ITEMS (extracted_data.line_items[] enhanced fields)
// W-06: id omitted (undefined) => INSERT. Same semantics as line items.
// Mirrors `CurrencyLineItem` in enhanced-extracted-data.schema.ts.
// ============================================================================

// Plan 50-17: per-row schema mirrors the canonical CurrencyLineItem
// (enhanced-extracted-data.schema.ts) end-to-end. The action body in
// `updateInvoiceMultiCurrencyAction` writes these rows into
// `extracted_data.line_items` (the JSONB key the UI reads from); preserving
// every enhanced field here means the round-trip from edit form -> save ->
// re-read does not silently drop currency_code / exchange_rate /
// exchange_rate_formula / original_amount / converted_amount. The `id`
// roundtrip mirrors Plan 50-13's relational/JSONB parity.
const MultiCurrencyLineSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  description: z.string().min(1).max(500),
  quantity: z.number().min(0),
  rate: z.number().min(0),
  amount: z.number().min(0),
  currency_code: z.string().length(3),
  original_amount: z.number().min(0).nullable().optional(),
  converted_amount: z.number().min(0).nullable().optional(),
  exchange_rate: z.number().min(0).nullable().optional(),
  exchange_rate_formula: z.string().max(255).nullable().optional(),
});
export const UpdateInvoiceMultiCurrencySchema = InvoiceRefSchema.extend({
  lines: z.array(MultiCurrencyLineSchema).max(500),
});
export type UpdateInvoiceMultiCurrencyInput = z.infer<
  typeof UpdateInvoiceMultiCurrencySchema
>;
