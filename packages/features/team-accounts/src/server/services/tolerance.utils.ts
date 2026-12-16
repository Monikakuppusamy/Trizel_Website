/**
 * Tolerance evaluation utilities for invoice validation.
 *
 * Supports three strategies:
 * - whichever_greater: passes if within EITHER percentage OR fixed threshold (more lenient)
 * - percentage_only: only evaluates percentage threshold
 * - fixed_only: only evaluates fixed amount threshold
 */

export type ToleranceStrategy =
  | 'whichever_greater'
  | 'percentage_only'
  | 'fixed_only';

export interface ToleranceConfig {
  tolerancePercent: number;
  toleranceFixed: number;
  strategy: ToleranceStrategy;
}

export interface ToleranceResult {
  withinTolerance: boolean;
  percentDiff: number;
  fixedDiff: number;
  appliedThreshold: number;
  strategy: ToleranceStrategy;
}

/** System-wide fallback when no account or vendor config exists */
export const DEFAULT_TOLERANCE: ToleranceConfig = {
  tolerancePercent: 5,
  toleranceFixed: 10,
  strategy: 'whichever_greater',
};

/**
 * Evaluate whether the difference between invoiced and expected amounts
 * falls within the configured tolerance.
 *
 * @param invoicedAmount - The amount on the invoice
 * @param expectedAmount - The expected amount from the rate card
 * @param tolerancePercent - Percentage tolerance (e.g. 5 means 5%)
 * @param toleranceFixed - Fixed amount tolerance (e.g. 10 means $10)
 * @param strategy - Which threshold strategy to apply
 */
export function evaluateTolerance(
  invoicedAmount: number,
  expectedAmount: number,
  tolerancePercent: number,
  toleranceFixed: number,
  strategy: ToleranceStrategy = 'whichever_greater',
): ToleranceResult {
  const fixedDiff = Math.abs(invoicedAmount - expectedAmount);
  const percentDiff =
    expectedAmount !== 0
      ? (fixedDiff / Math.abs(expectedAmount)) * 100
      : fixedDiff === 0
        ? 0
        : Infinity;

  const percentThreshold = (Math.abs(expectedAmount) * tolerancePercent) / 100;

  let withinTolerance: boolean;
  let appliedThreshold: number;

  switch (strategy) {
    case 'percentage_only':
      appliedThreshold = percentThreshold;
      withinTolerance = fixedDiff <= percentThreshold;
      break;

    case 'fixed_only':
      appliedThreshold = toleranceFixed;
      withinTolerance = fixedDiff <= toleranceFixed;
      break;

    case 'whichever_greater':
    default:
      // Use the LARGER (more lenient) threshold
      appliedThreshold = Math.max(percentThreshold, toleranceFixed);
      withinTolerance = fixedDiff <= appliedThreshold;
      break;
  }

  return {
    withinTolerance,
    percentDiff,
    fixedDiff,
    appliedThreshold,
    strategy,
  };
}
