---
phase: 50-editable-invoice-detail-fields
plan: 16
subsystem: api
tags: [invoices, jsonb, normalizer, vitest, read-boundary, phase-50]

requires:
  - phase: 50-editable-invoice-detail-fields
    provides: "Phase 50 plans 50-01..50-13 — CurrencyLineItem canonical schema, inline edit form binding to rate/currency_code, dual-write of canonical shape into extracted_data.line_items"
provides:
  - "Read-boundary normalizer (`normalizeLineItem` / `normalizeLineItems`) mapping legacy JSONB field aliases (`unit_rate` → `rate`, `currency` → `currency_code`) to the canonical CurrencyLineItem shape on read"
  - "Wire-up at the sole invocation site (`invoice-detail-view.tsx`) so FX enrichment, edit form, and the dual-write all see the same shape"
  - "Vitest fixture proving round-trip preservation for INV-VAL-006/007/008 (no coercion to 0 / null)"
  - "Integration test asserting `updateInvoiceLineItemsAction` does not destroy legacy-shape values on save"
  - "Shared `buildClient` harness extension: full-payload capture (`calls.invoiceUpdate`) and post-mutation `current[]` tracking — reused by Plan 50-17"
affects: [phase-50-17-multi-currency-crud, future-extracted-data-readers]

tech-stack:
  added: []
  patterns:
    - "Read-boundary normalizer: map legacy JSONB aliases to canonical app-typed shape on read; module under `_lib/normalizers/`; sole invocation site at the server-component read boundary; idempotent on canonical input"

key-files:
  created:
    - "apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts"
    - "apps/web/app/home/[account]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts"
  modified:
    - "apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx"
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts"

key-decisions:
  - "Read-boundary normalizer (Option A) over seed migration (Option B): isomorphic for new uploads (idempotent) and legacy seed; no DB migration needed; production never carried the legacy shape so only seed invoices are affected"
  - "Canonical fields win when both alias and canonical are present — guarantees idempotency for already-canonical input and treats post-save state as source of truth on subsequent reads"
  - "Non-numeric unit_rate drops the field rather than coercing to 0 (and non-string currency drops rather than coercing to null) — silent coercion was the original data-loss bug; 0 must remain a legitimate edited value"
  - "Pass-through of every original field on the normalized object so `charge_code`, `segment`, `tax_info`, and any future extension fields survive the read-boundary transform unchanged"
  - "buildClient harness records the FULL invoice update payload in a new `calls.invoiceUpdate` (singular) array per the Wave 9/10 coordination contract; existing `calls.invoiceUpdates` array preserved for backward compat with all 11 pre-existing tests"

patterns-established:
  - "Read-boundary normalizer pattern (this is the first invocation in the codebase): module under `_lib/normalizers/`, accepts `unknown` input, returns canonical typed output, idempotent on already-canonical input, drops fields rather than coercing on type mismatch"

requirements-completed: [EDIT-06]

duration: 13min
completed: 2026-05-21
---

# Phase 50 Plan 16: Legacy Seed-Data Field Normalization Summary

**Read-boundary normalizer maps legacy `unit_rate`/`currency` JSONB aliases to canonical `rate`/`currency_code` so INV-VAL-006/007/008 survive an inline edit without silent coercion to 0/null**

## Performance

- **Duration:** 13 min 18 sec
- **Started:** 2026-05-21T10:01:56Z
- **Completed:** 2026-05-21T10:15:14Z
- **Tasks:** 5 (all 5 executed; Task 5 is verification-only)
- **Files created:** 2
- **Files modified:** 2

## Accomplishments

- New pure-data normalizer module under `_lib/normalizers/` exporting `normalizeLineItem(unknown) → CurrencyLineItem` and `normalizeLineItems(unknown[]) → CurrencyLineItem[]`.
- Single read-boundary wire-up in `invoice-detail-view.tsx` (between the JSONB cast and `enrichFxLineItems` / edit form / dual-write).
- 7 vitest cases covering legacy alias mapping, canonical-wins precedence, non-numeric/non-string drop, INV-VAL-006 round-trip, extra-field pass-through, and array helper.
- New integration test ("legacy seed shape (Plan 50-16)") asserts `updateInvoiceLineItemsAction` does NOT coerce `rate` to 0 or `currency_code` to null when a legacy-shape invoice flows through the form → save → dual-write path.
- `buildClient` harness extended with (a) `calls.invoiceUpdate` envelope-payload array and (b) post-mutation `current[]` state tracking on insert/update/delete — required by Plan 50-16's dual-write inspection and reusable by Plan 50-17 as-is.
- All 12 tests in `invoice-edit-integration.test.ts` pass (11 pre-existing unchanged + 1 new).
- All 7 vitest cases in `extracted-data.test.ts` pass, including the canary "drops a non-numeric unit_rate rather than coercing to 0" assertion that locks in the original bug fix.

## Task Commits

Each task was committed atomically:

1. **Task 1: Create normalizeLineItem normalizer module** — `534a2045` (feat)
2. **Task 2: Vitest fixture proving the round-trip preserves all legacy values** — `797b69aa` (test)
3. **Task 3: Wire normalizer into invoice-detail-view.tsx read boundary** — `c74ba5d1` (feat) — combined with TS2352 cast-through-unknown fix on test file that surfaced under full typecheck
4. **Task 4: Integration assertion — legacy-shape invoice survives a save round-trip** — `89accdcd` (test) — also extends shared `buildClient` harness
5. **Task 5: Final gate — full test suite + typecheck + lint** — verification only; no file changes

**Plan metadata:** (pending — final SUMMARY commit)

## Files Created/Modified

- `apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts` — new module with `normalizeLineItem` and `normalizeLineItems`.
- `apps/web/app/home/[account]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts` — 7-case vitest fixture (INV-VAL-006 legacy mapping, canonical idempotency, both-present precedence, NaN drop guard, full round-trip preservation, extra-field pass-through, array helper).
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx` — wire-up.
  - Before: `const rawLineItems: CurrencyLineItem[] = ((extracted_data...).line_items as CurrencyLineItem[] | undefined) ?? [];`
  - After: `const rawLineItemsUnsafe: unknown[] = ...; const rawLineItems: CurrencyLineItem[] = normalizeLineItems(rawLineItemsUnsafe);`
- `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` — new top-level `describe('updateInvoiceLineItemsAction — legacy seed shape (Plan 50-16)', ...)` block appended at end; `buildClient` extended with `calls.invoiceUpdate` envelope array and post-mutation `current[]` tracking.
- `.planning/phases/50-editable-invoice-detail-fields/deferred-items.md` — Plan 50-16 re-confirmed pre-existing typecheck/lint/test failures (out of scope per executor scope_constraint).

## Vitest Cases (Task 2)

| Case | Description | Assertion |
|------|-------------|-----------|
| 1 | maps unit_rate → rate and currency → currency_code (INV-VAL-006 Line 1) | `out.rate === 1200`, `out.currency_code === 'USD'`, legacy keys absent |
| 2 | identity-preserving for canonical input | `out.rate === 99`, `out.currency_code === 'EUR'` |
| 3 | prefers canonical fields when both are present | `out.rate === 99`, `out.currency_code === 'EUR'` (canonical wins) |
| 4 | drops a non-numeric unit_rate rather than coercing to 0 | `out.rate` undefined and **not** 0 — canary for the original bug |
| 5 | preserves all original values on round-trip (INV-VAL-006 line items array) | both items: `rate`, `currency_code`, `amount` preserved exactly |
| 6 | passes through extra non-canonical fields (charge_code, segment) | `charge_code === '2001'`, `segment === 'PTP'` |
| 7 | applies per-item normalization across a mixed array | array element 0 rate=1200, element 1 rate=99 |

## Integration Test (Task 4)

`describe('updateInvoiceLineItemsAction — legacy seed shape (Plan 50-16)') > 'preserves rate and currency_code through the dual-write (no coercion to 0/null)'`

Captured `extracted_data.line_items[0]` payload from the dual-write (assertion target):

```jsonc
{
  "id": "inserted-li-0",
  "description": "Basic Ocean Freight",
  "quantity": 1,
  "rate": 1200,            // canonical — NOT 0
  "amount": 1200,
  "currency_code": "USD",  // canonical — NOT null
  "original_amount": null,
  "converted_amount": null,
  "exchange_rate": null,
  "exchange_rate_formula": null
}
```

Assertions:
- `newLineItems[0].rate === 1200` (would fail at `0` under the pre-fix bug)
- `newLineItems[0].currency_code === 'USD'` (would fail at `null` under the pre-fix bug)
- `newLineItems[0].rate !== 0` (canary)
- `newLineItems[0].currency_code !== null` (canary)

## Decisions Made

- **Option A read-boundary normalizer over Option B seed migration:** CONTEXT.md `<followups>` explicitly endorsed Option A (single source of truth, no migration, isomorphic for canonical input). Production never carried the legacy shape — only seed data did — so a one-shot SQL migration would be local-only churn while the normalizer carries forward as a defensive read-boundary contract for future readers.
- **Canonical wins on both-present input:** Idempotent on canonical input (new uploads); also ensures that any Phase 50 save that has propagated canonical values back into a row is treated as the source of truth on subsequent reads.
- **Drop, do not coerce:** Non-numeric `unit_rate` and non-string `currency` drop the field rather than producing 0 / null. This is the canary against the original bug; 0 is a legitimate user-edited value.
- **Sole invocation site at the server-component read boundary:** Future maintainers MUST go through the normalizer rather than adding ad-hoc mappings elsewhere. The line `import { normalizeLineItems } from '../../_lib/normalizers/extracted-data';` in `invoice-detail-view.tsx` is the sole grep target.
- **Harness extension shape (`calls.invoiceUpdate`, singular):** Plan 50-17 Task 4 expects this exact name per the cross-plan coordination contract. Existing `calls.invoiceUpdates` (plural, raw payload) preserved unchanged for backward compat with all 11 pre-existing assertions.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Test file `as Record<string, unknown>` casts produced TS2352**
- **Found during:** Task 3 (full `pnpm --filter web typecheck`)
- **Issue:** Plan's Task 2 skeleton used direct `as Record<string, unknown>` casts on `CurrencyLineItem`; strict tsc rejected ("Index signature for type 'string' is missing in type 'CurrencyLineItem'").
- **Fix:** Cast through `unknown` first: `as unknown as Record<string, unknown>` (4 sites in `extracted-data.test.ts`). Same idiom we used in the normalizer's own `return out as unknown as CurrencyLineItem`.
- **Files modified:** `extracted-data.test.ts`
- **Verification:** `pnpm --filter web typecheck` returns only pre-existing `exceljs` error (deferred-items).
- **Committed in:** `c74ba5d1` (Task 3 commit).

**2. [Rule 3 - Blocking] `buildClient` harness needed post-mutation state tracking**
- **Found during:** Task 4 (initial integration test failure: `Cannot read properties of undefined (reading 'rate')`).
- **Issue:** The plan's Task 4 assumed the harness already returned post-mutation state on re-SELECT. It did not — the existing `current` array was static through the action's full lifecycle. The dual-write at `invoice-edit-actions.ts:601` re-SELECTs `invoice_line_items` after the mutation and uses that to build the JSONB write payload; with the stale empty `current[]`, the JSONB was written with `line_items: []` and the assertion failed.
- **Fix:** Extended `invoice_line_items` mock in `buildClient` to mutate `current[]` on insert/update/delete so the post-mutation re-SELECT returns accurate state. Existing tests (S6/S7/S8) do not inspect the dual-write payload, so the change is additive — all 11 pre-existing tests still pass.
- **Files modified:** `invoice-edit-integration.test.ts`
- **Verification:** 12/12 tests in the file pass.
- **Committed in:** `89accdcd` (Task 4 commit).

---

**Total deviations:** 2 auto-fixed (1 bug — strict-mode cast, 1 blocking — shared harness state tracking)
**Impact on plan:** Both fixes are local to the test layer. The harness extension is the shared foundation Plan 50-17 will reuse as-is per the Wave 9/10 coordination contract. No scope creep into production code beyond the planned wire-up.

## Issues Encountered

- Pre-commit hook reports the pre-existing `exceljs` typecheck error and `extraction-actions.test.ts:268` test failure on every commit (logged as `Failed: web#typecheck`). These are NOT caused by Plan 50-16 and are recorded in `deferred-items.md`. Hooks let the commits through; the underlying file changes are clean.
- Full `pnpm --filter web test --run "app/home/[account]/invoices/"` reports `14 failed | 433 passed (447)` — identical to the base commit `44069757` per `git stash -u && pnpm test ...; git stash pop` verification. All 14 failures live in unrelated component / hook / collection-time files (extraction-preview, bulk-operations, several invoice-detail child component test files that fail to collect via `approval-actions.ts` import). Documented in `deferred-items.md`.

## Production Data Untouched

The normalization is in-memory only. The persisted JSONB on disk (the rows in `invoices.extracted_data.line_items` for INV-VAL-006/007/008) remains in its legacy `unit_rate` / `currency` shape until a user makes an edit that triggers the Phase 50-13 dual-write. That dual-write now writes the canonical shape (because the form is wired to the normalized read), so the first save converts the row in-place. No migration, no script, no destructive operation.

## User Setup Required

None — pure code change; no environment variables, no DB migration, no external service configuration.

## Next Phase Readiness

- **Plan 50-17 unblocked:** The `buildClient` harness extension (Task 4) is the shared foundation. Plan 50-17 will append a second describe block below 50-16's append-point in `invoice-edit-integration.test.ts` and reuse `calls.invoiceUpdate` to verify the multi-currency CRUD JSONB key alignment.
- **Future read-boundary work:** Any new consumer of `extracted_data.line_items` must import from `_lib/normalizers/extracted-data.ts`. This is now the documented pattern.

## Self-Check

- [x] `apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts` exists (FOUND)
- [x] `apps/web/app/home/[account]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts` exists (FOUND)
- [x] `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx` modified (FOUND `normalizeLineItems` import + call)
- [x] `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` modified (FOUND Plan 50-16 describe block)
- [x] Commit `534a2045` (Task 1) exists
- [x] Commit `797b69aa` (Task 2) exists
- [x] Commit `c74ba5d1` (Task 3) exists
- [x] Commit `89accdcd` (Task 4) exists

## Self-Check: PASSED

---
*Phase: 50-editable-invoice-detail-fields*
*Completed: 2026-05-21*
