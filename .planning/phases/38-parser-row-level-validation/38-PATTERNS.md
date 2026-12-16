# Phase 38: Parser — Row-Level Validation - Pattern Map

**Mapped:** 2026-04-24
**Files analyzed:** 3 (1 new, 2 modified)
**Analogs found:** 3 / 3

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| NEW `apps/web/lib/utils/date-parse.ts` | utility (pure) | transform | `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts:687-765` (private `parseDate`) + `apps/web/lib/utils/date-format.ts:11-29` (`parseDateFromDatabase`) | exact — source material for the extract |
| MOD `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` | server-side validator (pure, appended to existing extractor module) | transform / request-response staging | Own existing Phase-37 content in same file + `rate-card-validation.ts:280-310,510-538` (error shape reference) | exact — append-to-self; error shape differs per D-15/D-16 |
| MOD `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` | utility (refactor site — swap private `parseDate` for shared import) | transform | Itself (the local `parseDate` is the thing being removed) | exact — behavior-preserving import swap |

All three files have exact analogs because the phase's central move (D-01) is **extracting** existing working code into a shared util. No speculative pattern-matching required.

---

## Pattern Assignments

### NEW `apps/web/lib/utils/date-parse.ts` (utility, transform)

**Analog:** `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts:687-765` (the body to extract) + `apps/web/lib/utils/date-format.ts:11-29` (sibling-directory file layout + export style).

**File-header pattern (sibling layout)** — from `date-format.ts:1-9`:

```typescript
/**
 * Consistent date formatting utilities to prevent hydration mismatches
 * Uses "MMM DD, YYYY" format across the application (e.g., "Feb 21, 2025")
 */

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
```

Observations for the planner:
- No `import 'server-only'` in `apps/web/lib/utils/` — this directory is universal code (both `date-format.ts` and `format.ts` ship without it). `date-parse.ts` must stay isomorphic so Phase 38's `validateRow` (server) and future client-side preview code can both import it.
- Exports are named functions (`export function parseDateFromDatabase(...)`) — not default. Match that shape.
- A small top-of-file `const MONTH_NAMES = [...]` convention is already in the sibling file; the new parser's month-abbrev map should live near the top in the same spirit.

**Core parser body to replicate (verbatim behavior, widened input type)** — from `rate-card-upload.ts:687-765`:

```typescript
// Helper function to parse date (supports DD/MM/YYYY, DD.MM.YY, DD.MM.YYYY, DD-Mon-YY and YYYY-MM-DD formats)
// IMPORTANT: Builds date string directly from parsed components to avoid timezone conversion
// Returns null if the date string cannot be parsed into a valid date
function parseDate(dateString: string): string | null {
  if (!dateString || !dateString.trim()) return null;

  const trimmed = dateString.trim();

  try {
    // Check if date is in DD-Mon-YY format (e.g., "01-Aug-25")
    if (trimmed.match(/^\d{1,2}-[A-Za-z]{3}-\d{2}$/)) {
      const [dayStr, monthStr, yearStr] = trimmed.split('-');
      const monthMap: { [key: string]: number } = {
        'Jan': 1, 'Feb': 2, 'Mar': 3, 'Apr': 4, 'May': 5, 'Jun': 6,
        'Jul': 7, 'Aug': 8, 'Sep': 9, 'Oct': 10, 'Nov': 11, 'Dec': 12
      };
      const month = monthMap[monthStr!];
      if (!month) return null;

      const day = parseInt(dayStr!, 10);
      const year = 2000 + parseInt(yearStr!, 10);

      if (!isValidDateComponents(day, month, year)) return null;
      return formatDateComponents(day, month, year);
    }

    // Check if date is in DD.MM.YY or DD.MM.YYYY format (e.g., "14.02.26" or "14.02.2026")
    if (trimmed.includes('.')) {
      const parts = trimmed.split('.');
      if (parts.length !== 3) return null;

      const day = parseInt(parts[0]!, 10);
      const month = parseInt(parts[1]!, 10);
      let year = parseInt(parts[2]!, 10);

      // Handle 2-digit year (e.g., "26" -> 2026)
      if (year >= 0 && year <= 99) {
        year = 2000 + year;
      }

      if (!isValidDateComponents(day, month, year)) return null;
      return formatDateComponents(day, month, year);
    }

    // Check if date is in DD/MM/YYYY or DD/MM/YY format
    if (trimmed.includes('/')) {
      const parts = trimmed.split('/');
      if (parts.length !== 3) return null;

      const day = parseInt(parts[0]!, 10);
      const month = parseInt(parts[1]!, 10);
      let year = parseInt(parts[2]!, 10);

      // Handle 2-digit year
      if (year >= 0 && year <= 99) {
        year = 2000 + year;
      }

      if (!isValidDateComponents(day, month, year)) return null;
      return formatDateComponents(day, month, year);
    }

    // Check if already in YYYY-MM-DD format
    if (trimmed.match(/^\d{4}-\d{2}-\d{2}$/)) {
      const parts = trimmed.split('-');
      const year = parseInt(parts[0]!, 10);
      const month = parseInt(parts[1]!, 10);
      const day = parseInt(parts[2]!, 10);

      if (!isValidDateComponents(day, month, year)) return null;
      return trimmed;
    }

    // Unknown format
    return null;
  } catch {
    return null;
  }
}
```

**Supporting helpers that live in the same file and MUST travel with the extract** — from `rate-card-upload.ts:675-685`:

```typescript
// Helper function to validate parsed date components
function isValidDateComponents(day: number, month: number, year: number): boolean {
  return day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1900 && year <= 2100;
}

// Helper function to format date components to YYYY-MM-DD
function formatDateComponents(day: number, month: number, year: number): string {
  const paddedMonth = String(month).padStart(2, '0');
  const paddedDay = String(day).padStart(2, '0');
  return `${year}-${paddedMonth}-${paddedDay}`;
}
```

Both helpers are currently private to `rate-card-upload.ts` and used by `parseDate` only. The extract must move these (or keep them internal to `date-parse.ts`) — `parseDate` cannot be lifted without them.

**Month-abbrev case-insensitivity extension (D-02)** — the existing map is case-sensitive (`'Jan': 1` only matches exact-case `Jan`). Current regex `/^\d{1,2}-[A-Za-z]{3}-\d{2}$/` already *accepts* mixed case at the regex level but the `monthMap[monthStr!]` lookup would return `undefined` for `'mar'` or `'MAR'`. The planner should normalize via something like `monthStr!.charAt(0).toUpperCase() + monthStr!.slice(1).toLowerCase()` before the lookup (or switch to a lowercase-keyed map). D-02 mandates `mar`, `Mar`, `MAR` all parse — behavior change relative to current rate-card parser, but spec says the rate-card suite should continue to pass, which it will (its test inputs use canonical `Mar` case).

**New format branches to append (D-02)** — the four-digit-year `DD-Mon-YYYY` and year-less `DD-Mon` branches. Shape mirrors the existing 2-digit-year branch; add before or after it in the switch ladder. For `DD-Mon` (no year), use `new Date().getFullYear()` per D-04 and surface the imputation via the new return-shape field (see signature below).

**Return signature change (D-01 + D-04)**:

The current private `parseDate(dateString: string): string | null` becomes the shared:

```typescript
export function parseTemplateDate(raw: unknown): {
  value: string | null;
  error?: string;
  imputedYear?: boolean;
};
```

- Widened input: `unknown` (so the validator can pass `cells[key]` directly without a type guard at the call site). Non-string non-Date inputs return `{ value: null, error: 'Invalid date format' }`.
- Added `error?: string` — mirrors the shape used by `shipments/_lib/server/upload-actions.ts:127` (see "do-not-copy" reference below). Used by callers to distinguish "empty input" (no error) from "unparseable format" (error set).
- Added `imputedYear?: boolean` — `true` only on the `DD-Mon` branch; signals the caller should emit the D-04 warning.

---

### Secondary reference (pattern NOT to copy) — `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts:122-159`

```typescript
/**
 * Normalize a date string to YYYY-MM-DD format.
 * Returns null if the value is empty.
 * Returns the normalized string or throws if invalid.
 */
function normalizeDateValue(raw: string): { value: string | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null };

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(trimmed + 'T00:00:00');
    if (isNaN(d.getTime())) return { value: null, error: 'Invalid date format' };
    return { value: trimmed };
  }
  // ...
}
```

**Why this is a reference-only, not a copy-source:**
- It uses `new Date(iso + 'T00:00:00')` — local-timezone string parsing. Works but indirect; the rate-card parser's direct-component approach (no `Date` round-trip) is what `date-format.ts:parseDateFromDatabase` also uses and what D-03 mandates for the Date-cell bypass.
- It handles only 3 formats (YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY — and the MM/DD/YYYY branch is dead code because the regex is identical to DD/MM/YYYY and falls through first).
- The `{ value, error? }` return shape IS worth borrowing — it's the seed for D-01's widened signature.

Takeaway: **Borrow the return-shape convention; do NOT borrow the `new Date(iso + 'T00:00:00')` parsing technique.**

---

### Date-object bypass pattern (D-03) — from `apps/web/lib/utils/date-format.ts:11-29`

```typescript
/**
 * Parse date from database without timezone issues
 * Database stores dates in YYYY-MM-DD format (date-only)
 */
export function parseDateFromDatabase(dateString: string | Date | null | undefined): Date | undefined {
  if (!dateString) return undefined;

  // If it's already a Date object, return it
  if (dateString instanceof Date) return dateString;

  // For YYYY-MM-DD format (date-only), create date in local timezone
  if (dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
    const parts = dateString.split('-').map(Number) as [number, number, number];
    return new Date(parts[0], parts[1] - 1, parts[2]); // month is 0-based in Date constructor
  }

  // For full ISO strings, parse normally
  return new Date(dateString);
}
```

**What the planner extracts for D-03:**
- The `instanceof Date` pre-check (line 19) — use the same guard to identify xlsx-native Date cells before hitting the string-parser path.
- The reverse direction — given a Date, the local-timezone safe way to produce `YYYY-MM-DD` is:
  ```typescript
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  ```
  This is the mirror of `parseDateFromDatabase`'s `new Date(parts[0], parts[1] - 1, parts[2])` construction — both use **local-timezone component extraction**, never `.toISOString()` (which forces UTC and causes the off-by-one bug D-03 warns about).

Planner should place this Date→string helper inside `date-parse.ts` (not as a separate export) since it's an internal branch of `parseTemplateDate`.

---

### MOD `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` (server utility, append)

**Analog:** the file's own existing Phase-37 content (since Phase 38 appends to it).

**Existing file header to preserve verbatim** — from `po-upload-actions.ts:1-21`:

```typescript
import 'server-only';

import * as XLSX from 'xlsx';

import { PO_TEMPLATE_COLUMNS } from './po-template-config';

const TEMPLATE_SHEET_NAME = 'Template';
const HEADER_ROWS_TO_SKIP = 4; // XLSX rows 1-4 are title/instructions/banner/headers.

/**
 * Raw row emitted by extractPoRows. Downstream phases (38 validate, 39 group)
 * consume this shape. See Phase 37 D-05/D-06 for the contract:
 *   - rowNumber: 1-indexed native XLSX row number (matches Excel's row header).
 *   - cells: always contains all 14 keys from PO_TEMPLATE_COLUMNS.
 *     undefined = missing / blank / whitespace-only.
 *     Non-empty cells pass through raw: string | number | Date | boolean.
 */
export type RawRow = {
  rowNumber: number;
  cells: Record<string, unknown>;
};
```

**Established conventions in this file the planner must respect:**
- `import 'server-only'` at file-top — Phase 38's appended code inherits automatically (no change needed).
- **No file-level `'use server'`** — per Phase 37 D-07. `validateRow` is a pure function, not a server action. Do NOT add `'use server'` directives; Phase 39's `parsePoUpload` will be the first true server action and it marks itself per-function.
- `export type RawRow = { ... }` pattern — exported TypeScript type alias. Phase 38's new `RowError` and `ValidatedRow` should follow the same `export type` convention in the same file (D-11 places them here explicitly; alternative location in `po-template-config.ts` is rejected by the CONTEXT because "config should stay schema-only").
- Existing imports: only `'server-only'`, `* as XLSX from 'xlsx'`, and `{ PO_TEMPLATE_COLUMNS } from './po-template-config'`. Phase 38 will add:
  - `REQUIRED_KEYS` to the `./po-template-config` import (already exported from that file, see `po-template-config.ts:104`).
  - A new import `{ parseTemplateDate } from '~/lib/utils/date-parse'` (or the equivalent `@kit`/tsconfig-alias path; check how `date-format.ts` is imported elsewhere to match the path convention).
- Module-local constants use `SCREAMING_SNAKE_CASE` (`TEMPLATE_SHEET_NAME`, `HEADER_ROWS_TO_SKIP`). Follow the same for any new constant Phase 38 introduces (e.g. `CURRENCY_ISO_4217_REGEX = /^[A-Z]{3}$/`).
- Inline JSDoc with multi-line `/** ... */` blocks above each exported function — see `extractPoRows` at lines 44-64. Match this style for `validateRow`, explicitly documenting:
  - Inputs (`RawRow`)
  - Output (`ValidatedRow`)
  - Decision rules from CONTEXT (D-08, D-09, D-10 for `parsed: null` contract)
  - Link to downstream consumers (Phase 39 grouper, Phase 41 upsert)

**Types to add (per D-11, D-15):**

```typescript
export type RowError = {
  field: string;   // raw key from PO_TEMPLATE_COLUMNS[i].key (D-15), e.g. 'order_date', 'qty'
  message: string;
};

export type ValidatedRow = {
  rowNumber: number;
  parsed: PoTemplateRow | null;
  errors: RowError[];
  warnings: RowError[];
};
```

`PoTemplateRow` already exists and is exported from `./po-template-config` (see `po-template-config.ts:76-91`). Import it the same way `PO_TEMPLATE_COLUMNS` is already imported.

---

### Error message shape reference — `apps/web/app/home/[account]/rate-cards/_lib/rate-card-validation.ts:283-310, 515-540`

```typescript
errors.push({
  rowIndex,
  field: 'effectiveFrom',
  value: rateCard.rawEffectiveFrom || '',
  message: `'${rateCard.rawEffectiveFrom}' is not a valid date format. Supported formats: DD/MM/YYYY, DD.MM.YY, DD-Mon-YY, YYYY-MM-DD`,
  severity: 'error'
});
```

```typescript
errors.push({
  rowIndex,
  field: 'currency',
  value: rateCard.currency,
  message: `'${rateCard.currency}' is not a valid currency code format (expected 3 letters like USD, EUR)`,
  severity: 'error'
});
```

**What the planner borrows:**
- The `{ field, message }` key convention (D-15 — rate-card uses an additional `value` and `severity`, Phase 38 deliberately does NOT per D-11, D-15).
- The principle of string-key field names referencing the schema column.

**What the planner explicitly rejects (D-16):**
- The verbose trailing `"Supported formats: DD/MM/YYYY, ..."` tail — Phase 38 says `'Invalid date format'` only (the template's Instructions sheet, built in Phase 34, carries the format list instead).
- The `'${rawValue}' is not a valid...` quoting of the raw input — Phase 38 messages are problem-first, do not echo the user's bad input back.
- The `severity: 'error'` discriminator — Phase 38 separates errors from warnings by **array**, not by property (`errors[]` vs `warnings[]`).

**Exact Phase-38 message strings** (from CONTEXT D-16, reproduced for the planner):
- `'Missing <Header>'` — e.g. `'Missing Order Date'`, `'Missing Description'`, `'Missing PO Number'`. `<Header>` comes from `PO_TEMPLATE_COLUMNS.find(c => c.key === key).header` with trailing `' *'` stripped.
- `'Invalid date format'`
- `'Qty must be a positive integer'`
- `'Unit price must be 0 or greater'`
- `'Invalid <Header>'` — optional-field type error; rare.
- `'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)'` — warnings channel.
- `'Order date year defaulted to <YYYY>'` — warnings channel, `<YYYY>` is the imputed year.

---

### MOD `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` (utility, refactor)

**Analog:** itself — this is a behavior-preserving import swap.

**Current private implementation to remove** — lines 687-765 (the `parseDate` function body shown above).

**Supporting helpers that can EITHER stay in rate-card-upload.ts (kept local for other callers) OR move with the parser extract:**

- `isValidDateComponents` (lines 675-678) — used only by `parseDate` today. Check with `Grep` whether any other function in `rate-card-upload.ts` calls it; if not, move it into `date-parse.ts` as a module-private helper.
- `formatDateComponents` (lines 680-685) — same analysis: move if `parseDate` is the sole caller.

**Call site to update** — the places inside `rate-card-upload.ts` that call `parseDate()`. The planner should `Grep` for `parseDate(` within that file and rewrite each callsite to either:
- Call `parseTemplateDate(raw).value` (discarding the new `error` / `imputedYear` fields since rate-card doesn't surface them today), OR
- Wrap in a local thunk `const parseDate = (s: string) => parseTemplateDate(s).value;` at the top of `rate-card-upload.ts` to minimize diff size.

Either approach is behavior-preserving; the CONTEXT's D-01 discretion note explicitly allows both a one-PR and a two-commit landing strategy.

---

## Shared Patterns

### Pure-function server utilities (no `'use server'` directive)

**Source:** `po-upload-actions.ts:65` (`extractPoRows` signature).

**Apply to:** `validateRow` in the same file.

```typescript
// Pure helper — called BY server actions, not itself an action.
// No 'use server' directive. Inherits 'server-only' from the file header.
export function extractPoRows(buffer: Buffer): RawRow[] {
```

`validateRow(row: RawRow): ValidatedRow` matches this signature shape — synchronous, pure, no async needed, no auth wrapper, no Supabase client.

### Structured error objects with `{ field, message }`

**Source:** `rate-card-validation.ts:287-293` (minus `severity` / `value` / `rowIndex`).
**Apply to:** Every `push()` into `errors[]` or `warnings[]` inside `validateRow`.

```typescript
{
  field: 'order_date',
  message: 'Invalid date format',
}
```

Phase 40's review grid will look up the display header via `PO_TEMPLATE_COLUMNS.find(c => c.key === field)?.header` at render time — the validator stores keys, not headers (D-15).

### Config-driven iteration

**Source:** `po-upload-actions.ts:107-109` (`extractPoRows` iterates `PO_TEMPLATE_COLUMNS`):

```typescript
PO_TEMPLATE_COLUMNS.forEach((column, c) => {
  cells[column.key] = getRawCell(ws, r, c);
});
```

**Apply to:** `validateRow`'s type-dispatch — iterate `PO_TEMPLATE_COLUMNS` and branch on `column.type` (`'date' | 'number' | 'text'`) to select the right coercer. The "Claude's Discretion" section of CONTEXT explicitly suggests "a single `Array<{ key, check }>` drive-table" — `PO_TEMPLATE_COLUMNS` itself is close to that shape already.

### Local-timezone Date component extraction (no `toISOString`)

**Source:** `date-format.ts:22-24` (`parseDateFromDatabase` construction) + `rate-card-upload.ts:681-685` (`formatDateComponents` deconstruction).

**Apply to:** The Date-cell bypass branch in `parseTemplateDate` (D-03).

```typescript
// Given a Date, produce YYYY-MM-DD using local-timezone components
// (mirrors parseDateFromDatabase's construction; avoids UTC off-by-one).
if (raw instanceof Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    value: `${raw.getFullYear()}-${pad(raw.getMonth() + 1)}-${pad(raw.getDate())}`,
  };
}
```

### xlsx cell types from Phase 37's contract

**Source:** `po-upload-actions.ts:17` (inline doc-comment on `RawRow.cells`):

```
* Non-empty cells pass through raw: string | number | Date | boolean.
```

**Apply to:** Every type-coercer in `validateRow`. Each helper must handle the full `string | number | Date | boolean | undefined` range (`undefined` handled by presence check first, then dispatch). Date cells go through the D-03 bypass; number cells pass through if already numeric; string cells go through the regex-whitelist path (D-05, D-06); boolean cells are type errors for every column (no column is boolean-typed in `PO_TEMPLATE_COLUMNS`).

---

## No Analog Found

All three files have exact analogs. Zero "no-analog" entries.

One soft gap worth naming for the planner:
- **Unit test file `po-upload-actions.validate.test.ts`** — the CONTEXT's "Claude's Discretion" calls out that a test file is "strongly recommended" but not mandated. There is no existing test in this feature slice to mirror (Phase 37 did not land a test file). The planner should check `apps/web/app/home/[account]/rate-cards/_lib/` for an existing `rate-card-validation.test.ts` (or equivalent) as a test-file layout analog before writing one from scratch. This is an extension point, not a blocker.

---

## Metadata

**Analog search scope:**
- `apps/web/app/home/[account]/rate-cards/_lib/` (source of the extract + error-shape reference)
- `apps/web/app/home/[account]/shipments/_lib/server/` (secondary date-parser reference; do-not-copy per CONTEXT)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/` (Phase 37's extractor + Phase 33's column config — the file Phase 38 appends to)
- `apps/web/lib/utils/` (sibling directory for the new shared util)

**Files scanned:** 7 (rate-card-upload.ts, rate-card-validation.ts, date-format.ts, format.ts directory listing, upload-actions.ts shipments, po-upload-actions.ts, po-template-config.ts)

**Pattern extraction date:** 2026-04-24
