# Specification: Invoice Validation Fixes

## Goal
Fix four critical issues in the invoice validation workflow: explicit due date extraction, task creation for line item edits, human-readable audit trail descriptions, and correct rate card validation flow using vendor_account_id and lane precedence.

## User Stories
- As a shipper, I want the system to extract explicit due dates from invoices so I can track payment deadlines accurately without relying on calculated dates
- As a shipper, I want vendors to be automatically notified via tasks when I edit their invoice line items so they can respond to changes
- As an auditor, I want to read human-friendly descriptions in the audit trail so I can quickly understand what changed without parsing JSON

## Specific Requirements

**Due Date Extraction from Invoice PDFs**
- Update Gemini AI extraction prompt in `/apps/web/supabase/functions/process-invoice/index.ts` to include due_date field
- Extract only EXPLICIT due dates found in invoice text (e.g., "Due: 2025-03-15", "Payment Due Date: March 15, 2025", "Net 30 Days from Invoice Date")
- Store extracted due_date in existing `invoices.due_date` column (DATE type, already exists per migration 20250627120002)
- Do NOT calculate due_date from payment terms - only extract if explicitly stated
- Format must be YYYY-MM-DD to match existing date extraction patterns in the prompt
- Add due_date to the extraction schema example in the prompt alongside invoice_date, bol_date, booking_date

**Auto-Create Task on Line Item Edits**
- Modify `updateExtractedLineItemAction` in `/apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts`
- When any field changes (charge_code, description, rate, amount, quantity, unitOfMeasurement), create a task
- Task must be assigned to invoice's `vendor_account_id` (not all vendors in vendor_relationships)
- Use existing `invoice_comments` table with `is_action_item = true`, `task_status = 'open'`
- Task content should describe: field changed, old value, new value, invoice number, line item index
- Link task to line item via `line_item_id` column if invoice_line_items row exists
- Set `task_category_id` to match "Clarification needed" category (query from task_categories)
- Only create task if `invoice.vendor_account_id IS NOT NULL` (vendor must be matched first)

**Human-Readable Audit Trail Descriptions**
- Add `description` TEXT column to `invoice_audit_trail` table via migration
- Create database trigger function `kit.generate_audit_description()` that fires BEFORE INSERT
- Trigger parses `action` and `changed_data` JSONB to generate readable text
- Description patterns:
  - Status change: "Status changed from 'processing' to 'validated'"
  - Vendor match: "Vendor matched: {vendor_name} (ABN: {abn})"
  - Line item rate: "Line item #{index}: rate updated from ${old} to ${new}"
  - Line item amount: "Line item #{index}: amount updated from ${old} to ${new}"
  - Line item description: "Line item #{index}: description updated"
  - General update: "{action} on {table_name}"
- Store description at INSERT time to avoid recalculating on every read

**Rate Card Validation Flow Correction**
- Invoice must have `vendor_account_id` populated (matched vendor LSP account)
- Query rate_cards using corrected WHERE clause:
  - `rate_cards.account_id = invoice.account_id` (shipper's account owns the rate card)
  - AND (`rate_cards.vendor_account_id = invoice.vendor_account_id` OR rate card linked via `vendor_relationship.vendor_account_id`)
  - AND `rate_cards.approval_status = 'approved'`
- For each invoice line item, find matching `rate_card_lane_pairs` where:
  - Route matches (origin/POL and POD/destination)
  - Invoice departure_date (from `extracted_data.route_information.departure_date` or `bol_date`) BETWEEN `lane_valid_from` AND `lane_valid_to`
- Apply precedence when multiple lanes match (already implemented in `lane-precedence.service.ts`):
  - Spot rates (`lane_type = 'spot'`) take priority over regular rates
  - Shorter validity periods preferred (more specific rates)
  - Most recent `created_at` wins on ties
- From matched lane_pair, query `rate_card_charges` by `charge_code_id` matching invoice line item
- Compare invoiced_amount vs expected_amount (charge_amount * quantity)
- If within tolerance -> validated; if discrepancy or no match -> manual_review status

## Visual Design
No visual mockups provided for this specification.

## Existing Code to Leverage

**Process Invoice Function (`/apps/web/supabase/functions/process-invoice/index.ts`)**
- Already extracts invoice_date, bol_date, booking_date in YYYY-MM-DD format
- Gemini prompt structure exists with field definitions and examples
- Vendor matching logic already populates `vendor_account_id` on invoices
- Line item charge code mapping logic exists and can be referenced

**Line Item Actions (`/apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts`)**
- `updateExtractedLineItemAction` already stores old values for audit trail
- Already queries `invoice_comments` table for task-related checks
- Already inserts into `invoice_audit_trail` with changed_data JSONB
- Permission checks and user context already established

**Invoice Task System (migration `20251125120000_add_invoice_task_system.sql`)**
- Task columns exist on `invoice_comments`: is_action_item, assignee_user_id, assignee_account_id, task_status, line_item_id
- `task_categories` table exists with default categories per account
- `ensure_default_task_categories(account_id)` function available
- RLS policies allow cross-account task visibility for assigned accounts

**Rate Validation Service (`/packages/features/team-accounts/src/server/services/rate-validation.service.ts`)**
- `validateInvoice` method orchestrates validation flow
- `matchAgainstRateCard` uses lane precedence selection
- `selectLaneByPrecedence` from `lane-precedence.service.ts` implements spot/validity/recency rules
- Existing tolerance comparison and discrepancy detection logic

**Lane Precedence Service (`/packages/features/team-accounts/src/server/services/lane-precedence.service.ts`)**
- `selectLaneByPrecedence()` filters by invoice date validity and sorts by precedence
- `compareLanesByPrecedence()` implements: spot first, shorter validity, newer created_at
- `isLaneValidForDate()` checks if invoice date falls within lane_valid_from/lane_valid_to

## Out of Scope
- Calculating due date from payment terms (e.g., "Net 30") - only extract explicit dates
- Changing the existing invoice status workflow or approval process
- UI changes to display due_date or audit descriptions (separate spec)
- Modifying vendor matching logic - assume vendor_account_id is already populated
- Creating new vendor relationships or modifying vendor_relationships table
- Adding new rate card fields or changing rate card approval workflow
- Bulk validation batch processing changes
- Email notification sending for tasks (future enhancement)
- Task escalation logic beyond basic task creation
- Modifying existing lane precedence algorithm logic
