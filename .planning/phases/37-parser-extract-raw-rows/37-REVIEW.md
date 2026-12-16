---
phase: 37-parser-extract-raw-rows
reviewed: 2026-04-24T00:00:00Z
depth: standard
files_reviewed: 2
files_reviewed_list:
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
  - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.extract.test.ts
findings:
  critical: 0
  warning: 0
  info: 3
  total: 3
status: issues_found
---

# Phase 37: Code Review Report

**Reviewed:** 2026-04-24
**Depth:** standard
**Files Reviewed:** 2
**Status:** issues_found (info-level only; no blocking issues)

## Summary

Phase 37 introduces a new server-only XLSX extraction module (`po-upload-actions.ts`) and its unit-test companion. The review verified the implementation against the eight documented decisions (D-01..D-08) in `37-CONTEXT.md`, the pattern skeletons in `37-PATTERNS.md`, the plan contract in `37-01-PLAN.md`, and the project CLAUDE.md conventions for `_lib/server/*.ts` modules.

The implementation is clean, well-documented, and faithful to the plan:

- Top-of-file `import 'server-only'` is present; no file-level `'use server'` (honors D-07).
- Imports are correctly ordered (external `xlsx`, then relative `./po-template-config`) and no unauthorized imports (`MAIN_SHEET_NAME`, `REQUIRED_KEYS`, React / Next.js / logger) appear.
- The `RawRow` contract (14 keys always present; `undefined` missing sentinel; 1-indexed native `rowNumber`) is declared as a `type` with comprehensive JSDoc that downstream Phase 38 can treat as the authoritative contract.
- `getRawCell` uses a narrowly-scoped `as { v?: unknown } | undefined` cast — the only `unknown` introduction in the file — and the JSDoc justifies it inline per the CLAUDE.md "any/unknown must be justified" rule.
- `XLSX.read` is called with `cellDates: true, cellNF: false, cellFormula: false` and the failure path is wrapped with `new Error('Invalid XLSX file', { cause: err })` per D-04.
- Sheet resolution is name-first (`'Template'`) with `SheetNames[0]` fallback and a structural-failure throw if neither resolves; `!ref` absence correctly short-circuits to `[]`.
- Row iteration bounds are driven by `PO_TEMPLATE_COLUMNS.length` via `forEach` — not hardcoded `14` or `'A'..'N'` — so Column O is ignored by construction (D-08).
- Blank-row filtering is the single `Object.values(cells).every((v) => v === undefined)` check, which is sound because `getRawCell` already collapses whitespace-only strings to `undefined` (D-03 + D-05 interact cleanly).
- `rowNumber` is emitted as `r + 1`, preserving 1-indexed Excel-native row numbers; blank rows are silently skipped so downstream error messages can cite exact spreadsheet rows (D-06).
- No coercion calls (`String(`, `Number(`, `new Date(`) appear in the implementation; the single `trim()` is only a blank-detection mechanism on whitespace-only strings (permitted by the plan).
- Test file imports are appropriate (`vitest`, `xlsx`, the module under test). All 8 required `it(...)` blocks are present with exactly the assertions the plan's `<acceptance_criteria>` calls out. The fixture builder's Date post-processing walks the worksheet and re-tags `{ t: 'd', v: Date }` entries after `aoa_to_sheet`, which is the plan's optional fallback and is needed for Test 8 to pass reliably.

No critical bugs, security issues, or correctness defects were found. The three info items below are stylistic / robustness observations only — none block Phase 37 completion.

## Info

### IN-01: Implementation uses `.forEach` instead of the plan's indexed `for` loop

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:107-109`
**Issue:** The plan in `37-01-PLAN.md` §Task 1 specified an indexed loop for the column iteration:

```typescript
for (let c = 0; c < columnCount; c++) {
  const key = PO_TEMPLATE_COLUMNS[c].key;
  cells[key] = getRawCell(ws, r, c);
}
```

The delivered code uses `.forEach` instead:

```typescript
PO_TEMPLATE_COLUMNS.forEach((column, c) => {
  cells[column.key] = getRawCell(ws, r, c);
});
```

Both produce identical observable behavior. The `.forEach` form is actually slightly nicer — it avoids the `PO_TEMPLATE_COLUMNS[c]!` non-null-assertion that an indexed loop over the `as const` tuple would require under strict TS — and all plan acceptance criteria are still met (`PO_TEMPLATE_COLUMNS.length` is implicit in `.forEach`; no literal `14`; no `A..N` hardcoding).

**Fix:** None required. This is a plan-deviation note, not a defect. If a downstream phase needs an early `break` out of the inner column loop (not foreseen), `.forEach` would need to become a `for` loop — worth flagging so Phase 38/39 don't copy a pattern they then have to revert.

### IN-02: Malformed-buffer test relies on xlsx's "Unsupported ZIP" internal branch

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.extract.test.ts:158-167`
**Issue:** Test 5 constructs a buffer starting with the PK ZIP magic bytes (`0x50 0x4b 0x03 0x04`) followed by garbage, to guarantee that `xlsx@^0.18.5` throws internally during `XLSX.read`:

```typescript
const badBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xff, 0x00, 0x00]);
expect(() => extractPoRows(badBuf)).toThrow('Invalid XLSX file');
```

This is cleverer than the plan's original `Buffer.from('not an xlsx at all')` suggestion and is more deterministic — but it couples the test to xlsx's internal ZIP-error path. If `xlsx` is ever upgraded and chooses to silently return an empty workbook for malformed ZIP contents, the test would fail (correctly flagging regression). Low-risk observation.

**Fix:** Optional — consider adding a second malformed-buffer assertion with genuinely non-ZIP bytes (e.g., `Buffer.from([0xde, 0xad, 0xbe, 0xef])`) to cover both failure branches. Not required for phase completion; the current test covers the cause-wrapping contract adequately.

### IN-03: Error message `'Workbook has no sheets'` reused for two distinct failure modes

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:84-91`
**Issue:** Two distinct structural failures share a single error message:

```typescript
if (!sheetName) {
  throw new Error('Workbook has no sheets');        // SheetNames is empty
}

const ws = workbook.Sheets[sheetName];
if (!ws) {
  throw new Error('Workbook has no sheets');        // Sheet name listed but Sheets map is missing it
}
```

The second branch handles a malformed workbook where `SheetNames` lists a name but `Sheets[name]` is undefined — a genuinely different failure mode from "empty workbook". The JSDoc on the function does cover both under the same wording (`"if SheetNames is empty or lookup-selected sheet is missing"`), so the contract is honored — this is purely an observability concern. Since Phase 39 will wrap this call in a try/catch that converts the error to a UI-friendly response, end users never see either message; the only consumer of the distinction would be a future log/telemetry handler (Phase 41).

**Fix:** Optional — differentiate the second branch for future debuggability:

```typescript
if (!sheetName) {
  throw new Error('Workbook has no sheets');
}

const ws = workbook.Sheets[sheetName];
if (!ws) {
  throw new Error(`Sheet '${sheetName}' not found in workbook`);
}
```

Not required for phase completion; the plan's acceptance criteria do not pin the exact error message for the second branch, and the current code is safe.

---

_Reviewed: 2026-04-24_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
