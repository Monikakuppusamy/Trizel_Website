# Specification: Inline Line Item Editing for Task Resolution

## Goal
Enable LSPs and shippers to edit invoice line item fields directly within the Extracted Line Items tab, with visual indicators for line items with associated tasks, and automatic task resolution when edits address the task requirements.

## User Stories
- As an LSP user, I want to see which line items have tasks assigned to me so that I can quickly identify and address issues
- As an LSP user, I want to edit line item fields inline so that I can correct invoice discrepancies without navigating away from the invoice detail page

## Specific Requirements

**Task Indicator Display**
- Show badge/icon on rows that have open or in-progress tasks (filter by `is_action_item = true` AND `task_status IN ('open', 'in_progress')`)
- Badge should show count of open tasks for that line item
- Clicking the badge should expand to show task summary (category, content, assignee)
- Use muted visual indicator (not disruptive to table scanning)

**Inline Edit Mode Activation**
- Add edit icon button on each row (visible on hover or always visible depending on permissions)
- Row enters edit mode when edit button clicked
- Only one row editable at a time (clicking edit on another row saves/cancels current)
- Show Save/Cancel buttons when in edit mode
- ESC key cancels edit, Enter key saves (when focus in text field)

**Editable Fields**
- Activity/charge code: dropdown populated from `activities` table filtered by account
- Description: text input
- Quantity: numeric input with validation
- Rate: currency input with validation
- Amount: auto-calculated from quantity * rate OR manual override
- Unit of measurement: dropdown from `units_of_measurement` table
- Tax info fields remain read-only (out of scope for this feature)

**Data Persistence**
- Create `updateExtractedLineItemAction` server action using `enhanceAction` pattern
- Update the `extracted_data` JSONB field on the invoice (line_items array)
- Also update `invoice_line_items` table if the line item exists there
- Log changes to `invoice_audit_trail` table with `LINE_ITEM_UPDATE` action
- Return updated line item data to refresh UI

**Permission Model**
- Shippers (invoice owner account): always can edit their invoice line items
- LSPs/Vendors: can edit if they have an assigned task on the invoice (use existing RLS visibility)
- Check `invoices.process` permission OR task assignment for edit capability
- Hide edit buttons for users without edit permissions

**Task Auto-Completion Integration**
- Updates to `invoice_line_items` table trigger existing `auto_complete_tasks_on_line_item_update` trigger
- Trigger auto-completes tasks when: charge code changes (for "Incorrect charge code" tasks) OR amount changes (for "Wrong amount" tasks)
- System comment added automatically documenting auto-completion
- Audit trail entry added by trigger

**Fetch Tasks for Line Items**
- Create `getLineItemTasksAction` to fetch open tasks for a specific line item
- Query `invoice_comments` where `line_item_id = :id` AND `is_action_item = true` AND `task_status IN ('open', 'in_progress')`
- Include task category name via join with `task_categories` table
- Return minimal task data: id, content, task_status, task_category name

## Existing Code to Leverage

**ExtractedLineItems Component**
- Located at `apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx`
- Currently read-only table using shadcn Table components
- Extend with edit mode state management and inline form fields
- Reuse existing `formatCurrency`, `getTaxBadge`, `getCurrencyBadge` helpers

**CurrencyLineItem Schema**
- Located at `apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts`
- Use `CurrencyLineItemSchema` for validation of edited fields
- Create subset schema for editable fields only

**Server Action Pattern**
- Follow pattern from `apps/web/app/home/[account]/invoices/_lib/server/validation-actions.ts`
- Use `enhanceAction` wrapper with Zod schema validation
- Use `getSupabaseServerClient()` for database operations

**Task Auto-Completion Triggers**
- Already exist in `migrations/20251125130000_add_task_auto_completion_triggers.sql`
- Trigger `auto_complete_tasks_on_line_item_update` fires on `invoice_line_items` UPDATE
- Auto-completes "Incorrect charge code" and "Wrong amount" category tasks

**InvoiceTask Type**
- Located at `apps/web/app/home/[account]/invoices/_lib/types.ts`
- Use existing `InvoiceTask` interface for task data typing

## Out of Scope
- Bulk editing multiple line items at once
- Adding or deleting line items (only editing existing)
- Editing tax_info fields (tax_rate, tax_category, gst_amount)
- Editing multi-currency fields (exchange_rate, converted_amount)
- Drag-and-drop reordering of line items
- Version history or undo functionality for line item edits
- Real-time collaborative editing (optimistic updates only)
- Mobile-specific inline editing UI
- Custom charge code creation from the inline editor
- Task creation from the inline editor (tasks created separately)
