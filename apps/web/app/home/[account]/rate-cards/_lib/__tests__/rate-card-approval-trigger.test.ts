import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Tests for rate card approval trigger (Task Group 8 - FR6).
 *
 * These tests verify that when a rate card is approved:
 * 1. Invoices in pending_rate_card status for that vendor are updated to processing
 * 2. The queue_invoices_for_validation RPC correctly identifies matching pending invoices
 * 3. The handler is idempotent -- re-running does not duplicate status changes
 */

// Mock server-only import
vi.mock('server-only', () => ({}));

// Mock the logger
vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn().mockResolvedValue({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

// Import after mocks are set up
import { handleRateCardApproval } from '../server/rate-card-approval-handler';

// Helper to create a mock Supabase client for testing the handler
function createMockClient(overrides: {
  rpcResult?: { data: any; error: any };
  updateResult?: { data: any; error: any };
  insertResult?: { data: any; error: any };
} = {}) {
  const defaultRpcResult = overrides.rpcResult ?? { data: null, error: null };
  const defaultUpdateResult = overrides.updateResult ?? { data: null, error: null };
  const defaultInsertResult = overrides.insertResult ?? { data: null, error: null };

  const mockQueryBuilder = {
    select: vi.fn().mockReturnThis(),
    insert: vi.fn().mockResolvedValue(defaultInsertResult),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    single: vi.fn().mockResolvedValue({ data: null, error: null }),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
  };

  // When select('id') is called after update + in + eq chain, resolve with the update result
  // We need to track state to distinguish different .select() calls
  let isUpdateChain = false;
  const originalUpdate = mockQueryBuilder.update;
  mockQueryBuilder.update = vi.fn((...args: any[]) => {
    isUpdateChain = true;
    return mockQueryBuilder;
  });
  const originalSelect = mockQueryBuilder.select;
  mockQueryBuilder.select = vi.fn((...args: any[]) => {
    if (isUpdateChain) {
      isUpdateChain = false;
      // This is the select after update().in().eq() -- return the update result
      return Promise.resolve(defaultUpdateResult);
    }
    return mockQueryBuilder;
  });

  return {
    from: vi.fn().mockReturnValue(mockQueryBuilder),
    rpc: vi.fn().mockResolvedValue(defaultRpcResult),
    _mockQueryBuilder: mockQueryBuilder,
  } as any;
}

describe('Rate Card Approval Trigger (FR6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should update pending_rate_card invoices to processing when a rate card is approved', async () => {
    // Setup: RPC returns two pending invoices for this vendor
    const pendingInvoices = [
      { invoice_id: 'inv-001' },
      { invoice_id: 'inv-002' },
    ];

    const updatedInvoices = [
      { id: 'inv-001' },
      { id: 'inv-002' },
    ];

    const client = createMockClient({
      rpcResult: { data: pendingInvoices, error: null },
      updateResult: { data: updatedInvoices, error: null },
      insertResult: { data: null, error: null },
    });

    const result = await handleRateCardApproval(
      client,
      'rc-approved-001',
      'vendor-account-001',
      'shipper-account-001',
    );

    // Verify: RPC was called with correct parameters
    expect(client.rpc).toHaveBeenCalledWith('queue_invoices_for_validation', {
      p_vendor_account_id: 'vendor-account-001',
      p_shipper_account_id: 'shipper-account-001',
    });

    // Verify: invoices were updated (from().update() was called)
    expect(client.from).toHaveBeenCalledWith('invoices');

    // Verify: result shows 2 invoices were re-queued
    expect(result.requeued).toBe(2);
  });

  it('should return requeued: 0 when no pending invoices exist for the vendor', async () => {
    // Setup: RPC returns empty array -- no pending invoices for this vendor
    const client = createMockClient({
      rpcResult: { data: [], error: null },
    });

    const result = await handleRateCardApproval(
      client,
      'rc-approved-002',
      'vendor-account-002',
      'shipper-account-002',
    );

    // Verify: RPC was called
    expect(client.rpc).toHaveBeenCalledWith('queue_invoices_for_validation', {
      p_vendor_account_id: 'vendor-account-002',
      p_shipper_account_id: 'shipper-account-002',
    });

    // Verify: no invoices were updated (from('invoices').update() should NOT be called)
    // The function should return early without calling update
    expect(result.requeued).toBe(0);
  });

  it('should be idempotent -- only updates invoices in pending_rate_card status', async () => {
    // Setup: RPC returns invoices, but the update with .eq('status', 'pending_rate_card')
    // only matches one (the other has already been moved to processing)
    const pendingInvoices = [
      { invoice_id: 'inv-101' },
      { invoice_id: 'inv-102' },
    ];

    // Only one invoice was actually in pending_rate_card status
    const updatedInvoices = [
      { id: 'inv-101' },
    ];

    const client = createMockClient({
      rpcResult: { data: pendingInvoices, error: null },
      updateResult: { data: updatedInvoices, error: null },
      insertResult: { data: null, error: null },
    });

    const result = await handleRateCardApproval(
      client,
      'rc-approved-003',
      'vendor-account-003',
      'shipper-account-003',
    );

    // Verify: only 1 invoice was actually re-queued (idempotent -- the other was already processing)
    expect(result.requeued).toBe(1);
  });
});
