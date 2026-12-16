---
phase: 39-parser-group-by-po-number
verified: 2026-04-24T00:00:00Z
status: passed
score: 6/6 must-haves verified
overrides_applied: 0
---

# Phase 39: Parser — Group by PO Number Verification Report

**Phase Goal:** Fold the validated row stream into a PO-grouped `ParsedPo[]` structure where each PO carries one header (drawn from its first valid row), an array of line items, and an array of errors. Conflicting header values across rows that share a PO Number are detected and surfaced as row-scoped errors. Combined `parsePoUpload()` server action exposed to the UI.

**Verified:** 2026-04-24
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (ROADMAP Success Criteria)

| #   | Truth                                                                                                                                    | Status     | Evidence                                                                                                                                                                                                                                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `groupByPoNumber(rows: ValidatedRow[]): ParsedPo[]` exported, where `ParsedPo` carries `{ po_number, header, line_items[], errors[] }`   | VERIFIED   | po-upload-actions.ts L450-467 declares `export type ParsedPo` with all required fields plus `warnings[]` (additive, not subtractive). L507 declares `export function groupByPoNumber(rows: ValidatedRow[]): ParsedPo[]`. SC#1 test passes (group.test.ts L110-125).                                |
| 2   | A single PO with 3 valid rows produces 1 `ParsedPo` with 3 line items and `errors: []`                                                   | VERIFIED   | group.test.ts L128-179 (SC#2 block, 3 tests) — all pass. Confirmed by vitest run.                                                                                                                                                                                                                  |
| 3   | 3 distinct PO Numbers × 5 rows each produces 3 `ParsedPo` entries each with 5 line items                                                 | VERIFIED   | group.test.ts L182-211 (SC#3 block) — passes. Confirms first-encountered insertion order.                                                                                                                                                                                                          |
| 4   | Conflicting po-scoped header field on row N emits "Conflicting header value on row N: <field>" with row 1's value kept canonical         | VERIFIED   | po-upload-actions.ts L588-594 emits verbatim template literal `Conflicting header value on row ${row.rowNumber}: ${k}`. group.test.ts L213-249 (SC#4) + L271-313 (D-02 7-field exhaustive `it.each`) — all pass with strict equality lock on the verbatim message.                                |
| 5   | Rows with `parsed: null` group under their po_number if present, else under sentinel `__no_po__` (D-13 rewrite semantic)                  | VERIFIED   | po-upload-actions.ts L520 routes via `row.poKey ?? NO_PO_SENTINEL`; L411 declares `NO_PO_SENTINEL = '__no_po__'`. D-13 rewrite verified by 5 tests in group.test.ts L317-391 (parsed=null+poKey→poKey bucket, parsed=null+poKey=undefined→sentinel, mixed bucket merge, sentinel-omitted-when-empty). |
| 6   | Combined async `parsePoUpload(buffer: Buffer): Promise<ParsedPo[]>` exported and composes extract → validate → group                     | VERIFIED   | po-upload-actions.ts L626-630 exports `async function parsePoUpload` that calls `extractPoRows → .map(validateRow) → groupByPoNumber`. group.test.ts L605-692 (parsePoUpload describe, SC#6 + D-17/D-19 throw propagation) — all 4 tests pass on a real in-process XLSX buffer.                      |

**Score:** 6/6 truths verified

### Required Artifacts

| Artifact                                                                                                  | Expected                                                                       | Status     | Details                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`                            | Append ParsedPo, groupByPoNumber, parsePoUpload to Phase 37/38 file            | VERIFIED   | 631 lines total. Phase 37/38 exports (L1-409) untouched per Plan 01 SUMMARY git diff confirmation. Phase 39 additions L411-630 contain `NO_PO_SENTINEL`, `HEADER_CONFLICT_KEYS`, `ParsedPo`, `groupByPoNumber`, `parsePoUpload`. |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.group.test.ts`       | Vitest suite covering 6 SCs + D-13 rewrite + Phase 38 D-19 poKey contract       | VERIFIED   | 693 lines. 37 `it()` invocations (31 logical cases). All 37 tests pass on vitest run. Strict-equality assertions lock D-03 verbatim message wording.                                                                              |

### Key Link Verification

| From               | To                                              | Via                                              | Status | Details                                                                                                                                                                                                                                                                          |
| ------------------ | ----------------------------------------------- | ------------------------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `groupByPoNumber`  | `ValidatedRow.poKey` (Phase 38 D-19)            | `row.poKey ?? NO_PO_SENTINEL`                    | WIRED  | po-upload-actions.ts L520. The single source of truth for bucket routing — confirmed by grep, by all D-13 rewrite tests, and by inspection of mixed-bucket test (group.test.ts L349-366).                                                                                       |
| `groupByPoNumber`  | `PO_HEADER_KEYS` (Phase 33)                     | `PO_HEADER_KEYS.filter((k) => k !== 'po_number')` | WIRED  | po-upload-actions.ts L423 derives `HEADER_CONFLICT_KEYS` at module scope; consumed in conflict-detection loops (L564, L576). Imported via L6.                                                                                                                                    |
| `parsePoUpload`    | `extractPoRows + validateRow + groupByPoNumber` | In-file calls (no try/catch)                     | WIRED  | po-upload-actions.ts L626-630: `const rawRows = extractPoRows(buffer); const validatedRows = rawRows.map(validateRow); return groupByPoNumber(validatedRows);`. Zero try blocks added (the only `try` in the file is Phase 37's pre-existing wrap of `XLSX.read` at L73-82). |
| Test suite imports | `groupByPoNumber, parsePoUpload, ParsedPo, ValidatedRow` | Named imports from `'../po-upload-actions'`      | WIRED  | group.test.ts L5-10 imports all four exports. `PoTemplateRow` type imported from `'../po-template-config'` L4.                                                                                                                                                                  |

### Data-Flow Trace (Level 4)

| Artifact          | Data Variable                  | Source                                       | Produces Real Data | Status   |
| ----------------- | ------------------------------ | -------------------------------------------- | ------------------ | -------- |
| `parsePoUpload`   | `validatedRows: ValidatedRow[]` | `rawRows.map(validateRow)`                   | Yes                | FLOWING  |
| `groupByPoNumber` | `bucket.line_items`            | `row.parsed` after null-guard (L555)         | Yes                | FLOWING  |
| `groupByPoNumber` | `bucket.errors / bucket.warnings` | aggregated from `row.errors`, `row.warnings` per-row | Yes        | FLOWING  |
| `groupByPoNumber` | `bucket.header`                | First `parsed !== null` row's 7 po-scoped fields (L562-571) | Yes | FLOWING  |

All data sources produce real, dynamic data — no static returns, no hardcoded empty values that flow to output. Empty defaults (`{}`, `[]`) are deliberate initial states populated by the loop.

### Behavioral Spot-Checks

| Behavior                                                                  | Command                                                                                                                                          | Result      | Status |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ------ |
| All Phase 39 tests pass (37 cases)                                        | `pnpm --filter web exec vitest run "app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.group.test.ts"`                  | 37/37 PASS  | PASS   |
| Phase 37/38 regression preserved (54 prior tests)                         | `pnpm --filter web exec vitest run "app/home/[account]/purchase-orders/_lib/server/__tests__/"`                                                  | 91/91 PASS  | PASS   |
| Module exports reachable                                                  | Test file imports `groupByPoNumber, parsePoUpload, ParsedPo, ValidatedRow` and exercises them                                                    | All resolve | PASS   |
| No try/catch added in Phase 39 region                                     | `grep -c "try {" po-upload-actions.ts`                                                                                                            | 1 (Phase 37 only) | PASS   |
| No `'use server'` directive in file                                       | `grep -nE "^'use server'\|^\s*'use server'\s*;?\s*$" po-upload-actions.ts`                                                                       | No matches (only doc comments at L620-621) | PASS   |

### Requirements Coverage

| Requirement | Source Plan      | Description                                                                                                                                                                       | Status     | Evidence                                                                                                                                                                                                                                                                                                              |
| ----------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UPLD-08     | 39-01, 39-02     | User uploading rows where the same PO Number appears with conflicting header values sees a row-level error scoped to that PO. REQUIREMENTS.md maps UPLD-08 to phases 39, 40.       | SATISFIED  | Phase 39 emits the parser-side row-scoped error with verbatim wording `Conflicting header value on row N: <field>` (po-upload-actions.ts L592). Phase 40 (UI rendering of these errors + Confirm Upload blocking) is a downstream phase per REQUIREMENTS.md mapping. The data-shape contract is locked by 31 tests. |

No orphaned requirements found — REQUIREMENTS.md only maps UPLD-08 to Phase 39 (alongside Phase 40), and both plans declare it.

### Anti-Patterns Found

| File                                                                  | Line | Pattern                              | Severity | Impact                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------- | ---- | ------------------------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` | 6    | Unused import `REQUIRED_KEYS`        | Info     | Dead import that pre-dates Phase 39 (originated in Phase 38). Already documented in 39-REVIEW.md IN-01. Lint warning is pre-existing. Plan 01 explicitly required `REQUIRED_KEYS` to remain imported. Does not affect goal achievement. |

No blocking anti-patterns. No TODO/FIXME/PLACEHOLDER strings. No empty-return stubs. No hardcoded empty data flowing to output. The two `'use server'` matches in the file are in comments documenting Phase 40's responsibility — not directives.

### Human Verification Required

None. Phase 39 is a pure-function fold over typed data with no I/O, no UI, no auth boundary, and no real-time behavior. All success criteria are exercised programmatically by the colocated 37-case vitest suite, all of which pass. UI rendering of the resulting `ParsedPo[]` is Phase 40's deliverable and is verified separately.

### Gaps Summary

No gaps. The phase delivers exactly what the goal demands:

1. `groupByPoNumber` exists, exports the correct shape, and handles every documented edge case (empty input, single-PO multi-row, multi-PO, conflicts, optional-absence, mixed valid+null buckets, all-null buckets, orphan rows).
2. `parsePoUpload` composes the three-step pipeline, propagates Phase 37 throws verbatim, and is consumable by Phase 40's `'use server'` wrapper.
3. The D-13 rewrite (poKey-based bucket routing per Phase 38 D-19) is correctly implemented at the source level (L520) and locked by three dedicated tests.
4. Header conflict detection covers exactly the 7 po-scoped fields (excluding `po_number`), with verbatim message wording strict-equality-locked across the 7 `it.each` cases.
5. Sentinel `__no_po__` is a single named constant, sorts last when present, and is omitted when no orphan rows exist.

The implementation matches Plan 01 with zero deviations and the test suite matches Plan 02 with zero deviations. Vitest run confirms 91/91 tests passing across the purchase-orders server `__tests__/` directory (8 extract + 46 validate + 37 group), demonstrating both new functionality and zero regression on Phase 37/38.

---

_Verified: 2026-04-24_
_Verifier: Claude (gsd-verifier)_
