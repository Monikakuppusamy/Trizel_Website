import 'server-only';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const OXR_API_BASE = 'https://openexchangerates.org/api/latest.json';
const SERVICE_NAMESPACE = 'exchange-rate-service';

/**
 * Major freight currencies supported by the platform.
 * Open Exchange Rates free tier returns USD-based rates only,
 * so cross-rate math is used for non-USD pairs.
 */
export const FREIGHT_CURRENCIES = [
  'USD',
  'AUD',
  'CNY',
  'EUR',
  'GBP',
  'NZD',
  'JPY',
  'SGD',
  'HKD',
  'INR',
  'THB',
  'KRW',
  'TWD',
  'MYR',
  'IDR',
  'PHP',
  'VND',
  'ZAR',
  'PLN',
  'BRL',
  'CAD',
] as const;

export type FreightCurrency = (typeof FREIGHT_CURRENCIES)[number];

interface OxrApiResponse {
  disclaimer: string;
  license: string;
  timestamp: number;
  base: string;
  rates: Record<string, number>;
}

interface CachedRate {
  base_currency: string;
  target_currency: string;
  rate: number;
  rate_date: string;
  source: string | null;
}

interface FetchResult {
  rates: Record<string, number>;
  rateDate: string;
}

function getTodayDateString(): string {
  return new Date().toISOString().split('T')[0]!;
}

/**
 * Service for fetching, caching, and computing exchange rates.
 * Uses Open Exchange Rates API (free tier, USD base only) with
 * cross-rate math for non-USD currency pairs.
 */
export class ExchangeRateService {
  /**
   * Get the exchange rate from one currency to another.
   * Returns the conversion factor: 1 unit of fromCurrency = rate units of toCurrency.
   *
   * Priority: account custom rate → OXR cache → OXR API → hardcoded fallback.
   * Pass accountId to check for account-specific custom rates first.
   */
  async getRate(
    fromCurrency: string,
    toCurrency: string,
    date?: string,
    accountId?: string,
  ): Promise<number> {
    if (fromCurrency === toCurrency) {
      return 1.0;
    }

    const targetDate = date ?? getTodayDateString();

    // Check account-specific custom rate first
    if (accountId) {
      const accountRate = await this.getAccountRate(accountId, fromCurrency, toCurrency, targetDate);
      if (accountRate !== null) {
        return accountRate;
      }
    }

    const rates = await this.getUsdBasedRates(targetDate);

    if (!rates) {
      const logger = await getLogger();
      logger.warn(
        { name: SERVICE_NAMESPACE, fromCurrency, toCurrency, date: targetDate },
        'No exchange rates available, returning 1.0 as default',
      );
      return 1.0;
    }

    return this.calculateCrossRate(fromCurrency, toCurrency, rates);
  }

  /**
   * Get exchange rates from a base currency to multiple target currencies.
   * Returns a map of currency code to conversion rate.
   * Pass accountId to check for account-specific custom rates first.
   */
  async getRates(
    baseCurrency: string,
    targetCurrencies: string[],
    date?: string,
    accountId?: string,
  ): Promise<Record<string, number>> {
    const result: Record<string, number> = {};
    const targetDate = date ?? getTodayDateString();

    // Filter out same-currency pairs
    const uniqueTargets = targetCurrencies.filter((c) => c !== baseCurrency);

    if (uniqueTargets.length === 0) {
      return result;
    }

    // Fetch USD-based rates and any account-specific custom rates for all
    // targets in parallel (2 queries total), instead of one getAccountRate()
    // round trip per target currency — the currencies table can hold 150-200+
    // rows, so a per-currency query here was the dominant cost on this page.
    const [rates, accountRates] = await Promise.all([
      this.getUsdBasedRates(targetDate),
      accountId
        ? this.getAccountRatesBatch(accountId, baseCurrency, uniqueTargets, targetDate)
        : Promise.resolve(new Map<string, number>()),
    ]);

    for (const target of uniqueTargets) {
      const accountRate = accountRates.get(target);
      if (accountRate !== undefined) {
        result[target] = accountRate;
        continue;
      }

      if (rates) {
        result[target] = this.calculateCrossRate(baseCurrency, target, rates);
      } else {
        result[target] = 1.0;
      }
    }

    return result;
  }

  /**
   * Fetch latest rates from Open Exchange Rates API and cache them in the database.
   * Returns the fetched rates or null if the fetch failed.
   */
  async fetchAndCacheRates(date?: string): Promise<FetchResult | null> {
    const logger = await getLogger();
    const rateDate = date ?? getTodayDateString();
    const ctx = { name: SERVICE_NAMESPACE, rateDate };

    const appId = process.env.OPEN_EXCHANGE_RATES_APP_ID;

    if (!appId) {
      logger.error(
        ctx,
        'OPEN_EXCHANGE_RATES_APP_ID environment variable is not set',
      );
      return null;
    }

    try {
      logger.info(ctx, 'Fetching latest exchange rates from OXR API');

      const url = `${OXR_API_BASE}?app_id=${appId}`;
      const response = await fetch(url);

      if (!response.ok) {
        logger.error(
          { ...ctx, status: response.status },
          'OXR API returned non-OK status',
        );
        return null;
      }

      const data = (await response.json()) as OxrApiResponse;

      // Build rows for upsert: store USD-based rates for every currency in the
      // admin-managed `currencies` reference table (ST-015). Previously gated by
      // the hardcoded FREIGHT_CURRENCIES shortlist — OXR returns 200+ currencies
      // per call, so the shortlist was an app-side limit, not an API one. The
      // `currencies` table is the database-backed, admin-extensible source of
      // truth, so caching exactly that set keeps the dropdown and the cache in
      // sync without storing pairs nobody uses.
      const managedCodes = await this.getManagedCurrencyCodes();
      const rows = managedCodes
        .filter((c) => c !== 'USD')
        .map((currency) => {
          const rate = data.rates[currency];
          if (rate === undefined) return null;

          return {
            base_currency: 'USD',
            target_currency: currency,
            rate,
            rate_date: rateDate,
            source: 'openexchangerates',
          };
        })
        .filter(Boolean);

      // Write rates using admin client (bypasses RLS)
      if (rows.length > 0) {
        const adminClient = getSupabaseServerAdminClient();

        const { error } = await adminClient.from('exchange_rates').upsert(
          rows as Array<{
            base_currency: string;
            target_currency: string;
            rate: number;
            rate_date: string;
            source: string;
          }>,
          {
            onConflict: 'base_currency,target_currency,rate_date,source',
          },
        );

        if (error) {
          logger.error(
            { ...ctx, error },
            'Failed to cache exchange rates in database',
          );
        } else {
          logger.info(
            { ...ctx, ratesCount: rows.length },
            'Exchange rates cached successfully',
          );
        }
      }

      return { rates: data.rates, rateDate };
    } catch (error) {
      logger.error(
        { ...ctx, error },
        'Failed to fetch exchange rates from OXR API',
      );
      return null;
    }
  }

  /**
   * The set of currency codes we cache rates for = the admin-managed
   * `currencies` reference table (ST-015), not the legacy hardcoded
   * FREIGHT_CURRENCIES shortlist. Uses the admin client because this runs in
   * contexts without a user session (e.g. the refresh cron). Falls back to
   * FREIGHT_CURRENCIES if the table can't be read or is empty, so the cache is
   * never left without a currency set to populate.
   */
  private async getManagedCurrencyCodes(): Promise<string[]> {
    try {
      const adminClient = getSupabaseServerAdminClient();
      const { data, error } = await adminClient
        .from('currencies')
        .select('currency_code');

      if (error || !data || data.length === 0) {
        return [...FREIGHT_CURRENCIES];
      }

      const codes = data
        .map((row) => row.currency_code)
        .filter((code): code is string => Boolean(code));

      return codes.length > 0 ? codes : [...FREIGHT_CURRENCIES];
    } catch {
      return [...FREIGHT_CURRENCIES];
    }
  }

  /**
   * Look up a custom exchange rate from account_exchange_rates table.
   * Checks both the direct pair (from→to) and the reverse pair (to→from, returning 1/rate).
   * Returns null if no custom rate is found.
   */
  private async getAccountRate(
    accountId: string,
    fromCurrency: string,
    toCurrency: string,
    date: string,
  ): Promise<number | null> {
    try {
      const client = getSupabaseServerClient();

      // Check direct pair
      const { data: directRate } = await client
        .from('account_exchange_rates')
        .select('rate')
        .eq('account_id', accountId)
        .eq('from_currency', fromCurrency)
        .eq('to_currency', toCurrency)
        .eq('is_active', true)
        .lte('effective_from', date)
        .or(`effective_to.is.null,effective_to.gte.${date}`)
        .order('effective_from', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (directRate) {
        const logger = await getLogger();
        logger.debug(
          { name: SERVICE_NAMESPACE, accountId, fromCurrency, toCurrency, rate: directRate.rate },
          'Using account custom exchange rate (direct)',
        );
        return directRate.rate;
      }

      // Check reverse pair
      const { data: reverseRate } = await client
        .from('account_exchange_rates')
        .select('rate')
        .eq('account_id', accountId)
        .eq('from_currency', toCurrency)
        .eq('to_currency', fromCurrency)
        .eq('is_active', true)
        .lte('effective_from', date)
        .or(`effective_to.is.null,effective_to.gte.${date}`)
        .order('effective_from', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (reverseRate) {
        const logger = await getLogger();
        const invertedRate = 1 / reverseRate.rate;
        logger.debug(
          { name: SERVICE_NAMESPACE, accountId, fromCurrency, toCurrency, rate: invertedRate },
          'Using account custom exchange rate (reverse)',
        );
        return invertedRate;
      }

      return null;
    } catch {
      return null;
    }
  }

  /**
   * Batched version of getAccountRate() for multiple target currencies at once:
   * 2 queries total (direct pairs + reverse pairs) instead of up to 2 queries
   * per target currency. Same precedence as getAccountRate — for a given
   * target, a direct-pair rate wins over a reverse-pair rate — and the same
   * "most recent effective_from wins" tie-break, applied in JS after fetching
   * all candidate rows.
   */
  private async getAccountRatesBatch(
    accountId: string,
    baseCurrency: string,
    targetCurrencies: string[],
    date: string,
  ): Promise<Map<string, number>> {
    const result = new Map<string, number>();

    try {
      const client = getSupabaseServerClient();

      const [{ data: directRows }, { data: reverseRows }] = await Promise.all([
        client
          .from('account_exchange_rates')
          .select('to_currency, rate, effective_from')
          .eq('account_id', accountId)
          .eq('from_currency', baseCurrency)
          .in('to_currency', targetCurrencies)
          .eq('is_active', true)
          .lte('effective_from', date)
          .or(`effective_to.is.null,effective_to.gte.${date}`)
          .order('effective_from', { ascending: false }),
        client
          .from('account_exchange_rates')
          .select('from_currency, rate, effective_from')
          .eq('account_id', accountId)
          .eq('to_currency', baseCurrency)
          .in('from_currency', targetCurrencies)
          .eq('is_active', true)
          .lte('effective_from', date)
          .or(`effective_to.is.null,effective_to.gte.${date}`)
          .order('effective_from', { ascending: false }),
      ]);

      // Each query is ordered by effective_from desc, so for a given target
      // currency the first row encountered is the most recent — keep only that.
      for (const row of reverseRows ?? []) {
        if (!result.has(row.from_currency)) {
          result.set(row.from_currency, 1 / row.rate);
        }
      }

      // Direct-pair rates take precedence over reverse-pair rates, so apply
      // them last, overwriting anything set above.
      const seenDirect = new Set<string>();
      for (const row of directRows ?? []) {
        if (!seenDirect.has(row.to_currency)) {
          seenDirect.add(row.to_currency);
          result.set(row.to_currency, row.rate);
        }
      }

      return result;
    } catch {
      return result;
    }
  }

  /**
   * Get USD-based rates for a given date. Uses cache-first pattern:
   * 1. Check DB for rates on the target date
   * 2. If not found, fetch from API and cache
   * 3. If API fails, fall back to most recent cached rates
   */
  private async getUsdBasedRates(
    targetDate: string,
  ): Promise<Record<string, number> | null> {
    const logger = await getLogger();
    const ctx = { name: SERVICE_NAMESPACE, targetDate };

    // Step 1: Check cache for today's rates
    const cachedRates = await this.getCachedRates(targetDate);

    if (cachedRates && cachedRates.length > 0) {
      return this.ratesToMap(cachedRates);
    }

    // Step 2: No cached rates for this date; fetch from API
    logger.info(ctx, 'No cached rates found, fetching from API');

    const fetchResult = await this.fetchAndCacheRates(targetDate);

    if (fetchResult) {
      return fetchResult.rates;
    }

    // Step 3: API failed; fall back to most recent cached rates
    logger.warn(ctx, 'API fetch failed, falling back to most recent cached rates');

    const fallbackRates = await this.getMostRecentCachedRates();

    if (fallbackRates && fallbackRates.length > 0) {
      return this.ratesToMap(fallbackRates);
    }

    // Step 4: No cached rates at all; use hardcoded approximate rates
    logger.warn(ctx, 'No cached exchange rates available, using hardcoded fallback rates');
    return this.getHardcodedFallbackRates();
  }

  /**
   * Query cached rates for a specific date using RLS-protected read client.
   */
  private async getCachedRates(
    targetDate: string,
  ): Promise<CachedRate[] | null> {
    try {
      const client = getSupabaseServerClient();
      const { data, error } = await client
        .from('exchange_rates')
        .select('base_currency, target_currency, rate, rate_date, source')
        .eq('base_currency', 'USD')
        .eq('rate_date', targetDate)
        .eq('source', 'openexchangerates');

      if (error) {
        const logger = await getLogger();
        logger.error(
          { name: SERVICE_NAMESPACE, error },
          'Failed to query cached exchange rates',
        );
        return null;
      }

      return data as CachedRate[];
    } catch {
      return null;
    }
  }

  /**
   * Get the most recent cached rates (any date) as a fallback.
   *
   * Pulls the newest rows (ordered by date desc) and keeps only those for the
   * single latest date. The limit is a generous cap rather than the old
   * FREIGHT_CURRENCIES.length, which would truncate now that we cache the full
   * admin-managed currency list (~150–200/day) instead of a ~20-currency list.
   */
  private async getMostRecentCachedRates(): Promise<CachedRate[] | null> {
    try {
      const client = getSupabaseServerClient();
      const { data, error } = await client
        .from('exchange_rates')
        .select('base_currency, target_currency, rate, rate_date, source')
        .eq('base_currency', 'USD')
        .eq('source', 'openexchangerates')
        .order('rate_date', { ascending: false })
        .limit(500);

      if (error || !data || data.length === 0) {
        return null;
      }

      // The result may include tail rows from older dates; keep only the most
      // recent date's full set.
      const rows = data as CachedRate[];
      const latestDate = rows[0]!.rate_date;
      return rows.filter((r) => r.rate_date === latestDate);
    } catch {
      return null;
    }
  }

  /**
   * Hardcoded approximate USD-based rates used as a last-resort fallback
   * when no API key is configured and the exchange_rates table is empty.
   * These are approximate Feb 2026 rates and should be replaced by live
   * data as soon as OPEN_EXCHANGE_RATES_APP_ID is set.
   */
  private getHardcodedFallbackRates(): Record<string, number> {
    return {
      USD: 1,
      AUD: 1.58,
      CNY: 7.25,
      EUR: 0.92,
      GBP: 0.79,
      NZD: 1.72,
      JPY: 152.5,
      SGD: 1.34,
      HKD: 7.82,
      INR: 83.1,
      THB: 35.4,
      KRW: 1330,
      TWD: 31.5,
      MYR: 4.72,
      IDR: 15700,
      PHP: 56.2,
      VND: 24500,
      ZAR: 18.5,
      PLN: 4.05,
      BRL: 5.15,
      CAD: 1.37,
    };
  }

  /**
   * Calculate cross-rate for non-USD pairs using USD-based rates.
   * Formula: FROM -> TO = USD_TO / USD_FROM
   * (Both rates are expressed as "1 USD = X units of currency")
   */
  private calculateCrossRate(
    fromCurrency: string,
    toCurrency: string,
    usdRates: Record<string, number>,
  ): number {
    // Direct USD conversion
    if (fromCurrency === 'USD') {
      return usdRates[toCurrency] ?? 1.0;
    }

    if (toCurrency === 'USD') {
      const fromRate = usdRates[fromCurrency];
      return fromRate ? 1 / fromRate : 1.0;
    }

    // Cross-rate: FROM -> TO = USD_TO / USD_FROM
    const fromRate = usdRates[fromCurrency];
    const toRate = usdRates[toCurrency];

    if (!fromRate || !toRate) {
      return 1.0;
    }

    return toRate / fromRate;
  }

  /**
   * Convert an array of cached rate rows into a currency -> rate map.
   */
  private ratesToMap(rates: CachedRate[]): Record<string, number> {
    const map: Record<string, number> = { USD: 1 };

    for (const row of rates) {
      map[row.target_currency] = row.rate;
    }

    return map;
  }
}

/**
 * Fill a missing `base_currency_amount` on charges using the correct
 * `charge_currency -> baseCurrency` cross-rate from ExchangeRateService.
 *
 * Some legacy/partial charges have a null `base_currency_amount` (and sometimes
 * a stale `exchange_rate_to_base`), which makes the rate-card detail page render
 * a blank converted amount. This recomputes the value at READ time without
 * mutating the row. Only non-percentage, foreign-currency charges with a null
 * base amount and a known charge amount are touched — valid values (and PCT
 * charges, which the UI derives from sibling charges) are left untouched.
 */
export async function fillMissingBaseCurrencyAmounts<
  T extends {
    charge_currency?: string | null;
    charge_amount?: number | null;
    base_currency_amount?: number | null;
    exchange_rate_to_base?: number | null;
    uom?: string | null;
  },
>(
  charges: T[],
  baseCurrency: string,
  accountId?: string | null,
): Promise<Array<T & { base_currency_amount_is_today_rate?: boolean }>> {
  const needsRate = (c: T): boolean => {
    const currency = c.charge_currency || baseCurrency;
    return (
      c.uom !== 'PCT' &&
      currency !== baseCurrency &&
      c.base_currency_amount == null &&
      c.charge_amount != null
    );
  };

  const currencies = new Set<string>();
  for (const c of charges) {
    if (needsRate(c)) currencies.add(c.charge_currency || baseCurrency);
  }
  if (currencies.size === 0) return charges;

  const service = new ExchangeRateService();
  const rateByCurrency = new Map<string, number>();

  for (const currency of currencies) {
    try {
      const rate = await service.getRate(currency, baseCurrency, undefined, accountId ?? undefined);
      // getRate returns 1.0 as its "no rates available" sentinel; a genuine
      // cross-rate between distinct freight currencies is never exactly 1, so
      // skip it to avoid fabricating a 1:1 conversion.
      if (rate && rate > 0 && rate !== 1) {
        rateByCurrency.set(currency, rate);
      }
    } catch {
      // Lookup failed — leave unfilled; the UI degrades to amount-only.
    }
  }
  if (rateByCurrency.size === 0) return charges;

  return charges.map((c) => {
    if (!needsRate(c)) return c;
    const rate = rateByCurrency.get(c.charge_currency || baseCurrency);
    if (!rate) return c;
    return {
      ...c,
      exchange_rate_to_base: rate,
      base_currency_amount:
        Math.round((c.charge_amount as number) * rate * 100) / 100,
      // Today's rate, not the card's: the row may show it, but a total in the
      // upload-time mode must not count it as converted, or the page would show a
      // complete total where rate_card_summaries counts the charge as
      // unconverted (TRZ-338 review of #696). See storedConvertedBaseAmount.
      base_currency_amount_is_today_rate: true,
    };
  });
}
