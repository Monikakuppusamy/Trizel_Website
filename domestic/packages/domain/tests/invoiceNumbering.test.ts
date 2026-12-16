/**
 * FIN lane · the pure pieces of the invoice chain: financial year, number format, amount in
 * words, GST state codes, and per-line tax through determineGst. No database.
 */
import { describe, it, expect } from 'vitest';
import { financialYearFor, formatInvoiceNumber, InvalidInvoiceNumberFormatError } from '../src/invoiceNumber';
import { rupeesInWords, integerInWords } from '../src/amountInWords';
import { gstStateCode, nameForCode } from '../src/gstStateCodes';
import { taxChargeLines, eligibleStates, UnsupportedConfigError, type SourceChargeLine, type TaxAttribute } from '../src/invoiceService';

describe('financial year (Indian, April to March)', () => {
  it('puts April onward in the year that starts it', () => {
    expect(financialYearFor('2026-04-01')).toBe('2026-27');
    expect(financialYearFor('2026-08-22')).toBe('2026-27');
    expect(financialYearFor('2026-12-31')).toBe('2026-27');
  });
  it('puts January to March in the previous financial year', () => {
    expect(financialYearFor('2027-03-31')).toBe('2026-27');
    expect(financialYearFor('2026-01-15')).toBe('2025-26');
  });
  it('rolls the century correctly', () => {
    expect(financialYearFor('2099-04-01')).toBe('2099-00');
  });
  it('refuses anything that is not YYYY-MM-DD', () => {
    expect(() => financialYearFor('22/08/2026')).toThrow();
  });
});

describe('invoice number format', () => {
  const date = '2026-08-22';
  it('fills the tokens of the demo series, which is 16 characters (the GST limit)', () => {
    expect(formatInvoiceNumber('BLI/{fy}/{seq6}', { invoiceDate: date, seq: 17 })).toBe('BLI/26-27/000017');
  });
  it('supports the long financial year, the calendar year and an unpadded sequence', () => {
    expect(formatInvoiceNumber('{FY}-{yyyy}-{yy}-{seq}', { invoiceDate: date, seq: 4 })).toBe('2026-27-2026-26-4');
  });
  it('refuses a format with no sequence token, because every number would collide', () => {
    expect(() => formatInvoiceNumber('BLI/{fy}', { invoiceDate: date, seq: 1 })).toThrow(InvalidInvoiceNumberFormatError);
  });
});

describe('amount in words (Indian lakh/crore scale)', () => {
  it('writes rupees and paise', () => {
    expect(rupeesInWords(670844)).toBe('Rupees Six Thousand Seven Hundred Eight and Paise Forty Four Only');
    expect(rupeesInWords(100)).toBe('Rupees One Only');
    expect(rupeesInWords(0)).toBe('Rupees Zero Only');
  });
  it('uses lakh and crore, not million', () => {
    expect(integerInWords(1_00_000)).toBe('One Lakh');
    expect(integerInWords(1_23_45_678)).toBe('One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight');
  });
  it('refuses a negative or fractional paise amount', () => {
    expect(() => rupeesInWords(-1)).toThrow();
    expect(() => rupeesInWords(10.5)).toThrow();
  });
});

describe('GST state codes', () => {
  it('resolves the demo states', () => {
    expect(gstStateCode('Tamil Nadu')).toBe('33');
    expect(gstStateCode('Karnataka')).toBe('29');
    expect(gstStateCode('Delhi')).toBe('07');
  });
  it('passes a code through and reverses it', () => {
    expect(gstStateCode('33')).toBe('33');
    expect(nameForCode('27')).toBe('Maharashtra');
  });
  it('returns null for an unknown name instead of guessing', () => {
    expect(gstStateCode('Atlantis')).toBeNull();
    expect(gstStateCode(null)).toBeNull();
  });
});

describe('taxChargeLines · docs/01 §13.1 applied per line', () => {
  const attrs = new Map<string, TaxAttribute>([
    ['FREIGHT', { gst_rate_pct: 18, is_disbursement: false, sac_code: '996531' }],
    ['PICKUP', { gst_rate_pct: 18, is_disbursement: false, sac_code: '996532' }],
    ['MATHADI', { gst_rate_pct: 0, is_disbursement: true, sac_code: null }],
  ]);
  const line = (code: string, amount: number): SourceChargeLine => ({
    house_record_id: 'lr', charge_code: code, description: code, sac_code: attrs.get(code)!.sac_code,
    is_disbursement: attrs.get(code)!.is_disbursement, quantity: 1, unit: 'SHIPMENT', rate_paise: amount, amount_paise: amount,
  });
  const lines = [line('FREIGHT', 460800), line('PICKUP', 60000), line('MATHADI', 15000)];

  it('inter-state: IGST at the full rate, nothing in CGST/SGST', () => {
    const r = taxChargeLines(lines, attrs, 'Tamil Nadu', 'Karnataka');
    expect(r.gstType).toBe('igst');
    expect(r.lines.map((l) => l.igst_paise)).toEqual([82944, 10800, 0]);
    expect(r.totals.cgst_paise + r.totals.sgst_paise).toBe(0);
    expect(r.totals.taxable_paise).toBe(520800);
    expect(r.totals.disbursement_paise).toBe(15000);
    expect(r.totals.grand_total_paise).toBe(520800 + 15000 + 93744);
  });

  it('intra-state: CGST + SGST, each half, summing to the same tax', () => {
    const r = taxChargeLines(lines, attrs, 'Tamil Nadu', 'Tamil Nadu');
    expect(r.gstType).toBe('cgst_sgst');
    expect(r.totals.igst_paise).toBe(0);
    expect(r.totals.cgst_paise).toBe(46872);
    expect(r.totals.sgst_paise).toBe(46872);
    expect(r.totals.total_tax_paise).toBe(93744);   // identical to the inter-state total
  });

  it('a disbursement line carries 0% and no tax, and stays out of the taxable value', () => {
    const r = taxChargeLines(lines, attrs, 'Tamil Nadu', 'Karnataka');
    const mathadi = r.lines[2]!;
    expect(mathadi.is_disbursement).toBe(true);
    expect(mathadi.gst_rate_pct).toBe(0);
    expect(mathadi.igst_paise + mathadi.cgst_paise + mathadi.sgst_paise).toBe(0);
    expect(mathadi.line_total_paise).toBe(15000);
    expect(r.totals.taxable_paise).toBe(520800);   // the 15,000 disbursement is NOT in it
  });

  it('an odd tax slab splits without losing a paisa (5% -> 2.5 + 2.5)', () => {
    const odd = new Map<string, TaxAttribute>([['FREIGHT', { gst_rate_pct: 5, is_disbursement: false, sac_code: '996531' }]]);
    const r = taxChargeLines([line('FREIGHT', 100001)], odd, 'Tamil Nadu', 'Tamil Nadu');
    expect(r.lines[0]!.cgst_paise + r.lines[0]!.sgst_paise).toBe(Math.round(100001 * 0.05));
  });

  it('refuses a charge code that is not configured, rather than taxing it at a guessed rate', () => {
    expect(() => taxChargeLines([line('FREIGHT', 1)], new Map(), 'Tamil Nadu', 'Karnataka')).toThrow(/not configured/);
  });
});

describe('invoice trigger (ASM-06)', () => {
  it('pod_received admits only pod_received; delivered admits both', () => {
    expect(eligibleStates('pod_received')).toEqual(['pod_received']);
    expect(eligibleStates('delivered')).toEqual(['delivered', 'pod_received']);
  });
  it('refuses a trigger this build does not implement instead of guessing', () => {
    expect(() => eligibleStates('invoice_accepted')).toThrow(UnsupportedConfigError);
  });
});
