---
phase: 41-save-action-upsert-pos-insert-line-items-confirmed-state
reviewed: 2026-04-26T00:00:00Z
depth: standard
files_reviewed: 6
files_reviewed_list:
  - apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
  - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.confirm.test.ts
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts
  - apps/web/public/locales/en/purchase-orders.json
  - apps/web/supabase/migrations/20260426145100_trz13_po_save_rpc.sql
findings:
  critical: 1
  warning: 3
  info: 2
  total: 6
status: issues_found
---

# Phase 41: Code Review Report

**Reviewed:** 2026-04-26T00:00:00Z
**Depth:** standard
**Files Reviewed:** 6
**Status:** issues_found

## Summary

Phase 41 delivers the save action (upsert PO headers + full-replace line items) and the confirmed-state UI. The overall architecture is sound: the migration uses `SECURITY INVOKER` correctly with `set search_path = ''`, the server action double-gates with `has_permission` before calling the pure function, the pure function re-filters error-free POs defensively, and `revalidatePath` uses the literal `[account]` canonical form. The confirmed-state JSX and i18n are consistent.

One critical bug was found: the Supabase error object thrown from inside the RPC loop is a plain object (not an `Error` instance), so the catch block's `err instanceof Error` check silently falls through to `'Unknown error'` and loses the actual Postgres reason string. This is a correctness bug that makes per-PO failure messages opaque for users and on-call engineers. Three warnings cover the `UPDATE` branch that omits `revision` from the SET clause (silent data divergence on re-upload), a `parsedPoSchema` that validates header fields the RPC never reads (dead validation surface), and a `blockedHelper` i18n key mismatch. Two info items cover minor quality issues.

---

## Critical Issues

### CR-01: Supabase RPC error loses its message — falls back to 'Unknown error' in all real failure cases

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:726-739`

**Issue:** Inside the per-PO loop, when the Supabase JS client returns `{ data: null, error: {...} }`, the code correctly does `if (error) throw error;`. However `error` is a Supabase `PostgrestError` (a plain object with `.message`, `.code`, `.details`, `.hint`), not an `Error` instance. The catch block then evaluates `err instanceof Error` → `false` and falls back to `'Unknown error'`, discarding the actual Postgres reason (e.g. `"unique violation on purchase_orders"`, `"null value in column 'order_date' violates not-null constraint"`).

The test at line 226–239 even documents this as an expected behaviour — but it means every real Supabase failure yields `"PO-001: Unknown error"` in the confirmed-state errors card, giving users and engineers no actionable information.

**Fix:** Replace the `instanceof Error` guard with a check that also handles the Supabase plain-object error pattern:

```typescript
} catch (err) {
  // Supabase JS surfaces errors as plain objects { message, code, ... }, not Error instances.
  let reason = 'Unknown error';
  if (err instanceof Error) {
    reason = err.message;
  } else if (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as Record<string, unknown>).message === 'string'
  ) {
    reason = (err as Record<string, unknown>).message as string;
  }
  errors.push(`${po.po_number}: ${reason}`);
}
```

Also update the test at line 226 to assert the actual Supabase message is propagated, not `'Unknown error'`.

---

## Warnings

### WR-01: UPDATE branch does not write `revision` — re-uploading PO with different revision silently diverges

**File:** `apps/web/supabase/migrations/20260426145100_trz13_po_save_rpc.sql:101-108`

**Issue:** The UPDATE branch sets `store_name`, `store_number`, `country`, `currency`, `supplier`, and `order_date`, but omits `revision`. The Path-C lookup normalises revision for matching (`coalesce(revision, '') = coalesce(v_revision, '')`), so a PO found in the UPDATE branch was matched by its revision — meaning the revision did not change. However if business rules allow re-uploading the same (po_number + revision) pair with a corrected revision value it would be silently ignored. More concretely: if `v_revision` was `NULL` at insert time and the user re-uploads with `revision = 'A'`, the lookup normalises both to `''` and the UPDATE branch fires but never writes `'A'` back to the column.

**Fix:** Add `revision = v_revision` to the UPDATE SET clause:

```sql
update public.purchase_orders
   set revision      = v_revision,
       store_name    = p_po->>'store_name',
       store_number  = p_po->>'store_no',
       country       = p_po->>'country',
       currency      = p_po->>'currency',
       supplier      = p_po->>'supplier',
       order_date    = (p_po->>'order_date')::date
 where id = v_po_id;
```

If the intent is to keep revision immutable once inserted, add a comment explicitly documenting that decision so the omission is not read as an oversight.

### WR-02: `parsedPoSchema` line-item schema validates po-header fields that `confirmPoUpload` never sends to the RPC

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts:168-184`

**Issue:** The `parsedPoSchema.line_items` array schema requires `po_number`, `revision`, `order_date`, `store_name`, `store_no`, `country`, `currency`, and `supplier` on every line item. However, the pure `confirmPoUpload` function's RPC mapping (po-upload-actions.ts:716-724) only sends `item_no`, `supplier_item_no`, `description`, `qty`, `unit_price`, and `pick_warehouse` in `p_line_items`. The po-header fields on line items are never read.

This creates two problems:
1. A direct API call with a valid `ParsedPo` where those fields are strings may still fail Zod validation if some are missing — producing confusing `invalid_input` errors for callers sending the correct shape.
2. `order_date` is validated as `z.string()` on line items but `PoTemplateRow` represents it as a `string` (ISO-8601 date). This is consistent, but the validation is dead weight — those bytes cross the wire and are then discarded.

**Fix:** Trim `parsedPoSchema.line_items` to exactly the six fields the RPC consumes:

```typescript
line_items: z.array(
  z.object({
    item_no: z.string(),
    supplier_item_no: z.string().optional(),
    description: z.string(),
    qty: z.number(),
    unit_price: z.number(),
    pick_warehouse: z.string().optional(),
  }),
),
```

The remaining po-header fields on `PoTemplateRow` are validated by the parser (Phase 38) before they ever reach the action boundary.

### WR-03: `blockedHelper` Trans key in JSX does not match the i18n pluralisation key in the JSON file

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:397-403`

**Issue:** The component passes `i18nKey="purchase-orders:upload.preview.blockedHelper"` with `values={{ count: errored.length }}` to `<Trans>`. The translation file defines `blockedHelper_one` and `blockedHelper_other` (standard i18next plural suffixes), not a bare `blockedHelper` key. i18next plural resolution requires the base key to be looked up — the lookup will succeed (i18next strips the suffix and finds the base), but if the translation library version or configuration does not auto-apply the `_one`/`_other` suffix pattern, the fallback `defaults` string will be used instead, producing non-pluralised output.

More critically: the `defaults` prop on this `<Trans>` call is `"Fix errors in {{count}} PO before confirming."` (singular only). When `errored.length > 1`, the user sees "Fix errors in 3 PO before confirming." — grammatically incorrect if pluralisation fails to resolve.

**Fix:** Either rely on i18next's pluralisation (which this project appears to use — see `errorCount_one`/`errorCount_other` in `previewTable.status`) and remove the `defaults` prop, or add a plural `defaults` via the `count` prop which triggers i18next plural selection:

```tsx
<Trans
  i18nKey="purchase-orders:upload.preview.blockedHelper"
  values={{ count: errored.length }}
  count={errored.length}
/>
```

Verify that i18next's `Trans` component in this kit reads `count` from `values` automatically, or pass it explicitly as above.

---

## Info

### IN-01: `update` branch never reaches if `order_date` is null — unchecked cast `(p_po->>'order_date')::date` will throw for null

**File:** `apps/web/supabase/migrations/20260426145100_trz13_po_save_rpc.sql:107`

**Issue:** In the UPDATE branch, `order_date = (p_po->>'order_date')::date` casts the jsonb text to `date`. If the payload has `"order_date": null` (or the key is missing — both return `NULL` from `->>`) Postgres will cast `NULL::date` → `NULL`, which is safe and silently stores NULL. However the Phase-38 validator marks `order_date` as required, so a PO reaching the RPC will always have a non-null `order_date`. This is safe today but fragile — if validation is ever relaxed, the NULL would be silently written, potentially violating a column NOT NULL constraint.

This is the same pattern as the INSERT branch (line 91), so the risk is symmetric. No action is strictly needed, but a comment noting the precondition (validator guarantees non-null) improves maintainability.

### IN-02: Test `poFixture` does not include the `revision` field in `header` as `undefined` — slight type divergence from production shape

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.confirm.test.ts:35-43`

**Issue:** `poFixture` sets `header.revision: undefined` explicitly. In the production `ParsedPo` type, `revision` is `string | undefined` (optional). The fixture explicitly assigning `undefined` is equivalent to omitting the field, but the fixture for the RPC-argument-shape test (line 295–303) overrides with `revision: 'A'` which exercises the non-null path. The null-revision test at line 352–370 relies on the default fixture whose `revision: undefined` → `?? null` → `null` in the RPC payload. This is correct and tested.

Minor: the `line_items` entry in the default fixture (lines 46–57) omits `supplier_item_no` and `pick_warehouse` (optional per `PoTemplateRow`), which is fine, but `revision` is also omitted from the line-item object even though it is listed in the `parsedPoSchema` line-items validator as required (`z.string()`). This means the default fixture would fail the action's Zod schema if passed through `confirmPoUploadAction` directly. The tests bypass the action and call the pure function directly (correct scoping), but future tests that invoke the action boundary would need to update the fixture.

---

_Reviewed: 2026-04-26T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
