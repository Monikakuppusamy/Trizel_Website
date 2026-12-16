import { describe, it, expect, vi, beforeEach } from 'vitest';

import type {
  DashboardValidationStats,
  DiscrepancyTypeBreakdown,
} from '../server/dashboard-data.loader';

/**
 * Mock the Supabase server client used by loadValidationStats.
 * We mock the RPC calls to isolate the query-layer logic from the database.
 */
const mockRpc = vi.fn();

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    rpc: mockRpc,
  }),
}));

// Import AFTER mocks are set up
const { loadValidationStats } = await import('../server/dashboard-data.loader');

describe('Dashboard Validation Stats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return correct pass rate, discrepancy count, and savings total from get_validation_stats RPC', async () => {
    // Arrange: simulate RPC returning completed validations with mixed pass/fail
    const mockStatsRow = {
      total_validated: 10,
      pass_count: 7,
      fail_count: 3,
      pass_rate: 70.0,
      total_discrepancies: 12,
      total_savings_identified: 4500.5,
      avg_validation_duration_ms: 1250.75,
      pending_rate_card_count: 2,
    };

    mockRpc
      .mockResolvedValueOnce({ data: [mockStatsRow], error: null }) // get_validation_stats
      .mockResolvedValueOnce({ data: [], error: null }); // get_top_discrepancy_types

    // Act
    const result = await loadValidationStats('account-123');

    // Assert: verify stats are correctly mapped
    expect(result.stats.total_validated).toBe(10);
    expect(result.stats.pass_count).toBe(7);
    expect(result.stats.fail_count).toBe(3);
    expect(result.stats.pass_rate).toBe(70.0);
    expect(result.stats.total_discrepancies).toBe(12);
    expect(result.stats.total_savings_identified).toBe(4500.5);
    expect(result.stats.avg_validation_duration_ms).toBe(1250.75);
    expect(result.stats.pending_rate_card_count).toBe(2);

    // Verify the correct RPC was called with the right parameters
    expect(mockRpc).toHaveBeenCalledWith('get_validation_stats', {
      p_account_id: 'account-123',
    });
  });

  it('should accurately report pending_rate_card count when no validations exist', async () => {
    // Arrange: no completed validations, but some invoices are pending rate card
    const mockStatsRow = {
      total_validated: 0,
      pass_count: 0,
      fail_count: 0,
      pass_rate: 0,
      total_discrepancies: 0,
      total_savings_identified: 0,
      avg_validation_duration_ms: 0,
      pending_rate_card_count: 5,
    };

    mockRpc
      .mockResolvedValueOnce({ data: [mockStatsRow], error: null })
      .mockResolvedValueOnce({ data: [], error: null });

    // Act
    const result = await loadValidationStats('account-456');

    // Assert: pending count is correct, all validation stats are zero
    expect(result.stats.pending_rate_card_count).toBe(5);
    expect(result.stats.total_validated).toBe(0);
    expect(result.stats.pass_rate).toBe(0);
    expect(result.stats.total_savings_identified).toBe(0);
  });

  it('should correctly aggregate top discrepancy types by frequency', async () => {
    // Arrange: return default stats and a set of discrepancy type aggregations
    const mockStatsRow = {
      total_validated: 20,
      pass_count: 12,
      fail_count: 8,
      pass_rate: 60.0,
      total_discrepancies: 25,
      total_savings_identified: 8000.0,
      avg_validation_duration_ms: 980.0,
      pending_rate_card_count: 0,
    };

    const mockDiscrepancyTypes = [
      { discrepancy_type: 'overcharge', count: 15, total_amount: 5000.0 },
      { discrepancy_type: 'unapproved_charge', count: 6, total_amount: 2000.0 },
      { discrepancy_type: 'exchange_rate_markup', count: 4, total_amount: 1000.0 },
    ];

    mockRpc
      .mockResolvedValueOnce({ data: [mockStatsRow], error: null })
      .mockResolvedValueOnce({ data: mockDiscrepancyTypes, error: null });

    // Act
    const result = await loadValidationStats('account-789');

    // Assert: discrepancy types are ordered by frequency (desc) and mapped correctly
    expect(result.topDiscrepancyTypes).toHaveLength(3);
    expect(result.topDiscrepancyTypes[0]!.discrepancy_type).toBe('overcharge');
    expect(result.topDiscrepancyTypes[0]!.count).toBe(15);
    expect(result.topDiscrepancyTypes[0]!.total_amount).toBe(5000.0);
    expect(result.topDiscrepancyTypes[1]!.discrepancy_type).toBe('unapproved_charge');
    expect(result.topDiscrepancyTypes[1]!.count).toBe(6);
    expect(result.topDiscrepancyTypes[2]!.discrepancy_type).toBe('exchange_rate_markup');
    expect(result.topDiscrepancyTypes[2]!.count).toBe(4);

    // Verify the correct RPC was called with default limit of 5
    expect(mockRpc).toHaveBeenCalledWith('get_top_discrepancy_types', {
      p_account_id: 'account-789',
      p_limit: 5,
    });
  });
});
