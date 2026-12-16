# Phase 50: Editable Invoice Detail Fields - Pattern Map

**Mapped:** 2026-05-15
**Files analyzed:** 22 (15 to create, 7 to modify, 1 to delete)
**Analogs found:** 22 / 22

## File Classification

| New/Modified File | Action | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|--------|------|-----------|----------------|---------------|
| `apps/web/supabase/schemas/52-inaudit-core-fixed.sql` | MODIFY | schema | DDL | self (existing `invoice_audit_trail` table) | exact (self) |
| `apps/web/supabase/migrations/<ts>_add_is_user_correction_to_audit_trail.sql` | CREATE | migration | DDL | `apps/web/supabase/migrations/20260504020850_seed_purchase_orders_view_for_shipper_customer_roles.sql` | role-match |
| `apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts` | CREATE | schema (zod) | validation | `apps/web/app/home/[account]/invoices/_lib/schemas/extraction-confirmation.schema.ts` | exact |
| `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` | CREATE | server action | write | `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts` | exact |
| `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit.service.ts` | CREATE | service | write | `packages/features/team-accounts/src/server/services/account-per-seat-billing.service.ts` | role-match |
| `apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts` | CREATE | utility | read | `apps/web/app/home/[account]/invoices/_lib/server/check-invoice-status.ts` | exact |
| `apps/web/app/home/[account]/invoices/_lib/server/audit-trail-helpers.ts` | CREATE | utility | both | `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts` (audit insert block) | role-match |
| `apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx` | CREATE | UI (generic wrapper) | both | `apps/web/app/home/[account]/invoices/[id]/_components/editable-line-item-row.tsx` | exact |
| `apps/web/app/home/[account]/invoices/[id]/_components/corrected-field-badge.tsx` | CREATE | UI (badge+tooltip) | read | `apps/web/app/home/[account]/invoices/[id]/_components/pin-help-tooltip.tsx` | exact |
| `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx` | MODIFY | UI client | both | self (inject edit wrappers/badges) | exact (self) |
| `apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx` | MODIFY | UI | both | self (already has edit; extend with add/delete) | exact (self) |
| `apps/web/app/home/[account]/invoices/[id]/_components/editable-line-item-row.tsx` | MODIFY | UI | both | self (extend to "new row" + delete) | exact (self) |
| `apps/web/app/home/[account]/invoices/[id]/_components/currency-info-card.tsx` | MODIFY | UI | both | wrap in `editable-section-wrapper` | role-match |
| `apps/web/app/home/[account]/invoices/[id]/_components/container-details-grid.tsx` | MODIFY | UI | both | wrap in `editable-section-wrapper` | role-match |
| `apps/web/app/home/[account]/invoices/[id]/_components/exchange-rate-summary.tsx` | MODIFY | UI | both | wrap in `editable-section-wrapper` | role-match |
| `apps/web/app/home/[account]/invoices/[id]/_components/route-timeline-card.tsx` | MODIFY | UI | both | wrap in `editable-section-wrapper` | role-match |
| `apps/web/app/home/[account]/invoices/[id]/_components/voyage-details-card.tsx` | MODIFY | UI | both | wrap in `editable-section-wrapper` | role-match |
| `apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx` | MODIFY | UI | both | wrap in `editable-section-wrapper` | role-match |
| `apps/web/app/home/[account]/invoices/[id]/_components/tax-summary-card.tsx` | MODIFY | UI | both | wrap in `editable-section-wrapper` | role-match |
| `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-edit-actions.test.ts` | CREATE | test | n/a | `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-detail-integration.test.tsx` | role-match |
| `apps/web/app/api/invoices/[invoiceId]/route.ts` | DELETE | route handler | n/a | (legacy — superseded) | n/a |
| `apps/web/app/home/[account]/invoices/[id]/edit/page.tsx` + `edit/_components/invoice-edit-form.tsx` | DELETE | UI | n/a | (legacy — superseded by inline edits) | n/a |

---

## Pattern Assignments

### 1. `apps/web/supabase/schemas/52-inaudit-core-fixed.sql` (MODIFY)

**Analog:** self — existing `invoice_audit_trail` definition at lines 305-314.

**Existing definition** (lines 305-314):
```sql
create table if not exists public.invoice_audit_trail (
    id uuid default extensions.uuid_generate_v4() primary key,
    invoice_id uuid references public.invoices(id) on delete cascade not null,
    table_name varchar(255) not null,
    record_id varchar(50) not null,
    action varchar(10) not null, -- INSERT, UPDATE, DELETE
    changed_data jsonb,
    timestamp timestamptz default current_timestamp not null,
    user_id uuid references auth.users on delete set null
);
```

**Add column** (after `user_id` line, before closing `)`):
```sql
    is_user_correction boolean default false not null
```

**Note:** Per `apps/web/supabase/AGENTS.md`, schemas in `schemas/` are the source of truth. Edit the schema file, then create the migration via `pnpm --filter web supabase migration new add_is_user_correction_to_audit_trail`. The schema file under `50-inaudit-core.sql` (alternate copy lines 286-297) should also be updated to keep both files consistent.

---

### 2. `apps/web/supabase/migrations/<timestamp>_add_is_user_correction_to_audit_trail.sql` (CREATE)

**Analog:** `apps/web/supabase/migrations/20260504020850_seed_purchase_orders_view_for_shipper_customer_roles.sql`

**Header comment pattern** (lines 1-10):
```sql
-- =====================================================
-- Phase 50 — Add is_user_correction column to invoice_audit_trail
--
-- Distinguishes user-originated corrections (inline edits via the
-- invoice detail page) from system-driven updates (validation,
-- approval, status changes). Used to render the "corrected" badge
-- per field on the invoice detail view.
-- =====================================================
```

**Migration body** (project pattern — additive, idempotent, default-safe):
```sql
ALTER TABLE public.invoice_audit_trail
  ADD COLUMN IF NOT EXISTS is_user_correction boolean DEFAULT false NOT NULL;

CREATE INDEX IF NOT EXISTS idx_invoice_audit_trail_user_correction
  ON public.invoice_audit_trail(invoice_id, is_user_correction)
  WHERE is_user_correction = true;
```

**Workflow (per CLAUDE.md):**
1. Ask user to run `pnpm --filter web supabase migration new add_is_user_correction_to_audit_trail`
2. Write SQL to created file
3. Ask user to run `pnpm --filter web supabase db push`
4. Ask user to run `pnpm supabase:web:typegen`

**Critical:** never run `pnpm supabase:web:reset` or any reset command (destroys data).

---

### 3. `apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts` (CREATE)

**Analog:** `apps/web/app/home/[account]/invoices/_lib/schemas/extraction-confirmation.schema.ts` (file convention)
**Inline-Zod precedent:** `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts` lines 12-22

**Per-section schema pattern** (extracted from line-item-actions.ts):
```typescript
import { z } from 'zod';

export const UpdateInvoiceHeaderSchema = z.object({
  invoiceId: z.string().uuid(),
  accountSlug: z.string().min(1),
  invoiceNumber: z.string().min(1).max(120).optional(),
  invoiceDate: z.string().min(1).optional(),
  dueDate: z.string().min(1).optional(),
  vendorName: z.string().min(1).max(255).optional(),
  totalAmount: z.number().min(0).optional(),
  currency: z.string().length(3).optional(),
});

export const UpdateInvoiceLineItemSchema = z.object({
  invoiceId: z.string().uuid(),
  accountSlug: z.string().min(1),
  lineItemIndex: z.number().int().min(0),
  description: z.string().min(1).max(500),
  quantity: z.number().min(0),
  rate: z.number().min(0),
  amount: z.number().min(0),
  activityCode: z.string().nullable().optional(),
  unitOfMeasurement: z.string().nullable().optional(),
});

// One schema per section — voyage, container grid, exchange rate, route timeline, etc.
// Pattern: every schema includes invoiceId + accountSlug as first two fields.
```

---

### 4. `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` (CREATE)

**Analog:** `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts`

**Imports + action skeleton** (line-item-actions.ts lines 1-7, 45-67):
```typescript
'use server';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';

import { UpdateInvoiceHeaderSchema } from '../schemas/invoice-edit.schema';
import { createInvoiceEditService } from './invoice-edit.service';

export const updateInvoiceHeaderAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // 1. Status gate (see check-invoice-editable.ts)
    // 2. Permission gate (invoices.process) — reuse pattern from line-item-actions.ts:62-78
    // 3. Diff old/new
    // 4. Update invoice
    // 5. Insert audit trail rows with is_user_correction=true
    // 6. Re-run validation (sync)
    // 7. Conditional rate-card rematch (if vendor_name changed)
    // 8. Revalidate path
  },
  { auth: true, schema: UpdateInvoiceHeaderSchema },
);
```

**Permission-check pattern (copy from line-item-actions.ts lines 62-80):**
```typescript
const { data: hasProcessPermission } = await client.rpc('has_permission', {
  user_id: user.id,
  account_id: invoice.account_id,
  permission_name: 'invoices.process',
});

if (!hasProcessPermission) {
  throw new Error('You do not have permission to edit this invoice');
}
```

**Diff + audit-trail pattern (copy from line-item-actions.ts lines 180-256):**
```typescript
const changedFields: Array<{
  field: string;
  oldValue: unknown;
  newValue: unknown;
}> = [];

if (oldInvoice.invoice_number !== data.invoiceNumber) {
  changedFields.push({
    field: 'invoice_number',
    oldValue: oldInvoice.invoice_number,
    newValue: data.invoiceNumber,
  });
}
// ... one per field ...

// Per-field audit row (one row per changed field) — new pattern for Phase 50:
for (const change of changedFields) {
  await client.from('invoice_audit_trail').insert({
    invoice_id: data.invoiceId,
    table_name: 'invoices',
    record_id: data.invoiceId,
    action: 'UPDATE',
    changed_data: {
      field: change.field,
      old_value: change.oldValue,
      new_value: change.newValue,
    },
    user_id: user.id,
    is_user_correction: true, // <-- NEW: distinguishes UI corrections from system updates
  });
}
```

**Note on existing audit pattern:** `line-item-actions.ts` lines 230-256 uses an `{old: {...}, new: {...}}` shape with one row per save. Phase 50 D-05 says "one row per changed field" with `{field, old_value, new_value}` — confirm at planning kickoff whether to migrate the line-item action to match, or keep both shapes co-existing.

**Revalidation pattern (line-item-actions.ts:306):**
```typescript
revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
```

---

### 5. `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit.service.ts` (CREATE)

**Analog:** `packages/features/team-accounts/src/server/services/account-per-seat-billing.service.ts` (service-layer skeleton with logger)

**Service factory + class pattern** (account-per-seat-billing.service.ts lines 8-31):
```typescript
import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

export function createInvoiceEditService(client: SupabaseClient<Database>) {
  return new InvoiceEditService(client);
}

class InvoiceEditService {
  private readonly namespace = 'invoices.edit';

  constructor(private readonly client: SupabaseClient<Database>) {}

  async updateHeader(invoiceId: string, accountId: string, data: HeaderUpdateInput, userId: string) {
    const logger = await getLogger();
    const ctx = { invoiceId, userId, name: this.namespace };

    logger.info(ctx, 'Updating invoice header');
    // ...
  }
}
```

**Logger usage (lines 50-71 of analog):**
```typescript
logger.info(ctx, `Operation started for invoice ${invoiceId}...`);
// ...
logger.error({ ...ctx, error }, `Operation failed for invoice ${invoiceId}`);
```

---

### 6. `apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts` (CREATE)

**Analog:** `apps/web/app/home/[account]/invoices/_lib/server/check-invoice-status.ts` (exact role match — read-only status checker)

**Function signature + return shape pattern (check-invoice-status.ts lines 1-15):**
```typescript
'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

export interface InvoiceEditableCheck {
  isEditable: boolean;
  invoiceStatus: string;
  reason?: string;
}

const TERMINAL_STATUSES = ['approved', 'paid', 'disputed', 'processing'] as const;
const EDITABLE_STATUSES = ['received', 'validated', 'discrepancy_found'] as const;

export async function checkInvoiceEditable(invoiceId: string): Promise<InvoiceEditableCheck> {
  const client = getSupabaseServerClient();

  const { data: invoice, error } = await client
    .from('invoices')
    .select('id, status, account_id')
    .eq('id', invoiceId)
    .single();

  if (error || !invoice) {
    return { isEditable: false, invoiceStatus: 'unknown', reason: 'Invoice not found' };
  }

  if (TERMINAL_STATUSES.includes(invoice.status as typeof TERMINAL_STATUSES[number])) {
    return {
      isEditable: false,
      invoiceStatus: invoice.status,
      reason: `Invoice is ${invoice.status} and cannot be edited`,
    };
  }

  return { isEditable: true, invoiceStatus: invoice.status };
}
```

**Source-of-truth for status enum:** `apps/web/supabase/schemas/50-inaudit-core.sql` line 12:
```sql
create type public.invoice_status as enum ('received', 'processing', 'validated', 'discrepancy_found', 'approved', 'disputed', 'paid');
```
Note: there is **no `rejected` status** in the enum — CONTEXT.md open question #2 maps the "rejected" mention to `disputed`. Confirm at planning kickoff.

---

### 7. `apps/web/app/home/[account]/invoices/_lib/server/audit-trail-helpers.ts` (CREATE)

**Analog:** `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts` lines 180-256 (inline diff + insert)

**Reusable helper pattern (extracted from analog):**
```typescript
import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '@kit/supabase/database';

export interface FieldChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

/**
 * Compute changed fields between two objects (shallow diff).
 * Use this before writing audit trail rows so we only log actual changes.
 */
export function diffFields<T extends Record<string, unknown>>(
  oldObj: T,
  newObj: Partial<T>,
  fields: Array<keyof T>,
): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const field of fields) {
    if (newObj[field] !== undefined && oldObj[field] !== newObj[field]) {
      changes.push({
        field: String(field),
        oldValue: oldObj[field],
        newValue: newObj[field],
      });
    }
  }
  return changes;
}

/**
 * Write one audit_trail row per changed field, marking is_user_correction=true.
 */
export async function writeUserCorrectionAudit(
  client: SupabaseClient<Database>,
  params: {
    invoiceId: string;
    tableName: string;
    recordId: string;
    userId: string;
    changes: FieldChange[];
  },
) {
  if (params.changes.length === 0) return;

  const rows = params.changes.map((c) => ({
    invoice_id: params.invoiceId,
    table_name: params.tableName,
    record_id: params.recordId,
    action: 'UPDATE',
    changed_data: { field: c.field, old_value: c.oldValue, new_value: c.newValue },
    user_id: params.userId,
    is_user_correction: true,
  }));

  await client.from('invoice_audit_trail').insert(rows);
}
```

**Read-side helper — derive "corrected" fields per invoice** (no analog — new pattern):
```typescript
/**
 * Returns a map of fieldName -> latest correction (user, timestamp) for a given invoice.
 * Used by corrected-field-badge.tsx to know which fields are corrected.
 */
export async function getCorrectedFieldsForInvoice(
  client: SupabaseClient<Database>,
  invoiceId: string,
): Promise<Map<string, { userName: string | null; timestamp: string }>> {
  const { data } = await client
    .from('invoice_audit_trail')
    .select('changed_data, timestamp, user_id, user:user_id(email, raw_user_meta_data)')
    .eq('invoice_id', invoiceId)
    .eq('is_user_correction', true)
    .order('timestamp', { ascending: false });

  const map = new Map();
  for (const row of data || []) {
    const field = (row.changed_data as { field?: string })?.field;
    if (field && !map.has(field)) {
      map.set(field, {
        userName: (row.user as { email?: string } | null)?.email ?? null,
        timestamp: row.timestamp,
      });
    }
  }
  return map;
}
```

---

### 8. `apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx` (CREATE)

**Analog:** `apps/web/app/home/[account]/invoices/[id]/_components/editable-line-item-row.tsx` — generalize the row-level edit/cancel/save pattern to section level

**Edit-mode state pattern (editable-line-item-row.tsx lines 92-128):**
```typescript
'use client';

import { useState, useEffect, useCallback } from 'react';
import { Button } from '@kit/ui/button';
import { Spinner } from '@kit/ui/spinner';
import { Pencil, Check, X } from 'lucide-react';

interface EditableSectionWrapperProps<T> {
  initialValues: T;
  canEdit: boolean;
  onSave: (data: T) => Promise<void>;
  renderRead: (values: T) => React.ReactNode;
  renderEdit: (
    values: T,
    setValues: (updater: (prev: T) => T) => void,
  ) => React.ReactNode;
  title?: string;
}

export function EditableSectionWrapper<T>({
  initialValues,
  canEdit,
  onSave,
  renderRead,
  renderEdit,
  title,
}: EditableSectionWrapperProps<T>) {
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editValues, setEditValues] = useState<T>(initialValues);

  useEffect(() => {
    if (isEditing) setEditValues(initialValues);
  }, [isEditing, initialValues]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave(editValues);
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setEditValues(initialValues);
    setIsEditing(false);
  };

  // Keyboard-shortcut pattern (editable-line-item-row.tsx lines 129-139):
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') handleCancel();
    if (e.key === 'Enter' && !e.shiftKey && (e.metaKey || e.ctrlKey)) handleSave();
  }, []);

  // ... render: read mode shows Pencil button on hover; edit mode shows X + Check buttons
}
```

**Button-bar pattern (editable-line-item-row.tsx lines 195-206 and 314-339):**
```tsx
{/* Read mode — pencil on hover */}
{canEdit && (
  <Button
    variant="ghost"
    size="icon"
    className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
    onClick={() => setIsEditing(true)}
  >
    <Pencil className="h-4 w-4" />
  </Button>
)}

{/* Edit mode — cancel + save */}
<div className="flex items-center gap-1 justify-end">
  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleCancel} disabled={isSaving}>
    <X className="h-4 w-4" />
  </Button>
  <Button variant="default" size="icon" className="h-8 w-8" onClick={handleSave} disabled={isSaving}>
    {isSaving ? <Spinner className="h-4 w-4" /> : <Check className="h-4 w-4" />}
  </Button>
</div>
```

---

### 9. `apps/web/app/home/[account]/invoices/[id]/_components/corrected-field-badge.tsx` (CREATE)

**Analog:** `apps/web/app/home/[account]/invoices/[id]/_components/pin-help-tooltip.tsx` (icon + Tooltip + hover content — exact role match)

**Full pattern (pin-help-tooltip.tsx lines 1-26):**
```tsx
'use client';

import { Pencil } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { formatDistanceToNow } from 'date-fns';

interface CorrectedFieldBadgeProps {
  userName: string | null;
  timestamp: string;
}

/**
 * Small pencil icon shown next to fields that were corrected by a user.
 * Hover reveals "corrected by {user} on {date}".
 */
export function CorrectedFieldBadge({ userName, timestamp }: CorrectedFieldBadgeProps) {
  const dateLabel = formatDistanceToNow(new Date(timestamp), { addSuffix: true });

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Pencil
            className="h-3 w-3 text-amber-600 dark:text-amber-400 cursor-help inline-block ml-1"
            data-test="corrected-field-badge"
          />
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <p className="text-xs">
            Corrected by <strong>{userName ?? 'unknown'}</strong> {dateLabel}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
```

**Composition pattern (used inside detail components):**
```tsx
<span className="flex items-center">
  {invoiceNumber}
  {correctedFields.has('invoice_number') && (
    <CorrectedFieldBadge
      userName={correctedFields.get('invoice_number')!.userName}
      timestamp={correctedFields.get('invoice_number')!.timestamp}
    />
  )}
</span>
```

---

### 10. Per-section MODIFIED detail components

For each of: `currency-info-card.tsx`, `container-details-grid.tsx`, `exchange-rate-summary.tsx`, `route-timeline-card.tsx`, `voyage-details-card.tsx`, `multi-currency-line-items.tsx`, `tax-summary-card.tsx`

**Wrap with `EditableSectionWrapper` and pass section-specific renderEdit:**

Each becomes:
```tsx
<EditableSectionWrapper
  initialValues={{ currency, totalAmount }}
  canEdit={canEdit}
  onSave={async (values) => {
    await updateInvoiceCurrencyAction({
      invoiceId,
      accountSlug,
      currency: values.currency,
      totalAmount: values.totalAmount,
    });
  }}
  renderRead={(values) => (/* existing read JSX */)}
  renderEdit={(values, setValues) => (
    <>
      <Input
        value={values.currency}
        onChange={(e) => setValues((p) => ({ ...p, currency: e.target.value }))}
      />
      {/* ... other fields ... */}
    </>
  )}
/>
```

**Where to inject corrected-field badges (per CONTEXT.md decision D-09):**
Inside each renderRead, look up `correctedFields.get(fieldName)` and render `<CorrectedFieldBadge>` inline next to the field value.

---

### 11. `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-edit-actions.test.ts` (CREATE)

**Analog:** `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-detail-integration.test.tsx`

**Test file pattern (lines 1-37 of analog):**
```typescript
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@kit/supabase/hooks/use-user', () => ({
  useUser: () => ({ data: { id: 'test-user', email: 'test@example.com' } }),
}));

vi.mock('@kit/team-accounts/hooks/use-team-account-workspace', () => ({
  useTeamAccountWorkspace: () => ({
    account: {
      id: 'test-account',
      name: 'Test Account',
      account_type: 'shipper',
      permissions: ['invoices.view', 'invoices.process'],
    },
  }),
}));

describe('updateInvoiceHeaderAction', () => {
  it('rejects edits when invoice status is approved', async () => { /* ... */ });
  it('rejects edits when user lacks invoices.process permission', async () => { /* ... */ });
  it('writes one audit row per changed field with is_user_correction=true', async () => { /* ... */ });
  it('re-runs validation synchronously on save', async () => { /* ... */ });
  it('skips rate-card rematch when vendor_name unchanged', async () => { /* ... */ });
  it('triggers rate-card rematch when vendor_name changes', async () => { /* ... */ });
});
```

---

## Shared Patterns

### Permission Check (invoices.process)
**Source:** `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts` lines 62-80
**Apply to:** Every server action in `invoice-edit-actions.ts`
```typescript
const { data: hasProcessPermission } = await client.rpc('has_permission', {
  user_id: user.id,
  account_id: invoice.account_id,
  permission_name: 'invoices.process',
});

if (!hasProcessPermission) {
  throw new Error('You do not have permission to edit this invoice');
}
```

### Status-Gate Check
**Source:** `check-invoice-editable.ts` (new, see file #6 above)
**Apply to:** Every server action in `invoice-edit-actions.ts` BEFORE the permission check
```typescript
const editCheck = await checkInvoiceEditable(data.invoiceId);
if (!editCheck.isEditable) {
  throw new Error(editCheck.reason ?? 'Invoice is not editable');
}
```

### Audit Trail Write (per-field, is_user_correction=true)
**Source:** `audit-trail-helpers.ts` (new, see file #7 above)
**Apply to:** Every successful save in `invoice-edit-actions.ts`
```typescript
const changes = diffFields(oldInvoice, data, ['invoice_number', 'invoice_date', 'due_date', 'vendor_name', 'total_amount']);
await writeUserCorrectionAudit(client, {
  invoiceId: data.invoiceId,
  tableName: 'invoices',
  recordId: data.invoiceId,
  userId: user.id,
  changes,
});
```

### Sync Validation Re-run
**Source:** `apps/web/app/home/[account]/invoices/_lib/server/validation-actions.ts` lines 46-65; service at `packages/features/team-accounts/src/server/services/rate-validation.service.ts` line 105
**Apply to:** Every save in `invoice-edit-actions.ts` AFTER audit-trail insert, BEFORE `revalidatePath`
```typescript
import { createRateValidationService } from '@kit/team-accounts/server/services';

const validationService = createRateValidationService(client);
try {
  await client.rpc('force_refresh_validation', { p_invoice_id: data.invoiceId });
  await validationService.validateInvoice(data.invoiceId, invoice.account_id);
} catch (validationError) {
  // Per CONTEXT.md open Q#7 recommendation: save commits, log validation failure
  const logger = await getLogger();
  logger.error({ invoiceId: data.invoiceId, error: validationError }, 'Validation re-run failed after edit');
}
```

### Conditional Rate-Card Rematch
**Source:** `apps/web/app/home/[account]/invoices/_lib/server/vendor-matching-actions.ts` (the entire file is the analog)
**Apply to:** Only when `vendor_name` changed in the save action
```typescript
import { retryVendorMatchingAction } from './vendor-matching-actions';

// In the action, AFTER detecting vendor_name change:
const vendorNameChanged = changes.some((c) => c.field === 'vendor_name');
if (vendorNameChanged) {
  await retryVendorMatchingAction(data.invoiceId, invoice.account_id);
}
```

**Note:** `retryVendorMatchingAction` currently early-exits if `vendor_account_id` is already set. For Phase 50 it may need to be modified to support "re-match" semantics (clear current `vendor_account_id` first, then re-run). Confirm at planning kickoff.

### Revalidation
**Source:** `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts` line 306
**Apply to:** Every server action in `invoice-edit-actions.ts`
```typescript
revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
```

### Structured Logging
**Source:** `packages/features/team-accounts/src/server/services/account-per-seat-billing.service.ts` lines 35-71
**Apply to:** `invoice-edit.service.ts` and complex actions
```typescript
const logger = await getLogger();
const ctx = { invoiceId, userId: user.id, name: 'invoices.edit' };
logger.info(ctx, 'Updating invoice header');
// ...
logger.error({ ...ctx, error }, 'Header update failed');
```

### enhanceAction Structure
**Source:** `apps/web/app/home/[account]/billing/_lib/server/server-actions.ts` lines 27-41; `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts` lines 45-317
**Apply to:** Every action in `invoice-edit-actions.ts`
```typescript
export const updateInvoiceXxxAction = enhanceAction(
  async function (data, user) {
    // ... action body ...
  },
  { auth: true, schema: UpdateInvoiceXxxSchema },
);
```

### i18n Trans Usage in Wrapper UI
**Source:** `packages/otp/src/components/verify-otp-form.tsx` line 25, 105
**Apply to:** All user-facing strings in `editable-section-wrapper.tsx` and `corrected-field-badge.tsx`
```tsx
import { Trans } from '@kit/ui/trans';

<Button>
  {isSaving ? <Trans i18nKey="common:saving" /> : <Trans i18nKey="common:save" />}
</Button>
```

### Toast Feedback (success/error)
**Source:** `apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx` line 19 (`import { toast } from '@kit/ui/sonner'`)
**Apply to:** Client-side `onSave` handlers wrapping the server action
```tsx
import { toast } from '@kit/ui/sonner';

await toast.promise(
  updateInvoiceHeaderAction({ ... }),
  {
    loading: 'Saving changes...',
    success: 'Invoice updated',
    error: 'Failed to update invoice',
  },
);
```

---

## Files to Delete (with justification)

| File | Reason |
|------|--------|
| `apps/web/app/api/invoices/[invoiceId]/route.ts` (the `PUT` handler) | Per CONTEXT.md D-08: legacy `PUT /api/invoices/[id]` replaced by `enhanceAction` server actions. Note: `route.ts` may have other methods — verify before full deletion; only the `PUT` export needs removal. |
| `apps/web/app/home/[account]/invoices/[id]/edit/page.tsx` | Per CONTEXT.md "Out of scope" + open Q#3: inline editing supersedes the bulk-edit page. Recommendation in CONTEXT is to delete. |
| `apps/web/app/home/[account]/invoices/[id]/edit/_components/invoice-edit-form.tsx` | Companion to the edit page being deleted. |

**Pre-delete check (before any delete action in planning):**
- Grep for navigation links pointing to `/edit` (likely in `invoice-detail-view-client.tsx` or paths.config.ts)
- Verify nothing else imports from these files

---

## No Analog Found

| File | Role | Reason |
|------|------|--------|
| `audit-trail-helpers.ts` read-side (`getCorrectedFieldsForInvoice`) | utility | No existing pattern derives field-level corrections from audit_trail. New pattern, but skeleton follows existing audit-trail read pattern from `invoice-actions.ts` lines 15-36. |
| `editable-section-wrapper.tsx` (generic render-prop) | UI | The closest analog (`editable-line-item-row.tsx`) is row-level and specific to line items. The wrapper is a higher-order abstraction — new pattern, but composed entirely from primitives in the analog. |

---

## Metadata

**Analog search scope:**
- `apps/web/app/home/[account]/invoices/` (controllers, actions, components)
- `apps/web/app/api/invoices/` (route handlers — legacy)
- `apps/web/supabase/schemas/` (50, 51, 52, 54 — InAudit core)
- `apps/web/supabase/migrations/` (recent additive migrations as pattern reference)
- `packages/features/team-accounts/src/server/services/` (service-layer patterns)
- `packages/ui/src/` (tooltip, badge, popover primitives)
- `apps/web/app/home/[account]/billing/_lib/server/` (server-action structure)

**Files scanned:** ~45

**Key project conventions verified:**
- `enhanceAction` from `@kit/next/actions` for all new server actions (CLAUDE.md)
- Zod schemas in separate `_lib/schemas/*.schema.ts` files (skill: server-action-builder)
- Service layer in `_lib/server/*.service.ts` with `createXxxService(client)` factory + `class XxxService` (account-per-seat-billing pattern)
- `getSupabaseServerClient()` for RLS-protected reads/writes (CLAUDE.md)
- Schema-first DB workflow: edit `schemas/` then `pnpm --filter web supabase migration new <name>` (supabase/AGENTS.md)
- `Trans` from `@kit/ui/trans` for i18n (CLAUDE.md)
- Logger from `@kit/shared/logger` for structured logging (CLAUDE.md)
- Status enum is in `50-inaudit-core.sql` line 12 — no `rejected` value exists
- Permission check via `client.rpc('has_permission', ...)` with `'invoices.process'` (CONTEXT.md D-07)

**Pattern extraction date:** 2026-05-15
