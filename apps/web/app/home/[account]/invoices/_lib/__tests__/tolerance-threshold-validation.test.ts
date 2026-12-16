import { describe, it, expect } from 'vitest';

import {
  evaluateTolerance,
  DEFAULT_TOLERANCE,
  type ToleranceConfig,
} from '../../../../../../../../packages/features/team-accounts/src/server/services/tolerance.utils';

describe('Tolerance Threshold Evaluation in Validation (TG5)', () => {
  describe('difference within percentage tolerance results in matched', () => {
    it('should return withinTolerance=true when difference is 3% with 5% threshold', () => {
      // Expected: $1000, Invoiced: $1030 (3% diff)
      // 5% of $1000 = $50, fixed = $10
      // whichever_greater: max($50, $10) = $50
      // $30 < $50 -> pass
      const result = evaluateTolerance(1030, 1000, 5, 10, 'whichever_greater');

      expect(result.withinTolerance).toBe(true);
      expect(result.percentDiff).toBeCloseTo(3, 1);
      expect(result.appliedThreshold).toBe(50); // 5% of 1000
    });
  });

  describe('difference within fixed tolerance results in matched even if percentage exceeded', () => {
    it('should pass when within fixed threshold but exceeding percentage threshold', () => {
      // Expected: $50, Invoiced: $57 ($7 diff, 14% diff)
      // 5% of $50 = $2.50 (percentage threshold)
      // Fixed = $10 (fixed threshold)
      // whichever_greater: max($2.50, $10) = $10
      // $7 < $10 -> pass (fixed threshold is more lenient)
      const result = evaluateTolerance(57, 50, 5, 10, 'whichever_greater');

      expect(result.withinTolerance).toBe(true);
      expect(result.percentDiff).toBeCloseTo(14, 0);
      expect(result.appliedThreshold).toBe(10); // Fixed is larger
      expect(result.fixedDiff).toBe(7);
    });
  });

  describe('whichever is greater logic correctly applied', () => {
    it('should use fixed=$10 when 5% of $50 = $2.50, and $8 diff should pass', () => {
      // Expected: $50, Invoiced: $58 ($8 diff)
      // 5% of $50 = $2.50, fixed = $10
      // whichever_greater: max($2.50, $10) = $10
      // $8 < $10 -> pass
      const result = evaluateTolerance(58, 50, 5, 10, 'whichever_greater');

      expect(result.withinTolerance).toBe(true);
      expect(result.appliedThreshold).toBe(10);
      expect(result.fixedDiff).toBe(8);
    });

    it('should fail when difference exceeds both thresholds', () => {
      // Expected: $50, Invoiced: $62 ($12 diff)
      // 5% of $50 = $2.50, fixed = $10
      // whichever_greater: max($2.50, $10) = $10
      // $12 > $10 -> fail
      const result = evaluateTolerance(62, 50, 5, 10, 'whichever_greater');

      expect(result.withinTolerance).toBe(false);
      expect(result.appliedThreshold).toBe(10);
      expect(result.fixedDiff).toBe(12);
    });
  });

  describe('vendor-specific override tolerance applied instead of account default', () => {
    it('should fail with vendor override but pass with account default', () => {
      const invoicedAmount = 108;
      const expectedAmount = 100;

      // Vendor override: 3%, $5, whichever_greater
      const vendorTolerance: ToleranceConfig = {
        tolerancePercent: 3,
        toleranceFixed: 5,
        strategy: 'whichever_greater',
      };

      // 3% of $100 = $3, fixed = $5
      // whichever_greater: max($3, $5) = $5
      // $8 > $5 -> fail
      const vendorResult = evaluateTolerance(
        invoicedAmount,
        expectedAmount,
        vendorTolerance.tolerancePercent,
        vendorTolerance.toleranceFixed,
        vendorTolerance.strategy,
      );
      expect(vendorResult.withinTolerance).toBe(false);
      expect(vendorResult.appliedThreshold).toBe(5);

      // Account default: 5%, $10, whichever_greater
      // 5% of $100 = $5, fixed = $10
      // whichever_greater: max($5, $10) = $10
      // $8 < $10 -> pass
      const accountResult = evaluateTolerance(
        invoicedAmount,
        expectedAmount,
        DEFAULT_TOLERANCE.tolerancePercent,
        DEFAULT_TOLERANCE.toleranceFixed,
        DEFAULT_TOLERANCE.strategy,
      );
      expect(accountResult.withinTolerance).toBe(true);
      expect(accountResult.appliedThreshold).toBe(10);
    });
  });
});
