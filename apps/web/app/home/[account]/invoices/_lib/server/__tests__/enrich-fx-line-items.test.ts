/**
 * Phase 50-14 Task 2 — Tests for enrichFxLineItems.
 *
 * Verifies the FX enrichment helper:
 *   1. all items in base currency → service NOT called; returns input verbatim
 *   2. one already-populated + one foreign-unhydrated → only the unhydrated
 *      foreign code is requested; pre-populated row is left alone
 *   3. ExchangeRateService throws → returns input verbatim, missingRates contains
 *      all foreign codes; never throws
 *   4. service returns rates but is missing one of the requested codes →
 *      that item is left unhydrated, missingRates contains the orphan
 *   5. UAT regression (40 EUR + 169.64 PLN), service returns { PLN: 4.25 } →
 *      PLN item gets converted_amount ≈ 39.92, exchange_rate ≈ 0.2353
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock @kit/shared/logger BEFORE importing the module under test.
vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn().mockResolvedValue({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

// Mock ExchangeRateService — spy on getRates per test. Use vi.hoisted so the
// mock fn exists when the hoisted vi.mock factory runs.
const { getRatesMock } = vi.hoisted(() => ({
  getRatesMock: vi.fn(),
}));

// Mock the ExchangeRateService module — the path must match exactly how
// the module under test resolves the import. enrich-fx-line-items.ts
// imports from '../../../rate-cards/_lib/server/exchange-rate-service'
// which, from the test file location, resolves to the same physical
// file as '../../../../rate-cards/_lib/server/exchange-rate-service'.
vi.mock(
  '../../../../rate-cards/_lib/server/exchange-rate-service',
  () => ({
    ExchangeRateService: vi.fn().mockImplementation(() => ({
      getRates: getRatesMock,
    })),
  }),
);

import { enrichFxLineItems } from '../enrich-fx-line-items';
import type { CurrencyLineItem } from '../../schemas/enhanced-extracted-data.schema';

describe('enrichFxLineItems (Phase 50-14)', () => {
  beforeEach(() => {
    getRatesMock.mockReset();
  });

  it('Test 1: all items in base currency → service NOT called; rates={}, missingRates=[]', async () => {
    const lineItems: CurrencyLineItem[] = [
      { description: 'a', quantity: 1, rate: 100, amount: 100, currency_code: 'EUR' },
      { description: 'b', quantity: 1, rate: 50, amount: 50, currency_code: null },
    ];

    const result = await enrichFxLineItems({
      lineItems,
      baseCurrency: 'EUR',
    });

    expect(getRatesMock).not.toHaveBeenCalled();
    expect(result.lineItems).toBe(lineItems);
    expect(result.rates).toEqual({});
    expect(result.missingRates).toEqual([]);
  });

  it('Test 2: pre-populated converted_amount left alone; only unhydrated foreign code fetched', async () => {
    getRatesMock.mockResolvedValueOnce({ GBP: 0.85 });

    const lineItems: CurrencyLineItem[] = [
      // Already hydrated PLN item — should NOT be touched
      {
        description: 'PLN pre',
        quantity: 1,
        rate: 200,
        amount: 200,
        currency_code: 'PLN',
        converted_amount: 47.06,
        exchange_rate: 0.2353,
      },
      // Unhydrated GBP item — service should be called for GBP
      {
        description: 'GBP unhydrated',
        quantity: 1,
        rate: 100,
        amount: 100,
        currency_code: 'GBP',
        converted_amount: null,
      },
    ];

    const result = await enrichFxLineItems({
      lineItems,
      baseCurrency: 'EUR',
      accountId: 'account-1',
      invoiceDate: '2026-05-19',
    });

    // Service called with only the unhydrated foreign code
    expect(getRatesMock).toHaveBeenCalledTimes(1);
    expect(getRatesMock).toHaveBeenCalledWith(
      'EUR',
      ['GBP'],
      '2026-05-19',
      'account-1',
    );

    // Pre-populated item left untouched
    expect(result.lineItems[0]).toEqual(lineItems[0]);

    // GBP item now hydrated
    expect(result.lineItems[1]?.converted_amount).toBeCloseTo(100 / 0.85, 1);
    expect(typeof result.lineItems[1]?.exchange_rate).toBe('number');
    expect(result.rates).toEqual({ GBP: 0.85 });
    expect(result.missingRates).toEqual([]);
  });

  it('Test 3: ExchangeRateService throws → returns input verbatim, missingRates lists all foreign codes; no exception', async () => {
    getRatesMock.mockRejectedValueOnce(new Error('OXR API timed out'));

    const lineItems: CurrencyLineItem[] = [
      { description: 'EUR', quantity: 1, rate: 40, amount: 40, currency_code: 'EUR' },
      { description: 'PLN', quantity: 1, rate: 169.64, amount: 169.64, currency_code: 'PLN' },
    ];

    // Should NOT throw
    const result = await enrichFxLineItems({
      lineItems,
      baseCurrency: 'EUR',
    });

    expect(result.lineItems).toBe(lineItems);
    expect(result.rates).toEqual({});
    expect(result.missingRates).toContain('PLN');
  });

  it('Test 4: service missing one requested code → orphan code lands in missingRates, line left unhydrated', async () => {
    // Only PLN returned; XYZ unresolved.
    getRatesMock.mockResolvedValueOnce({ PLN: 4.25 });

    const lineItems: CurrencyLineItem[] = [
      { description: 'PLN line', quantity: 1, rate: 169.64, amount: 169.64, currency_code: 'PLN' },
      { description: 'XYZ line', quantity: 1, rate: 50, amount: 50, currency_code: 'XYZ' },
    ];

    const result = await enrichFxLineItems({
      lineItems,
      baseCurrency: 'EUR',
    });

    // PLN hydrated
    expect(result.lineItems[0]?.converted_amount).toBeCloseTo(39.92, 1);
    // XYZ left as-is
    expect(result.lineItems[1]?.converted_amount ?? null).toBeNull();
    expect(result.missingRates).toContain('XYZ');
    expect(result.missingRates).not.toContain('PLN');
  });

  it('Test 5: UAT regression — 40 EUR + 169.64 PLN, service { PLN: 4.25 } → PLN converted ≈ 39.92, exchange_rate ≈ 0.2353', async () => {
    getRatesMock.mockResolvedValueOnce({ PLN: 4.25 });

    const lineItems: CurrencyLineItem[] = [
      {
        description: 'Customs Handling Fee Import',
        quantity: 1,
        rate: 40,
        amount: 40,
        currency_code: 'EUR',
      },
      {
        description: 'PLN Charge',
        quantity: 1,
        rate: 169.64,
        amount: 169.64,
        currency_code: 'PLN',
        converted_amount: null,
      },
    ];

    const result = await enrichFxLineItems({
      lineItems,
      baseCurrency: 'EUR',
      accountId: 'invoice-account-id',
      invoiceDate: '2025-11-23',
    });

    expect(getRatesMock).toHaveBeenCalledWith(
      'EUR',
      ['PLN'],
      '2025-11-23',
      'invoice-account-id',
    );

    // EUR item is unchanged
    expect(result.lineItems[0]?.currency_code).toBe('EUR');
    expect(result.lineItems[0]?.amount).toBe(40);

    // PLN item now hydrated
    const plnLine = result.lineItems[1]!;
    expect(plnLine.converted_amount).toBeCloseTo(39.92, 1);
    expect(plnLine.exchange_rate).toBeCloseTo(1 / 4.25, 4); // base-per-foreign labeling
    expect(typeof plnLine.exchange_rate_formula).toBe('string');

    expect(result.rates).toEqual({ PLN: 4.25 });
    expect(result.missingRates).toEqual([]);
  });
});
