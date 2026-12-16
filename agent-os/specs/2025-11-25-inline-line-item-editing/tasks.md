# Tasks: Inline Line Item Editing for Task Resolution

## Overview
This task list implements inline editing capability in the Extracted Line Items tab, allowing users to edit line item fields directly with visual indicators for items that have associated tasks.

---

## Task 1: Create Server Actions for Line Item Editing [COMPLETED]

### Task 1.1: Create updateExtractedLineItemAction [COMPLETED]
**File**: `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts`

- [x] Create Zod schema `UpdateLineItemSchema` for editable fields:
  - `invoiceId` (uuid)
  - `lineItemIndex` (number) - position in the extracted_data.line_items array
  - `activityCode` (string, optional)
  - `description` (string)
  - `quantity` (number)
  - `rate` (number)
  - `amount` (number)
  - `unitOfMeasurement` (string, optional)
- [x] Implement server action using `enhanceAction` pattern
- [x] Update `extracted_data` JSONB field on invoices table
- [x] Update corresponding `invoice_line_items` row if exists (triggers task auto-completion)
- [x] Add audit trail entry with `LINE_ITEM_UPDATE` action
- [x] Return updated line item data

### Task 1.2: Create getLineItemTasksAction [COMPLETED]
**File**: `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts`

- [x] Create Zod schema `GetLineItemTasksSchema`:
  - `invoiceId` (uuid)
  - `lineItemId` (uuid, optional) - for linked invoice_line_items
  - `lineItemIndex` (number, optional) - for extracted_data position matching
- [x] Query `invoice_comments` where `is_action_item = true` AND `task_status IN ('open', 'in_progress')`
- [x] Join with `task_categories` to get category name
- [x] Return minimal task data: id, content, task_status, task_category name

---

## Task 2: Create Editable Line Item Row Component [COMPLETED]

### Task 2.1: Create EditableLineItemRow component [COMPLETED]
**File**: `apps/web/app/home/[account]/invoices/[id]/_components/editable-line-item-row.tsx`

- [x] Create props interface extending `CurrencyLineItem` with:
  - `index` (number) - position in array
  - `isEditing` (boolean)
  - `onEdit` () => void
  - `onSave` (data) => Promise<void>
  - `onCancel` () => void
  - `canEdit` (boolean)
  - `taskCount` (number)
  - `currency` (string)
- [x] Implement read mode: display current values with edit button (visible on hover)
- [x] Implement edit mode:
  - Description: text input
  - Quantity: numeric input with validation (>= 0)
  - Rate: currency input with validation (>= 0)
  - Amount: auto-calculated or manual override with checkbox
  - Activity code: dropdown (fetch from activities table)
  - UOM: dropdown (fetch from units_of_measurement)
- [x] Add Save/Cancel buttons in edit mode
- [x] Handle keyboard: ESC cancels, Enter saves
- [x] Show loading state during save

### Task 2.2: Create TaskIndicatorBadge component [COMPLETED]
**File**: `apps/web/app/home/[account]/invoices/[id]/_components/task-indicator-badge.tsx`

- [x] Display badge with task count when count > 0
- [x] Use muted color scheme (e.g., orange-100/orange-600)
- [x] On click, expand to show task summaries in popover
- [x] Show task category, content preview, and status
- [x] Link to full task in conversation tab

---

## Task 3: Update ExtractedLineItems Component [COMPLETED]

### Task 3.1: Add edit mode state management [COMPLETED]
**File**: `apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx`

- [x] Add new props:
  - `invoiceId` (string)
  - `accountId` (string)
  - `canEdit` (boolean)
  - `onLineItemUpdated` (optional callback)
- [x] Add state: `editingIndex: number | null`
- [x] Add state: `lineItemTasks: Map<number, TaskSummary[]>`
- [x] Fetch tasks for all line items on mount
- [x] Replace static rows with `EditableLineItemRow` components

### Task 3.2: Implement save handler [COMPLETED]
- [x] Call `updateExtractedLineItemAction` on save
- [x] Optimistically update local state
- [x] Refresh tasks after save (to reflect auto-completion)
- [x] Show toast on success/error
- [x] Exit edit mode on success

### Task 3.3: Update parent component integration [COMPLETED]
**File**: `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx`

- [x] Pass `invoiceId`, `accountId`, `canEdit` props to ExtractedLineItems
- [x] Calculate `canEdit` based on:
  - User has `invoices.process` permission on invoice account, OR
  - User has an assigned task on this invoice
- [x] Add `onLineItemUpdated` callback to refresh invoice data

---

## Task 4: Add Activity and UOM Dropdowns Data [COMPLETED]

### Task 4.1: Create data fetching actions [COMPLETED]
**File**: `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts`

- [x] Create `getActivitiesForAccountAction`:
  - Query `activities` table filtered by account_id
  - Return id, code, name for dropdown options
- [x] Create `getUnitsOfMeasurementAction`:
  - Query `units_of_measurement` table
  - Return id, code, name for dropdown options

### Task 4.2: Add caching for dropdown data [COMPLETED]
- [x] Use React state to cache dropdown options
- [x] Pre-fetch dropdown data when component mounts
- [x] Share cached data across all editable rows

---

## Task 5: Write Tests [COMPLETED]

### Task 5.1: Unit tests for server actions [COMPLETED]
**File**: `apps/web/app/home/[account]/invoices/_lib/server/__tests__/line-item-actions.test.ts`

- [x] Test `updateExtractedLineItemAction`:
  - Updates extracted_data JSONB correctly
  - Updates invoice_line_items if linked
  - Creates audit trail entry
  - Validates input schema
  - Handles permission checks
- [x] Test `getLineItemTasksAction`:
  - Returns tasks filtered by line item
  - Returns empty array when no tasks
  - Includes task category names

### Task 5.2: Component tests for EditableLineItemRow
**File**: `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/editable-line-item-row.test.tsx`

- [ ] Test read mode displays values correctly
- [ ] Test edit button shows based on canEdit prop
- [ ] Test entering edit mode on button click
- [ ] Test cancel returns to read mode without saving
- [ ] Test save calls onSave with updated values
- [ ] Test amount auto-calculation
- [ ] Test keyboard shortcuts (ESC, Enter)

### Task 5.3: Integration tests for ExtractedLineItems
**File**: `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/extracted-line-items.test.tsx`

- [ ] Test task indicators display correctly
- [ ] Test edit mode toggles per row
- [ ] Test only one row editable at a time
- [ ] Test save updates data and exits edit mode
- [ ] Test permission-based edit button visibility

---

## Task 6: Documentation and Final Review

### Task 6.1: Update component documentation [COMPLETED]
- [x] Add JSDoc comments to new components
- [x] Document props interfaces
- [x] Add usage examples in comments

### Task 6.2: Final integration testing
- [ ] Test full flow: view line items → edit → save → verify task auto-completion
- [ ] Test with shipper account (full edit access)
- [ ] Test with LSP account (edit only assigned items)
- [ ] Test error handling (network errors, validation errors)

---

## Completion Checklist

- [x] All server actions implemented and tested
- [x] EditableLineItemRow component complete
- [x] TaskIndicatorBadge component complete
- [x] ExtractedLineItems updated with edit mode
- [x] Parent component integration complete
- [x] Unit tests for server actions passing (27 tests)
- [ ] Component/integration tests (remaining)
- [ ] Manual testing complete

---

## Implementation Summary

### Files Created
1. `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts` - Server actions for line item editing
2. `apps/web/app/home/[account]/invoices/[id]/_components/editable-line-item-row.tsx` - Editable row component
3. `apps/web/app/home/[account]/invoices/[id]/_components/task-indicator-badge.tsx` - Task badge with popover
4. `apps/web/app/home/[account]/invoices/_lib/server/__tests__/line-item-actions.test.ts` - Unit tests

### Files Modified
1. `apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx` - Added edit mode support
2. `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx` - Added permission check and props

### Key Features
- Inline editing with description, quantity, rate, and amount fields
- Auto-calculated amounts with manual override option
- Activity code and UOM dropdowns (when available)
- Task indicator badges on line items with open tasks
- Keyboard shortcuts (ESC to cancel, Enter to save)
- Permission-based edit access (process permission OR assigned task)
- Audit trail for all edits
- Integration with task auto-completion triggers
