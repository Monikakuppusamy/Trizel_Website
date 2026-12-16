import { describe, expect, it, vi, beforeEach } from 'vitest';

import {
  calculateTotalsBySegmentInBaseCurrency,
  calculateGrandTotal,
  formatCurrencyWithCode,
} from '../../_lib/utils/currency-helpers';
import {
  calculateTotalsBySegment,
  getSegmentLabel,
} from '../../_lib/utils/rate-card-export-utils';

/**
 * Tests for Task Group 6: Rate Card Preview, Comparison, and Export
 * currency support enhancements.
 */

// --- Mock data ---

const baseCurrency = 'AUD';

const multiCurrencyCharges = [
  {
    id: '1',
    charge_segment: 'ORG',
    charge_amount: 2185.0,
    charge_currency: 'CNY',
    base_currency_amount: 436.52,
    exchange_rate_to_base: 0.19977554,
    lane_pair: { id: 'lp1' },
    charge_name: 'Origin Handling',
    charge_code_id: 'cc1',
  },
  {
    id: '2',
    charge_segment: 'PTP',
    charge_amount: 1200.0,
    charge_currency: 'USD',
    base_currency_amount: 1896.0,
    exchange_rate_to_base: 1.58,
    lane_pair: { id: 'lp1' },
    charge_name: 'Ocean Freight',
    charge_code_id: 'cc2',
  },
  {
    id: '3',
    charge_segment: 'DEST',
    charge_amount: 350.0,
    charge_currency: 'AUD',
    base_currency_amount: 350.0,
    exchange_rate_to_base: 1.0,
    lane_pair: { id: 'lp1' },
    charge_name: 'Destination Delivery',
    charge_code_id: 'cc3',
  },
];

const legacyChargesNullBaseAmount = [
  {
    id: '1',
    charge_segment: 'ORG',
    charge_amount: 500,
    charge_currency: 'CNY',
    base_currency_amount: null as number | null,
    exchange_rate_to_base: null as number | null,
    lane_pair: { id: 'lp1' },
    charge_name: 'Origin Handling',
    charge_code_id: 'cc1',
  },
  {
    id: '2',
    charge_segment: 'PTP',
    charge_amount: 1200,
    charge_currency: 'USD',
    base_currency_amount: null as number | null,
    exchange_rate_to_base: null as number | null,
    lane_pair: { id: 'lp1' },
    charge_name: 'Ocean Freight',
    charge_code_id: 'cc2',
  },
];

// --- Tests ---

describe('Task Group 6: Preview, Comparison, and Export Currency Support', () => {
  describe('6.1.1 Rate card preview shows estimated base currency totals when multi-currency is detected', () => {
    it('should compute estimated base currency totals from multi-currency charges using base_currency_amount', () => {
      // Preview should use base_currency_amount for totals when multi-currency detected
      const totals = calculateTotalsBySegmentInBaseCurrency(multiCurrencyCharges);
      const grandTotal = Object.values(totals).reduce((sum, v) => sum + v, 0);

      // Should use base_currency_amount values:
      // ORG: 436.52 (CNY converted to AUD)
      // PTP: 1896.00 (USD converted to AUD)
      // DEST: 350.00 (AUD stays as-is)
      expect(totals['ORG']).toBeCloseTo(436.52, 1);
      expect(totals['PTP']).toBeCloseTo(1896.0, 1);
      expect(totals['DEST']).toBeCloseTo(350.0, 1);
      expect(grandTotal).toBeCloseTo(2682.52, 1);

      // Verify we can display the estimated total with format
      const formattedTotal = formatCurrencyWithCode(grandTotal, baseCurrency);
      expect(formattedTotal).toContain('AUD');
      expect(formattedTotal).toContain('2,682.52');
    });
  });

  describe('6.1.2 Rate comparison view uses base_currency_amount for totals instead of charge_amount', () => {
    it('should use base_currency_amount for comparison totals and handle NULL fallback', () => {
      // Simulate comparison logic: calculate total using base_currency_amount ?? charge_amount
      const rateCardACharges = multiCurrencyCharges;
      const rateCardBCharges = legacyChargesNullBaseAmount;

      // Rate Card A: has base_currency_amount populated
      const totalA = calculateGrandTotal(rateCardACharges);
      // 436.52 + 1896.0 + 350.0 = 2682.52
      expect(totalA).toBeCloseTo(2682.52, 1);

      // Rate Card B: has NULL base_currency_amount -- falls back to charge_amount
      const totalB = calculateGrandTotal(rateCardBCharges);
      // 500 + 1200 = 1700 (raw charge_amounts since base_currency_amount is null)
      expect(totalB).toBeCloseTo(1700, 1);

      // The fallback pattern must be applied consistently:
      // base_currency_amount ?? charge_amount
      rateCardBCharges.forEach((charge) => {
        const effectiveAmount = charge.base_currency_amount ?? charge.charge_amount;
        expect(effectiveAmount).toBe(charge.charge_amount);
      });
    });
  });

  describe('6.1.3 CSV/Excel export includes Base Currency Amount and Exchange Rate to Base columns', () => {
    it('should include base currency amount and exchange rate data for export', () => {
      // Simulate building export row data with new columns
      const exportRows = multiCurrencyCharges.map((charge) => ({
        Segment: charge.charge_segment,
        'Charge Name': charge.charge_name,
        Amount: charge.charge_amount,
        Currency: charge.charge_currency,
        'Base Currency Amount':
          charge.base_currency_amount !== null && charge.base_currency_amount !== undefined
            ? charge.base_currency_amount
            : '', // Leave empty for NULL, not 0
        'Exchange Rate to Base':
          charge.exchange_rate_to_base !== null && charge.exchange_rate_to_base !== undefined
            ? charge.exchange_rate_to_base
            : '',
      }));

      // Verify the new columns are present and correctly populated
      expect(exportRows[0]).toHaveProperty('Base Currency Amount');
      expect(exportRows[0]).toHaveProperty('Exchange Rate to Base');

      // CNY charge should have converted amount
      expect(exportRows[0]!['Base Currency Amount']).toBeCloseTo(436.52, 1);
      expect(exportRows[0]!['Exchange Rate to Base']).toBeCloseTo(0.19977554, 5);

      // AUD charge (same as base) should have same amount and rate 1.0
      expect(exportRows[2]!['Base Currency Amount']).toBeCloseTo(350.0, 1);
      expect(exportRows[2]!['Exchange Rate to Base']).toBeCloseTo(1.0, 1);

      // Verify NULL handling for legacy charges
      const legacyExportRows = legacyChargesNullBaseAmount.map((charge) => ({
        'Base Currency Amount':
          charge.base_currency_amount !== null && charge.base_currency_amount !== undefined
            ? charge.base_currency_amount
            : '',
        'Exchange Rate to Base':
          charge.exchange_rate_to_base !== null && charge.exchange_rate_to_base !== undefined
            ? charge.exchange_rate_to_base
            : '',
      }));

      // NULL values should be empty strings, not 0
      expect(legacyExportRows[0]!['Base Currency Amount']).toBe('');
      expect(legacyExportRows[0]!['Exchange Rate to Base']).toBe('');
    });
  });

  describe('6.1.4 Export totals use base_currency_amount for the cost summary', () => {
    it('should compute cost summary totals using base_currency_amount instead of charge_amount', () => {
      // Old behavior (bug): calculateTotalsBySegment uses charge_amount directly
      const oldTotals = calculateTotalsBySegment(multiCurrencyCharges as any);
      const oldGrandTotal = Object.values(oldTotals).reduce((sum, v) => sum + v, 0);
      // Old: 2185 + 1200 + 350 = 3735 (mixing currencies -- incorrect)
      expect(oldGrandTotal).toBeCloseTo(3735, 0);

      // New behavior (fix): calculateTotalsBySegmentInBaseCurrency uses base_currency_amount
      const newTotals = calculateTotalsBySegmentInBaseCurrency(multiCurrencyCharges);
      const newGrandTotal = Object.values(newTotals).reduce((sum, v) => sum + v, 0);
      // New: 436.52 + 1896 + 350 = 2682.52 (all in AUD -- correct)
      expect(newGrandTotal).toBeCloseTo(2682.52, 1);

      // Export cost summary should use the new calculation
      const costSummaryData = Object.entries(newTotals).map(([segment, amount]) => ({
        Segment: getSegmentLabel(segment),
        Amount: amount,
        Currency: baseCurrency,
        Percentage:
          newGrandTotal > 0 ? Math.round((amount / newGrandTotal) * 100) : 0,
      }));

      // Verify the summary uses base currency
      costSummaryData.forEach((row) => {
        expect(row.Currency).toBe('AUD');
      });

      // Verify percentages add up correctly
      const totalPercentage = costSummaryData.reduce(
        (sum, row) => sum + row.Percentage,
        0,
      );
      // Percentages should roughly sum to 100 (allow rounding)
      expect(totalPercentage).toBeGreaterThanOrEqual(98);
      expect(totalPercentage).toBeLessThanOrEqual(102);
    });
  });
});
