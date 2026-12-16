# Task Breakdown: Invoice Validation Against Approved Rate Cards V1

## Overview
Total Tasks: 22
Total Phases: 6

---

## Phase 1: Schema & Data Foundation

### Task Group 1: Tolerance Configuration Schema
**Dependencies:** None

- [x] 1.0 Complete tolerance configuration schema and migration
  - [x] 1.1 Write 4 focused tests for tolerance configuration
    - Test that account-level default tolerance can be stored and retrieved from `rate_matching_rules.match_config`
    - Test that vendor-specific tolerance overrides are stored and retrieved correctly
    - Test the "whichever is greater" evaluation logic (percentage vs fixed amount)
    - Test tolerance lookup precedence: vendor override > account default > system fallback
  - [x] 1.2 Create migration for `vendor_tolerance_overrides` table
    - File: New migration via `pnpm --filter web supabase migration new add_vendor_tolerance_overrides`
    - Applied at: `/apps/web/supabase/migrations/[timestamp]_add_vendor_tolerance_overrides.sql`
    - SQL:
      ```sql
      CREATE TABLE IF NOT EXISTS public.vendor_tolerance_overrides (
        id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
        account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
        vendor_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
        tolerance_percent decimal(5,2) DEFAULT 5.0,
        tolerance_fixed decimal(12,2) DEFAULT 10.0,
        tolerance_strategy varchar(30) NOT NULL DEFAULT 'whichever_greater'
          CHECK (tolerance_strategy IN ('whichever_greater', 'percentage_only', 'fixed_only')),
        is_active boolean DEFAULT true,
        notes text,
        created_at timestamptz DEFAULT now(),
        updated_at timestamptz DEFAULT now(),
        created_by uuid REFERENCES auth.users(id),
        updated_by uuid REFERENCES auth.users(id),
        UNIQUE(account_id, vendor_account_id)
      );
      ```
    - Enable RLS, add policies using `has_role_on_account(account_id)` for read and `has_permission(auth.uid(), account_id, 'rate_cards.manage')` for write
    - Add indexes on `account_id` and `vendor_account_id`
  - [x] 1.3 Extend `rate_matching_rules.match_config` JSONB schema documentation
    - Add tolerance structure to the match_config JSONB: `{ tolerance: { rate_variance_percent: 5, amount_variance_fixed: 10, strategy: "whichever_greater" } }`
    - This is a documentation/convention change, no DDL needed since `match_config` is already JSONB
  - [x] 1.4 Create tolerance evaluation utility function
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/tolerance.utils.ts`
    - Export `evaluateTolerance(invoicedAmount, expectedAmount, tolerancePercent, toleranceFixed, strategy)` returning `{ withinTolerance: boolean, percentDiff: number, fixedDiff: number, appliedThreshold: number }`
    - Implement "whichever is greater" logic: calculate both thresholds, use the larger one
  - [x] 1.5 Ensure tolerance configuration tests pass
    - Run ONLY the 4 tests written in 1.1

**Acceptance Criteria:**
- `vendor_tolerance_overrides` table exists with RLS enabled
- Tolerance utility function correctly implements "whichever is greater" strategy
- Account-level defaults can be stored in `rate_matching_rules.match_config`
- Per-vendor overrides stored in `vendor_tolerance_overrides` take precedence

---

### Task Group 2: Dashboard Validation Views and RPCs
**Dependencies:** None (can be built in parallel with Task Group 1)

- [x] 2.0 Complete dashboard-ready validation query layer
  - [x] 2.1 Write 3 focused tests for dashboard validation queries
    - Test that `get_validation_stats` RPC returns correct pass rate, discrepancy count, and savings total
    - Test that pending_rate_card count is accurately reported
    - Test that top discrepancy types are correctly aggregated by frequency
  - [x] 2.2 Create migration for validation stats RPC/view
    - File: New migration via `pnpm --filter web supabase migration new add_validation_dashboard_stats`
    - Applied at: `/apps/web/supabase/migrations/20260219075402_add_validation_dashboard_stats.sql`
    - Create `get_validation_stats(p_account_id uuid)` RPC returning:
      - `total_validated` (count of completed validations)
      - `pass_count` (validations with 0 discrepancies)
      - `fail_count` (validations with > 0 discrepancies)
      - `pass_rate` (percentage)
      - `total_discrepancies` (sum of all discrepancies across invoices)
      - `total_savings_identified` (sum of `total_overcharge_amount`)
      - `avg_validation_duration_ms` (average of `validation_duration_ms`)
      - `pending_rate_card_count` (invoices in `pending_rate_card` status)
    - Create `get_top_discrepancy_types(p_account_id uuid, p_limit int default 5)` RPC returning `discrepancy_type, count, total_amount`
    - Both RPCs must use `has_role_on_account` for authorization
  - [x] 2.3 Extend `DashboardData` interface and loader
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/_lib/server/dashboard-data.loader.ts`
    - Add `DashboardValidationStats` interface with fields matching RPC output
    - Add `validationStats` property to `DashboardData` interface
    - Add `loadValidationStats(accountId)` function calling the new RPCs
    - Add `loadValidationStats` to the `Promise.all` in `loadDashboardData()`
  - [x] 2.4 Ensure dashboard query tests pass
    - Run ONLY the 3 tests written in 2.1

**Acceptance Criteria:**
- `get_validation_stats` RPC returns accurate metrics for an account
- `get_top_discrepancy_types` RPC returns aggregated discrepancy data
- `DashboardData` interface includes `validationStats` property
- `loadDashboardData()` fetches validation stats in parallel with other data

---

### Task Group 3: Seed Data for Local Development
**Dependencies:** Task Groups 1, 2

- [x] 3.0 Create comprehensive seed data for validation testing
  - [x] 3.1 Create seed file with test invoices and rate cards
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/supabase/seeds/validation-test-data.sql`
    - Use existing 4 LSPs + Lovisa shipper accounts from the database
    - Seed approved rate cards with diverse lane pairs covering ORG/PTP/DEST/MGMT charge segments
    - Seed multi-currency charges with `exchange_rate_to_base` values on `rate_card_charges`
    - Seed exchange rates in `exchange_rates` table for test dates
    - Seed `rate_matching_rules` with account-level tolerance config: `{ tolerance: { rate_variance_percent: 5, amount_variance_fixed: 10, strategy: "whichever_greater" } }`
    - Seed `vendor_tolerance_overrides` entries for at least 2 vendors with different thresholds
  - [x] 3.2 Create test invoices covering all validation scenarios
    - Add to same seed file
    - Invoice 1: Perfect match -- all charges within tolerance (status: `received`)
    - Invoice 2: Overcharge discrepancy -- LSP charges above rate card amounts
    - Invoice 3: Unapproved charge -- charge exists on invoice but not in rate card lane pair
    - Invoice 4: Multi-currency with exchange rate markup -- invoice exchange rate > rate card exchange rate
    - Invoice 5: Backdated invoice -- departure_date 6+ months ago, rate card for that period
    - Invoice 6: No departure_date -- fallback to invoice_date
    - Invoice 7: Vendor with no approved rate card -- should get `pending_rate_card` status
    - Invoice 8: Undercharge -- LSP charges below rate card (not a discrepancy but tracked)
    - Each invoice should have `extracted_data` JSONB with `line_items` array containing charge_code, description, quantity, rate, amount, and (for some) exchange_rate
  - [x] 3.3 Seed charge codes across multiple segments
    - Ensure charge codes exist for ORG, PTP, DEST, and MGMT segments
    - Ensure the same charge code ID appears in multiple segments (e.g., Documentation Fee in ORG and DEST) to test segment matching

**Acceptance Criteria:**
- Seed file runs without errors on local Supabase
- All 8 invoice test scenarios are present with appropriate `extracted_data`
- Rate cards are approved with diverse lane pairs and charge segments
- Exchange rates table has entries for test dates
- Tolerance rules seeded at both account and vendor levels

---

## Phase 2: Core Validation Engine Updates

### Task Group 4: Charge Segment Matching (FR2)
**Dependencies:** Task Group 1 (tolerance utils)

- [x] 4.0 Update charge matching to use charge_code_id AND charge_segment
  - [x] 4.1 Write 4 focused tests for segment-aware charge matching
    - Test that `findMatchingCharge()` matches by both charge_code_id AND charge_segment
    - Test that same charge_code_id in different segments (ORG vs DEST) returns the correct segment match
    - Test that charges on invoice not in rate card lane pair are flagged as `unapproved_charge` discrepancy
    - Test that charges in rate card but NOT on invoice are NOT flagged as discrepancies
  - [x] 4.2 Update `findMatchingCharge()` in rate-validation.service.ts
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
    - Method: `findMatchingCharge()` (line ~1126)
    - Add `chargeSegment` parameter to method signature
    - Update direct match logic: `charges.find(c => c.charge_code_id === chargeCodeId && c.charge_segment === chargeSegment)`
    - Update matching rule fallbacks to also consider charge_segment
  - [x] 4.3 Update `matchAgainstRateCardWithChargeCode()` to pass charge_segment
    - File: Same as 4.2
    - Method: `matchAgainstRateCardWithChargeCode()` (line ~705)
    - When filtering `laneCharges`, match by both `charge_code_id` AND `charge_segment`
    - Infer charge_segment from extracted line item description or charge code metadata when not explicitly present
    - Add segment inference logic: check `charge_codes` table for default segment, or parse from description keywords (e.g., "origin" -> ORG, "destination" -> DEST)
  - [x] 4.4 Update `matchAgainstRateCard()` to pass charge_segment
    - File: Same as 4.2
    - Method: `matchAgainstRateCard()` (line ~896)
    - Pass charge_segment from `lineItem` to `findMatchingCharge()`
  - [x] 4.5 Add `unapproved_charge` discrepancy detection
    - In `validateExtractedLineItem()` (line ~497): when a translated charge_code_id exists but no matching charge is found in the rate card lane pair, set `discrepancyType = 'unapproved_charge'` instead of just returning `unmatched`
    - Update `MatchResult.discrepancyType` to include `'unapproved_charge'`
    - Add `charge_segment` to `match_criteria` JSONB for audit
  - [x] 4.6 Update `ExtractedLineItem` interface to include charge_segment
    - Add optional `charge_segment?: 'ORG' | 'PTP' | 'DEST' | 'MGMT' | null` to `ExtractedLineItem` interface
    - This field may come from Gemini extraction or be inferred
  - [x] 4.7 Ensure charge segment matching tests pass
    - Run ONLY the 4 tests written in 4.1

**Acceptance Criteria:**
- `findMatchingCharge()` filters by both charge_code_id and charge_segment
- Same charge code in different segments correctly matched
- Charges on invoice but not in rate card flagged as `unapproved_charge`
- Charges in rate card but missing from invoice are NOT flagged
- charge_segment stored in `match_criteria` JSONB for audit trail

---

### Task Group 5: Configurable Tolerance Thresholds (FR4)
**Dependencies:** Task Group 1 (tolerance utils), Task Group 4

- [x] 5.0 Replace hardcoded threshold with configurable tolerance evaluation
  - [x] 5.1 Write 4 focused tests for tolerance threshold evaluation in validation
    - Test that a difference within percentage tolerance (e.g., 3% when threshold is 5%) results in `matched` status
    - Test that a difference within fixed tolerance (e.g., $7 when fixed threshold is $10) results in `matched` even if percentage threshold exceeded
    - Test "whichever is greater" logic: 5% of $50 = $2.50, fixed = $10, difference of $8 should pass (under $10)
    - Test that vendor-specific override tolerance is applied instead of account default
  - [x] 5.2 Add tolerance resolution method to `RateValidationService`
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
    - Add new private method: `getToleranceConfig(accountId, vendorAccountId?)` that:
      1. Checks `vendor_tolerance_overrides` for vendor-specific override
      2. Falls back to account-level default from `rate_matching_rules.match_config.tolerance`
      3. Falls back to system default (5%, $10, whichever_greater)
    - Returns `{ tolerancePercent, toleranceFixed, strategy }`
  - [x] 5.3 Replace hardcoded `0.01` threshold in `validateLineItem()`
    - File: Same as 5.2
    - Method: `validateLineItem()` (line ~364)
    - Replace `Math.abs(amountDifference) > 0.01` (line ~409) with call to `evaluateTolerance()` from `tolerance.utils.ts`
    - Pass tolerance config retrieved via `getToleranceConfig()`
  - [x] 5.4 Replace hardcoded `0.01` threshold in `validateExtractedLineItem()`
    - File: Same as 5.2
    - Method: `validateExtractedLineItem()` (line ~497)
    - Replace `Math.abs(amountDifference) > 0.01` (line ~560) with same tolerance evaluation logic
    - Store tolerance details in `match_criteria` JSONB: `{ toleranceApplied: { percent, fixed, strategy, threshold, withinTolerance } }`
  - [x] 5.5 Thread tolerance config through the validation pipeline
    - Update `validateInvoice()` to fetch tolerance config once at the start
    - Pass `toleranceConfig` to `validateExtractedLineItem()` and `validateLineItem()`
    - Avoid repeated DB calls per line item
  - [x] 5.6 Ensure tolerance threshold tests pass
    - Run ONLY the 4 tests written in 5.1

**Acceptance Criteria:**
- Hardcoded `0.01` threshold removed from both `validateLineItem()` and `validateExtractedLineItem()`
- Tolerance config fetched once per invoice, vendor override checked first
- "Whichever is greater" strategy correctly applied
- Tolerance evaluation details stored in `match_criteria` JSONB for audit

---

### Task Group 6: Exchange Rate Comparison (FR3)
**Dependencies:** Task Groups 4, 5

- [x] 6.0 Implement multi-currency exchange rate validation
  - [x] 6.1 Write 4 focused tests for exchange rate comparison
    - Test that invoice exchange rate higher than `rate_card_charges.exchange_rate_to_base` flags `exchange_rate_markup` discrepancy
    - Test that invoice exchange rate equal to or lower than stored rate passes
    - Test fallback to `exchange_rates` table when invoice has no extracted exchange rate
    - Test that exchange rate comparison details are stored in `match_criteria` JSONB
  - [x] 6.2 Add exchange rate comparison logic to `RateValidationService`
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
    - Add new private method: `compareExchangeRates(invoiceExchangeRate, rateCardExchangeRate, invoiceDate, chargeCurrency, baseCurrency)` returning `{ hasMarkup: boolean, invoiceRate: number, rateCardRate: number, difference: number, source: 'invoice' | 'exchange_rates_table' }`
    - When invoice exchange rate is null, look up `exchange_rates` table by `base_currency`, `target_currency`, and closest date to `invoiceDate`
    - When using fallback from `exchange_rates` table, skip the exchange rate discrepancy check (return `hasMarkup: false`)
  - [x] 6.3 Add `exchange_rate_markup` discrepancy type handling
    - File: Same as 6.2
    - In `validateExtractedLineItem()`: after amount comparison, if charge has `exchange_rate_to_base`, call `compareExchangeRates()`
    - If `hasMarkup === true`, set `discrepancyType = 'exchange_rate_markup'` (or add as secondary discrepancy)
    - Store exchange rate comparison in `match_criteria` JSONB: `{ exchangeRate: { invoiceRate, rateCardRate, difference, source, hasMarkup } }`
  - [x] 6.4 Extract invoice exchange rate from `extracted_data`
    - In `validateInvoice()`: read `extractedData.exchange_rate` at the invoice level
    - Pass it through to each line item validation call
    - If not present at invoice level, check each line item's extracted data for per-charge exchange rates
  - [x] 6.5 Ensure exchange rate comparison tests pass
    - Run ONLY the 4 tests written in 6.1

**Acceptance Criteria:**
- Invoice exchange rate compared against `rate_card_charges.exchange_rate_to_base`
- Higher invoice exchange rate flagged as `exchange_rate_markup` discrepancy
- Missing invoice exchange rate falls back to `exchange_rates` table
- Exchange rate comparison details stored in `match_criteria` JSONB
- No false positive discrepancies when using fallback exchange rate

---

### Task Group 7: Backdated Invoice & Date Handling (FR1, FR12)
**Dependencies:** Task Group 4

- [x] 7.0 Ensure correct date handling for rate card selection
  - [x] 7.1 Write 3 focused tests for date-based rate card selection
    - Test that an invoice with departure_date 6 months ago matches against the rate card valid at that departure_date (even if expired now)
    - Test that an invoice with neither departure_date nor invoice_date is flagged for `manual_review`
    - Test the date priority chain: departure_date > invoice_date > current date
  - [x] 7.2 Update `isRateCardValidForDate()` for backdated invoices
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
    - Method: `isRateCardValidForDate()` (line ~1239)
    - Current logic already checks `effective_from` and `effective_to` against provided date
    - Ensure that when `validationDate` is a past departure_date, expired rate cards are still matched (the date passed IS the departure_date, not today)
    - The logic should already be correct since we pass `validationDate` (which uses departure_date), but verify and add explicit logging
  - [x] 7.3 Add manual review flag for missing dates
    - File: Same as 7.2
    - In `validateInvoice()` (line ~186-196): when neither `departure_date` nor `invoice_date` is available AND no current date fallback should be used, set validation status to `manual_review`
    - Update the date determination block: if `!extractedData?.departure_date && !invoice.invoice_date`, flag for manual review instead of using current date
    - Set `processing_notes: 'Neither departure date nor invoice date available. Manual review required to select validation date.'`
  - [x] 7.4 Ensure backdated invoice tests pass
    - Run ONLY the 3 tests written in 7.1

**Acceptance Criteria:**
- Backdated invoices (6+ months late) match against historically valid rate cards
- Invoices without any date flagged for manual_review, not auto-validated against current rates
- Date priority chain correctly applied: departure_date > invoice_date > flag for manual review

---

## Phase 3: Trigger & Cron Integration

### Task Group 8: Rate Card Approval Trigger (FR6)
**Dependencies:** Task Groups 4-7

- [x] 8.0 Implement auto-trigger for pending invoices on rate card approval
  - [x] 8.1 Write 3 focused tests for rate card approval trigger
    - Test that when a rate card is approved, invoices in `pending_rate_card` status for that vendor are updated to `processing`
    - Test that `queue_invoices_for_validation` RPC correctly identifies matching pending invoices
    - Test that the cron subsequently picks up the re-queued invoices
  - [x] 8.2 Create application-level handler for rate card approval events
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-handler.ts`
    - Export `handleRateCardApproval(rateCardId, vendorAccountId, accountId)` that:
      1. Calls `queue_invoices_for_validation` RPC to get pending invoice IDs for this vendor
      2. Updates those invoices from `pending_rate_card` to `processing` status
      3. Adds audit trail entry for each invoice: "Re-queued for validation after rate card approval"
    - This function should be called from the existing rate card approval action (wherever `process_rate_card_approval` is invoked)
  - [x] 8.3 Wire approval handler into existing approval flow
    - Find the existing server action or RPC call that sets `approval_status = 'approved'` on rate_cards
    - After successful approval, call `handleRateCardApproval()` with the rate card's vendor details
    - Ensure this is idempotent (re-running does not duplicate status changes)
  - [x] 8.4 Update cron to handle re-queued invoices cleanly
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/api/cron/validate-invoices/route.ts`
    - The existing `get_pending_validations` RPC already picks up `processing` status, so minimal changes needed
    - Add logging to distinguish between first-run validations and re-validations (invoices that previously had `pending_rate_card` status)
    - Ensure that re-validation preserves existing approved `discrepancy_resolutions`
  - [x] 8.5 Ensure rate card approval trigger tests pass
    - Run ONLY the 3 tests written in 8.1

**Acceptance Criteria:**
- Rate card approval causes `pending_rate_card` invoices for that vendor to be re-queued
- Cron picks up re-queued invoices and runs validation
- Audit trail captures re-validation trigger reason
- Existing approved resolutions are preserved during re-validation

---

### Task Group 9: Validation Actions Update (FR5, FR6)
**Dependencies:** Task Groups 4-7

- [x] 9.0 Update validation server actions for manual re-validation
  - [x] 9.1 Write 3 focused tests for validation actions
    - Test that `validateInvoiceAction` successfully runs validation and returns results
    - Test that re-validation (calling validate on an already-validated invoice) clears old results via `force_refresh_validation` and produces new results
    - Test that `checkNeedsValidationAction` correctly identifies invoices needing validation
  - [x] 9.2 Update `validateInvoiceAction` to support rate card selection
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/_lib/server/validation-actions.ts`
    - Add optional `rateCardId` to `ValidateInvoiceSchema`: `rateCardId: z.string().uuid().optional()`
    - When `rateCardId` is provided, pass it to `validationService.validateInvoice()` to override auto-selection
    - This supports the "manual re-validate with specific rate card" flow (FR1, FR6)
  - [x] 9.3 Update `RateValidationService.validateInvoice()` to accept optional rate card override
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
    - Add optional third parameter: `rateCardId?: string`
    - When provided, skip `getApplicableRateCards()` and fetch only the specified rate card
    - Log that manual rate card selection was used in the audit trail
  - [x] 9.4 Add `getAvailableRateCardsAction` server action
    - File: Same as 9.2
    - New action that returns all approved rate cards for a given vendor+account combination
    - Used by the UI to populate the rate card selection dropdown during manual re-validation
    - Returns: `{ id, rate_card_name, effective_from, effective_to, lane_pair_count, approval_status }`
  - [x] 9.5 Ensure validation actions tests pass
    - Run ONLY the 3 tests written in 9.1

**Acceptance Criteria:**
- `validateInvoiceAction` supports optional `rateCardId` parameter
- `validateInvoice()` can be called with a specific rate card override
- `getAvailableRateCardsAction` returns approved rate cards for vendor selection
- Re-validation correctly clears old results and creates new ones

---

## Phase 4: UI Updates

### Task Group 10: Validation Results UI (FR7)
**Dependencies:** Task Groups 4-7 (validation engine changes)

- [x] 10.0 Update validation results display for V1
  - [x] 10.1 Write 4 focused tests for validation results UI
    - Test that line items render with correct pass/fail color coding (green/red/yellow)
    - Test that expected vs invoiced amounts are displayed side-by-side
    - Test that charge segment and matched rate card name are shown for each line item
    - Test that exchange rate comparison details are displayed for multi-currency charges
  - [x] 10.2 Update `UnifiedLineItemsView` component
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/[id]/_components/unified-line-items-view.tsx`
    - Add column for "Expected Amount" from `line_item_validations.expected_amount`
    - Add column for "Charge Segment" from `match_criteria.chargeSegment` or line item data
    - Add color-coded status indicators: green checkmark for `matched`, red X for `discrepancy`/`unmatched`, yellow clock for `pending`/`manual_review`
    - Remove any display of confidence scores (internal metric only per spec)
    - Show matched rate card name and lane pair route from `match_criteria`
  - [x] 10.3 Add exchange rate comparison display
    - File: Same as 10.2
    - When `match_criteria.exchangeRate` exists, show a sub-row or tooltip with:
      - "Invoice Rate: X.XXXX"
      - "Rate Card Rate: X.XXXX"
      - "Difference: +X.XX%" (or markup flag)
    - Only show when charge currency differs from base currency
  - [x] 10.4 Update `InvoiceValidationResults` component
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/[id]/_components/invoice-validation-results.tsx`
    - Remove confidence score display from the summary card
    - Add tolerance details to the summary: "Tolerance applied: 5% or $10 (whichever greater)"
    - Show count of `unapproved_charge` discrepancies separately from rate discrepancies
    - Show count of `exchange_rate_markup` discrepancies if present
  - [x] 10.5 Update `LineItemValidation` interface
    - File: Same as 10.2
    - Add `charge_segment` field to the `LineItemValidation` interface used by the component
    - Ensure `match_criteria` JSONB is parsed and displayed for segment, rate card name, and exchange rate
  - [x] 10.6 Ensure validation results UI tests pass
    - Run ONLY the 4 tests written in 10.1

**Acceptance Criteria:**
- Line items display pass/fail with green/red/yellow color coding
- Expected vs invoiced amounts shown side-by-side
- Charge segment visible for each line item
- Matched rate card name and route displayed
- Exchange rate comparison shown for multi-currency charges
- No confidence scores displayed to users

---

### Task Group 11: Re-Validate Button & Rate Card Selector (FR6)
**Dependencies:** Task Groups 9, 10

- [x] 11.0 Add manual re-validation UI with rate card selection
  - [x] 11.1 Write 3 focused tests for re-validation UI
    - Test that the "Re-validate" button triggers `validateInvoiceAction` and refreshes results
    - Test that when multiple rate cards exist, a selection dropdown appears before re-validation
    - Test that selecting a specific rate card passes the `rateCardId` to the action
  - [x] 11.2 Add rate card selector component
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/[id]/_components/rate-card-selector.tsx`
    - New component: `RateCardSelector` that:
      - Calls `getAvailableRateCardsAction` to fetch approved rate cards for the vendor
      - Renders a `Select` dropdown from `@kit/ui/select` with rate card options
      - Shows rate card name, effective dates, and lane pair count
      - Emits `onSelect(rateCardId)` callback
    - Only shown when multiple approved rate cards exist for the vendor
  - [x] 11.3 Update re-validate button in `InvoiceValidationResults`
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/[id]/_components/invoice-validation-results.tsx`
    - Update the existing re-validate button (`RefreshCw` icon) to:
      1. First check available rate cards via `getAvailableRateCardsAction`
      2. If multiple exist, show `RateCardSelector` dialog before proceeding
      3. If only one exists (or user selects one), call `validateInvoiceAction` with optional `rateCardId`
      4. Show loading state during validation
      5. Refresh results after completion using `getValidationResultAction`
    - Add toast notification on success/failure
  - [x] 11.4 Ensure re-validation UI tests pass
    - Run ONLY the 3 tests written in 11.1

**Acceptance Criteria:**
- Re-validate button visible on invoice detail page
- Rate card selector shown when multiple approved rate cards exist
- Selected rate card passed to validation action
- Results refreshed after re-validation completes
- Loading state and toast notifications work correctly

---

### Task Group 12: Tolerance Settings UI (FR4)
**Dependencies:** Task Group 1 (schema), Task Group 5 (tolerance logic)

- [x] 12.0 Build tolerance configuration settings UI
  - [x] 12.1 Write 3 focused tests for tolerance settings UI
    - Test that account-level default tolerance form renders and saves correctly
    - Test that per-vendor tolerance override form renders and saves correctly
    - Test that form validation prevents invalid tolerance values (negative numbers, missing fields)
  - [x] 12.2 Create tolerance settings server actions
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/settings/_lib/server/tolerance-actions.ts`
    - `getToleranceSettingsAction(accountId)` - returns current account defaults + vendor overrides
    - `updateAccountToleranceAction(accountId, { tolerancePercent, toleranceFixed, strategy })` - updates `rate_matching_rules` tolerance config
    - `upsertVendorToleranceAction(accountId, vendorAccountId, { tolerancePercent, toleranceFixed, strategy })` - upserts `vendor_tolerance_overrides`
    - `deleteVendorToleranceAction(accountId, vendorAccountId)` - removes vendor override
    - All actions use `enhanceAction` with auth and Zod schemas
  - [x] 12.3 Create tolerance settings page component
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/settings/_components/tolerance-settings.tsx`
    - Section 1: "Account Default Tolerance" -- form with percentage input, fixed amount input, strategy dropdown
    - Section 2: "Vendor Overrides" -- table of per-vendor overrides with add/edit/delete actions
    - Use existing form patterns: `react-hook-form` + `zodResolver` + Shadcn form components
    - Follow existing settings page patterns in the app
  - [x] 12.4 Wire tolerance settings into account settings page
    - Integrate into existing account settings navigation or create new tab/section
    - Only visible to users with `rate_cards.manage` permission
  - [x] 12.5 Ensure tolerance settings UI tests pass
    - Run ONLY the 3 tests written in 12.1

**Acceptance Criteria:**
- Account-level tolerance defaults configurable via settings UI
- Per-vendor tolerance overrides can be added, edited, and deleted
- Form validation prevents invalid values
- Settings changes persisted to database and respected by validation engine

---

## Phase 5: Notifications

### Task Group 13: In-App Notifications for Validation Events (FR9)
**Dependencies:** Task Groups 4-8

- [x] 13.0 Implement in-app notifications for validation lifecycle events
  - [x] 13.1 Write 3 focused tests for validation notifications
    - Test that a notification is created when validation completes with all items passing
    - Test that a notification is created when discrepancies are found, including count and overcharge amount
    - Test that notification creation respects the `enableNotifications` feature flag
  - [x] 13.2 Create validation notification service
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/_lib/server/validation-notification.service.ts`
    - Export `sendValidationNotification(accountId, invoiceId, validationResult)` that:
      - Checks `enableNotifications` feature flag
      - Inserts into the `notifications` table (or uses existing notification creation pattern)
      - For pass: "Invoice #[number] validated successfully. All charges match approved rate card."
      - For discrepancies: "Invoice #[number] has [X] discrepancies totaling $[Y] in potential overcharges. Review required."
      - For pending_rate_card: "Invoice #[number] awaiting rate card approval for vendor [name]."
    - Follow existing notification patterns in the codebase
  - [x] 13.3 Wire notifications into validation pipeline
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
    - After `autoUpdateInvoiceStatus()` completes in `validateInvoice()`, call notification service
    - Also wire into the cron job: after each invoice validation in the cron loop, send notification
    - File: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/api/cron/validate-invoices/route.ts`
    - Use the existing email notification pattern (`InvoiceEmailService.sendValidationNotifications()`) as reference
  - [x] 13.4 Add notification for task creation from discrepancy resolution
    - When a task is created from the discrepancy resolution modal, send an in-app notification to the assignee
    - This should already be partially handled in `task-actions.ts` -- verify and add if missing
  - [x] 13.5 Ensure notification tests pass
    - Run ONLY the 3 tests written in 13.1

**Acceptance Criteria:**
- In-app notifications sent on validation completion (pass or fail)
- Discrepancy notifications include count and total overcharge amount
- Notifications respect `enableNotifications` feature flag
- Task creation notifications sent to assignees

---

## Phase 6: Testing & Verification

### Task Group 14: Integration Testing & Gap Analysis
**Dependencies:** All previous task groups (1-13)

- [x] 14.0 Review existing tests and fill critical gaps
  - [x] 14.1 Review tests from Task Groups 1-13
    - Review the 4 tolerance tests from Task 1.1
    - Review the 3 dashboard query tests from Task 2.1
    - Review the 4 charge segment tests from Task 4.1
    - Review the 4 tolerance threshold tests from Task 5.1
    - Review the 4 exchange rate tests from Task 6.1
    - Review the 3 backdated invoice tests from Task 7.1
    - Review the 3 approval trigger tests from Task 8.1
    - Review the 3 validation action tests from Task 9.1
    - Review the 4 validation results UI tests from Task 10.1
    - Review the 3 re-validation UI tests from Task 11.1
    - Review the 3 tolerance settings UI tests from Task 12.1
    - Review the 3 notification tests from Task 13.1
    - Total existing tests: approximately 41 tests
  - [x] 14.2 Analyze test coverage gaps for this feature
    - Identify end-to-end flows that lack coverage:
      - Full validation pipeline: invoice arrives -> extraction -> vendor match -> rate card match -> tolerance check -> results stored
      - Re-validation after rate card approval: pending_rate_card -> approved -> cron pickup -> validation
      - Multi-currency with exchange rate fallback to exchange_rates table
    - Focus on integration points between services
  - [x] 14.3 Write up to 10 additional strategic tests
    - End-to-end test: Complete validation pipeline for a "perfect match" invoice
    - End-to-end test: Complete validation pipeline for an invoice with multiple discrepancy types (overcharge + unapproved_charge + exchange_rate_markup)
    - Integration test: Rate card approval triggers re-validation of pending invoices
    - Integration test: Tolerance config changes affect subsequent validation results
    - Integration test: Manual re-validation with rate card selection produces correct results
    - Edge case test: Concurrent validation prevention (mark_validation_in_progress prevents duplicate)
    - Edge case test: Invoice with mixed currencies where some charges have exchange rates and others do not
    - Edge case test: Re-validation preserves existing approved discrepancy_resolutions
    - Regression test: Lane precedence (spot > shorter validity > most recent) still works correctly with new charge segment matching
    - Regression test: Existing invoices without charge_segment data still validate (backward compatibility)
  - [x] 14.4 Run feature-specific tests only
    - Run ALL tests from 1.1, 2.1, 4.1, 5.1, 6.1, 7.1, 8.1, 9.1, 10.1, 11.1, 12.1, 13.1, and 14.3
    - Expected total: approximately 51 tests
    - Verify all critical workflows pass
    - Do NOT run the entire application test suite

**Acceptance Criteria:**
- All approximately 51 feature-specific tests pass
- Critical end-to-end validation flows are covered
- No more than 10 additional tests added in gap analysis
- Backward compatibility verified for existing invoices

---

### Task Group 15: Type Generation & Final Verification
**Dependencies:** Task Groups 1-14

- [x] 15.0 Generate types and verify full integration
  - [x] 15.1 Regenerate TypeScript types after all migrations
    - Run: `pnpm supabase:web:typegen`
    - Verify that `/apps/web/lib/database.types.ts` and `/packages/supabase/src/database.types.ts` include:
      - `vendor_tolerance_overrides` table types
      - `get_validation_stats` RPC return type
      - `get_top_discrepancy_types` RPC return type
  - [x] 15.2 Verify all TypeScript compilation passes
    - Run: `pnpm typecheck`
    - Fix any type errors introduced by schema changes or new interfaces
  - [x] 15.3 Run lint and format checks
    - Run: `pnpm lint && pnpm format`
    - Fix any linting or formatting issues
  - [x] 15.4 Manual smoke test with seed data
    - Start local dev: `pnpm dev`
    - Load seed data from Task Group 3
    - Verify Invoice 1 (perfect match) validates with all green checks
    - Verify Invoice 2 (overcharge) shows red discrepancy flags
    - Verify Invoice 3 (unapproved charge) shows unapproved_charge discrepancy type
    - Verify Invoice 4 (exchange rate markup) shows exchange rate comparison
    - Verify Invoice 7 (no rate card) shows pending_rate_card status
    - Verify re-validate button works with rate card selection
    - Verify tolerance settings page renders and saves

**Acceptance Criteria:**
- TypeScript types regenerated and compilation clean
- Lint and format checks pass
- Seed data invoices validate correctly across all scenarios
- Full V1 flow works end-to-end in local environment

---

## Execution Order

Recommended implementation sequence:

```
Phase 1: Schema & Data Foundation (parallel where possible)
  Task Group 1: Tolerance Config Schema        (no deps)
  Task Group 2: Dashboard Validation Views     (no deps, parallel with 1)
  Task Group 3: Seed Data                      (after 1, 2)

Phase 2: Core Validation Engine (sequential, each builds on prior)
  Task Group 4: Charge Segment Matching        (after 1)
  Task Group 5: Tolerance Thresholds           (after 1, 4)
  Task Group 6: Exchange Rate Comparison       (after 4, 5)
  Task Group 7: Backdated Invoice Handling     (after 4)

Phase 3: Trigger & Cron Integration
  Task Group 8: Rate Card Approval Trigger     (after 4-7)
  Task Group 9: Validation Actions Update      (after 4-7)

Phase 4: UI Updates (parallel where possible)
  Task Group 10: Validation Results UI         (after 4-7)
  Task Group 11: Re-Validate Button & Selector (after 9, 10)
  Task Group 12: Tolerance Settings UI         (after 1, 5)

Phase 5: Notifications
  Task Group 13: In-App Notifications          (after 4-8)

Phase 6: Testing & Verification
  Task Group 14: Integration Testing           (after all previous)
  Task Group 15: Type Generation & Smoke Test  (after all previous)
```

## Dependency Graph (DAG)

```
1 ──────────┬──→ 3
2 ──────────┘
1 ──→ 4 ──→ 5 ──→ 6
     │
     └──→ 7
4,5,6,7 ──→ 8
4,5,6,7 ──→ 9
4,5,6,7 ──→ 10 ──→ 11
1,5 ──→ 12
4-8 ──→ 13
1-13 ──→ 14 ──→ 15
```
