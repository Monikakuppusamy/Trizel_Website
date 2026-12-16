import 'server-only';

import { getLogger } from '@kit/shared/logger';

import { ExchangeRateService } from '../../../rate-cards/_lib/server/exchange-rate-service';
import type { CurrencyLineItem } from '../schemas/enhanced-extracted-data.schema';

const NAMESPACE = 'invoices.fx.enrich';

export interface EnrichFxInput {
  lineItems: CurrencyLineItem[];
  baseCurrency: string;
  /** Optional account id — enables account-custom rates (tier 1 of the service). */
  accountId?: string;
  /** Optional invoice date (YYYY-MM-DD) — anchors the rate lookup; defaults to today. */
  invoiceDate?: string;
}

export interface EnrichFxResult {
  lineItems: CurrencyLineItem[];
  rates: Record<string, number>;
  missingRates: string[];
}

/**
 * Phase 50-14 gap closure: hydrate missing exchange_rate + converted_amount
 * on multi-currency line items by reusing the existing 4-tier
 * ExchangeRateService (account custom → DB cache → OXR live → hardcoded
 * fallback).
 *
 * **Never throws.** On any service failure, returns the input verbatim so the
 * detail page continues to render (calculateGrandTotal will surface the
 * missing rates via hasUnconvertedItems).
 *
 * **FX direction:** ExchangeRateService.getRate semantics are "1 fromCurrency
 * = rate toCurrency". `getRates(base, [target])` returns
 * `rates[target] = "1 base = rate target"`. To convert AMOUNT in target
 * currency back to baseCurrency we use `amount / rate`. This matches the
 * formula in `calculateGrandTotal` branch 3.
 */
export async function enrichFxLineItems(
  input: EnrichFxInput,
): Promise<EnrichFxResult> {
  const { lineItems, baseCurrency, accountId, invoiceDate } = input;
  const logger = await getLogger();

  // Identify foreign-currency items that lack converted_amount.
  const foreignCodes = new Set<string>();
  for (const item of lineItems) {
    const code = item.currency_code;
    if (
      code &&
      code !== baseCurrency &&
      (item.converted_amount === null || item.converted_amount === undefined)
    ) {
      foreignCodes.add(code);
    }
  }
  if (foreignCodes.size === 0) {
    return { lineItems, rates: {}, missingRates: [] };
  }

  let rates: Record<string, number> = {};
  try {
    const service = new ExchangeRateService();
    rates = await service.getRates(
      baseCurrency,
      Array.from(foreignCodes),
      invoiceDate,
      accountId,
    );
  } catch (err) {
    logger.error(
      {
        name: NAMESPACE,
        baseCurrency,
        foreignCodes: Array.from(foreignCodes),
        error: err,
      },
      'ExchangeRateService.getRates threw; returning line items unhydrated',
    );
    return { lineItems, rates: {}, missingRates: Array.from(foreignCodes) };
  }

  const missingRates: string[] = [];
  const hydrated: CurrencyLineItem[] = lineItems.map((item) => {
    const code = item.currency_code;
    if (
      !code ||
      code === baseCurrency ||
      typeof item.converted_amount === 'number'
    ) {
      return item;
    }
    const rate = rates[code];
    if (typeof rate !== 'number' || rate <= 0) {
      if (!missingRates.includes(code)) {
        missingRates.push(code);
      }
      return item;
    }
    // Direction matches calculateGrandTotal Task 1.4 — foreign→base = amount / rate.
    const converted = item.amount / rate;
    return {
      ...item,
      converted_amount: Number(converted.toFixed(4)),
      // Store exchange_rate as base-per-foreign so the UI labels match the
      // formula. e.g. 1 PLN = 0.2353 EUR (rendered via formatExchangeRate).
      exchange_rate: Number((1 / rate).toFixed(8)),
      exchange_rate_formula:
        item.exchange_rate_formula ??
        `${item.amount} ${code} ÷ ${rate.toFixed(6)} = ${converted.toFixed(2)} ${baseCurrency}`,
    };
  });

  if (missingRates.length > 0) {
    logger.warn(
      {
        name: NAMESPACE,
        baseCurrency,
        missingRates,
      },
      'ExchangeRateService returned no rate for one or more foreign currencies',
    );
  }

  return { lineItems: hydrated, rates, missingRates };
}
