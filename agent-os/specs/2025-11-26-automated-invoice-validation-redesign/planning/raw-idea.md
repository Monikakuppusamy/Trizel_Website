# Automated Invoice Validation Redesign

## Problem Statement
The current invoice validation system has a fragmented flow:
1. Invoice processing creates `invoice_line_items` based on charge code mapping alone (wrong trigger)
2. Validation is a manual step triggered by users
3. UI shows confusing "Extracted Line Items" vs "Invoice Line Items" sections
4. Users don't know what action to take with this information

## Goal
Redesign the validation flow so that:
1. Validation happens automatically when conditions are met (vendor matched + approved rate card exists)
2. `invoice_line_items` are only created during validation with the full rate card → lane pair → charge path
3. Single unified UI showing validation results with clear status (matched, discrepancy, adhoc, pending)
4. System handles the heavy lifting - users only see actionable insights

## Key Changes
1. Remove charge code mapping from `process-invoice` Edge Function (don't create `invoice_line_items` during extraction)
2. Auto-trigger validation after: invoice processed + vendor matched + vendor has approved rate card
3. Create `invoice_line_items` DURING validation only when full rate card path exists
4. Re-validate invoices when vendor's rate card is approved
5. Unified UI replacing dual extracted/validated line items display

## Files Affected
- `/apps/web/supabase/functions/process-invoice/index.ts` - Remove charge code mapping and invoice_line_items creation
- `/packages/features/team-accounts/src/server/services/rate-validation.service.ts` - Create invoice_line_items during validation
- `/apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx` - Unified UI
- `/apps/web/app/home/[account]/invoices/[id]/_components/invoice-line-items.tsx` - Update to show validation results
- New database trigger for rate card approval → re-validate pending invoices
