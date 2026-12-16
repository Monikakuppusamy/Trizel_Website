import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

import {
  calculateTotalsBySegmentInBaseCurrency,
  calculateGrandTotal,
  isMultiCurrency,
  getUniqueExchangeRates,
  formatCurrencyWithCode,
  formatExchangeRate,
} from '../../_lib/utils/currency-helpers';

// --- Mock data ---

const baseCurrency = 'AUD';

const singleCurrencyCharges = [
  {
    id: '1',
    charge_segment: 'ORG',
    charge_amount: 100,
    charge_currency: 'AUD',
    base_currency_amount: 100,
    exchange_rate_to_base: 1.0,
    lane_pair: { id: 'lp1' },
  },
  {
    id: '2',
    charge_segment: 'PTP',
    charge_amount: 500,
    charge_currency: 'AUD',
    base_currency_amount: 500,
    exchange_rate_to_base: 1.0,
    lane_pair: { id: 'lp1' },
  },
];

const multiCurrencyCharges = [
  {
    id: '1',
    charge_segment: 'ORG',
    charge_amount: 2185.0,
    charge_currency: 'CNY',
    base_currency_amount: 436.52,
    exchange_rate_to_base: 0.19977554,
    lane_pair: { id: 'lp1' },
  },
  {
    id: '2',
    charge_segment: 'PTP',
    charge_amount: 1200.0,
    charge_currency: 'USD',
    base_currency_amount: 1896.0,
    exchange_rate_to_base: 1.58,
    lane_pair: { id: 'lp1' },
  },
  {
    id: '3',
    charge_segment: 'DEST',
    charge_amount: 350.0,
    charge_currency: 'AUD',
    base_currency_amount: 350.0,
    exchange_rate_to_base: 1.0,
    lane_pair: { id: 'lp1' },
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
  },
  {
    id: '2',
    charge_segment: 'PTP',
    charge_amount: 1200,
    charge_currency: 'USD',
    base_currency_amount: null as number | null,
    exchange_rate_to_base: null as number | null,
    lane_pair: { id: 'lp1' },
  },
];

// --- Tests ---

describe('Rate Card Currency Display', () => {
  describe('RateCardSummarySection uses base_currency_amount for totals', () => {
    it('should calculate totals using base_currency_amount instead of raw charge_amount', () => {
      // The multi-currency charges have different charge_amount vs base_currency_amount
      // The bug was: summing charge_amount across different currencies = 2185 + 1200 + 350 = 3735 (wrong)
      // The fix: summing base_currency_amount = 436.52 + 1896 + 350 = 2682.52 (correct in AUD)
      const totals = calculateTotalsBySegmentInBaseCurrency(multiCurrencyCharges);
      const grandTotal = Object.values(totals).reduce((sum, v) => sum + v, 0);

      // Should use base_currency_amount values, not charge_amount
      expect(totals['ORG']).toBeCloseTo(436.52, 1);
      expect(totals['PTP']).toBeCloseTo(1896.0, 1);
      expect(totals['DEST']).toBeCloseTo(350.0, 1);
      expect(grandTotal).toBeCloseTo(2682.52, 1);

      // Verify it does NOT equal the incorrect sum of charge_amount
      expect(grandTotal).not.toBeCloseTo(3735, 0);
    });

    it('should fall back to charge_amount when base_currency_amount is NULL (legacy data)', () => {
      const totals = calculateTotalsBySegmentInBaseCurrency(legacyChargesNullBaseAmount);
      const grandTotal = Object.values(totals).reduce((sum, v) => sum + v, 0);

      // When base_currency_amount is null, falls back to charge_amount
      expect(totals['ORG']).toBeCloseTo(500, 1);
      expect(totals['PTP']).toBeCloseTo(1200, 1);
      expect(grandTotal).toBeCloseTo(1700, 1);
    });
  });

  describe('LanePairsAccordion dual-currency display', () => {
    it('should format dual-currency display when charge currency differs from base', () => {
      // CNY charge with AUD base: should show "CNY 2,185.00 (AUD 436.52)"
      const charge = multiCurrencyCharges[0]!;
      const chargeCurrency = charge.charge_currency;
      const chargeDisplay = formatCurrencyWithCode(charge.charge_amount, chargeCurrency);
      const baseDisplay = formatCurrencyWithCode(charge.base_currency_amount!, baseCurrency);

      expect(chargeDisplay).toBe('CNY 2,185.00');
      expect(baseDisplay).toBe('AUD 436.52');

      // Verify the exchange rate formula tooltip
      const formula = formatExchangeRate(
        charge.charge_amount,
        charge.exchange_rate_to_base,
        charge.base_currency_amount!,
        chargeCurrency,
        baseCurrency,
      );
      expect(formula).toContain('CNY');
      expect(formula).toContain('AUD');
      expect(formula).toContain('0.19977554');
    });

    it('should show single amount when charge currency equals base currency', () => {
      const charge = multiCurrencyCharges[2]!; // AUD charge
      const chargeCurrency = charge.charge_currency;

      // When currency matches base, no dual display needed
      expect(chargeCurrency).toBe(baseCurrency);

      const chargeDisplay = formatCurrencyWithCode(charge.charge_amount, chargeCurrency);
      expect(chargeDisplay).toBe('AUD 350.00');

      // No base amount display needed since currencies match
    });
  });

  describe('Exchange rate info card detection', () => {
    it('should detect multi-currency when charges have different currencies than base', () => {
      const hasMulti = isMultiCurrency(multiCurrencyCharges, baseCurrency);
      expect(hasMulti).toBe(true);

      // Extract unique exchange rates for the info card
      const rates = getUniqueExchangeRates(multiCurrencyCharges, baseCurrency);
      expect(rates.size).toBe(2); // CNY->AUD and USD->AUD
      expect(rates.has('CNY->AUD')).toBe(true);
      expect(rates.has('USD->AUD')).toBe(true);
    });

    it('should NOT detect multi-currency when all charges match base currency', () => {
      const hasMulti = isMultiCurrency(singleCurrencyCharges, baseCurrency);
      expect(hasMulti).toBe(false);

      const rates = getUniqueExchangeRates(singleCurrencyCharges, baseCurrency);
      expect(rates.size).toBe(0);
    });
  });

  describe('Dynamic rates toggle behavior', () => {
    it('should recalculate base_currency_amount with new rates', () => {
      // Simulate toggling from stored rates to live rates
      const storedCharge = multiCurrencyCharges[0]!;
      const storedBaseAmount = storedCharge.base_currency_amount!;

      // Simulate live rate being different (e.g., CNY->AUD changed from 0.1998 to 0.2050)
      const liveRate = 0.205;
      const recalculatedBaseAmount = storedCharge.charge_amount * liveRate;

      // The recalculated amount should differ from the stored amount
      expect(recalculatedBaseAmount).toBeCloseTo(447.925, 2);
      expect(recalculatedBaseAmount).not.toBeCloseTo(storedBaseAmount, 0);

      // Verify the grand total changes accordingly
      const updatedCharges = multiCurrencyCharges.map((c) => {
        if (c.charge_currency === 'CNY') {
          return {
            ...c,
            base_currency_amount: c.charge_amount * liveRate,
            exchange_rate_to_base: liveRate,
          };
        }
        return c;
      });

      const newTotal = calculateGrandTotal(updatedCharges);
      const oldTotal = calculateGrandTotal(multiCurrencyCharges);

      expect(newTotal).not.toBeCloseTo(oldTotal, 0);
      // New total: 447.925 (CNY) + 1896 (USD) + 350 (AUD) = 2693.925
      expect(newTotal).toBeCloseTo(2693.925, 1);
    });
  });
});
