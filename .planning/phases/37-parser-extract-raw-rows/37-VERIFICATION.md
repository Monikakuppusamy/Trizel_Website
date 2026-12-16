---
phase: 37-parser-extract-raw-rows
verified: 2026-04-24T16:00:00Z
status: passed
score: 11/11 must-haves verified
overrides_applied: 0
---

# Phase 37: Parser — Extract Raw Rows Verification Report

**Phase Goal:** A pure extraction step that loads an XLSX buffer, skips the four header rows, skips silently-blank intermediate rows, and returns one `RawRow` per data row — preserving the original 1-indexed row number for downstream error reporting. No validation, no coercion, no grouping.
**Verified:** 2026-04-24
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | `extractPoRows(buffer: Buffer): RawRow[]` exported from `po-upload-actions.ts` | VERIFIED | `grep "export function extractPoRows"` returns exact signature; `grep "export type RawRow"` confirms type export |
| 2 | Loads first sheet, skips rows 1–4, starts mapping at row 5 | VERIFIED | `HEADER_ROWS_TO_SKIP = 4`; loop starts at `r = HEADER_ROWS_TO_SKIP`; Test 1 confirms `rowNumbers[0] === 5` |
| 3 | Cells mapped via column index → `PO_TEMPLATE_COLUMNS[i].key`; values as-is; Col O skipped | VERIFIED | `.forEach((column, c) =>` uses config-derived keys; no `String(` / `Number(` / `new Date(`; iteration bound is `PO_TEMPLATE_COLUMNS.length` (14), not `range.e.c` |
| 4 | Fully-blank rows silently filtered | VERIFIED | `Object.values(cells).every((v) => v === undefined)` guard; Test 1 (blanks absent from rowNumbers), Test 6 (whitespace-only row returns []) |
| 5 | `rowNumber` is 1-indexed native XLSX row number | VERIFIED | `rowNumber: r + 1`; Test 1 asserts `rowNumbers === [5,6,7,8,9,10,11,12,13,14,16,17,18,19,20]` — gaps at 15 and 21 prove blank rows were skipped, not synthetically counted |
| 6 | 3 POs × 5 line items + 2 blanks → exactly 15 RawRow | VERIFIED | Test 1 passes: `expect(result).toHaveLength(15)` |
| 7 | All 14 keys present on every emitted row (undefined sentinel for missing cells) | VERIFIED | Test 7 confirms all 14 keys, `po_number === 'PO-001'`, all others `=== undefined` |
| 8 | `rowNumber` jumps for blank rows (proves authenticity) | VERIFIED | Test 1 rowNumbers array has gaps at 15 and 21 |
| 9 | Header-only buffer returns [] without throwing | VERIFIED | Test 4 passes: `expect(extractPoRows(buf)).toEqual([])` |
| 10 | Malformed buffer throws `Error('Invalid XLSX file', { cause })`; empty workbook throws `Error('Workbook has no sheets')` | VERIFIED | Test 5 passes: `toThrow('Invalid XLSX file')` + `.cause` defined; `!sheetName` and `!ws` guards throw 'Workbook has no sheets' |
| 11 | `pnpm --filter web typecheck` passes with zero new errors | VERIFIED | Typecheck output contains zero references to `po-upload-actions.ts`; only pre-existing charge-templates errors present |

**Score:** 11/11 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` | RawRow type + extractPoRows function | VERIFIED | 125 lines; opens with `import 'server-only'`; exports exactly `RawRow` and `extractPoRows` |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.extract.test.ts` | 8-test vitest suite | VERIFIED | 220 lines; 8 `it(` blocks; all pass |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `po-upload-actions.ts` | `po-template-config.ts` | `import { PO_TEMPLATE_COLUMNS } from './po-template-config'` | WIRED | Import present at line 5; `PO_TEMPLATE_COLUMNS.forEach` at line 107 |
| `po-upload-actions.ts` | xlsx package read API | `XLSX.read(buffer, { type: 'buffer', cellDates: true, cellNF: false, cellFormula: false })` | WIRED | Present at lines 69–74; options match plan spec exactly |
| extractPoRows sheet lookup | Phase 34 template contract ('Template') | `const TEMPLATE_SHEET_NAME = 'Template'` with `SheetNames[0]` fallback | WIRED | Line 7 defines literal; lines 80–82 implement name-first lookup with fallback |

### Data-Flow Trace (Level 4)

Not applicable. `po-upload-actions.ts` is a pure synchronous function with no DB queries or render surface — it transforms a Buffer into a data structure. No data-flow trace needed.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| All 8 unit tests pass | `pnpm exec vitest run` (filtered to extract test) | `8 passed (8)` in 32ms | PASS |
| Typecheck clean | `pnpm --filter web typecheck` | Zero references to `po-upload-actions.ts` in output | PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| UPLD-02-enabler | 37-01-PLAN.md | Enabler — feeds UPLD-02 by making the row stream available to Phase 38 validation | SATISFIED (enabler) | `extractPoRows` produces `RawRow[]` with all 14 keys + 1-indexed rowNumber; Phase 38 can import and consume immediately |

Note: Phase 37 is declared an enabler (no direct user-facing REQ). UPLD-02 itself is mapped to Phases 39 and 40 in REQUIREMENTS.md traceability table. No orphaned requirement IDs found for Phase 37.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `po-template-config.ts` | 64 | `TODO(phase-34): finalize row-indexed formula substitution` | Info | Pre-existing; unrelated to Phase 37; Phase 34 deliverable |

No anti-patterns found in Phase 37 files (`po-upload-actions.ts`, `po-upload-actions.extract.test.ts`). Specific checks performed:

- `'use server'` count: 0 (D-07 honored)
- `String(` count: 0 (no coercion, SC #3)
- `Number(` count: 0 (no coercion, SC #3)
- `new Date(` count: 0 (no coercion, SC #3)
- `getLogger` count: 0 (telemetry deferred to Phase 41)
- `revalidatePath` count: 0
- `MAIN_SHEET_NAME` count: 0 (private literal, not imported)
- `export type RawRow` count: 1
- `export function extractPoRows` count: 1
- `cellDates: true` present: yes
- `PO_TEMPLATE_COLUMNS.length` as iteration bound: yes (via `.forEach`)

### Human Verification Required

None. All success criteria are mechanically verifiable via tests and static analysis. The phase produces a pure server-side function with no UI surface, no external service integration, and no visual behavior.

### Gaps Summary

No gaps found. All 11 must-haves are verified. The implementation faithfully delivers:

1. The `RawRow` type and `extractPoRows(buffer: Buffer): RawRow[]` function as specified.
2. Correct header skip (rows 1–4), data start at row 5.
3. Config-driven column mapping with Col O ignored by construction.
4. Lenient blank-row filtering (whitespace-only counts as blank).
5. Authentic 1-indexed rowNumber preserving XLSX-native row position.
6. Exact 15-row output on the canonical 3-POs × 5-items + 2-blanks fixture.
7. All 14 keys present on every emitted row; `undefined` as the missing sentinel.
8. Correct error wrapping for malformed buffers; `[]` for valid-but-empty sheets.
9. Zero new typecheck errors.
10. All 8 unit tests pass.

The one plan deviation noted in the SUMMARY (`.forEach` instead of indexed `for` loop) produces identical observable behavior and passes all acceptance criteria — the REVIEW confirms this is info-level only.

---

_Verified: 2026-04-24T16:00:00Z_
_Verifier: Claude (gsd-verifier)_
