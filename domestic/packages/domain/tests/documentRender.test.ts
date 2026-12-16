/**
 * TRZ-DOC · what the three documents SAY.
 *
 * Every assertion below is about content: a field that docs/01 §6.2 or docs/01 §14 requires is on
 * the page, in the section it belongs to, with the value it was given. "It produced bytes" is never
 * the test — a template that silently dropped the E-Way Bill numbers would produce bytes happily.
 *
 * The templates are pure functions over plain objects, so these run with no database and no server.
 * The database half (does the right model reach them, does the customer's door open) is
 * packages/domain/tests/documentService.integration.test.ts.
 */
import { describe, it, expect } from 'vitest';
import {
  DOCUMENT_RENDER_VERSION, dmy, esc, rupeesFromPaise,
  renderAirWaybillCopy, renderLorryReceipt, renderTaxInvoice,
  type AirWaybillModel, type InvoicePrintModel, type LorryReceiptModel,
} from '../src/documentRender';
import { NOT_INSURED_STATEMENT, chargeVisibility } from '../src/documentService';

/** Position of a needle, so "A comes before B" is expressible. -1 when absent. */
const at = (html: string, needle: string) => html.indexOf(needle);
/** Strip tags for the "is this word on the page at all" assertions. */
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/* ─────────────────────────────────────────────────────────────────── fixtures */

const CARRIER = {
  legal_name: 'Broekman Demo Logistics Private Limited',
  address: 'Plot 7, Cargo Terminal Road, Meenambakkam',
  city: 'Chennai', pin: '600027', state: 'Tamil Nadu',
  gstin: '33AAACB0000B1Z9', cin: 'U63090TN2026PTC000000', email: 'accounts@broekman-demo.local',
};

const LR: LorryReceiptModel = {
  carrier: CARRIER,
  identifiers_verified: false,
  header: {
    lr_number: 'BLIS/MAA/26/000954', lr_date: '2026-08-19', status: 'pod_received', status_label: 'POD received',
    mode: 'air_d2d', mode_label: 'Air · door to door', payment_mode: 'to_pay', payment_mode_label: 'To pay',
    created_at_ist: '19-08-2026 09:12', created_by: 'Priya S', branch: 'MAA',
  },
  billing_customer: { name: 'Coastal Polymers Pvt Ltd', code: 'DEMO-C3' },
  consignor: { name: 'Coastal Polymers Pvt Ltd', address: 'Sipcot Phase II, Hosur', pin: '635109', gstin: '33AAACC3333C1ZP' },
  consignee: { name: 'Konkan Packaging', address: 'Taloja MIDC, Navi Mumbai', pin: '410208', gstin: '27AAACK9999K1Z8' },
  cargo: {
    declared_pieces: 3, gross_weight_declared: 74, gross_weight_actual: 74, airport_weight: 74.5,
    airline_confirmed_weight: 75, volumetric_weight: 66, chargeable_weight: 75, commodity: 'Polymer granules',
    packages: [{ pieces: 3, length_cm: 55, breadth_cm: 45, height_cm: 40, packaging: 'Carton' }],
  },
  references: [{
    customer_invoice_number: 'CP/INV/26-27/0921', e_way_bill_number: '441122338899',
    part_numbers: ['CP-RES-4418', 'CP-PLY-2201'], quantities: [2, 1],
  }],
  transport: {
    origin_city: 'Chennai', origin_code: 'MAA', origin_state: 'Tamil Nadu',
    destination_city: 'Mumbai', destination_code: 'BOM', destination_state: 'Maharashtra',
    airline: 'IndiGo', flight_number: '6E-332', mawb_number: '098-44556677',
    vehicle_number: 'TN 09 BX 4412', driver_name: 'Ravi Kumar', driver_phone: '+919840012345',
    pickup_date: '2026-08-19', picked_up_at_ist: '19-08-2026 16:05',
    delivered_at_ist: '20-08-2026 18:05', recipient_name: 'S Bhosale', pod_received_at_ist: '20-08-2026 22:05',
  },
  charges: {
    visible: true, statement: 'To pay · collectable from the consignee on delivery.',
    lines: [
      { line_no: 1, charge_code: 'FREIGHT', description: 'Air freight (75 kg chargeable)', sac_code: '996531', quantity: 75, unit: 'KG', rate_paise: 7800, amount_paise: 585000, is_disbursement: false },
      { line_no: 2, charge_code: 'MATHADI', description: 'Mathadi charges', sac_code: null, quantity: 1, unit: 'SHIPMENT', rate_paise: 15000, amount_paise: 15000, is_disbursement: true },
    ],
    total_paise: 600000,
  },
  flags: { sfr_number: 'SFR/ZF/2026/0042' },
  insurance: {
    captured: false,
    statement: NOT_INSURED_STATEMENT,
    insurer_name: null, policy_number: null, insured_value_paise: null,
  },
  generated_at_ist: '23-08-2026 10:30',
};

const MAWB: AirWaybillModel = {
  carrier: CARRIER,
  identifiers_verified: false,
  mawb_number: '098-44556677', airline: 'IndiGo', airline_code: '6E', flight_number: '6E-332',
  origin_city: 'Chennai', origin_code: 'MAA', destination_city: 'Mumbai', destination_code: 'BOM',
  etd_ist: '20-08-2026 02:10', atd_ist: '20-08-2026 02:35', eta_ist: '20-08-2026 04:15', ata_ist: null,
  mawb_assigned_at_ist: '19-08-2026 21:40',
  shipment: {
    lr_number: 'BLIS/MAA/26/000954', lr_date: '2026-08-19', mode_label: 'Air · door to door',
    consignor_name: 'Coastal Polymers Pvt Ltd', consignee_name: 'Konkan Packaging',
    declared_pieces: 3, commodity: 'Polymer granules',
    gross_weight_declared: 74, gross_weight_actual: 74, airline_confirmed_weight: 75, chargeable_weight: 75,
  },
  generated_at_ist: '23-08-2026 10:30',
};

const INVOICE: InvoicePrintModel = {
  invoice: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', number: 'BLI/26-27/000001', kind: 'individual', status: 'issued',
    date: '2026-08-23', financial_year: '2026-27', period: null, currency: 'INR', gst_type: 'igst',
    origin_state: 'Tamil Nadu', destination_state: 'Maharashtra',
    place_of_supply: { name: 'Maharashtra', code: '27' },
    irn: { value: null, status: 'pending_gsp', label: 'IRN pending GSP', gsp: 'none' },
    po_reference: 'PO-CP-2026-021', issued_at: '2026-08-23T05:00:00.000Z',
    total_in_words: 'Rupees Eight Thousand One Hundred Seventy Four Only',
  },
  supplier: {
    legal_name: CARRIER.legal_name, gstin: CARRIER.gstin, pan: 'AAACB0000B', cin: CARRIER.cin,
    lut_number: null, address: CARRIER.address, city: 'Chennai', pin: '600027', state: 'Tamil Nadu',
    state_code: '33', email: CARRIER.email, bank_details: 'Demo Bank · A/c 000000000000 · IFSC DEMO0000001',
  },
  recipient: {
    name: 'Coastal Polymers Pvt Ltd', customer_code: 'DEMO-C3', gstin: '33AAACC3333C1ZP', pan: 'AAACC3333C',
    billing_address: 'Sipcot Industrial Complex, Phase II, Hosur', city: 'Hosur', pin: '635109',
    state: 'Tamil Nadu', state_code: '33',
  },
  shipments: [{
    lr_number: 'BLIS/MAA/26/000954', mode: 'air_d2d', mawb_number: '098-44556677', flight_number: '6E-332',
    origin_state: 'Tamil Nadu', destination_state: 'Maharashtra', chargeable_weight_kg: 75,
    customer_invoice_numbers: ['CP/INV/26-27/0921'], e_way_bill_numbers: ['441122338899'], sfr_number: 'SFR/ZF/2026/0042',
  }],
  lines: [
    {
      line_no: 1, lr_number: 'BLIS/MAA/26/000954', description: 'Air freight (75 kg chargeable)', sac_code: '996531',
      quantity: 75, unit: 'KG', is_disbursement: false, gst_rate_pct: 18,
      display: { rate: '78.00', taxable: '5,850.00', cgst: '0.00', sgst: '0.00', igst: '1,053.00', total: '6,903.00' },
    },
    {
      line_no: 2, lr_number: 'BLIS/MAA/26/000954', description: 'Mathadi charges', sac_code: null,
      quantity: 1, unit: 'SHIPMENT', is_disbursement: true, gst_rate_pct: 0,
      display: { rate: '150.00', taxable: '150.00', cgst: '0.00', sgst: '0.00', igst: '0.00', total: '150.00' },
    },
  ],
  tax_summary: [
    { sac_code: '996531', is_disbursement: false, gst_rate_pct: 18, taxable_paise: 585000, cgst_paise: 0, sgst_paise: 0, igst_paise: 105300 },
    { sac_code: null, is_disbursement: true, gst_rate_pct: 0, taxable_paise: 15000, cgst_paise: 0, sgst_paise: 0, igst_paise: 0 },
  ],
  totals: {
    display: { taxable: '6,800.00', disbursement: '150.00', cgst: '0.00', sgst: '0.00', igst: '1,224.00', total_tax: '1,224.00', grand_total: '8,174.00' },
    in_words: 'Rupees Eight Thousand One Hundred Seventy Four Only',
  },
  assumptions: ['E-invoicing: the IRN payload is prepared, and an IRN is obtained only once a GST Suvidha Provider files it'],
  warnings: [],
};

/* ──────────────────────────────────────────────────────────── pure helpers */

describe('the primitives a printed document is built from', () => {
  it('escapes anything that came out of the database', () => {
    expect(esc(`<script>alert("x")</script>`)).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(esc("O'Brien & Sons")).toBe('O&#39;Brien &amp; Sons');
    expect(esc(null)).toBe('');
  });

  it('formats integer paise with Indian grouping and never touches a float', () => {
    expect(rupeesFromPaise(12345678)).toBe('1,23,456.78');
    expect(rupeesFromPaise(600000)).toBe('6,000.00');
    expect(rupeesFromPaise(5)).toBe('0.05');
    expect(rupeesFromPaise(0)).toBe('0.00');
    expect(rupeesFromPaise(-15000)).toBe('-150.00');
    // 5708 + 100044 in paise is exact; the same sum in rupees as floats is 6708.4400000000005
    expect(rupeesFromPaise(5708 + 100044)).toBe('1,057.52');
  });

  it('prints a date without ever constructing a Date (the FIN one-day-early defect)', () => {
    expect(dmy('2026-04-01')).toBe('01-04-2026');
    expect(dmy('2026-12-31')).toBe('31-12-2026');
    expect(dmy(null)).toBe('');
  });
});

/* ────────────────────────────────────────────── 1 · the lorry receipt */

describe('the lorry receipt · docs/01 §6.2, the form Broekman hands over today', () => {
  const html = renderLorryReceipt(LR);

  it('is an A4 print document, not a screen that happens to print', () => {
    expect(html).toContain('@page { size: A4 portrait;');
    expect(html).toContain('@media print');
    expect(html).toContain('print-color-adjust: exact');
    expect(html).toMatch(/<title>Lorry receipt BLIS\/MAA\/26\/000954<\/title>/);
  });

  it('carries the header section: number, date, mode, payment term, master link, status', () => {
    const t = text(html);
    expect(t).toContain('LORRY RECEIPT');
    expect(t).toContain('BLIS/MAA/26/000954');
    expect(t).toContain('19-08-2026');
    expect(t).toContain('Air · door to door');
    expect(t).toContain('To pay');
    expect(t).toContain('098-44556677');           // the master shipment link
    expect(t).toContain('POD received');
    expect(t).toContain('Priya S');                // created by
  });

  it('carries both parties in full: name, address, PIN and GSTIN', () => {
    const t = text(html);
    for (const v of ['Coastal Polymers Pvt Ltd', 'Sipcot Phase II, Hosur', '635109', '33AAACC3333C1ZP',
      'Konkan Packaging', 'Taloja MIDC, Navi Mumbai', '410208', '27AAACK9999K1Z8']) {
      expect(t, v).toContain(v);
    }
  });

  it('carries the cargo section: packages with dimensions, and all six weights', () => {
    const t = text(html);
    expect(t).toContain('Carton');
    expect(t).toContain('55');                     // length
    expect(t).toContain('Polymer granules');
    expect(t).toContain('74 kg');                  // declared and actual
    expect(t).toContain('74.5 kg');                // at airport
    expect(t).toContain('75 kg');                  // airline-confirmed and chargeable
    expect(t).toContain('66 kg');                  // volumetric
    expect(t).toContain('Chargeable weight');
  });

  it('carries the customer references, E-Way Bill numbers and part quantities', () => {
    const t = text(html);
    expect(t).toContain('CP/INV/26-27/0921');
    expect(t).toContain('441122338899');
    expect(t).toContain('CP-RES-4418 × 2');
    expect(t).toContain('CP-PLY-2201 × 1');
  });

  it('carries the transport section: route, airline, flight, MAWB, vehicle, driver and the dates', () => {
    const t = text(html);
    for (const v of ['Chennai', 'MAA', 'Mumbai', 'BOM', 'Tamil Nadu', 'Maharashtra', 'IndiGo', '6E-332',
      'TN 09 BX 4412', 'Ravi Kumar', '19-08-2026 16:05', '20-08-2026 18:05', '20-08-2026 22:05']) {
      expect(t, v).toContain(v);
    }
  });

  it('carries the special flags and states plainly that the LR is not insured', () => {
    const t = text(html);
    expect(t).toContain('SFR/ZF/2026/0042');
    expect(t).toContain('Not insured');
  });

  it('prints no internal reference: the statements the service fills in name no doc or section (#437)', () => {
    const printed = [
      NOT_INSURED_STATEMENT,
      ...(['to_pay', 'to_be_billed', 'prepaid'] as const).flatMap((m) => [0, 2].map((n) => chargeVisibility(m, n).statement)),
    ];
    for (const s of printed) {
      expect(s, s).not.toMatch(/docs\/|§|section \d/i);
    }
    const t = text(html);
    expect(t).not.toMatch(/docs\/\d|§/);
  });

  it('prints the recorded cover instead of the statement when the LR is insured', () => {
    const insured = text(renderLorryReceipt({
      ...LR,
      insurance: {
        captured: true, statement: null,
        insurer_name: 'ICICI Lombard General Insurance', policy_number: 'ICICI/CGO/2026/771234',
        insured_value_paise: 8500000,
      },
    }));
    expect(insured).toContain('ICICI Lombard General Insurance');
    expect(insured).toContain('ICICI/CGO/2026/771234');
    expect(insured).toContain('85,000.00');
    expect(insured).not.toContain('Not insured');
  });

  it('has the three signature blocks a paper LR has, and pre-fills the two the platform witnessed', () => {
    const t = text(html);
    expect(t).toContain('Consignor');
    expect(t).toContain('Driver / carrier');
    expect(t).toContain('Consignee');
    expect(t).toContain('Received in good order and condition');
    expect(t).toContain('S Bhosale');              // the recipient the delivery module captured
    expect(t).toContain('Ravi Kumar');
  });

  it('keeps the reading order of the form the staff already know (docs/01 §6.2 order)', () => {
    const order = ['>Consignment<', '>Parties<', '>Cargo<', '>Customer references<', '>Transport<', '>Charges<',
      '>Insurance and special instructions<'];
    const positions = order.map((s) => at(html, s));
    expect(positions.every((p) => p > 0), `missing: ${order.filter((s, i) => positions[i]! < 0).join(', ')}`).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('shows the charges on a TO PAY consignment, because the consignee is the one paying', () => {
    const t = text(html);
    expect(t).toContain('996531');                 // SAC on the freight line
    expect(t).toContain('5,850.00');
    expect(t).toContain('Total charges (before GST)');
    expect(t).toContain('6,000.00');
    expect(t).toContain('disbursement, no GST');
  });

  it('withholds them on PREPAID and TO BE BILLED, and says which term applies instead', () => {
    for (const [mode, label, phrase] of [
      ['prepaid', 'Prepaid', 'settled by the account holder'],
      ['to_be_billed', 'To be billed', 'raised on the tax invoice'],
    ] as const) {
      const t = text(renderLorryReceipt({
        ...LR,
        header: { ...LR.header, payment_mode: mode, payment_mode_label: label },
        charges: { visible: false, statement: `x · ${phrase} and are not printed here.`, lines: LR.charges.lines, total_paise: 600000 },
      }));
      expect(t, mode).toContain(phrase);
      expect(t, `${mode} must not print an amount`).not.toContain('5,850.00');
      expect(t, `${mode} must not print a total`).not.toContain('Total charges (before GST)');
    }
  });

  it('never prints a buy-side cost, a vendor or a margin, in any payment mode', () => {
    const t = text(html).toLowerCase();
    for (const forbidden of ['cost', 'vendor', 'gross profit', 'margin', 'buy rate', 'transporter']) {
      expect(t, forbidden).not.toContain(forbidden);
    }
  });

  it('warns, unmissably, while the supplier registrations are placeholders', () => {
    const t = text(html);
    expect(t).toContain('PLACEHOLDER REGISTRATION NUMBERS — NOT A VALID DOCUMENT');
    expect(html).toContain('class="watermark"');
    expect(html).toContain('class="placeholder-strip"');
    // it says who clears it, in words: the customer reads this page, so no config key
    expect(t).toContain('confirmed against the real filings in Settings');
    expect(t).not.toContain('supplier.identifiers_verified');
  });

  it('drops the warning and the watermark once the founder confirms the registrations', () => {
    const clean = renderLorryReceipt({ ...LR, identifiers_verified: true });
    expect(text(clean)).not.toContain('PLACEHOLDER');
    expect(clean).not.toContain('class="watermark"');
    expect(text(clean)).toContain('BLIS/MAA/26/000954');   // and everything else is unchanged
  });

  it('stamps the template version it was rendered by', () => {
    expect(html).toContain(DOCUMENT_RENDER_VERSION);
  });
});

/* ────────────────────────────────────────── 2 · the air waybill copy */

describe('the air waybill copy · Trizel\'s record, and it says so', () => {
  const html = renderAirWaybillCopy(MAWB);

  it('states in the document itself that it is not the airline\'s original', () => {
    const t = text(html);
    expect(t).toContain('not a scan of the');
    expect(t).toContain('airline’s original');
    expect(t).toContain('When the airline’s signed copy is uploaded it replaces this page');
  });

  it('carries the MAWB details Trizel actually holds: number, carrier, flight, route, times', () => {
    const t = text(html);
    for (const v of ['098-44556677', 'IndiGo', '6E', '6E-332', 'Chennai', 'MAA', 'Mumbai', 'BOM',
      '20-08-2026 02:35', '20-08-2026 04:15', '19-08-2026 21:40']) {
      expect(t, v).toContain(v);
    }
  });

  it('marks a departure that has happened as actual and an arrival that has not as planned', () => {
    const t = text(html);
    expect(t).toContain('actual');
    expect(t).toContain('planned');
  });

  it('carries this shipment\'s pieces and every weight, including the chargeable one', () => {
    const t = text(html);
    expect(t).toContain('Polymer granules');
    expect(t).toContain('74 kg');
    expect(t).toContain('75 kg');
    expect(t).toContain('Chargeable weight');
  });

  it('lists ONLY the customer\'s own house record, never the master\'s other shipments', () => {
    const t = text(html);
    expect(t).toContain('BLIS/MAA/26/000954');
    expect(t).toContain('Other shipments on the same flight are not listed');
    expect(t).not.toMatch(/BLIS\/MAA\/26\/0009(?!54)/);
  });

  it('is A4 and carries the placeholder warning until the registrations are confirmed', () => {
    expect(html).toContain('@page { size: A4 portrait;');
    expect(text(html)).toContain('PLACEHOLDER REGISTRATION NUMBERS');
    expect(text(renderAirWaybillCopy({ ...MAWB, identifiers_verified: true }))).not.toContain('PLACEHOLDER');
  });
});

/* ───────────────────────────────────────────── 3 · the tax invoice */

describe('the tax invoice · every mandatory field of docs/01 §14', () => {
  const html = renderTaxInvoice(INVOICE, { identifiers_verified: false, generated_at_ist: '23-08-2026 10:30' });
  const t = text(html);

  it('names itself a tax invoice and carries number, date and financial year', () => {
    expect(t).toContain('TAX INVOICE');
    expect(t).toContain('BLI/26-27/000001');
    expect(t).toContain('23-08-2026');
    expect(t).toContain('FY 2026-27');
  });

  it('carries the supplier block: legal name, address, GSTIN, PAN, CIN, state code', () => {
    for (const v of ['Broekman Demo Logistics Private Limited', 'Plot 7, Cargo Terminal Road, Meenambakkam',
      '33AAACB0000B1Z9', 'AAACB0000B', 'U63090TN2026PTC000000', 'State code']) {
      expect(t, v).toContain(v);
    }
  });

  it('carries the recipient block: name, billing address, GSTIN, PAN', () => {
    for (const v of ['Coastal Polymers Pvt Ltd', 'DEMO-C3', 'Sipcot Industrial Complex, Phase II, Hosur',
      '33AAACC3333C1ZP', 'AAACC3333C']) {
      expect(t, v).toContain(v);
    }
  });

  it('carries the place of supply with its GST state code, and names the split it applies', () => {
    expect(t).toContain('Place of supply');
    expect(t).toContain('Maharashtra');
    expect(t).toContain('27');
    expect(t).toContain('Inter-state supply · IGST');
  });

  it('prints an IGST invoice with IGST columns only, and never CGST or SGST columns', () => {
    expect(html).toContain('IGST ₹');
    expect(html).not.toContain('CGST ₹');
    expect(html).not.toContain('SGST ₹');
  });

  it('prints a CGST + SGST invoice with both columns when the supply is intra-state', () => {
    const intra = renderTaxInvoice({
      ...INVOICE,
      invoice: { ...INVOICE.invoice, gst_type: 'cgst_sgst', destination_state: 'Tamil Nadu', place_of_supply: { name: 'Tamil Nadu', code: '33' } },
      lines: INVOICE.lines.map((l) => ({ ...l, display: { ...l.display, cgst: '526.50', sgst: '526.50', igst: '0.00' } })),
      totals: { ...INVOICE.totals, display: { ...INVOICE.totals.display, cgst: '612.00', sgst: '612.00', igst: '0.00' } },
    }, { identifiers_verified: false, generated_at_ist: '23-08-2026 10:30' });
    expect(intra).toContain('CGST ₹');
    expect(intra).toContain('SGST ₹');
    expect(intra).not.toContain('IGST ₹');
    expect(text(intra)).toContain('Intra-state supply · CGST + SGST');
  });

  it('carries the SAC code on every taxed line and no SAC on the disbursement', () => {
    expect(t).toContain('996531');
    expect(t).toContain('Disbursement · reimbursed at cost, no GST');
    // the disbursement's own summary row is labelled, not given a SAC
    expect(t).toContain('Disbursement');
  });

  it('carries the tax summary by SAC and rate, and the totals that tie to it', () => {
    for (const v of ['Tax summary by SAC', '5,850.00', '1,053.00', 'Taxable value', '6,800.00',
      'Disbursements', '150.00', 'Total tax', '1,224.00', 'Invoice total', '8,174.00']) {
      expect(t, v).toContain(v);
    }
  });

  it('carries the total in words', () => {
    expect(t).toContain('Amount in words');
    expect(t).toContain('Rupees Eight Thousand One Hundred Seventy Four Only');
  });

  it('carries the PO reference the proposal promises on every invoice', () => {
    expect(t).toContain('Purchase order');
    expect(t).toContain('PO-CP-2026-021');
  });

  it('names the shipments it covers, with their MAWB, route, chargeable weight and E-Way Bills', () => {
    for (const v of ['BLIS/MAA/26/000954', '098-44556677', '6E-332', 'Tamil Nadu → Maharashtra',
      '75 kg', '441122338899', 'CP/INV/26-27/0921']) {
      expect(t, v).toContain(v);
    }
    expect(t).toContain('SFR/ZF/2026/0042');
    expect(t).toContain('Air · door to door');           // the service in words, not the enum
    expect(t).not.toContain('air_d2d');
  });

  it('says the IRN block is READY and NOT FILED, and gives the reason in words', () => {
    expect(t).toContain('IRN-ready, not filed');
    expect(t).toContain('no GST Suvidha Provider is connected yet');
    expect(t).toContain('no Invoice Reference Number');
    // the page is read by the customer's finance team: no config key, no assumption id
    expect(t).not.toContain('gst.gsp');
    expect(t).not.toMatch(/ASM-\d/);
  });

  it('names the GST Suvidha Provider when one is configured, instead of saying none is connected', () => {
    const viaGsp = text(renderTaxInvoice({
      ...INVOICE, invoice: { ...INVOICE.invoice, irn: { ...INVOICE.invoice.irn, gsp: 'ExampleGSP' } },
    }, { identifiers_verified: true, generated_at_ist: '23-08-2026 10:30' }));
    expect(viaGsp).toContain('IRN-ready, not filed');
    expect(viaGsp).toContain('not yet been filed through the GST Suvidha Provider (ExampleGSP)');
    expect(viaGsp).not.toContain('connected yet');
  });

  it('marks a DRAFT as a draft and refuses to show it an invoice number', () => {
    const draft = renderTaxInvoice({
      ...INVOICE, invoice: { ...INVOICE.invoice, status: 'draft', number: null, date: null, financial_year: null },
    }, { identifiers_verified: true, generated_at_ist: '23-08-2026 10:30' });
    const dt = text(draft);
    expect(dt).toContain('DRAFT');
    expect(dt).toContain('carries no invoice number and no legal effect');
    expect(dt).not.toContain('BLI/26-27/000001');
  });

  it('warns, unmissably, that the GSTIN, PAN and CIN on it are invented', () => {
    expect(t).toContain('PLACEHOLDER REGISTRATION NUMBERS — NOT A VALID DOCUMENT');
    expect(t).toContain('must not be filed, claimed against, or treated as evidence of a supply');
    expect(html).toContain('class="watermark"');
  });

  it('never prints a buy-side cost, a vendor or a margin', () => {
    const lower = t.toLowerCase();
    for (const forbidden of ['vendor', 'gross profit', 'margin', 'buy rate', 'transporter']) {
      expect(lower, forbidden).not.toContain(forbidden);
    }
  });

  it('is A4 and stamps its template version', () => {
    expect(html).toContain('@page { size: A4 portrait;');
    expect(html).toContain(DOCUMENT_RENDER_VERSION);
  });
});
