# Task Breakdown: Automated Invoice Validation Redesign

## Overview
Total Tasks: 26

This redesign automates the invoice validation flow by:
1. Removing charge code mapping from the extraction phase
2. Creating `invoice_line_items` only during validation when full rate card path exists
3. Adding "pending_rate_card" status for invoices awaiting vendor rate card approval
4. Providing a unified line items UI component

## Task List

### Database Layer

#### Task Group 1: Schema Changes and Database Functions
**Dependencies:** None

- [ ] 1.0 Complete database layer changes
  - [ ] 1.1 Write 4-6 focused tests for database layer functionality
    - Test invoice_status enum includes 'pending_rate_card' value
    - Test rate card approval trigger fires on status change to 'approved'
    - Test queue_invoices_for_validation function correctly identifies eligible invoices
    - Test trigger does not fire on other status changes
  - [ ] 1.2 Create migration to add 'pending_rate_card' to invoice_status enum
    - File: `/apps/web/supabase/migrations/[timestamp]_add_pending_rate_card_status.sql`
    - Add new enum value to `invoice_status` type
    - Ensure backwards compatibility with existing statuses
  - [ ] 1.3 Create function to queue invoices for validation
    - Function name: `queue_invoices_for_validation`
    - Parameters: `p_vendor_account_id uuid, p_shipper_account_id uuid`
    - Returns: table of invoice IDs that need validation
    - Logic: Find invoices where:
      - `vendor_account_id = p_vendor_account_id`
      - `account_id = p_shipper_account_id`
      - `status IN ('processing', 'pending_rate_card')`
      - `extracted_data->>'line_items'` is not null
  - [ ] 1.4 Create trigger on rate_cards table for approval status changes
    - Trigger name: `trigger_rate_card_approval_validation`
    - Fires: AFTER UPDATE on rate_cards
    - Condition: `NEW.approval_status = 'approved' AND (OLD.approval_status IS DISTINCT FROM 'approved')`
    - Action: Call database webhook to notify validation endpoint
  - [ ] 1.5 Create webhook configuration for validation trigger
    - Add to seed.sql for local development
    - Webhook URL: `http://host.docker.internal:3000/api/invoices/trigger-validation`
    - Payload: `{ vendor_account_id, shipper_account_id, rate_card_id }`
  - [ ] 1.6 Ensure database layer tests pass
    - Run ONLY the 4-6 tests written in 1.1
    - Verify migration applies successfully
    - Verify trigger fires correctly

**Acceptance Criteria:**
- The 4-6 tests written in 1.1 pass
- 'pending_rate_card' status available in invoice_status enum
- Trigger fires when rate_cards.approval_status changes to 'approved'
- queue_invoices_for_validation returns correct invoices

---

### Backend - Edge Function Layer

#### Task Group 2: Remove Charge Code Mapping from process-invoice
**Dependencies:** Task Group 1

- [ ] 2.0 Complete Edge Function modifications
  - [ ] 2.1 Write 3-4 focused tests for Edge Function changes
    - Test invoice extraction completes without creating invoice_line_items
    - Test extracted_data.line_items is preserved after processing
    - Test vendor matching still works correctly
    - Test status is set to 'processing' after successful extraction
  - [ ] 2.2 Remove CHARGE CODE MAPPING section from process-invoice/index.ts
    - Remove lines 906-999 (the charge code mapping loop)
    - Remove invoice_line_items insert/update operations
    - Keep extracted_data.line_items as source of truth
  - [ ] 2.3 Add call to auto-validation trigger after vendor matching
    - After line 903 (vendor matching complete), check conditions:
      - `extracted_data.line_items` exists and is non-empty
      - `vendor_account_id` is set
    - If conditions met, call validation API endpoint (non-blocking)
    - Use `fetch()` to POST to `/api/invoices/[invoiceId]/validate`
  - [ ] 2.4 Update final response to indicate validation status
    - Add `validationTriggered: boolean` to response
    - Add `validationStatus: 'queued' | 'skipped'` with reason if skipped
  - [ ] 2.5 Ensure Edge Function tests pass
    - Run ONLY the 3-4 tests written in 2.1
    - Verify invoice processing completes without line item creation
    - Verify validation is triggered when conditions are met

**Acceptance Criteria:**
- The 3-4 tests written in 2.1 pass
- No invoice_line_items created during extraction
- Validation triggered automatically when conditions met
- extracted_data.line_items preserved intact

---

### Backend - Validation Service Layer

#### Task Group 3: Refactor Rate Validation Service
**Dependencies:** Task Group 2

- [ ] 3.0 Complete Rate Validation Service refactor
  - [ ] 3.1 Write 6-8 focused tests for validation service changes
    - Test validation reads from extracted_data.line_items
    - Test charge code translation via vendor_charge_code_mappings
    - Test charge code translation via direct charge_codes match
    - Test invoice_line_items creation during validation
    - Test "no approved rate card" scenario sets pending_rate_card status
    - Test line_item_validations created with correct statuses
    - Test adhoc items get validation_status = 'unmatched'
  - [ ] 3.2 Modify validateInvoice to read from extracted_data.line_items
    - Replace `getInvoiceLineItems()` call with extracted data read
    - Parse `invoice.extracted_data.line_items` array
    - Map extracted fields to validation input format:
      - `charge_code` -> needs translation
      - `description`, `quantity`, `rate`, `amount`
  - [ ] 3.3 Implement charge code translation logic
    - Create new method: `translateChargeCode(vendorCode: string, vendorAccountId: string)`
    - Step 1: Query `vendor_charge_code_mappings` by `vendor_account_id` and `vendor_charge_code`
    - Step 2: If no mapping, try direct match on `charge_codes.charge_code` (numeric)
    - Return: `{ charge_code_id: string | null, source: 'mapping' | 'direct' | null }`
  - [ ] 3.4 Create invoice_line_items during validation
    - After successful charge code translation AND rate card match:
      - Insert into `invoice_line_items` with all fields
      - Include `charge_code_id`, route info from extracted data
    - For adhoc items (no rate card match):
      - Still create `invoice_line_items` with `validation_status = 'unmatched'`
    - Track `line_number` to correlate with extracted_data index
  - [ ] 3.5 Handle "no approved rate card" scenario
    - Check if vendor has any approved rate cards before validation
    - If no approved rate cards:
      - Set invoice status to 'pending_rate_card'
      - Store note in `processing_notes`: "Awaiting vendor rate card approval"
      - Skip validation and return early
      - Do NOT create invoice_line_items
  - [ ] 3.6 Update autoUpdateInvoiceStatus to handle new status flows
    - Add handling for 'pending_rate_card' -> 'processing' transition
    - When validation runs after rate card approval, reset from pending
  - [ ] 3.7 Ensure validation service tests pass
    - Run ONLY the 6-8 tests written in 3.1
    - Verify all validation scenarios work correctly

**Acceptance Criteria:**
- The 6-8 tests written in 3.1 pass
- Validation reads from extracted_data.line_items
- Charge code translation works via mapping and direct match
- invoice_line_items created only during validation
- pending_rate_card status set when no approved rate cards

---

### Backend - API Layer

#### Task Group 4: Validation Trigger API Endpoint
**Dependencies:** Task Group 3

- [ ] 4.0 Complete validation trigger API endpoint
  - [ ] 4.1 Write 3-4 focused tests for trigger API endpoint
    - Test endpoint accepts POST with vendor_account_id and shipper_account_id
    - Test endpoint calls queue_invoices_for_validation
    - Test endpoint triggers validation for returned invoices
    - Test endpoint handles empty invoice list gracefully
  - [ ] 4.2 Create API route for validation trigger
    - File: `/apps/web/app/api/invoices/trigger-validation/route.ts`
    - Method: POST
    - Body: `{ vendor_account_id, shipper_account_id, rate_card_id }`
    - Auth: Service role only (webhook secret validation)
  - [ ] 4.3 Implement trigger handler logic
    - Call `queue_invoices_for_validation` RPC
    - For each returned invoice ID, trigger validation asynchronously
    - Use Promise.allSettled for parallel processing
    - Log results for monitoring
  - [ ] 4.4 Add webhook secret validation
    - Check `x-webhook-secret` header matches env var
    - Return 401 if invalid
  - [ ] 4.5 Ensure API tests pass
    - Run ONLY the 3-4 tests written in 4.1
    - Verify endpoint correctly triggers validation

**Acceptance Criteria:**
- The 3-4 tests written in 4.1 pass
- Webhook endpoint receives rate card approval events
- Invoices are queued and validated correctly
- Proper authentication/authorization enforced

---

### Frontend - UI Components

#### Task Group 5: Unified Line Items View Component
**Dependencies:** Task Groups 3, 4

- [ ] 5.0 Complete Unified Line Items UI component
  - [ ] 5.1 Write 4-6 focused tests for UnifiedLineItemsView component
    - Test renders extracted line items with validation status badges
    - Test displays "Matched" (green) for matched items
    - Test displays "Discrepancy" (red/orange) for discrepancy items
    - Test displays "Adhoc" (purple) for unmatched items
    - Test displays "Pending" (gray) for pending_rate_card state
    - Test shows expected rate/total when available, "-" when not
  - [ ] 5.2 Create UnifiedLineItemsView component
    - File: `/apps/web/app/home/[account]/invoices/[id]/_components/unified-line-items-view.tsx`
    - Props interface:
      ```typescript
      interface UnifiedLineItemsViewProps {
        extractedLineItems: ExtractedLineItem[];
        validationResults?: LineItemValidation[];
        invoiceStatus: string;
        currency: string;
        onResolveDiscrepancy?: (itemIndex: number) => void;
        canEdit?: boolean;
      }
      ```
    - Join extracted items with validation results by index/line_number
  - [ ] 5.3 Implement status badge rendering
    - Create `getLineItemStatusBadge(validation: LineItemValidation | null, invoiceStatus: string)`
    - Return appropriate Badge component:
      - `matched` -> Green CheckCircle, "Matched"
      - `discrepancy` -> Red/Orange AlertTriangle, "Discrepancy"
      - `unmatched` -> Purple Tag, "Adhoc"
      - `pending_rate_card` (invoice status) -> Gray Clock, "Pending Rate Card"
      - No validation -> Gray HelpCircle, "Not Validated"
  - [ ] 5.4 Implement rate display columns
    - Expected Rate column: Show rate from validation or "-"
    - Expected Total column: Show total from validation or "-"
    - Discrepancy column: Show difference or "-"
    - Format all currency values using existing formatCurrency utility
  - [ ] 5.5 Add "Pending Rate Card" state UI
    - When `invoiceStatus === 'pending_rate_card'`:
      - Show info banner at top of component
      - Text: "Vendor has no approved rate card. Validation will run automatically when rate card is approved."
      - Banner style: Blue/info background with Clock icon
      - All line items show "Pending" status badge
  - [ ] 5.6 Add row-level actions
    - "Resolve Discrepancy" button for discrepancy items
    - Tooltip showing matched rate card name when available
    - Click handler to open resolution modal
  - [ ] 5.7 Ensure UI component tests pass
    - Run ONLY the 4-6 tests written in 5.1
    - Verify all status states render correctly

**Acceptance Criteria:**
- The 4-6 tests written in 5.1 pass
- Component displays all line items with correct status badges
- Expected values shown when validation exists
- Pending rate card state clearly communicated
- Actions available for discrepancy resolution

---

#### Task Group 6: Update Invoice Detail Page
**Dependencies:** Task Group 5

- [ ] 6.0 Complete invoice detail page updates
  - [ ] 6.1 Write 2-4 focused tests for invoice detail integration
    - Test UnifiedLineItemsView renders in details tab
    - Test ExtractedLineItems component no longer renders separately
    - Test pending_rate_card status shows correct UI state
    - Test validation results correctly passed to unified view
  - [ ] 6.2 Update invoice-detail-view-client.tsx to use UnifiedLineItemsView
    - Import UnifiedLineItemsView component
    - Replace dual display (ExtractedLineItems + InvoiceLineItems) with single component
    - Pass extracted_data.line_items and validation_summary.line_item_validations
  - [ ] 6.3 Remove ExtractedLineItems component usage
    - Remove import of ExtractedLineItems
    - Remove the conditional render block for extracted line items
    - Remove the Separator before validated line items
  - [ ] 6.4 Update status badge configuration
    - Add 'pending_rate_card' to statusConfig object
    - Config: `{ label: 'Pending Rate Card', variant: 'secondary', icon: Clock, color: '...' }`
  - [ ] 6.5 Add pending rate card handling in header actions
    - When status is 'pending_rate_card':
      - Hide "Mark as Validated" button
      - Show info tooltip explaining waiting for rate card
  - [ ] 6.6 Ensure invoice detail tests pass
    - Run ONLY the 2-4 tests written in 6.1
    - Verify page renders correctly with new component

**Acceptance Criteria:**
- The 2-4 tests written in 6.1 pass
- Single unified line items display
- No duplicate extracted/validated sections
- pending_rate_card status properly handled in UI

---

### Integration Testing

#### Task Group 7: End-to-End Integration Testing
**Dependencies:** Task Groups 1-6

- [ ] 7.0 Complete integration testing
  - [ ] 7.1 Review all tests from Task Groups 1-6
    - Collect test files created in each task group
    - Verify test coverage for critical paths
    - Document any gaps requiring additional tests
  - [ ] 7.2 Write up to 6 additional integration tests for critical workflows
    - Test: Invoice extraction -> vendor match -> auto-validation trigger
    - Test: Rate card approval -> webhook -> invoice re-validation
    - Test: Invoice with no rate card -> pending_rate_card -> rate card approved -> validated
    - Test: Unified UI shows correct state after each workflow step
    - Test: Adhoc items correctly handled in validation and UI
    - Test: Discrepancy resolution flow works with new structure
  - [ ] 7.3 Run all feature-specific tests
    - Run tests from Task Groups 1-6
    - Run integration tests from 7.2
    - Expected total: approximately 28-40 tests
    - Document any failures and resolutions
  - [ ] 7.4 Manual verification of end-to-end workflows
    - Upload invoice PDF -> extraction -> vendor match -> validation
    - Verify UI shows correct state at each step
    - Test rate card approval re-validation trigger
    - Verify pending_rate_card flow works correctly

**Acceptance Criteria:**
- All feature-specific tests pass (approximately 28-40 tests)
- End-to-end workflows verified manually
- No regressions in existing functionality
- Documentation updated if needed

---

## Execution Order

Recommended implementation sequence:

1. **Database Layer (Task Group 1)** - Schema changes must be in place first
2. **Edge Function (Task Group 2)** - Remove charge code mapping, add validation trigger
3. **Validation Service (Task Group 3)** - Core business logic changes
4. **API Layer (Task Group 4)** - Webhook endpoint for rate card approval
5. **UI Components (Task Group 5)** - Create UnifiedLineItemsView
6. **Invoice Detail Page (Task Group 6)** - Integrate new component
7. **Integration Testing (Task Group 7)** - Verify end-to-end flows

## Technical Notes

### Files to Modify

**Database/Backend:**
- `/apps/web/supabase/migrations/[timestamp]_add_pending_rate_card_status.sql` (new)
- `/apps/web/supabase/seed.sql` (add webhook for local dev)
- `/apps/web/supabase/functions/process-invoice/index.ts`
- `/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
- `/apps/web/app/api/invoices/trigger-validation/route.ts` (new)

**Frontend:**
- `/apps/web/app/home/[account]/invoices/[id]/_components/unified-line-items-view.tsx` (new)
- `/apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx`

### Key Existing Code to Leverage

- `lane-precedence.service.ts` - `selectLaneByPrecedence()` for lane selection
- `rate-validation.service.ts` - Core validation logic
- `vendor_charge_code_mappings` table - Vendor-specific charge code translation
- `extracted-line-items.tsx` - UI patterns for line item display
- `invoice-line-items.tsx` - Status badges and row rendering patterns

### Database Tables Involved

- `invoices` - status, extracted_data, vendor_account_id
- `invoice_line_items` - created during validation only
- `line_item_validations` - validation results
- `rate_cards` - approval_status trigger
- `vendor_charge_code_mappings` - charge code translation
- `charge_codes` - direct charge code matching
