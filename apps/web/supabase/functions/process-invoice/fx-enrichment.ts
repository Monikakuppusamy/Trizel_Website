/**
 * Phase 50-14 Task 5 — Inline FX enrichment helper for the process-invoice
 * Deno edge function.
 *
 * Mirrors the 4-tier rate-lookup strategy from the Next.js service at
 * `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts`,
 * but ported to a Deno-compatible pure-ESM module that can also be exercised
 * by Vitest (the edge function itself uses URL imports for std/std@*.* and
 * supabase-js@*, which Vitest cannot resolve — so the enrichment logic lives
 * here, behind dependency injection, and the edge function imports it via a
 * relative `./fx-enrichment.ts` path that Deno auto-resolves).
 *
 * Tier order (per service):
 *   1. account_exchange_rates direct or inverse pair for the account_id.
 *   2. exchange_rates DB cache (USD-based) for the invoice date.
 *   3. OXR live fetch via OPEN_EXCHANGE_RATES_APP_ID, persisted to tier 2 cache.
 *   4. Hardcoded USD-based fallback table (mirror of the Feb 2026 service
 *      snapshot).
 *
 * Non-USD pairs use the same cross-rate math as the Next.js service:
 *   `FROM->TO = USD_TO / USD_FROM` (both expressed as 1 USD = X units).
 *
 * FX direction convention:
 *   - getRates(base, target) returns `1 base = rate target` (i.e. EUR→PLN
 *     ≈ 4.40 means 1 EUR = 4.40 PLN).
 *   - To convert a foreign amount BACK to base currency:
 *       `baseAmount = foreignAmount / rate`
 *   - This matches calculateGrandTotal Task 1.4 and enrich-fx-line-items.ts.
 *   - exchange_rate stored on the line item is base-per-foreign (1/rate) so the
 *     UI label `1 PLN = 0.2272 EUR` reads naturally.
 *
 * Resilience: this helper NEVER throws. Any individual tier failure logs and
 * falls through to the next tier. If all tiers fail, the original line item is
 * returned unchanged.
 */

// -- Constants ---------------------------------------------------------

const HARDCODED_FALLBACK_USD_RATES: Record<string, number> = {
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

const OXR_API_BASE = 'https://openexchangerates.org/api/latest.json';

// -- Types -------------------------------------------------------------

export interface FxEnrichmentLogger {
  info(payload: unknown, message?: string): void;
  warn(payload: unknown, message?: string): void;
  error(payload: unknown, message?: string): void;
  debug?(payload: unknown, message?: string): void;
}

/**
 * Minimal supabase-js-like client surface — only what this helper uses. The
 * real edge function passes its `supabaseClient`; tests inject a chainable
 * mock.
 */
export interface FxEnrichmentDbClient {
  from(table: string): unknown;
}

export interface FxEnrichmentDeps {
  dbClient: FxEnrichmentDbClient;
  /** Pluggable fetch (defaults to global fetch in the edge runtime). */
  fetch: typeof fetch;
  /** Pluggable env reader (in Deno: `Deno.env.get`). */
  getEnv: (key: string) => string | undefined;
  /** Optional logger; falls back to console.* if absent. */
  logger?: FxEnrichmentLogger;
}

export interface ExtractedDataLike {
  currency?: string | null;
  line_items?: Array<Record<string, unknown>> | null;
  [k: string]: unknown;
}

export interface EnrichExtractedDataFxOptions {
  accountId?: string;
  invoiceDate?: string;
  deps: FxEnrichmentDeps;
}

// -- Main entry point --------------------------------------------------

/**
 * Enrich each foreign-currency line item in `extractedData` with
 * `converted_amount`, `exchange_rate`, and `exchange_rate_formula` so the
 * persisted JSONB is self-consistent.
 *
 * Returns a NEW extractedData object; the input is not mutated.
 */
export async function enrichExtractedDataFx(
  extractedData: ExtractedDataLike,
  options: EnrichExtractedDataFxOptions,
): Promise<ExtractedDataLike> {
  const { accountId, invoiceDate, deps } = options;
  const logger = deps.logger ?? consoleLogger();

  const baseCurrency = (extractedData.currency ?? '').toUpperCase();
  const lineItems = Array.isArray(extractedData.line_items)
    ? extractedData.line_items
    : [];

  if (!baseCurrency || lineItems.length === 0) {
    return extractedData;
  }

  // Collect foreign-currency codes that lack converted_amount.
  const foreignCodes = new Set<string>();
  for (const item of lineItems) {
    const code = typeof item.currency_code === 'string'
      ? item.currency_code.toUpperCase()
      : null;
    if (
      code &&
      code !== baseCurrency &&
      (item.converted_amount === null || item.converted_amount === undefined)
    ) {
      foreignCodes.add(code);
    }
  }
  if (foreignCodes.size === 0) {
    return extractedData;
  }

  // Build rates map for each foreign code via the 4-tier strategy.
  const rates: Record<string, number> = {};
  const targetDate = invoiceDate ?? new Date().toISOString().slice(0, 10);

  // Tier 2 (DB cache) is fetched once and reused for tier-2/4 cross-rate math.
  // Tier 3 (live OXR) is fetched lazily only if tier-2 returns nothing.
  let usdRates: Record<string, number> | null = null;
  let usdRatesLoaded = false;
  const loadUsdRates = async (): Promise<Record<string, number>> => {
    if (usdRatesLoaded) {
      return usdRates ?? HARDCODED_FALLBACK_USD_RATES;
    }
    usdRatesLoaded = true;

    // Tier 2: DB cache for the target date.
    try {
      const cached = await selectExchangeRates(
        deps.dbClient,
        targetDate,
        logger,
      );
      if (cached && cached.length > 0) {
        usdRates = ratesToMap(cached);
        return usdRates;
      }
    } catch (err) {
      logger.error(
        { name: 'fx.enrich.tier2', error: String(err) },
        'exchange_rates cache read failed; trying OXR',
      );
    }

    // Tier 3: OXR live fetch.
    try {
      const appId = deps.getEnv('OPEN_EXCHANGE_RATES_APP_ID');
      if (appId) {
        const response = await deps.fetch(
          `${OXR_API_BASE}?app_id=${appId}`,
        );
        if (response.ok) {
          const data = (await response.json()) as {
            base?: string;
            rates?: Record<string, number>;
          };
          if (data.rates && typeof data.rates === 'object') {
            usdRates = { USD: 1, ...data.rates };
            // Best-effort cache write into exchange_rates (mirror of service
            // behavior). Failure here does not abort enrichment.
            void persistExchangeRates(
              deps.dbClient,
              data.rates,
              targetDate,
              logger,
            );
            return usdRates;
          }
        } else {
          logger.warn(
            { name: 'fx.enrich.tier3', status: response.status },
            'OXR API returned non-OK status',
          );
        }
      } else {
        logger.warn(
          { name: 'fx.enrich.tier3' },
          'OPEN_EXCHANGE_RATES_APP_ID not set; skipping live fetch',
        );
      }
    } catch (err) {
      logger.error(
        { name: 'fx.enrich.tier3', error: String(err) },
        'OXR API fetch failed; falling through to hardcoded rates',
      );
    }

    // Tier 4: hardcoded fallback.
    logger.warn(
      { name: 'fx.enrich.tier4', baseCurrency, targets: Array.from(foreignCodes) },
      'using hardcoded fallback exchange rates',
    );
    usdRates = HARDCODED_FALLBACK_USD_RATES;
    return usdRates;
  };

  for (const code of foreignCodes) {
    // Tier 1: account-custom rate.
    if (accountId) {
      try {
        const accountRate = await selectAccountRate(
          deps.dbClient,
          accountId,
          baseCurrency,
          code,
          targetDate,
          logger,
        );
        if (accountRate !== null && accountRate > 0) {
          rates[code] = accountRate;
          continue;
        }
      } catch (err) {
        logger.error(
          { name: 'fx.enrich.tier1', error: String(err) },
          'account_exchange_rates read failed; falling through',
        );
      }
    }

    // Tier 2/3/4 via shared USD-based rate map.
    const map = await loadUsdRates();
    const cross = calculateCrossRate(baseCurrency, code, map);
    if (cross > 0) {
      rates[code] = cross;
    }
  }

  // Hydrate each foreign-currency line item with converted_amount,
  // exchange_rate, and exchange_rate_formula.
  const hydrated = lineItems.map((item) => {
    const code = typeof item.currency_code === 'string'
      ? item.currency_code.toUpperCase()
      : null;

    if (!code || code === baseCurrency) {
      return item;
    }
    if (
      item.converted_amount !== null &&
      item.converted_amount !== undefined &&
      typeof item.converted_amount === 'number'
    ) {
      return item;
    }

    const rate = rates[code];
    if (typeof rate !== 'number' || rate <= 0) {
      return item;
    }

    const amount = typeof item.amount === 'number' ? item.amount : 0;
    const converted = amount / rate;
    const basePerForeign = 1 / rate;

    return {
      ...item,
      converted_amount: roundTo(converted, 4),
      exchange_rate: roundTo(basePerForeign, 8),
      exchange_rate_formula:
        typeof item.exchange_rate_formula === 'string' &&
        item.exchange_rate_formula.length > 0
          ? item.exchange_rate_formula
          : `${amount} ${code} ÷ ${rate.toFixed(6)} = ${converted.toFixed(2)} ${baseCurrency}`,
    };
  });

  return {
    ...extractedData,
    line_items: hydrated,
  };
}

// -- DB query helpers (chainable supabase-js style) -------------------

interface CachedRow {
  base_currency: string;
  target_currency: string;
  rate: number;
  rate_date: string;
  source: string | null;
}

async function selectExchangeRates(
  dbClient: FxEnrichmentDbClient,
  targetDate: string,
  logger: FxEnrichmentLogger,
): Promise<CachedRow[] | null> {
  try {
    // Chain: from('exchange_rates').select('...').eq(...).eq(...).eq(...)
    const builder = dbClient.from('exchange_rates') as Record<string, unknown>;
    const select =
      typeof builder.select === 'function'
        ? (builder.select as (cols: string) => Record<string, unknown>)(
            'base_currency, target_currency, rate, rate_date, source',
          )
        : builder;
    const eq1 = chainEq(select, 'base_currency', 'USD');
    const eq2 = chainEq(eq1, 'rate_date', targetDate);
    const eq3 = chainEq(eq2, 'source', 'openexchangerates');
    const result = (await Promise.resolve(eq3)) as {
      data: CachedRow[] | null;
      error: unknown;
    };
    if (result && result.error) {
      logger.warn(
        { name: 'fx.enrich.tier2', error: String(result.error) },
        'exchange_rates query returned error',
      );
      return null;
    }
    return result?.data ?? null;
  } catch (err) {
    logger.warn(
      { name: 'fx.enrich.tier2', error: String(err) },
      'exchange_rates query threw',
    );
    return null;
  }
}

async function selectAccountRate(
  dbClient: FxEnrichmentDbClient,
  accountId: string,
  fromCurrency: string,
  toCurrency: string,
  date: string,
  logger: FxEnrichmentLogger,
): Promise<number | null> {
  // Direct pair.
  const direct = await accountRateLookup(
    dbClient,
    accountId,
    fromCurrency,
    toCurrency,
    date,
  );
  if (direct !== null) {
    logger.debug?.(
      {
        name: 'fx.enrich.tier1',
        accountId,
        fromCurrency,
        toCurrency,
        rate: direct,
      },
      'using account custom exchange rate (direct)',
    );
    return direct;
  }
  // Reverse pair (1/rate).
  const reverse = await accountRateLookup(
    dbClient,
    accountId,
    toCurrency,
    fromCurrency,
    date,
  );
  if (reverse !== null && reverse > 0) {
    const inverted = 1 / reverse;
    logger.debug?.(
      {
        name: 'fx.enrich.tier1',
        accountId,
        fromCurrency,
        toCurrency,
        rate: inverted,
      },
      'using account custom exchange rate (reverse)',
    );
    return inverted;
  }
  return null;
}

async function accountRateLookup(
  dbClient: FxEnrichmentDbClient,
  accountId: string,
  fromCurrency: string,
  toCurrency: string,
  date: string,
): Promise<number | null> {
  try {
    const builder = dbClient.from('account_exchange_rates') as Record<
      string,
      unknown
    >;
    const select =
      typeof builder.select === 'function'
        ? (builder.select as (cols: string) => Record<string, unknown>)('rate')
        : builder;
    const eq1 = chainEq(select, 'account_id', accountId);
    const eq2 = chainEq(eq1, 'from_currency', fromCurrency);
    const eq3 = chainEq(eq2, 'to_currency', toCurrency);
    const eq4 = chainEq(eq3, 'is_active', true);
    const lte = chainCall(eq4, 'lte', ['effective_from', date]);
    const orRes = chainCall(lte, 'or', [
      `effective_to.is.null,effective_to.gte.${date}`,
    ]);
    const order = chainCall(orRes, 'order', [
      'effective_from',
      { ascending: false },
    ]);
    const limit = chainCall(order, 'limit', [1]);
    const single = chainCall(limit, 'maybeSingle', []);
    const result = (await Promise.resolve(single)) as {
      data: { rate: number } | null;
      error: unknown;
    };
    if (result?.error || !result?.data) {
      return null;
    }
    const rate = result.data.rate;
    return typeof rate === 'number' && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

function chainEq(
  builder: Record<string, unknown>,
  column: string,
  value: unknown,
): Record<string, unknown> {
  if (typeof builder.eq !== 'function') {
    return builder;
  }
  return (builder.eq as (c: string, v: unknown) => Record<string, unknown>)(
    column,
    value,
  );
}

function chainCall(
  builder: Record<string, unknown>,
  method: string,
  args: unknown[],
): Record<string, unknown> {
  if (typeof builder[method] !== 'function') {
    return builder;
  }
  return (builder[method] as (...a: unknown[]) => Record<string, unknown>)(
    ...args,
  );
}

async function persistExchangeRates(
  dbClient: FxEnrichmentDbClient,
  rates: Record<string, number>,
  rateDate: string,
  logger: FxEnrichmentLogger,
): Promise<void> {
  try {
    const rows = Object.entries(rates)
      .filter(([code, rate]) =>
        code !== 'USD' && typeof rate === 'number' && rate > 0,
      )
      .map(([target_currency, rate]) => ({
        base_currency: 'USD',
        target_currency,
        rate,
        rate_date: rateDate,
        source: 'openexchangerates',
      }));
    if (rows.length === 0) return;

    const builder = dbClient.from('exchange_rates') as Record<string, unknown>;
    if (typeof builder.upsert !== 'function') return;
    const upsertResult = await (
      builder.upsert as (
        v: unknown,
        opts: { onConflict: string },
      ) => Promise<{ error: unknown }>
    )(rows, {
      onConflict: 'base_currency,target_currency,rate_date,source',
    });
    if (upsertResult?.error) {
      logger.warn(
        { name: 'fx.enrich.cache-write', error: String(upsertResult.error) },
        'failed to cache OXR rates',
      );
    }
  } catch (err) {
    logger.warn(
      { name: 'fx.enrich.cache-write', error: String(err) },
      'failed to cache OXR rates (threw)',
    );
  }
}

// -- Math helpers ------------------------------------------------------

/**
 * Cross-rate math (mirrors exchange-rate-service.ts).
 *   FROM -> TO = USD_TO / USD_FROM
 * (Both rates are expressed as "1 USD = X units of currency".)
 */
function calculateCrossRate(
  fromCurrency: string,
  toCurrency: string,
  usdRates: Record<string, number>,
): number {
  if (fromCurrency === toCurrency) return 1;
  if (fromCurrency === 'USD') return usdRates[toCurrency] ?? 0;
  if (toCurrency === 'USD') {
    const fromRate = usdRates[fromCurrency];
    return fromRate && fromRate > 0 ? 1 / fromRate : 0;
  }
  const fromRate = usdRates[fromCurrency];
  const toRate = usdRates[toCurrency];
  if (!fromRate || !toRate) return 0;
  return toRate / fromRate;
}

function ratesToMap(rows: CachedRow[]): Record<string, number> {
  const map: Record<string, number> = { USD: 1 };
  for (const row of rows) {
    map[row.target_currency] = row.rate;
  }
  return map;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function consoleLogger(): FxEnrichmentLogger {
  return {
    info: (payload, message) => console.log(message ?? '', payload),
    warn: (payload, message) => console.warn(message ?? '', payload),
    error: (payload, message) => console.error(message ?? '', payload),
    debug: (payload, message) => console.debug(message ?? '', payload),
  };
}
