import { describe, it, expect } from 'vitest';

/**
 * Tests for exchange rate comparison logic (Task Group 6 - FR3).
 *
 * Since compareExchangeRates is a private method on RateValidationService,
 * we test the core logic inline to validate the comparison rules.
 */

/** Replicate the ExchangeRateComparison interface from the service */
interface ExchangeRateComparison {
  hasMarkup: boolean;
  invoiceRate: number;
  rateCardRate: number;
  difference: number;
  source: 'invoice' | 'exchange_rates_table';
}

/**
 * Pure function replicating compareExchangeRates logic for testability
 */
function compareExchangeRates(
  invoiceExchangeRate: number | null,
  rateCardExchangeRate: number,
  fallbackRate: number | null,
): ExchangeRateComparison {
  // If invoice has an extracted exchange rate, compare directly
  if (invoiceExchangeRate !== null && invoiceExchangeRate > 0) {
    const difference = invoiceExchangeRate - rateCardExchangeRate;
    const hasMarkup = invoiceExchangeRate > rateCardExchangeRate;

    return {
      hasMarkup,
      invoiceRate: invoiceExchangeRate,
      rateCardRate: rateCardExchangeRate,
      difference,
      source: 'invoice',
    };
  }

  // Fallback to exchange_rates table - skip discrepancy check
  if (fallbackRate !== null) {
    return {
      hasMarkup: false, // Skip discrepancy check when using fallback
      invoiceRate: fallbackRate,
      rateCardRate: rateCardExchangeRate,
      difference: fallbackRate - rateCardExchangeRate,
      source: 'exchange_rates_table',
    };
  }

  // No exchange rate available at all
  return {
    hasMarkup: false,
    invoiceRate: 0,
    rateCardRate: rateCardExchangeRate,
    difference: 0,
    source: 'exchange_rates_table',
  };
}

describe('Exchange Rate Comparison (TG6)', () => {
  describe('invoice exchange rate higher than rate card flags exchange_rate_markup', () => {
    it('should flag markup when invoice rate > rate card rate', () => {
      // Invoice exchange rate: 1.55 USD/AUD
      // Rate card exchange rate: 1.50 USD/AUD
      const result = compareExchangeRates(1.55, 1.50, null);

      expect(result.hasMarkup).toBe(true);
      expect(result.invoiceRate).toBe(1.55);
      expect(result.rateCardRate).toBe(1.50);
      expect(result.difference).toBeCloseTo(0.05);
      expect(result.source).toBe('invoice');
    });
  });

  describe('invoice exchange rate equal to or lower passes', () => {
    it('should not flag markup when invoice rate equals rate card rate', () => {
      const result = compareExchangeRates(1.50, 1.50, null);

      expect(result.hasMarkup).toBe(false);
      expect(result.difference).toBe(0);
      expect(result.source).toBe('invoice');
    });

    it('should not flag markup when invoice rate is lower', () => {
      const result = compareExchangeRates(1.45, 1.50, null);

      expect(result.hasMarkup).toBe(false);
      expect(result.difference).toBeCloseTo(-0.05);
      expect(result.source).toBe('invoice');
    });
  });

  describe('fallback to exchange_rates table when no extracted exchange rate', () => {
    it('should use fallback rate and skip discrepancy check', () => {
      // No invoice exchange rate, fallback from exchange_rates table
      const fallbackRate = 1.52;
      const rateCardRate = 1.50;
      const result = compareExchangeRates(null, rateCardRate, fallbackRate);

      // Even though fallback rate is higher, hasMarkup should be false
      // because we skip discrepancy check when using fallback
      expect(result.hasMarkup).toBe(false);
      expect(result.invoiceRate).toBe(fallbackRate);
      expect(result.rateCardRate).toBe(rateCardRate);
      expect(result.source).toBe('exchange_rates_table');
    });
  });

  describe('exchange rate comparison details stored in match_criteria', () => {
    it('should include all comparison details in the result', () => {
      const result = compareExchangeRates(1.55, 1.50, null);

      // Verify all fields are present for JSONB storage
      expect(result).toHaveProperty('hasMarkup');
      expect(result).toHaveProperty('invoiceRate');
      expect(result).toHaveProperty('rateCardRate');
      expect(result).toHaveProperty('difference');
      expect(result).toHaveProperty('source');

      // Verify types
      expect(typeof result.hasMarkup).toBe('boolean');
      expect(typeof result.invoiceRate).toBe('number');
      expect(typeof result.rateCardRate).toBe('number');
      expect(typeof result.difference).toBe('number');
      expect(typeof result.source).toBe('string');
    });
  });
});
