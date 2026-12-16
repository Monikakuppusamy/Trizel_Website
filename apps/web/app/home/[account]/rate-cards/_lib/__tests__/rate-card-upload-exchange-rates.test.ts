import { describe, expect, it } from 'vitest';

import {
  computeExchangeRateFields,
  batchComputeExchangeRateFields,
} from '../rate-card-upload';

describe('CSV Upload Exchange Rate Population', () => {
  it('should set exchange_rate_to_base to 1.0 and base_currency_amount to charge_amount when charge_currency equals base_currency', () => {
    const result = computeExchangeRateFields({
      chargeCurrency: 'AUD',
      baseCurrency: 'AUD',
      chargeAmount: 500,
      exchangeRatesMap: {},
    });

    expect(result.exchange_rate_to_base).toBe(1.0);
    expect(result.base_currency_amount).toBe(500);
  });

  it('should fetch the correct exchange rate and compute base_currency_amount when currencies differ', () => {
    // CNY charge with AUD base currency
    // Rate map: CNY -> AUD conversion factor = 0.2116 (i.e. 1 CNY = 0.2116 AUD)
    const exchangeRatesMap: Record<string, number> = {
      CNY: 0.2116,
    };

    const result = computeExchangeRateFields({
      chargeCurrency: 'CNY',
      baseCurrency: 'AUD',
      chargeAmount: 2185,
      exchangeRatesMap,
    });

    expect(result.exchange_rate_to_base).toBe(0.2116);
    // 2185 * 0.2116 = 462.346
    expect(result.base_currency_amount).toBeCloseTo(2185 * 0.2116, 2);
  });

  it('should set exchange_rate_to_base to 1.0 and base_currency_amount to null when exchange rate lookup fails', () => {
    // exchangeRatesMap does not contain the charge currency -> fallback
    const result = computeExchangeRateFields({
      chargeCurrency: 'CNY',
      baseCurrency: 'AUD',
      chargeAmount: 2185,
      exchangeRatesMap: {}, // empty - simulates lookup failure
    });

    expect(result.exchange_rate_to_base).toBe(1.0);
    expect(result.base_currency_amount).toBeNull();
  });

  it('should correctly convert multiple charges with different currencies in the same rate card', () => {
    // Rate card with AUD base currency
    // Exchange rates: CNY->AUD = 0.2116, USD->AUD = 1.5342
    const exchangeRatesMap: Record<string, number> = {
      CNY: 0.2116,
      USD: 1.5342,
    };

    const charges = [
      { chargeCurrency: 'CNY', chargeAmount: 2185 },  // Origin in CNY
      { chargeCurrency: 'USD', chargeAmount: 1400 },  // PTP in USD
      { chargeCurrency: 'AUD', chargeAmount: 385 },   // Dest in AUD (same as base)
    ];

    const results = batchComputeExchangeRateFields({
      charges,
      baseCurrency: 'AUD',
      exchangeRatesMap,
    });

    // CNY charge
    expect(results[0]!.exchange_rate_to_base).toBe(0.2116);
    expect(results[0]!.base_currency_amount).toBeCloseTo(2185 * 0.2116, 2);

    // USD charge
    expect(results[1]!.exchange_rate_to_base).toBe(1.5342);
    expect(results[1]!.base_currency_amount).toBeCloseTo(1400 * 1.5342, 2);

    // AUD charge (same as base)
    expect(results[2]!.exchange_rate_to_base).toBe(1.0);
    expect(results[2]!.base_currency_amount).toBe(385);
  });
});
