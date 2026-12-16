/**
 * Currency Helper Utilities
 *
 * Helper functions for formatting currency values, exchange rates,
 * and performing currency conversions for multi-currency invoice display.
 */

/**
 * Format an exchange rate conversion formula
 *
 * @param original - Original amount in source currency
 * @param rate - Exchange rate (multiplier)
 * @param converted - Converted amount in target currency
 * @param fromCurrency - Source currency code (e.g., 'NZD')
 * @param toCurrency - Target currency code (e.g., 'AUD')
 * @returns Formatted string like "505 NZD × 0.90235644 = 455.69 AUD"
 *
 * @example
 * formatExchangeRate(505, 0.90235644, 455.69, 'NZD', 'AUD')
 * // Returns: "505 NZD × 0.90235644 = 455.69 AUD"
 */
export function formatExchangeRate(
  original: number | null | undefined,
  rate: number | null | undefined,
  converted: number | null | undefined,
  fromCurrency: string,
  toCurrency: string
): string {
  // Handle null/undefined exchange rates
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

  // Format numbers with appropriate precision
  const formattedOriginal = formatNumber(original, 2);
  const formattedRate = formatNumber(rate, 8); // Exchange rates need more precision
  const formattedConverted = formatNumber(converted, 2);

  return `${formattedOriginal} ${fromCurrency} × ${formattedRate} = ${formattedConverted} ${toCurrency}`;
}

/**
 * Format a number with specified decimal places
 *
 * @param value - Number to format
 * @param decimals - Number of decimal places (default: 2)
 * @returns Formatted number string
 */
export function formatNumber(value: number, decimals: number = 2): string {
  return value.toFixed(decimals);
}

/**
 * Format currency amount using Intl.NumberFormat
 *
 * @param amount - Amount to format
 * @param currencyCode - ISO 4217 currency code (e.g., 'AUD', 'USD', 'NZD')
 * @returns Formatted currency string (e.g., "$1,234.56")
 */
export function formatCurrency(
  amount: number | null | undefined,
  currencyCode: string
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
  } catch (error) {
    // Fallback if currency code is invalid
    return `${currencyCode} ${formatNumber(amount, 2)}`;
  }
}

/**
 * Calculate subtotal for a specific currency from line items
 *
 * @param lineItems - Array of line items with currency information
 * @param currencyCode - Currency code to calculate subtotal for
 * @returns Subtotal in the specified currency
 */
export function calculateCurrencySubtotal(
  lineItems: Array<{
    currency_code?: string | null;
    original_amount?: number | null;
    amount: number;
  }>,
  currencyCode: string
): number {
  return lineItems
    .filter((item) => item.currency_code === currencyCode)
    .reduce((sum, item) => {
      // Use original_amount if available, otherwise use amount
      const amount = item.original_amount ?? item.amount;
      return sum + amount;
    }, 0);
}

/**
 * Get unique currency codes from line items
 *
 * @param lineItems - Array of line items with currency information
 * @returns Array of unique currency codes sorted alphabetically
 */
export function getUniqueCurrencies(
  lineItems: Array<{
    currency_code?: string | null;
  }>,
  baseCurrency: string
): string[] {
  const currencies = new Set<string>();

  lineItems.forEach((item) => {
    if (item.currency_code) {
      currencies.add(item.currency_code);
    } else {
      // If no currency_code specified, assume base currency
      currencies.add(baseCurrency);
    }
  });

  return Array.from(currencies).sort();
}

/**
 * Result of an FX-aware grand-total calculation.
 *
 * Phase 50-14 (UAT Gap C closure): the previous signature returned a bare
 * `number`, which silently summed raw foreign-currency amounts when
 * `converted_amount` was null (e.g. 40 EUR + 169.64 PLN → €209.64). The new
 * shape lets callers detect rows that could not be converted so the UI can
 * surface a warning instead of corrupting the total.
 */
export interface GrandTotalResult {
  /** Sum in base currency. */
  total: number;
  /** True if at least one line item was SKIPPED because no FX rate was available. */
  hasUnconvertedItems: boolean;
  /** Foreign-currency codes that were skipped due to missing rates (deduped, for diagnostics). */
  missingRates: string[];
}

/**
 * Calculate grand total in base currency from multi-currency line items.
 *
 * Phase 50-14 gap closure: FX-aware. Resolution order per item:
 *   1. item.converted_amount (trust the extraction).
 *   2. Same currency as base (or unspecified) → item.amount directly.
 *   3. rates[item.currency_code] available → convert via `amount / rate`.
 *      (Direction matches ExchangeRateService.getRate semantics:
 *      `getRates(base, [target])` returns `rates[target] = "1 base = rate
 *      units of target"`, so foreign→base = amount / rate.)
 *   4. None of the above → skip the line, flag hasUnconvertedItems=true.
 *
 * @param lineItems - Array of line items with optional currency/converted info.
 * @param baseCurrency - Invoice base currency (e.g. 'EUR'). If undefined,
 *                      legacy naive sum is performed for backward compat.
 * @param rates - Optional map of foreign-currency-code → conversion factor
 *               relative to baseCurrency. Source: ExchangeRateService.getRates.
 */
export function calculateGrandTotal(
  lineItems: Array<{
    converted_amount?: number | null;
    amount: number;
    currency_code?: string | null;
  }>,
  baseCurrency?: string,
  rates?: Record<string, number>,
): GrandTotalResult {
  // Legacy single-arg path (preserve existing behavior so unrelated callers
  // — like the rate-cards integration test that calls with no baseCurrency —
  // don't break before they're explicitly migrated to the new signature).
  if (!baseCurrency) {
    const total = lineItems.reduce((sum, item) => {
      const amount = item.converted_amount ?? item.amount;
      return sum + amount;
    }, 0);
    return { total, hasUnconvertedItems: false, missingRates: [] };
  }

  let total = 0;
  const missingRates = new Set<string>();
  for (const item of lineItems) {
    // 1. Trust extraction's converted_amount when present.
    if (typeof item.converted_amount === 'number') {
      total += item.converted_amount;
      continue;
    }
    // 2. Same-currency or unspecified currency → amount is already in base.
    const code: string = item.currency_code ?? baseCurrency;
    if (code === baseCurrency) {
      total += item.amount;
      continue;
    }
    // 3. FX-aware conversion via provided rates map.
    const rate = rates?.[code];
    if (typeof rate === 'number' && rate > 0) {
      // Formula direction: ExchangeRateService.getRate returns "1 fromCurrency
      // = rate toCurrency". getRates(baseCurrency, [target]) gives
      // rates[target] = "1 baseCurrency = rates[target] target". Therefore
      // foreign→base = amount / rate (cross-verified via Task 1.4 test).
      total += item.amount / rate;
      continue;
    }
    // 4. No rate available — skip and flag.
    missingRates.add(code);
  }

  return {
    total,
    hasUnconvertedItems: missingRates.size > 0,
    missingRates: Array.from(missingRates),
  };
}
