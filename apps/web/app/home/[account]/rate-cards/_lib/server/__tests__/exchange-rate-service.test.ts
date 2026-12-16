import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

/**
 * Tests for the ExchangeRateService.
 * Verifies API fetching, cross-rate calculation, caching behavior,
 * graceful fallback, and same-currency shortcut.
 */

// Mock server-only (no-op in test environment)
vi.mock('server-only', () => ({}));

// Mock OXR API response shape
const mockOxrApiResponse = {
  disclaimer: 'Usage subject to terms',
  license: 'https://openexchangerates.org/license',
  timestamp: 1708243200,
  base: 'USD',
  rates: {
    AUD: 1.534200,
    CNY: 7.250000,
    EUR: 0.923400,
    GBP: 0.790100,
    NZD: 1.632500,
    JPY: 150.250000,
    SGD: 1.345600,
    HKD: 7.825000,
    INR: 83.120000,
    THB: 35.670000,
    KRW: 1332.500000,
    TWD: 31.450000,
    MYR: 4.720000,
    IDR: 15685.000000,
    PHP: 56.230000,
    VND: 24500.000000,
    USD: 1,
  },
};

// Sequential result queue for Supabase read client
// Each entry is { data, error }. Calls pop from the front.
let selectResultQueue: Array<{ data: unknown[]; error: unknown }> = [];

// Default result used when queue is empty
let defaultSelectResult: { data: unknown[]; error: unknown } = {
  data: [],
  error: null,
};

function getNextSelectResult() {
  if (selectResultQueue.length > 0) {
    return selectResultQueue.shift()!;
  }
  return defaultSelectResult;
}

const createMockSupabaseReadClient = () => {
  const result = getNextSelectResult();
  return {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue(result),
            order: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue(result),
            }),
          }),
        }),
      }),
    })),
  };
};

let mockUpsertError: unknown = null;
// Captures the rows passed to exchange_rates.upsert, so tests can assert exactly
// which currencies get cached.
let capturedUpsertRows: Array<{ target_currency: string }> | null = null;
// Result returned for adminClient.from('currencies').select('currency_code'),
// used by getManagedCurrencyCodes (ST-015).
let managedCurrenciesResult: { data: unknown[] | null; error: unknown } = {
  data: [],
  error: null,
};

const createMockSupabaseAdminClient = () => {
  return {
    from: vi.fn((table: string) => {
      if (table === 'currencies') {
        return {
          select: vi.fn().mockResolvedValue(managedCurrenciesResult),
        };
      }
      // exchange_rates upsert
      return {
        upsert: vi.fn((rows: Array<{ target_currency: string }>) => {
          capturedUpsertRows = rows;
          return Promise.resolve({ data: null, error: mockUpsertError });
        }),
      };
    }),
  };
};

// Mock logger
const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
  fatal: vi.fn(),
};

// Mock modules
vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => createMockSupabaseReadClient()),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(() => createMockSupabaseAdminClient()),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn(async () => mockLogger),
}));

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

// Set env var for tests
process.env.OPEN_EXCHANGE_RATES_APP_ID = 'test-app-id-12345';

// Import after mocks are set up
import { ExchangeRateService } from '../exchange-rate-service';

describe('ExchangeRateService', () => {
  let service: ExchangeRateService;

  beforeEach(() => {
    vi.clearAllMocks();
    selectResultQueue = [];
    defaultSelectResult = { data: [], error: null };
    mockUpsertError = null;
    capturedUpsertRows = null;
    managedCurrenciesResult = { data: [], error: null };
    service = new ExchangeRateService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should fetch rates from Open Exchange Rates API and cache them', async () => {
    // API returns valid rates, no cached rates exist
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockOxrApiResponse,
    });

    const result = await service.fetchAndCacheRates();

    // Verify API was called with correct URL and app_id
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const fetchUrl = mockFetch.mock.calls[0]?.[0] as string;
    expect(fetchUrl).toContain('https://openexchangerates.org/api/latest.json');
    expect(fetchUrl).toContain('app_id=test-app-id-12345');

    // Verify rates were returned
    expect(result).toBeDefined();
    expect(result?.rates).toBeDefined();
    expect(result?.rates['AUD']).toBe(1.534200);
    expect(result?.rates['CNY']).toBe(7.250000);
  });

  it('should calculate cross-rates correctly for non-USD pairs', async () => {
    // Cached USD-based rates exist in the DB
    const cachedRates = [
      { base_currency: 'USD', target_currency: 'AUD', rate: 1.534200, rate_date: '2026-02-18', source: 'openexchangerates' },
      { base_currency: 'USD', target_currency: 'CNY', rate: 7.250000, rate_date: '2026-02-18', source: 'openexchangerates' },
    ];

    // Queue result for first getRate call
    defaultSelectResult = { data: cachedRates, error: null };

    // Cross-rate: CNY -> AUD = USD_AUD / USD_CNY = 1.534200 / 7.250000
    const expectedRate = 1.534200 / 7.250000;
    const rate = await service.getRate('CNY', 'AUD');

    expect(rate).toBeCloseTo(expectedRate, 6);

    // Verify: AUD -> CNY should be the inverse
    const inverseRate = await service.getRate('AUD', 'CNY');
    const expectedInverse = 7.250000 / 1.534200;

    expect(inverseRate).toBeCloseTo(expectedInverse, 5);
  });

  it('should return cached rates when today rates exist without making an API call', async () => {
    // Today's rates already cached in DB
    const today = new Date().toISOString().split('T')[0];
    const cachedRates = [
      { base_currency: 'USD', target_currency: 'AUD', rate: 1.534200, rate_date: today, source: 'openexchangerates' },
      { base_currency: 'USD', target_currency: 'CNY', rate: 7.250000, rate_date: today, source: 'openexchangerates' },
    ];
    defaultSelectResult = { data: cachedRates, error: null };

    const rate = await service.getRate('USD', 'AUD');

    // Verify rate was returned from cache
    expect(rate).toBe(1.534200);

    // Verify NO API call was made (cache-first behavior)
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('should fall back to most recent cached rates when API call fails', async () => {
    // First call: getCachedRates returns empty (no today's rates)
    // Second call: getMostRecentCachedRates returns older rates
    const olderRates = [
      { base_currency: 'USD', target_currency: 'AUD', rate: 1.520000, rate_date: '2026-02-17', source: 'openexchangerates' },
    ];

    selectResultQueue = [
      { data: [], error: null },       // getCachedRates: no today's rates
      { data: olderRates, error: null }, // getMostRecentCachedRates: fallback
    ];

    // API fetch fails
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    const rate = await service.getRate('USD', 'AUD');

    // Should return the older cached rate as fallback
    expect(rate).toBe(1.520000);

    // Verify a warning was logged about fallback
    expect(mockLogger.warn).toHaveBeenCalled();
  });

  it('should return rate of 1.0 when base equals target without any DB or API call', async () => {
    const rate = await service.getRate('AUD', 'AUD');

    // Same currency returns 1.0
    expect(rate).toBe(1.0);

    // No API or DB calls needed
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ST-015: rates are cached for the admin-managed `currencies` table, not the
  // legacy hardcoded FREIGHT_CURRENCIES shortlist.
  it('caches rates for the admin-managed currencies, not the FREIGHT_CURRENCIES shortlist', async () => {
    // Managed list: USD, AUD, AED (AED is NOT in FREIGHT_CURRENCIES).
    managedCurrenciesResult = {
      data: [
        { currency_code: 'USD' },
        { currency_code: 'AUD' },
        { currency_code: 'AED' },
      ],
      error: null,
    };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ...mockOxrApiResponse,
        rates: { ...mockOxrApiResponse.rates, AED: 3.6725 },
      }),
    });

    await service.fetchAndCacheRates();

    const cached = (capturedUpsertRows ?? [])
      .map((r) => r.target_currency)
      .sort();

    // USD excluded (it's the pivot); AED + AUD cached because they're managed.
    expect(cached).toEqual(['AED', 'AUD']);
    // CNY is in FREIGHT_CURRENCIES AND in the OXR response, but NOT in the
    // managed list — it must NOT be cached. Proves the gate is the currencies table.
    expect(cached).not.toContain('CNY');
  });

  it('falls back to FREIGHT_CURRENCIES when the currencies table is empty', async () => {
    managedCurrenciesResult = { data: [], error: null };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockOxrApiResponse,
    });

    await service.fetchAndCacheRates();

    const cached = (capturedUpsertRows ?? []).map((r) => r.target_currency);

    // Freight set (minus USD) is cached as a safety fallback.
    expect(cached).toContain('AUD');
    expect(cached).toContain('CNY');
    expect(cached).toContain('INR');
    // AED is neither in FREIGHT_CURRENCIES nor in the OXR response → not cached.
    expect(cached).not.toContain('AED');
  });

  it('most-recent-cached fallback uses only the latest date (no truncation)', async () => {
    // today empty → API fails → fallback to most-recent cached, which spans two
    // dates. Only the latest date's rows should be used.
    const multiDate = [
      { base_currency: 'USD', target_currency: 'AUD', rate: 1.6, rate_date: '2026-02-18', source: 'openexchangerates' },
      { base_currency: 'USD', target_currency: 'CNY', rate: 7.1, rate_date: '2026-02-18', source: 'openexchangerates' },
      { base_currency: 'USD', target_currency: 'AUD', rate: 1.5, rate_date: '2026-02-17', source: 'openexchangerates' },
    ];

    selectResultQueue = [
      { data: [], error: null },        // getCachedRates(today): none
      { data: multiDate, error: null }, // getMostRecentCachedRates: two dates
    ];

    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    const rate = await service.getRate('USD', 'AUD');

    // Uses the latest date's value (1.6), not the older 1.5.
    expect(rate).toBe(1.6);
  });
});
