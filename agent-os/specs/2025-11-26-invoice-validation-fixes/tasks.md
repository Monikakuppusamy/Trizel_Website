# Task Breakdown: Invoice Validation Fixes

## Overview
Total Tasks: 19

This spec addresses four critical fixes to the invoice validation workflow:
1. Explicit due date extraction from invoice PDFs
2. Auto-create task on line item edits for vendor notification
3. Human-readable audit trail descriptions
4. Correct rate card validation flow using vendor_account_id

## Task List

### Database Layer

#### Task Group 1: Audit Trail Description Column
**Dependencies:** None

- [ ] 1.0 Add description column to invoice_audit_trail
  - [ ] 1.1 Write 2-4 focused tests for audit description generation
    - Test status change description format
    - Test line item update description format
    - Test vendor match description format
  - [ ] 1.2 Create migration to add `description` TEXT column
    - File: `/apps/web/supabase/migrations/[timestamp]_add_audit_trail_description.sql`
    - Add `description TEXT` column to `invoice_audit_trail` table
    - Column is nullable to support existing records
  - [ ] 1.3 Create trigger function `kit.generate_audit_description()`
    - Parse `action` and `changed_data` JSONB to generate human-readable text
    - Handle description patterns:
      - Status change: "Status changed from 'processing' to 'validated'"
      - Vendor match: "Vendor matched: {vendor_name} (ABN: {abn})"
      - Line item rate: "Line item #{index}: rate updated from ${old} to ${new}"
      - Line item amount: "Line item #{index}: amount updated from ${old} to ${new}"
      - Line item description: "Line item #{index}: description updated"
      - General update: "{action} on {table_name}"
    - Trigger fires BEFORE INSERT on `invoice_audit_trail`
  - [ ] 1.4 Ensure audit trail tests pass
    - Run ONLY the tests written in 1.1
    - Verify migration applies successfully

**Acceptance Criteria:**
- The 2-4 tests written in 1.1 pass
- Migration runs successfully
- Trigger generates human-readable descriptions for all audit entry types
- Existing audit trail entries remain unaffected (NULL description)

### Backend Layer

#### Task Group 2: Due Date Extraction
**Dependencies:** None (can run in parallel with Task Group 1)

- [ ] 2.0 Update Gemini extraction prompt for due_date
  - [ ] 2.1 Write 2-3 focused tests for due date extraction
    - Test extraction of explicit due date formats
    - Test that null is returned when no explicit date found
    - Test date format is YYYY-MM-DD
  - [ ] 2.2 Update Gemini prompt in process-invoice function
    - File: `/apps/web/supabase/functions/process-invoice/index.ts`
    - Add `due_date` field to FIELDS TO EXTRACT section
    - Add instruction: "due_date: Payment due date - ONLY extract if EXPLICITLY stated in invoice (e.g., 'Due: 2025-03-15', 'Payment Due Date: March 15, 2025', 'Net 30 Days from Invoice Date'). Do NOT calculate from payment terms. Use YYYY-MM-DD format."
    - Add `due_date` to both EXAMPLE OUTPUT JSON examples
  - [ ] 2.3 Add due_date to invoice update logic
    - File: `/apps/web/supabase/functions/process-invoice/index.ts`
    - Update the invoice update statement (around line 729) to include `due_date: invoiceData.due_date`
    - Existing column `invoices.due_date` (DATE type) already exists per migration 20250627120002
  - [ ] 2.4 Ensure due date extraction tests pass
    - Run ONLY the tests written in 2.1
    - Verify extraction stores due_date correctly

**Acceptance Criteria:**
- The 2-3 tests written in 2.1 pass
- Due date is only extracted when explicitly stated in invoice
- Calculated dates (from "Net 30" etc.) are NOT extracted
- Date format is YYYY-MM-DD

#### Task Group 3: Auto-Create Task on Line Item Edits
**Dependencies:** Task Group 1 (uses audit trail)

- [ ] 3.0 Implement task creation on line item edits
  - [ ] 3.1 Write 2-4 focused tests for task creation
    - Test task is created when line item field changes
    - Test task is assigned to invoice's vendor_account_id
    - Test task is NOT created when vendor_account_id is NULL
    - Test task content includes change details
  - [ ] 3.2 Update updateExtractedLineItemAction to detect field changes
    - File: `/apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts`
    - After audit trail insertion (around line 209), add logic to:
      - Compare old and new values for: charge_code, description, rate, amount, quantity, unitOfMeasurement
      - Build a list of changed fields
  - [ ] 3.3 Query task_categories for "Clarification needed" category
    - Query `task_categories` table by name and account_id
    - Call `ensure_default_task_categories(account_id)` first if needed
  - [ ] 3.4 Create task in invoice_comments when changes detected
    - Only create if `invoice.vendor_account_id IS NOT NULL`
    - Set `is_action_item = true`
    - Set `task_status = 'open'`
    - Set `assignee_account_id = invoice.vendor_account_id`
    - Set `task_category_id` to "Clarification needed" category
    - Format content: "Line item #{index} updated on invoice #{invoice_number}: {field} changed from {old_value} to {new_value}"
    - Link to line_item_id if invoice_line_items row exists
  - [ ] 3.5 Ensure task creation tests pass
    - Run ONLY the tests written in 3.1
    - Verify tasks are created correctly

**Acceptance Criteria:**
- The 2-4 tests written in 3.1 pass
- Task created only when field values actually change
- Task assigned to vendor_account_id (not all vendors)
- Task content is human-readable with change details
- No task created if vendor_account_id is NULL

#### Task Group 4: Rate Card Validation Flow Correction
**Dependencies:** None (can run in parallel with other backend tasks)

- [ ] 4.0 Fix rate card query to use vendor_account_id
  - [ ] 4.1 Write 2-4 focused tests for rate card validation
    - Test rate card is queried by shipper's account_id
    - Test rate card filters by vendor_account_id
    - Test only approved rate cards are used
    - Test lane precedence is applied correctly
  - [ ] 4.2 Update getApplicableRateCards method
    - File: `/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
    - Add parameter for `vendorAccountId: string | null`
    - Modify query WHERE clause:
      - `rate_cards.account_id = invoice.account_id` (shipper owns rate card)
      - Add filter: `rate_cards.vendor_account_id = vendorAccountId` when provided
      - Add filter: `rate_cards.approval_status = 'approved'`
  - [ ] 4.3 Update validateInvoice method to pass vendor_account_id
    - File: `/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
    - Fetch `vendor_account_id` from invoice record
    - Pass to `getApplicableRateCards(accountId, invoice.vendor_account_id, carrierId)`
  - [ ] 4.4 Update lane pair matching for invoice date
    - Ensure `invoice_date` or `departure_date` from extracted_data is used
    - Lane validity: invoice date BETWEEN `lane_valid_from` AND `lane_valid_to`
    - Leverage existing `selectLaneByPrecedence` from lane-precedence.service.ts
  - [ ] 4.5 Ensure rate validation tests pass
    - Run ONLY the tests written in 4.1
    - Verify rate cards are correctly filtered

**Acceptance Criteria:**
- The 2-4 tests written in 4.1 pass
- Rate cards are filtered by shipper's account_id
- Only rate cards matching vendor_account_id are used
- Only approved rate cards are considered
- Lane precedence rules are applied (spot > regular, shorter validity, newer)

### Test Review & Gap Analysis

#### Task Group 5: Integration Testing
**Dependencies:** Task Groups 1-4

- [ ] 5.0 Review and fill critical test gaps
  - [ ] 5.1 Review tests from Task Groups 1-4
    - Review 2-4 tests from database layer (Task 1.1)
    - Review 2-3 tests from due date extraction (Task 2.1)
    - Review 2-4 tests from task creation (Task 3.1)
    - Review 2-4 tests from rate validation (Task 4.1)
    - Total existing: approximately 8-15 tests
  - [ ] 5.2 Identify critical workflow gaps
    - End-to-end invoice processing with due date
    - Task notification flow from shipper edit to vendor visibility
    - Rate validation with vendor-specific rate cards
  - [ ] 5.3 Write up to 5 additional integration tests
    - Test invoice processing extracts due_date correctly
    - Test line item edit creates vendor task
    - Test audit trail has human-readable description
    - Test rate validation uses correct vendor rate card
  - [ ] 5.4 Run all feature-specific tests
    - Run tests from 1.1, 2.1, 3.1, 4.1, and 5.3
    - Expected total: approximately 13-20 tests
    - Verify all critical workflows pass

**Acceptance Criteria:**
- All feature-specific tests pass (approximately 13-20 tests total)
- End-to-end workflows function correctly
- No more than 5 additional tests added in this phase

## Execution Order

Recommended implementation sequence:

1. **Database Layer** (Task Group 1) - Can start immediately
2. **Due Date Extraction** (Task Group 2) - Can run in parallel with Task Group 1
3. **Rate Card Validation** (Task Group 4) - Can run in parallel with Task Groups 1-2
4. **Task Creation** (Task Group 3) - Depends on Task Group 1 (audit trail)
5. **Integration Testing** (Task Group 5) - After all other groups complete

## File Reference Summary

### Files to Create
| File | Purpose |
|------|---------|
| `/apps/web/supabase/migrations/[timestamp]_add_audit_trail_description.sql` | Add description column and trigger |

### Files to Modify
| File | Changes |
|------|---------|
| `/apps/web/supabase/functions/process-invoice/index.ts` | Add due_date to Gemini prompt and invoice update |
| `/apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts` | Add task creation logic on line item edits |
| `/packages/features/team-accounts/src/server/services/rate-validation.service.ts` | Fix rate card query to use vendor_account_id |

### Existing Code to Leverage
| File | Pattern/Function |
|------|------------------|
| `/apps/web/supabase/migrations/20251125120000_add_invoice_task_system.sql` | Task system schema and functions |
| `/packages/features/team-accounts/src/server/services/lane-precedence.service.ts` | `selectLaneByPrecedence()` function |
| `/apps/web/supabase/schemas/50-inaudit-core.sql` | invoice_audit_trail table structure |

## Notes

- All dates in extraction must use YYYY-MM-DD format
- Due date extraction is EXPLICIT only - never calculated from payment terms
- Task creation requires vendor_account_id to be populated first (vendor matching must complete)
- Rate card validation uses existing lane precedence algorithm - no changes to that logic
- Human-readable descriptions are generated at INSERT time via trigger to avoid runtime calculation
