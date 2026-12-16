import 'server-only';

/**
 * @fileoverview Lane Precedence Selection Service
 *
 * Implements the lane precedence algorithm for accurate rate card selection during validation.
 * This ensures invoices are validated against the most appropriate rate card lane based on:
 * 1. Spot rates take absolute priority over regular rates
 * 2. Shorter validity periods are preferred over longer ones (more specific rates)
 * 3. Most recent creation dates win on ties (latest negotiated rates)
 *
 * @see docs/LANE_PAIR_VALIDITY_IMPLEMENTATION.md for business context
 * @see agent-os/specs/2025-10-02-invoice-validation-completion/spec.md for spec details
 */

/**
 * Lane pair interface matching database schema
 * This represents a minimal lane pair structure needed for precedence selection
 */
export interface LanePairForPrecedence {
  id: string;
  lane_type: 'spot' | 'regular' | string;
  lane_valid_from: string | Date;
  lane_valid_to: string | Date;
  created_at: string | Date;
  rate_card_id: string;
  [key: string]: any; // Allow additional fields from database
}

/**
 * Calculate the number of days in a validity period
 *
 * @param validFrom - Start date of validity period
 * @param validTo - End date of validity period
 * @returns Number of days in the validity period
 */
function calculateValidityDays(
  validFrom: string | Date,
  validTo: string | Date,
): number {
  const fromDate = new Date(validFrom);
  const toDate = new Date(validTo);

  // Check for invalid dates
  if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
    return Infinity; // Invalid dates get lowest priority
  }

  const diffInMs = toDate.getTime() - fromDate.getTime();
  const diffInDays = Math.ceil(diffInMs / (1000 * 60 * 60 * 24)) + 1; // +1 to include both start and end dates

  return diffInDays;
}

/**
 * Check if invoice date falls within lane validity period
 *
 * @param lane - Lane pair to check
 * @param invoiceDate - Invoice date to validate
 * @returns true if invoice date is within validity period
 */
function isLaneValidForDate(
  lane: LanePairForPrecedence,
  invoiceDate: string | Date,
): boolean {
  const checkDate = new Date(invoiceDate);
  const validFrom = new Date(lane.lane_valid_from);
  const validTo = new Date(lane.lane_valid_to);

  // Check for invalid dates
  if (
    isNaN(checkDate.getTime()) ||
    isNaN(validFrom.getTime()) ||
    isNaN(validTo.getTime())
  ) {
    return false;
  }

  // Invoice date must be >= validFrom and <= validTo (inclusive on both ends)
  return checkDate >= validFrom && checkDate <= validTo;
}

/**
 * Compare two lanes based on precedence rules
 *
 * Returns:
 * - Negative number if laneA has higher precedence (should come first)
 * - Positive number if laneB has higher precedence
 * - 0 if they are equal (should not happen with created_at tie-breaker)
 *
 * Precedence rules in order:
 * 1. Spot rates before regular rates
 * 2. Shorter validity periods before longer ones
 * 3. More recent creation dates before older ones
 *
 * @param laneA - First lane to compare
 * @param laneB - Second lane to compare
 * @returns Comparison result for sorting
 */
function compareLanesByPrecedence(
  laneA: LanePairForPrecedence,
  laneB: LanePairForPrecedence,
): number {
  // Rule 1: Spot rates have highest priority
  const isASpot = laneA.lane_type === 'spot';
  const isBSpot = laneB.lane_type === 'spot';

  if (isASpot && !isBSpot) {
    return -1; // A wins (spot > regular)
  }
  if (!isASpot && isBSpot) {
    return 1; // B wins (spot > regular)
  }

  // Rule 2: Shorter validity periods are preferred (more specific rates)
  const daysA = calculateValidityDays(
    laneA.lane_valid_from,
    laneA.lane_valid_to,
  );
  const daysB = calculateValidityDays(
    laneB.lane_valid_from,
    laneB.lane_valid_to,
  );

  if (daysA !== daysB) {
    return daysA - daysB; // Shorter period wins (smaller number first)
  }

  // Rule 3: More recent creation dates win (tie-breaker)
  const createdA = new Date(laneA.created_at).getTime();
  const createdB = new Date(laneB.created_at).getTime();

  return createdB - createdA; // More recent wins (larger timestamp first)
}

/**
 * Select the best lane from a list based on precedence rules
 *
 * This is the main function that implements the lane precedence algorithm.
 * It filters lanes by invoice date validity, then selects the lane with
 * highest precedence according to the documented rules.
 *
 * @param lanes - Array of lane pairs to evaluate
 * @param invoiceDate - Invoice date to use for validity filtering
 * @returns The lane with highest precedence, or null if no valid lanes found
 *
 * @example
 * ```typescript
 * const lanes = await getLanesForRoute(accountId, carrierId, route);
 * const bestLane = selectLaneByPrecedence(lanes, invoice.invoice_date);
 *
 * if (bestLane) {
 *   // Use this lane for validation
 *   const charges = await getChargesForLane(bestLane.id);
 * }
 * ```
 */
export function selectLaneByPrecedence<T extends LanePairForPrecedence>(
  lanes: T[],
  invoiceDate: string | Date,
): T | null {
  // Filter lanes to only those valid for the invoice date
  const validLanes = lanes.filter((lane) =>
    isLaneValidForDate(lane, invoiceDate),
  );

  // No valid lanes found
  if (validLanes.length === 0) {
    return null;
  }

  // Single lane - return it
  if (validLanes.length === 1) {
    return validLanes[0] ?? null;
  }

  // Sort by precedence and return the first (highest precedence) lane
  const sortedLanes = [...validLanes].sort(compareLanesByPrecedence);

  return sortedLanes[0] ?? null;
}

/**
 * Get precedence information for a lane (for debugging/logging)
 *
 * @param lane - Lane to get precedence info for
 * @returns Object with precedence details
 */
export function getLanePrecedenceInfo(lane: LanePairForPrecedence): {
  laneId: string;
  laneType: string;
  validityDays: number;
  createdAt: string;
  precedenceRank: string;
} {
  const validityDays = calculateValidityDays(
    lane.lane_valid_from,
    lane.lane_valid_to,
  );

  const precedenceRank =
    lane.lane_type === 'spot'
      ? 'HIGH (Spot Rate)'
      : validityDays <= 30
        ? 'MEDIUM (Short-term Regular)'
        : 'LOW (Long-term Regular)';

  return {
    laneId: lane.id,
    laneType: lane.lane_type,
    validityDays,
    createdAt: new Date(lane.created_at).toISOString(),
    precedenceRank,
  };
}

/**
 * Debug function to show why one lane was selected over others
 *
 * @param selectedLane - The lane that was selected
 * @param allLanes - All lanes that were evaluated
 * @param invoiceDate - The invoice date used for filtering
 * @returns Explanation of the selection
 */
export function explainLaneSelection(
  selectedLane: LanePairForPrecedence,
  allLanes: LanePairForPrecedence[],
  invoiceDate: string | Date,
): {
  selected: ReturnType<typeof getLanePrecedenceInfo>;
  rejected: Array<{
    lane: ReturnType<typeof getLanePrecedenceInfo>;
    reason: string;
  }>;
} {
  const validLanes = allLanes.filter((lane) =>
    isLaneValidForDate(lane, invoiceDate),
  );

  const rejected = allLanes
    .filter((lane) => lane.id !== selectedLane.id)
    .map((lane) => {
      let reason = '';

      if (!isLaneValidForDate(lane, invoiceDate)) {
        reason = 'Not valid for invoice date';
      } else if (
        selectedLane.lane_type === 'spot' &&
        lane.lane_type !== 'spot'
      ) {
        reason = 'Lower precedence: Regular rate vs Spot rate';
      } else if (
        selectedLane.lane_type === lane.lane_type &&
        calculateValidityDays(
          selectedLane.lane_valid_from,
          selectedLane.lane_valid_to,
        ) <
          calculateValidityDays(lane.lane_valid_from, lane.lane_valid_to)
      ) {
        reason = 'Lower precedence: Longer validity period';
      } else {
        reason = 'Lower precedence: Older creation date';
      }

      return {
        lane: getLanePrecedenceInfo(lane),
        reason,
      };
    });

  return {
    selected: getLanePrecedenceInfo(selectedLane),
    rejected,
  };
}
