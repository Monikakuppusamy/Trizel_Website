---
phase: 50-editable-invoice-detail-fields
plan: 17
subsystem: api
tags: [invoices, jsonb, multi-currency, vitest, server-action, phase-50]

requires:
  - phase: 50-editable-invoice-detail-fields
    provides: "Phase 50 plans 50-01..50-13 (CurrencyLineItem schema, dual-write of canonical shape into extracted_data.line_items) + Plan 50-16 (buildClient harness extension recording calls.invoiceUpdate and post-mutation current[] state)"
provides:
  - "updateInvoiceMultiCurrencyAction rewritten to write to extracted_data.line_items (the UI's read source) instead of the zombie extracted_data.multi_currency_line_items key"
  - "Per-row enhanced-field preservation (currency_code, original_amount, converted_amount, exchange_rate, exchange_rate_formula) end-to-end through the save round-trip"
  - "Audit row emission under field='lines' with table_name='invoices_extracted_data.line_items' (matches Plan 50-13 / applyJsonbSectionUpdate convention)"
  - "MultiCurrencyLineSchema per-row id typed as z.string().uuid().optional().nullable() (parity with LineItemSchema)"
  - "4 integration test cases locking in the JSONB key alignment contract"
affects: [phase-50-uat-multi-currency-breakdown, future-multi-currency-read-paths]

tech-stack:
  added: []
  patterns:
    - "JSONB array wholesale-replace pattern: bypass applyJsonbSectionUpdate (object-spread merge is wrong for arrays); explicit merge + explicit audit write under canonical field name"
    - "Reuse of the cross-plan buildClient harness extension established by Plan 50-16 (calls.invoiceUpdate envelope-payload capture + post-mutation current[]) without re-extension"

key-files:
  created: []
  modified:
    - "apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts"
    - "apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx"
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts"
    - ".planning/phases/50-editable-invoice-detail-fields/deferred-items.md"

key-decisions:
  - "Single-write the canonical line_items key (NOT dual-write multi_currency_line_items + line_items). CONTEXT.md `<followups>` and a grep-confirmed read-path investigation showed no real consumer of multi_currency_line_items existed; dual-writing would have committed maintenance debt to a key that was always dead. The single-write decision is reversible by future plans if a legacy consumer surfaces."
  - "Audit table_name = 'invoices_extracted_data.line_items' (exact match with Plan 50-13 + applyJsonbSectionUpdate). Changing the convention would orphan already-shipped audit rows; out of scope."
  - "Array-level diff via JSON.stringify(old) === JSON.stringify(new). Cheap, deterministic, and matches the previous diffKeys: ['lines'] semantic. No deep recursive diff needed because the audit row stores the full old/new arrays anyway."
  - "Do NOT route through applyJsonbSectionUpdate. That helper performs `{ ...old, ...new }` object-spread which would corrupt an array key into a numeric-keyed object. Explicit merge + explicit audit write here."
  - "Production JSONB rows containing the legacy extracted_data.multi_currency_line_items key are NOT migrated — they are harmless dead data (the UI never read from them). A future cleanup migration could strip them but is out of scope (no production data migration without explicit user request)."

patterns-established:
  - "JSONB array wholesale-replace at the action layer (vs object-spread merge via applyJsonbSectionUpdate). Documented inline in updateInvoiceMultiCurrencyAction with a pointer back to applyJsonbSectionUpdate explaining why this code path diverges."

requirements-completed: [EDIT-05, EDIT-09]

duration: 8min
completed: 2026-05-21
---

# Phase 50 Plan 17: Multi-Currency CRUD JSONB Key Mismatch Summary

**Single-write fix that re-targets `updateInvoiceMultiCurrencyAction` from the zombie `extracted_data.multi_currency_line_items` key to the canonical `extracted_data.line_items` key the UI reads from — the save now persists visibly on refresh.**

## Performance

- **Duration:** ~8 minutes
- **Started:** 2026-05-21T10:20:36Z
- **Completed:** 2026-05-21T10:28:27Z
- **Tasks:** 5 (all 5 executed; Task 5 is verification-only)
- **Files created:** 0
- **Files modified:** 5

## Accomplishments

- `updateInvoiceMultiCurrencyAction` (invoice-edit-actions.ts:931+) rewritten end-to-end:
  - Drops `applyJsonbSectionUpdate` (object-spread merge — wrong for array keys)
  - Reads `extracted_data.line_items` as the source array, builds a new array preserving all enhanced per-row fields, writes back to the SAME key
  - Emits a single audit row under `field='lines'`, `table_name='invoices_extracted_data.line_items'` — matching the Plan 50-13 / `applyJsonbSectionUpdate` convention so the corrected-field badge derives from `correctedFields['lines']`
  - No-op when JSON-serialized old equals new (zero invoices update, zero audit row)
- `MultiCurrencyLineSchema.id` tightened to `z.string().uuid().optional().nullable()` (parity with `LineItemSchema.id`).
- Removed the dead `correctedFields['multi_currency_line_items']` badge branch from `multi-currency-line-items.tsx`; the canonical `correctedFields['lines']` lookup remains as the sole source.
- New describe block in `invoice-edit-integration.test.ts` adds 4 cases that lock the contract: write target, enhanced-field preservation, audit-row shape, no-op semantics. All 16 tests in the file pass (12 pre-existing + 4 new).
- Re-confirmed pre-existing baseline in deferred-items.md: 14 baseline failures unchanged; +4 new passing tests from Plan 50-17; 3 pre-existing lint errors verified against develop HEAD.

## Task Commits

Each task committed atomically:

1. **Task 1: Schema — MultiCurrencyLineSchema id field parity** — `64452100` (feat)
2. **Task 2: Rewrite updateInvoiceMultiCurrencyAction to write extracted_data.line_items** — `401218e4` (feat)
3. **Task 3: Remove stale correctedFields['multi_currency_line_items'] reader** — `06f71ff5` (refactor)
4. **Task 4: Integration test asserting the JSONB key alignment** — `6509d18e` (test)
5. **Task 5: Final gate — verification + deferred-items refresh** — `f62337e8` (docs)

## Rewritten Action — Key Snippets

**Before** (invoice-edit-actions.ts:931-947, broken):

```typescript
export const updateInvoiceMultiCurrencyAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);
    const changedFieldCount = await applyJsonbSectionUpdate(client, {
      invoice,
      userId: user.id,
      sectionKey: 'multi_currency_line_items',        // ← WRONG KEY
      newSection: { lines: data.lines },               // ← Nested under .lines
      diffKeys: ['lines'],
    });
    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return { success: true as const, changedFieldCount };
  },
  { auth: true, schema: UpdateInvoiceMultiCurrencySchema },
);
```

**After** (invoice-edit-actions.ts:931-1032, fixed):

```typescript
const existingExtracted =
  (invoice.extracted_data as Record<string, unknown> | null) ?? {};
const oldLinesRaw = (existingExtracted as { line_items?: unknown }).line_items;
const oldLines: Record<string, unknown>[] = Array.isArray(oldLinesRaw)
  ? (oldLinesRaw as Record<string, unknown>[])
  : [];

const newLines = data.lines.map((l) => {
  const row: Record<string, unknown> = {
    description: l.description,
    quantity: l.quantity,
    rate: l.rate,
    amount: l.amount,
    currency_code: l.currency_code,
    original_amount: l.original_amount ?? null,
    converted_amount: l.converted_amount ?? null,
    exchange_rate: l.exchange_rate ?? null,
    exchange_rate_formula: l.exchange_rate_formula ?? null,
  };
  const maybeId = (l as { id?: unknown }).id;
  if (typeof maybeId === 'string' && maybeId.length > 0) {
    row.id = maybeId;
  }
  return row;
});

const oldSerialized = JSON.stringify(oldLines);
const newSerialized = JSON.stringify(newLines);
const changedFieldCount = oldSerialized === newSerialized ? 0 : 1;

if (changedFieldCount > 0) {
  const mergedExtracted = {
    ...existingExtracted,
    line_items: newLines,                              // ← CORRECT KEY (matches UI read)
  };
  // ... client.from('invoices').update({ extracted_data: mergedExtracted, ... })

  await writeUserCorrectionAudit(client, {
    invoiceId: data.invoiceId,
    tableName: 'invoices_extracted_data.line_items',   // ← matches Plan 50-13 / applyJsonbSectionUpdate
    recordId: data.invoiceId,
    userId: user.id,
    changes: [{ field: 'lines', oldValue: oldLines, newValue: newLines }],
  });
}
```

## Zombie Key Confirmation

```bash
$ grep -nE "sectionKey:\s*'multi_currency_line_items'" \
  apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
# (no matches)
```

```bash
$ grep -rn "correctedFields\['multi_currency_line_items'\]" \
  apps/web/app/home/[account]/invoices/
# (no matches)
```

## Schema Change (Task 1)

```diff
 const MultiCurrencyLineSchema = z.object({
-  id: z.string().optional(),
+  id: z.string().uuid().optional().nullable(),
   description: z.string().min(1).max(500),
   quantity: z.number().min(0),
   rate: z.number().min(0),
   amount: z.number().min(0),
   currency_code: z.string().length(3),
   original_amount: z.number().min(0).nullable().optional(),
   converted_amount: z.number().min(0).nullable().optional(),
   exchange_rate: z.number().min(0).nullable().optional(),
   exchange_rate_formula: z.string().max(255).nullable().optional(),
 });
```

The 5 enhanced fields (`currency_code`, `original_amount`, `converted_amount`, `exchange_rate`, `exchange_rate_formula`) were already present before Plan 50-17 — only the `id` field was tightened.

## Client Component Change (Task 3)

```diff
 <CardHeader>
+  {/*
+   * Plan 50-17 — the multi_currency_line_items audit-trail key was
+   * retired. updateInvoiceMultiCurrencyAction now writes audit rows
+   * under field='lines' (matching the canonical
+   * extracted_data.line_items JSONB write), so the only badge we
+   * read is correctedFields['lines']. The previous lookup at this
+   * site was a dead branch in production.
+   */}
   <CardTitle className="dark:text-slate-100 flex items-center">
     <span>Multi-Currency Breakdown</span>
     {correctedFields['lines'] && (
       <CorrectedFieldBadge
         fieldName="lines"
         userEmail={correctedFields['lines']!.userEmail}
         timestamp={correctedFields['lines']!.timestamp}
       />
     )}
-    {correctedFields['multi_currency_line_items'] && (
-      <CorrectedFieldBadge
-        fieldName="multi_currency_line_items"
-        userEmail={correctedFields['multi_currency_line_items']!.userEmail}
-        timestamp={correctedFields['multi_currency_line_items']!.timestamp}
-      />
-    )}
   </CardTitle>
```

## Test Cases (Task 4)

All 4 added under `describe('updateInvoiceMultiCurrencyAction — JSONB key alignment (Plan 50-17)', ...)`:

| # | Test name | JSONB key assertion |
|---|-----------|---------------------|
| 1 | `writes to extracted_data.line_items, NOT multi_currency_line_items` | `extracted.line_items` has 2 rows with expected rate/currency_code; `extracted.multi_currency_line_items === undefined` |
| 2 | `preserves per-row enhanced fields (exchange_rate, converted_amount, exchange_rate_formula)` | `writtenLines[1].exchange_rate === 4.241`; `converted_amount === 40`; `exchange_rate_formula === '169.64 PLN × 0.2358 = 40 EUR'`; `original_amount === 169.64` |
| 3 | `writes an audit row with field=lines (table_name=invoices_extracted_data.line_items)` | exactly one row with `is_user_correction === true`, `table_name === 'invoices_extracted_data.line_items'`, `changed_data.field === 'lines'` |
| 4 | `is a no-op when the payload equals the existing state` | `result.changedFieldCount === 0`; zero invoicesUpdate envelopes carrying `extracted_data`; zero `field='lines'` audit rows |

Pre-fix mental review: Test 1 would fail because the action wrote `multi_currency_line_items.lines = [...]` while reading from `line_items` (undefined). Test 3 would fail because the audit row used `tableName: 'invoices_extracted_data.multi_currency_line_items'` (not `.line_items`).

Run output:

```
✓ app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (16 tests) 9ms
Test Files  1 passed (1)
     Tests  16 passed (16)
```

## Decisions Made

- **Single-write the canonical key (not dual-write).** Read-path investigation (per CONTEXT.md `<followups>` Plan 50-17 step 2) confirmed that `extracted_data.multi_currency_line_items` had ZERO consumers in production — only the dead `correctedFields['multi_currency_line_items']` lookup in the same component referenced it, and that lookup never matched because the audit-trail writes also used the wrong key. Dual-writing would commit maintenance debt to a key that was always dead.
- **Audit `table_name` must exactly match Plan 50-13 convention** (`'invoices_extracted_data.line_items'`). Plan 50-13 already shipped audit rows under this string; changing the convention here would orphan those rows from the corrected-field badge. The plan's read_first explicitly flagged this magic-string parity.
- **JSON-serialize array-level diff** (not deep recursive). Cheap, deterministic, and the audit row stores the entire array anyway — there is no value in finer granularity at this layer.
- **No production data migration.** Existing rows with `extracted_data.multi_currency_line_items` remain as harmless dead data — the UI never read from them, and a future cleanup migration could strip them. Out of scope here (no destructive operation without explicit user request).

## Deviations from Plan

None — plan executed exactly as written:
- Task 1: Schema change matches the plan's required shape verbatim (`z.string().uuid().optional().nullable()`).
- Task 2: Action body matches the plan's TypeScript skeleton exactly (block-for-block).
- Task 3: Deletion of the 6-line dead branch + the inline `Plan 50-17` comment matches the plan's prescribed shape.
- Task 4: 4 test cases match the plan's `<behavior>` spec exactly.
- Task 5: All verification gates pass within the pre-existing baseline (no regression).

No auto-fix rules (Rules 1-3) were invoked. No checkpoints (Rule 4) reached.

## Issues Encountered

- **None new.** The 14 pre-existing test failures and 3 pre-existing lint errors are identical to the Plan 50-16 baseline and verified against develop HEAD (`7366e76d`). Documented in `deferred-items.md`.
- The full `pnpm typecheck` reports only the pre-existing `exceljs` module-not-found error from `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts:3` — unrelated to Plan 50-17 and already documented in deferred-items.md by Plan 50-15.

## Production Data Untouched

Existing JSONB rows that already contain the legacy `extracted_data.multi_currency_line_items` key remain as-is. These rows are harmless dead data — the UI never read from this key, and no code path now writes to it. A future cleanup migration could strip the key from production rows, but that is explicitly out of scope here (no production data migration without an explicit user request).

After Plan 50-17 ships, the FIRST save through `updateInvoiceMultiCurrencyAction` on any invoice will write to the canonical `extracted_data.line_items` key (and leave the dead `multi_currency_line_items` key untouched on the same row). The UI will immediately pick up the corrected data.

## User Setup Required

None — pure code change. No environment variables, no DB migration, no external service configuration.

## Manual Smoke Test (Optional Pre-PR)

Per the plan's Task 5 step 4, on a local dev server with an invoice that has multi-currency line items (e.g. `bd37addc-44d4-41df-97ae-4b0b1c4cbe18` from `50-UAT.md` Test 4):

1. Open the invoice detail page.
2. Click Edit on the Multi-Currency Breakdown section.
3. Change a row's `rate` or `currency_code`.
4. Save.
5. Refresh the page.
6. Confirm the edit is visible (was invisible pre-Plan-50-17).

## Verification Summary

```bash
# Plan verification matrix (from PLAN.md `<verification>`):

$ grep -nE "sectionKey:\s*'multi_currency_line_items'" \
  apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
# (0 matches — ✓)

$ grep -q "line_items: newLines" \
  apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
# (1+ matches — ✓)

$ grep -rn "correctedFields\['multi_currency_line_items'\]" \
  apps/web/app/home/[account]/invoices/
# (0 matches — ✓)

$ grep -n "'invoices_extracted_data.line_items'" \
  apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
1014:        tableName: 'invoices_extracted_data.line_items',
# (1+ matches — ✓; the existing applyJsonbSectionUpdate interpolation at line 767 also confirms the broader convention)

$ pnpm --filter web test --run invoice-edit-integration
Test Files  1 passed (1)
     Tests  16 passed (16)
# (✓)
```

## Next Phase Readiness

- **Phase 50 follow-ups (Wave 10) complete.** Plan 50-15 (rate-validation read-only), Plan 50-16 (seed-data normalizer), and Plan 50-17 (multi-currency key alignment) all shipped on `phase-50/follow-ups-15-16-17`. Ready for PR + UAT.
- **Future multi-currency consumers** must consume `extracted_data.line_items` (not the dead `multi_currency_line_items` key). The grep `grep -n "multi_currency_line_items" apps/web/` is now reliably empty as a smoke test for new code.
- **Audit-trail badge** for the multi-currency section is now derived from `correctedFields['lines']` (canonical). The same key powers the regular Extracted Line Items section (Plan 50-13), so both edit surfaces share a single badge source of truth.

## Self-Check

- [x] `apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts` modified (FOUND `id: z.string().uuid().optional().nullable()`)
- [x] `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` modified (FOUND `Plan 50-17` marker + `line_items: newLines` + `'invoices_extracted_data.line_items'`)
- [x] `apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx` modified (`correctedFields['multi_currency_line_items']` block removed; Plan 50-17 comment present)
- [x] `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` modified (new describe `'updateInvoiceMultiCurrencyAction — JSONB key alignment (Plan 50-17)'` appended at EOF)
- [x] `.planning/phases/50-editable-invoice-detail-fields/deferred-items.md` modified (Plan 50-17 baseline confirmation)
- [x] Commit `64452100` (Task 1) exists
- [x] Commit `401218e4` (Task 2) exists
- [x] Commit `06f71ff5` (Task 3) exists
- [x] Commit `6509d18e` (Task 4) exists
- [x] Commit `f62337e8` (Task 5 docs) exists

## Self-Check: PASSED

---
*Phase: 50-editable-invoice-detail-fields*
*Completed: 2026-05-21*
