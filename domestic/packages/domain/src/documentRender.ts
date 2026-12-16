/**
 * TRZ-DOC · the three documents the proposal promises a customer, rendered as A4 print HTML.
 *
 *   renderLorryReceipt(model)      the paper form Broekman's drivers hand over today (docs/01 §6.2)
 *   renderAirWaybillCopy(model)    Trizel's record of the master air waybill, said to be that
 *   renderTaxInvoice(printModel)   invoiceService.printModel() put on a page (docs/01 §14)
 *
 * PURE. Every function here takes a plain object and returns a string; nothing in this file opens a
 * database, reads a clock or a locale, or knows what a session is. That is what lets the field-by-
 * field assertions in packages/domain/tests/documentRender.test.ts be assertions about the DOCUMENT
 * rather than about a fixture, and it is why "did it produce bytes" is never the test.
 *
 * WHY HTML AND NOT A PDF TOOLCHAIN · ADR-014. Short version: a browser is the PDF writer. Every
 * machine that can open the portal can already paginate A4, embed fonts, and produce a PDF through
 * Print → Save as PDF, so an HTML document adds no system dependency, no headless binary in the
 * clean-room, and no 40 MB package to a demo. The cost is that the platform does not hold a byte-
 * identical PDF; ADR-014 records that and the trigger that would change the decision.
 *
 * BRAND · TRIZEL BRAND BOOK VERSION.1 as encoded in packages/ui-harness/src/ops/theme.css: Trizel
 * Blue #0076CC is the ONLY accent, Space Grotesk headings, Inter body, JetBrains Mono with tabular
 * numerals for every identifier and every amount, semantic colour for status only and never for
 * decoration, no gradients. The brand book's own validation matrix calls out A4 print optimisation,
 * so the page is built for the sheet first and merely looks correct on screen.
 *
 * CONTINUITY OVER BEAUTY · the lorry receipt keeps the reading order of the form Broekman's staff
 * already know: who is sending, who is receiving, what is in the boxes, the customer's own paperwork
 * numbers, how it travels, what it costs (when the payment term lets the holder of the paper see
 * that), the exceptions, and the three signatures at the foot. That order is docs/01 §6.2's nine
 * sections and it is not rearranged for visual balance.
 *
 * WHAT IS STRUCTURALLY ABSENT · there is no field on any model in this file for a buy rate, a cost
 * line, a vendor, a margin or a gross profit. Not filtered out at render time: absent from the type,
 * exactly as public.portal_shipments is (ADR-007, CONF-07, REQ-SEC-04). A customer-facing document
 * cannot leak a cost it was never handed.
 */

/** Bumped whenever a template changes what a document says. Stored on every generated row
 *  (lr_documents.render_version, migration 037) so documents rendered before a fix can be found. */
export const DOCUMENT_RENDER_VERSION = 'trizel.document.render/1';
export const DOCUMENT_CONTENT_TYPE = 'text/html; charset=utf-8';

/* ────────────────────────────────────────────────────────────── small pure helpers */

/** HTML-escape. Everything that came from the database goes through this, without exception. */
export function esc(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Integer paise to Indian-grouped rupees: 12345678 -> "1,23,456.78". Never floating point. */
export function rupeesFromPaise(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(Number(paise))) return '';
  const n = Math.round(Number(paise));
  const neg = n < 0, abs = Math.abs(n);
  const whole = Math.floor(abs / 100), frac = abs % 100;
  return `${neg ? '-' : ''}${whole.toLocaleString('en-IN')}.${String(frac).padStart(2, '0')}`;
}

/** ISO yyyy-mm-dd to the dd-mm-yyyy an Indian consignment note prints. Pure string surgery: no
 *  Date object is constructed, because a DATE crossing a JS Date is how FIN printed every invoice
 *  one day early on 22 August. */
export function dmy(iso: string | null | undefined): string {
  if (!iso || typeof iso !== 'string' || iso.length < 10) return '';
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
}

/** A weight with its unit, or the em-space placeholder a paper form leaves blank. */
const kg = (v: number | string | null | undefined): string =>
  v === null || v === undefined || v === '' ? '—' : `${Number(v)} kg`;

const or = (v: unknown, fallback = '—'): string => {
  const s = v === null || v === undefined ? '' : String(v).trim();
  return s === '' ? fallback : esc(s);
};

/* ──────────────────────────────────────────────────── the words a document uses */

/** Enum values are database facts; these are the words a person reads on paper. One map, used by
 *  every template and by documentService when it assembles a model. */
export const LR_STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', assigned: 'Driver assigned', picked_up: 'Picked up',
  in_transit_airport: 'In transit to airport', at_airport: 'At airport', departed: 'Departed',
  arrived: 'Arrived', out_for_delivery: 'Out for delivery', delivered: 'Delivered',
  pod_received: 'POD received', invoiced: 'Invoiced', closed: 'Closed',
};
export const MODE_LABEL: Record<string, string> = {
  air_a2a: 'Air · airport to airport', air_d2d: 'Air · door to door', air: 'Air',
  road: 'Road', rail: 'Rail', sea: 'Sea',
};
export const PAYMENT_LABEL: Record<string, string> = {
  prepaid: 'Prepaid', to_be_billed: 'To be billed', to_pay: 'To pay',
};

/* ────────────────────────────────────────────────────────────── the shared page */

export interface Letterhead {
  readonly legal_name: string | null;
  readonly address: string | null;
  readonly city: string | null;
  readonly pin: string | null;
  readonly state: string | null;
  readonly gstin: string | null;
  readonly cin: string | null;
  readonly email: string | null;
}

/**
 * The banner and watermark that go on any document whose supplier identifiers have not been
 * confirmed by the founder.
 *
 * The seeded GSTIN, PAN and CIN are INVENTED (`33AAACB0000B1Z9`, `AAACB0000B`,
 * `U63090TN2026PTC000000`, seed-demo-fin.sql, logged in docs/08 on 22 Aug). A tax invoice carrying
 * a made-up GSTIN that looks like a real document is the single most dangerous artifact this lane
 * can produce: it is the kind of page that gets forwarded, filed, or handed to an auditor. So it
 * does not merely carry a footnote — it carries a strip the eye lands on first and a watermark
 * across the sheet that survives printing, and it says which fields are affected and who clears it.
 *
 * The gate is configuration, not a hard-coded string match: tenant_config `supplier.identifiers_verified`
 * (packages/domain/src/docConfig.ts) is false until the founder supplies Broekman's real
 * registrations and sets it true. Nothing about the template changes on that day.
 */
const PLACEHOLDER_HEADLINE = 'PLACEHOLDER REGISTRATION NUMBERS — NOT A VALID DOCUMENT';

function placeholderBanner(kindNote: string): string {
  return `<div class="placeholder-strip" role="alert">
  <strong>${PLACEHOLDER_HEADLINE}</strong>
  <span>The supplier GSTIN, PAN and CIN printed below are invented demonstration values. ${esc(kindNote)}
  They are replaced when Broekman supplies its real registrations and they are confirmed
  against the real filings in Settings.</span>
</div>`;
}

const WATERMARK = `<div class="watermark" aria-hidden="true"><span>PLACEHOLDER IDENTIFIERS</span></div>`;

/** The A4 stylesheet. One place, three documents. */
const STYLE = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;700&display=swap');

:root {
  --trizel-blue: #0076CC;
  --trizel-blue-wash: #EAF4FC;
  --text-primary: #0F172A;
  --text-secondary: #334155;
  --text-muted: #64748B;
  --text-tertiary: #94A3B8;
  --border: #CBD5E1;
  --border-soft: #E2E8F0;
  --bg-subtle: #F8FAFC;
  --warn: #B45309;
  --warn-wash: #FFFBEB;
  --error: #B91C1C;
  --error-wash: #FEF2F2;
  --font-heading: 'Space Grotesk', system-ui, sans-serif;
  --font-ui: 'Inter', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, 'SFMono-Regular', monospace;
}

@page { size: A4 portrait; margin: 11mm 11mm 13mm; }

* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: var(--font-ui);
  font-size: 9.5pt;
  line-height: 1.42;
  color: var(--text-primary);
  background: #EEF2F6;
  -webkit-font-smoothing: antialiased;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

/* On screen the document looks like the sheet it is; in print the sheet IS the page. */
.sheet {
  position: relative;
  width: 210mm;
  min-height: 297mm;
  margin: 10mm auto;
  padding: 11mm 11mm 13mm;
  background: #FFFFFF;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12), 0 8px 24px rgba(15, 23, 42, 0.08);
}

h1, h2, h3 { font-family: var(--font-heading); font-weight: 700; margin: 0; letter-spacing: -0.01em; }

.mono {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum' 1;
  letter-spacing: -0.02em;
}
.num { font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; }

/* ── letterhead ───────────────────────────────────────────────────────── */
.head { display: flex; align-items: flex-start; gap: 14px; border-bottom: 2px solid var(--trizel-blue); padding-bottom: 8px; }
.head .mark { flex: 0 0 auto; width: 30px; height: 30px; margin-top: 2px; }
.head .who { flex: 1 1 auto; min-width: 0; }
.head .who .name { font-family: var(--font-heading); font-weight: 700; font-size: 12.5pt; line-height: 1.15; }
.head .who .addr { color: var(--text-secondary); font-size: 8.2pt; margin-top: 2px; }
.head .who .reg { color: var(--text-muted); font-size: 8pt; margin-top: 2px; }
.head .who .reg b { color: var(--text-secondary); font-weight: 600; }
.head .title { flex: 0 0 auto; text-align: right; }
.head .title .kind { font-family: var(--font-heading); font-weight: 700; font-size: 11.5pt; color: var(--trizel-blue); letter-spacing: 0.02em; }
.head .title .sub { font-size: 7.6pt; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.09em; margin-top: 2px; }
.head .title .idline { margin-top: 5px; font-size: 12pt; font-weight: 700; }
.head .title .idmeta { font-size: 8pt; color: var(--text-secondary); margin-top: 2px; }

/* ── sections ─────────────────────────────────────────────────────────── */
.sec { margin-top: 9px; break-inside: avoid; page-break-inside: avoid; }
.sec > .sec-head {
  font-size: 7.4pt; text-transform: uppercase; letter-spacing: 0.11em; font-weight: 600;
  color: var(--trizel-blue); border-bottom: 1px solid var(--border-soft); padding-bottom: 2px; margin-bottom: 5px;
}
.sec > .sec-head .rhs { float: right; color: var(--text-tertiary); letter-spacing: 0.04em; text-transform: none; font-weight: 500; }

.cols2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0; border: 1px solid var(--border); }
.cols2 > div { padding: 7px 9px; }
.cols2 > div + div { border-left: 1px solid var(--border); }
.party-role { font-size: 7.2pt; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); font-weight: 600; }
.party-name { font-weight: 600; font-size: 10pt; margin-top: 2px; }
.party-addr { color: var(--text-secondary); margin-top: 2px; white-space: pre-line; }
.party-reg { margin-top: 4px; font-size: 8.2pt; color: var(--text-secondary); }
.party-reg .lbl { color: var(--text-muted); }

/* label/value grid used by the transport, cargo and flags blocks */
.grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px 12px; }
.grid.g4 { grid-template-columns: repeat(4, 1fr); }
.grid.g3 { grid-template-columns: repeat(3, 1fr); }
.grid.g2 { grid-template-columns: repeat(2, 1fr); }
.f .lbl { display: block; font-size: 7.2pt; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); font-weight: 600; }
.f .val { display: block; font-size: 9.4pt; color: var(--text-primary); margin-top: 1px; word-break: break-word; }
.f .val.strong { font-weight: 600; }

table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
th { font-size: 7.3pt; text-transform: uppercase; letter-spacing: 0.07em; color: var(--text-muted); font-weight: 600;
     text-align: left; padding: 4px 6px; background: var(--bg-subtle); border: 1px solid var(--border-soft); }
td { padding: 4px 6px; border: 1px solid var(--border-soft); vertical-align: top; font-size: 9pt; }
tr { break-inside: avoid; page-break-inside: avoid; }
.r { text-align: right; }
.c { text-align: center; }
tfoot td { background: var(--bg-subtle); font-weight: 600; }

.note { font-size: 8.3pt; color: var(--text-muted); margin-top: 4px; }
.state-note {
  font-size: 8.4pt; color: var(--text-secondary); background: var(--bg-subtle);
  border: 1px solid var(--border-soft); border-left: 3px solid var(--trizel-blue);
  padding: 6px 9px; margin-top: 4px;
}
.state-note.warn { border-left-color: var(--warn); background: var(--warn-wash); color: var(--warn); }

/* ── signatures ───────────────────────────────────────────────────────── */
.signs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; border: 1px solid var(--border); margin-top: 10px; }
.signs > div { padding: 7px 9px 26px; position: relative; min-height: 68px; }
.signs > div + div { border-left: 1px solid var(--border); }
.signs .role { font-size: 7.2pt; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); font-weight: 600; }
.signs .hint { font-size: 7.8pt; color: var(--text-tertiary); margin-top: 3px; }
.signs .rule { position: absolute; left: 9px; right: 9px; bottom: 14px; border-bottom: 1px solid var(--border); }
.signs .cap { position: absolute; left: 9px; bottom: 3px; font-size: 7.2pt; color: var(--text-tertiary); }
.signs .captured { color: var(--text-secondary); font-size: 8.2pt; margin-top: 3px; }

/* ── foot ─────────────────────────────────────────────────────────────── */
.foot { margin-top: 12px; border-top: 1px solid var(--border-soft); padding-top: 6px;
        display: flex; gap: 12px; align-items: flex-start; font-size: 7.6pt; color: var(--text-tertiary); }
.foot .grow { flex: 1 1 auto; }
.foot .r { text-align: right; }

/* ── the placeholder-identifier warning ───────────────────────────────── */
.placeholder-strip {
  border: 1.5px solid var(--error); background: var(--error-wash); color: var(--error);
  padding: 7px 10px; margin-bottom: 9px; font-size: 8.4pt; line-height: 1.4;
}
.placeholder-strip strong { display: block; font-family: var(--font-heading); font-size: 9.6pt; letter-spacing: 0.02em; }
.placeholder-strip code { font-family: var(--font-mono); font-size: 8pt; }
.watermark {
  position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 0;
  display: flex; align-items: center; justify-content: center;
}
.watermark span {
  font-family: var(--font-heading); font-weight: 700; font-size: 34pt; letter-spacing: 0.06em;
  color: rgba(185, 28, 28, 0.11); transform: rotate(-32deg); white-space: nowrap;
  border: 3px solid rgba(185, 28, 28, 0.11); padding: 10px 26px; border-radius: 6px;
}
.sheet > *:not(.watermark) { position: relative; z-index: 1; }

.draft-strip {
  border: 1.5px solid var(--warn); background: var(--warn-wash); color: var(--warn);
  padding: 6px 10px; margin-bottom: 9px; font-size: 8.6pt; font-weight: 600;
}

@media print {
  body { background: #FFFFFF; }
  .sheet { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }
  .screen-only { display: none !important; }
}

/* A hairline reminder that a browser is the PDF writer here (ADR-014). Never printed. */
.screen-only {
  max-width: 210mm; margin: 0 auto 0; padding: 6px 2px; text-align: right;
  font-size: 8pt; color: var(--text-muted);
}
`;

const MARK = `<svg class="mark" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <path d="M12 1.5 21.5 7v10L12 22.5 2.5 17V7L12 1.5Z" stroke="#0076CC" stroke-width="1.75" stroke-linejoin="round"/>
  <path d="M8 8.5h8M12 8.5V16" stroke="#0076CC" stroke-width="1.75" stroke-linecap="round"/>
</svg>`;

function letterhead(c: Letterhead, kind: string, sub: string, idLabel: string, idValue: string, idMeta: string): string {
  const place = [c.city, c.pin].filter(Boolean).join(' ');
  const addr = [c.address, place, c.state].filter(Boolean).join(', ');
  const regs = [
    c.gstin ? `<b>GSTIN</b> <span class="mono">${esc(c.gstin)}</span>` : '',
    c.cin ? `<b>CIN</b> <span class="mono">${esc(c.cin)}</span>` : '',
    c.email ? `<b>E-mail</b> ${esc(c.email)}` : '',
  ].filter(Boolean).join(' &nbsp;·&nbsp; ');
  return `<header class="head">
  ${MARK}
  <div class="who">
    <div class="name">${or(c.legal_name, 'Carrier name not configured')}</div>
    ${addr ? `<div class="addr">${esc(addr)}</div>` : ''}
    ${regs ? `<div class="reg">${regs}</div>` : ''}
  </div>
  <div class="title">
    <div class="kind">${esc(kind)}</div>
    <div class="sub">${esc(sub)}</div>
    <div class="idline mono">${esc(idValue)}</div>
    <div class="idmeta">${esc(idLabel)}${idMeta ? ` · ${esc(idMeta)}` : ''}</div>
  </div>
</header>`;
}

function page(opts: {
  title: string; body: string; showPlaceholder: boolean; placeholderNote: string;
  footLeft: string; footRight: string; screenNote: string;
}): string {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(opts.title)}</title>
<style>${STYLE}</style>
</head><body>
<div class="screen-only">${esc(opts.screenNote)}</div>
<main class="sheet">
${opts.showPlaceholder ? WATERMARK : ''}
${opts.showPlaceholder ? placeholderBanner(opts.placeholderNote) : ''}
${opts.body}
<footer class="foot">
  <div class="grow">${opts.footLeft}</div>
  <div class="r">${opts.footRight}</div>
</footer>
</main>
</body></html>`;
}

const generatedFoot = (generatedAtIst: string): string =>
  `Generated by Trizel · ${esc(generatedAtIst)} IST<br/><span class="mono">${esc(DOCUMENT_RENDER_VERSION)}</span>`;

/* ══════════════════════════════════════════════════════ 1 · THE LORRY RECEIPT */

export interface LrParty {
  readonly name: string | null;
  readonly address: string | null;
  readonly pin: string | null;
  readonly gstin: string | null;
}
export interface LrPackageLine {
  readonly pieces: number | null;
  readonly length_cm: number | string | null;
  readonly breadth_cm: number | string | null;
  readonly height_cm: number | string | null;
  readonly packaging: string | null;
}
export interface LrReference {
  readonly customer_invoice_number: string | null;
  readonly e_way_bill_number: string | null;
  readonly part_numbers: ReadonlyArray<string>;
  readonly quantities: ReadonlyArray<number>;
}
export interface LrChargeLine {
  readonly line_no: number;
  readonly charge_code: string;
  readonly description: string;
  readonly sac_code: string | null;
  readonly quantity: number | string;
  readonly unit: string;
  readonly rate_paise: number;
  readonly amount_paise: number;
  readonly is_disbursement: boolean;
}

export interface LorryReceiptModel {
  readonly carrier: Letterhead;
  /** false while the supplier registrations are the invented demo placeholders (docConfig). */
  readonly identifiers_verified: boolean;
  readonly header: {
    readonly lr_number: string;
    readonly lr_date: string | null;             // yyyy-mm-dd
    readonly status: string;
    readonly status_label: string;
    readonly mode: string;
    readonly mode_label: string;
    readonly payment_mode: string;
    readonly payment_mode_label: string;
    readonly created_at_ist: string | null;
    readonly created_by: string | null;
    readonly branch: string | null;
  };
  readonly billing_customer: { readonly name: string | null; readonly code: string | null } | null;
  readonly consignor: LrParty;
  readonly consignee: LrParty;
  readonly cargo: {
    readonly declared_pieces: number | null;
    readonly gross_weight_declared: number | string | null;
    readonly gross_weight_actual: number | string | null;
    readonly airport_weight: number | string | null;
    readonly airline_confirmed_weight: number | string | null;
    readonly volumetric_weight: number | string | null;
    readonly chargeable_weight: number | string | null;
    readonly commodity: string | null;
    readonly packages: ReadonlyArray<LrPackageLine>;
  };
  readonly references: ReadonlyArray<LrReference>;
  readonly transport: {
    readonly origin_city: string | null; readonly origin_code: string | null; readonly origin_state: string | null;
    readonly destination_city: string | null; readonly destination_code: string | null; readonly destination_state: string | null;
    readonly airline: string | null; readonly flight_number: string | null; readonly mawb_number: string | null;
    readonly vehicle_number: string | null; readonly driver_name: string | null; readonly driver_phone: string | null;
    readonly pickup_date: string | null;
    readonly picked_up_at_ist: string | null;
    readonly delivered_at_ist: string | null;
    readonly recipient_name: string | null;
    readonly pod_received_at_ist: string | null;
  };
  /** Sell-side only, and only when the payment term lets the holder of this paper see it. */
  readonly charges: {
    readonly visible: boolean;
    readonly statement: string;
    readonly lines: ReadonlyArray<LrChargeLine>;
    readonly total_paise: number;
  };
  readonly flags: { readonly sfr_number: string | null };
  readonly insurance: {
    readonly captured: boolean;
    readonly statement: string | null;
    readonly insurer_name: string | null;
    readonly policy_number: string | null;
    readonly insured_value_paise: number | null;
  };
  readonly generated_at_ist: string;
}

function partyBlock(role: string, p: LrParty): string {
  return `<div>
  <div class="party-role">${esc(role)}</div>
  <div class="party-name">${or(p.name)}</div>
  <div class="party-addr">${or(p.address, '')}</div>
  <div class="party-reg"><span class="lbl">PIN</span> <span class="mono">${or(p.pin)}</span>
    &nbsp;·&nbsp; <span class="lbl">GSTIN</span> <span class="mono">${or(p.gstin)}</span></div>
</div>`;
}

const field = (label: string, value: string, strong = false): string =>
  `<div class="f"><span class="lbl">${esc(label)}</span><span class="val${strong ? ' strong' : ''}">${value}</span></div>`;

const monoField = (label: string, value: unknown, strong = false): string =>
  field(label, `<span class="mono">${or(value)}</span>`, strong);

export function renderLorryReceipt(m: LorryReceiptModel): string {
  const h = m.header, t = m.transport, c = m.cargo;

  const packagesRows = c.packages.length
    ? c.packages.map((p, i) => `<tr>
        <td class="c num">${i + 1}</td>
        <td>${or(p.packaging)}</td>
        <td class="r num">${or(p.pieces)}</td>
        <td class="r num">${or(p.length_cm)}</td>
        <td class="r num">${or(p.breadth_cm)}</td>
        <td class="r num">${or(p.height_cm)}</td>
      </tr>`).join('')
    : `<tr><td colspan="6" class="c">No package lines recorded on this LR.</td></tr>`;

  const refRows = m.references.length
    ? m.references.map((r) => {
        const parts = (r.part_numbers ?? []).map((pn, i) => `${esc(pn)}${r.quantities?.[i] !== undefined ? ` × ${esc(r.quantities[i])}` : ''}`).join(', ');
        return `<tr>
          <td class="mono">${or(r.customer_invoice_number)}</td>
          <td class="mono">${or(r.e_way_bill_number)}</td>
          <td>${parts || '—'}</td>
        </tr>`;
      }).join('')
    : `<tr><td colspan="3" class="c">No customer references captured. E-Way Bill numbers are entered by hand in Phase 1A (no OCR).</td></tr>`;

  const chargeBlock = m.charges.visible
    ? `<table>
        <thead><tr><th class="c">#</th><th>Charge</th><th>SAC</th><th class="r">Qty</th><th>Unit</th><th class="r">Rate (₹)</th><th class="r">Amount (₹)</th></tr></thead>
        <tbody>${m.charges.lines.map((l) => `<tr>
          <td class="c num">${esc(l.line_no)}</td>
          <td>${esc(l.description)}${l.is_disbursement ? ' <span class="note">· disbursement, no GST</span>' : ''}</td>
          <td class="mono">${or(l.sac_code)}</td>
          <td class="r num">${esc(l.quantity)}</td>
          <td>${esc(l.unit)}</td>
          <td class="r mono">${rupeesFromPaise(l.rate_paise)}</td>
          <td class="r mono">${rupeesFromPaise(l.amount_paise)}</td>
        </tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="6" class="r">Total charges (before GST)</td><td class="r mono">${rupeesFromPaise(m.charges.total_paise)}</td></tr></tfoot>
      </table>
      <div class="note">GST is charged on the tax invoice, not on this receipt.</div>`
    : `<div class="state-note">${esc(m.charges.statement)}</div>`;

  const body = `
${letterhead(m.carrier, 'LORRY RECEIPT', 'Consignment note · non-negotiable',
    `LR date ${dmy(h.lr_date) || '—'}`, h.lr_number, h.status_label)}

<section class="sec">
  <div class="sec-head">Consignment<span class="rhs">${esc(h.status_label)}</span></div>
  <div class="grid">
    ${monoField('LR number', h.lr_number, true)}
    ${field('LR date', esc(dmy(h.lr_date)) || '—', true)}
    ${field('Service', esc(h.mode_label))}
    ${field('Payment', esc(h.payment_mode_label), true)}
    ${monoField('Master air waybill', t.mawb_number)}
    ${monoField('Flight', t.flight_number)}
    ${field('Booked for', m.billing_customer ? `${or(m.billing_customer.name)} <span class="mono">${or(m.billing_customer.code, '')}</span>` : '—')}
    ${field('Raised', `${or(h.created_at_ist)}${h.created_by ? ` · ${esc(h.created_by)}` : ''}`)}
  </div>
</section>

<section class="sec">
  <div class="sec-head">Parties</div>
  <div class="cols2">
    ${partyBlock('Consignor (from)', m.consignor)}
    ${partyBlock('Consignee (to)', m.consignee)}
  </div>
</section>

<section class="sec">
  <div class="sec-head">Cargo<span class="rhs">Chargeable weight decides the freight</span></div>
  <table>
    <thead><tr><th class="c">#</th><th>Packaging</th><th class="r">Pieces</th><th class="r">Length (cm)</th><th class="r">Breadth (cm)</th><th class="r">Height (cm)</th></tr></thead>
    <tbody>${packagesRows}</tbody>
  </table>
  <div class="grid" style="margin-top:6px">
    ${field('Pieces declared', `<span class="num">${or(c.declared_pieces)}</span>`)}
    ${field('Commodity', or(c.commodity))}
    ${field('Gross weight declared', `<span class="num">${kg(c.gross_weight_declared)}</span>`)}
    ${field('Gross weight at pickup', `<span class="num">${kg(c.gross_weight_actual)}</span>`)}
    ${field('Weight at airport', `<span class="num">${kg(c.airport_weight)}</span>`)}
    ${field('Airline-confirmed weight', `<span class="num">${kg(c.airline_confirmed_weight)}</span>`)}
    ${field('Volumetric weight', `<span class="num">${kg(c.volumetric_weight)}</span>`)}
    ${field('Chargeable weight', `<span class="num">${kg(c.chargeable_weight)}</span>`, true)}
  </div>
</section>

<section class="sec">
  <div class="sec-head">Customer references</div>
  <table>
    <thead><tr><th>Customer invoice no.</th><th>E-Way Bill no.</th><th>Part numbers &amp; quantities</th></tr></thead>
    <tbody>${refRows}</tbody>
  </table>
</section>

<section class="sec">
  <div class="sec-head">Transport</div>
  <div class="grid">
    ${field('Origin', `${or(t.origin_city)}${t.origin_code ? ` <span class="mono">${esc(t.origin_code)}</span>` : ''}`, true)}
    ${field('Origin state', or(t.origin_state))}
    ${field('Destination', `${or(t.destination_city)}${t.destination_code ? ` <span class="mono">${esc(t.destination_code)}</span>` : ''}`, true)}
    ${field('Destination state', or(t.destination_state))}
    ${field('Airline', or(t.airline))}
    ${monoField('Flight', t.flight_number)}
    ${monoField('Vehicle', t.vehicle_number)}
    ${field('Driver', `${or(t.driver_name)}${t.driver_phone ? ` <span class="mono">${esc(t.driver_phone)}</span>` : ''}`)}
    ${field('Pickup date', esc(dmy(t.pickup_date)) || '—')}
    ${field('Picked up', or(t.picked_up_at_ist))}
    ${field('Delivered', or(t.delivered_at_ist))}
    ${field('POD received', or(t.pod_received_at_ist))}
  </div>
</section>

<section class="sec">
  <div class="sec-head">Charges<span class="rhs">${esc(m.header.payment_mode_label)}</span></div>
  ${chargeBlock}
</section>

<section class="sec">
  <div class="sec-head">Insurance and special instructions</div>
  <div class="grid g2">
    ${monoField('SFR number', m.flags.sfr_number)}
    ${m.insurance.captured
      ? [
          field('Insurance', 'Insured'),
          field('Insurer', or(m.insurance.insurer_name)),
          monoField('Policy / cover note number', m.insurance.policy_number),
          field('Insured value', m.insurance.insured_value_paise === null ? or(null) : `Rs. ${rupeesFromPaise(m.insurance.insured_value_paise)}`),
        ].join('')
      : field('Insurance', esc(m.insurance.statement))}
  </div>
</section>

<div class="signs">
  <div>
    <div class="role">Consignor</div>
    <div class="hint">Goods handed over as described above.</div>
    <div class="rule"></div><div class="cap">Signature &amp; stamp</div>
  </div>
  <div>
    <div class="role">Driver / carrier</div>
    <div class="hint">Received the packages listed above.</div>
    ${t.driver_name ? `<div class="captured">${esc(t.driver_name)}${t.picked_up_at_ist ? ` · ${esc(t.picked_up_at_ist)} IST` : ''}</div>` : ''}
    <div class="rule"></div><div class="cap">Signature</div>
  </div>
  <div>
    <div class="role">Consignee</div>
    <div class="hint">Received in good order and condition.</div>
    ${t.recipient_name ? `<div class="captured">${esc(t.recipient_name)}${t.delivered_at_ist ? ` · ${esc(t.delivered_at_ist)} IST` : ''}</div>` : ''}
    <div class="rule"></div><div class="cap">Signature, name &amp; date</div>
  </div>
</div>
`;

  return page({
    title: `Lorry receipt ${h.lr_number}`,
    body,
    showPlaceholder: !m.identifiers_verified,
    placeholderNote: 'This lorry receipt is a demonstration document and must not be used to move goods.',
    footLeft: `Carrier’s copy of the consignment note for <span class="mono">${esc(h.lr_number)}</span>. Goods are carried subject to the carrier’s conditions of carriage.<br/>Weights recorded at pickup and by the airline may differ from the declared weight; the chargeable weight above is the one billed.`,
    footRight: generatedFoot(m.generated_at_ist),
    screenNote: 'A4 · print or save as PDF from your browser (⌘P / Ctrl+P).',
  });
}

/* ═════════════════════════════════════════════════ 2 · THE AIR WAYBILL COPY */

export interface AirWaybillModel {
  readonly carrier: Letterhead;
  readonly identifiers_verified: boolean;
  readonly mawb_number: string;
  readonly airline: string | null;
  readonly airline_code: string | null;
  readonly flight_number: string | null;
  readonly origin_city: string | null; readonly origin_code: string | null;
  readonly destination_city: string | null; readonly destination_code: string | null;
  readonly etd_ist: string | null; readonly atd_ist: string | null;
  readonly eta_ist: string | null; readonly ata_ist: string | null;
  readonly mawb_assigned_at_ist: string | null;
  /**
   * ONE house shipment. A master air waybill carries many shipments, often for many customers, so a
   * document handed to a customer states only the customer's own — listing the master's other house
   * records on a customer-facing page would hand one customer the shipment list of the next one
   * (REQ-SEC-04). Aggregate master weight is deliberately absent too: nothing in the platform
   * aggregates it yet (docs/15 A.1 row 2), and inventing it on a document is worse than omitting it.
   */
  readonly shipment: {
    readonly lr_number: string; readonly lr_date: string | null;
    readonly mode_label: string;
    readonly consignor_name: string | null; readonly consignee_name: string | null;
    readonly declared_pieces: number | null; readonly commodity: string | null;
    readonly gross_weight_declared: number | string | null;
    readonly gross_weight_actual: number | string | null;
    readonly airline_confirmed_weight: number | string | null;
    readonly chargeable_weight: number | string | null;
  };
  readonly generated_at_ist: string;
}

export function renderAirWaybillCopy(m: AirWaybillModel): string {
  const s = m.shipment;
  const body = `
${letterhead(m.carrier, 'AIR WAYBILL', 'Carrier record · not the airline original', 'Master air waybill', m.mawb_number,
    m.flight_number ? `Flight ${m.flight_number}` : '')}

<div class="state-note warn">
  <strong>This is Trizel’s record of master air waybill <span class="mono">${esc(m.mawb_number)}</span>, not a scan of the
  airline’s original.</strong> It reproduces the flight, route and weight details the platform holds for your shipment.
  When the airline’s signed copy is uploaded it replaces this page automatically and this notice disappears.
</div>

<section class="sec">
  <div class="sec-head">Master air waybill</div>
  <div class="grid">
    ${monoField('MAWB number', m.mawb_number, true)}
    ${field('Airline', `${or(m.airline)}${m.airline_code ? ` <span class="mono">${esc(m.airline_code)}</span>` : ''}`)}
    ${monoField('Flight', m.flight_number)}
    ${field('MAWB issued', or(m.mawb_assigned_at_ist))}
  </div>
</section>

<section class="sec">
  <div class="sec-head">Routing</div>
  <div class="grid">
    ${field('From', `${or(m.origin_city)}${m.origin_code ? ` <span class="mono">${esc(m.origin_code)}</span>` : ''}`, true)}
    ${field('To', `${or(m.destination_city)}${m.destination_code ? ` <span class="mono">${esc(m.destination_code)}</span>` : ''}`, true)}
    ${field('Departure', m.atd_ist ? `${esc(m.atd_ist)} <span class="note">actual</span>` : m.etd_ist ? `${esc(m.etd_ist)} <span class="note">planned</span>` : '—')}
    ${field('Arrival', m.ata_ist ? `${esc(m.ata_ist)} <span class="note">actual</span>` : m.eta_ist ? `${esc(m.eta_ist)} <span class="note">planned</span>` : '—')}
  </div>
</section>

<section class="sec">
  <div class="sec-head">Your shipment on this air waybill<span class="rhs">Other shipments on the same flight are not listed</span></div>
  <table>
    <thead><tr><th>House record</th><th>LR date</th><th>Service</th><th>Consignor</th><th>Consignee</th><th class="r">Pieces</th><th>Commodity</th></tr></thead>
    <tbody><tr>
      <td class="mono">${esc(s.lr_number)}</td>
      <td>${esc(dmy(s.lr_date)) || '—'}</td>
      <td>${esc(s.mode_label)}</td>
      <td>${or(s.consignor_name)}</td>
      <td>${or(s.consignee_name)}</td>
      <td class="r num">${or(s.declared_pieces)}</td>
      <td>${or(s.commodity)}</td>
    </tr></tbody>
  </table>
  <div class="grid" style="margin-top:6px">
    ${field('Gross weight declared', `<span class="num">${kg(s.gross_weight_declared)}</span>`)}
    ${field('Gross weight at pickup', `<span class="num">${kg(s.gross_weight_actual)}</span>`)}
    ${field('Airline-confirmed weight', `<span class="num">${kg(s.airline_confirmed_weight)}</span>`)}
    ${field('Chargeable weight', `<span class="num">${kg(s.chargeable_weight)}</span>`, true)}
  </div>
</section>
`;

  return page({
    title: `Air waybill ${m.mawb_number} · ${s.lr_number}`,
    body,
    showPlaceholder: !m.identifiers_verified,
    placeholderNote: 'This air waybill record is a demonstration document.',
    footLeft: `Carrier record of master air waybill <span class="mono">${esc(m.mawb_number)}</span> for house record <span class="mono">${esc(s.lr_number)}</span>.<br/>The airline’s own air waybill remains the document of carriage.`,
    footRight: generatedFoot(m.generated_at_ist),
    screenNote: 'A4 · print or save as PDF from your browser (⌘P / Ctrl+P).',
  });
}

/* ═══════════════════════════════════════════════════════ 3 · THE TAX INVOICE */

/** The shape invoiceService.printModel() returns. Declared structurally so this file renders that
 *  model and never re-derives a number from it: every amount below is printed from `display`, which
 *  the invoice service formatted once from integer paise. */
export interface InvoicePrintModel {
  readonly invoice: {
    readonly id: string; readonly number: string | null; readonly kind: string; readonly status: string;
    readonly date: string | null; readonly financial_year: string | null;
    readonly period: { readonly start: string | null; readonly end: string | null } | null;
    readonly currency: string; readonly gst_type: string;
    readonly origin_state: string; readonly destination_state: string;
    readonly place_of_supply: { readonly name: string; readonly code: string | null };
    readonly irn: { readonly value: string | null; readonly status: string; readonly label: string; readonly gsp: string };
    readonly po_reference: string | null; readonly issued_at: string | null; readonly total_in_words: string;
  };
  readonly supplier: {
    readonly legal_name: string | null; readonly gstin: string | null; readonly pan: string | null;
    readonly cin: string | null; readonly lut_number: string | null; readonly address: string | null;
    readonly city: string | null; readonly pin: string | null; readonly state: string | null;
    readonly state_code: string | null; readonly email: string | null; readonly bank_details: string | null;
  };
  readonly recipient: {
    readonly name: string | null; readonly customer_code: string | null; readonly gstin: string | null;
    readonly pan: string | null; readonly billing_address: string | null; readonly city: string | null;
    readonly pin: string | null; readonly state: string | null; readonly state_code: string | null;
  };
  readonly shipments: ReadonlyArray<{
    readonly lr_number: string; readonly mode: string; readonly mawb_number: string | null; readonly flight_number: string | null;
    readonly origin_state: string | null; readonly destination_state: string | null;
    readonly chargeable_weight_kg: number | null;
    readonly customer_invoice_numbers: ReadonlyArray<string>; readonly e_way_bill_numbers: ReadonlyArray<string>;
    readonly sfr_number: string | null;
  }>;
  readonly lines: ReadonlyArray<{
    readonly line_no: number; readonly lr_number: string | null; readonly description: string; readonly sac_code: string | null;
    readonly quantity: number; readonly unit: string; readonly is_disbursement: boolean; readonly gst_rate_pct: number;
    readonly display: { readonly rate: string; readonly taxable: string; readonly cgst: string; readonly sgst: string; readonly igst: string; readonly total: string };
  }>;
  readonly tax_summary: ReadonlyArray<{
    readonly sac_code: string | null; readonly is_disbursement: boolean; readonly gst_rate_pct: number;
    readonly taxable_paise: number; readonly cgst_paise: number; readonly sgst_paise: number; readonly igst_paise: number;
  }>;
  readonly totals: {
    readonly display: {
      readonly taxable: string; readonly disbursement: string; readonly cgst: string; readonly sgst: string;
      readonly igst: string; readonly total_tax: string; readonly grand_total: string;
    };
    readonly in_words: string;
  };
  readonly assumptions: ReadonlyArray<string>;
  readonly warnings: ReadonlyArray<string>;
}

export interface CreditNoteHeader {
  readonly number: string | null;
  readonly date: string | null;
  readonly financial_year: string | null;
  readonly scope: 'full' | 'partial' | string;
  readonly reason_code: string;
  readonly reason: string | null;
  readonly against_invoice_number: string;
  readonly against_invoice_date: string | null;
  readonly issued: boolean;
}

export interface TaxInvoiceRenderOptions {
  readonly identifiers_verified: boolean;
  readonly generated_at_ist: string;
  /** Present when this copy is filed against one LR of a consolidated invoice. */
  readonly for_lr_number?: string | null;
  /**
   * Present when this page is a CREDIT NOTE rather than an invoice.
   *
   * The same template, deliberately. A credit note under CGST s.34 carries the same statutory
   * blocks as the invoice it corrects — both parties' GSTIN and PAN, the place of supply, SAC codes,
   * the per-rate tax summary, the total in words — and reversing them is the point: the recipient
   * has to be able to lay the two pages side by side. A second template would be a second place for
   * the mandatory-field list to fall out of date, which is the argument documentService already
   * makes for not rebuilding the invoice model here.
   */
  readonly credit_note?: CreditNoteHeader | null;
}

export const CREDIT_NOTE_REASON_LABEL: Record<string, string> = {
  rate_error: 'Rate corrected',
  quantity_error: 'Quantity or weight corrected',
  service_not_rendered: 'Service not rendered',
  duplicate_invoice: 'Duplicate invoice',
  post_supply_discount: 'Post-supply discount',
  tax_error: 'Tax treatment corrected',
  other: 'Other',
};

export function renderTaxInvoice(pm: InvoicePrintModel, opts: TaxInvoiceRenderOptions): string {
  const inv = pm.invoice, sup = pm.supplier, rec = pm.recipient;
  const cn = opts.credit_note ?? null;
  const isIgst = inv.gst_type === 'igst';
  const isDraft = cn ? !cn.issued : inv.status !== 'issued';

  const head: Letterhead = {
    legal_name: sup.legal_name, address: sup.address, city: sup.city, pin: sup.pin,
    state: sup.state, gstin: sup.gstin, cin: sup.cin, email: sup.email,
  };

  const taxCols = isIgst
    ? `<th class="r">IGST ${'₹'}</th>`
    : `<th class="r">CGST ${'₹'}</th><th class="r">SGST ${'₹'}</th>`;

  const lineRows = pm.lines.map((l) => `<tr>
    <td class="c num">${esc(l.line_no)}</td>
    <td>${esc(l.description)}${l.lr_number ? `<br/><span class="note">LR <span class="mono">${esc(l.lr_number)}</span></span>` : ''}${l.is_disbursement ? '<br/><span class="note">Disbursement · reimbursed at cost, no GST</span>' : ''}</td>
    <td class="mono">${or(l.sac_code)}</td>
    <td class="r num">${esc(l.quantity)}</td>
    <td>${esc(l.unit)}</td>
    <td class="r mono">${esc(l.display.rate)}</td>
    <td class="r mono">${esc(l.display.taxable)}</td>
    <td class="r num">${esc(l.gst_rate_pct)}%</td>
    ${isIgst ? `<td class="r mono">${esc(l.display.igst)}</td>` : `<td class="r mono">${esc(l.display.cgst)}</td><td class="r mono">${esc(l.display.sgst)}</td>`}
    <td class="r mono">${esc(l.display.total)}</td>
  </tr>`).join('');

  const summaryRows = pm.tax_summary.map((s) => `<tr>
    <td class="mono">${s.is_disbursement ? 'Disbursement' : or(s.sac_code)}</td>
    <td class="r num">${esc(s.gst_rate_pct)}%</td>
    <td class="r mono">${rupeesFromPaise(s.taxable_paise)}</td>
    ${isIgst ? `<td class="r mono">${rupeesFromPaise(s.igst_paise)}</td>`
             : `<td class="r mono">${rupeesFromPaise(s.cgst_paise)}</td><td class="r mono">${rupeesFromPaise(s.sgst_paise)}</td>`}
  </tr>`).join('');

  const shipmentRows = pm.shipments.map((s) => `<tr>
    <td class="mono">${esc(s.lr_number)}</td>
    <td>${esc(MODE_LABEL[s.mode] ?? s.mode)}</td>
    <td class="mono">${or(s.mawb_number)}</td>
    <td class="mono">${or(s.sfr_number)}</td>
    <td class="mono">${or(s.flight_number)}</td>
    <td>${or(s.origin_state)} → ${or(s.destination_state)}</td>
    <td class="r num">${s.chargeable_weight_kg === null ? '—' : `${esc(s.chargeable_weight_kg)} kg`}</td>
    <td class="mono">${s.e_way_bill_numbers.length ? s.e_way_bill_numbers.map(esc).join(', ') : '—'}</td>
    <td class="mono">${s.customer_invoice_numbers.length ? s.customer_invoice_numbers.map(esc).join(', ') : '—'}</td>
  </tr>`).join('');

  const body = `
${cn
    ? letterhead(head, 'CREDIT NOTE', isIgst ? 'Inter-state supply · IGST reversed' : 'Intra-state supply · CGST + SGST reversed',
        cn.date ? `Credit note date ${dmy(cn.date)}` : 'Not yet issued',
        cn.number ?? 'DRAFT — no number until issued',
        cn.financial_year ? `FY ${cn.financial_year}` : '')
    : letterhead(head, 'TAX INVOICE', isIgst ? 'Inter-state supply · IGST' : 'Intra-state supply · CGST + SGST',
        inv.date ? `Invoice date ${dmy(inv.date)}` : 'Not yet issued',
        inv.number ?? 'DRAFT — no number until issued',
        inv.financial_year ? `FY ${inv.financial_year}` : '')}

${isDraft
    ? `<div class="draft-strip">DRAFT — this ${cn ? 'credit note' : 'invoice'} has not been issued. It carries no ${cn ? 'credit note' : 'invoice'} number and no legal effect.</div>`
    : ''}

${cn ? `<section class="sec">
  <div class="sec-head">Issued against</div>
  <div class="grid g4">
    ${field('Original tax invoice', `<span class="mono">${esc(cn.against_invoice_number)}</span>`)}
    ${field('Invoice date', esc(dmy(cn.against_invoice_date)))}
    ${field('Extent', cn.scope === 'full' ? 'Full reversal' : 'Partial credit')}
    ${field('Reason', esc(CREDIT_NOTE_REASON_LABEL[cn.reason_code] ?? cn.reason_code))}
  </div>
  ${cn.reason ? `<div class="note" style="margin-top:2mm">${esc(cn.reason)}</div>` : ''}
  <div class="note" style="margin-top:2mm">Issued under section 34 of the CGST Act. The tax shown below is the tax charged on the
  original invoice and is reversed at the same rate and the same place of supply.</div>
</section>` : ''}

<section class="sec">
  <div class="sec-head">Supplier and recipient</div>
  <div class="cols2">
    <div>
      <div class="party-role">Supplier</div>
      <div class="party-name">${or(sup.legal_name)}</div>
      <div class="party-addr">${[sup.address, [sup.city, sup.pin].filter(Boolean).join(' '), sup.state].filter(Boolean).map(esc).join('\n')}</div>
      <div class="party-reg">
        <span class="lbl">GSTIN</span> <span class="mono">${or(sup.gstin)}</span> &nbsp;·&nbsp;
        <span class="lbl">State code</span> <span class="mono">${or(sup.state_code)}</span><br/>
        <span class="lbl">PAN</span> <span class="mono">${or(sup.pan)}</span> &nbsp;·&nbsp;
        <span class="lbl">CIN</span> <span class="mono">${or(sup.cin)}</span><br/>
        <span class="lbl">LUT</span> <span class="mono">${or(sup.lut_number)}</span>
      </div>
    </div>
    <div>
      <div class="party-role">Bill to (recipient)</div>
      <div class="party-name">${or(rec.name)}${rec.customer_code ? ` <span class="mono note">${esc(rec.customer_code)}</span>` : ''}</div>
      <div class="party-addr">${[rec.billing_address, [rec.city, rec.pin].filter(Boolean).join(' '), rec.state].filter(Boolean).map(esc).join('\n')}</div>
      <div class="party-reg">
        <span class="lbl">GSTIN</span> <span class="mono">${or(rec.gstin)}</span> &nbsp;·&nbsp;
        <span class="lbl">State code</span> <span class="mono">${or(rec.state_code)}</span><br/>
        <span class="lbl">PAN</span> <span class="mono">${or(rec.pan)}</span>
      </div>
    </div>
  </div>
</section>

<section class="sec">
  <div class="sec-head">Invoice</div>
  <div class="grid">
    ${monoField('Invoice number', inv.number ?? 'DRAFT', true)}
    ${field('Invoice date', esc(dmy(inv.date)) || '—', true)}
    ${field('Type', inv.kind === 'consolidated' ? 'Consolidated' : 'Individual shipment')}
    ${field('Period', inv.period ? `${esc(dmy(inv.period.start))} → ${esc(dmy(inv.period.end))}` : '—')}
    ${field('Place of supply', `${or(inv.place_of_supply.name)} <span class="mono">${or(inv.place_of_supply.code, '')}</span>`, true)}
    ${field('Supply', isIgst ? 'Inter-state · IGST' : 'Intra-state · CGST + SGST')}
    ${monoField('Purchase order', inv.po_reference)}
    ${field('Currency', esc(inv.currency))}
  </div>
</section>

<section class="sec">
  <div class="sec-head">Shipments covered<span class="rhs">${pm.shipments.length} house record${pm.shipments.length === 1 ? '' : 's'}</span></div>
  <table>
    <thead><tr><th>LR number</th><th>Service</th><th>MAWB</th><th>SFR</th><th>Flight</th><th>Route</th><th class="r">Chargeable</th><th>E-Way Bill</th><th>Your invoice no.</th></tr></thead>
    <tbody>${shipmentRows}</tbody>
  </table>
</section>

<section class="sec">
  <div class="sec-head">Charges</div>
  <table>
    <thead><tr><th class="c">#</th><th>Description</th><th>SAC</th><th class="r">Qty</th><th>Unit</th><th class="r">Rate ${'₹'}</th><th class="r">Taxable ${'₹'}</th><th class="r">GST</th>${taxCols}<th class="r">Line total ${'₹'}</th></tr></thead>
    <tbody>${lineRows}</tbody>
  </table>
</section>

<section class="sec">
  <div class="sec-head">Tax summary by SAC</div>
  <div class="cols2">
    <div style="padding:0">
      <table>
        <thead><tr><th>SAC</th><th class="r">Rate</th><th class="r">Taxable ${'₹'}</th>${isIgst ? `<th class="r">IGST ${'₹'}</th>` : `<th class="r">CGST ${'₹'}</th><th class="r">SGST ${'₹'}</th>`}</tr></thead>
        <tbody>${summaryRows}</tbody>
      </table>
    </div>
    <div style="padding:0">
      <table>
        <tbody>
          <tr><td>Taxable value</td><td class="r mono">${esc(pm.totals.display.taxable)}</td></tr>
          <tr><td>Disbursements (reimbursed at cost, no GST)</td><td class="r mono">${esc(pm.totals.display.disbursement)}</td></tr>
          ${isIgst
            ? `<tr><td>IGST</td><td class="r mono">${esc(pm.totals.display.igst)}</td></tr>`
            : `<tr><td>CGST</td><td class="r mono">${esc(pm.totals.display.cgst)}</td></tr>
               <tr><td>SGST</td><td class="r mono">${esc(pm.totals.display.sgst)}</td></tr>`}
          <tr><td>Total tax</td><td class="r mono">${esc(pm.totals.display.total_tax)}</td></tr>
        </tbody>
        <tfoot><tr><td>Invoice total (${esc(inv.currency)})</td><td class="r mono">${esc(pm.totals.display.grand_total)}</td></tr></tfoot>
      </table>
    </div>
  </div>
  <div class="state-note"><b>Amount in words:</b> ${esc(pm.totals.in_words)}</div>
</section>

<section class="sec">
  <div class="sec-head">E-invoicing (IRN)</div>
  <div class="state-note warn">
    <b>IRN-ready, not filed.</b> This invoice carries every field the Invoice Registration Portal requires and the
    platform holds the IRN payload for it, but ${inv.irn.gsp === 'none'
      ? 'no GST Suvidha Provider is connected yet'
      : `it has not yet been filed through the GST Suvidha Provider (${esc(inv.irn.gsp)})`}, so no Invoice Reference Number
    or signed QR code has been obtained. IRN: <span class="mono">${or(inv.irn.value, 'not filed')}</span>.
  </div>
</section>

${sup.bank_details ? `<section class="sec">
  <div class="sec-head">Payment</div>
  <div class="grid g2">
    ${field('Bank details', esc(sup.bank_details))}
    ${field('Accounts contact', or(sup.email))}
  </div>
</section>` : ''}

<div class="signs" style="grid-template-columns: 2fr 1fr">
  <div>
    <div class="role">Declaration</div>
    <div class="hint">${cn
      ? 'We declare that this credit note is issued against the tax invoice named above, that the tax reversed is the tax charged on it, and that all particulars are true and correct.'
      : 'We declare that this invoice shows the actual price of the services described and that all particulars are true and correct.'}</div>
  </div>
  <div>
    <div class="role">For ${or(sup.legal_name, 'the supplier')}</div>
    <div class="rule"></div><div class="cap">Authorised signatory</div>
  </div>
</div>
`;

  const assumptions = pm.assumptions.map((a) => esc(a)).join('<br/>');
  return page({
    title: cn
      ? `Credit note ${cn.number ?? 'DRAFT'}${opts.for_lr_number ? ` · ${opts.for_lr_number}` : ''}`
      : `Tax invoice ${inv.number ?? 'DRAFT'}${opts.for_lr_number ? ` · ${opts.for_lr_number}` : ''}`,
    body,
    showPlaceholder: !opts.identifiers_verified,
    placeholderNote: cn
      ? 'This is a demonstration credit note. It must not be filed, claimed against, or treated as a reversal of any supply.'
      : 'This is a demonstration tax invoice. It must not be filed, claimed against, or treated as evidence of a supply.',
    footLeft: `${assumptions}`,
    footRight: generatedFoot(opts.generated_at_ist),
    screenNote: 'A4 · print or save as PDF from your browser (⌘P / Ctrl+P).',
  });
}

/**
 * A credit note, rendered by the invoice template with the credit-note header supplied.
 *
 * Deliberately one line: "render it the same way" is a requirement, not a convenience. Both pages
 * are statutory documents that a recipient reads together, both must carry every mandatory field,
 * and both must carry the placeholder-registration banner while `supplier.identifiers_verified` is
 * false — which they do here by construction, because it is the same `page()` call.
 */
export function renderCreditNote(pm: InvoicePrintModel, opts: TaxInvoiceRenderOptions & { credit_note: CreditNoteHeader }): string {
  return renderTaxInvoice(pm, opts);
}
