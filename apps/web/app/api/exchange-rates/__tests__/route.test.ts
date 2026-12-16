import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * Tests for the client-facing exchange-rates lookup route.
 * Verifies authentication, query param validation, and response shape.
 */

// Mock server-only
vi.mock('server-only', () => ({}));

// Track whether requireUser returns authenticated or not
let mockRequireUserResult: {
  data: { id: string; email: string } | null;
  error: Error | null;
} = {
  data: { id: 'test-user-id', email: 'test@example.com' },
  error: null,
};

vi.mock('@kit/supabase/require-user', () => ({
  requireUser: vi.fn(async () => mockRequireUserResult),
}));

// Cached rates for the read client
const cachedRates = [
  {
    base_currency: 'USD',
    target_currency: 'AUD',
    rate: 1.5342,
    rate_date: new Date().toISOString().split('T')[0],
    source: 'openexchangerates',
  },
  {
    base_currency: 'USD',
    target_currency: 'CNY',
    rate: 7.25,
    rate_date: new Date().toISOString().split('T')[0],
    source: 'openexchangerates',
  },
  {
    base_currency: 'USD',
    target_currency: 'EUR',
    rate: 0.9234,
    rate_date: new Date().toISOString().split('T')[0],
    source: 'openexchangerates',
  },
];

const createMockReadClient = () => ({
  from: vi.fn(() => ({
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: cachedRates, error: null }),
          order: vi.fn().mockReturnValue({
            limit: vi
              .fn()
              .mockResolvedValue({ data: cachedRates, error: null }),
          }),
        }),
      }),
    }),
  })),
  auth: {
    getClaims: vi.fn().mockResolvedValue({
      data: {
        claims: {
          sub: 'test-user-id',
          email: 'test@example.com',
          aud: 'authenticated',
          role: 'authenticated',
          aal: 'aal1',
          is_anonymous: false,
          amr: [],
        },
      },
      error: null,
    }),
  },
});

const createMockAdminClient = () => ({
  from: vi.fn(() => ({
    upsert: vi.fn().mockResolvedValue({ data: null, error: null }),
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

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => createMockReadClient()),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(() => createMockAdminClient()),
}));

// Mock global fetch (not needed for cache-hit, but prevents real calls)
vi.stubGlobal(
  'fetch',
  vi.fn().mockResolvedValue({
    ok: false,
    json: async () => ({}),
  }),
);

process.env.OPEN_EXCHANGE_RATES_APP_ID = 'test-app-id';

import { GET } from '../route';

describe('GET /api/exchange-rates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireUserResult = {
      data: { id: 'test-user-id', email: 'test@example.com' },
      error: null,
    };
  });

  it('should return rates for requested currency pairs with correct JSON shape', async () => {
    const request = new NextRequest(
      'http://localhost:3000/api/exchange-rates?base=AUD&currencies=CNY,EUR,USD',
    );

    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.base).toBe('AUD');
    expect(data.rate_date).toBeDefined();
    expect(typeof data.rate_date).toBe('string');
    expect(data.rates).toBeDefined();

    // Rates object should contain requested currencies
    expect(data.rates).toHaveProperty('CNY');
    expect(data.rates).toHaveProperty('EUR');
    expect(data.rates).toHaveProperty('USD');

    // All rates should be positive numbers
    for (const [, rate] of Object.entries(data.rates)) {
      expect(typeof rate).toBe('number');
      expect(rate).toBeGreaterThan(0);
    }
  });

  it('should return 401 for unauthenticated requests', async () => {
    // Simulate unauthenticated user
    mockRequireUserResult = {
      data: null,
      error: new Error('Authentication required'),
    };

    const request = new NextRequest(
      'http://localhost:3000/api/exchange-rates?base=AUD&currencies=CNY',
    );

    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error).toBe('Authentication required');
  });
});
