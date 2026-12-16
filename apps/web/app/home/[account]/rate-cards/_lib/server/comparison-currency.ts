'use server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { assertAccountAccess } from '~/lib/server/assert-access';

import { ExchangeRateService } from './exchange-rate-service';

const NAMESPACE = 'rate-cards.comparison-currency';

export interface ComparisonCurrencyOption {
  code: string;
  description: string;
  /** false when no current rate exists for this currency (charges fall back to base). */
  hasRate: boolean;
}

export interface ComparisonCurrencyData {
  /** All currencies from the master, for the comparison-currency selector. */
  currencies: ComparisonCurrencyOption[];
  /**
   * USD-pivot rate map: "1 USD = usdRates[code] units of code" (includes USD: 1).
   * The client derives any cross-rate as usdRates[to] / usdRates[from], which lets
   * it convert every charge / card base into whatever comparison currency is chosen,
   * in either rate mode, without another round-trip.
   */
  usdRates: Record<string, number>;
  /** Default comparison currency (platform/account base). */
  accountBaseCurrency: string;
}

const ACCOUNT_BASE_CURRENCY = 'AUD';

/**
 * Load the data needed to power the comparison-currency selector + conversion on
 * the rate-comparison surfaces (results page + dashboard).
 *
 * Read-only. Account-specific custom rates are honored because ExchangeRateService
 * checks account_exchange_rates first.
 */
export async function getComparisonCurrencyData(
  accountId: string,
): Promise<ComparisonCurrencyData> {
  const logger = await getLogger();
  const ctx = { name: NAMESPACE, accountId };

  // Safe default: a usable shape even if everything below fails. Callers degrade
  // to base-currency amounts rather than breaking the comparison view.
  const fallback: ComparisonCurrencyData = {
    currencies: [],
    usdRates: { USD: 1 },
    accountBaseCurrency: ACCOUNT_BASE_CURRENCY,
  };

  if (!accountId) {
    logger.warn(ctx, 'getComparisonCurrencyData called without an accountId');
    return fallback;
  }

  // TRZ-314: a server action any browser can call. Signed in and a member of the account, before ExchangeRateService
  // may refresh the shared exchange_rates cache through the service-role client. Outside the try below, so a refusal
  // is an error and not the silent fallback.
  await assertAccountAccess(accountId);

  try {
    const client = getSupabaseServerClient();

    const { data: currencyRows, error: currencyError } = await client
      .from('currencies')
      .select('currency_code, description')
      .order('currency_code');

    if (currencyError) {
      logger.error(
        { ...ctx, error: currencyError },
        'Failed to load currency master for comparison',
      );
    }

    const currencyList = (currencyRows ?? []).filter(
      (c): c is { currency_code: string; description: string | null } =>
        Boolean(c.currency_code),
    );

    const nonUsdCodes = currencyList
      .map((c) => c.currency_code)
      .filter((code) => code !== 'USD');

    // USD-pivot rates: "1 USD = rate units of code".
    const usdRates: Record<string, number> = { USD: 1 };
    if (nonUsdCodes.length > 0) {
      try {
        const fetched = await new ExchangeRateService().getRates(
          'USD',
          nonUsdCodes,
          undefined,
          accountId,
        );
        Object.assign(usdRates, fetched);
      } catch (error) {
        // Non-fatal: currencies without a rate are flagged hasRate=false and
        // the client falls back to base amounts.
        logger.warn(
          { ...ctx, error },
          'Failed to fetch exchange rates for comparison; using base amounts',
        );
      }
    }

    const currencies: ComparisonCurrencyOption[] = currencyList.map((c) => {
      const code = c.currency_code;
      const r = usdRates[code];
      return {
        code,
        description: c.description ?? code,
        // USD always has a rate (pivot); others need a real, non-sentinel rate.
        hasRate: code === 'USD' || (typeof r === 'number' && r > 0 && r !== 1),
      };
    });

    return {
      currencies,
      usdRates,
      accountBaseCurrency: ACCOUNT_BASE_CURRENCY,
    };
  } catch (error) {
    logger.error({ ...ctx, error }, 'Unexpected error loading comparison currency data');
    return fallback;
  }
}
