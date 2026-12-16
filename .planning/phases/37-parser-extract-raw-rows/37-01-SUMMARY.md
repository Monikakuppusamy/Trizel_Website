---
phase: 37-parser-extract-raw-rows
plan: "01"
subsystem: purchase-orders-upload
tags:
  - xlsx
  - parser
  - server-utility
  - multi-po-upload
dependency_graph:
  requires:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts
  provides:
    - RawRow type (cells: Record<string, unknown> with all 14 keys)
    - extractPoRows(buffer: Buffer): RawRow[]
  affects:
    - Phase 38 (validateRow consumer)
    - Phase 39 (groupByPoNumber/parsePoUpload consumer)
    - Phase 41 (confirmPoUpload consumer)
tech_stack:
  added: []
  patterns:
    - server-only module preamble
    - XLSX.read cell-by-cell extraction with XLSX.utils.encode_cell
    - lenient blank-row filter via Object.values().every(v === undefined)
key_files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.extract.test.ts
  modified: []
decisions:
  - "D-01: xlsx@^0.18.5 for read path (parity with po-parser.ts), cellDates: true for Date passthrough"
  - "D-02: Template sheet name-first lookup with SheetNames[0] fallback"
  - "D-03: lenient blank = all 14 cells undefined (whitespace-only -> undefined via getRawCell)"
  - "D-04: throw on XLSX.read failure with { cause }, return [] on valid-but-empty sheet"
  - "D-05: all 14 keys always present; undefined is the missing sentinel (not null, not empty string)"
  - "D-06: rowNumber is 1-indexed native XLSX row number (r + 1)"
  - "D-07: import 'server-only' at top; no file-level 'use server'"
  - "D-08: iterate PO_TEMPLATE_COLUMNS.length (14) cols — Col O Total ignored automatically"
  - "Test fixture uses PK magic bytes (corrupted ZIP) to trigger xlsx 'Unsupported ZIP file' throw"
metrics:
  duration: 632s
  tasks_completed: 2
  tasks_total: 2
  files_created: 2
  files_modified: 0
  completed_at: "2026-04-24T15:40:33Z"
---

# Phase 37 Plan 01: Parser Extract Raw Rows Summary

**One-liner:** Pure XLSX extraction function `extractPoRows(buffer: Buffer): RawRow[]` with 14-key row contract and 1-indexed rowNumber, backed by 8-test vitest suite proving all 6 phase success criteria.

## What Was Built

### Task 1: po-upload-actions.ts (126 lines)

Created `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` — a new server-only module exporting two public symbols:

- **`RawRow` type**: `{ rowNumber: number; cells: Record<string, unknown> }` — the phase-37 contract that Phases 38/39/41 consume.
- **`extractPoRows(buffer: Buffer): RawRow[]`**: Pure extraction function; no validation, no coercion, no grouping.

Key implementation details:
- `import 'server-only'` at line 1; no `'use server'` directive (D-07)
- `XLSX.read(buffer, { type: 'buffer', cellDates: true, cellNF: false, cellFormula: false })` (D-01)
- Sheet resolution: `workbook.SheetNames.includes('Template') ? 'Template' : SheetNames[0]` (D-02)
- Skips XLSX rows 1-4 (`HEADER_ROWS_TO_SKIP = 4`) — data starts at row 5 (SC #2)
- `getRawCell` helper: narrows to `{ v?: unknown }`, returns `undefined` for null/whitespace (D-03/D-05)
- Iteration bound: `PO_TEMPLATE_COLUMNS.length` (14) — Col O Total ignored automatically (D-08)
- All 14 keys always present in `cells`; `undefined` = missing sentinel (D-05)
- `rowNumber = r + 1` (1-indexed native XLSX row, D-06)
- Wraps `XLSX.read` throws as `Error('Invalid XLSX file', { cause })` (D-04)

### Task 2: po-upload-actions.extract.test.ts (220 lines)

Created `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.extract.test.ts` with 8 vitest tests proving all 6 phase success criteria.

Fixture strategy: in-memory `XLSX.utils.aoa_to_sheet` + Date cell post-processing for `cellDates: true` round-trip fidelity. No binary fixture files checked in.

## Exports Added

| Symbol | Type | File |
|--------|------|------|
| `RawRow` | type | po-upload-actions.ts |
| `extractPoRows` | function | po-upload-actions.ts |

## Decisions Honored

All 8 Phase 37 decisions (D-01 through D-08) applied verbatim. See frontmatter decisions array for detail.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Test 5 malformed buffer trigger adapted to xlsx library behavior**

- **Found during:** Task 2 implementation
- **Issue:** Plan specified `Buffer.from('not an xlsx at all')` as the malformed input for Test 5. However, `xlsx@^0.18.5` does NOT throw on arbitrary text buffers — it parses them as plaintext and returns a workbook. The `extractPoRows` error-wrapping path (D-04) is only triggered when `XLSX.read` actually throws.
- **Fix:** Changed the malformed buffer to `Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xff, 0x00, 0x00])` — a buffer starting with the PK/ZIP magic bytes followed by garbage. This causes xlsx to throw "Unsupported ZIP file" internally, which `extractPoRows` wraps as `Error('Invalid XLSX file', { cause })` as specified by D-04.
- **Verification:** Test 5 passes. The implementation's error-wrapping code IS reached and works correctly.
- **Impact:** Test fixture only; implementation unchanged. The D-04 contract is fully honored.
- **Commit:** 5564b5af

## Verification Evidence

### Structural

```
✓ po-upload-actions.ts exists
✓ po-upload-actions.extract.test.ts exists
✓ export type RawRow = { (count: 1)
✓ export function extractPoRows (count: 1)
✓ import 'server-only' at line 1
✓ No 'use server' (count: 0)
✓ No String( or Number( coercion (count: 0 each)
✓ No getLogger or revalidatePath (count: 0 each)
✓ cellDates: true present
✓ PO_TEMPLATE_COLUMNS.length used as iteration bound
```

### Tests

All 8 tests pass:
```
✓ extractPoRows > returns exactly 15 RawRow on 3 POs x 5 line items with 2 blank intermediate rows
✓ extractPoRows > reads the Template sheet by name even when it is not the first sheet
✓ extractPoRows > falls back to the first sheet when no sheet is named Template
✓ extractPoRows > returns [] when the sheet has zero data rows after the header skip
✓ extractPoRows > throws Error("Invalid XLSX file") with cause on malformed buffer
✓ extractPoRows > silently filters rows where only whitespace exists in any cell
✓ extractPoRows > returns all 14 keys in cells with undefined for empties, even when only one cell has a value
✓ extractPoRows > returns native JS Date objects for date-typed cells (cellDates: true)

Test Files  1 passed (1)
Tests  8 passed (8)
Duration  532ms
```

### Typecheck

No errors in `po-upload-actions.ts` (confirmed: `pnpm --filter web typecheck` output contained zero references to `po-upload-actions`). Pre-existing errors in charge-templates are out of scope.

## Success Criteria Mapping

| SC | Description | Evidence |
|----|-------------|----------|
| SC #1 (signature) | `extractPoRows(buffer: Buffer): RawRow[]` exported | grep confirms, Task 2 import compiles |
| SC #2 (rows 1-4 skip) | Data starts at XLSX row 5 | Test 1: `rowNumbers[0] === 5` |
| SC #3 (14-col mapping, no coercion) | All 14 keys via PO_TEMPLATE_COLUMNS; Date passthrough | Test 7 (14 keys), Test 8 (Date), grep (no String/Number) |
| SC #4 (blank rows filtered) | Blank/whitespace rows skipped | Test 1 (blanks absent), Test 6 (whitespace-only) |
| SC #5 (1-indexed rowNumber authenticity) | rowNumber skips blank row numbers | Test 1: `[5,6,7,8,9,10,11,12,13,14,16,17,18,19,20]` |
| SC #6 (3 POs x 5 items + 2 blanks = 15) | Canonical fixture returns 15 | Test 1: `result.toHaveLength(15)` |

## Downstream Readiness

Phase 38 can now:
```typescript
import { extractPoRows, type RawRow } from './po-upload-actions';
// RawRow.cells has all 14 keys from PO_TEMPLATE_COLUMNS
// undefined = missing; non-empty values are raw string | number | Date | boolean
// Phase 38 iterates REQUIRED_KEYS and checks cells[key] == null uniformly
```

Phase 39 wraps `extractPoRows` in a `try/catch` that converts `Error('Invalid XLSX file')` and `Error('Workbook has no sheets')` to structured UI responses.

## Known Stubs

None. The function is fully implemented and produces real output from real XLSX buffers.

## Threat Flags

No new security surface introduced. `po-upload-actions.ts` is server-only with no network endpoints, no auth paths, and no schema changes. T-37-01 through T-37-07 mitigations as documented in PLAN.md threat model are honored:
- `getRawCell` narrows to `{ v?: unknown }` (T-37-01: no metadata traversal)
- No file-level `'use server'` (T-37-05: no privilege escalation path)
- `Error('Invalid XLSX file', { cause })` wrapping (T-37-04: generic outer message)

## Self-Check: PASSED
