# Raw Idea: Inline Line Item Editing for Task Resolution

Feature: Inline Line Item Editing in Extracted Line Items Tab

Context:
- We have an Invoice Verification Workflow feature that allows shippers to create tasks for LSPs/vendors to correct invoice line items
- Tasks can be linked to specific line items via `line_item_id`
- Currently LSPs see tasks in the comments tab but have to navigate separately to edit line items
- We want to add inline editing capability directly in the Extracted Line Items tab

Goal:
Add inline editing capability in the ExtractedLineItems component so that:
1. Line items with associated tasks are visually indicated (badge/highlight)
2. Users can click to edit line item fields inline
3. Editable fields: charge code (dropdown), rate/amount, quantity, description, UOM
4. Saving changes triggers the existing auto-completion triggers for linked tasks
5. Changes are logged in audit trail

User Flow:
1. LSP navigates to invoice detail page
2. Goes to "Extracted Data" tab which shows ExtractedLineItems component
3. Sees visual indicator on line items that have open tasks
4. Clicks edit icon or the line item row to enter edit mode
5. Makes changes to fields inline (charge code dropdown, rate input, etc.)
6. Clicks Save - changes are persisted
7. Auto-completion trigger resolves linked tasks automatically
8. Audit trail captures the change

Technical Context:
- ExtractedLineItems component: `apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx`
- Task auto-completion triggers already exist in migration `20251125130000_add_task_auto_completion_triggers.sql`
- Line items are in `invoice_line_items` table
- Tasks linked via `line_item_id` in `invoice_comments` table (where is_action_item = true)

Permissions:
- Shippers can always edit their invoice line items
- LSPs can edit if they have assigned tasks on the invoice (already have visibility via RLS)

Option B was chosen: Inline editing directly in ExtractedLineItems component with visual indicators for line items that have associated tasks.
