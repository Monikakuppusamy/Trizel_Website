import { describe, it, expect } from 'vitest';
import { selectLaneByPrecedence } from '../lane-precedence.service';

/**
 * Test suite for lane precedence selection algorithm
 *
 * Tests the precedence rules:
 * 1. Spot rates (lane_type='spot') have highest priority
 * 2. Among same lane type, shorter validity periods are prioritized
 * 3. If still tied, most recent creation date wins
 */
describe('Lane Precedence Selection', () => {
  // Test data structure matching database lane pair
  interface TestLanePair {
    id: string;
    lane_type: 'spot' | 'regular';
    lane_valid_from: string;
    lane_valid_to: string;
    created_at: string;
    rate_card_id: string;
  }

  const invoiceDate = '2025-01-15';

  describe('Spot Rate Priority (Rule 1)', () => {
    it('should select spot rate over regular rate when both are valid', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-regular-1',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-spot-1',
          lane_type: 'spot',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result).toBeDefined();
      expect(result!.id).toBe('lane-spot-1');
      expect(result!.lane_type).toBe('spot');
    });

    it('should select spot rate even when regular rate has shorter validity', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-regular-short',
          lane_type: 'regular',
          lane_valid_from: '2025-01-10',
          lane_valid_to: '2025-01-20', // 11 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-spot-long',
          lane_type: 'spot',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31', // 31 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('lane-spot-long');
    });

    it('should select spot rate even when regular rate is more recent', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-regular-new',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-10T00:00:00Z', // More recent
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-spot-old',
          lane_type: 'spot',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z', // Older
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('lane-spot-old');
    });

    it('should select most recent spot rate when multiple spot rates exist', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-spot-old',
          lane_type: 'spot',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-spot-new',
          lane_type: 'spot',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-05T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('lane-spot-new');
    });
  });

  describe('Validity Period Length Priority (Rule 2)', () => {
    it('should select shorter validity period among regular rates', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-long',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31', // 31 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-short',
          lane_type: 'regular',
          lane_valid_from: '2025-01-10',
          lane_valid_to: '2025-01-20', // 11 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('lane-short');
    });

    it('should select shorter validity period among spot rates', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'spot-long',
          lane_type: 'spot',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-02-28', // ~59 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'spot-short',
          lane_type: 'spot',
          lane_valid_from: '2025-01-12',
          lane_valid_to: '2025-01-18', // 7 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('spot-short');
    });

    it('should calculate validity period correctly across month boundaries', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-1',
          lane_type: 'regular',
          lane_valid_from: '2025-01-20',
          lane_valid_to: '2025-02-10', // 22 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-2',
          lane_type: 'regular',
          lane_valid_from: '2025-01-05',
          lane_valid_to: '2025-01-25', // 21 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, '2025-01-20');

      expect(result!.id).toBe('lane-2');
    });
  });

  describe('Creation Date Tie-Breaker (Rule 3)', () => {
    it('should select most recent when validity periods are equal', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-old',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-new',
          lane_type: 'regular',
          lane_valid_from: '2025-01-05',
          lane_valid_to: '2025-02-04', // Same 31 days
          created_at: '2025-01-05T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('lane-new');
    });

    it('should handle millisecond precision in creation dates', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-1',
          lane_type: 'spot',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-10T12:00:00.100Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-2',
          lane_type: 'spot',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-10T12:00:00.200Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('lane-2');
    });
  });

  describe('Invoice Date Validity Filtering', () => {
    it('should exclude lanes where invoice date is before validity start', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-future',
          lane_type: 'regular',
          lane_valid_from: '2025-02-01', // Starts after invoice date
          lane_valid_to: '2025-02-28',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-current',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('lane-current');
    });

    it('should exclude lanes where invoice date is after validity end', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-expired',
          lane_type: 'regular',
          lane_valid_from: '2024-12-01',
          lane_valid_to: '2024-12-31', // Ended before invoice date
          created_at: '2024-12-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-current',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('lane-current');
    });

    it('should include lanes where invoice date equals validity start', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-exact-start',
          lane_type: 'regular',
          lane_valid_from: '2025-01-15', // Exact match with invoice date
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
      ];

      const result = selectLaneByPrecedence(lanes, '2025-01-15');

      expect(result).toBeDefined();
      expect(result!.id).toBe('lane-exact-start');
    });

    it('should include lanes where invoice date equals validity end', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-exact-end',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-15', // Exact match with invoice date
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
      ];

      const result = selectLaneByPrecedence(lanes, '2025-01-15');

      expect(result).toBeDefined();
      expect(result!.id).toBe('lane-exact-end');
    });
  });

  describe('Edge Cases', () => {
    it('should return null when no lanes are provided', () => {
      const result = selectLaneByPrecedence([], invoiceDate);
      expect(result).toBeNull();
    });

    it('should return null when no lanes are valid for the invoice date', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-1',
          lane_type: 'regular',
          lane_valid_from: '2024-01-01',
          lane_valid_to: '2024-12-31',
          created_at: '2024-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
      ];

      const result = selectLaneByPrecedence(lanes, '2025-01-15');
      expect(result).toBeNull();
    });

    it('should handle single lane selection', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-only',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      expect(result!.id).toBe('lane-only');
    });

    it('should handle lanes with null or undefined lane_type gracefully', () => {
      const lanes: any[] = [
        {
          id: 'lane-no-type',
          lane_type: undefined,
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'lane-regular',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      // Should select the lane with valid type
      expect(result!.id).toBe('lane-regular');
    });

    it('should handle invalid date strings gracefully', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'lane-1',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-01-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
      ];

      const result = selectLaneByPrecedence(lanes, 'invalid-date');

      // Should handle gracefully, returning null
      expect(result).toBeNull();
    });
  });

  describe('Complex Real-World Scenarios', () => {
    it('should handle mixed spot and regular rates with varying validity periods', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'regular-long',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-12-31', // 365 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'spot-short',
          lane_type: 'spot',
          lane_valid_from: '2025-01-10',
          lane_valid_to: '2025-01-20', // 11 days
          created_at: '2025-01-10T00:00:00Z',
          rate_card_id: 'rc-2',
        },
        {
          id: 'regular-medium',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-03-31', // 90 days
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-3',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      // Spot rate wins despite longer validity period
      expect(result!.id).toBe('spot-short');
    });

    it('should prioritize correctly when spot rates overlap with regular rates', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'regular-base',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-12-31',
          created_at: '2025-01-01T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'spot-override-1',
          lane_type: 'spot',
          lane_valid_from: '2025-01-10',
          lane_valid_to: '2025-01-15',
          created_at: '2025-01-10T00:00:00Z',
          rate_card_id: 'rc-2',
        },
        {
          id: 'spot-override-2',
          lane_type: 'spot',
          lane_valid_from: '2025-01-12',
          lane_valid_to: '2025-01-18',
          created_at: '2025-01-12T00:00:00Z',
          rate_card_id: 'rc-3',
        },
      ];

      const result = selectLaneByPrecedence(lanes, '2025-01-15');

      // Most recent spot rate with shorter validity should win
      expect(result!.id).toBe('spot-override-2');
    });

    it('should handle seasonal rate transitions correctly', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'winter-rate',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-03-31', // Q1
          created_at: '2024-12-15T00:00:00Z',
          rate_card_id: 'rc-1',
        },
        {
          id: 'spring-rate',
          lane_type: 'regular',
          lane_valid_from: '2025-04-01',
          lane_valid_to: '2025-06-30', // Q2
          created_at: '2025-03-15T00:00:00Z',
          rate_card_id: 'rc-2',
        },
      ];

      // Invoice in winter period
      const winterResult = selectLaneByPrecedence(lanes, '2025-02-15');
      expect(winterResult!.id).toBe('winter-rate');

      // Invoice in spring period
      const springResult = selectLaneByPrecedence(lanes, '2025-05-15');
      expect(springResult!.id).toBe('spring-rate');

      // Invoice at transition point (should not match either)
      const transitionResult = selectLaneByPrecedence(lanes, '2025-03-31');
      expect(transitionResult!.id).toBe('winter-rate');
    });

    it('should handle multiple vendors with different rate versions', () => {
      const lanes: TestLanePair[] = [
        {
          id: 'vendor-a-v1',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-06-30',
          created_at: '2024-12-20T00:00:00Z',
          rate_card_id: 'rc-vendor-a-v1',
        },
        {
          id: 'vendor-a-v2',
          lane_type: 'regular',
          lane_valid_from: '2025-01-01',
          lane_valid_to: '2025-03-31', // Shorter validity
          created_at: '2025-01-10T00:00:00Z', // More recent
          rate_card_id: 'rc-vendor-a-v2',
        },
      ];

      const result = selectLaneByPrecedence(lanes, invoiceDate);

      // Shorter validity period should win
      expect(result!.id).toBe('vendor-a-v2');
    });
  });
});
