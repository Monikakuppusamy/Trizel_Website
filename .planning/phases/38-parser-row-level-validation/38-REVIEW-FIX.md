---
phase: 38-parser-row-level-validation
fixed_at: 2026-04-24T00:00:00Z
review_path: .planning/phases/38-parser-row-level-validation/38-REVIEW.md
iteration: 1
findings_in_scope: 2
fixed: 2
skipped: 0
status: all_fixed
---

# Phase 38: Code Review Fix Report

**Fixed at:** 2026-04-24
**Source review:** `.planning/phases/38-parser-row-level-validation/38-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 2 (Critical: 0, Warning: 2)
- Fixed: 2
- Skipped: 0

Info-level findings (IN-01..IN-06) are out of scope for this iteration's `critical_warning` fix policy and were not addressed.

## Fixed Issues

### WR-01: Date object stringified to UTC ISO in text columns can produce off-by-one local dates

**Files modified:** `apps/web/lib/utils/date-parse.ts`, `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`
**Commit:** ff037267
**Applied fix:**
- Extracted the local-timezone Date formatter into a new exported helper `formatDateLocal(date: Date): string` in `date-parse.ts`, so the same component-extraction logic used by the native-Date bypass branch of `parseTemplateDate` is available to other callers.
- Refactored the Date-bypass branch of `parseTemplateDate` to delegate to `formatDateLocal` (behavior-preserving, removes the ad-hoc `pad` closure).
- Updated the text-column coercion in `validateRow` (po-upload-actions.ts) to call `formatDateLocal(value)` instead of `value.toISOString()`. Date cells that land in text-typed columns now serialize to the user-visible local-day YYYY-MM-DD rather than a UTC-midnight ISO string, eliminating the off-by-one hazard for audit trails.
- Verified via `vitest run` on `po-upload-actions.validate.test.ts`: all 46 tests still pass.

### WR-02: Numeric coercion conditional silently treats every non-`qty` numeric column as `unit_price`

**Files modified:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`
**Commit:** 014a2372
**Applied fix:**
- Rewrote the `column.type === 'number'` block to dispatch explicitly on `column.key` via an if/else-if/else chain. The `qty` and `unit_price` branches now each set their own `regex`, `validityRule`, and `errorMessage` local variables (no implicit "any other numeric key falls through to unit_price" semantics).
- Added a `never`-guarded default branch (`const _exhaustive: never = column`) that provides compile-time protection: if a new numeric column is added to `PO_TEMPLATE_COLUMNS`, the narrowing of `column` to `never` in this branch breaks, the assignment fails typecheck, and the PR author is forced to extend the dispatch.
- Added a defence-in-depth runtime throw with the offending key name for cases where the compile-time guard is bypassed (e.g. future widening of the column typing).
- Verified via `npx tsc --noEmit` (zero errors on `po-upload-actions.ts`) and via `vitest run` (46/46 tests pass).

## Skipped Issues

_None._

---

_Fixed: 2026-04-24_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
