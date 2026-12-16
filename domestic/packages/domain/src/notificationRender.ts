/**
 * SVC-02/SVC-04 · pure renderers: event -> {subject, body}, no database, no clock.
 *
 * The pre-alert follows docs/pre-alert-template.md Part A at MASTER grain: document header,
 * one master-shipment block, one shipper block per linked LR. Both declared and actual weights
 * are shown, deliberately unlabelled as to billing (the template's Q-06 boundary).
 *
 * AUDIENCE SCOPING · a master shipment can carry LRs of several customers. The destination agent
 * handles the whole MAWB and receives the full document; a CUSTOMER's copy contains only that
 * customer's LR blocks, so one customer never reads another's consignees. (Decision recorded in
 * the lane log; the pre_alerts row always stores the full master-grain body.)
 *
 * Founder-facing times are IST (Asia/Kolkata) with the zone named; amounts are ₹ en-IN.
 * Plain text on purpose: it is the email body, the in-app body, and the manual-WhatsApp copy
 * source (docs/15 row 12) at once.
 *
 * WHATSAPP, SINCE 9 OCTOBER 2026. The paragraph above was written when DEC-21 kept the WhatsApp
 * Business API out of Phase 1A, so a WhatsApp message meant pasting this text by hand. The founder
 * reversed that decision on 9 October 2026 and WhatsApp is now a channel of its own. It cannot reuse
 * these renderers: a business-initiated WhatsApp message is an approved template plus ordered
 * variables, not a body of text. renderPreAlertTemplate (below renderPreAlert) is the template-shaped
 * counterpart, and the catalogue it draws on is whatsappTemplates.ts. Everything else in this file is
 * still email and in-app text, unchanged.
 */
import {
  PRE_ALERT_SUMMARY_TEMPLATE, driverFirstNameVariable, renderTemplatePreview, sanitiseTemplateVariable, type WhatsAppRendered,
} from './whatsappTemplates';

export interface PartyBlock { name: string; address?: string | null; pin?: string | null; gstin?: string | null }
export interface PreAlertLrBlock {
  houseRecordId: string;
  lrNumber: string;
  lrCreatedAt: string | null;              // house_records has no lr_date column (docs/15 row 1); shown as "LR date (created)"
  customerId: string | null;
  customerName: string | null;
  consignor: PartyBlock;
  consignee: PartyBlock;
  pieces: number | null;
  commodity: string | null;
  packaging: string | null;
  declaredKg: number | null;
  actualKg: number | null;
  airportKg: number | null;
  airlineKg: number | null;
  volumetricKg: number | null;
  chargeableKg: number | null;
  invoiceNumbers: readonly string[];
  ewayBills: readonly string[];
  parts: ReadonlyArray<{ value: string; quantity?: number | null }>;
  paymentMode: string;
  sfrNumber: string | null;
}
export interface PreAlertDocument {
  reference: string;
  generatedAt: string;
  mawbNumber: string;
  tenantName: string | null;
  mode: string;
  carrierName: string | null;
  flightNumber: string | null;
  originCode: string | null;
  originCity: string | null;
  destinationCode: string | null;
  destinationCity: string | null;
  etd: string | null; atd: string | null; eta: string | null; ata: string | null;
  mawbAssignedAt: string | null;
  lrs: readonly PreAlertLrBlock[];
}
export type PreAlertAudience = { kind: 'document' } | { kind: 'destination_agent' } | { kind: 'customer'; customerId: string };

const IST = 'Asia/Kolkata';
const dtf = new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const df = new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric' });
const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export const fmtInstant = (v: string | Date | null | undefined): string => {
  if (!v) return '-';
  const d = new Date(v); if (Number.isNaN(d.getTime())) return String(v);
  return `${dtf.format(d)} IST`;
};
export const fmtDate = (v: string | Date | null | undefined): string => {
  if (!v) return '-';
  const d = new Date(v); if (Number.isNaN(d.getTime())) return String(v);
  return df.format(d);
};
export const fmtKg = (v: number | null | undefined): string => (v === null || v === undefined ? '-' : `${nf.format(v)} kg`);
export const fmtInr = (v: number | null | undefined): string => (v === null || v === undefined ? '-' : `₹${nf.format(v)}`);
const line = (label: string, value: string) => `  ${label.padEnd(18)}${value}`;
const party = (p: PartyBlock) =>
  [p.name, p.address, p.pin ? `PIN ${p.pin}` : null, p.gstin ? `GSTIN ${p.gstin}` : null].filter(Boolean).join(', ');

export const MODE_LABELS: Record<string, string> = {
  air: 'Air', air_a2a: 'Air · airport to airport', air_d2d: 'Air · door to door',
  road_ftl: 'Road FTL', road_ptl: 'Road PTL', rail: 'Rail', sea: 'Sea',
};

function lrBlock(lr: PreAlertLrBlock, i: number, n: number): string {
  const refs = [
    ...lr.invoiceNumbers.map((v) => `invoice ${v}`),
    ...lr.ewayBills.map((v) => `E-Way Bill ${v}`),
    ...lr.parts.map((p) => `part ${p.value}${p.quantity ? ` ×${nf.format(p.quantity)}` : ''}`),
  ].join(' · ');
  const out = [
    `SHIPMENT ${i + 1} of ${n} · LR ${lr.lrNumber} · LR date (created) ${fmtDate(lr.lrCreatedAt)}`,
    line('Consignor', party(lr.consignor)),
    line('Consignee', party(lr.consignee)),
    line('Cargo', [lr.pieces === null ? null : `${nf.format(lr.pieces)} pieces`, lr.commodity, lr.packaging].filter(Boolean).join(' · ') || '-'),
    line('Weights', `declared ${fmtKg(lr.declaredKg)} · actual ${fmtKg(lr.actualKg)} · airport ${fmtKg(lr.airportKg)} · airline ${fmtKg(lr.airlineKg)} · volumetric ${fmtKg(lr.volumetricKg)} · chargeable ${fmtKg(lr.chargeableKg)}`),
    line('Customer refs', refs || '-'),
    line('Payment', lr.paymentMode.toUpperCase()),
  ];
  if (lr.sfrNumber) out.push(line('SFR', lr.sfrNumber));
  return out.join('\n');
}

export function renderPreAlert(doc: PreAlertDocument, audience: PreAlertAudience): { subject: string; body: string } {
  const lrs = audience.kind === 'customer' ? doc.lrs.filter((l) => l.customerId === audience.customerId) : [...doc.lrs];
  const route = `${doc.originCode ?? doc.originCity ?? '?'} → ${doc.destinationCode ?? doc.destinationCity ?? '?'}`;
  const pieces = lrs.reduce((s, l) => s + (l.pieces ?? 0), 0);
  // Number(): a NUMERIC column read without a type parser arrives as a string, and `0 + '120.00'`
  // concatenates. The outbox CLI read it that way, so the master copy printed "chargeable NaN kg".
  const chargeable = lrs.reduce((s, l) => s + Number(l.chargeableKg ?? 0), 0);
  const subject = `Pre-alert · MAWB ${doc.mawbNumber} · ${doc.flightNumber ?? doc.mode} ${route} · ${lrs.length} LR${lrs.length === 1 ? '' : 's'}`;
  const body = [
    `PRE-ALERT · ${doc.reference}`,
    `${doc.tenantName ?? 'Operations'} · generated ${fmtInstant(doc.generatedAt)} · document status GENERATED`,
    audience.kind === 'customer' ? `Copy for ${lrs[0]?.customerName ?? 'customer'} · your shipments only`
      : audience.kind === 'destination_agent' ? 'Copy for the destination agent · full MAWB'
      : 'Master document · every shipment under this MAWB',
    '',
    'MASTER SHIPMENT',
    line('MAWB', doc.mawbNumber),
    line('Mode', MODE_LABELS[doc.mode] ?? doc.mode),
    line('Carrier / flight', [doc.carrierName, doc.flightNumber].filter(Boolean).join(' · ') || '-'),
    line('Origin', [doc.originCity, doc.originCode ? `(${doc.originCode})` : null].filter(Boolean).join(' ') || '-'),
    line('Destination', [doc.destinationCity, doc.destinationCode ? `(${doc.destinationCode})` : null].filter(Boolean).join(' ') || '-'),
    line('ETD / ATD', `${fmtInstant(doc.etd)} / ${fmtInstant(doc.atd)}`),
    line('ETA / ATA', `${fmtInstant(doc.eta)} / ${fmtInstant(doc.ata)}`),
    line('MAWB assigned', fmtInstant(doc.mawbAssignedAt)),
    line('This copy', `${lrs.length} LR(s) · ${nf.format(pieces)} pieces · chargeable ${fmtKg(chargeable)}`),
    '',
    ...lrs.map((l, i) => lrBlock(l, i, lrs.length) + '\n'),
    'Weights are shown as captured (driver, airport, airline, volumetric). Which value governs billing is an open customer decision and is not asserted by this document.',
    'Generated automatically from the master shipment and its linked LRs the moment the MAWB was entered. No part of it was typed separately.',
  ].join('\n');
  return { subject, body };
}

/**
 * The pre-alert as a WhatsApp template message: ordered variables, not a formatted blob.
 *
 * Same audience scoping as renderPreAlert and for the same reason. A customer's copy counts only that
 * customer's LRs, so one customer never learns how much another has on the aircraft; the destination
 * agent handles the whole MAWB and counts all of it.
 *
 * Every value goes through sanitiseTemplateVariable, so what leaves here is already in the shape the
 * Cloud API accepts (single line, never empty) and the adapter can verify that rather than repair it.
 * The `preview` is the template with those variables put in, produced by the same function that
 * renders it for the stored dispatch row, and its subject is the email subject for the same audience
 * so lists read the same across channels. Neither is sent.
 */
export function renderPreAlertTemplate(doc: PreAlertDocument, audience: PreAlertAudience): WhatsAppRendered {
  const lrs = audience.kind === 'customer' ? doc.lrs.filter((l) => l.customerId === audience.customerId) : [...doc.lrs];
  const counted = lrs.filter((l) => l.pieces !== null);
  const place = (city: string | null, code: string | null) => [city, code ? `(${code})` : null].filter(Boolean).join(' ');

  // Order is the contract: variables[i] fills {{i+1}} in PRE_ALERT_SUMMARY_TEMPLATE.body.
  const variables = [
    doc.reference,
    doc.mawbNumber,
    [doc.carrierName, doc.flightNumber].filter(Boolean).join(' · '),
    place(doc.originCity, doc.originCode),
    place(doc.destinationCity, doc.destinationCode),
    fmtInstant(doc.etd),
    fmtInstant(doc.eta),
    String(lrs.length),
    counted.length ? nf.format(counted.reduce((sum, l) => sum + (l.pieces ?? 0), 0)) : '',
  ].map(sanitiseTemplateVariable);

  return {
    templateName: PRE_ALERT_SUMMARY_TEMPLATE.name,
    languageCode: PRE_ALERT_SUMMARY_TEMPLATE.languageCode,
    variables,
    preview: {
      subject: renderPreAlert(doc, audience).subject,
      body: renderTemplatePreview(PRE_ALERT_SUMMARY_TEMPLATE, variables),
    },
  };
}

/* ------------------------------------------------------------- milestones */
export interface MilestoneLr {
  lrNumber: string;
  customerName?: string | null;
  consigneeName?: string | null;
  destinationCity?: string | null;
  mawbNumber?: string | null;
  flightNumber?: string | null;
  pieces?: number | null;
  chargeableKg?: number | null;
}
export interface MilestoneInput {
  eventType: 'PICKUP_COMPLETED' | 'DELIVERY_COMPLETED' | 'POD_CAPTURED' | 'POD_RECEIVED' | 'TRUCK_DEPARTED';
  occurredAt: string;
  payload: Record<string, unknown>;
  lr: MilestoneLr;
  tenantName?: string | null;
}
export function renderMilestone(m: MilestoneInput): { subject: string; body: string } {
  const p = m.payload as { delivered_at?: string; recipient_name?: string; picked_up_at?: string; actual_gross_weight?: number; pod_received_date?: string; note?: string; from?: string; to?: string };
  const head: Record<MilestoneInput['eventType'], string> = {
    PICKUP_COMPLETED: 'picked up',
    DELIVERY_COMPLETED: 'delivered',
    POD_CAPTURED: 'POD captured',
    POD_RECEIVED: 'POD received',
    TRUCK_DEPARTED: 'in transit to the airport',
  };
  const subject = `LR ${m.lr.lrNumber} ${head[m.eventType]}${m.lr.destinationCity ? ` · ${m.lr.destinationCity}` : ''}`;
  const rows = [
    `${head[m.eventType].toUpperCase()} · ${m.tenantName ?? 'Operations'}`,
    line('LR', m.lr.lrNumber),
    line('Consignee', m.lr.consigneeName ?? '-'),
    line('Movement', [m.lr.mawbNumber ? `MAWB ${m.lr.mawbNumber}` : null, m.lr.flightNumber].filter(Boolean).join(' · ') || '-'),
  ];
  if (m.eventType === 'PICKUP_COMPLETED') {
    rows.push(line('Picked up', fmtInstant(p.picked_up_at ?? m.occurredAt)));
    if (p.actual_gross_weight != null) rows.push(line('Actual weight', fmtKg(p.actual_gross_weight)));
  }
  if (m.eventType === 'DELIVERY_COMPLETED') {
    rows.push(line('Delivered', fmtInstant(p.delivered_at ?? m.occurredAt)));
    rows.push(line('Received by', p.recipient_name ?? '-'));
  }
  if (m.eventType === 'POD_CAPTURED') rows.push(line('POD photo', 'captured on the device and on file'));
  if (m.eventType === 'POD_RECEIVED') rows.push(line('POD received', p.pod_received_date ?? fmtInstant(m.occurredAt)));
  if (m.eventType === 'TRUCK_DEPARTED') {
    rows.push(line('Departed', fmtInstant(m.occurredAt)));
    rows.push(line('Route', [p.from, p.to].filter(Boolean).join(' → ') || '-'));
    if (p.note) rows.push(line('Note', p.note));
  }
  if (m.lr.pieces != null || m.lr.chargeableKg != null) {
    rows.push(line('Cargo', `${m.lr.pieces != null ? `${nf.format(m.lr.pieces)} pieces` : '-'} · chargeable ${fmtKg(m.lr.chargeableKg)}`));
  }
  rows.push(line('Recorded at', fmtInstant(m.occurredAt)));
  return { subject, body: rows.join('\n') };
}

/* ---------------------------------------------------- vehicle assignment */
export interface VehicleAssignmentInput {
  eventType: 'LR_ASSIGNED' | 'VEHICLE_NUMBER_NOTIFICATION';
  occurredAt: string;
  payload: Record<string, unknown>;
  lr: { lrNumber: string; consignorName?: string | null; originCity?: string | null };
  tenantName?: string | null;
}
/**
 * The customer's vehicle notice: the vehicle number and the driver's FIRST NAME only.
 *
 * It is routed to the customer's contacts (outboxProcessor, kind vehicle_assignment). 1A-NOT-010 and OQ-137
 * (decided 20 Oct 2026) allow the customer the driver's first name; the driver's phone number is internal and
 * never sent to a customer. The payload still carries `driver_phone` for the operations desk, so this renderer
 * reads the name only, through the same helper the WhatsApp template uses (#450).
 */
export function renderVehicleAssignment(v: VehicleAssignmentInput): { subject: string; body: string } {
  const p = v.payload as { vehicle_number?: string; driver_name?: string; planned_pickup_at?: string; reason?: string };
  const subject = `Vehicle ${p.vehicle_number ?? '?'} assigned · LR ${v.lr.lrNumber}`;
  const body = [
    `VEHICLE ASSIGNED · ${v.tenantName ?? 'Operations'}${p.reason && p.reason !== 'assignment' ? ` · ${p.reason.replace('_', ' ')}` : ''}`,
    line('LR', v.lr.lrNumber),
    line('Vehicle', p.vehicle_number ?? '-'),
    line('Driver', driverFirstNameVariable(p.driver_name)),
    line('Pickup from', [v.lr.consignorName, v.lr.originCity].filter(Boolean).join(', ') || '-'),
    line('Planned pickup', fmtInstant(p.planned_pickup_at ?? null)),
    line('Recorded at', fmtInstant(v.occurredAt)),
  ].join('\n');
  return { subject, body };
}

/* ------------------------------------------------------------ spend + invoice */
export interface SpendAlertInput {
  eventType: 'SPEND_THRESHOLD_REACHED' | 'SPEND_EXHAUSTED';
  occurredAt: string;
  payload: Record<string, unknown>;
  customerName?: string | null;
  tenantName?: string | null;
}
export function renderSpendAlert(s: SpendAlertInput): { subject: string; body: string } {
  const p = s.payload as { po_number?: string; authorised_amount?: number; consumed_amount?: number; consumed_pct?: number; threshold_pct?: number; behaviour?: string };
  const exhausted = s.eventType === 'SPEND_EXHAUSTED';
  const subject = exhausted
    ? `PO ${p.po_number ?? '?'} exhausted · ${s.customerName ?? 'customer'}`
    : `PO ${p.po_number ?? '?'} at ${nf.format(p.consumed_pct ?? 0)}% · threshold ${nf.format(p.threshold_pct ?? 0)}% reached`;
  const body = [
    `${exhausted ? 'SPEND AUTHORISATION EXHAUSTED' : 'SPEND THRESHOLD REACHED'} · ${s.tenantName ?? 'Operations'}`,
    line('Customer', s.customerName ?? '-'),
    line('PO number', p.po_number ?? '-'),
    line('Consumed', `${fmtInr(p.consumed_amount)} of ${fmtInr(p.authorised_amount)} (${nf.format(p.consumed_pct ?? 0)}%)`),
    exhausted
      ? line('Effect', 'operations continue; billing is held and flagged (ASM-07) until a fresh authorisation lands')
      : line('Threshold', `${nf.format(p.threshold_pct ?? 0)}% · configured per customer (spend_authorisation.alert_threshold_pct)`),
    line('Recorded at', fmtInstant(s.occurredAt)),
  ].join('\n');
  return { subject, body };
}

export interface InvoiceNoticeInput { occurredAt: string; payload: Record<string, unknown>; customerName?: string | null; tenantName?: string | null }
export function renderInvoiceNotice(inv: InvoiceNoticeInput): { subject: string; body: string } {
  const p = inv.payload as { invoice_number?: string; invoice_type?: string; grand_total?: number; lr_numbers?: string[]; mawb_numbers?: string[]; po_number?: string; issued_at?: string };
  const subject = `Invoice ${p.invoice_number ?? '?'} issued · ${fmtInr(p.grand_total)}`;
  const body = [
    `INVOICE ISSUED · ${inv.tenantName ?? 'Operations'}`,
    line('Customer', inv.customerName ?? '-'),
    line('Invoice', `${p.invoice_number ?? '-'} · ${p.invoice_type ?? 'individual'}`),
    line('Amount', fmtInr(p.grand_total)),
    line('LRs', (p.lr_numbers ?? []).join(', ') || '-'),
    line('MAWBs', (p.mawb_numbers ?? []).join(', ') || '-'),
    line('Against PO', p.po_number ?? '-'),
    line('Issued at', fmtInstant(p.issued_at ?? inv.occurredAt)),
  ].join('\n');
  return { subject, body };
}
