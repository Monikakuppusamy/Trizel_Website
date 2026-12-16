---
phase: 38-parser-row-level-validation
reviewed: 2026-04-24T00:00:00Z
depth: standard
files_reviewed: 4
files_reviewed_list:
  - apps/web/lib/utils/date-parse.ts
  - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
  - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts
findings:
  critical: 0
  warning: 2
  info: 6
  total: 8
status: issues_found
---

# Phase 38: Code Review Report

**Reviewed:** 2026-04-24
**Depth:** standard
**Files Reviewed:** 4
**Status:** issues_found

## Summary

Phase 38 introduces three deliverables: a shared `parseTemplateDate` util at `apps/web/lib/utils/date-parse.ts`, a behavior-preserving refactor in `rate-card-upload.ts` that routes the legacy private `parseDate` through the new util, and a new `validateRow` pure function (plus `RowError` / `ValidatedRow` exports) appended to `po-upload-actions.ts`. The accompanying test suite covers SC #1–#6, D-04 imputation, and D-10 optional-error semantics.

Overall the implementation is clean, well-documented, and faithfully reflects the Phase 38 decision list (D-01 through D-16). All 14 column keys are routed through the right type-coercion branch, the date parser is exhaustive across the documented format set, and the warning/error channels are correctly separated. No critical bugs or security issues were found.

Two warnings and a handful of info-level issues are noted below — primarily around minor numeric-coercion edge cases, a small dead-call in the test suite, and silent stringification of Date values in text-typed columns. None block the phase.

## Warnings

### WR-01: Date object stringified to UTC ISO in text columns can produce off-by-one local dates

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:300-306`
**Issue:**
In the text branch of `validateRow`, a `Date` cell value (which xlsx emits when `cellDates: true` and the cell is date-typed) is coerced via `value.toISOString()`. For text-typed columns (e.g. `revision`, `description`, `pick_warehouse`) this round-trips through UTC midnight — the same off-by-one bug `parseTemplateDate`'s Date branch was carefully written to avoid by using local-timezone component extraction. While unusual (users typically don't put dates in text-typed columns), if it happens the parsed `text` will read e.g. `"2026-03-14T13:00:00.000Z"` instead of the user-visible `"2026-03-15"` cell content, locking in a confusing audit trail downstream.

**Fix:**
Use the same local-timezone-safe formatter the date branch uses, or a consistent string serialization that matches the user-visible cell:
```ts
const text =
  typeof value === 'string'
    ? value.trim()
    : value instanceof Date
      ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
      : String(value);
```
Even better: factor out a `formatDateLocal(d: Date)` helper in `date-parse.ts` (the logic in the Date-bypass branch already does this) and reuse it here so the two call sites stay aligned.

### WR-02: Numeric coercion conditional silently treats every non-`qty` numeric column as `unit_price`

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:257,265-267,272-275`
**Issue:**
The numeric branch hard-codes `column.key === 'qty'` as the discriminant for both regex selection (`POSITIVE_INTEGER_REGEX` vs `NON_NEGATIVE_NUMBER_REGEX`) and validity rule (`Number.isInteger && > 0` vs `>= 0`). If a future column is added to `PO_TEMPLATE_COLUMNS` with `type: 'number'` and a key other than `qty`, it will silently inherit `unit_price` semantics (non-negative decimals) and the error message string `'Unit price must be 0 or greater'` — which would be wrong for any new column. There is no compile-time guard against this. Today `PO_TEMPLATE_COLUMNS` has exactly two numeric columns so the bug is latent, but it's a footgun for whoever extends the schema.

**Fix:**
Either (a) extend `PoTemplateColumn` with an explicit `numericKind: 'positive_integer' | 'non_negative'` field that drives the dispatch, or (b) add an exhaustive switch on `column.key` with a `never`-guarded default:
```ts
if (column.type === 'number') {
  if (column.key === 'qty') {
    // positive-integer rule + 'Qty must be a positive integer'
  } else if (column.key === 'unit_price') {
    // non-negative rule + 'Unit price must be 0 or greater'
  } else {
    const _exhaustive: never = column.key;
    throw new Error(`Unhandled numeric column: ${String(column.key)}`);
  }
}
```
Option (a) is cleaner long-term; option (b) is a one-line guard that catches schema drift at the next PR.

## Info

### IN-01: Test calls `validateRow('32/13/2026')` twice, second call is dead-ish

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts:144-153`
**Issue:**
The "32/13/2026 → structured error, never throws" test calls `validateRow` once inside `expect(() => { result = ... }).not.toThrow()` and then again immediately after the expect. The second call is only there because TypeScript's flow analysis can't see through the callback-assigned `result`, but it makes the test slower and the intent ambiguous.
**Fix:**
Initialize `result` with the call, then assert no-throw via a separate identity-style expect, or drop the no-throw expect entirely (the rest of the assertions implicitly require non-throwing behavior):
```ts
const result = validateRow(buildRawRow({ order_date: '32/13/2026' }));
expect(result.errors.some(/* ... */)).toBe(true);
expect(result.parsed).toBeNull();
```

### IN-02: Whitespace-only required cell would emit a misleading "Missing" error rather than the intended invariant

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:309-318`
**Issue:**
`validateRow` has a defensive `text === ''` check (line 310) that emits `'Missing <Header>'` for empty-after-trim values. This is fine, but for **numeric** columns the equivalent path runs through the regex check and emits `'Qty must be a positive integer'` for whitespace-only input rather than the parallel `'Missing Qty'` message. The contract says `extractPoRows` filters whitespace-only to undefined, so this only fires under contract violations — but if a future caller hand-constructs a `RawRow`, the error-message UX diverges between text and numeric columns.
**Fix:**
Add a parallel defensive empty-after-trim branch in the number coercion block, mirroring the text branch. Cheap and aligns the failure mode across types.

### IN-03: Generic non-string fallback in date parser drops information about input type

**File:** `apps/web/lib/utils/date-parse.ts:80-82`
**Issue:**
`parseTemplateDate` rejects any non-string, non-Date input (numbers, booleans, objects) with the generic `'Invalid date format'` message. For numeric input (e.g. an Excel cell with a serial date number that somehow arrived without `cellDates: true`) this hides the real diagnostic — the value is technically a date, just in serial-day form. Phase 37 sets `cellDates: true` so this should never happen, but a more specific message ("Date cell missing — check `cellDates: true` on xlsx.read") would aid future debugging if the upstream contract drifts.
**Fix:**
Optional. If kept generic, no action. If improved:
```ts
if (typeof raw === 'number') {
  return { value: null, error: 'Numeric date serials not supported — pass a Date object or string' };
}
```

### IN-04: `parseDate` adapter in `rate-card-upload.ts` discards `error` and `imputedYear` from the shared util

**File:** `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts:681-683`
**Issue:**
The thin adapter `parseDate(dateString) => parseTemplateDate(dateString).value` deliberately drops the `error` and `imputedYear` fields. The accompanying comment explains rate-card has its own validation surface, so this is intentional. However, when rate-card uploads in the future want to surface DD-Mon imputation warnings (D-04), this adapter will silently swallow them. Worth a TODO marker so future maintainers see the trade-off.
**Fix:**
```ts
// TODO(rate-card): if rate-card-validation.ts ever needs the imputedYear
// signal, replace this adapter with direct parseTemplateDate calls and
// thread `imputedYear` through the validation result.
function parseDate(dateString: string): string | null {
  return parseTemplateDate(dateString).value;
}
```

### IN-05: Slash/dot date branches accept whitespace-padded components, dash branches don't

**File:** `apps/web/lib/utils/date-parse.ts:128-156`
**Issue:**
The slash and dot branches use `parseInt(parts[0]!, 10)` directly with no shape regex, so inputs like `'15 / 03 / 2026'` parse successfully (parseInt is lenient on padding). The DD-Mon and YYYY-MM-DD branches use strict regexes that reject internal whitespace. This asymmetry isn't documented and could produce inconsistent UX where one separator forgives spacing and another doesn't.
**Fix:**
Either add a structural regex to the slash/dot branches (e.g. `^\d{1,4}\.\d{1,2}\.\d{1,4}$`) for consistency, or document the looseness in the JSDoc. Low priority — this only matters if users discover the loophole.

### IN-06: Two-digit-year window of 2000-2099 is hard-coded with no comment on the business rationale

**File:** `apps/web/lib/utils/date-parse.ts:112,136-138,149-153`
**Issue:**
Three branches expand 2-digit years via `2000 + parseInt(yearStr, 10)`, with no inline comment explaining why a fixed century is preferred over a sliding-window approach (e.g. years ≥ 50 → 19xx, < 50 → 20xx). For a freight platform, this is the right choice (PO dates are in the future), but the rationale isn't captured in code.
**Fix:**
Add a one-line comment near the first occurrence:
```ts
// 2-digit year window is fixed at 20YY (no sliding cutoff): PO templates only
// carry forward-looking order dates, so 26 always means 2026, never 1926.
if (year >= 0 && year <= 99) {
  year = 2000 + year;
}
```

---

_Reviewed: 2026-04-24_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
