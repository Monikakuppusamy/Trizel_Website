/**
 * Phase 50-14 Task 5 — Tests for the inline FX enrichment helper used by the
 * process-invoice Deno edge function.
 *
 * The helper mirrors the 4-tier rate-lookup strategy implemented by
 * `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts`
 * but ported to a Deno-compatible pure-ESM module that can also be exercised
 * by Vitest. Dependencies (supabase client, fetch, env, logger) are injected
 * so the unit test can stub them without spinning up a Deno runtime or
 * touching the real OXR API.
 *
 * Behaviors covered:
 *   1. Same-currency-only extraction → helper returns the input verbatim, never
 *      contacts the DB or OXR API.
 *   2. UAT regression (40 EUR + 169.64 PLN), account custom rate missing, DB
 *      cache empty, OXR fetch FAILS → tier 4 hardcoded fallback yields a
 *      self-consistent JSONB output: PLN row gets converted_amount,
 *      exchange_rate, and exchange_rate_formula populated.
 *   3. Tier 2 hit — DB cache returns USD-based rates → helper uses cross-rate
 *      math without calling fetch.
 *   4. Tier 1 hit — account_exchange_rates has a custom EUR→PLN rate → helper
 *      uses it directly and never falls through to tier 2/3/4.
 *   5. Resilience — DB throws on read → helper logs, falls back to OXR / tier
 *      4 and still returns enriched output without throwing.
 *   6. Already-enriched rows (converted_amount already a number) are left
 *      untouched.
 */

import { describe, it, expect, vi } from 'vitest';

import {
  enrichExtractedDataFx,
  type FxEnrichmentDeps,
} from '../fx-enrichment';

// -- helpers -----------------------------------------------------------

function makeNoopLogger() {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
}

/**
 * Build a minimal supabase-js-like chainable client. Each table call routes
 * through the `tableHandlers` map; missing tables fall back to a chain that
 * resolves to `{ data: null, error: null }`.
 */
function makeDbClient(tableHandlers: Record<string, unknown>) {
  return {
    from: vi.fn((table: string) => {
      if (table in tableHandlers) {
        return tableHandlers[table];
      }
      // Default chain: returns no rows for any query, no error.
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        lte: () => chain,
        gte: () => chain,
        or: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: () =>
          Promise.resolve({ data: null, error: null }),
        upsert: () => Promise.resolve({ data: null, error: null }),
        then: (resolve: (v: { data: unknown[]; error: null }) => unknown) =>
          resolve({ data: [], error: null }),
      };
      return chain;
    }),
  };
}

function makeDeps(overrides: Partial<FxEnrichmentDeps> = {}): FxEnrichmentDeps {
  return {
    dbClient: makeDbClient({}),
    fetch: vi
      .fn()
      .mockResolvedValue(new Response('not found', { status: 404 })) as unknown as typeof fetch,
    getEnv: (_key: string) => undefined,
    logger: makeNoopLogger(),
    ...overrides,
  };
}

// -- tests -------------------------------------------------------------

describe('enrichExtractedDataFx — Phase 50-14 Task 5', () => {
  it('returns the input verbatim when every line item is in the base currency', async () => {
    const fetchSpy = vi.fn();
    const deps = makeDeps({
      fetch: fetchSpy as unknown as typeof fetch,
    });
    const extractedData = {
      currency: 'EUR',
      line_items: [
        { description: 'one', quantity: 1, rate: 10, amount: 10, currency_code: 'EUR' },
        { description: 'two', quantity: 2, rate: 5, amount: 10 }, // no currency_code → assume base
      ],
    };

    const result = await enrichExtractedDataFx(extractedData, {
      accountId: 'acc-1',
      invoiceDate: '2026-05-20',
      deps,
    });

    expect(result.line_items[0]).toEqual(extractedData.line_items[0]);
    expect(result.line_items[1]).toEqual(extractedData.line_items[1]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('UAT regression: 40 EUR + 169.64 PLN with OXR unreachable → tier-4 hardcoded fallback yields self-consistent JSONB', async () => {
    // DB cache is empty (default chain), OXR fetch fails → must fall through to
    // hardcoded fallback (PLN: 4.05 USD-based, EUR: 0.92 USD-based).
    const oxrFetch = vi
      .fn()
      .mockResolvedValue(new Response('rate-limited', { status: 429 })) as unknown as typeof fetch;

    const deps = makeDeps({
      fetch: oxrFetch,
      getEnv: (key: string) =>
        key === 'OPEN_EXCHANGE_RATES_APP_ID' ? 'fake-app-id' : undefined,
    });

    const extractedData = {
      currency: 'EUR',
      line_items: [
        {
          description: 'EUR line',
          quantity: 1,
          rate: 40,
          amount: 40,
          currency_code: 'EUR',
        },
        {
          description: 'PLN line',
          quantity: 1,
          rate: 169.64,
          amount: 169.64,
          currency_code: 'PLN',
          converted_amount: null,
          exchange_rate: null,
          exchange_rate_formula: null,
        },
      ],
    };

    const result = await enrichExtractedDataFx(extractedData, {
      accountId: 'acc-1',
      invoiceDate: '2026-05-20',
      deps,
    });

    const eurRow = result.line_items[0] as Record<string, unknown>;
    const plnRow = result.line_items[1] as Record<string, unknown>;

    // EUR row is the base currency, must be returned unchanged.
    expect(eurRow.amount).toBe(40);
    expect(eurRow.currency_code).toBe('EUR');

    // PLN row must be enriched via the hardcoded fallback rates.
    // Cross-rate math (mirrors exchange-rate-service.ts):
    //   USD->PLN = 4.05, USD->EUR = 0.92
    //   EUR->PLN = USD_PLN / USD_EUR = 4.05 / 0.92 ≈ 4.4022 (1 EUR = 4.4022 PLN)
    // Convert 169.64 PLN → EUR: 169.64 / 4.4022 ≈ 38.5337
    expect(typeof plnRow.converted_amount).toBe('number');
    expect(plnRow.converted_amount).toBeCloseTo(38.5337, 2);
    // exchange_rate is stored as base-per-foreign (1 PLN = X EUR ≈ 0.2272)
    expect(typeof plnRow.exchange_rate).toBe('number');
    expect(plnRow.exchange_rate).toBeCloseTo(0.2272, 3);
    expect(typeof plnRow.exchange_rate_formula).toBe('string');
    expect(plnRow.exchange_rate_formula).toContain('PLN');
    expect(plnRow.exchange_rate_formula).toContain('EUR');
  });

  it('tier 2 hit — DB cache returns USD-based rates → no OXR fetch is made', async () => {
    // DB returns cached rates for the target date.
    const cachedRows = [
      { base_currency: 'USD', target_currency: 'EUR', rate: 0.92, rate_date: '2026-05-20', source: 'openexchangerates' },
      { base_currency: 'USD', target_currency: 'PLN', rate: 4.05, rate_date: '2026-05-20', source: 'openexchangerates' },
    ];

    // exchange_rates select chain → returns the cached rows.
    const exchangeRatesChain: Record<string, unknown> = {
      select: () => exchangeRatesChain,
      eq: () => exchangeRatesChain,
      then: (resolve: (v: { data: unknown[]; error: null }) => unknown) =>
        resolve({ data: cachedRows, error: null }),
    };

    const dbClient = makeDbClient({
      exchange_rates: exchangeRatesChain,
    });

    const fetchSpy = vi.fn();
    const deps = makeDeps({
      dbClient,
      fetch: fetchSpy as unknown as typeof fetch,
    });

    const extractedData = {
      currency: 'EUR',
      line_items: [
        {
          description: 'PLN line',
          quantity: 1,
          rate: 169.64,
          amount: 169.64,
          currency_code: 'PLN',
        },
      ],
    };

    const result = await enrichExtractedDataFx(extractedData, {
      accountId: 'acc-1',
      invoiceDate: '2026-05-20',
      deps,
    });

    const plnRow = result.line_items[0] as Record<string, unknown>;
    expect(typeof plnRow.converted_amount).toBe('number');
    // EUR→PLN ≈ 4.4022 from cached rates; converted = 169.64/4.4022 ≈ 38.5337.
    expect(plnRow.converted_amount).toBeCloseTo(38.5337, 2);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('tier 1 hit — account custom rate is preferred over DB cache / OXR', async () => {
    // account_exchange_rates returns a custom EUR→PLN of 4.50 (1 EUR = 4.50 PLN).
    const accountRatesChain: Record<string, unknown> = {
      select: () => accountRatesChain,
      eq: () => accountRatesChain,
      lte: () => accountRatesChain,
      or: () => accountRatesChain,
      order: () => accountRatesChain,
      limit: () => accountRatesChain,
      maybeSingle: () =>
        Promise.resolve({ data: { rate: 4.5 }, error: null }),
    };

    const dbClient = makeDbClient({
      account_exchange_rates: accountRatesChain,
    });

    const fetchSpy = vi.fn();
    const deps = makeDeps({
      dbClient,
      fetch: fetchSpy as unknown as typeof fetch,
    });

    const extractedData = {
      currency: 'EUR',
      line_items: [
        {
          description: 'PLN line',
          quantity: 1,
          rate: 169.64,
          amount: 169.64,
          currency_code: 'PLN',
        },
      ],
    };

    const result = await enrichExtractedDataFx(extractedData, {
      accountId: 'acc-1',
      invoiceDate: '2026-05-20',
      deps,
    });

    const plnRow = result.line_items[0] as Record<string, unknown>;
    // 169.64 / 4.50 ≈ 37.6978
    expect(plnRow.converted_amount).toBeCloseTo(37.6978, 2);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('resilience — DB read throws → falls back to hardcoded rates, never throws', async () => {
    // The chain implements the thenable contract (then(resolve, reject))
    // so Promise.resolve(chain) routes to the reject path rather than
    // hanging — matching how supabase-js builders behave when an error
    // surfaces during await.
    const throwingChain: Record<string, unknown> = {
      select: () => throwingChain,
      eq: () => throwingChain,
      lte: () => throwingChain,
      or: () => throwingChain,
      order: () => throwingChain,
      limit: () => throwingChain,
      maybeSingle: () => Promise.reject(new Error('db down')),
      then: (
        _resolve: (v: unknown) => unknown,
        reject: (e: unknown) => unknown,
      ) => reject(new Error('db down')),
    };

    const dbClient = makeDbClient({
      account_exchange_rates: throwingChain,
      exchange_rates: throwingChain,
    });

    const deps = makeDeps({
      dbClient,
      fetch: vi
        .fn()
        .mockRejectedValue(new Error('network down')) as unknown as typeof fetch,
    });

    const extractedData = {
      currency: 'EUR',
      line_items: [
        {
          description: 'PLN line',
          quantity: 1,
          rate: 169.64,
          amount: 169.64,
          currency_code: 'PLN',
        },
      ],
    };

    // Must not throw.
    const result = await enrichExtractedDataFx(extractedData, {
      accountId: 'acc-1',
      invoiceDate: '2026-05-20',
      deps,
    });

    const plnRow = result.line_items[0] as Record<string, unknown>;
    // Falls through to hardcoded fallback → still enriched.
    expect(typeof plnRow.converted_amount).toBe('number');
    expect(plnRow.converted_amount).toBeCloseTo(38.5337, 1);
  });

  it('already-enriched rows are left untouched', async () => {
    const deps = makeDeps();

    const extractedData = {
      currency: 'EUR',
      line_items: [
        {
          description: 'PLN line — already enriched by Gemini',
          quantity: 1,
          rate: 169.64,
          amount: 169.64,
          currency_code: 'PLN',
          converted_amount: 42.0,
          exchange_rate: 0.2476,
          exchange_rate_formula: '169.64 PLN × 0.2476 = 42.00 EUR',
        },
      ],
    };

    const result = await enrichExtractedDataFx(extractedData, {
      accountId: 'acc-1',
      invoiceDate: '2026-05-20',
      deps,
    });

    const plnRow = result.line_items[0] as Record<string, unknown>;
    // Pre-existing values preserved verbatim.
    expect(plnRow.converted_amount).toBe(42.0);
    expect(plnRow.exchange_rate).toBe(0.2476);
    expect(plnRow.exchange_rate_formula).toBe(
      '169.64 PLN × 0.2476 = 42.00 EUR',
    );
  });
});
