---
phase: 39-parser-group-by-po-number
plan: 02
subsystem: parser
tags:
  - parser
  - grouping
  - vitest
  - server-only
  - trz13
dependency-graph:
  requires:
    - 39-01 (ParsedPo, groupByPoNumber, parsePoUpload, NO_PO_SENTINEL, extractPoKey)
    - 38-01 (ValidatedRow, poKey via D-19)
    - 37-01 (extractPoRows, RawRow)
    - 33-01 (PoTemplateRow, PO_TEMPLATE_COLUMNS, PO_HEADER_KEYS)
  provides:
    - Runtime verification of Phase 39's ParsedPo contract (31 test cases)
    - Regression guard for Phase 40/41 consumption semantics
    - Contract lock on D-03 verbatim conflict message via strict equality
    - Contract lock on D-13 rewrite (poKey-based routing)
  affects:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.group.test.ts
tech-stack:
  added: []
  patterns:
    - "Colocated __tests__/ vitest files (mirrors Phase 37/38 convention)"
    - "Plain ValidatedRow literal fixtures (not validateRow output) per CONTEXT Discretion"
    - "poKey positional-required on errored-row builder (makes Phase 38 D-19 contract explicit)"
    - "it.each for exhaustive enumeration over the 7 HEADER_CONFLICT_KEYS (D-02)"
    - "In-process XLSX buffer via XLSX.utils.aoa_to_sheet + XLSX.write for composition test"
    - "PK-ZIP magic-byte garbage buffer to trigger Invalid XLSX file throw path"
key-files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.group.test.ts
  modified: []
decisions:
  - "Fixtures built via makeValidRow / makeErroredRow literal helpers; makeErroredRow requires poKey as a positional argument so the Phase 38 D-19 contract cannot be forgotten"
  - "D-03 verbatim message wording locked by strict equality (toEqual), not toContain — any future drift will fail loudly"
  - "D-13 rewrite locked by three separate tests: (A) parsed=null+poKey='PO-001' groups under PO-001; (B) parsed=null+poKey=undefined groups under __no_po__; (C) mixed bucket merges valid + parsed-null rows with shared poKey"
  - "D-06 refinement locked by test asserting po_number === 'PO-Z' (the shared poKey), NOT '__no_po__'"
  - "D-16 mixed-sort test uses parsed-null-with-poKey row AND orphan row together to prove real-PO-from-null-row sorts by first-encounter (not at the bottom)"
  - "Workbook-has-no-sheets test has a graceful fallback: if xlsx refuses to serialize a sheetless workbook, return cleanly (throw path is covered by po-upload-actions.extract.test.ts)"
metrics:
  duration: "~15m"
  completed: "2026-04-25"
  tasks: 1
  files: 1
  commits: 1
requirements: [UPLD-08]
---

# Phase 39 Plan 02: Parser — Group by PO Number (Tests) Summary

One-liner: 31-case colocated vitest suite that locks every ROADMAP Phase 39 success criterion and every D-01..D-19 decision (including the D-13 rewrite mixed-bucket semantic and the Phase 38 D-19 poKey contract) via strict-equality assertions.

## What Was Built

One new file: `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.group.test.ts` (693 LOC, 37 `it()` invocations via 31 logical test cases — 7 of them are `it.each` rows from the D-02 exhaustive conflict-field enumeration).

The suite mirrors the structure of the existing Phase 37 (`po-upload-actions.extract.test.ts`) and Phase 38 (`po-upload-actions.validate.test.ts`) colocated tests. Two fixture-builder helpers at the top of the file:

- `makeValidRow(rowNumber, overrides)` → builds `ValidatedRow` with `parsed` populated; auto-sets `poKey === parsed.po_number` (Phase 38 D-19 invariant enforced in the builder).
- `makeErroredRow(rowNumber, poKey, errors, warnings?)` → builds `ValidatedRow` with `parsed: null`; `poKey` is a **positional-required argument** so the Phase 38 D-19 contract cannot be accidentally skipped.

One XLSX helper `buildXlsxBuffer(dataRows)` constructs a real in-process Buffer for the `parsePoUpload` composition test (4 dummy header rows matching `HEADER_ROWS_TO_SKIP = 4`, then data rows, sheet name `'Template'`).

## Test Block → SC / Decision Mapping

| Test block | Assertion | Ties to |
|---|---|---|
| `SC#1 — type & export contract` (2 tests) | `groupByPoNumber([]) === []`; ParsedPo has exactly the 5 expected keys | ROADMAP SC#1, Phase 39 contract |
| `SC#2 — single PO × 3 valid rows` (3 tests) | 3 rows same po_number → 1 ParsedPo with 3 line_items; rowNumber order preserved; header sourced from first row (7 fields) | ROADMAP SC#2, D-08, D-05 |
| `SC#3 — 3 distinct POs × 5 valid rows each` (1 test) | 15 rows → 3 ParsedPos in first-encountered insertion order | ROADMAP SC#3 |
| `SC#4 — header conflict on a po-scoped field` (3 tests) | Verbatim message `'Conflicting header value on row 9: store_name'` via strict `toEqual`; no error on canonical row 5; 1 ParsedPo with 2 line_items | ROADMAP SC#4, D-03, D-05 |
| `D-04 — optional absence is NOT a conflict` (1 test) | `revision='A'` + `revision=undefined` → no error, `header.revision='A'` | D-04 |
| `D-02 — 7 po-scoped fields, NOT po_number` (8 tests — 7 it.each + 1 explicit) | Conflict emitted on each of revision/order_date/store_name/store_no/country/currency/supplier; NOT on po_number | D-02 |
| `SC#5 + D-13 (rewritten) — bucket routing via poKey` (5 tests) | (A) parsed=null + poKey='PO-001' → PO-001 bucket; (B) parsed=null + poKey=undefined → `__no_po__`; (C) **mixed bucket** valid + parsed-null shared poKey → 1 ParsedPo with line_items.length===1 + aggregated errors; (D-15) sentinel omitted when no orphan rows; (D-14) sentinel is literal plain-string `'__no_po__'` | ROADMAP SC#5, D-13 rewrite, D-14, D-15 |
| `D-05 — canonical header sourced from FIRST parsed !== null row` (1 test) | Row 5 parsed=null poKey='PO-Y', Row 6 parsed populated poKey='PO-Y' → header from row 6; line_items.length===1; row 5's error still aggregated with rowNumber=5 | D-05 |
| `D-06 (refined) — all-errored PO with shared poKey` (2 tests) | All-errored rows with shared `poKey='PO-Z'` → **po_number === 'PO-Z'** (NOT `__no_po__`); header={}, line_items=[], errors aggregated; warnings aggregated | D-06 refined per D-13 rewrite, D-11 |
| `D-06 + D-13 — all-errored with undefined poKey lands in __no_po__` (1 test) | All-errored rows with `poKey=undefined` → po_number === `__no_po__` | D-06, D-13 |
| `D-07 — parsed=null rows never appear in line_items` (1 test) | 2 valid + 2 errored rows all sharing `poKey='PO-W'` → line_items.length===2 (valid only); errors.length===2 | D-07 |
| `D-09/D-11 — warnings aggregated regardless of parsed status` (3 tests) | Parsed-row warnings widened with rowNumber; parsed=null rows with defined poKey still contribute warnings to the poKey bucket; no-warnings PO → warnings===[] (no synthesized placeholder) | D-09, D-11 |
| `D-12 — header conflicts emit errors (not warnings)` (1 test) | 2-row conflict → errors.length===1, warnings===[] | D-12 |
| `D-16 (refined) — sort order with mixed real-PO-from-null-row + orphan` (1 test) | Row 5 parsed=null poKey='PO-A', Row 6 orphan, Row 7 valid poKey='PO-C' → output order `['PO-A', 'PO-C', '__no_po__']` — real PO initialized by parsed-null row sorts by first-encounter | D-16 refined |
| `parsePoUpload > SC#6 — composes the 3-step pipeline` (2 tests) | Real in-process XLSX buffer with 3 rows (2× PO-A, 1× PO-B) → 2 ParsedPos with correct line_items counts; ParsedPo shape assertions | ROADMAP SC#6 |
| `parsePoUpload > D-17/D-19 — extract throws propagate verbatim` (2 tests) | PK-ZIP-magic-byte garbage buffer → `.rejects.toThrow('Invalid XLSX file')`; empty workbook → `.rejects.toThrow('Workbook has no sheets')` (graceful fallback if xlsx refuses to serialize a sheetless wb) | D-17, D-19 |

Call-outs for the new D-13 rewrite coverage (3 tests introduced in the plan revision to lock the refined Phase 38 D-19 semantic):
- Test A locks that a parsed-null row with a defined poKey groups under poKey, not the sentinel.
- Test B locks the original sentinel-on-missing-po_number contract.
- Test C is the **mixed bucket** — a valid row and a parsed-null row with the same poKey fold into a single ParsedPo with `line_items.length === 1` plus aggregated errors from the null row. This is the contract Phase 40 depends on for the "some rows errored, others valid within the same PO" rendering path.

## Verification

### Vitest output (last 10 lines)

```
 RUN  v2.1.9 /Users/vjvihsy/claude-projects/trizel-ai/.claude/worktrees/agent-a77e79b4/apps/web

 ✓ app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.group.test.ts (37 tests) 18ms

 Test Files  1 passed (1)
      Tests  37 passed (37)
   Start at  22:22:43
   Duration  581ms (transform 52ms, setup 45ms, collect 135ms, tests 18ms, environment 182ms, prepare 33ms)
```

### Regression — Phase 37 + Phase 38 suites still green

```
 ✓ app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts (46 tests) 6ms
 ✓ app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.extract.test.ts (8 tests) 24ms

 Test Files  2 passed (2)
      Tests  54 passed (54)
```

### Typecheck

`tsc --noEmit` in `apps/web` reports **zero errors** in the new test file. Full workspace typecheck shows the 5 pre-existing `charge-templates/` errors already logged to Plan 39-01's `deferred-items.md` — unrelated to this phase.

### Grep acceptance criteria (all 18 pass)

- File exists: PASS
- Verbatim D-03 message (`'Conflicting header value on row 9: store_name'`): PASS
- Sentinel literal `'__no_po__'`: PASS
- Throw propagation literals (`'Invalid XLSX file'`, `'Workbook has no sheets'`): PASS
- All 7 conflict fields covered (revision/order_date/store_name/store_no/country/currency/supplier): PASS
- Named imports (groupByPoNumber, parsePoUpload, ParsedPo, ValidatedRow) from `'../po-upload-actions'`: PASS
- Composition test uses buildXlsxBuffer / XLSX.write: PASS
- Every fixture has explicit poKey (`poKey:` grep + makeErroredRow helper): PASS
- D-13 rewrite Tests A/B/C coverage: PASS (`NOT to __no_po__`, `poKey=undefined to __no_po__`, `mixed bucket`)
- D-06 refined (`PO-Z`) and D-16 mixed-sort (`'PO-A', 'PO-C', '__no_po__'`) strings present: PASS
- Test count >= 16: 31 distinct `it()`/`it.each()` cases (37 `it()` invocations after expansion) — PASS

## Deviations from Plan

None — plan executed exactly as written. 37 passing tests on first runnable state (TDD's RED phase is not applicable here since the production code under test was already written in Plan 39-01; the purpose of this plan is contract-locking). The one test that initially failed during iterative development (`parsePoUpload` garbage-buffer throw) was corrected to use the PK-ZIP magic-byte fixture pattern from `po-upload-actions.extract.test.ts` — same correction noted in the extract test where a plain text buffer would not trigger the throw path because xlsx is lenient on non-xlsx inputs. No semantic change to the assertion.

## TDD Gate Compliance

This plan is a **test-only** follow-up to Plan 39-01's feature commit. The RED/GREEN gate doesn't apply in the traditional sense — production code already exists. The commit is classified `test(...)` to reflect scope. The feature contract it exercises was committed as `feat(39-01)` at `091e632d`.

## Authentication Gates

None — all tests are pure-function calls over literal fixtures or in-process XLSX buffers. No I/O, no network, no auth boundary.

## Known Stubs

None.

## Commits

- `412c2b80` — `test(39-02): add colocated vitest suite for groupByPoNumber + parsePoUpload`

## Handoff

- **Phase 40** can build the `'use server'` wrapper against a contract that is now runtime-verified. Key guarantees:
  - `ParsedPo.po_number` is always a plain `string` (never widened); `'__no_po__'` is the literal sentinel.
  - `parsePoUpload(badBuffer)` throws `'Invalid XLSX file'` verbatim; `parsePoUpload(emptyWorkbook)` throws `'Workbook has no sheets'` verbatim. Phase 40 catches these and maps to toast copy.
  - `ParsedPo.errors` is the Confirm-Upload gate signal (`errors.length === 0` → allow persist). Warnings are informational only.
  - The D-13 rewrite mixed-bucket semantic is live: a single ParsedPo may contain `line_items.length > 0` AND `errors.length > 0` when some rows validated and others didn't within the same PO. Phase 40's render must handle this case.

- **Phase 41** — `confirmPoUpload(pos)` filters to `errors.length === 0` first, then UPSERTs `header` (with `store_no → store_number` DB-boundary remap per Phase 33 D-09) and full-replaces `line_items[]`. Warnings are ignored at persist time (D-10).

## Self-Check: PASSED

- File `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.group.test.ts` exists at the stated absolute path.
- Commit `412c2b80` exists in `git log` with the expected `test(39-02):` prefix.
- All 18 grep acceptance criteria pass.
- Typecheck clean on the new test file (0 new errors; 5 pre-existing unrelated errors in charge-templates/ already documented in Plan 39-01's deferred-items.md).
- All 37 new tests pass; Phase 37 + Phase 38 regression suites (54 tests) remain green.
