/**
 * How a report cell is rendered · one set of rules for all thirteen.
 *
 * The brand book (§11) plus DEC-20: JetBrains Mono with tabular numerals for identifiers AND for
 * every number in a report column. An operator reads these against a printed LR or a courier
 * manifest; proportional figures make 000991 and 000199 look alike, tabular ones do not.
 *
 * Money is integer paise everywhere below the API (migration 012 onward, after
 * `5708 + 1000.44 = 6708.4400000000005`). It is divided by 100 exactly once — here, at the edge —
 * and never added up after that.
 */

export type Align = 'left' | 'right';

const INR = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PLAIN = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

const isPaise = (col: string) => col.endsWith('_paise');
const isPct = (col: string) => col.endsWith('_pct');
const isCount = (col: string) => col.endsWith('_count') || col === 'pieces' || col === 'declared_pieces'
  || col === 'lr_count' || col === 'age_days' || col === 'days_outstanding';
const isWeight = (col: string) => col.endsWith('_weight') || col === 'chargeable_weight';
const isDateCol = (col: string) => col.endsWith('_date') || col === 'report_date' || col === 'period_month'
  || col === 'lr_date' || col === 'incurred_on' || col.endsWith('_on')
  || col === 'period_day' || col === 'period_week' || col === 'period_quarter' || col === 'period_year';
const isInstant = (col: string) => col.endsWith('_at');

/** A column whose value is an identifier the operator reads against paper. */
export function isMono(col: string, monoColumns: readonly string[]): boolean {
  return monoColumns.includes(col) || col === 'lr_number' || col === 'mawb_number'
    || col === 'flight_number' || col === 'invoice_number' || col === 'po_number'
    || col === 'po_reference' || col === 'booking_reference' || col === 'vendor_code'
    || col === 'customer_code' || col === 'route' || col === 'origin_code' || col === 'destination_code';
}

/** Numbers go right so the digits line up down the column; everything else goes left. */
export function alignOf(col: string): Align {
  return isPaise(col) || isPct(col) || isCount(col) || isWeight(col)
    || col === 'hours_pending' || col === 'utilisation_pct' ? 'right' : 'left';
}

/** `gross_profit_pct` reads "GP %", `lr_number` reads "LR number". Never the raw column name. */
const HEADERS: Record<string, string> = {
  lr_number: 'LR number', lr_date: 'LR date', mawb_number: 'MAWB', flight_number: 'Flight',
  report_date: 'Date', period_month: 'Month', po_number: 'PO number', po_reference: 'PO reference',
  period_day: 'Day', period_week: 'Week', period_quarter: 'Quarter', period_year: 'Year',
  customer_code: 'Customer code', customer_name: 'Customer', customer_id: 'Customer id',
  gross_profit_paise: 'Gross profit', gross_profit_pct: 'GP %', utilisation_pct: 'Utilisation %',
  revenue_paise: 'Revenue', cost_paise: 'Cost', disbursement_paise: 'Disbursement',
  taxable_paise: 'Taxable', tax_paise: 'Tax', total_tax_paise: 'Tax', amount_paise: 'Amount',
  grand_total_paise: 'Total', line_total_paise: 'Line total', invoice_total_paise: 'Invoice total',
  outstanding_paise: 'Outstanding', paid_paise: 'Paid', authorised_paise: 'Authorised',
  consumed_paise: 'Consumed', remaining_paise: 'Remaining', total_billed_paise: 'Billed',
  late_cost_paise: 'Late cost', prev_revenue_paise: 'Previous', revenue_delta_paise: 'Change',
  revenue_delta_pct: 'Change %', revenue_per_shipment_paise: 'Per shipment',
  age_days: 'Age (days)', days_outstanding: 'Days outstanding', ageing_bucket: 'Ageing',
  hours_pending: 'Hours pending', chargeable_weight: 'Chargeable kg', declared_weight: 'Declared kg',
  gross_weight_declared: 'Declared kg', gross_weight_actual: 'Actual kg',
  e_way_bill_numbers: 'E-Way Bills', customer_invoice_refs: 'Customer invoice refs',
  submission_status: 'Submission', invoice_status: 'Invoice', invoice_kind: 'Invoice type',
  pre_alert_reference: 'Pre-alert', last_event_type: 'Last event', last_event_at: 'Last activity',
  projected_at: 'Projected', vendor_name: 'Vendor', vendor_code: 'Vendor code',
  threshold_reached: 'Over threshold', alert_threshold_pct: 'Threshold %',
  prev_period_month: 'Compared with', shipment_count: 'Shipments', cost_line_count: 'Cost lines',
  late_line_count: 'Late lines', invoiced_count: 'Invoiced', drawdown_count: 'Drawdowns',
  invoice_count: 'Invoices', lr_count: 'LRs', lr_numbers: 'LR numbers', invoice_numbers: 'Invoices',
  is_invoiced: 'Invoiced', is_open: 'Open', booking_reference: 'Booking',
};
export function headerOf(col: string): string {
  if (HEADERS[col]) return HEADERS[col]!;
  const words = col.replace(/_paise$/, '').replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Columns nobody reads on screen: internal keys the API returns for completeness. */
export const HIDDEN = new Set(['account_id', 'customer_id', 'vendor_id', 'source_house_record_id',
  'source_customer_invoice_id', 'source_spend_authorisation_id', 'source_lr_cost_line_id',
  'master_shipment_id', 'booking_id', 'id']);

const dateFmt = (v: string) => {
  const d = new Date(`${String(v).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(v)
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const monthFmt = (v: string) => {
  const d = new Date(`${String(v).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
};
const weekFmt = (v: string) => {
  const d = new Date(`${String(v).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(v) : `Week of ${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`;
};
const quarterFmt = (v: string) => {
  const d = new Date(`${String(v).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(v);
  return `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
};
const yearFmt = (v: string) => {
  const d = new Date(`${String(v).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(v) : String(d.getFullYear());
};
const instantFmt = (v: string) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v)
    : `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

/**
 * One cell, as text. Null is an em-free dash: a report that prints "0" where nothing was recorded is
 * telling the operator something that is not true.
 */
export function formatCell(col: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '·';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '·';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';

  if (isPaise(col)) {
    const paise = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(paise)) return String(value);
    return `₹${INR.format(paise / 100)}`;          // the single division, at the edge
  }
  if (isPct(col)) {
    const p = Number(value);
    return Number.isFinite(p) ? `${p.toFixed(2)}%` : String(value);
  }
  if (col === 'period_month' || col === 'prev_period_month') return monthFmt(String(value));
  if (col === 'period_week') return weekFmt(String(value));
  if (col === 'period_quarter') return quarterFmt(String(value));
  if (col === 'period_year') return yearFmt(String(value));
  if (isDateCol(col)) return dateFmt(String(value));
  if (isInstant(col)) return instantFmt(String(value));
  if (col === 'hours_pending') return `${Number(value).toFixed(1)} h`;
  if (isCount(col) || isWeight(col)) {
    const num = Number(value);
    return Number.isFinite(num) ? PLAIN.format(num) : String(value);
  }
  // the database's vocabulary is not the operator's: air_d2d reads "Door to door" on screen
  if (col === 'mode') return MODE[String(value)] ?? String(value);
  if (col === 'payment_mode') return PAYMENT[String(value)] ?? String(value);
  return String(value);
}

/** The operator's word for a transport mode, matching the ops desktop exactly. */
const MODE: Record<string, string> = {
  air_a2a: 'Airport to airport', air_d2d: 'Door to door', air: 'Air',
  road: 'Road', rail: 'Rail', sea: 'Sea', multimodal: 'Multimodal',
};
const PAYMENT: Record<string, string> = { prepaid: 'Prepaid', to_be_billed: 'To be billed', to_pay: 'To pay' };

/** The operator's word for a lifecycle status, matching the ops desktop exactly. */
const STATUS: Record<string, string> = {
  draft: 'Draft', assigned: 'Assigned', picked_up: 'Picked up', in_transit_airport: 'To airport',
  at_airport: 'At airport', departed: 'Departed', arrived: 'Arrived', out_for_delivery: 'Out for delivery',
  delivered: 'Delivered', pod_received: 'POD received', invoiced: 'Invoiced', closed: 'Closed',
  issued: 'Issued', cancelled: 'Cancelled', active: 'Active', exhausted: 'Exhausted',
  PENDING: 'Pending', SUBMITTED: 'Submitted', COURIERED: 'Couriered', PAID: 'Paid', CANCELLED: 'Cancelled',
  'not invoiced': 'Not invoiced',
};
export const statusText = (s: string) => STATUS[s] ?? s;

/** The catalogue's summaries are migration data, and each ends by naming the column the date filter
 *  reads ("report_date is the invoice date."). The screen says the same thing in words. */
export const summaryText = (s: string) => s.replace(/\breport_date is /g, 'Each row is dated by ');

export type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'error';
/** Semantic colour communicates state and never decorates (brand book §10). */
export function statusTone(s: string): Tone {
  switch (s) {
    case 'delivered': case 'pod_received': case 'invoiced': case 'issued': case 'SUBMITTED':
    case 'PAID': case 'active': return 'ok';
    case 'cancelled': case 'CANCELLED': case 'exhausted': return 'error';
    case 'PENDING': case 'draft': return 'warn';
    case 'closed': case 'not invoiced': return 'neutral';
    default: return 'info';
  }
}

/** Columns rendered as a status pill rather than plain text. */
export const STATUS_COLUMNS = new Set(['status', 'invoice_status', 'submission_status',
  'booking_status', 'pre_alert_status']);

/** Ageing brackets carry their own urgency: 90+ is not the same news as 0-30. */
export function ageingTone(bucket: string): Tone {
  switch (bucket) {
    case '0-30': return 'ok';
    case '31-60': return 'info';
    case '61-90': return 'warn';
    case '90+': return 'error';
    default: return 'neutral';
  }
}
