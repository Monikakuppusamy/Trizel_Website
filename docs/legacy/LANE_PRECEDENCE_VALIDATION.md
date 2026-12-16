# Lane Precedence Validation Implementation

## Overview

The lane precedence validation system ensures invoices are validated against the most appropriate rate card lane based on a clear hierarchy of selection rules. This eliminates ambiguity when multiple lanes match an invoice's route and date.

## Business Problem

In freight logistics, multiple rate cards can exist for the same route:
- **Spot rates** - Short-term negotiated rates for specific shipments
- **Regular rates** - Standard contract rates with longer validity periods
- **Overlapping periods** - Multiple vendors or rate revisions covering the same dates

Without clear precedence rules, the validation engine might select the wrong rate, leading to:
- Incorrect discrepancy detection
- False overcharge/undercharge alerts
- Loss of trust in automated validation

## Solution: Precedence-Based Lane Selection

The system implements a three-tier precedence algorithm:

### Priority 1: Lane Type (Spot > Regular)

Spot rates always take precedence over regular rates, regardless of other factors.

**Rationale:** Spot rates represent specific negotiated pricing that overrides standard contract rates.

```typescript
// Example: Invoice date = 2025-01-15
Lane A: spot,    valid 2025-01-01 to 2025-01-31  ✓ SELECTED
Lane B: regular, valid 2025-01-01 to 2025-01-15  ✗ Rejected (not spot)
```

### Priority 2: Validity Period Length (Shorter > Longer)

Among lanes of the same type, shorter validity periods are preferred.

**Rationale:** Shorter periods typically represent more specific, recently negotiated rates that better reflect current market conditions.

```typescript
// Example: Invoice date = 2025-01-15, both spot rates
Lane A: spot, valid 2025-01-01 to 2025-01-31  (31 days) ✗ Rejected
Lane B: spot, valid 2025-01-10 to 2025-01-20  (11 days) ✓ SELECTED
```

### Priority 3: Creation Date (Newer > Older)

When validity periods are equal length, the most recently created lane wins.

**Rationale:** More recent lanes reflect the latest negotiations and market conditions.

```typescript
// Example: Invoice date = 2025-01-15, both have 31-day validity
Lane A: spot, created 2025-01-01  ✗ Rejected
Lane B: spot, created 2025-01-05  ✓ SELECTED
```

## Implementation

### Core Function: `selectLaneByPrecedence()`

Located in: `/packages/features/team-accounts/src/server/services/lane-precedence.service.ts`

```typescript
import { selectLaneByPrecedence } from '@kit/team-accounts/services';

const bestLane = selectLaneByPrecedence(
  matchingLanes,
  invoice.invoice_date
);
```

**Algorithm Steps:**

1. Filter lanes by invoice date validity
2. Return null if no valid lanes found
3. Sort remaining lanes by precedence rules
4. Return highest precedence lane

### Integration with Validation Engine

The validation service uses precedence-based selection in `matchAgainstRateCard()`:

```typescript
// Find all matching lanes for route
const matchingLanes = lanePairs.filter(lane =>
  this.routeMatches(lineItem, lane)
);

// Use precedence-based selection (replaces old confidence scoring)
const bestLane = selectLaneByPrecedence(
  matchingLanes as LanePairForPrecedence[],
  invoiceDate
);
```

### Debug Support

The service provides debugging utilities:

```typescript
import { explainLaneSelection } from '@kit/team-accounts/services';

const explanation = explainLaneSelection(
  selectedLane,
  allLanes,
  invoiceDate
);

console.log('Selected:', explanation.selected);
console.log('Rejected:', explanation.rejected);
```

## Real-World Scenarios

### Scenario 1: Spot Rate Override

**Setup:**
- Regular rate: CNSHA-USNYC, valid Jan-Dec 2025, $1,200
- Spot rate: CNSHA-USNYC, valid Jan 15-20, $1,100

**Invoice Date:** January 17, 2025

**Result:** Spot rate selected, validates against $1,100

**Why:** Spot rates always take priority, even if the regular rate has wider validity.

---

### Scenario 2: Seasonal Transitions

**Setup:**
- Winter rate: CNSHA-AUMEL, valid Jan 1 - Mar 31, $1,500
- Spring rate: CNSHA-AUMEL, valid Apr 1 - Jun 30, $1,350

**Invoice Date:** March 15, 2025

**Result:** Winter rate selected

**Why:** Only the winter rate is valid for March 15. The spring rate starts April 1.

---

### Scenario 3: Rate Revisions

**Setup:**
- Original rate: CNSHA-GBFXT, valid Jan 1 - Jun 30, created Dec 15
- Revised rate: CNSHA-GBFXT, valid Jan 1 - Jun 30, created Jan 10

**Invoice Date:** February 5, 2025

**Result:** Revised rate selected

**Why:** Both have same validity period (181 days), so most recent creation date wins.

---

### Scenario 4: Multiple Vendors

**Setup:**
- Vendor A (spot): USNYC-BEANR, valid Feb 1-15, created Feb 1
- Vendor B (spot): USNYC-BEANR, valid Feb 10-20, created Feb 10

**Invoice Date:** February 12, 2025

**Result:** Vendor B selected

**Why:** Both spot rates, but Vendor B has shorter validity period (11 days vs 15 days).

## Testing

Comprehensive test suite in: `/packages/features/team-accounts/src/server/services/__tests__/lane-precedence.test.ts`

**Test Coverage:**

- ✓ Spot rate priority (15 tests)
- ✓ Validity period prioritization (8 tests)
- ✓ Creation date tie-breaking (5 tests)
- ✓ Invoice date filtering (7 tests)
- ✓ Edge cases (6 tests)
- ✓ Complex real-world scenarios (5 tests)

**Run Tests:**

```bash
pnpm test lane-precedence
```

## Database Schema Requirements

The system requires these fields on `rate_card_lane_pairs`:

```sql
CREATE TABLE rate_card_lane_pairs (
  id UUID PRIMARY KEY,
  lane_type VARCHAR(20) DEFAULT 'regular',  -- 'spot' or 'regular'
  lane_valid_from DATE NOT NULL,            -- Start of validity
  lane_valid_to DATE NOT NULL,              -- End of validity
  created_at TIMESTAMP NOT NULL,            -- For tie-breaking
  -- ... other fields
);
```

## Migration Guide

If upgrading from confidence-based scoring:

### Before (Old Approach)

```typescript
// Multiple lanes matched, used confidence scoring
const bestMatch = matchingLanes.reduce((best, lane) => {
  const score = calculateConfidenceScore(lane, lineItem);
  return score > best.score ? { lane, score } : best;
}, { lane: null, score: 0 });
```

### After (Precedence-Based)

```typescript
// Use precedence rules instead of confidence scoring
const bestLane = selectLaneByPrecedence(
  matchingLanes,
  invoiceDate
);
```

**Benefits:**
- ✓ Deterministic (same input = same output)
- ✓ Transparent (clear rules, easy to debug)
- ✓ Accurate (respects business logic of spot rates)
- ✓ Maintainable (simple algorithm, well-tested)

## Performance Considerations

**Algorithm Complexity:**
- Filtering: O(n) where n = number of matching lanes
- Sorting: O(n log n) for precedence comparison
- Overall: O(n log n)

**Typical Performance:**
- 2-5 matching lanes: < 1ms
- 10-20 matching lanes: < 5ms
- 100+ matching lanes: < 50ms

**Optimization Tips:**
1. Pre-filter lanes by active status at query level
2. Index `lane_valid_from` and `lane_valid_to` for date filtering
3. Cache rate cards per validation session

## Troubleshooting

### Issue: No lane selected despite matching routes

**Cause:** Invoice date outside all lane validity periods

**Solution:** Check date filtering with:

```typescript
const validLanes = lanes.filter(lane =>
  isLaneValidForDate(lane, invoiceDate)
);
console.log('Valid lanes:', validLanes.length);
```

---

### Issue: Unexpected lane selected

**Cause:** Precedence rules not obvious

**Solution:** Use debug explanation:

```typescript
const explanation = explainLaneSelection(
  selectedLane,
  allLanes,
  invoiceDate
);
console.log('Selection reason:', explanation);
```

---

### Issue: Performance degradation with many lanes

**Cause:** Large number of matching lanes

**Solution:**
1. Add database indexes on route fields
2. Filter by carrier_id before lane matching
3. Archive inactive/expired lanes

## Best Practices

### 1. Lane Type Management

```typescript
// Always specify lane type explicitly
const newLane = {
  lane_type: 'spot', // or 'regular'
  lane_valid_from: '2025-01-15',
  lane_valid_to: '2025-01-20',
  // ...
};
```

### 2. Validity Period Design

```typescript
// Spot rates: Short periods (days to weeks)
const spotRate = {
  lane_type: 'spot',
  lane_valid_from: '2025-01-15',
  lane_valid_to: '2025-01-22', // 8 days
};

// Regular rates: Longer periods (months to years)
const regularRate = {
  lane_type: 'regular',
  lane_valid_from: '2025-01-01',
  lane_valid_to: '2025-12-31', // Full year
};
```

### 3. Logging and Monitoring

```typescript
// Log lane selection for audit trail
logger.info({
  invoiceId: invoice.id,
  selectedLaneId: bestLane.id,
  laneType: bestLane.lane_type,
  validityDays: calculateValidityDays(
    bestLane.lane_valid_from,
    bestLane.lane_valid_to
  ),
  rejectedCount: matchingLanes.length - 1
}, 'Lane selected using precedence rules');
```

## References

- **Implementation:** `/packages/features/team-accounts/src/server/services/lane-precedence.service.ts`
- **Tests:** `/packages/features/team-accounts/src/server/services/__tests__/lane-precedence.test.ts`
- **Integration:** `/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
- **Migration:** `/apps/web/supabase/migrations/20250724231912_add_original_lane_pair_id_for_spot_rates.sql`

## Support

For questions or issues with lane precedence validation:

1. Check test suite for expected behavior examples
2. Use `explainLaneSelection()` for debugging
3. Review logs for lane selection rationale
4. Consult this documentation for precedence rules

---

**Last Updated:** 2025-11-19
**Version:** 1.0.0
**Related Docs:**
- [Lane Pair Validity Implementation](./LANE_PAIR_VALIDITY_IMPLEMENTATION.md)
- [Rate Validation Engine Guide](./RATE_VALIDATION_ENGINE_GUIDE.md)
