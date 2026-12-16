import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Plan 50-18 — validate-invoices cron status promotion tests.
 *
 * Verifies the cron's post-validation UPDATE block:
 *   - promotes extracted -> validated on 0 discrepancies
 *   - promotes extracted -> discrepancy_found on >0 discrepancies
 *   - applies the WHERE status='extracted' precondition (T-50-18-03 race guard)
 *   - logs a warning (NOT an error) when the UPDATE affects 0 rows
 */

// Mock server-only
vi.mock('server-only', () => ({}));

// ---- shared test state ----
type UpdateCall = {
  table: string;
  payload: Record<string, unknown>;
  eqClauses: Array<[string, unknown]>;
  selectColumns?: string;
  returnedData: Array<{ id: string }> | null;
  returnedError: unknown;
};

let updateCalls: UpdateCall[] = [];
let updateReturnQueue: Array<{
  data: Array<{ id: string }> | null;
  error: unknown;
}> = [];

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
  fatal: vi.fn(),
};

const PENDING_INVOICE_ID = 'inv-123';
const PENDING_ACCOUNT_ID = 'acct-456';

// ---- mocks ----

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn(async () => mockLogger),
}));

vi.mock('@kit/team-accounts/server/services', () => ({
  createRateValidationService: vi.fn(() => ({
    validateInvoice: vi.fn(async () => mockValidationResult),
  })),
}));

vi.mock(
  '~/home/[account]/invoices/_lib/server/email.service',
  () => ({
    InvoiceEmailService: class {
      sendValidationNotifications = vi.fn(async () => undefined);
    },
  }),
);

vi.mock(
  '~/home/[account]/invoices/_lib/server/validation-notification.service',
  () => ({
    sendValidationNotification: vi.fn(async () => undefined),
  }),
);

// Mutable validation result for per-test arrangement
let mockValidationResult: {
  id: string;
  invoice_id: string;
  total_discrepancies: number;
  validation_status?: string;
  total_overcharge_amount?: number;
  total_line_items?: number;
  matched_line_items?: number;
} = {
  id: 'val-1',
  invoice_id: PENDING_INVOICE_ID,
  total_discrepancies: 0,
  validation_status: 'completed',
  total_overcharge_amount: 0,
  total_line_items: 5,
  matched_line_items: 5,
};

// Mutable RPC responses
let pendingValidationsResponse: {
  data: Array<{
    invoice_id: string;
    account_id: string;
    previous_status?: string;
  }>;
  error: unknown;
} = {
  data: [
    {
      invoice_id: PENDING_INVOICE_ID,
      account_id: PENDING_ACCOUNT_ID,
    },
  ],
  error: null,
};

const createMockAdminClient = () => ({
  rpc: vi.fn(async (name: string) => {
    if (name === 'get_pending_validations') {
      return pendingValidationsResponse;
    }
    if (name === 'mark_validation_in_progress_by_invoice') {
      return { data: 'val-1', error: null };
    }
    if (name === 'mark_validation_failed_with_retry') {
      return {
        data: [{ is_permanent_failure: false, retry_after: new Date() }],
        error: null,
      };
    }
    return { data: null, error: null };
  }),
  from: vi.fn((table: string) => {
    // For the .from('invoices').select('id, processing_notes').in('id', ids) call
    // and the .from('invoice_validation_results').select(...).eq(...).maybeSingle() call
    // and the Plan 50-18 .from('invoices').update(...).eq(...).eq(...).select(...) call.
    return {
      select: vi.fn((cols?: string) => {
        return {
          in: vi.fn(async () => ({ data: [], error: null })),
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
          })),
        };
      }),
      update: vi.fn((payload: Record<string, unknown>) => {
        const call: UpdateCall = {
          table,
          payload,
          eqClauses: [],
          returnedData: null,
          returnedError: null,
        };

        const chain = {
          eq: vi.fn((col: string, val: unknown) => {
            call.eqClauses.push([col, val]);
            return chain;
          }),
          select: vi.fn((cols?: string) => {
            call.selectColumns = cols;
            const next = updateReturnQueue.shift() ?? {
              data: [{ id: PENDING_INVOICE_ID }],
              error: null,
            };
            call.returnedData = next.data;
            call.returnedError = next.error;
            updateCalls.push(call);
            return Promise.resolve({
              data: next.data,
              error: next.error,
            });
          }),
        };
        return chain;
      }),
    };
  }),
});

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(() => createMockAdminClient()),
}));

// Import route handler after mocks
import { GET } from '../route';

describe('Plan 50-18 — validate-invoices cron status promotion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateCalls = [];
    updateReturnQueue = [];
    // TRZ-314: cron routes fail closed, so the test sends the secret as Vercel does.
    process.env.CRON_SECRET = 'test-cron-secret';
    mockValidationResult = {
      id: 'val-1',
      invoice_id: PENDING_INVOICE_ID,
      total_discrepancies: 0,
      validation_status: 'completed',
      total_overcharge_amount: 0,
      total_line_items: 5,
      matched_line_items: 5,
    };
    pendingValidationsResponse = {
      data: [
        {
          invoice_id: PENDING_INVOICE_ID,
          account_id: PENDING_ACCOUNT_ID,
        },
      ],
      error: null,
    };
  });

  it('promotes extracted -> validated on 0 discrepancies', async () => {
    mockValidationResult.total_discrepancies = 0;

    const response = await GET(
      new Request('http://localhost:3000/api/cron/validate-invoices', { headers: { authorization: 'Bearer test-cron-secret' } }),
    );
    expect(response.status).toBe(200);

    // Find the Plan 50-18 promotion UPDATE call (the only .update() on invoices in this code path)
    const promotionCall = updateCalls.find(
      (c) =>
        c.table === 'invoices' &&
        c.payload.status === 'validated' &&
        c.eqClauses.some(([col]) => col === 'status'),
    );
    expect(promotionCall).toBeDefined();
    expect(promotionCall!.payload.status).toBe('validated');
    expect(promotionCall!.eqClauses).toContainEqual(['id', PENDING_INVOICE_ID]);
    expect(promotionCall!.eqClauses).toContainEqual(['status', 'extracted']);
  });

  it('promotes extracted -> discrepancy_found on >0 discrepancies', async () => {
    mockValidationResult.total_discrepancies = 3;

    const response = await GET(
      new Request('http://localhost:3000/api/cron/validate-invoices', { headers: { authorization: 'Bearer test-cron-secret' } }),
    );
    expect(response.status).toBe(200);

    const promotionCall = updateCalls.find(
      (c) =>
        c.table === 'invoices' &&
        c.payload.status === 'discrepancy_found' &&
        c.eqClauses.some(([col]) => col === 'status'),
    );
    expect(promotionCall).toBeDefined();
    expect(promotionCall!.payload.status).toBe('discrepancy_found');
    expect(promotionCall!.eqClauses).toContainEqual(['id', PENDING_INVOICE_ID]);
    expect(promotionCall!.eqClauses).toContainEqual(['status', 'extracted']);
  });

  it('logs a warning when UPDATE affects 0 rows (race with user transition)', async () => {
    mockValidationResult.total_discrepancies = 0;
    // Arrange: the promotion UPDATE returns empty data (no rows matched .eq('status','extracted'))
    updateReturnQueue.push({ data: [], error: null });

    const response = await GET(
      new Request('http://localhost:3000/api/cron/validate-invoices', { headers: { authorization: 'Bearer test-cron-secret' } }),
    );
    expect(response.status).toBe(200);

    // Assert: logger.warn was called with the "no longer in extracted state" message
    const warnCalls = mockLogger.warn.mock.calls;
    const matched = warnCalls.find((args) =>
      args.some(
        (a) =>
          typeof a === 'string' &&
          a.includes('no longer in extracted state'),
      ),
    );
    expect(matched).toBeDefined();

    // And logger.error was NOT called for this promotion path
    const errorCalls = mockLogger.error.mock.calls;
    const promotionErrors = errorCalls.filter((args) =>
      args.some(
        (a) =>
          typeof a === 'string' &&
          a.includes('Plan 50-18: failed to promote invoice status'),
      ),
    );
    expect(promotionErrors.length).toBe(0);
  });
});
