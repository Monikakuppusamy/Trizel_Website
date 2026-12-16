/**
 * Currency Helper Utilities for Rate Cards
 *
 * Helper functions for formatting currency values, exchange rates,
 * and performing currency conversions for multi-currency rate card display.
 * Adapted from the invoice currency helpers for rate card charge types.
 */

import type { RateCardCharge, RateCardChargeMapping } from '../types';

/**
 * Format a currency amount using Intl.NumberFormat.
 *
 * @param amount - Amount to format
 * @param currencyCode - ISO 4217 currency code (e.g., 'AUD', 'USD', 'CNY')
 * @returns Formatted currency string (e.g., "AUD 1,234.56")
 */
export function formatCurrency(
  amount: number | null | undefined,
  currencyCode: string,
): string {
  if (amount === null || amount === undefined) {
    return 'N/A';
  }

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currencyCode} ${amount.toFixed(2)}`;
  }
}

/**
 * Format a currency amount with a currency code prefix (e.g., "CNY 2,185.00").
 * Unlike formatCurrency, this always uses the 3-letter code prefix instead of
 * the symbol (e.g., "CNY" instead of "CN¥").
 */
export function formatCurrencyWithCode(
  amount: number | null | undefined,
  currencyCode: string,
): string {
  if (amount === null || amount === undefined) {
    return 'N/A';
  }

  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);

  return `${currencyCode} ${formatted}`;
}

/**
 * Format an exchange rate conversion formula.
 *
 * @param original - Original amount in source currency
 * @param rate - Exchange rate (multiplier)
 * @param converted - Converted amount in target currency
 * @param fromCurrency - Source currency code (e.g., 'CNY')
 * @param toCurrency - Target currency code (e.g., 'AUD')
 * @returns Formatted string like "2,185.00 CNY x 0.19977554 = 436.52 AUD"
 */
export function formatExchangeRate(
  original: number | null | undefined,
  rate: number | null | undefined,
  converted: number | null | undefined,
  fromCurrency: string,
  toCurrency: string,
): string {
  if (
    original === null ||
    original === undefined ||
    rate === null ||
    rate === undefined ||
    converted === null ||
    converted === undefined
  ) {
    return 'N/A';
  }

  const formattedOriginal = original.toFixed(2);
  const formattedRate = rate.toFixed(8);
  const formattedConverted = converted.toFixed(2);

  return `${formattedOriginal} ${fromCurrency} x ${formattedRate} = ${formattedConverted} ${toCurrency}`;
}

/**
 * Calculate subtotal for charges in a specific currency.
 *
 * @param charges - Array of rate card charges
 * @param currencyCode - Currency code to filter by
 * @returns Subtotal in the specified currency (using charge_amount, not base_currency_amount)
 */
export function calculateCurrencySubtotal(
  charges: Array<{
    charge_currency?: string;
    charge_amount: number;
  }>,
  currencyCode: string,
): number {
  return charges
    .filter(
      (charge) => (charge.charge_currency || 'USD') === currencyCode,
    )
    .reduce((sum, charge) => sum + charge.charge_amount, 0);
}

/**
 * Get unique currency codes from rate card charges.
 *
 * @param charges - Array of rate card charges
 * @returns Array of unique currency codes sorted alphabetically
 */
export function getUniqueCurrencies(
  charges: Array<{
    charge_currency?: string;
  }>,
): string[] {
  const currencies = new Set<string>();

  charges.forEach((charge) => {
    currencies.add(charge.charge_currency || 'USD');
  });

  return Array.from(currencies).sort();
}

/**
 * Calculate grand total in base currency from charges.
 * Uses base_currency_amount when available, falls back to charge_amount.
 *
 * @param charges - Array of rate card charges
 * @returns Grand total in base currency
 */
export function calculateGrandTotal(
  charges: Array<{
    base_currency_amount?: number | null;
    charge_amount: number;
    exchange_rate_to_base?: number | null;
  }>,
): number {
  return charges.reduce((sum, charge) => {
    const amount = charge.base_currency_amount ?? (charge.charge_amount * (charge.exchange_rate_to_base || 1));
    return sum + amount;
  }, 0);
}

/**
 * Calculate totals by segment using base currency amounts.
 * Uses base_currency_amount when available, falls back to charge_amount.
 *
 * @param charges - Array of rate card charges
 * @param lanePairId - Optional lane pair ID to filter charges
 * @returns Totals by segment in base currency
 */
export function calculateTotalsBySegmentInBaseCurrency(
  charges: Array<{
    charge_segment: string;
    charge_amount: number;
    base_currency_amount?: number | null;
    exchange_rate_to_base?: number | null;
    lane_pair?: { id: string } | null;
  }>,
  lanePairId?: string,
): Record<string, number> {
  const totals: Record<string, number> = {
    ORG: 0,
    PTP: 0,
    DEST: 0,
    MGMT: 0,
  };

  const filtered = lanePairId
    ? charges.filter((c) => c.lane_pair?.id === lanePairId)
    : charges;

  filtered.forEach((charge) => {
    const amount = charge.base_currency_amount ?? (charge.charge_amount * (charge.exchange_rate_to_base || 1));
    const segment = charge.charge_segment;
    if (segment in totals) {
      totals[segment]! += amount;
    }
  });

  return totals;
}

/**
 * Detect whether charges span multiple currencies.
 *
 * @param charges - Array of rate card charges
 * @param baseCurrency - The rate card's base currency
 * @returns true if any charge has a currency different from baseCurrency
 */
export function isMultiCurrency(
  charges: Array<{
    charge_currency?: string;
  }>,
  baseCurrency: string,
): boolean {
  return charges.some(
    (charge) =>
      charge.charge_currency &&
      charge.charge_currency !== baseCurrency,
  );
}

/**
 * Extract unique exchange rate pairs from charges.
 * Returns a map of "FROM->TO" to the exchange rate details.
 */
export function getUniqueExchangeRates(
  charges: Array<{
    charge_currency?: string;
    exchange_rate_to_base?: number | null;
    charge_amount: number;
    base_currency_amount?: number | null;
  }>,
  baseCurrency: string,
): Map<
  string,
  {
    fromCurrency: string;
    toCurrency: string;
    rate: number;
  }
> {
  const rateMap = new Map<
    string,
    {
      fromCurrency: string;
      toCurrency: string;
      rate: number;
    }
  >();

  charges.forEach((charge) => {
    const chargeCurrency = charge.charge_currency || 'USD';
    if (
      chargeCurrency !== baseCurrency &&
      charge.exchange_rate_to_base &&
      charge.exchange_rate_to_base !== 1.0
    ) {
      const key = `${chargeCurrency}->${baseCurrency}`;
      if (!rateMap.has(key)) {
        rateMap.set(key, {
          fromCurrency: chargeCurrency,
          toCurrency: baseCurrency,
          rate: charge.exchange_rate_to_base,
        });
      }
    }
  });

  return rateMap;
}
