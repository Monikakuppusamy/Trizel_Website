import { describe, expect, it } from 'vitest';
import { determineGst } from '../src/gst';

describe('determineGst', () => {
  it('18% same-state splits into CGST 9% + SGST 9%', () => {
    const result = determineGst('MH', 'MH', 18);
    expect(result).toEqual({
      kind: 'CGST_SGST',
      cgstBp: 900,
      sgstBp: 900,
      cgstPct: 9,
      sgstPct: 9,
      totalBp: 1800,
      totalPct: 18,
    });
  });

  it('18% inter-state charges full IGST 18%', () => {
    const result = determineGst('MH', 'GJ', 18);
    expect(result).toEqual({
      kind: 'IGST',
      igstBp: 1800,
      igstPct: 18,
      totalBp: 1800,
      totalPct: 18,
    });
  });

  it('5% same-state splits into CGST 2.5% + SGST 2.5% exactly', () => {
    const result = determineGst('KA', 'KA', 5);
    expect(result).toEqual({
      kind: 'CGST_SGST',
      cgstBp: 250,
      sgstBp: 250,
      cgstPct: 2.5,
      sgstPct: 2.5,
      totalBp: 500,
      totalPct: 5,
    });
  });

  it('5% inter-state charges full IGST 5%', () => {
    const result = determineGst('KA', 'TN', 5);
    expect(result).toEqual({
      kind: 'IGST',
      igstBp: 500,
      igstPct: 5,
      totalBp: 500,
      totalPct: 5,
    });
  });

  it('12% same-state splits into CGST 6% + SGST 6%', () => {
    const result = determineGst('DL', 'DL', 12);
    expect(result).toEqual({
      kind: 'CGST_SGST',
      cgstBp: 600,
      sgstBp: 600,
      cgstPct: 6,
      sgstPct: 6,
      totalBp: 1200,
      totalPct: 12,
    });
  });

  it('12% inter-state charges full IGST 12%', () => {
    const result = determineGst('DL', 'UP', 12);
    expect(result).toEqual({
      kind: 'IGST',
      igstBp: 1200,
      igstPct: 12,
      totalBp: 1200,
      totalPct: 12,
    });
  });

  it('rounding-exactness: an odd basis-point rate still splits without drift', () => {
    // 0.01% -> 1 basis point total. floor(1/2)=0 -> cgstBp=0, sgstBp=1.
    // The two halves must sum back to totalBp EXACTLY (integer equality,
    // no floating point comparison needed) regardless of parity.
    const result = determineGst('MH', 'MH', 0.01);
    expect(result.kind).toBe('CGST_SGST');
    if (result.kind === 'CGST_SGST') {
      expect(result.cgstBp + result.sgstBp).toBe(result.totalBp);
      expect(result.totalBp).toBe(1);
      expect(result.cgstBp).toBe(0);
      expect(result.sgstBp).toBe(1);
    }
  });

  it('rounding-exactness: fractional rates with an exact half never drift, across many rates', () => {
    const rates = [0.1, 0.25, 1.5, 3, 5, 12, 18, 28, 0.05, 7.5];
    for (const ratePct of rates) {
      const sameState = determineGst('WB', 'WB', ratePct);
      const interState = determineGst('WB', 'OR', ratePct);
      if (sameState.kind === 'CGST_SGST') {
        expect(sameState.cgstBp + sameState.sgstBp).toBe(sameState.totalBp);
      }
      if (interState.kind === 'IGST') {
        expect(interState.igstBp).toBe(interState.totalBp);
      }
      // Both branches must agree on total basis points for the same rate.
      expect(sameState.totalBp).toBe(interState.totalBp);
    }
  });

  it('rejects a negative rate', () => {
    expect(() => determineGst('MH', 'MH', -1)).toThrow();
  });

  it('rejects an empty state code', () => {
    expect(() => determineGst('', 'MH', 18)).toThrow();
    expect(() => determineGst('MH', '', 18)).toThrow();
  });
});
