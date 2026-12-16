---
phase: 38-parser-row-level-validation
plan: 03
type: execute
wave: 2
depends_on:
  - "38-01"
files_modified:
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
  - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts
autonomous: true
requirements:
  - UPLD-03

must_haves:
  truths:
    - "validateRow(raw: RawRow): ValidatedRow is exported from po-upload-actions.ts"
    - "RowError = { field: string; message: string } is exported"
    - "ValidatedRow = { rowNumber: number; parsed: PoTemplateRow | null; errors: RowError[]; warnings: RowError[] } is exported"
    - "A row missing any required field returns parsed: null and one RowError per missing required field (never silently dropped)"
    - "order_date parses via the shared parseTemplateDate util and accepts DD/MM/YYYY, D/M/YYYY, D/M/YY, DD-Mon-YYYY, DD-Mon-YY, DD-Mon, YYYY-MM-DD, DD.MM.YY, DD.MM.YYYY, and native JS Date"
    - "order_date = '32/13/2026' (out of range) returns a structured error with message 'Invalid date format' — never throws"
    - "qty coerces to a positive integer via /^\\d+$/ whitelist; '0', '1.5', '-1', 'abc', '1,000' all fail with 'Qty must be a positive integer'"
    - "unit_price coerces to a non-negative number via /^\\d+(\\.\\d+)?$/ whitelist; '-0.01', 'abc', '$100.50', '1,000.00' all fail with 'Unit price must be 0 or greater'"
    - "unit_price = 0 and unit_price = '0' are accepted as valid (non-negative, not >0)"
    - "currency non-matching /^[A-Z]{3}$/ after uppercasing emits a warning-level entry (not blocking) — row still returns parsed populated"
    - "DD-Mon input emits a warning 'Order date year defaulted to <YYYY>' with parsed populated (non-blocking)"
    - "Optional fields (revision, supplier_item_no, pick_warehouse) type-invalid emits an error but does NOT force parsed: null"
    - "A fully valid row returns parsed populated with typed PoTemplateRow and errors: [] and warnings: []"
    - "Colocated test file exercises the full SC matrix per CONTEXT.md"
  artifacts:
    - path: "apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts"
      provides: "Appends RowError type, ValidatedRow type, and validateRow function (Phase 37 RawRow/extractPoRows preserved verbatim)"
      exports: ["RowError", "ValidatedRow", "validateRow", "RawRow", "extractPoRows"]
      contains: "export function validateRow"
    - path: "apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts"
      provides: "Colocated vitest suite covering all 6 SC from ROADMAP Phase 38"
      contains: "validateRow"
  key_links:
    - from: "apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts"
      to: "apps/web/lib/utils/date-parse.ts"
      via: "named import { parseTemplateDate }"
      pattern: "from '~/lib/utils/date-parse'"
    - from: "apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts"
      to: "apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts"
      via: "named import { PO_TEMPLATE_COLUMNS, REQUIRED_KEYS, PoTemplateRow }"
      pattern: "REQUIRED_KEYS|PoTemplateRow"
---

<objective>
Append `RowError`, `ValidatedRow`, and `validateRow` to the existing `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` module (which already exports Phase 37's `RawRow` + `extractPoRows`). Implement all 16 decisions from CONTEXT.md verbatim. Add a colocated vitest suite in `__tests__/po-upload-actions.validate.test.ts` that covers the 6 success criteria from ROADMAP Phase 38.

Purpose: UPLD-03 user requirement — per-row validation errors surface inline under each PO with no silent skipping, date variants parse correctly, numeric coercion fails loud on junk inputs. This plan is the actual validator behind that requirement (Phase 40 renders the output; Phase 39 groups it).

Output: Modified `po-upload-actions.ts` + new colocated test file. Typecheck clean, test suite exits 0.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/phases/38-parser-row-level-validation/38-CONTEXT.md
@.planning/phases/38-parser-row-level-validation/38-PATTERNS.md
@.planning/phases/38-parser-row-level-validation/38-01-SUMMARY.md
@apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
@apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts
@apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.extract.test.ts
@apps/web/lib/utils/date-parse.ts

<interfaces>
<!-- From apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts (Phase 33): -->

export interface PoTemplateColumn {
  key: string;
  header: string;
  required: boolean;
  scope: 'po' | 'line';
  type: 'date' | 'number' | 'text';
}

export const PO_TEMPLATE_COLUMNS: readonly PoTemplateColumn[]; // 14 entries
export const REQUIRED_KEYS: readonly string[]; // 11 entries (keys where required=true)

export type PoTemplateRow = {
  po_number: string;
  revision?: string;
  order_date: string;  // YYYY-MM-DD
  store_name: string;
  store_no: string;    // maps to purchase_orders.store_number at UPSERT boundary (Phase 41)
  country: string;
  currency: string;
  supplier: string;
  item_no: string;
  supplier_item_no?: string;
  description: string;
  qty: number;
  unit_price: number;
  pick_warehouse?: string;
};

<!-- From apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts (Phase 37 — preserve verbatim): -->

import 'server-only';
import * as XLSX from 'xlsx';
import { PO_TEMPLATE_COLUMNS } from './po-template-config';

export type RawRow = {
  rowNumber: number;
  cells: Record<string, unknown>;
};

export function extractPoRows(buffer: Buffer): RawRow[];

<!-- From apps/web/lib/utils/date-parse.ts (Plan 01): -->

export function parseTemplateDate(raw: unknown): {
  value: string | null;
  error?: string;
  imputedYear?: boolean;
};

<!-- New exports this plan adds to po-upload-actions.ts: -->

export type RowError = {
  field: string;
  message: string;
};

export type ValidatedRow = {
  rowNumber: number;
  parsed: PoTemplateRow | null;
  errors: RowError[];
  warnings: RowError[];
};

export function validateRow(raw: RawRow): ValidatedRow;
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Append RowError, ValidatedRow, and validateRow to po-upload-actions.ts</name>
  <files>apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts</files>
  <read_first>
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts (read the full file — Phase 37 content must be preserved verbatim; new code appends AFTER the existing extractPoRows function)
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts (read lines 20-107 — confirm PoTemplateColumn shape, PO_TEMPLATE_COLUMNS entries, PoTemplateRow type, REQUIRED_KEYS helper)
    - apps/web/lib/utils/date-parse.ts (read the exported shape of parseTemplateDate — must match the import this task adds)
    - .planning/phases/38-parser-row-level-validation/38-CONTEXT.md (re-read D-01 through D-16 — every locked decision must appear in this file; no design re-litigation)
    - .planning/phases/38-parser-row-level-validation/38-PATTERNS.md (re-read "MOD apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts" section — shows file-header preservation rules, type-export placement, no file-level 'use server')
  </read_first>
  <action>
**Step 1 — Update imports.** The file currently imports:

```typescript
import 'server-only';
import * as XLSX from 'xlsx';
import { PO_TEMPLATE_COLUMNS } from './po-template-config';
```

Extend to:

```typescript
import 'server-only';
import * as XLSX from 'xlsx';
import { parseTemplateDate } from '~/lib/utils/date-parse';
import { PO_TEMPLATE_COLUMNS, REQUIRED_KEYS, type PoTemplateRow } from './po-template-config';
```

Preserve `'server-only'` and `XLSX` lines verbatim. Add the `parseTemplateDate` import as a new line. Extend the `./po-template-config` import to also pull in `REQUIRED_KEYS` and the `PoTemplateRow` type (both already exported from that module).

**Step 2 — Add the currency regex as a module-local constant** (matches the SCREAMING_SNAKE_CASE convention the file already uses with `TEMPLATE_SHEET_NAME` and `HEADER_ROWS_TO_SKIP`). Place alongside the existing constants near the top of the file:

```typescript
const ISO_4217_REGEX = /^[A-Z]{3}$/;
const POSITIVE_INTEGER_REGEX = /^\d+$/;
const NON_NEGATIVE_NUMBER_REGEX = /^\d+(\.\d+)?$/;
```

**Step 3 — Append the new exported types AFTER the existing Phase 37 code** (do NOT interleave with `RawRow` or `extractPoRows`; Phase 37 content stays a contiguous block at the top of the file).

```typescript
/**
 * Structured validation error/warning emitted by validateRow.
 *
 * `field` is the raw key from `PO_TEMPLATE_COLUMNS[i].key` (e.g. 'order_date', 'qty',
 * 'po_number') — NOT the human-facing header string. Phase 40's review grid looks
 * up the display header via PO_TEMPLATE_COLUMNS.find(c => c.key === field)?.header
 * at render time. Single source of truth for column labels stays in the config.
 *
 * See Phase 38 D-15, D-16 for message conventions.
 */
export type RowError = {
  field: string;
  message: string;
};

/**
 * Output of validateRow: per-row validation verdict.
 *
 * - `parsed: null` iff ANY required field is missing (D-08) OR type-invalid (D-09).
 *   Optional-field type errors DO populate `errors[]` but do NOT force null (D-10).
 * - `errors[]` carries blocking problems (Phase 40 renders in destructive color,
 *   Phase 41's UPSERT skips any PO with errored rows).
 * - `warnings[]` carries informational signals (Phase 40 renders in amber;
 *   Confirm Upload stays enabled). Current sources: non-ISO-4217 currency shape
 *   (D-12), DD-Mon year imputation (D-04).
 *
 * See Phase 38 D-11, D-13, D-14 for the warning channel contract.
 */
export type ValidatedRow = {
  rowNumber: number;
  parsed: PoTemplateRow | null;
  errors: RowError[];
  warnings: RowError[];
};
```

**Step 4 — Add a module-private helper for stripping the trailing `' *'` from required-column headers** (used by D-08 missing-required messages). Place just above `validateRow`:

```typescript
/**
 * Strip the trailing ' *' required-marker from a header string.
 * E.g. 'PO Number *' → 'PO Number', 'Revision' → 'Revision' (no-op).
 */
function stripRequiredMarker(header: string): string {
  return header.replace(/\s*\*\s*$/, '');
}
```

**Step 5 — Append the exported `validateRow` function AFTER the types and helper.** Full implementation per decisions D-01..D-16. The function is synchronous, pure, no `'use server'` directive (Phase 37 D-07 convention), no auth wrapper, no Supabase client:

```typescript
/**
 * Per-row validator for multi-PO upload.
 *
 * Consumes a RawRow from `extractPoRows` and returns a ValidatedRow containing:
 *   - parsed: fully-typed PoTemplateRow (or null if any required field missing/invalid)
 *   - errors: blocking problems
 *   - warnings: informational signals (currency shape, DD-Mon year imputation)
 *
 * Behavior contract (see Phase 38 CONTEXT.md for the full decision list):
 *   - D-08: presence check per required key; missing → 'Missing <Header>'
 *   - D-09: type coercion; one error per field, stop at first failure
 *   - D-10: parsed = null iff any required field missing OR type-invalid
 *   - D-02/D-03: date parsing via parseTemplateDate (shared util); native Date bypass
 *   - D-04: DD-Mon inputs impute current calendar year + emit warning
 *   - D-05: qty must match /^\d+$/ after trim OR be a native number; positive integer
 *   - D-06: unit_price must match /^\d+(\.\d+)?$/ after trim OR be a native number; non-negative
 *   - D-07: no stripping of currency symbols / thousands separators / scientific notation
 *   - D-12: currency uppercased silently; non-ISO-4217 shape → warning, not error
 *   - D-15: RowError.field is the raw column key, not the header
 *   - D-16: exact error strings literal-matched (see message constants below)
 *
 * Downstream consumers:
 *   - Phase 39: groupByPoNumber iterates ValidatedRow[] and relies on the parsed=null
 *     invariant (any non-null parsed is a fully-typed PoTemplateRow).
 *   - Phase 40: review grid renders errors[] and warnings[] separately.
 *   - Phase 41: confirmPoUpload UPSERTs parsed rows where owning ParsedPo.errors is empty.
 */
export function validateRow(raw: RawRow): ValidatedRow {
  const errors: RowError[] = [];
  const warnings: RowError[] = [];
  const parsed: Partial<PoTemplateRow> = {};
  let hasRequiredFailure = false;

  for (const column of PO_TEMPLATE_COLUMNS) {
    const value = raw.cells[column.key];
    const isMissing = value === undefined;

    // D-08: presence check runs first for every field.
    if (isMissing) {
      if (column.required) {
        errors.push({
          field: column.key,
          message: `Missing ${stripRequiredMarker(column.header)}`,
        });
        hasRequiredFailure = true;
      }
      // Optional + missing: no error, parsed[key] stays undefined. Proceed to next column.
      continue;
    }

    // D-09: type coercion. Branch by column.type. Single error per failing field.
    if (column.type === 'date') {
      // D-02/D-03: shared parser handles Date bypass + all 10 string format variants.
      const result = parseTemplateDate(value);
      if (result.value === null) {
        errors.push({
          field: column.key,
          message: 'Invalid date format',
        });
        if (column.required) hasRequiredFailure = true;
        continue;
      }
      // D-04: DD-Mon year imputation warning (non-blocking).
      if (result.imputedYear === true) {
        const imputedYear = result.value.slice(0, 4); // 'YYYY-MM-DD' -> 'YYYY'
        warnings.push({
          field: column.key,
          message: `Order date year defaulted to ${imputedYear}`,
        });
      }
      (parsed as Record<string, unknown>)[column.key] = result.value;
      continue;
    }

    if (column.type === 'number') {
      // D-05 (qty) / D-06 (unit_price): native number passes through; string must
      // match the strict whitelist regex after trim. No currency-symbol stripping (D-07).
      let coerced: number | null = null;

      if (typeof value === 'number' && Number.isFinite(value)) {
        coerced = value;
      } else if (typeof value === 'string') {
        const trimmed = value.trim();
        if (column.key === 'qty' ? POSITIVE_INTEGER_REGEX.test(trimmed) : NON_NEGATIVE_NUMBER_REGEX.test(trimmed)) {
          coerced = Number(trimmed);
        }
      }

      // Apply per-column validity rule.
      const isValid =
        coerced !== null &&
        (column.key === 'qty'
          ? Number.isInteger(coerced) && coerced > 0  // D-05: positive integer
          : coerced >= 0);                             // D-06: non-negative (0 OK, decimals OK)

      if (!isValid) {
        errors.push({
          field: column.key,
          message:
            column.key === 'qty'
              ? 'Qty must be a positive integer'
              : 'Unit price must be 0 or greater',
        });
        if (column.required) hasRequiredFailure = true;
        continue;
      }

      (parsed as Record<string, unknown>)[column.key] = coerced;
      continue;
    }

    // column.type === 'text'
    // All 14 columns are typed 'text' except order_date (date) and qty/unit_price (number).
    // Text columns accept any xlsx-native value that is NOT boolean (boolean columns
    // don't exist in the template). Non-boolean values are stringified.
    if (typeof value === 'boolean') {
      errors.push({
        field: column.key,
        message: column.required
          ? `Invalid ${stripRequiredMarker(column.header)}`
          : `Invalid ${column.header}`,
      });
      if (column.required) hasRequiredFailure = true;
      continue;
    }

    // Coerce string | number | Date -> string.
    const text =
      typeof value === 'string'
        ? value.trim()
        : value instanceof Date
          ? value.toISOString()
          : String(value);

    // Empty-after-trim strings would have been filtered to undefined by extractPoRows
    // (Phase 37 D-03), but guard defensively.
    if (text === '') {
      if (column.required) {
        errors.push({
          field: column.key,
          message: `Missing ${stripRequiredMarker(column.header)}`,
        });
        hasRequiredFailure = true;
      }
      continue;
    }

    // D-12: currency normalization + ISO-4217 warning.
    if (column.key === 'currency') {
      const upper = text.toUpperCase();
      if (!ISO_4217_REGEX.test(upper)) {
        warnings.push({
          field: 'currency',
          message: 'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)',
        });
      }
      (parsed as Record<string, unknown>)[column.key] = upper;
      continue;
    }

    (parsed as Record<string, unknown>)[column.key] = text;
  }

  return {
    rowNumber: raw.rowNumber,
    parsed: hasRequiredFailure ? null : (parsed as PoTemplateRow),
    errors,
    warnings,
  };
}
```

**Critical invariants (do NOT skip any):**

- `parsed: null` iff `hasRequiredFailure === true`. Optional-field type errors populate `errors[]` but do NOT set the flag (D-10).
- Error messages use EXACT literals from D-16: `'Missing <Header>'`, `'Invalid date format'`, `'Qty must be a positive integer'`, `'Unit price must be 0 or greater'`, `'Invalid <Header>'` (rare optional-text type-invalid), `'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)'`, `'Order date year defaulted to <YYYY>'`. NO verbose format-list tails (D-16 explicitly rejects them).
- `RowError.field` is the raw key (e.g. `'order_date'`), NEVER the header (D-15).
- No `'use server'` directive on this function (Phase 37 D-07 convention).
- NO regex allows a leading minus sign on numeric strings — the `/^\d+/` anchors strictly (D-06: negative-signed strings fail the regex).
- DO NOT strip currency symbols, commas, or scientific notation (D-07).
- Currency uppercasing is silent (no warning on lowercase `'usd'`); warning fires only when the uppercased value fails the regex (D-12).

**Do NOT:**
- Add a file-level `'use server'`.
- Export `validateRow` as a server action (it's a pure helper called by Phase 39's `parsePoUpload` server action — NOT a direct client entry point).
- Change any Phase 37 code (`RawRow` type, `extractPoRows`, `getRawCell`, the constants `TEMPLATE_SHEET_NAME`, `HEADER_ROWS_TO_SKIP`).
- Add `severity` or `rowIndex` fields to `RowError` (rate-card-validation.ts has them; D-11 deliberately omits both in favor of separate `errors[]` / `warnings[]` arrays).
- Move the type declarations to `po-template-config.ts` (CONTEXT rejects this — config stays schema-only).
  </action>
  <verify>
    <automated>pnpm --filter web typecheck</automated>
  </verify>
  <acceptance_criteria>
    - Imports added: `grep "from '~/lib/utils/date-parse'" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match; `grep "REQUIRED_KEYS" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns at least one match (imported AND possibly referenced); `grep "type PoTemplateRow" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
    - Types exported: `grep -E "^export type RowError" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match; `grep -E "^export type ValidatedRow" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
    - validateRow exported: `grep -E "^export function validateRow\(raw: RawRow\): ValidatedRow" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
    - D-16 error strings present (each as exact literal):
      - `grep "'Missing '" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match (template-literal prefix for missing-required messages) OR `grep "\`Missing " apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
      - `grep "'Invalid date format'" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
      - `grep "'Qty must be a positive integer'" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
      - `grep "'Unit price must be 0 or greater'" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
      - `grep "'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)'" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
      - `grep "Order date year defaulted to" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
    - Regex constants present: `grep "/\\^\\\\d+\\$/" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match AND `grep "/\\^\\\\d+(\\\\\\.\\\\d+)?\\$/" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match AND `grep "/\\^\\[A-Z\\]\\{3\\}\\$/" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
    - No file-level 'use server': `grep "^'use server'" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns NO matches.
    - Phase 37 code preserved: `grep -E "^export function extractPoRows\(buffer: Buffer\): RawRow\[\]" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match AND `grep -E "^export type RawRow" apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` returns a match.
    - `pnpm --filter web typecheck` exits 0.
  </acceptance_criteria>
  <done>po-upload-actions.ts now exports RowError, ValidatedRow, and validateRow alongside Phase 37's RawRow + extractPoRows. All 16 CONTEXT decisions are applied. Typecheck clean.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Create colocated vitest suite covering Phase 38 SC matrix</name>
  <files>apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts</files>
  <read_first>
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts (verify exports — needed to write correct import statements)
    - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.extract.test.ts (read lines 1-80 — colocated-test layout reference in this exact feature slice; mirrors our import style + describe/it/expect conventions)
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts (read again — need exact keys and headers for fixture construction)
    - .planning/ROADMAP.md (re-read Phase 38 Success Criteria 1-6 — the test suite asserts each one explicitly)
    - .planning/phases/38-parser-row-level-validation/38-CONTEXT.md (re-read D-05, D-06, D-12, D-04, D-09, D-10 — each decision gets at least one test)
  </read_first>
  <behavior>
    - A fully-valid row with canonical values returns `{ parsed: <filled PoTemplateRow>, errors: [], warnings: [] }`.
    - Missing required field emits one `RowError` with `message: 'Missing <Header>'` and `parsed === null`.
    - Multiple missing required fields emit one error per missing field (no short-circuit — all surfaces).
    - All 10 date formats from D-02 parse to the same `2026-03-15` canonical YYYY-MM-DD:
      - `'2026-03-15'`, `'15/03/2026'`, `'15/3/2026'`, `'15/3/26'`, `'15.03.2026'`, `'15.03.26'`, `'15-Mar-2026'`, `'15-Mar-26'`, `'15-MAR-2026'` (case-insensitive), native `new Date(2026, 2, 15)`.
    - `'32/13/2026'` → error `'Invalid date format'`, `parsed === null`, never throws.
    - `'15-Mar'` (DD-Mon) → `parsed.order_date` populated with `${currentYear}-03-15` AND a warning entry `{ field: 'order_date', message: 'Order date year defaulted to <currentYear>' }` AND `errors === []`.
    - `qty` coercion matrix: `5` passes, `'5'` passes, `0` fails, `'0'` fails, `-1` fails, `'-1'` fails, `1.5` fails, `'1.5'` fails, `'abc'` fails, `'1,000'` fails — all failures emit `'Qty must be a positive integer'`.
    - `unit_price` coercion matrix: `0` passes, `'0'` passes, `5.5` passes, `'5.5'` passes, `-0.01` fails, `'-0.01'` fails, `'abc'` fails, `'$100.50'` fails, `'1,000.00'` fails — all failures emit `'Unit price must be 0 or greater'`.
    - `currency = 'usd'` (lowercase) → normalized to `'USD'` in `parsed.currency`, NO warning (normalization is silent per D-12).
    - `currency = 'US Dollar'` → emits warning `'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)'`, `parsed.currency` populated with the trimmed raw value, `errors === []`.
    - Missing required `currency` (undefined cell) → `'Missing Currency'` error, `parsed === null`.
    - A fully-valid row returns a `parsed` whose `qty` and `unit_price` are JS `number` types (not strings).
    - Warning-only row (e.g. DD-Mon year imputation on an otherwise valid row) → `parsed !== null` AND `errors === []` AND `warnings.length === 1`.
    - Missing ALL 11 required fields → `errors.length === 11`, `parsed === null`, `warnings === []`.
  </behavior>
  <action>
**Follow the RED→GREEN cycle.** The Task 1 implementation already exists — this task writes tests against it. If any test FAILS, the bug is in Task 1's implementation (fix it before claiming done); do not re-write tests to match broken behavior.

Create `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts`.

**File header (mirror `po-upload-actions.extract.test.ts:1-5` style):**

```typescript
import { describe, it, expect } from 'vitest';

import { PO_TEMPLATE_COLUMNS } from '../po-template-config';
import { validateRow, type RawRow, type RowError, type ValidatedRow } from '../po-upload-actions';
```

**Fixture builder** (top of file, before `describe` — minimizes per-test boilerplate):

```typescript
/**
 * Build a RawRow with all 14 keys defined (matching Phase 37's contract:
 * every key present; undefined = missing sentinel).
 *
 * Defaults produce a fully-valid row that parses cleanly. Per-test overrides
 * exercise individual fields.
 */
function buildRawRow(overrides: Partial<Record<string, unknown>> = {}, rowNumber = 5): RawRow {
  const cells: Record<string, unknown> = {
    po_number: 'LOV-2026-0001',
    revision: undefined,
    order_date: '2026-03-15',
    store_name: 'Bondi Junction',
    store_no: 'S001',
    country: 'AU',
    currency: 'USD',
    supplier: 'Supplier Co',
    item_no: 'ITEM-001',
    supplier_item_no: undefined,
    description: 'Test Item',
    qty: 10,
    unit_price: 9.99,
    pick_warehouse: undefined,
  };
  for (const [key, value] of Object.entries(overrides)) {
    cells[key] = value;
  }
  // Ensure every key from PO_TEMPLATE_COLUMNS is present (Phase 37 contract).
  for (const column of PO_TEMPLATE_COLUMNS) {
    if (!(column.key in cells)) cells[column.key] = undefined;
  }
  return { rowNumber, cells };
}
```

**Test organization — one `describe` block per SC**, explicit `it` for each case.

### describe('SC #1: validateRow exports + return shape')
- `it('returns ValidatedRow with rowNumber, parsed, errors, warnings fields')` — call with a valid row, assert the result has exactly these 4 keys.
- `it('preserves rowNumber from input')` — build with `rowNumber: 42`, assert result.rowNumber === 42.

### describe('SC #2: missing required fields → parsed null + one error per missing field')
- `it('emits Missing <Header> for a single missing required field')` — override `{ order_date: undefined }`, assert `errors.some(e => e.field === 'order_date' && e.message === 'Missing Order Date')` AND `parsed === null`.
- `it('emits one error per missing required field (no short-circuit)')` — override ALL 11 required keys to `undefined`. Assert `errors.length === 11`, `parsed === null`, each error's `field` matches a required key.
- `it('uses the raw key (not header) as RowError.field')` — override `{ po_number: undefined }`; assert `errors[0].field === 'po_number'` (NOT `'PO Number *'`).
- `it('never silently drops a row with missing required fields')` — same as above but explicitly assert the return object IS defined (not null) — validateRow returns `{ parsed: null, errors: [...], ... }`, never `undefined` or `null` at the top level.
- `it('does NOT emit an error for a missing OPTIONAL field')` — default fixture has `revision: undefined`; assert no error with `field === 'revision'`.

### describe('SC #3: date parser — all format variants + 32/13/2026 structured error')
Loop-based table test over the 10 accepted formats:
```typescript
const validDateInputs: Array<[string, unknown]> = [
  ['YYYY-MM-DD', '2026-03-15'],
  ['DD/MM/YYYY', '15/03/2026'],
  ['D/M/YYYY',   '15/3/2026'],
  ['D/M/YY',     '15/3/26'],
  ['DD.MM.YYYY', '15.03.2026'],
  ['DD.MM.YY',   '15.03.26'],
  ['DD-Mon-YYYY', '15-Mar-2026'],
  ['DD-Mon-YY',   '15-Mar-26'],
  ['DD-MON-YYYY (case-insensitive)', '15-MAR-2026'],
  ['native Date', new Date(2026, 2, 15)],
];
for (const [label, input] of validDateInputs) {
  it(`accepts ${label} → 2026-03-15`, () => {
    const result = validateRow(buildRawRow({ order_date: input }));
    expect(result.errors).toEqual([]);
    expect(result.parsed?.order_date).toBe('2026-03-15');
  });
}
```
- `it('32/13/2026 → structured error, never throws')` — override `{ order_date: '32/13/2026' }`, assert `errors.some(e => e.field === 'order_date' && e.message === 'Invalid date format')` AND `parsed === null`. The call must not throw.
- `it('abc → structured error')` — same with `'abc'`.

### describe('SC #4: numeric coercion — qty positive integer, unit_price non-negative')
```typescript
const qtyCases: Array<[string, unknown, boolean]> = [
  ['native int 5', 5, true],
  ['string "5"', '5', true],
  ['native zero', 0, false],
  ['string "0"', '0', false],
  ['negative native', -1, false],
  ['negative string', '-1', false],
  ['decimal native', 1.5, false],
  ['decimal string', '1.5', false],
  ['non-numeric string', 'abc', false],
  ['thousands-separated string', '1,000', false],
];
for (const [label, input, shouldPass] of qtyCases) {
  it(`qty ${label} → ${shouldPass ? 'passes' : 'fails with "Qty must be a positive integer"'}`, () => {
    const result = validateRow(buildRawRow({ qty: input }));
    if (shouldPass) {
      expect(result.errors).toEqual([]);
      expect(typeof result.parsed?.qty).toBe('number');
    } else {
      expect(result.errors.some(e => e.field === 'qty' && e.message === 'Qty must be a positive integer')).toBe(true);
      expect(result.parsed).toBeNull();
    }
  });
}
```

Mirror for `unit_price`:
```typescript
const unitPriceCases: Array<[string, unknown, boolean]> = [
  ['native zero', 0, true],
  ['string "0"', '0', true],
  ['positive decimal native', 5.5, true],
  ['positive decimal string', '5.5', true],
  ['negative decimal native', -0.01, false],
  ['negative decimal string', '-0.01', false],
  ['non-numeric string', 'abc', false],
  ['currency-prefixed string', '$100.50', false],
  ['thousands-separated string', '1,000.00', false],
];
for (const [label, input, shouldPass] of unitPriceCases) {
  it(`unit_price ${label} → ${shouldPass ? 'passes' : 'fails with "Unit price must be 0 or greater"'}`, () => {
    const result = validateRow(buildRawRow({ unit_price: input }));
    if (shouldPass) {
      expect(result.errors).toEqual([]);
      expect(typeof result.parsed?.unit_price).toBe('number');
    } else {
      expect(result.errors.some(e => e.field === 'unit_price' && e.message === 'Unit price must be 0 or greater')).toBe(true);
      expect(result.parsed).toBeNull();
    }
  });
}
```

### describe('SC #5: currency ISO 4217 — warning, not blocking')
- `it('lowercase usd normalizes silently to USD with no warning')` — override `{ currency: 'usd' }`, assert `warnings.length === 0` AND `parsed?.currency === 'USD'` AND `errors === []`.
- `it('mixed-case Usd normalizes silently to USD')` — override `{ currency: 'Usd' }`, same assertions.
- `it('US Dollar emits currency warning but not error')` — override `{ currency: 'US Dollar' }`, assert `warnings.some(w => w.field === 'currency' && w.message === 'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)')` AND `errors === []` AND `parsed !== null`.
- `it('missing currency emits Missing Currency error (required field)')` — override `{ currency: undefined }`, assert `errors.some(e => e.field === 'currency' && e.message === 'Missing Currency')` AND `parsed === null`.

### describe('SC #6: fully valid row')
- `it('returns parsed with typed PoTemplateRow, errors [], warnings []')` — call with default fixture; assert `errors === []`, `warnings === []`, `parsed !== null`, `typeof parsed.qty === 'number'`, `typeof parsed.unit_price === 'number'`, `parsed.order_date === '2026-03-15'`, `parsed.currency === 'USD'`.

### describe('D-04: DD-Mon year imputation warning')
- `it('DD-Mon on order_date imputes current year + emits non-blocking warning')` — override `{ order_date: '15-Mar' }`, assert:
  ```typescript
  const currentYear = new Date().getFullYear();
  expect(result.parsed?.order_date).toBe(`${currentYear}-03-15`);
  expect(result.warnings.some(w => w.field === 'order_date' && w.message === `Order date year defaulted to ${currentYear}`)).toBe(true);
  expect(result.errors).toEqual([]);
  ```

### describe('D-10: optional-field type error does NOT force parsed null')
- This is hard to exercise today because all 3 optional fields are `type: 'text'` (see po-template-config.ts) and accept any string. Skip with a documented `it.skip` OR synthesize a boolean (which text coercion rejects per Step 5 of Task 1):
  ```typescript
  it('optional field with boolean value emits error but parsed stays populated', () => {
    const result = validateRow(buildRawRow({ revision: true }));
    expect(result.errors.some(e => e.field === 'revision')).toBe(true);
    expect(result.parsed).not.toBeNull();  // optional failure does NOT force null
  });
  ```

### describe('no silent failures — 32/13/2026 specifically (UPLD-03 spec example)')
- `it('returns structured error for 32/13/2026 (spec example from ROADMAP)')` — overrides `{ order_date: '32/13/2026' }`, asserts explicit error entry + `parsed === null`. Duplicate coverage of SC #3 but name-labeled for the roadmap spec example.

**Do NOT:**
- Use an xlsx fixture buffer — tests should exercise `validateRow` directly against RawRow literals (the "fixtures minted via RawRow literals" approach from CONTEXT's Claude's Discretion note).
- Test `extractPoRows` here — that's Phase 37's `po-upload-actions.extract.test.ts`.
- Assert on implementation details (regex patterns, helper function names) — only on observable behavior from the exported surface.
- Mock `parseTemplateDate` — use the real shared util; tests double as integration coverage for Plan 01 + this plan's consumer.
  </action>
  <verify>
    <automated>pnpm --filter web test --run po-upload-actions.validate</automated>
  </verify>
  <acceptance_criteria>
    - File exists: `test -f "apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts"` exits 0.
    - Imports validateRow and types: `grep "import.*validateRow" apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts` returns a match; `grep "type RowError" apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts` AND `grep "type ValidatedRow" apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts` return matches.
    - Covers the 32/13/2026 spec example: `grep "32/13/2026" apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts` returns a match.
    - Covers DD-Mon warning: `grep "15-Mar" apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts` returns a match AND `grep "Order date year defaulted to" apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts` returns a match.
    - Covers all D-16 error strings: each of the 6 exact literals (`Qty must be a positive integer`, `Unit price must be 0 or greater`, `Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)`, `Invalid date format`, `Missing Order Date`, `Missing Currency`) appears at least once in the test file (six separate grep calls, each returns ≥1 match).
    - Covers case-insensitive month abbrev: `grep "15-MAR-2026" apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts` returns a match.
    - Tests pass: `pnpm --filter web test --run po-upload-actions.validate` exits 0 — ALL test cases green.
  </acceptance_criteria>
  <done>Colocated vitest suite exists and passes, covering all 6 success criteria from ROADMAP Phase 38 plus the D-04 warning channel and D-10 optional-field contract. Every D-16 error string is exercised. UPLD-03 is verifiable end-to-end by running the test file.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Phase 37 RawRow → validateRow | Untrusted spreadsheet cell values (string | number | Date | boolean | undefined per Phase 37 contract) cross into validateRow. Values originate from user-supplied xlsx buffers (uploaded at /purchase-orders/upload in Phase 36). |
| validateRow → Phase 39 grouper | Trusted output: any non-null `parsed` is a fully-typed `PoTemplateRow`. Downstream Phase 41's UPSERT relies on this invariant. |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-38-07 | Tampering | Malformed cell values in RawRow.cells | mitigate | Every cell passes through a typed coercer branched on `column.type` ('date' / 'number' / 'text'). Strict regex whitelists for numeric strings (`/^\d+$/`, `/^\d+(\.\d+)?$/`) reject currency symbols, commas, sci-notation, negative signs. No eval, no Function constructor, no Prototype access. Date parsing delegated to the shared util (its threat model lives in Plan 01). |
| T-38-08 | Tampering | Prototype pollution via `parsed` object literal | mitigate | `parsed` is constructed as `Partial<PoTemplateRow>` via direct key assignment from PO_TEMPLATE_COLUMNS (a `readonly` const array of known keys). No user-controlled keys reach `parsed[key] =` — the iteration key is `column.key` (compile-time-known). No `Object.assign(parsed, rawCells)` or equivalent. |
| T-38-09 | Information Disclosure | Error messages echoing user input | accept | D-16 messages are static literals — none include the raw user value (e.g. `'Invalid date format'`, not `"'$%#@' is not a valid date"`). Phase 40 renders them as plain text via `@kit/ui/trans` — no XSS surface from the validator's error channel. The DD-Mon year-imputation warning DOES include a resolved year number (`'Order date year defaulted to 2026'`), but that year is derived from `new Date().getFullYear()` — never from user input — so no reflection surface. |
| T-38-10 | Denial of Service | Unbounded cell iteration | accept | `validateRow` iterates `PO_TEMPLATE_COLUMNS` (14 fixed entries) — not the user's cell count. Per-row cost is O(14) with bounded regex checks. Caller `parsePoUpload` (Phase 39) owns the row-count bound. |
| T-38-11 | Information Disclosure | Logs containing raw cell values | accept | validateRow has NO logging calls. Any future logging integration (Phase 41 structured logs per `<deferred>`) must consciously choose whether to log cell values — not Phase 38's concern. |
</threat_model>

<verification>
- `pnpm --filter web typecheck` passes.
- `pnpm --filter web test --run po-upload-actions.validate` passes (full Phase 38 SC matrix).
- All 6 `must_haves.truths` are covered by at least one test case in the suite.
- All `<acceptance_criteria>` greps return the expected values.
</verification>

<success_criteria>
- `validateRow`, `RowError`, `ValidatedRow` exported from `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`.
- All 16 CONTEXT.md decisions (D-01 through D-16) applied verbatim.
- All 6 ROADMAP Phase 38 success criteria verifiable via the colocated test suite.
- Phase 37 code (`RawRow`, `extractPoRows`) preserved unmodified.
- Typecheck clean, tests green.
- UPLD-03 requirement mechanically deliverable: the validator is the engine behind "per-row validation errors surface inline under each PO — no silent skipping."
</success_criteria>

<output>
After completion, create `.planning/phases/38-parser-row-level-validation/38-03-SUMMARY.md` summarizing:
- Exports added to po-upload-actions.ts
- Test cases added (list each describe block + count of `it` blocks)
- Typecheck + test run outcomes
- UPLD-03 → Phase 38 SC traceability (SC 1–6 each mapped to at least one test)
- Any findings that affect Phase 39 (e.g. ValidatedRow shape now includes warnings[] — Phase 39's grouper must aggregate it alongside errors[])
</output>
