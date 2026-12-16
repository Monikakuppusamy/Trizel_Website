import { describe, it, expect } from 'vitest';

// Note: This test is also mirrored in apps/web for vitest compatibility.
// Run with: cd apps/web && ./node_modules/.bin/vitest run 'tolerance'
import {
  evaluateTolerance,
  DEFAULT_TOLERANCE,
} from '../tolerance.utils';

describe('Tolerance Configuration', () => {
  describe('evaluateTolerance - whichever_greater strategy', () => {
    it('should pass when difference is within percentage threshold', () => {
      // Expected: $200, Invoiced: $206 (3% diff)
      // 5% of $200 = $10 threshold, fixed = $10
      // Diff $6 < $10 -> pass
      const result = evaluateTolerance(206, 200, 5, 10, 'whichever_greater');

      expect(result.withinTolerance).toBe(true);
      expect(result.fixedDiff).toBe(6);
      expect(result.percentDiff).toBeCloseTo(3, 1);
    });

    it('should use larger (more lenient) threshold with whichever_greater', () => {
      // Expected: $50, Invoiced: $58 ($8 diff, 16% diff)
      // 5% of $50 = $2.50 (percentage threshold)
      // Fixed = $10 (fixed threshold)
      // whichever_greater: max($2.50, $10) = $10
      // $8 < $10 -> pass (even though 16% exceeds 5%)
      const result = evaluateTolerance(58, 50, 5, 10, 'whichever_greater');

      expect(result.withinTolerance).toBe(true);
      expect(result.appliedThreshold).toBe(10);
      expect(result.fixedDiff).toBe(8);
      expect(result.percentDiff).toBeCloseTo(16, 0);
    });

    it('should fail when difference exceeds both thresholds', () => {
      // Expected: $100, Invoiced: $116 ($16 diff, 16%)
      // 5% of $100 = $5, fixed = $10
      // whichever_greater: max($5, $10) = $10
      // $16 > $10 -> fail
      const result = evaluateTolerance(116, 100, 5, 10, 'whichever_greater');

      expect(result.withinTolerance).toBe(false);
      expect(result.appliedThreshold).toBe(10);
      expect(result.fixedDiff).toBe(16);
    });
  });

  describe('evaluateTolerance - percentage_only strategy', () => {
    it('should only evaluate percentage threshold', () => {
      // Expected: $1000, Invoiced: $1030 ($30 diff, 3%)
      // 5% of $1000 = $50
      // $30 < $50 -> pass
      const result = evaluateTolerance(1030, 1000, 5, 10, 'percentage_only');

      expect(result.withinTolerance).toBe(true);
      expect(result.appliedThreshold).toBe(50);
    });

    it('should fail when exceeds percentage even if within fixed', () => {
      // Expected: $100, Invoiced: $107 ($7 diff, 7%)
      // 5% of $100 = $5
      // $7 > $5 -> fail (even though $7 < $10 fixed)
      const result = evaluateTolerance(107, 100, 5, 10, 'percentage_only');

      expect(result.withinTolerance).toBe(false);
    });
  });

  describe('evaluateTolerance - fixed_only strategy', () => {
    it('should only evaluate fixed threshold', () => {
      // Expected: $100, Invoiced: $108 ($8 diff)
      // Fixed = $10
      // $8 < $10 -> pass
      const result = evaluateTolerance(108, 100, 5, 10, 'fixed_only');

      expect(result.withinTolerance).toBe(true);
      expect(result.appliedThreshold).toBe(10);
    });
  });

  describe('Tolerance lookup precedence', () => {
    it('should use vendor override values when they differ from defaults', () => {
      // Vendor override: 3% or $5, whichever_greater
      // Expected: $200, Invoiced: $208 ($8 diff, 4%)
      // 3% of $200 = $6, fixed = $5
      // whichever_greater: max($6, $5) = $6
      // $8 > $6 -> fail with vendor override
      const vendorResult = evaluateTolerance(208, 200, 3, 5, 'whichever_greater');
      expect(vendorResult.withinTolerance).toBe(false);
      expect(vendorResult.appliedThreshold).toBe(6);

      // Same diff with account default (5%, $10) would pass
      const defaultResult = evaluateTolerance(
        208,
        200,
        DEFAULT_TOLERANCE.tolerancePercent,
        DEFAULT_TOLERANCE.toleranceFixed,
        DEFAULT_TOLERANCE.strategy,
      );
      expect(defaultResult.withinTolerance).toBe(true);
      expect(defaultResult.appliedThreshold).toBe(10);
    });
  });

  describe('Edge cases', () => {
    it('should handle zero expected amount', () => {
      const result = evaluateTolerance(5, 0, 5, 10, 'whichever_greater');
      expect(result.withinTolerance).toBe(true); // $5 < $10 fixed
      expect(result.percentDiff).toBe(Infinity);
    });

    it('should handle exact match', () => {
      const result = evaluateTolerance(100, 100, 5, 10, 'whichever_greater');
      expect(result.withinTolerance).toBe(true);
      expect(result.fixedDiff).toBe(0);
      expect(result.percentDiff).toBe(0);
    });

    it('should handle undercharge the same as overcharge', () => {
      // Expected: $100, Invoiced: $92 ($8 undercharge)
      const result = evaluateTolerance(92, 100, 5, 10, 'whichever_greater');
      expect(result.withinTolerance).toBe(true);
      expect(result.fixedDiff).toBe(8);
    });
  });
});
