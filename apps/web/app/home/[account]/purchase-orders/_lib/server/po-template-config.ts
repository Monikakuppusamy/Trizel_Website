import 'server-only';

/**
 * Single source of truth for the 14 input columns of the Multi-PO upload template
 * (milestone v1.10 TRZ-13).
 *
 * Downstream consumers (all read from this file — no column drift possible):
 *   - Phase 34: XLSX template generator (reads PO_TEMPLATE_COLUMNS + PO_TEMPLATE_CALCULATED_COLUMNS)
 *   - Phase 37: raw-cell parser extract step (reads PO_TEMPLATE_COLUMNS for col-index → key mapping)
 *   - Phase 38: row validator (reads PO_TEMPLATE_COLUMNS for required + type dispatch, REQUIRED_KEYS for presence checks)
 *   - Phase 39: header/line-item grouper (reads PO_HEADER_KEYS + LINE_ITEM_KEYS)
 *   - Phase 40: review grid (reads PO_TEMPLATE_COLUMNS[].header for column labels)
 *   - Phase 41: confirmPoUpload save action (reads PoTemplateRow type; remaps store_no → store_number at the DB boundary)
 *
 * Intentionally excludes Col O "Total" — it is a calculated column (see
 * PO_TEMPLATE_CALCULATED_COLUMNS below). The parse/validate/group pipeline
 * (Phases 37–39) never touches the Total column.
 */

export interface PoTemplateColumn {
  key: string;
  header: string;
  required: boolean;
  scope: 'po' | 'line';
  type: 'date' | 'number' | 'text';
}

// Col O 'Total' is calculated — excluded from this array (see PO_TEMPLATE_CALCULATED_COLUMNS below).
export const PO_TEMPLATE_COLUMNS = [
  { key: 'po_number',        header: 'PO Number *',      required: true,  scope: 'po',   type: 'text' },
  { key: 'revision',         header: 'Revision',         required: false, scope: 'po',   type: 'text' },
  { key: 'order_date',       header: 'Order Date *',     required: true,  scope: 'po',   type: 'date' },
  { key: 'store_name',       header: 'Store Name *',     required: true,  scope: 'po',   type: 'text' },
  { key: 'store_no',         header: 'Store No *',       required: true,  scope: 'po',   type: 'text' },
  { key: 'country',          header: 'Country *',        required: true,  scope: 'po',   type: 'text' },
  { key: 'currency',         header: 'Currency *',       required: true,  scope: 'po',   type: 'text' },
  { key: 'supplier',         header: 'Supplier *',       required: true,  scope: 'po',   type: 'text' },
  { key: 'item_no',          header: 'Item No *',        required: true,  scope: 'line', type: 'text' },
  { key: 'supplier_item_no', header: 'Supplier Item No', required: false, scope: 'line', type: 'text' },
  { key: 'description',      header: 'Description *',    required: true,  scope: 'line', type: 'text' },
  { key: 'qty',              header: 'Qty *',            required: true,  scope: 'line', type: 'number' },
  { key: 'unit_price',       header: 'Unit Price *',     required: true,  scope: 'line', type: 'number' },
  { key: 'pick_warehouse',   header: 'Pick Warehouse',   required: false, scope: 'line', type: 'text' },
] as const satisfies readonly PoTemplateColumn[];

/**
 * Calculated Total column (Col O) — a single sibling const, deliberately NOT part of
 * PO_TEMPLATE_COLUMNS so the "exactly 14 input columns" invariant stays verbatim.
 *
 * Only Phase 34's XLSX generator reads this array (to write the formula + grey fill
 * into Col O of the template). The parser/validator/grouper pipeline in Phases 37–39
 * intentionally ignores Total — user-entered values in Col O are discarded.
 *
 * NOTE: the `formula` string here is a placeholder syntax; Phase 34 finalizes the
 * row-indexed substitution strategy (e.g. per-row `=IF(L5="","",L5*M5)` across the
 * 20 pre-filled data rows).
 */
export const PO_TEMPLATE_CALCULATED_COLUMNS = [
  {
    key: 'total',
    header: 'Total',
    // TODO(phase-34): finalize row-indexed formula substitution strategy — may need
    // per-row formulas like =IF(L5="","",L5*M5) across 20 pre-filled data rows.
    formula: '=IF(Lx="","",Lx*Mx)',
    fill: 'grey',
  },
] as const;

/**
 * Post-coercion template row shape emitted by Phase 38's `validateRow()`.
 *
 * Numeric fields (`qty`, `unit_price`) are already `number` at this boundary —
 * Phase 38 performs the string → number coercion. Phase 41's `confirmPoUpload()`
 * server action remaps `store_no → store_number` at the UPSERT boundary.
 */
export type PoTemplateRow = {
  po_number: string;
  revision?: string;
  order_date: string;
  store_name: string;
  store_no: string; // maps to purchase_orders.store_number
  country: string;
  currency: string;
  supplier: string;
  item_no: string;
  supplier_item_no?: string;
  description: string;
  qty: number;
  unit_price: number;
  pick_warehouse?: string;
};

/** 8 keys where scope === 'po' (used by Phase 39 grouper to identify header fields). */
export const PO_HEADER_KEYS = PO_TEMPLATE_COLUMNS
  .filter((col) => col.scope === 'po')
  .map((col) => col.key);

/** 6 keys where scope === 'line' (used by Phase 39 grouper to identify line-item fields). */
export const LINE_ITEM_KEYS = PO_TEMPLATE_COLUMNS
  .filter((col) => col.scope === 'line')
  .map((col) => col.key);

/** 11 keys where required === true (used by Phase 38 validator for presence checks). */
export const REQUIRED_KEYS = PO_TEMPLATE_COLUMNS
  .filter((col) => col.required)
  .map((col) => col.key);
