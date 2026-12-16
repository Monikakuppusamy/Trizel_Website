---
phase: 01-shipment-list-core-crud
plan: 06
type: execute
wave: 2
depends_on:
  - 05-PLAN
files_modified:
  - apps/web/app/home/[account]/shipments/_components/create-shipment-dialog.tsx
  - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx
autonomous: false
requirements:
  - CORE-04  # Create shipment
  - CORE-05  # Edit shipment fields
  - CORE-06  # Duplicate PO validation (BR-11)
  - CORE-07  # Future order date validation (BR-01)

must_haves:
  truths:
    - User sees a "Create Shipment" button on the shipment list page
    - Clicking the button opens a dialog with fields: PO Number, Order Placement Date, Destination, Notes
    - Submitting the form with valid data creates the shipment and refreshes the list
    - Submitting a duplicate PO number surfaces an inline error message below the PO Number field
    - Submitting a future order placement date surfaces an inline error message below the date field
    - Form shows loading state during submission and prevents double-submit
    - After successful creation, dialog closes, list refreshes, and a success toast appears
  artifacts:
    - apps/web/app/home/[account]/shipments/_components/create-shipment-dialog.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx (modified)
  key_links:
    - create-shipment-dialog.tsx calls createShipmentAction from Plan 05
    - shipment-dashboard.tsx renders the Create Shipment button and the dialog
    - On successful creation, ShipmentDashboard re-fetches data via fetchShipmentsAction
---

<objective>
Build the create shipment form UI with inline validation error display, and wire it into the shipment dashboard.

Purpose: This plan completes the remaining UI gap (SC-4, SC-5 from ROADMAP.md) — users can create a shipment from the list page with business rule validation surfaced as inline form errors.
Output: A dialog-based create shipment form with inline error display for duplicate PO and future date violations.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/ROADMAP.md
@.planning/phases/01-shipment-list-core-crud/01-CONTEXT.md
@.planning/phases/01-shipment-list-core-crud/01-VERIFICATION.md

<interfaces>
<!-- From Plan 05: apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts -->
export const createShipmentAction: (data: {
  accountId: string;
  poNumber: string;
  orderPlacementDate: string;
  destinationLocation?: string;
  notes?: string;
}) => Promise<{ id: string; po_number: string }>;
// Throws Error with descriptive message on:
//   - "PO number already exists for this account" (BR-11 duplicate PO)
//   - "Order placement date cannot be in the future" (BR-01 future date)
//   - "Account not found or access denied" (auth/access failure)

export const fetchShipmentsAction: (data: {
  accountId: string;
  tab: string;
  search: string;
  page: number;
  pageSize: number;
  // ...filters
}) => Promise<ShipmentListData>;

<!-- From existing shipment-dashboard.tsx -->
// ShipmentDashboard props:
interface ShipmentDashboardProps {
  accountId: string;
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  initialData: ShipmentListData;
}
// ShipmentDashboard has fetchData callback that refreshes the list

<!-- UI patterns used in this codebase (from rate-card-creation-form.tsx): -->
// react-hook-form + zodResolver
// @kit/ui/form (Form, FormControl, FormField, FormItem, FormLabel, FormMessage)
// @kit/ui/dialog (Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription)
// @kit/ui/input
// @kit/ui/textarea
// @kit/ui/button
// @kit/ui/sonner (toast)
// useTransition for async submissions
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create the create-shipment-dialog component</name>
  <files>apps/web/app/home/[account]/shipments/_components/create-shipment-dialog.tsx</files>
  <action>
Create `apps/web/app/home/[account]/shipments/_components/create-shipment-dialog.tsx`.

This is a dialog-based form that uses react-hook-form with Zod validation. Business rule errors from the server (duplicate PO, future date) are caught and displayed as inline form errors.

```tsx
'use client';

import { useState, useTransition } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';

import { createShipmentAction } from '../_lib/server/shipment-actions';

// ----------------------------------------------------------------
// Zod schema for client-side validation
// ----------------------------------------------------------------

const CreateShipmentFormSchema = z.object({
  poNumber: z
    .string()
    .min(1, 'PO number is required')
    .max(50, 'PO number must be 50 characters or less'),
  orderPlacementDate: z
    .string()
    .min(1, 'Order placement date is required'),
  destinationLocation: z.string().max(255).optional(),
  notes: z.string().optional(),
});

type CreateShipmentFormValues = z.infer<typeof CreateShipmentFormSchema>;

// ----------------------------------------------------------------
// Component
// ----------------------------------------------------------------

interface CreateShipmentDialogProps {
  accountId: string;
  onCreated: () => void; // Callback to refresh the shipment list
}

export function CreateShipmentDialog({ accountId, onCreated }: CreateShipmentDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const form = useForm<CreateShipmentFormValues>({
    resolver: zodResolver(CreateShipmentFormSchema),
    defaultValues: {
      poNumber: '',
      orderPlacementDate: '',
      destinationLocation: '',
      notes: '',
    },
  });

  const onSubmit = (values: CreateShipmentFormValues) => {
    startTransition(async () => {
      try {
        const result = await createShipmentAction({
          accountId,
          poNumber: values.poNumber,
          orderPlacementDate: values.orderPlacementDate,
          destinationLocation: values.destinationLocation || undefined,
          notes: values.notes || undefined,
        });

        toast.success(`Shipment ${result.po_number} created successfully`);
        form.reset();
        setOpen(false);
        onCreated();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to create shipment';

        // Route business rule errors to the correct form field for inline display
        if (message.toLowerCase().includes('po number') && message.toLowerCase().includes('already exists')) {
          // BR-11: Duplicate PO — show on poNumber field
          form.setError('poNumber', { message });
        } else if (message.toLowerCase().includes('order placement date') && message.toLowerCase().includes('future')) {
          // BR-01: Future date — show on orderPlacementDate field
          form.setError('orderPlacementDate', { message });
        } else {
          // Generic error — show as toast
          toast.error(message);
        }
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" data-test="create-shipment-button">
          <Plus className="mr-2 h-4 w-4" />
          Create Shipment
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Create Shipment</DialogTitle>
          <DialogDescription>
            Enter the shipment details. PO number and order placement date are required.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="poNumber"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>PO Number *</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. PO-2026-001"
                      {...field}
                      disabled={isPending}
                      data-test="create-shipment-po-number"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="orderPlacementDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Order Placement Date *</FormLabel>
                  <FormControl>
                    <Input
                      type="date"
                      {...field}
                      disabled={isPending}
                      data-test="create-shipment-order-date"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="destinationLocation"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Destination</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. Melbourne DC"
                      {...field}
                      disabled={isPending}
                      data-test="create-shipment-destination"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Optional notes..."
                      rows={3}
                      {...field}
                      disabled={isPending}
                      data-test="create-shipment-notes"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                data-test="create-shipment-submit"
              >
                {isPending ? 'Creating...' : 'Create Shipment'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
```

Key design decisions:
- Dialog pattern (not full page) — lightweight create flow, consistent with existing codebase dialogs
- `form.setError('fieldName', { message })` routes server validation errors to inline display via `<FormMessage />`
- Error routing uses string matching on the error message to determine which field to attach the error to
- `useTransition` for non-blocking submission with loading state
- `onCreated` callback lets the parent (ShipmentDashboard) refresh the list after creation
- All interactive elements have `data-test` attributes for E2E testing
- Date input uses native `type="date"` (simple, works cross-browser, avoids extra calendar dependency)
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "create-shipment-dialog|error TS" | head -20</automated>
  </verify>
  <done>
    - create-shipment-dialog.tsx exists with form, dialog, and inline error display
    - Calls createShipmentAction on submit
    - Routes "already exists" errors to poNumber field inline
    - Routes "future" date errors to orderPlacementDate field inline
    - Shows loading state during submission
    - TypeScript compiles without errors
  </done>
</task>

<task type="auto">
  <name>Task 2: Wire create button and dialog into ShipmentDashboard</name>
  <files>apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx</files>
  <action>
Modify `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx` to add the Create Shipment button and dialog.

**Changes required:**

1. Add import at the top (after existing component imports):
```typescript
import { CreateShipmentDialog } from './create-shipment-dialog';
```

2. Add a `handleShipmentCreated` callback inside the component body (after `handleRowClick`):
```typescript
const handleShipmentCreated = useCallback(() => {
  // Refresh the list to show the newly created shipment
  fetchData({ tab: activeTab, search, page: 1, filterState: filters });
}, [activeTab, search, filters, fetchData]);
```

3. In the JSX, add the Create Shipment button next to the Export button. Find this block:
```tsx
<div className="flex items-center justify-between">
  <ShipmentPhaseTabs activeTab={activeTab} onTabChange={handleTabChange} />
  <Button
    variant="outline"
    size="sm"
    disabled
    title="Export coming in Phase 5"
    data-test="export-button"
  >
```

Replace it with:
```tsx
<div className="flex items-center justify-between">
  <ShipmentPhaseTabs activeTab={activeTab} onTabChange={handleTabChange} />
  <div className="flex items-center gap-2">
    <CreateShipmentDialog
      accountId={accountId}
      onCreated={handleShipmentCreated}
    />
    <Button
      variant="outline"
      size="sm"
      disabled
      title="Export coming in Phase 5"
      data-test="export-button"
    >
```

And close the wrapping div after the Export button's closing tag:
```tsx
    </Button>
  </div>
</div>
```

This places the "Create Shipment" primary action button to the LEFT of the Export button, making it the primary action in the controls row.
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipment-dashboard|error TS" | head -20</automated>
  </verify>
  <done>
    - ShipmentDashboard renders CreateShipmentDialog with accountId and onCreated callback
    - Create Shipment button visible in the controls row next to Export
    - handleShipmentCreated refreshes the list via fetchData
    - TypeScript compiles without errors
  </done>
</task>

<task type="checkpoint:human-verify">
  <name>Task 3: Verify create shipment flow with business rule validation</name>
  <files></files>
  <action>
Start the dev server with `pnpm --filter web dev` and navigate to `/home/[your-account]/shipments`.

Verify the following:

**Create Shipment Button:**
- [ ] "Create Shipment" button visible in the controls row (next to Export)
- [ ] Clicking the button opens a dialog form

**Create Form:**
- [ ] Dialog has fields: PO Number (required), Order Placement Date (required), Destination, Notes
- [ ] Submit button says "Create Shipment"
- [ ] Cancel button closes the dialog

**Happy Path:**
- [ ] Fill in PO number (e.g. "TEST-001"), order date (today or past), destination (optional)
- [ ] Click "Create Shipment"
- [ ] Button shows "Creating..." loading state
- [ ] On success: dialog closes, success toast appears, list refreshes to show the new shipment

**Business Rule: Duplicate PO (BR-11 / CORE-06):**
- [ ] Try creating another shipment with the same PO number (e.g. "TEST-001")
- [ ] Error appears INLINE below the PO Number field: "PO number already exists"
- [ ] Dialog stays open (does not close on error)

**Business Rule: Future Date (BR-01 / CORE-07):**
- [ ] Enter a date in the future (e.g. tomorrow)
- [ ] Error appears INLINE below the Order Placement Date field: "cannot be in the future"
- [ ] Dialog stays open (does not close on error)

**Client-side Validation:**
- [ ] Submit with empty PO number — inline error "PO number is required"
- [ ] Submit with empty date — inline error "Order placement date is required"
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep "error TS" | wc -l</automated>
  </verify>
  <done>
    - All checklist items confirmed by user
    - Zero TypeScript errors confirmed
    - CORE-04 (create shipment) verified
    - CORE-05 (edit shipment — update action exists, UI deferred to Phase 2 detail page)
    - CORE-06 (duplicate PO inline error) verified
    - CORE-07 (future date inline error) verified
    - Phase 1 success criteria SC-4 and SC-5 from ROADMAP.md are now satisfied
  </done>
</task>

</tasks>

<verification>
1. `pnpm --filter web typecheck` — zero errors
2. Human checkpoint confirms:
   - Create button visible on shipment list page
   - Create form opens, accepts input, creates shipment
   - Duplicate PO shows inline error on PO field
   - Future date shows inline error on date field
3. After creation, shipment appears in the list
</verification>

<success_criteria>
- "Create Shipment" button visible on shipment list page (CORE-04)
- Form creates shipment with PO number, order date, destination, notes
- Duplicate PO inline error blocks creation (CORE-06 / SC-5)
- Future date inline error blocks creation (CORE-07 / SC-5)
- Successful creation refreshes the list and shows toast
- All 5 ROADMAP Phase 1 success criteria (SC-1 through SC-5) are now satisfied
</success_criteria>

<output>
After completion, create `.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-06-SUMMARY.md` with:
- Files created/modified
- Human verification outcome (pass/fail each item)
- Business rule validation confirmed (BR-01 future date, BR-11 duplicate PO)
- Final TypeScript error count
</output>
