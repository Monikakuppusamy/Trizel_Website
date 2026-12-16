# Phase 41: Save Action — Upsert POs + Insert Line Items + Confirmed State - Pattern Map

**Mapped:** 2026-04-26
**Files analyzed:** 5 (2 modified server-side TS, 1 modified client component, 1 new SQL migration, 1 modified i18n JSON)
**Analogs found:** 5 / 5 (100% — every file has a strong in-repo analog)

## File Classification

| New/Modified File | New/Mod | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|---------|------|-----------|----------------|---------------|
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` | Modified (append) | service (pure, server-only) | CRUD + transform | `parsePoUpload` in same file (lines 626-630); persist mechanics from `savePurchaseOrder` in `po-actions.ts:134-195` | exact (pure-fn split) + role-match (persist mechanics) |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` | Modified (append) | controller (server action wrapper) | request-response | `parsePoUploadAction` in same file (lines 85-141) | exact |
| `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` | Modified | component (client, stateful) | event-driven | Same file's existing preview-state JSX (lines 197-346) and Phase 40 `useTransition`/state pattern | exact (same component) |
| `apps/web/supabase/migrations/<timestamp>_trz13_po_save_rpc.sql` | New | migration (PL/pgSQL RPC) | CRUD (upsert) | `apps/web/supabase/schemas/71-purchase-orders-permissions.sql` (for SECURITY style); `20260421090900_trz13_po_upload_schema.sql` (for migration banner/format) | role-match (no in-repo SECURITY INVOKER PL/pgSQL function with control-flow INSERT/UPDATE branching exists; closest are SECURITY DEFINER analogs, see "No Analog Found" note) |
| `apps/web/public/locales/en/purchase-orders.json` | Modified (append keys) | config (i18n) | static | Same file — Phase 40 `upload.preview.*` and `upload.errors.*` blocks (lines 11-38) | exact |

## Pattern Assignments

### `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` (service, CRUD)

**Analog 1 (file-level posture):** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:1-7` (existing parser exports in same file)

**File header pattern** (lines 1-7) — REPLICATE the no-`'use server'` posture (Phase 39 D-18); only `import 'server-only'` keeps the module out of client bundles:
```typescript
import 'server-only';

import * as XLSX from 'xlsx';

import { formatDateLocal, parseTemplateDate } from '~/lib/utils/date-parse';
import { PO_HEADER_KEYS, PO_TEMPLATE_COLUMNS, REQUIRED_KEYS, type PoTemplateRow } from './po-template-config';
```

**Pure-fn export pattern** (lines 626-630) — REPLICATE the bare `export async function name(...): Promise<...>` shape with NO `'use server'` directive at file or function level:
```typescript
export async function parsePoUpload(buffer: Buffer): Promise<ParsedPo[]> {
  const rawRows = extractPoRows(buffer);
  const validatedRows = rawRows.map(validateRow);
  return groupByPoNumber(validatedRows);
}
```

**Phase 41 signature to add (D-15):**
```typescript
export async function confirmPoUpload(
  client: SupabaseClient<Database>,
  pos: ParsedPo[],
  accountId: string,
  userId: string,
): Promise<{ created: number; updated: number; errors: string[] }> { /* ... */ }
```

**Type-import addition needed:** `import type { SupabaseClient } from '@supabase/supabase-js';` and `import type { Database } from '@kit/supabase/database';` (matches `packages/features/team-accounts/src/server/api.ts:1-3` pattern).

---

**Analog 2 (persist mechanics):** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts:134-195` (`savePurchaseOrder`)

**INSERT defaults pattern** (lines 38-46, used by `createDraftPurchaseOrder`) — D-08 mirrors `po_type` and `status` literals (note: `po_type` here is `'ex_china'`; Phase 41 overrides to `'local_pick'` per D-08):
```typescript
.insert({
  account_id: data.accountId,
  po_number: `DRAFT-${Date.now()}`,
  status: 'draft',
  po_type: 'ex_china',
  raw_file_url: data.storagePath,
  raw_file_name: data.fileName,
})
```

**UPDATE-then-replace-line-items pattern** (lines 138-184) — REPLICATE the conceptual flow (UPDATE header → DELETE line items → INSERT line items) but Phase 41 wraps these THREE statements inside the per-PO RPC (D-05) instead of doing them client-side from the action:
```typescript
// 1. Update PO header fields and set status to 'active' (D-12)
const { error: updateError } = await client
  .from('purchase_orders')
  .update({
    po_number: data.header.poNumber,
    revision: data.header.revision,
    store_name: data.header.storeName,
    store_number: data.header.storeNumber,
    country: data.header.country,
    po_type: data.header.poType ?? 'ex_china',
    status: 'active',
  })
  .eq('id', data.purchaseOrderId)
  .eq('account_id', data.accountId);

if (updateError) throw updateError;

// 2. Delete existing line items (replace with edited set)
await client
  .from('purchase_order_line_items')
  .delete()
  .eq('purchase_order_id', data.purchaseOrderId)
  .eq('account_id', data.accountId);

// 3. Insert updated line items
if (data.lineItems.length > 0) {
  const rows = data.lineItems.map((item, index) => ({ /* ... */ }));
  const { error: insertError } = await client
    .from('purchase_order_line_items')
    .insert(rows);
  if (insertError) throw insertError;
}

// 4. Revalidate the PO list page
revalidatePath('/home/[account]/purchase-orders');
```

**`revalidatePath` literal** (line 187) — REPLICATE EXACTLY (literal `[account]`, NOT the actual slug): `revalidatePath('/home/[account]/purchase-orders');`

**`'use server'` posture (Critical Difference):** `po-actions.ts` line 1 has `'use server'` at file level. `po-upload-actions.ts` does NOT (Phase 39 D-18). Phase 41's `confirmPoUpload` lives in the latter, so DO NOT copy `po-actions.ts`'s `'use server'` directive.

**Phase 41 sequential loop pattern (D-06)** — new ground but matches codebase tendency:
```typescript
const errorFreePos = pos.filter(p => p.errors.length === 0 && p.po_number !== '__no_po__');
let created = 0;
let updated = 0;
const errors: string[] = [];

for (const po of errorFreePos) {
  try {
    const { data, error } = await client.rpc('confirm_po_upload_one', {
      p_account_id: accountId,
      p_user_id: userId,
      p_po: { /* header + po_number jsonb */ },
      p_line_items: po.line_items,
    });
    if (error) throw error;
    if (data.was_insert) created++; else updated++;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unknown error';
    errors.push(`${po.po_number}: ${reason}`);
  }
}

return { created, updated, errors };
```

---

### `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` (controller, request-response)

**Analog:** Same file — `parsePoUploadAction` (lines 85-141)

**File header pattern** (lines 1-11) — REPLICATE: file-level `'use server'`, then `'server-only'`, then imports:
```typescript
'use server';

import 'server-only';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { parsePoUpload, type ParsedPo } from './po-upload-actions';
```

**Phase 41 imports to add:** `confirmPoUpload` and (re-export) `ParsedPo` from `'./po-upload-actions'`.

**Zod schema pattern** (lines 31-38) — REPLICATE co-location-with-action shape; Phase 41 schema per D-18:
```typescript
const ParsePoUploadSchema = z.object({
  accountId: z.string().uuid(),
  file: z
    .instanceof(File)
    .refine((f) => f.size > 0 && f.size <= MAX_UPLOAD_BYTES, {
      message: 'File missing or exceeds 10 MiB',
    }),
});
```

**Phase 41 schema to add (D-18) — co-located in same file:**
```typescript
const ConfirmPoUploadSchema = z.object({
  accountId: z.string().uuid(),
  pos: z.array(parsedPoSchema).min(1),
});
// where parsedPoSchema is a structural validator matching ParsedPo
// (po_number, header object, line_items array, errors+warnings arrays)
```

**Discriminated-union return type pattern** (lines 64-66) — REPLICATE EXACTLY:
```typescript
export type ParsePoUploadResult =
  | { success: true; pos: ParsedPo[] }
  | { success: false; error: 'invalid_xlsx' | 'empty_workbook' | 'forbidden' };
```

**Phase 41 return type to add (D-16):**
```typescript
export type ConfirmPoUploadResult =
  | { success: true; created: number; updated: number; errors: string[] }
  | { success: false; error: 'forbidden' | 'invalid_input' };
```

**`enhanceAction` + `has_permission` RPC pattern** (lines 85-111) — REPLICATE EXACTLY (just swap action body):
```typescript
export const parsePoUploadAction = enhanceAction(
  async ({ accountId, file }, user): Promise<ParsePoUploadResult> => {
    const logger = await getLogger();
    const ctx = { name: 'parsePoUpload', userId: user.id, accountId };
    const client = getSupabaseServerClient();

    const { data: allowed, error: permError } = await client.rpc(
      'has_permission',
      {
        user_id: user.id,
        account_id: accountId,
        permission_name: 'purchase_orders.manage',
      },
    );

    if (permError) {
      logger.error(
        { ...ctx, error: permError },
        'has_permission RPC failed during PO upload parse',
      );
      return { success: false, error: 'forbidden' };
    }

    if (!allowed) {
      logger.warn(ctx, 'Unauthorized PO upload parse attempt');
      return { success: false, error: 'forbidden' };
    }
    // ...action body...
  },
  { auth: true, schema: ParsePoUploadSchema },
);
```

**Logger context shape** (line 88) — REPLICATE: `{ name: 'confirmPoUpload', userId: user.id, accountId }`. On completion, extend with `{ poCount, created, updated, errorCount }` per code_context guidance.

**Try/catch + logger.warn for downstream failures** (lines 115-138) — Phase 41 wraps individual RPC calls in the pure function's loop (D-07), NOT the wrapper's try/catch. The wrapper's try/catch is only needed if `confirmPoUpload` itself throws (which it won't — D-07 catches per-PO failures internally).

---

### `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` (component, event-driven)

**Analog:** Same file — preview-state JSX (lines 197-346) and the existing transition/state plumbing.

**Imports pattern** (lines 1-22) — `CheckCircle` already imported (line 8) but unused in Phase 40; Phase 41 surfaces it:
```typescript
'use client';

import { Fragment, useRef, useState, useTransition } from 'react';

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,    // <-- Phase 41 USES this for confirmed-state ✓
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';

import { useTranslation } from 'react-i18next';

import { Button } from '@kit/ui/button';
import { Card, CardContent } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';

import type { ParsedPo } from '../_lib/server/po-upload-actions';
import { parsePoUploadAction } from '../_lib/server/po-upload-page-actions';
```

**Phase 41 import additions:**
- Add `Link` from `next/link` for the View PO button (D-12)
- Add `confirmPoUploadAction` and `ConfirmPoUploadResult` from `'../_lib/server/po-upload-page-actions'`

**Second `useTransition` pattern (D-14)** — pair next to the existing parsing transition (line 53):
```typescript
const [isParsing, startParsing] = useTransition();
// Phase 41 ADD:
const [isConfirming, startConfirming] = useTransition();
```

**State addition (D-discretion: uploadResult)** — alongside line 51:
```typescript
const [parsedPos, setParsedPos] = useState<ParsedPo[]>([]);
// Phase 41 ADD:
const [uploadResult, setUploadResult] = useState<{
  created: number;
  updated: number;
  errors: string[];
} | null>(null);
```

**`handleCancel` extension (D-discretion)** — extend lines 183-195 to also clear `uploadResult`:
```typescript
function handleCancel() {
  requestIdRef.current++;
  setFlowState('empty');
  setParsedPos([]);
  setCurrentFile(null);
  // Phase 41 ADD:
  setUploadResult(null);
  if (fileInputRef.current) fileInputRef.current.value = '';
}
```

**Confirm button onClick wiring pattern** — Phase 40's preview JSX has a disabled-only Confirm button (lines 317-328); Phase 41 attaches onClick. Mirror Phase 40's `startParsing(async () => {...})` shape (lines 124-161) but using `startConfirming`:
```typescript
function handleConfirm() {
  startConfirming(async () => {
    const result = await confirmPoUploadAction({ accountId, pos: parsedPos });
    if (!result.success) {
      toast.error(
        result.error === 'forbidden'
          ? t('upload.errors.forbidden')
          : t('upload.errors.invalidInput'),
      );
      return;
    }
    setUploadResult({
      created: result.created,
      updated: result.updated,
      errors: result.errors,
    });
    setFlowState('confirmed');
  });
}
```

**Updated Confirm button disabled predicate (D-14)** — extends line 319's `disabled={isBlocked || isParsing}`:
```typescript
disabled={isBlocked || isParsing || isConfirming || pos.length === 0}
```

**"Importing…" state pattern** — mirror lines 378-385 (parsing spinner) using same `Loader2`:
```tsx
{isConfirming ? (
  <>
    <Loader2 className="mr-2 h-4 w-4 animate-spin" data-test="po-confirming-spinner" />
    <Trans i18nKey="purchase-orders:upload.actions.importing" defaults="Importing…" />
  </>
) : (
  <Trans i18nKey="purchase-orders:upload.actions.confirmUpload" defaults="Confirm Upload" />
)}
```

**Confirmed-state JSX scaffold to fill (D-10)** — replaces line 348 `if (flowState === 'confirmed') return null;`. Mirror Phase 40 stat-card structure (lines 232-280) and No-POs-found Card (lines 283-300) for visual consistency:
```tsx
if (flowState === 'confirmed' && uploadResult) {
  const { created, updated, errors } = uploadResult;
  return (
    <div className="space-y-4" data-test="po-confirmed-page">
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <CheckCircle className="text-green-600 dark:text-green-400 h-10 w-10" />
          <p className="text-lg font-medium">
            <Trans i18nKey="purchase-orders:upload.confirmed.title" defaults="Upload Complete" />
          </p>
          <p
            className="text-muted-foreground text-sm"
            data-test="po-confirmed-counts"
            data-created={created}
            data-updated={updated}
            data-errors={errors.length}
          >
            <Trans
              i18nKey="purchase-orders:upload.confirmed.counts"
              values={{ created, updated, errors: errors.length }}
              defaults="{{created}} created, {{updated}} updated, {{errors}} errors"
            />
          </p>
        </CardContent>
      </Card>

      {errors.length > 0 && (
        <Card
          className="bg-destructive/5 border-destructive/20"
          data-test="po-confirmed-errors-card"
        >
          <CardContent className="py-4">
            <p className="text-sm font-medium mb-2">
              <Trans
                i18nKey="purchase-orders:upload.confirmed.errorsHeader"
                values={{ count: errors.length }}
                defaults="{{count}} POs failed to save:"
              />
            </p>
            <ul className="list-disc pl-5 space-y-1">
              {errors.map((message, i) => (
                <li
                  key={i}
                  className="text-sm"
                  data-test="po-confirmed-error-row"
                  data-error-index={i}
                >
                  {message}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end">
        <Button asChild data-test="po-confirmed-view-btn">
          <Link href={`/home/${accountSlug}/purchase-orders`}>
            <Trans
              i18nKey="purchase-orders:upload.confirmed.viewButton"
              defaults="View Purchase Orders"
            />
          </Link>
        </Button>
      </div>
    </div>
  );
}
```

**Dual-tone color tokens (Phase 40 WR-04)** — REPLICATE light/dark green pair: `text-green-600 dark:text-green-400` (mirror line 258 from preview stat). Destructive Card tones: `bg-destructive/5 border-destructive/20` (consistent with phase 38 D-11 / phase 40 D-02 — already a codebase token).

---

### `apps/web/supabase/migrations/<timestamp>_trz13_po_save_rpc.sql` (migration, CRUD)

**Analog (banner & migration framing):** `apps/web/supabase/migrations/20260421090900_trz13_po_upload_schema.sql:1-15`

**Migration banner pattern** — REPLICATE comment block style:
```sql
-- TRZ-13: Multi-PO Upload Schema
-- Phase 0: Add missing columns to purchase_orders + create po_line_items
-- Apply: Dev → QA → Prod via standard migration pipeline
-- Safe: No existing PO or shipment data in any environment

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Add missing columns to purchase_orders
-- ─────────────────────────────────────────────────────────────────────────────
```

**Phase 41 banner shape:**
```sql
-- TRZ-13: Multi-PO Upload — Save RPC
-- Phase 41: Per-PO atomic upsert (header + line items) via SECURITY INVOKER PL/pgSQL
-- Apply: Dev → QA → Prod via standard migration pipeline
-- Safe: Adds public.confirm_po_upload_one(...) function; no DDL on existing tables.
```

---

**Analog (function shape — closest in-repo):** `apps/web/supabase/schemas/71-purchase-orders-permissions.sql:13-23` (`can_view_purchase_orders`)

**PL/pgSQL function declaration pattern** — Note: this analog uses `security definer`. Phase 41 D-05 explicitly requires `SECURITY INVOKER` instead, so we copy the SHAPE (return type, search_path, language) but flip the security qualifier:
```sql
create or replace function public.can_view_purchase_orders(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.view'::app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

grant execute on function public.can_view_purchase_orders(uuid)
  to authenticated, service_role;
```

**Phase 41 function signature to author (D-05 + D-discretion):**
```sql
create or replace function public.confirm_po_upload_one(
  p_account_id uuid,
  p_user_id uuid,
  p_po jsonb,
  p_line_items jsonb
) returns table(po_id uuid, was_insert boolean)
  set search_path = '' as $$
declare
  v_po_id uuid;
  v_was_insert boolean;
  v_po_number text := p_po->>'po_number';
  v_revision text := p_po->>'revision';  -- NULL-safe: ->> returns NULL for missing keys
begin
  -- D-01/D-02: Path C lookup with NULL-revision normalization
  select id into v_po_id
  from public.purchase_orders
  where account_id = p_account_id
    and po_number = v_po_number
    and coalesce(revision, '') = coalesce(v_revision, '');

  if v_po_id is null then
    -- INSERT branch (D-08: po_type='local_pick', status='active')
    insert into public.purchase_orders (
      account_id, po_number, revision, store_name, store_number, country,
      currency, supplier, order_date, po_type, status
    ) values (
      p_account_id, v_po_number, v_revision,
      p_po->>'store_name', p_po->>'store_no', p_po->>'country',
      p_po->>'currency', p_po->>'supplier', (p_po->>'order_date')::date,
      'local_pick', 'active'
    ) returning id into v_po_id;
    v_was_insert := true;
  else
    -- UPDATE branch (D-08: NEVER touch po_type, status, created_at, created_by, raw_file_url, raw_file_name)
    update public.purchase_orders
       set store_name = p_po->>'store_name',
           store_number = p_po->>'store_no',
           country = p_po->>'country',
           currency = p_po->>'currency',
           supplier = p_po->>'supplier',
           order_date = (p_po->>'order_date')::date
     where id = v_po_id;
    v_was_insert := false;
  end if;

  -- Delete-then-insert line items under purchase_order_id + account_id (RLS scope)
  delete from public.po_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  insert into public.po_line_items (
    account_id, purchase_order_id, item_no, supplier_item_no,
    description, qty, unit_price, pick_warehouse
  )
  select
    p_account_id,
    v_po_id,
    elem->>'item_no',
    elem->>'supplier_item_no',
    elem->>'description',
    (elem->>'qty')::int,
    (elem->>'unit_price')::numeric,
    elem->>'pick_warehouse'
  from jsonb_array_elements(p_line_items) as elem;

  po_id := v_po_id;
  was_insert := v_was_insert;
  return next;
end;
$$ language plpgsql security invoker;

grant execute on function public.confirm_po_upload_one(uuid, uuid, jsonb, jsonb)
  to authenticated, service_role;
```

**Critical pattern markers:**
- `security invoker` (NOT `security definer`) — D-05 explicit; RLS still enforces `account_id` scope on every operation.
- `set search_path = ''` — REPLICATE from analog (line 15); required by Supabase security advisories for ALL functions.
- `grant execute ... to authenticated, service_role;` — REPLICATE from analog (lines 25-26).
- Column list on INSERT must match `apps/web/supabase/migrations/20260421090900_trz13_po_upload_schema.sql:20-31` for `po_line_items` (account_id, purchase_order_id, item_no, supplier_item_no, description, qty, unit_price, pick_warehouse). DO NOT confuse with `purchase_order_line_items` (different table — used by single-PO flow only).
- `purchase_orders` columns from `schemas/70-purchase-orders-core.sql:26-55` plus `order_date`, `supplier`, `currency`, `required_delivery_date` added by Phase 0 migration.

**Apply command (operator-only, NEVER agent-executed):**
```bash
pnpm --filter web supabase migration new trz13_po_save_rpc
# (write SQL into the timestamped file)
pnpm --filter web supabase db push
pnpm supabase:web:typegen
```

---

### `apps/web/public/locales/en/purchase-orders.json` (config, static)

**Analog:** Same file — Phase 40's `upload.preview.*` and `upload.errors.*` blocks (lines 11-38)

**Existing structure pattern** (lines 1-39) — REPLICATE the nested-object grouping under `upload.*`:
```json
{
  "upload": {
    "errors": {
      "tooManyFiles": "Please upload one PO file at a time",
      "wrongType": "Please upload a .xlsx file using the PO Upload Template",
      "tooLarge": "File exceeds 10 MiB limit. Please reduce file size.",
      "invalidXlsx": "This file isn't a valid .xlsx",
      "emptyWorkbook": "The file appears empty or corrupted",
      "forbidden": "You do not have permission to upload purchase orders for this account."
    },
    "actions": {
      "downloadTemplate": "Download Template",
      "cancel": "Cancel",
      "confirmUpload": "Confirm Upload"
    },
    "preview": { "...": "..." }
  }
}
```

**Phase 41 keys to add (D-20):**
```json
{
  "upload": {
    "errors": {
      "...": "existing keys",
      "invalidInput": "Upload payload was rejected — please try again"
    },
    "actions": {
      "...": "existing keys",
      "importing": "Importing…"
    },
    "confirmed": {
      "title": "Upload Complete",
      "counts": "{{created}} created, {{updated}} updated, {{errors}} errors",
      "viewButton": "View Purchase Orders",
      "errorsHeader_one": "{{count}} PO failed to save:",
      "errorsHeader_other": "{{count}} POs failed to save:"
    }
  }
}
```

**Pluralization pattern** — REPLICATE the `_one` / `_other` suffix convention from existing `blockedHelper_one` / `blockedHelper_other` (lines 36-37) for `errorsHeader`. The CONTEXT D-20 lists a single `errorsHeader` key for simplicity; the plan author should default to the pluralized variant for consistency with Phase 40.

---

## Shared Patterns

### Authentication & Permission Re-Check

**Source:** `parsePoUploadAction` at `po-upload-page-actions.ts:91-111`
**Apply to:** `confirmPoUploadAction` (Phase 41 server-action wrapper)
```typescript
const { data: allowed, error: permError } = await client.rpc('has_permission', {
  user_id: user.id,
  account_id: accountId,
  permission_name: 'purchase_orders.manage',
});

if (permError) {
  logger.error({ ...ctx, error: permError }, 'has_permission RPC failed during PO upload confirm');
  return { success: false, error: 'forbidden' };
}

if (!allowed) {
  logger.warn(ctx, 'Unauthorized PO upload confirm attempt');
  return { success: false, error: 'forbidden' };
}
```

### Structured Logger Context

**Source:** `parsePoUploadAction` at `po-upload-page-actions.ts:87-88`
**Apply to:** `confirmPoUploadAction`
```typescript
const logger = await getLogger();
const ctx = { name: 'confirmPoUpload', userId: user.id, accountId };
// Extend on completion:
logger.info({ ...ctx, poCount, created, updated, errorCount }, 'PO upload confirmed');
```

### `revalidatePath` Literal

**Source:** `savePurchaseOrder` at `po-actions.ts:187`
**Apply to:** End of `confirmPoUpload` (after the loop, before return)
```typescript
revalidatePath('/home/[account]/purchase-orders');
```
**Critical:** the literal `[account]` is Next.js App Router's canonical form — DO NOT substitute the actual slug.

### `enhanceAction` Wrapper Recipe

**Source:** Multiple — `parsePoUploadAction:140`, `savePurchaseOrder:191-194`, `createDraftPurchaseOrder:53-56`
**Apply to:** `confirmPoUploadAction`
```typescript
export const confirmPoUploadAction = enhanceAction(
  async (data, user): Promise<ConfirmPoUploadResult> => { /* ... */ },
  { auth: true, schema: ConfirmPoUploadSchema },
);
```

### Discriminated-Union Return + Toast Mapping

**Source:** `po-upload-page.tsx:135-155` (Phase 40 client-side handling of `ParsePoUploadResult`)
**Apply to:** `handleConfirm` in same component
```typescript
if (!result.success) {
  const messageKey =
    result.error === 'forbidden'
      ? 'upload.errors.forbidden'
      : 'upload.errors.invalidInput';
  toast.error(t(messageKey));
  return;
}
// Success branch: render confirmed state with result.created/updated/errors
```

### Trans + t() i18n Split

**Source:** Phase 40 — `po-upload-page.tsx:46-47` (`useTranslation` for toasts) + every `<Trans i18nKey="..." defaults="..." />` usage
**Apply to:** All Phase 41 visible JSX (Trans) and all toast strings (`t(...)`)

### `data-test` Convention

**Source:** Phase 36 D-16 / Phase 40 — applied throughout `po-upload-page.tsx:202, 222, 234, 245, 256, 268, 284, 310, 320, 374, 381, 429`
**Apply to:** Phase 41 confirmed-state attributes per D-19:
- `data-test="po-confirmed-page"`
- `data-test="po-confirmed-counts"` + `data-created` / `data-updated` / `data-errors`
- `data-test="po-confirmed-errors-card"`
- `data-test="po-confirmed-error-row"` + `data-error-index={i}`
- `data-test="po-confirmed-view-btn"`
- `data-test="po-confirming-spinner"`

---

## Patterns to Deliberately NOT Replicate

| Pattern | Source | Why NOT |
|---------|--------|---------|
| `purchase_order_line_items` table writes | `po-actions.ts:104-122, 156-184` | **Phase 41 targets `po_line_items` (Phase 0 migration), NOT `purchase_order_line_items`.** Two tables coexist; single-PO flow keeps the legacy table, multi-PO uses the new one. CONTEXT canonical_refs explicitly flag this (line 211). |
| File-level `'use server'` directive | `po-actions.ts:1` | `po-upload-actions.ts` Phase 39 D-18 forbids file-level or function-level `'use server'`. Pure functions live there for testability + composability. The `'use server'` wrapper lives in `po-upload-page-actions.ts`. |
| `eslint-disable @typescript-eslint/no-explicit-any` cast on Supabase client | `po-actions.ts:303` (`as any`) | Phase 41 should use the typed SupabaseClient. The cast in `updatePoStatusAction` is an existing tech-debt pattern; Phase 41's pure function takes `SupabaseClient<Database>` injected via the wrapper. |
| `SECURITY DEFINER` on the new RPC | `can_view_purchase_orders` and `can_manage_purchase_orders` in `schemas/71-purchase-orders-permissions.sql:23, 38` | Phase 41 D-05 explicitly requires `SECURITY INVOKER` — RLS must enforce account scope on every operation inside the RPC. SECURITY DEFINER would bypass RLS, requiring manual auth-checks inside the function (anti-pattern per CLAUDE.md security rules). |
| ON CONFLICT upsert SQL keyword | (Hypothetical alternative in CONTEXT D-01) | D-01 explicitly chooses Path C (SELECT-then-INSERT/UPDATE). NULL-revision uniqueness in Postgres treats every NULL as distinct — naive ON CONFLICT (account_id, po_number, revision) would insert duplicates for re-uploads of "PO with no revision". The TS-side coalesce-based lookup is the locked path. |
| Storage bucket upload (raw_file_url / raw_file_name) | `createDraftPurchaseOrder:36-46` | D-09: bulk INSERT leaves `raw_file_url` and `raw_file_name` NULL. UPDATE branch preserves existing values. Future phase can layer Storage onto the wrapper without touching the RPC signature. |
| Stale-result discard (`requestIdRef`) for confirm | Phase 40 WR-01 at `po-upload-page.tsx:55-59, 133, 188` | D-discretion explicit: confirm is single-shot (button disabled during `isConfirming`), so the user cannot trigger a second confirm before the first settles. The Phase 40 pattern is for parsing where rapid re-uploads can race; confirm doesn't have that race. |

---

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` (referenced in CONTEXT canonical_refs) | sibling component | event-driven | **File does not exist.** Glob search returned no results for `apps/web/app/home/[account]/shipments/**/*.tsx`. Phase 40 may have referenced a planned/proposed file. The spec sketch in `.planning/GSD_TRZ13_MultiPO_Upload.md` lines 449-456 is the design source for the confirmed-state surface; same-file Phase 40 JSX patterns supply the implementation idiom. |
| In-repo `SECURITY INVOKER` PL/pgSQL function with INSERT/UPDATE control flow returning a TABLE | migration | CRUD | All `SECURITY INVOKER + RETURNS TABLE` analogs in the repo use `LANGUAGE sql STABLE` (read-only — see `migrations/20251125120000_add_invoice_task_system.sql:311-363`). All `LANGUAGE plpgsql + RETURNS TABLE` write-heavy analogs in the repo use `SECURITY DEFINER` (e.g. `migrations/20260414165845_fix_rpc_user_id_validation.sql:6-42`). Phase 41 D-05 is the **first** in-repo combination of (SECURITY INVOKER + LANGUAGE plpgsql + RETURNS TABLE + INSERT/UPDATE control flow). Plan-phase author: synthesize from the closest two — control-flow shape from the SECURITY DEFINER analog, security qualifier from the read-only SECURITY INVOKER analog. The `set search_path = ''` and `grant execute ... to authenticated, service_role` patterns are universal across both groups. |

---

## Metadata

**Analog search scope:**
- `apps/web/app/home/[account]/purchase-orders/_lib/server/`
- `apps/web/app/home/[account]/purchase-orders/_components/`
- `apps/web/app/home/[account]/shipments/` (no analog found)
- `apps/web/supabase/schemas/` (purchase-orders-core, purchase-orders-permissions)
- `apps/web/supabase/migrations/` (full directory grep for SECURITY INVOKER + plpgsql + RETURNS TABLE)
- `apps/web/public/locales/en/purchase-orders.json`

**Files scanned (non-exhaustive list of opened files):**
- `po-upload-actions.ts`
- `po-upload-page-actions.ts`
- `po-actions.ts`
- `po-upload-page.tsx`
- `purchase-orders.json`
- `20260421090900_trz13_po_upload_schema.sql`
- `70-purchase-orders-core.sql`
- `71-purchase-orders-permissions.sql`
- `20251125120000_add_invoice_task_system.sql` (SECURITY INVOKER reference)
- `20260414165845_fix_rpc_user_id_validation.sql` (PL/pgSQL RETURNS TABLE reference)

**Pattern extraction date:** 2026-04-26
