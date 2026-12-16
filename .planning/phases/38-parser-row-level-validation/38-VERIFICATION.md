---
phase: 38-parser-row-level-validation
verified: 2026-04-24T16:35:30Z
status: passed
score: 6/6 must-haves verified
overrides_applied: 0
---

# Phase 38: parser-row-level-validation Verification Report

**Phase Goal:** Per-row validation that enforces required fields, parses date variants via the reused TRZ-20 shipment date parser, coerces qty to positive integer and unit_price to non-negative number, and surfaces every problem as a structured RowError — no silent failures, no cross-row logic.
**Verified:** 2026-04-24T16:35:30Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|---------|
| 1 | `validateRow(raw: RawRow): ValidatedRow` exported, where `ValidatedRow = { rowNumber, parsed: PoTemplateRow \| null, errors: RowError[] }` and `RowError = { field: string; message: string }` | ✓ VERIFIED | `po-upload-actions.ts:141-164` exports exact types; `ValidatedRow` also includes `warnings: RowError[]` as specified in plan; `export function validateRow(raw: RawRow): ValidatedRow` present at line 201 |
| 2 | A row missing any required field returns `parsed: null` and one `RowError` per missing field — the row is never silently dropped | ✓ VERIFIED | Lines 212-221 push one error per required missing field and set `hasRequiredFailure = true`; `parsed: hasRequiredFailure ? null : ...` at line 338; 46-test suite includes SC #2 tests including "11 missing required fields → 11 errors" which passes |
| 3 | `order_date` parsed via shared TRZ-20 helper accepting `DD/MM/YYYY`, `D/M/YYYY`, `D/M/YY`, `DD-Mon-YYYY`, `DD-Mon-YY`, `DD-Mon`; `15/3/26` and `15-Mar-2026` → same canonical; `32/13/2026` → structured error | ✓ VERIFIED | `date-parse.ts` implements all 10 format branches; `po-upload-actions.ts:227` calls `parseTemplateDate(value)`; test file lines 123-162 verify all 10 formats parse to `2026-03-15` and `32/13/2026` returns structured `RowError` — all 46 tests pass |
| 4 | `qty` coerces to positive integer; `unit_price` coerces to non-negative number | ✓ VERIFIED | `po-upload-actions.ts:248-283`; `POSITIVE_INTEGER_REGEX = /^\d+$/` (line 12) and `NON_NEGATIVE_NUMBER_REGEX = /^\d+(\.\d+)?$/` (line 13); qty=0 fails, qty=5 passes, unit_price=0 passes, unit_price=-0.01 fails; SC #4 matrix (19 test cases) all green |
| 5 | `currency` non-matching ISO 4217 emits warning (not blocking); legacy lowercase/non-standard codes still flow through | ✓ VERIFIED | `po-upload-actions.ts:322-331`; lowercase `'usd'` → uppercased silently to `'USD'` with no warning; `'US Dollar'` → warning emitted, `parsed` still populated, `errors === []`; SC #5 tests all pass |
| 6 | A fully valid row returns `parsed` populated with correctly-typed `PoTemplateRow` and `errors: []` | ✓ VERIFIED | SC #6 test: `result.errors === []`, `result.warnings === []`, `result.parsed !== null`, `typeof parsed.qty === 'number'`, `typeof parsed.unit_price === 'number'` — passes |

**Score:** 6/6 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/lib/utils/date-parse.ts` | Shared date parser, exports `parseTemplateDate` | ✓ VERIFIED | 174-line file; exports `parseTemplateDate(raw: unknown): { value: string \| null; error?: string; imputedYear?: boolean }`; all 10 format branches plus Date bypass; `isValidDateComponents` and `formatDateComponents` module-private helpers colocated |
| `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` | Imports `parseTemplateDate` from shared util; private `parseDate` body removed | ✓ VERIFIED | Line 5: `import { parseTemplateDate } from '~/lib/utils/date-parse'`; thin adapter at lines 681-683 delegates to shared util; old body gone; 4 callsites (lines 752, 754, 1110, 1111) still use `parseDate()`; helpers (`isValidDateComponents`, `formatDateComponents`) removed from file |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` | Exports `RowError`, `ValidatedRow`, `validateRow`; Phase 37 `RawRow`/`extractPoRows` preserved | ✓ VERIFIED | All 5 exports present; Phase 37 code untouched (lines 23-129); new code appended after (lines 131-343) |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts` | Colocated vitest suite covering SC #1–6 | ✓ VERIFIED | 313-line file; 46 tests across 8 describe blocks; all pass (`pnpm --filter web test --run po-upload-actions.validate` exits 0 in 527ms) |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `po-upload-actions.ts` | `apps/web/lib/utils/date-parse.ts` | `import { parseTemplateDate }` | ✓ WIRED | Line 5: `from '~/lib/utils/date-parse'`; called at line 227 inside `validateRow` |
| `po-upload-actions.ts` | `po-template-config.ts` | `import { PO_TEMPLATE_COLUMNS, REQUIRED_KEYS, type PoTemplateRow }` | ✓ WIRED | Line 6; `PO_TEMPLATE_COLUMNS` iterated in `validateRow` loop (line 207); `PoTemplateRow` used as cast target (line 339) |
| `rate-card-upload.ts` | `apps/web/lib/utils/date-parse.ts` | `import { parseTemplateDate }` | ✓ WIRED | Line 5; adapter at line 682 calls `parseTemplateDate(dateString).value` |

### Data-Flow Trace (Level 4)

`validateRow` is a pure synchronous function (no async, no DB, no state). Data flows directly from the `RawRow` input through type-coercion branches to the `ValidatedRow` output — no external data source. Not applicable for Level 4 tracing (no dynamic data source to disconnect).

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| All 46 test cases — SC matrix covering all 6 roadmap success criteria | `pnpm --filter web test --run po-upload-actions.validate` | 46 passed, 0 failed, 527ms | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|---------|
| UPLD-03 | 38-01, 38-02, 38-03 | Per-row validation errors surfaced inline under each PO; date variants parse; no silent skipping | ✓ SATISFIED | `validateRow` produces `RowError[]` per field; date parsing via shared `parseTemplateDate`; `32/13/2026` returns structured error not exception; 46 tests confirm every scenario |

UPLD-03 is split across phases per REQUIREMENTS.md traceability: Phase 38 owns the parser/validator engine; Phase 40 owns the UI rendering. The Phase 38 portion (engine) is fully satisfied. The Phase 40 portion (inline rendering in UI) is deferred — addressed in Phase 40 per REQUIREMENTS.md traceability table.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `po-upload-actions.ts` | 304 | `value.toISOString()` on Date in text branch | ⚠️ Warning | Date objects in text-typed cells (e.g. `revision`) would produce UTC ISO strings rather than local-date strings. Noted in REVIEW.md WR-01. Does not affect the phase goal (text columns do not carry date data in normal PO upload use) |
| `po-upload-actions.ts` | 257, 265-267 | Numeric column key dispatch hard-codes `'qty'` | ⚠️ Warning | Future `type: 'number'` columns beyond `qty`/`unit_price` would silently inherit `unit_price` semantics. Noted in REVIEW.md WR-02. Latent (no such column exists today) |

Both anti-patterns are confirmed by the REVIEW.md (WR-01, WR-02) and are warnings, not blockers. Neither prevents the phase goal from being achieved. No `TODO`, `FIXME`, placeholder comments, or stub implementations were found in any of the 4 phase artifacts.

### Human Verification Required

None. The phase delivers a pure server-side validator + shared utility + colocated test suite. All behaviors are fully verifiable via the test suite (46 tests, all passing). No visual UI surface, real-time behavior, or external service integration is introduced in this phase.

### Gaps Summary

No gaps. All 6 roadmap success criteria are met by the actual codebase:

1. `validateRow` / `ValidatedRow` / `RowError` are exported and have the correct shape.
2. Missing required fields produce one `RowError` each with `parsed: null` — confirmed by tests.
3. All 10 date format variants are implemented in `date-parse.ts` and exercised by the test suite.
4. `qty` and `unit_price` numeric coercion rules are implemented and tested with the full edge-case matrix.
5. `currency` non-ISO-4217 warning channel is implemented and tested (silent normalization vs. warning).
6. Fully valid rows return `parsed: PoTemplateRow` with `errors: []` and `warnings: []`.

The rate-card refactor (Plan 02) is complete: `rate-card-upload.ts` imports `parseTemplateDate` and uses a thin adapter; the old private body is gone. Single source of truth for date parsing is achieved.

Two review warnings (WR-01, WR-02) are noted but are latent issues, not blocking the phase goal. The code reviewer tagged them for future attention.

---

_Verified: 2026-04-24T16:35:30Z_
_Verifier: Claude (gsd-verifier)_
