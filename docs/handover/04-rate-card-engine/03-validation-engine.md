# Validation Engine

## Overview

The Rate Validation Service is the most complex single service in the codebase (1600+ lines). It validates invoice line items against approved rate cards, calculating expected amounts and flagging discrepancies.

**Location**: `packages/features/team-accounts/src/server/services/rate-validation.service.ts`

**Supporting services**:
- Lane precedence: `packages/features/team-accounts/src/server/services/lane-precedence.service.ts`
- Tolerance utilities: `packages/features/team-accounts/src/server/services/tolerance.utils.ts`
- Exchange rate service: `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts`

## High-Level Validation Flow

```mermaid
flowchart TD
    A[validateInvoice called] --> B[Fetch invoice + extracted_data]
    B --> C{Has line items?}
    C -- No --> D[Complete with 0 matches]
    C -- Yes --> E{Rate card provided?}
    E -- Yes --> F[Use specified rate card]
    E -- No --> G[Auto-select rate cards]
    G --> H{Rate cards found?}
    H -- No --> I[Set invoice to pending_rate_card]
    H -- Yes --> J[Determine validation date TG7]
    F --> J
    J --> K{Date available?}
    K -- No --> L[Flag for manual_review]
    K -- Yes --> M[Build validation cache]
    M --> N[Loop: each extracted line item]
    N --> O[Translate charge code]
    O --> P[Match against rate cards]
    P --> Q[Compare amounts with tolerance]
    Q --> R[Create invoice_line_item]
    R --> S{More items?}
    S -- Yes --> N
    S -- No --> T[Save line_item_validations]
    T --> U[Calculate overall metrics]
    U --> V[Update invoice status]
```

## Entry Point: `validateInvoice()`

```typescript
async validateInvoice(
  invoiceId: string,
  accountId: string,
  rateCardId?: string  // Optional manual override (TG9.3)
)
```

This method:
1. Creates or updates an `invoice_validation_results` record
2. Fetches the invoice with `extracted_data` (JSON field containing line items)
3. Selects applicable rate cards (manual or auto)
4. Builds the validation cache (eliminates N+1 queries)
5. Loops through each extracted line item
6. Saves results and updates invoice status

### Rate Card Selection

**Manual override** (TG9.3): When `rateCardId` is provided, only that rate card is used.

**Auto-selection**: `getApplicableRateCards()` filters rate cards by:
- `vendor_account_id` matching the invoice's vendor
- `carrier_id` matching the invoice's carrier
- `approval_status = 'approved'`
- Effective dates covering the reference date

**Pending rate card**: If no approved rate cards exist for the vendor, the invoice is set to `pending_rate_card` status. When a rate card is later approved, `handleRateCardApproval()` re-queues these invoices (see `06-approval-and-assignment.md`).

## Date Handling (TG7)

The validation date determines which lane pairs are valid. Priority:

1. `departure_date` from `extracted_data` (most accurate -- actual shipment date)
2. `bol_date` (Bill of Lading date)
3. `invoice_date` (least specific)
4. **None available**: invoice flagged as `manual_review`

```typescript
const departureDate = extractedData?.departure_date;
const invoiceDate = invoice.bol_date || invoice.invoice_date;
const validationDate = departureDate || invoiceDate;
```

## Charge Code Translation

**Method**: `translateChargeCode()`

Vendors use their own charge codes on invoices. These must be translated to Trizel's standardized `charge_codes` for matching.

**Strategy 1: Vendor mapping** -- look up `vendor_charge_code_mappings` table:
```
vendor_charge_code -> trizel_charge_code_id
```
Example: Vendor uses "OFR" for ocean freight, maps to charge code 2001.

**Strategy 2: Direct numeric match** -- if the vendor code is a number, look it up directly in `charge_codes`:
```
parseInt("2001") -> charge_codes.charge_code = 2001
```

**Charge segment inference** (TG4.6): If the extracted line item does not include a charge segment, the system infers it from:
1. The `charge_codes` master data (preferred)
2. Pattern matching on the description text

## Validation Cache

The `ValidationCache` is the single most important performance optimization. Without it, validation of 50 line items against 5 rate cards would make ~750+ database round-trips.

```typescript
interface ValidationCache {
  vendorMappings: Map<string, string>;      // vendorCode -> chargeCodeId
  directChargeCodes: Map<number, string>;    // chargeCodeNum -> chargeCodeId
  lanePairsByRateCard: Map<string, any[]>;   // rateCardId -> lanePairs[]
  chargesByLanePair: Map<string, RateCardCharge[]>;  // lanePairId -> charges[]
  segmentsByChargeCodeId: Map<string, string>;  // chargeCodeId -> segment
}
```

**Built by**: `buildValidationCache()` which runs before the line item loop and pre-fetches:

1. **Vendor charge code mappings**: All mappings for the invoice's vendor in one query
2. **Direct charge codes**: Batch lookup of numeric codes not already mapped
3. **Lane pairs**: All lane pairs for all applicable rate cards in one query
4. **Charges**: All charges for all active lane pairs (batched in groups of 500 due to Supabase `.in()` limits)
5. **Charge segments**: Segments for all translated charge code IDs

**Timing is logged**: `cacheBuiltMs` in the debug output shows cache construction time.

## Lane Precedence Algorithm

**File**: `packages/features/team-accounts/src/server/services/lane-precedence.service.ts`

When multiple lane pairs match an invoice line item, the precedence algorithm selects the best one:

```mermaid
flowchart TD
    A[All candidate lanes] --> B[Filter: valid for invoice date]
    B --> C{Multiple valid lanes?}
    C -- No --> D[Use the one valid lane]
    C -- Yes --> E{Any spot rates?}
    E -- Yes --> F[Spot rates only]
    E -- No --> G[All regular rates]
    F --> H[Compare validity period length]
    G --> H
    H --> I{Same validity length?}
    I -- No --> J[Shorter validity wins]
    I -- Yes --> K[Most recent created_at wins]
    J --> L[Selected lane]
    K --> L
```

### Rules in Order

1. **Spot rates beat regular rates** -- `lane_type = 'spot'` always wins over `lane_type = 'regular'`
2. **Shorter validity periods win** -- a rate valid for 30 days is more specific than one valid for 365 days
3. **Most recent creation date wins** -- latest negotiated rate breaks ties

### Key Functions

```typescript
// Main selection function
selectLaneByPrecedence(lanes: LanePairForPrecedence[], invoiceDate: string | Date): T | null

// Comparison function used for sorting
compareLanesByPrecedence(laneA, laneB): number  // negative = A wins

// Debugging helper
explainLaneSelection(selectedLane, allLanes, invoiceDate): { selected, rejected[] }
```

### Validity Date Check

A lane is valid for an invoice date when:
```
lane.lane_valid_from <= invoiceDate <= lane.lane_valid_to
```
Both ends are inclusive.

## Amount Comparison and Tolerance (TG5)

**File**: `packages/features/team-accounts/src/server/services/tolerance.utils.ts`

After finding the matching charge in the rate card, the system compares the invoiced amount against the expected amount with configurable tolerance.

### Tolerance Configuration

```typescript
interface ToleranceConfig {
  tolerancePercent: number;  // e.g., 5 means 5%
  toleranceFixed: number;    // e.g., 10 means $10
  strategy: ToleranceStrategy;
}
```

**Default**: 5% or $10, whichever is greater.

### Three Strategies

| Strategy | Behavior | Use Case |
|----------|----------|----------|
| `whichever_greater` | Passes if within EITHER percentage OR fixed threshold | Default -- most lenient |
| `percentage_only` | Only evaluates percentage threshold | For high-value charges |
| `fixed_only` | Only evaluates fixed amount threshold | For low-value charges |

### Evaluation Logic

```typescript
function evaluateTolerance(
  invoicedAmount: number,
  expectedAmount: number,
  tolerancePercent: number,
  toleranceFixed: number,
  strategy: ToleranceStrategy
): ToleranceResult
```

For `whichever_greater`:
1. Calculate percentage threshold: `expectedAmount * tolerancePercent / 100`
2. Applied threshold = `max(percentageThreshold, toleranceFixed)`
3. `withinTolerance = absoluteDifference <= appliedThreshold`

### Tolerance Source Hierarchy

Tolerance is loaded by `getToleranceConfig()`:
1. **Vendor-specific rule** in `rate_matching_rules` (most specific)
2. **Account-level rule** in `rate_matching_rules`
3. **System default** (5% / $10 / whichever_greater)

### Result Classification

| Condition | `validation_status` | `discrepancy_type` |
|-----------|--------------------|--------------------|
| Charge matched, within tolerance | `matched` | null |
| Charge matched, over tolerance, invoiced > expected | `discrepancy` | `overcharge` |
| Charge matched, over tolerance, invoiced < expected | `discrepancy` | `undercharge` |
| No matching charge found in rate card | `unmatched` | `unapproved_charge` |

## Exchange Rate Handling (TG6)

When charges are in a different currency than the rate card's base currency:

1. **Line-item level**: `extractedItem.exchange_rate` (highest priority)
2. **Invoice level**: `extracted_data.exchange_rate`
3. **Account exchange rates**: from `exchange_rates` table for the account
4. **Rate card exchange rate**: `rate_card_charges.exchange_rate_to_base`

The `compareExchangeRates()` method checks if the invoice's exchange rate differs significantly from the rate card's, flagging `exchange_rate_markup` as a discrepancy type.

## Line Item Processing Loop

For each extracted line item:

1. **Translate charge code** via `translateChargeCode()` (uses cache)
2. **Infer charge segment** if not explicitly present
3. **Find best rate match** via `findBestRateMatchForExtracted()`:
   - Iterates over all applicable rate cards
   - For each rate card, gets lane pairs (from cache)
   - Uses `selectLaneByPrecedence()` to pick the best lane
   - Matches by `charge_code_id` and optionally by `charge_segment`
   - Returns the matching `RateCardCharge` with expected amounts
4. **Compare amounts** using `evaluateTolerance()`
5. **Create `invoice_line_item`** record via `createOrUpdateInvoiceLineItem()`
6. **Build `LineItemValidation`** with all match details

## Output: Validation Results

### `invoice_validation_results` (one per invoice)

| Field | Description |
|-------|-------------|
| `validation_status` | `completed`, `pending`, `failed` |
| `total_line_items` | Count of extracted line items |
| `matched_line_items` | Count of successfully matched items |
| `unmatched_line_items` | Count of items without rate card match |
| `total_discrepancies` | Count of items with amount discrepancies |
| `invoice_total_amount` | Sum of invoiced amounts |
| `expected_total_amount` | Sum of expected amounts from rate cards |
| `total_overcharge_amount` | Sum of positive discrepancies |
| `total_undercharge_amount` | Sum of negative discrepancies |
| `total_savings_amount` | Total savings identified |
| `overall_confidence_score` | Aggregate confidence (0-1) |
| `validation_duration_ms` | How long validation took |

### `line_item_validations` (one per line item)

| Field | Description |
|-------|-------------|
| `line_item_id` | FK to `invoice_line_items` |
| `matched_rate_card_id` | Which rate card was matched |
| `matched_lane_pair_id` | Which lane pair was matched |
| `matched_charge_id` | Which charge was matched |
| `invoiced_rate` / `expected_rate` | Rate comparison |
| `invoiced_amount` / `expected_amount` | Amount comparison |
| `amount_difference` | Signed difference |
| `validation_status` | `matched`, `discrepancy`, `unmatched` |
| `discrepancy_type` | `overcharge`, `undercharge`, `exchange_rate_markup`, `unapproved_charge` |
| `match_confidence` | 0-1 score |
| `match_criteria` | JSONB with full audit trail |

### `match_criteria` JSONB Structure

The `match_criteria` field contains a complete audit trail:

```json
{
  "chargeSegment": "PTP",
  "matchedByChargeCodeId": "abc-123",
  "matchedBySegment": true,
  "lanePrecedence": { "laneType": "regular", "validityDays": 365 },
  "toleranceApplied": {
    "percent": 5,
    "fixed": 10,
    "strategy": "whichever_greater",
    "threshold": 15.5,
    "withinTolerance": false,
    "percentDiff": 8.2,
    "fixedDiff": 25.5
  },
  "exchangeRate": {
    "hasMarkup": true,
    "invoiceRate": 1.55,
    "rateCardRate": 1.50,
    "difference": 0.05,
    "source": "invoice"
  }
}
```

## Auto-Status Update

After validation, `autoUpdateInvoiceStatus()` updates the invoice:
- 0 discrepancies and all matched --> `validated`
- Any discrepancies --> `discrepancy_found`
- Only if the invoice is currently in `processing` status (avoids overwriting manual status changes)

## Test Files

- `packages/features/team-accounts/src/server/services/__tests__/lane-precedence.test.ts` -- lane precedence algorithm tests
- `apps/web/app/home/[account]/invoices/_lib/__tests__/validation-integration.test.ts` -- end-to-end validation tests
