---
phase: 38-parser-row-level-validation
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/lib/utils/date-parse.ts
autonomous: true
requirements:
  - UPLD-03

must_haves:
  truths:
    - "New shared util exports parseTemplateDate(raw: unknown): { value: string | null; error?: string; imputedYear?: boolean } from apps/web/lib/utils/date-parse.ts"
    - "Every format the pre-existing private rate-card parseDate accepted still parses (YYYY-MM-DD, DD/MM/YYYY, DD/MM/YY, D/M/YYYY, D/M/YY, DD.MM.YYYY, DD.MM.YY, DD-Mon-YY) — behavior-preserving extract"
    - "Two new branches accept DD-Mon-YYYY (4-digit year) and DD-Mon (no year; imputes current year and sets imputedYear: true)"
    - "Month abbreviations are case-insensitive: 'mar', 'Mar', 'MAR' all parse"
    - "Native JS Date input is supported (bypasses string parser; emits YYYY-MM-DD via local-timezone component extraction, mirroring parseDateFromDatabase to avoid UTC off-by-one)"
    - "Invalid date components (e.g., 32/13/2026) return { value: null, error: 'Invalid date format' } — never throws"
    - "Non-string non-Date non-empty input (number, boolean) returns { value: null, error: 'Invalid date format' }"
    - "Empty input (null, undefined, empty string, whitespace-only string) returns { value: null } with no error field set"
  artifacts:
    - path: "apps/web/lib/utils/date-parse.ts"
      provides: "Shared date parser consumed by Phase 38 PO validator and the Phase 38 rate-card refactor"
      exports: ["parseTemplateDate"]
      contains: "export function parseTemplateDate"
  key_links:
    - from: "apps/web/lib/utils/date-parse.ts"
      to: "(internal helpers isValidDateComponents + formatDateComponents + local-tz Date extraction)"
      via: "module-private helper functions"
      pattern: "isValidDateComponents|formatDateComponents"
---

<objective>
Create a new shared isomorphic util `apps/web/lib/utils/date-parse.ts` that exports `parseTemplateDate(raw: unknown): { value: string | null; error?: string; imputedYear?: boolean }`. The body is extracted verbatim-behavior-preserving from the private `parseDate()` in `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts:687-765`, widened to accept `unknown`, extended with two new format branches (`DD-Mon-YYYY` and `DD-Mon`), and augmented with a native `Date` bypass path. This is the single source of truth for date parsing used by both the rate-card upload (refactor lands in Plan 02) and the Phase 38 PO row validator (Plan 03).

Purpose: UPLD-03 mandates reusing the TRZ-20 shipment date parser across multiple upload flows. A shared util prevents date-format drift between rate-card uploads and the new PO upload, and it's the mechanical precondition for every other task in this phase.

Output: `apps/web/lib/utils/date-parse.ts` — one new file, one exported function, module-private helpers colocated. No changes to any other file in this plan (rate-card import swap is Plan 02; PO validator is Plan 03).
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/38-parser-row-level-validation/38-CONTEXT.md
@.planning/phases/38-parser-row-level-validation/38-PATTERNS.md
@apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts
@apps/web/lib/utils/date-format.ts

<interfaces>
<!-- Extracted from codebase — the contracts the new util must honour. -->

From apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts:675-765 (the source of the extract):
```typescript
// Helpers (module-private today; must travel with the extract):
function isValidDateComponents(day: number, month: number, year: number): boolean {
  return day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1900 && year <= 2100;
}

function formatDateComponents(day: number, month: number, year: number): string {
  const paddedMonth = String(month).padStart(2, '0');
  const paddedDay = String(day).padStart(2, '0');
  return `${year}-${paddedMonth}-${paddedDay}`;
}

// Current private parser (signature widens and return shape changes per D-01):
function parseDate(dateString: string): string | null {
  if (!dateString || !dateString.trim()) return null;
  const trimmed = dateString.trim();
  try {
    // DD-Mon-YY (case-sensitive today; must become case-insensitive per D-02)
    if (trimmed.match(/^\d{1,2}-[A-Za-z]{3}-\d{2}$/)) { /* ... */ }
    // DD.MM.YY or DD.MM.YYYY
    if (trimmed.includes('.')) { /* split('.'), 2-digit-year expansion, validate */ }
    // DD/MM/YYYY or DD/MM/YY (D/M/YYYY and D/M/YY already covered — split('/') accepts 1-or-2-digit day/month)
    if (trimmed.includes('/')) { /* split('/'), 2-digit-year expansion, validate */ }
    // YYYY-MM-DD
    if (trimmed.match(/^\d{4}-\d{2}-\d{2}$/)) { /* pass through */ }
    return null;
  } catch { return null; }
}
```

From apps/web/lib/utils/date-format.ts (sibling file — layout + local-tz pattern to mirror):
```typescript
// File header style (NO 'import "server-only"' — this directory is isomorphic):
/**
 * Consistent date formatting utilities ...
 */
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Local-tz Date construction pattern (D-03 uses the inverse for Date -> YYYY-MM-DD):
export function parseDateFromDatabase(dateString: string | Date | null | undefined): Date | undefined {
  if (!dateString) return undefined;
  if (dateString instanceof Date) return dateString;
  if (dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
    const parts = dateString.split('-').map(Number) as [number, number, number];
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  return new Date(dateString);
}
```
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create apps/web/lib/utils/date-parse.ts with parseTemplateDate (extract + Date bypass + DD-Mon-YYYY + DD-Mon + case-insensitive month)</name>
  <files>apps/web/lib/utils/date-parse.ts</files>
  <read_first>
    - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts (read lines 675-770 — the exact function bodies to extract: isValidDateComponents, formatDateComponents, parseDate)
    - apps/web/lib/utils/date-format.ts (read lines 1-30 — sibling file header style, MONTH_NAMES shape, parseDateFromDatabase local-tz pattern)
    - .planning/phases/38-parser-row-level-validation/38-CONTEXT.md (re-read D-01, D-02, D-03, D-04 — they define the return shape, the full accepted format list, the Date bypass, and the DD-Mon year-imputation behavior)
    - .planning/phases/38-parser-row-level-validation/38-PATTERNS.md (re-read the "NEW apps/web/lib/utils/date-parse.ts" section and the "Date-object bypass pattern (D-03)" section — they show the exact mirror code)
  </read_first>
  <action>
Create a NEW file `apps/web/lib/utils/date-parse.ts`. NO `import 'server-only'` directive (the `apps/web/lib/utils/` directory is isomorphic — confirmed by checking `date-format.ts` and `format.ts` in the same directory, neither of which has the directive).

**File header** (JSDoc block at top, mirroring `date-format.ts` style):
```typescript
/**
 * Shared date parser for spreadsheet upload flows (rate-card upload, multi-PO upload).
 *
 * Accepts the following input shapes and normalizes to YYYY-MM-DD:
 *   - YYYY-MM-DD         (pass-through after component validation)
 *   - DD/MM/YYYY         (slash-separated, 4-digit year)
 *   - DD/MM/YY           (slash-separated, 2-digit year -> 20YY)
 *   - D/M/YYYY           (1-or-2-digit day/month, 4-digit year)
 *   - D/M/YY             (1-or-2-digit day/month, 2-digit year -> 20YY)
 *   - DD.MM.YYYY         (dot-separated, 4-digit year)
 *   - DD.MM.YY           (dot-separated, 2-digit year -> 20YY)
 *   - DD-Mon-YYYY        (e.g. "15-Mar-2026"; Mon is case-insensitive)
 *   - DD-Mon-YY          (e.g. "15-Mar-26"; 2-digit year -> 20YY; Mon case-insensitive)
 *   - DD-Mon             (e.g. "15-Mar"; imputes current year, signals imputedYear: true)
 *   - native Date        (xlsx with cellDates: true emits Date objects for date-typed cells;
 *                         formatted to YYYY-MM-DD via local-timezone component extraction
 *                         to avoid UTC midnight off-by-one bugs — same pattern as
 *                         parseDateFromDatabase in apps/web/lib/utils/date-format.ts)
 *
 * Output is always a YYYY-MM-DD string (or null on empty/invalid input).
 *
 * Callers:
 *   - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts (rate-card uploads)
 *   - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts (multi-PO uploads, Phase 38)
 */
```

**Month abbrev map (lowercase-keyed for case-insensitive lookup — D-02 mandate)**:
```typescript
const MONTH_ABBREV: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
```

**Module-private helpers (copied verbatim from rate-card-upload.ts:675-685)**:
```typescript
function isValidDateComponents(day: number, month: number, year: number): boolean {
  return day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1900 && year <= 2100;
}

function formatDateComponents(day: number, month: number, year: number): string {
  const paddedMonth = String(month).padStart(2, '0');
  const paddedDay = String(day).padStart(2, '0');
  return `${year}-${paddedMonth}-${paddedDay}`;
}
```

**Exported function signature (D-01)**:
```typescript
export function parseTemplateDate(raw: unknown): {
  value: string | null;
  error?: string;
  imputedYear?: boolean;
};
```

**Implementation order inside the function body** (each branch returns early; ALL branches on invalid components return `{ value: null, error: 'Invalid date format' }`):

1. **Empty input** — `raw === null || raw === undefined` → return `{ value: null }` (NO error field).

2. **Native Date bypass (D-03)** — `raw instanceof Date`:
   - If `isNaN(raw.getTime())` → return `{ value: null, error: 'Invalid date format' }`.
   - Otherwise:
     ```typescript
     const pad = (n: number) => String(n).padStart(2, '0');
     return { value: `${raw.getFullYear()}-${pad(raw.getMonth() + 1)}-${pad(raw.getDate())}` };
     ```

3. **Non-string guard** — `typeof raw !== 'string'` (after the Date branch, this catches `number`, `boolean`, etc.) → return `{ value: null, error: 'Invalid date format' }`.

4. **String path** — `const trimmed = raw.trim();`
   - If `trimmed === ''` → return `{ value: null }` (NO error — empty cell, not invalid).
   - Wrap the remainder in a `try { ... } catch { return { value: null, error: 'Invalid date format' }; }`.

5. **DD-Mon-YYYY branch (NEW per D-02)** — match `/^\d{1,2}-[A-Za-z]{3}-\d{4}$/`:
   - Split on `-`; `dayStr`, `monthStr`, `yearStr`.
   - `const month = MONTH_ABBREV[monthStr.toLowerCase()];` — `if (!month) return { value: null, error: 'Invalid date format' };`
   - `const day = parseInt(dayStr, 10); const year = parseInt(yearStr, 10);`
   - `if (!isValidDateComponents(day, month, year)) return { value: null, error: 'Invalid date format' };`
   - `return { value: formatDateComponents(day, month, year) };`

6. **DD-Mon-YY branch (PRESERVED, now case-insensitive per D-02)** — match `/^\d{1,2}-[A-Za-z]{3}-\d{2}$/`:
   - Split on `-`; lookup via `MONTH_ABBREV[monthStr.toLowerCase()]`; `year = 2000 + parseInt(yearStr, 10)`; validate + format as above.

7. **DD-Mon branch (NEW per D-02 + D-04)** — match `/^\d{1,2}-[A-Za-z]{3}$/`:
   - Split on `-`; `dayStr`, `monthStr` (no year).
   - `const month = MONTH_ABBREV[monthStr.toLowerCase()];` — if undefined → error.
   - `const day = parseInt(dayStr, 10);`
   - `const year = new Date().getFullYear();` — D-04 current-calendar-year imputation.
   - `if (!isValidDateComponents(day, month, year)) return { value: null, error: 'Invalid date format' };`
   - `return { value: formatDateComponents(day, month, year), imputedYear: true };` — D-04 mandates the flag.

8. **Dot-separated branch (PRESERVED)** — `trimmed.includes('.')`:
   - `const parts = trimmed.split('.');` — `if (parts.length !== 3) return { value: null, error: 'Invalid date format' };`
   - `const day = parseInt(parts[0], 10); const month = parseInt(parts[1], 10); let year = parseInt(parts[2], 10);`
   - 2-digit year expansion: `if (year >= 0 && year <= 99) year = 2000 + year;`
   - Validate with `isValidDateComponents`; return `{ value: formatDateComponents(...) }` or error.

9. **Slash-separated branch (PRESERVED)** — `trimmed.includes('/')`:
   - Identical structure to the dot branch (split on `/`).

10. **YYYY-MM-DD branch (PRESERVED)** — match `/^\d{4}-\d{2}-\d{2}$/`:
    - Split on `-`; `year = parseInt(parts[0], 10), month = parseInt(parts[1], 10), day = parseInt(parts[2], 10)`.
    - Validate with `isValidDateComponents`; on success return `{ value: trimmed }` (pass-through).

11. **Fall-through (unknown format)** — return `{ value: null, error: 'Invalid date format' }`.

**Ordering invariants:**
- DD-Mon-YYYY check MUST run BEFORE DD-Mon-YY (the 4-digit year regex would otherwise be preempted — not possible here since regexes are anchored with `$`, but the convention keeps the branches in strict-to-loose order).
- DD-Mon-YY check MUST run BEFORE DD-Mon (same reason — anchored regexes exclude each other, but branch ordering is strict-to-loose).
- The Date-object bypass MUST run BEFORE any string guard.

**Do NOT do any of the following:**
- Do NOT strip currency symbols, thousands separators, or whitespace internal to the value (per D-07; the string path only `trim()`s the outer whitespace).
- Do NOT use `new Date(isoString)` to parse YYYY-MM-DD (the timezone-ambiguity bug the D-03 rationale calls out). Parse components directly.
- Do NOT use `.toISOString()` to format a Date (forces UTC; causes off-by-one for cells near midnight local time). Use the `getFullYear() / getMonth()+1 / getDate()` construction shown above.
- Do NOT accept MM/DD/YYYY (US order) — CONTEXT explicitly defers this to a future locale mode (see `<deferred>`).
- Do NOT add `import 'server-only'` — this file must be isomorphic.

**Edge cases that MUST test as "invalid"** (all return `{ value: null, error: 'Invalid date format' }`):
- `'32/13/2026'` (day and month both out of range)
- `'29/02/2025'` (Feb 29 in non-leap year — NOT caught by isValidDateComponents as-currently-coded since the helper only checks `day <= 31`; leaving as-is preserves rate-card parser behavior — do NOT add leap-year handling in this extract)
- `'2026-13-01'` (month 13)
- `'abc'`
- `'15/Mar/2026'` (wrong separator mix — slashes with month name is not in the format list)
- Boolean `true`, number `42`, object `{}`

**Edge cases that MUST test as "valid"**:
- `'2026-03-15'` → `{ value: '2026-03-15' }`
- `'15/03/2026'` → `{ value: '2026-03-15' }`
- `'15/3/26'` → `{ value: '2026-03-15' }` (D/M/YY — 2-digit year, 1-digit month)
- `'15.03.2026'` → `{ value: '2026-03-15' }`
- `'15-Mar-2026'` → `{ value: '2026-03-15' }` (D-02 new)
- `'15-mar-2026'`, `'15-MAR-2026'` → `{ value: '2026-03-15' }` (D-02 case-insensitive)
- `'15-Mar'` (assuming current year is 2026) → `{ value: '2026-03-15', imputedYear: true }` (D-04)
- `new Date(2026, 2, 15)` → `{ value: '2026-03-15' }` (D-03 Date bypass)
- `''`, `'   '`, `null`, `undefined` → `{ value: null }` (no error)

This task only creates the new file. It does NOT modify `rate-card-upload.ts` (Plan 02 handles that swap). It does NOT modify `po-upload-actions.ts` (Plan 03 handles that).
  </action>
  <verify>
    <automated>pnpm --filter web typecheck</automated>
  </verify>
  <acceptance_criteria>
    - File exists: `test -f apps/web/lib/utils/date-parse.ts` exits 0.
    - Exports the function: `grep -E "^export function parseTemplateDate\(raw: unknown\)" apps/web/lib/utils/date-parse.ts` returns a match.
    - Return shape declares all three fields: `grep "imputedYear" apps/web/lib/utils/date-parse.ts` AND `grep "error" apps/web/lib/utils/date-parse.ts` AND `grep "value" apps/web/lib/utils/date-parse.ts` each return at least one match.
    - Date-bypass branch present: `grep "instanceof Date" apps/web/lib/utils/date-parse.ts` returns a match.
    - DD-Mon-YYYY branch present: `grep -E "\\\\d\\{1,2\\}-\\[A-Za-z\\]\\{3\\}-\\\\d\\{4\\}" apps/web/lib/utils/date-parse.ts` returns a match (the 4-digit-year regex).
    - DD-Mon (year-imputation) branch present: `grep "new Date().getFullYear()" apps/web/lib/utils/date-parse.ts` returns a match AND `grep "imputedYear: true" apps/web/lib/utils/date-parse.ts` returns a match.
    - Case-insensitive month lookup present: `grep "toLowerCase" apps/web/lib/utils/date-parse.ts` returns a match (used on monthStr).
    - Module-private helpers colocated: `grep "isValidDateComponents" apps/web/lib/utils/date-parse.ts` AND `grep "formatDateComponents" apps/web/lib/utils/date-parse.ts` each return matches.
    - Local-tz Date formatting (NOT toISOString): `grep "toISOString" apps/web/lib/utils/date-parse.ts` returns NO matches; `grep "getFullYear" apps/web/lib/utils/date-parse.ts` returns a match.
    - NO server-only directive: `grep "'server-only'" apps/web/lib/utils/date-parse.ts` returns NO matches.
    - Error string is the exact D-16 literal: `grep "'Invalid date format'" apps/web/lib/utils/date-parse.ts` returns a match.
    - `pnpm --filter web typecheck` exits 0.
  </acceptance_criteria>
  <done>Shared `parseTemplateDate` util exists at `apps/web/lib/utils/date-parse.ts` with the full D-01/D-02/D-03/D-04 behavior. Typecheck clean. Rate-card-upload.ts and po-upload-actions.ts are untouched — the swap-in (Plan 02) and the consumer (Plan 03) can now begin in parallel.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| spreadsheet cell → parser | User-supplied cell values (from Phase 37's xlsx read with cellDates: true) cross into this pure function. Any string or Date or other primitive is accepted; the parser is the whitelist gate. |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-38-01 | Tampering | `parseTemplateDate` input | mitigate | Input type is `unknown`; every branch returns a tagged union `{ value, error?, imputedYear? }`. Non-string non-Date inputs fall through to `{ value: null, error: 'Invalid date format' }` — no type confusion possible downstream. |
| T-38-02 | Denial of Service | Regex engines in branch guards | mitigate | All regexes are anchored `/^...$/` with bounded character classes and NO nested quantifiers. No catastrophic backtracking possible. Explicit: `/^\d{1,2}-[A-Za-z]{3}-\d{4}$/`, `/^\d{1,2}-[A-Za-z]{3}-\d{2}$/`, `/^\d{1,2}-[A-Za-z]{3}$/`, `/^\d{4}-\d{2}-\d{2}$/`. |
| T-38-03 | Information Disclosure | Error message `'Invalid date format'` | accept | Message is a static literal — does NOT echo the raw user input back into `error`. No information leak. Callers (Phase 40's UI) render this message as plain text; user input is echoed only via the distinct `field` key lookup in the config, not via the validator's error channel. |
| T-38-04 | Elevation of Privilege | File's ambient context | accept | File is a pure function with no file-system, network, DB, or auth-surface interactions. No `import 'server-only'` (intentionally isomorphic); no elevation risk. |
</threat_model>

<verification>
- `pnpm --filter web typecheck` passes.
- All `<acceptance_criteria>` greps return the expected presence/absence.
- No changes to rate-card-upload.ts or po-upload-actions.ts (Plans 02 and 03 own those).
</verification>

<success_criteria>
- `apps/web/lib/utils/date-parse.ts` exists and exports `parseTemplateDate`.
- All 10 accepted formats from D-02 + the Date bypass from D-03 are implemented.
- `imputedYear: true` flag appears only on the DD-Mon branch (D-04).
- Error messages use the exact D-16 literal `'Invalid date format'`.
- File is isomorphic (no `'server-only'` directive).
- Typecheck clean; no downstream file modifications in this plan.
</success_criteria>

<output>
After completion, create `.planning/phases/38-parser-row-level-validation/38-01-SUMMARY.md` summarizing the file created, the full accepted format list, and the return-shape contract that Plans 02 and 03 will consume.
</output>
