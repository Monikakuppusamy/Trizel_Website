/**
 * Currency Helpers — Tests for calculateGrandTotal (Phase 50-14)
 *
 * Plan 50-14 closes UAT Gap C (multi-currency grand total wrong: 40 EUR +
 * 169.64 PLN displayed as €209.64 instead of ~€80). These tests cover:
 *   A. legacy single-arg call (no baseCurrency, no rates) → naive sum
 *   B. all items in base currency → sum of `amount` directly
 *   C. items with `converted_amount` populated → trust those values
 *   D. mixed currencies with rates provided → uses rates to convert
 *   E. missing rate for a foreign-currency line → skipped, flag set
 *   F. UAT regression case: 40 EUR + 169.64 PLN → ~80 EUR, NOT 209.64
 *   1.4. FX direction smoke test (consistent with ExchangeRateService
 *        getRate semantics: `1 base = rate target`, so foreign→base = amount/rate)
 */

import { describe, it, expect } from 'vitest';

import { calculateGrandTotal } from '../currency-helpers';

describe('calculateGrandTotal (FX-aware, Phase 50-14)', () => {
  it('A. legacy single-arg call returns naive sum for backward compatibility', () => {
    const result = calculateGrandTotal([
      { amount: 100, converted_amount: null },
      { amount: 200, converted_amount: null },
      { amount: 300, converted_amount: 250 },
    ]);
    // Legacy behavior: converted_amount ?? amount summed naively.
    // 100 + 200 + 250 = 550
    expect(result.total).toBe(550);
    expect(result.hasUnconvertedItems).toBe(false);
    expect(result.missingRates).toEqual([]);
  });

  it('B. all items in base currency → sum of amount directly, no flag', () => {
    const result = calculateGrandTotal(
      [
        { amount: 100, currency_code: 'EUR' },
        { amount: 200, currency_code: 'EUR' },
        { amount: 50, currency_code: null }, // null code → assume base
      ],
      'EUR',
      {},
    );
    expect(result.total).toBe(350);
    expect(result.hasUnconvertedItems).toBe(false);
    expect(result.missingRates).toEqual([]);
  });

  it('C. items with converted_amount populated → trust extraction, ignore rates', () => {
    const result = calculateGrandTotal(
      [
        {
          amount: 169.64,
          currency_code: 'PLN',
          converted_amount: 39.92,
        },
        { amount: 40, currency_code: 'EUR' },
      ],
      'EUR',
      // even with a different rate provided, converted_amount wins
      { PLN: 9999 },
    );
    expect(result.total).toBeCloseTo(79.92, 1);
    expect(result.hasUnconvertedItems).toBe(false);
  });

  it('D. mixed-currency items, converted_amount null, rates provided → uses rates', () => {
    // PLN→EUR ≈ 4.25 means 1 EUR = 4.25 PLN, so 169.64 PLN / 4.25 ≈ 39.92 EUR
    const result = calculateGrandTotal(
      [
        { amount: 40, currency_code: 'EUR' },
        { amount: 169.64, currency_code: 'PLN' },
      ],
      'EUR',
      { PLN: 4.25 },
    );
    expect(result.total).toBeCloseTo(79.92, 1);
    expect(result.hasUnconvertedItems).toBe(false);
    expect(result.missingRates).toEqual([]);
  });

  it('E. missing rate for a foreign currency → line skipped, flag set', () => {
    const result = calculateGrandTotal(
      [
        { amount: 100, currency_code: 'EUR' },
        { amount: 500, currency_code: 'XYZ' }, // unknown currency
      ],
      'EUR',
      { PLN: 4.25 }, // XYZ not in rates
    );
    // XYZ line skipped
    expect(result.total).toBe(100);
    expect(result.hasUnconvertedItems).toBe(true);
    expect(result.missingRates).toContain('XYZ');
  });

  it('F. UAT regression — 40 EUR + 169.64 PLN at PLN→EUR ≈ 4.25 → ~79.92 EUR (NOT 209.64)', () => {
    const result = calculateGrandTotal(
      [
        { amount: 40, currency_code: 'EUR' },
        { amount: 169.64, currency_code: 'PLN' },
      ],
      'EUR',
      { PLN: 4.25 },
    );
    // 40 + (169.64 / 4.25) = 40 + 39.92 = 79.92
    expect(result.total).toBeCloseTo(79.92, 1);
    // The defect was returning 209.64 (40 + 169.64 with no conversion).
    expect(result.total).not.toBeCloseTo(209.64, 1);
    expect(result.hasUnconvertedItems).toBe(false);
  });

  it('Task 1.4 — FX direction matches ExchangeRateService.getRate semantics (1 base = rate target, so foreign→base = amount / rate)', () => {
    // ExchangeRateService.getRate(from='EUR', to='PLN') returns rate such that
    // 1 EUR = rate PLN. For getRates('EUR', ['PLN']), result['PLN'] = same value.
    // To convert 169.64 PLN → EUR:  baseAmount = 169.64 / rate.
    const result = calculateGrandTotal(
      [{ amount: 169.64, currency_code: 'PLN' }],
      'EUR',
      { PLN: 4.25 },
    );
    // 169.64 / 4.25 ≈ 39.92
    expect(result.total).toBeCloseTo(39.92, 1);
    expect(result.hasUnconvertedItems).toBe(false);
  });

  it('returns hasUnconvertedItems=true with deduped missingRates array', () => {
    const result = calculateGrandTotal(
      [
        { amount: 100, currency_code: 'XYZ' },
        { amount: 200, currency_code: 'XYZ' },
        { amount: 50, currency_code: 'ABC' },
      ],
      'EUR',
      {},
    );
    expect(result.total).toBe(0);
    expect(result.hasUnconvertedItems).toBe(true);
    // Should be deduped — XYZ appears once even though two items use it.
    expect(result.missingRates.sort()).toEqual(['ABC', 'XYZ']);
  });

  it('handles rate of 0 as missing (avoids divide-by-zero)', () => {
    const result = calculateGrandTotal(
      [{ amount: 100, currency_code: 'PLN' }],
      'EUR',
      { PLN: 0 },
    );
    expect(result.total).toBe(0);
    expect(result.hasUnconvertedItems).toBe(true);
    expect(result.missingRates).toContain('PLN');
  });
});
