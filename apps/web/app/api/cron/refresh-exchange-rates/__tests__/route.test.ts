import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Tests for the cron refresh-exchange-rates route.
 * Verifies authorization via CRON_SECRET header and successful rate fetching.
 */

// Mock server-only
vi.mock('server-only', () => ({}));

// Mock OXR API response
const mockOxrApiResponse = {
  disclaimer: 'Usage subject to terms',
  license: 'https://openexchangerates.org/license',
  timestamp: 1708243200,
  base: 'USD',
  rates: {
    AUD: 1.5342,
    CNY: 7.25,
    EUR: 0.9234,
    GBP: 0.7901,
    NZD: 1.6325,
    JPY: 150.25,
    SGD: 1.3456,
    HKD: 7.825,
    INR: 83.12,
    THB: 35.67,
    KRW: 1332.5,
    TWD: 31.45,
    MYR: 4.72,
    IDR: 15685.0,
    PHP: 56.23,
    VND: 24500.0,
    USD: 1,
  },
};

// Track upsert calls
let upsertCallArgs: unknown[] = [];

const createMockAdminClient = () => ({
  from: vi.fn(() => ({
    upsert: vi.fn((...args: unknown[]) => {
      upsertCallArgs.push(args);
      return Promise.resolve({ data: null, error: null });
    }),
  })),
});

// Read client returns empty (no cached rates) by default, so API is called
const createMockReadClient = () => ({
  from: vi.fn(() => ({
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          order: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      }),
    }),
  })),
});

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
  fatal: vi.fn(),
};

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn(async () => mockLogger),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(() => createMockAdminClient()),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => createMockReadClient()),
}));

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

// Set env vars
process.env.OPEN_EXCHANGE_RATES_APP_ID = 'test-app-id';
process.env.CRON_SECRET = 'test-cron-secret';

// Import route handler after mocks
import { GET } from '../route';

describe('GET /api/cron/refresh-exchange-rates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    upsertCallArgs = [];
  });

  it('should return 401 when CRON_SECRET header is missing or incorrect', async () => {
    // Test with missing header
    const requestNoAuth = new Request(
      'http://localhost:3000/api/cron/refresh-exchange-rates',
    );
    const responseNoAuth = await GET(requestNoAuth);

    expect(responseNoAuth.status).toBe(401);
    const dataNoAuth = await responseNoAuth.json();
    expect(dataNoAuth.error).toBe('Unauthorized');

    // Test with incorrect header
    const requestBadAuth = new Request(
      'http://localhost:3000/api/cron/refresh-exchange-rates',
      {
        headers: {
          authorization: 'Bearer wrong-secret',
        },
      },
    );
    const responseBadAuth = await GET(requestBadAuth);

    expect(responseBadAuth.status).toBe(401);
    const dataBadAuth = await responseBadAuth.json();
    expect(dataBadAuth.error).toBe('Unauthorized');
  });

  it('should fetch and upsert rates for all freight currencies on success', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockOxrApiResponse,
    });

    const request = new Request(
      'http://localhost:3000/api/cron/refresh-exchange-rates',
      {
        headers: {
          authorization: 'Bearer test-cron-secret',
        },
      },
    );

    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(typeof data.duration).toBe('number');
    expect(data.ratesUpdated).toBeGreaterThan(0);
    expect(data.rateDate).toBeDefined();

    // Verify API was called
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const fetchUrl = mockFetch.mock.calls[0]?.[0] as string;
    expect(fetchUrl).toContain('openexchangerates.org');

    // Verify upsert was called with rate rows
    expect(upsertCallArgs.length).toBeGreaterThan(0);
    const upsertRows = (upsertCallArgs[0] as any)?.[0] as Array<{
      base_currency: string;
      target_currency: string;
    }>;
    expect(Array.isArray(upsertRows)).toBe(true);

    // Verify we're upserting rates for known freight currencies
    const upsertedCurrencies = upsertRows.map(
      (r: { target_currency: string }) => r.target_currency,
    );
    expect(upsertedCurrencies).toContain('AUD');
    expect(upsertedCurrencies).toContain('CNY');
    expect(upsertedCurrencies).toContain('EUR');

    // All rows should have USD as base (free tier constraint)
    for (const row of upsertRows) {
      expect(row.base_currency).toBe('USD');
    }
  });
});
