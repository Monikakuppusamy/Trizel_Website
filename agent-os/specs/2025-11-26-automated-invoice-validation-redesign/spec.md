# Specification: Automated Invoice Validation Redesign

## Goal
Redesign the invoice validation flow to be fully automated, creating `invoice_line_items` only during validation when the full rate card to lane pair to charge path exists, eliminating confusion from the current dual-display UI.

## User Stories
- As a shipper, I want invoices to be automatically validated when my vendor has an approved rate card, so I do not have to manually trigger validation
- As a shipper, I want to see a single unified view of line items with clear validation status (matched/discrepancy/adhoc/pending), not confusing dual sections

## Specific Requirements

**Remove Charge Code Mapping from Invoice Processing**
- Remove the "CHARGE CODE MAPPING" section from `process-invoice/index.ts` (lines 906-999)
- Do NOT create `invoice_line_items` records during extraction
- Keep `invoices.extracted_data.line_items` as the sole source of truth for extracted data
- The Edge Function should end after vendor matching, without any line item creation

**Auto-Trigger Validation Conditions**
- Validation triggers automatically when ALL conditions are met:
  - Invoice has `extracted_data.line_items` populated (extraction complete)
  - Invoice has `vendor_account_id` set (vendor matched via `vendor_relationships` table)
  - Vendor has at least one `rate_cards` record with `approval_status = 'approved'` and `is_active = true`
- Trigger points: after invoice processing completes, after vendor matching completes, after rate card approval

**Create invoice_line_items During Validation**
- Modify `RateValidationService.validateInvoice()` to read from `invoices.extracted_data.line_items` instead of `invoice_line_items`
- For each extracted line item: map vendor charge code, find approved rate card, find lane pair matching route/date, find charge matching charge_code_id
- Create `invoice_line_items` record ONLY when full path is found OR when creating an adhoc item
- Always create corresponding `line_item_validations` record with appropriate status
- Adhoc items (no rate card match) get `invoice_line_items` with validation_status = 'unmatched'

**Handle Pending Rate Card State**
- When vendor has no approved rate card, do NOT create `invoice_line_items`
- Set invoice status to 'pending_rate_card' (new status to add to invoice_status enum)
- Store validation state indicating "awaiting rate card" in invoice metadata or new column
- UI should display: "Vendor has no approved rate card. Validation will run automatically when rate card is approved."

**Re-Validate on Rate Card Approval**
- Create database trigger on `rate_cards` table watching `approval_status` column
- When status changes to 'approved', find all invoices matching: same vendor_account_id, same account_id, status is 'processing' or 'pending_rate_card', not yet validated
- Queue these invoices for validation via database function or webhook to Edge Function
- Use Supabase database webhooks to call validation API endpoint

**Unified Line Items UI Component**
- Create new `UnifiedLineItemsView` component replacing `ExtractedLineItems` and `InvoiceLineItems` dual display
- Display ALL items from `extracted_data.line_items` with validation results joined
- Status badges: Matched (green checkmark), Discrepancy (red/orange warning), Adhoc (purple), Pending (gray clock)
- Show expected rate and total from rate card, or "-" if not found
- Show discrepancy amount where applicable
- Remove separate "Extracted Line Items" card from invoice detail view

**Validation Service Refactor**
- Update `RateValidationService` to accept extracted line items array instead of querying `invoice_line_items`
- Integrate charge code translation: first check `vendor_charge_code_mappings` table, then try direct `charge_codes` match by code number
- Use `selectLaneByPrecedence()` from `lane-precedence.service.ts` for lane selection with invoice date filtering
- Return validation results that can be mapped back to extracted line item indexes

## Existing Code to Leverage

**lane-precedence.service.ts**
- `selectLaneByPrecedence()` function implements spot rate priority, shorter validity period preference, and creation date tiebreaker
- `isLaneValidForDate()` filters lanes by invoice date validity period
- Use for all lane selection during validation to ensure correct rate matching

**rate-validation.service.ts**
- Core validation logic including `validateLineItem()`, `findBestRateMatch()`, `matchAgainstRateCard()`
- `getApplicableRateCards()` already filters by vendor_account_id and approval_status
- `routeMatches()` and `partialRouteMatch()` for origin/destination matching
- Auto-status update logic in `autoUpdateInvoiceStatus()` to repurpose

**vendor_charge_code_mappings table**
- Maps vendor-specific charge codes to Trizel charge_codes by vendor_account_id
- Use as primary lookup before falling back to direct charge_code matching

**extracted-line-items.tsx and invoice-line-items.tsx**
- Existing UI patterns for displaying line items with status badges
- EditableLineItemRow component for inline editing capabilities
- Currency formatting, tax badge display, and task indicators to preserve

## Out of Scope
- Modifying the Gemini extraction prompt or extracted_data schema structure
- Changing the vendor matching logic in process-invoice Edge Function
- Email notifications for validation results
- Bulk invoice validation UI changes beyond the detail page
- Rate card approval workflow changes beyond the database trigger
- Changing how discrepancy resolution works after validation
- Adding new charge code types or modifying charge_codes table
- Partner invoice or multi-tier supply chain validation changes
- Real-time validation progress indicators or WebSocket updates
- Batch re-validation UI for manually triggering validation on multiple invoices
