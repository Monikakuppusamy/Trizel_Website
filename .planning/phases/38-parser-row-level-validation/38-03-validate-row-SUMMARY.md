---
phase: 38-parser-row-level-validation
plan: "03"
subsystem: purchase-orders/parser
tags: [validation, parser, po-upload, row-validator, vitest]
dependency_graph:
  requires:
    - "38-01: apps/web/lib/utils/date-parse.ts (parseTemplateDate)"
    - "37: RawRow + extractPoRows from po-upload-actions.ts"
    - "33: PO_TEMPLATE_COLUMNS + REQUIRED_KEYS + PoTemplateRow from po-template-config.ts"
  provides:
    - "RowError type exported from po-upload-actions.ts"
    - "ValidatedRow type exported from po-upload-actions.ts"
    - "validateRow(raw: RawRow): ValidatedRow exported from po-upload-actions.ts"
  affects:
    - "Phase 39: groupByPoNumber will iterate ValidatedRow[] — must aggregate both errors[] and warnings[]"
    - "Phase 40: review grid renders errors[] (destructive) and warnings[] (amber) separately"
    - "Phase 41: confirmPoUpload UPSERTs rows where parsed !== null and owning PO has no errors"
tech_stack:
  added: []
  patterns:
    - "Config-driven iteration over PO_TEMPLATE_COLUMNS for type dispatch"
    - "Separate errors[]/warnings[] arrays (not severity discriminator)"
    - "Strict regex whitelists for numeric strings — no symbol stripping"
    - "parseTemplateDate shared util for all date coercion"
key_files:
  modified:
    - path: "apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts"
      change: "Appended RowError type, ValidatedRow type, stripRequiredMarker helper, validateRow function; updated imports"
  created:
    - path: "apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts"
      change: "46-test vitest suite covering all 6 ROADMAP Phase 38 success criteria"
decisions:
  - "D-10: optional-field type errors emit RowError but do NOT force parsed:null — preserves confirmed behavior via boolean test on 'revision'"
  - "D-12: currency lowercased input normalizes silently to uppercase; warning only on non-ISO-4217 shape after normalization"
  - "D-16: error messages are static literals — no user input reflected back (T-38-09 accepted)"
  - "Pre-existing typecheck errors in charge-templates are out of scope (deviation scope boundary)"
metrics:
  duration: "174 seconds (~3 minutes)"
  completed: "2026-04-24"
  tasks_completed: 2
  tasks_total: 2
  files_modified: 1
  files_created: 1
  test_count: 46
  test_pass: 46
---

# Phase 38 Plan 03: validate-row Summary

**One-liner:** Per-row validator with strict regex numeric coercion, shared date parser, and dual errors[]/warnings[] channels — the engine behind UPLD-03 inline error surfacing.

## Exports Added to po-upload-actions.ts

```typescript
export type RowError = {
  field: string;   // raw column key (D-15)
  message: string; // D-16 literal
};

export type ValidatedRow = {
  rowNumber: number;
  parsed: PoTemplateRow | null; // null iff any required field missing/type-invalid (D-10)
  errors: RowError[];           // blocking — Phase 41 skips rows with errors
  warnings: RowError[];         // informational — Confirm Upload stays enabled (D-13)
};

export function validateRow(raw: RawRow): ValidatedRow;
```

**New imports added to po-upload-actions.ts:**
- `parseTemplateDate` from `~/lib/utils/date-parse` (Plan 01 shared util)
- `REQUIRED_KEYS`, `type PoTemplateRow` added to the existing `./po-template-config` import

**New module-local constants:**
- `ISO_4217_REGEX = /^[A-Z]{3}$/`
- `POSITIVE_INTEGER_REGEX = /^\d+$/`
- `NON_NEGATIVE_NUMBER_REGEX = /^\d+(\.\d+)?$/`

**Phase 37 code preserved verbatim:** `RawRow`, `getRawCell`, `extractPoRows`, `TEMPLATE_SHEET_NAME`, `HEADER_ROWS_TO_SKIP`.

## Test Suite: po-upload-actions.validate.test.ts

46 tests across 8 describe blocks, all passing.

| describe block | it count | What it covers |
|---|---|---|
| SC #1: exports + return shape | 2 | ValidatedRow shape, rowNumber preservation |
| SC #2: missing required fields | 5 | parsed=null, one-error-per-missing, no short-circuit, raw key as field, optional field no-error |
| SC #3: date parser + 32/13/2026 | 12 | All 10 accepted date variants → 2026-03-15; invalid date structured error |
| SC #4: numeric coercion | 19 | qty (10 cases) + unit_price (9 cases) pass/fail matrix |
| SC #5: currency ISO 4217 | 4 | Lowercase silent, mixed-case silent, non-ISO warning, missing-required error |
| SC #6: fully valid row | 1 | parsed PoTemplateRow, errors [], warnings [] |
| D-04: DD-Mon year imputation | 1 | Current year imputed, warning emitted, errors [] |
| D-10: optional-field type error | 1 | Boolean on optional field → error but parsed not null |
| UPLD-03 spec example | 1 | 32/13/2026 explicitly named per ROADMAP |

## UPLD-03 → Phase 38 SC Traceability

| ROADMAP SC | Description | Test coverage |
|---|---|---|
| SC #1 | RowError + ValidatedRow exported from po-upload-actions.ts | "SC #1: exports + return shape" (2 tests) |
| SC #2 | Missing required field → parsed:null + RowError per missing field | "SC #2: missing required fields" (5 tests) |
| SC #3 | All date format variants parse; 32/13/2026 → structured error | "SC #3: date parser" (12 tests) + UPLD-03 spec (1 test) |
| SC #4 | qty positive integer; unit_price non-negative; exact error strings | "SC #4: numeric coercion" (19 tests) |
| SC #5 | currency non-ISO-4217 → warning (non-blocking); lowercase → silent normalize | "SC #5: currency ISO 4217" (4 tests) |
| SC #6 | Fully valid row → parsed filled, errors [], warnings [] | "SC #6: fully valid row" (1 test) |

## Run Outcomes

- **pnpm --filter web typecheck:** Pre-existing errors in charge-templates (unrelated to this plan). No new errors introduced — confirmed via git stash comparison.
- **pnpm --filter web test --run po-upload-actions.validate:** 46/46 passed, 527ms total.

## Findings Affecting Phase 39

- **ValidatedRow.warnings[] must be aggregated by Phase 39's grouper.** The `groupByPoNumber` function must collect `warnings[]` from each row alongside `errors[]` when building the `ParsedPo` level. Phase 40's review grid renders them separately; Phase 41's upsert gate checks only `errors[]` (D-13: warnings do not block upsert). Phase 39's planner should explicitly address warnings aggregation in its grouper contract.

## Deviations from Plan

None — plan executed exactly as written. The pre-existing charge-templates typecheck errors are logged here as out-of-scope discoveries (deviation scope boundary rule — pre-existing, unrelated files).

## Self-Check: PASSED

- [x] `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` — file exists and exports RowError, ValidatedRow, validateRow
- [x] `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts` — file exists with 46 passing tests
- [x] Commit `ed73e23d` exists (feat: implementation)
- [x] Commit `696087fa` exists (test: suite)
