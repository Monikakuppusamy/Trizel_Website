# Invoice Validation Against Approved Rate Cards V1 - Changelog

## Overview

Invoice Validation V1 connects approved rate cards to invoice validation, enabling automatic charge-level comparison with tolerance thresholds, cross-currency support, and clear discrepancy reporting.

## Core Features Implemented

### 1. Rate Card Date Filtering

- `getApplicableRateCards()` in `rate-validation.service.ts` now filters by `effective_from <= referenceDate` and `effective_to >= referenceDate`
- `getAvailableRateCardsAction()` in `validation-actions.ts` applies the same date filter for the UI rate card selector
- Reference date priority: `bol_date` (shipping date) > `invoice_date`
- Ensures expired rate cards don't match current invoices, and backdated invoices match the correct historical rate card

### 2. Cross-Currency Charge Display

- `unified-line-items-view.tsx` extracts original currency from `exchange_rate_formula` (e.g., "1,200.00 USD x 1.55 = 1,860.00 AUD")
- Rate column shows amount in original currency with exchange rate info below
- Amount column shows converted amount in base currency with original amount reference

### 3. Per-Line-Item Exchange Rate Support

- `rate-validation.service.ts` reads `exchange_rate` from each line item, not just the invoice-level value
- Falls back to invoice-level exchange rate if line item doesn't have one

### 4. Consistent Date Handling for Backdated Invoices

- `validationDate` (used for lane pair validity filtering) now uses same date priority as rate card selection: `bol_date` > `invoice_date`
- Previously rate card selection used `bol_date` but lane matching used `invoice_date`, causing mismatches

### 5. Rate Card Name Display

- "Perfect Match" alert shows the matched rate card name
- Fixed field name mismatch: RPC returns `matched_rate_card.name` but code was checking `matched_rate_card.rate_card_name`

### 6. Accurate Match Counting

- Items with `discrepancy` status that have a `matched_rate_card_id` count as "matched"
- Only truly `unmatched` items count as unmatched
- "No Matching Rates Found" alert only shows when truly no rate card matches AND no discrepancies

### 7. Tolerance Threshold Engine

- `tolerance.utils.ts` implements percent/fixed/whichever_greater strategies
- Vendor tolerance overrides per charge code
- Settings UI for configuring tolerance thresholds

### 8. Additional Features

- Rate card selector for manual re-validation
- Validation notifications on completion
- Dashboard validation stats
- Bulk validation actions and progress tracking
- Rate card approval handler triggers re-validation of pending invoices

## Bug Fixes During Testing

| Bug | Root Cause | Fix |
|-----|-----------|-----|
| Line items tab shows (6) instead of (3) | Count was `extractedLineItemsCount + validatedLineItemsCount` | Changed to `Math.max()` |
| "Awaiting Vendor Rate Card" despite approved card | `autoUpdateInvoiceStatus` only updated from `received` status | Added `pending_rate_card` to updatable statuses |
| Rate card name missing in Perfect Match | RPC returns `.name` but code checked `.rate_card_name` | Added check for both |
| "No Matching Rates Found" for invoices with discrepancies | `matchedCount` only incremented for `matched` status | Count items with `matched_rate_card_id` as matched |
| Rate shows A$1,200 for USD charge | `formatAmount` always used invoice base currency | Extract original currency from formula |
| Exchange rate shows 0.0000 | Only read invoice-level exchange rate | Use line-item `exchange_rate` first |
| Backdated invoice no match | Lane validity checked against `invoice_date` not `bol_date` | Changed to prefer `bol_date` |
| Expired 2024 card matching 2025 invoices | No date filtering on rate card queries | Added effective date range filter |

## Files Changed

### Core Engine

- `packages/features/team-accounts/src/server/services/rate-validation.service.ts`
- `packages/features/team-accounts/src/server/services/tolerance.utils.ts` (NEW)

### Server Actions

- `apps/web/app/home/[account]/invoices/_lib/server/validation-actions.ts`
- `apps/web/app/home/[account]/invoices/_lib/server/bulk-validation-actions.ts`
- `apps/web/app/home/[account]/invoices/_lib/server/validation-notification.service.ts` (NEW)
- `apps/web/app/home/[account]/settings/_lib/server/tolerance-actions.ts` (NEW)
- `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-handler.ts` (NEW)

### UI Components

- `apps/web/app/home/[account]/invoices/[id]/_components/unified-line-items-view.tsx`
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-validation-results.tsx`
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx`
- `apps/web/app/home/[account]/invoices/[id]/_components/rate-card-selector.tsx` (NEW)
- `apps/web/app/home/[account]/settings/_components/tolerance-settings.tsx` (NEW)

### Database

- `apps/web/supabase/migrations/20260219075402_add_validation_dashboard_stats.sql`
- `apps/web/supabase/migrations/20260219083315_add_vendor_tolerance_overrides.sql`

### Test Data

- `apps/web/supabase/seeds/validation-test-data.sql`
- `apps/web/test-invoices/` -- 5 HTML test invoices

## Test Invoices

| Invoice | Scenario | Expected Result |
|---------|----------|----------------|
| INV-VAL-001 | Perfect match | 3/3 matched, 0 discrepancies |
| INV-VAL-002 | Overcharge | 2/2 matched, 2 discrepancies |
| INV-VAL-003 | Unapproved charge | Mixed matched + unapproved |
| INV-VAL-004 | Exchange rate markup | FX rate discrepancy (1.65 vs 1.55) |
| INV-VAL-005 | Backdated invoice | Matches 2024 expired rate card via bol_date |
