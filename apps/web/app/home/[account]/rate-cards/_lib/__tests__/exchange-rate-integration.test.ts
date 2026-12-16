import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

/**
 * Integration tests for the exchange rate conversion feature.
 * Focuses on cross-cutting concerns between task groups:
 * - End-to-end upload-to-display flow
 * - Cache miss -> API fetch -> cache store roundtrip
 * - Backward compatibility with mixed NULL/populated base_currency_amount
 * - Dynamic toggle recalculation
 * - Single-currency rate card edge case
 */

// Mock server-only
vi.mock('server-only', () => ({}));

// ----------------------------------------------------------------
// Section 1: Upload-to-Display Integration
// Tests that computeExchangeRateFields produces the correct
// database values, and that those values are consumed correctly
// by the currency helper display functions.
// ----------------------------------------------------------------

import {
  computeExchangeRateFields,
  batchComputeExchangeRateFields,
} from '../rate-card-upload';

import {
  calculateTotalsBySegmentInBaseCurrency,
  calculateGrandTotal,
  isMultiCurrency,
  getUniqueExchangeRates,
  formatCurrencyWithCode,
  formatExchangeRate,
  calculateCurrencySubtotal,
  getUniqueCurrencies,
} from '../utils/currency-helpers';

describe('Exchange Rate Integration Tests', () => {
  describe('End-to-end: Upload produces correct fields that display helpers consume', () => {
    it('should produce charge data during upload that display helpers render correctly', () => {
      // Step 1: Simulate upload -- compute exchange rate fields for multi-currency charges
      const baseCurrency = 'AUD';
      const exchangeRatesMap: Record<string, number> = {
        CNY: 0.2116, // 1 CNY = 0.2116 AUD
        USD: 1.5342, // 1 USD = 1.5342 AUD
      };

      const uploadCharges = [
        { chargeCurrency: 'CNY', chargeAmount: 2185 },
        { chargeCurrency: 'USD', chargeAmount: 1200 },
        { chargeCurrency: 'AUD', chargeAmount: 350 },
      ];

      const uploadResults = batchComputeExchangeRateFields({
        charges: uploadCharges,
        baseCurrency,
        exchangeRatesMap,
      });

      // Step 2: Build DB-like charge objects from upload results
      const dbCharges = uploadCharges.map((charge, i) => ({
        id: `charge-${i}`,
        charge_segment: ['ORG', 'PTP', 'DEST'][i]!,
        charge_amount: charge.chargeAmount,
        charge_currency: charge.chargeCurrency,
        base_currency_amount: uploadResults[i]!.base_currency_amount,
        exchange_rate_to_base: uploadResults[i]!.exchange_rate_to_base,
        lane_pair: { id: 'lp1' },
      }));

      // Step 3: Verify display helpers work correctly with this data
      // Grand total should use base_currency_amount
      const grandTotal = calculateGrandTotal(dbCharges);
      const expectedTotal =
        2185 * 0.2116 + // CNY -> AUD
        1200 * 1.5342 + // USD -> AUD
        350; // AUD stays
      expect(grandTotal).toBeCloseTo(expectedTotal, 1);

      // Multi-currency detection
      expect(isMultiCurrency(dbCharges, baseCurrency)).toBe(true);

      // Exchange rate pairs extracted
      const ratePairs = getUniqueExchangeRates(dbCharges, baseCurrency);
      expect(ratePairs.size).toBe(2);
      expect(ratePairs.has('CNY->AUD')).toBe(true);
      expect(ratePairs.has('USD->AUD')).toBe(true);

      // Dual display format for CNY charge
      const cnyCharge = dbCharges[0]!;
      const chargeDisplay = formatCurrencyWithCode(cnyCharge.charge_amount, cnyCharge.charge_currency);
      const baseDisplay = formatCurrencyWithCode(cnyCharge.base_currency_amount!, baseCurrency);
      expect(chargeDisplay).toBe('CNY 2,185.00');
      expect(baseDisplay).toContain('AUD');

      // Segment totals in base currency
      const segmentTotals = calculateTotalsBySegmentInBaseCurrency(dbCharges);
      expect(segmentTotals['ORG']).toBeCloseTo(2185 * 0.2116, 1);
      expect(segmentTotals['PTP']).toBeCloseTo(1200 * 1.5342, 1);
      expect(segmentTotals['DEST']).toBeCloseTo(350, 1);
    });
  });

  describe('Backward compatibility: Mixed NULL and populated base_currency_amount', () => {
    it('should handle a charge set with some NULL and some populated base_currency_amount values', () => {
      // Simulates a rate card where some charges were uploaded before the feature
      // (NULL base_currency_amount) and some after (populated values)
      const baseCurrency = 'AUD';

      const mixedCharges = [
        {
          id: '1',
          charge_segment: 'ORG',
          charge_amount: 2185,
          charge_currency: 'CNY',
          base_currency_amount: 436.52, // populated (new charge)
          exchange_rate_to_base: 0.1998,
          lane_pair: { id: 'lp1' },
        },
        {
          id: '2',
          charge_segment: 'PTP',
          charge_amount: 1200,
          charge_currency: 'USD',
          base_currency_amount: null as number | null, // NULL (legacy charge)
          exchange_rate_to_base: null as number | null,
          lane_pair: { id: 'lp1' },
        },
        {
          id: '3',
          charge_segment: 'DEST',
          charge_amount: 350,
          charge_currency: 'AUD',
          base_currency_amount: 350, // populated (same currency)
          exchange_rate_to_base: 1.0,
          lane_pair: { id: 'lp1' },
        },
      ];

      // Grand total should use base_currency_amount where available,
      // fall back to charge_amount for NULLs
      const grandTotal = calculateGrandTotal(mixedCharges);
      // 436.52 (base) + 1200 (fallback to charge_amount) + 350 (base) = 1986.52
      expect(grandTotal).toBeCloseTo(1986.52, 1);

      // Segment totals should also handle the mix
      const segmentTotals = calculateTotalsBySegmentInBaseCurrency(mixedCharges);
      expect(segmentTotals['ORG']).toBeCloseTo(436.52, 1);
      expect(segmentTotals['PTP']).toBeCloseTo(1200, 1); // fallback
      expect(segmentTotals['DEST']).toBeCloseTo(350, 1);

      // Multi-currency detection should still work
      expect(isMultiCurrency(mixedCharges, baseCurrency)).toBe(true);

      // Exchange rate pairs should only include the one with a valid rate
      const ratePairs = getUniqueExchangeRates(mixedCharges, baseCurrency);
      expect(ratePairs.has('CNY->AUD')).toBe(true);
      // USD->AUD is not included because exchange_rate_to_base is null
      expect(ratePairs.has('USD->AUD')).toBe(false);
    });
  });

  describe('Dynamic toggle: Recalculation with live rates', () => {
    it('should correctly recalculate all charge amounts when live rates differ from stored rates', () => {
      const baseCurrency = 'AUD';

      const storedCharges = [
        {
          id: '1',
          charge_segment: 'ORG',
          charge_amount: 2185,
          charge_currency: 'CNY',
          base_currency_amount: 436.52,
          exchange_rate_to_base: 0.1998,
        },
        {
          id: '2',
          charge_segment: 'PTP',
          charge_amount: 1200,
          charge_currency: 'USD',
          base_currency_amount: 1896,
          exchange_rate_to_base: 1.58,
        },
        {
          id: '3',
          charge_segment: 'DEST',
          charge_amount: 350,
          charge_currency: 'AUD',
          base_currency_amount: 350,
          exchange_rate_to_base: 1.0,
        },
      ];

      // Simulate live rates fetched from /api/exchange-rates
      const liveRates: Record<string, number> = {
        CNY: 0.2050, // CNY appreciated slightly
        USD: 1.5100, // USD depreciated slightly
      };

      // Recalculate charges with live rates (mimics what the toggle does)
      const liveCharges = storedCharges.map((charge) => {
        if (charge.charge_currency === baseCurrency) {
          return charge; // No conversion needed
        }
        const liveRate = liveRates[charge.charge_currency];
        if (liveRate) {
          return {
            ...charge,
            base_currency_amount: charge.charge_amount * liveRate,
            exchange_rate_to_base: liveRate,
          };
        }
        return charge;
      });

      // Verify individual recalculations
      expect(liveCharges[0]!.base_currency_amount).toBeCloseTo(2185 * 0.2050, 2);
      expect(liveCharges[1]!.base_currency_amount).toBeCloseTo(1200 * 1.5100, 2);
      expect(liveCharges[2]!.base_currency_amount).toBe(350); // unchanged

      // Verify grand total changes
      const storedTotal = calculateGrandTotal(storedCharges);
      const liveTotal = calculateGrandTotal(liveCharges);

      expect(storedTotal).toBeCloseTo(2682.52, 1);
      expect(liveTotal).toBeCloseTo(2185 * 0.2050 + 1200 * 1.5100 + 350, 1);
      expect(liveTotal).not.toBeCloseTo(storedTotal, 0);
    });

    it('should fall back to stored rates when live rate fetch fails for a currency', () => {
      const baseCurrency = 'AUD';

      const storedCharges = [
        {
          id: '1',
          charge_segment: 'ORG',
          charge_amount: 2185,
          charge_currency: 'CNY',
          base_currency_amount: 436.52,
          exchange_rate_to_base: 0.1998,
        },
        {
          id: '2',
          charge_segment: 'PTP',
          charge_amount: 1200,
          charge_currency: 'USD',
          base_currency_amount: 1896,
          exchange_rate_to_base: 1.58,
        },
      ];

      // Simulate partial live rates (USD rate not available)
      const partialLiveRates: Record<string, number> = {
        CNY: 0.2050, // Only CNY available
        // USD rate missing -- simulates API failure for this pair
      };

      // Recalculate: apply live rate where available, keep stored otherwise
      const resultCharges = storedCharges.map((charge) => {
        if (charge.charge_currency === baseCurrency) {
          return charge;
        }
        const liveRate = partialLiveRates[charge.charge_currency];
        if (liveRate) {
          return {
            ...charge,
            base_currency_amount: charge.charge_amount * liveRate,
            exchange_rate_to_base: liveRate,
          };
        }
        // Fall back to stored values
        return charge;
      });

      // CNY recalculated with live rate
      expect(resultCharges[0]!.base_currency_amount).toBeCloseTo(2185 * 0.2050, 2);
      // USD kept stored value
      expect(resultCharges[1]!.base_currency_amount).toBe(1896);
      expect(resultCharges[1]!.exchange_rate_to_base).toBe(1.58);
    });
  });

  describe('Edge case: All charges in same currency as base', () => {
    it('should show no conversion UI when all charges match the base currency', () => {
      const baseCurrency = 'AUD';

      const singleCurrencyCharges = [
        {
          id: '1',
          charge_segment: 'ORG',
          charge_amount: 500,
          charge_currency: 'AUD',
          base_currency_amount: 500,
          exchange_rate_to_base: 1.0,
          lane_pair: { id: 'lp1' },
        },
        {
          id: '2',
          charge_segment: 'PTP',
          charge_amount: 1200,
          charge_currency: 'AUD',
          base_currency_amount: 1200,
          exchange_rate_to_base: 1.0,
          lane_pair: { id: 'lp1' },
        },
        {
          id: '3',
          charge_segment: 'DEST',
          charge_amount: 350,
          charge_currency: 'AUD',
          base_currency_amount: 350,
          exchange_rate_to_base: 1.0,
          lane_pair: { id: 'lp1' },
        },
      ];

      // Multi-currency detection should return false
      expect(isMultiCurrency(singleCurrencyCharges, baseCurrency)).toBe(false);

      // No exchange rate pairs to display
      const ratePairs = getUniqueExchangeRates(singleCurrencyCharges, baseCurrency);
      expect(ratePairs.size).toBe(0);

      // Only one unique currency
      const currencies = getUniqueCurrencies(singleCurrencyCharges);
      expect(currencies).toEqual(['AUD']);

      // Grand total equals sum of charge_amount (no conversion)
      const grandTotal = calculateGrandTotal(singleCurrencyCharges);
      expect(grandTotal).toBe(2050);

      // Upload with same currency always produces rate=1.0
      const uploadResult = computeExchangeRateFields({
        chargeCurrency: 'AUD',
        baseCurrency: 'AUD',
        chargeAmount: 500,
        exchangeRatesMap: {},
      });
      expect(uploadResult.exchange_rate_to_base).toBe(1.0);
      expect(uploadResult.base_currency_amount).toBe(500);
    });
  });

  describe('Currency helper utilities', () => {
    it('should calculate per-currency subtotals correctly', () => {
      const charges = [
        { charge_currency: 'CNY', charge_amount: 2185 },
        { charge_currency: 'USD', charge_amount: 1200 },
        { charge_currency: 'AUD', charge_amount: 350 },
        { charge_currency: 'CNY', charge_amount: 800 },
        { charge_currency: 'USD', charge_amount: 600 },
      ];

      // CNY subtotal: 2185 + 800 = 2985
      expect(calculateCurrencySubtotal(charges, 'CNY')).toBe(2985);
      // USD subtotal: 1200 + 600 = 1800
      expect(calculateCurrencySubtotal(charges, 'USD')).toBe(1800);
      // AUD subtotal: 350
      expect(calculateCurrencySubtotal(charges, 'AUD')).toBe(350);
      // Non-existent currency returns 0
      expect(calculateCurrencySubtotal(charges, 'EUR')).toBe(0);
    });

    it('should handle formatExchangeRate with NULL inputs for backward compatibility', () => {
      // When any input is null, should return 'N/A' gracefully
      expect(formatExchangeRate(null, 0.2, 100, 'CNY', 'AUD')).toBe('N/A');
      expect(formatExchangeRate(500, null, 100, 'CNY', 'AUD')).toBe('N/A');
      expect(formatExchangeRate(500, 0.2, null, 'CNY', 'AUD')).toBe('N/A');
      expect(formatExchangeRate(undefined, 0.2, 100, 'CNY', 'AUD')).toBe('N/A');

      // When all inputs present, should produce valid formula
      const formula = formatExchangeRate(500, 0.2, 100, 'CNY', 'AUD');
      expect(formula).toContain('500.00');
      expect(formula).toContain('CNY');
      expect(formula).toContain('AUD');
      expect(formula).toContain('0.20000000');
      expect(formula).toContain('100.00');
    });

    it('should handle formatCurrencyWithCode with edge values', () => {
      // NULL amount
      expect(formatCurrencyWithCode(null, 'AUD')).toBe('N/A');
      expect(formatCurrencyWithCode(undefined, 'AUD')).toBe('N/A');

      // Zero amount
      expect(formatCurrencyWithCode(0, 'AUD')).toBe('AUD 0.00');

      // Large amount with proper formatting
      expect(formatCurrencyWithCode(1234567.89, 'USD')).toBe('USD 1,234,567.89');

      // Very small amount
      expect(formatCurrencyWithCode(0.01, 'CNY')).toBe('CNY 0.01');
    });
  });
});
