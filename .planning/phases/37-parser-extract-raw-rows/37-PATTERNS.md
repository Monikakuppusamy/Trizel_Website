# Phase 37: Parser — Extract Raw Rows - Pattern Map

**Mapped:** 2026-04-24
**Files analyzed:** 1 new file
**Analogs found:** 1 / 1 (primary: `po-parser.ts`; schema source: `po-template-config.ts`; sheet-name source: `po-template-generator.ts`)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` (new) | server utility / parser | batch transform (Buffer → RawRow[]) | `apps/web/app/home/[account]/purchase-orders/_lib/server/po-parser.ts` | exact (same library, same module, same buffer→rows shape) |

Supporting references (not "analogs" per se — these are direct dependencies or contract sources Phase 37 must honor):

| File | Role for Phase 37 |
|------|-------------------|
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` | Imported — source of `PO_TEMPLATE_COLUMNS` (14 entries) for col-index → key mapping. Also demonstrates the `import 'server-only';` convention for new files in this dir. |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts` | Informational — holds the `Template` sheet-name contract at line 41 (`const MAIN_SHEET_NAME = 'Template'`) that D-02 looks up. Not imported. |

## Pattern Assignments

### `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` (server utility, batch transform)

**Analog:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-parser.ts`

#### Pattern A — Top-of-file directive

**Source of convention:** `po-template-config.ts:1`, `po-template-generator.ts:1` (both use `import 'server-only'`; `po-parser.ts` is older and lacks it). Phase 37 file MUST open with:

```typescript
import 'server-only';
```

Phase 37 D-07 explicitly rejects file-level `'use server'` because `extractPoRows(buffer: Buffer)` takes a non-serializable Node `Buffer`. Future phases (38/39/41) will add per-function `'use server'` to named async exports only.

#### Pattern B — Import the xlsx library (not exceljs)

**po-parser.ts:1** — the one-line canonical import:

```typescript
import * as XLSX from 'xlsx';
```

Do NOT import `exceljs` here. `po-template-generator.ts` uses exceljs for the write path; `po-parser.ts` and Phase 37's new file use `xlsx` for the read path. D-01 locks this.

#### Pattern C — Cell-reading helper shape

**po-parser.ts:60-81** — the `getCellString` / `getCellNumber` helpers. Phase 37 writes a narrower `getRawCell(ws, row, col): unknown` variant that returns `undefined` (not `null`) for missing/empty, matching D-05's missing sentinel.

Copy the defensive null-check shape from `po-parser.ts:60-68`:

```typescript
function getCellString(
  ws: XLSX.WorkSheet,
  cellAddress: string,
): string | null {
  const cell = ws[cellAddress];
  if (!cell || cell.v === null || cell.v === undefined) return null;
  const val = String(cell.v).trim();
  return val === '' ? null : val;
}
```

**Phase 37 adaptation** — same null-guards, raw `unknown` passthrough, `undefined` sentinel, whitespace-only → `undefined` (per D-03 + D-05). A sketch of the target helper (implementation decided at plan time — this is the shape, not the final code):

```typescript
function getRawCell(ws: XLSX.WorkSheet, row: number, col: number): unknown {
  const addr = XLSX.utils.encode_cell({ r: row, c: col });
  const cell = ws[addr];
  if (!cell || cell.v === null || cell.v === undefined) return undefined;
  // Whitespace-only strings collapse to undefined per D-03 lenient blank definition.
  if (typeof cell.v === 'string' && cell.v.trim() === '') return undefined;
  // Everything else passes through as-is (string / number / Date / boolean).
  return cell.v;
}
```

Note: `po-parser.ts` uses its own `colIndexToLetter` + `cellAddr` helpers (lines 86-103) instead of `XLSX.utils.encode_cell`. Phase 37 SHOULD prefer `XLSX.utils.encode_cell({ r, c })` — it's the documented SheetJS API, already imported via `* as XLSX`, and avoids duplicating index→letter logic. `po-parser.ts` predates this preference.

#### Pattern D — XLSX.read options (with cellDates: true)

**po-parser.ts:485**:

```typescript
const workbook = XLSX.read(buffer, { type: 'buffer' });
```

**Phase 37 extension** (per D-01 Claude's Discretion recommendation in CONTEXT.md):

```typescript
const workbook = XLSX.read(buffer, {
  type: 'buffer',
  cellDates: true,       // native Date objects for date-typed cells (keeps Phase 38 date parser simpler)
  cellNF: false,         // skip number-format strings (unused)
  cellFormula: false,    // skip formula strings (Col O is ignored anyway)
});
```

`cellDates: true` is an established convention in po-parser.ts (via the code_context note in CONTEXT.md). The two new `false` options are additive optimizations; planner may fine-tune.

#### Pattern E — Sheet selection (name-first, fallback-to-index-0)

**po-parser.ts:505-522** — index-0 access with empty-sheets guard:

```typescript
const sheetName = workbook.SheetNames[0];
if (!sheetName) {
  return { success: false, /* ... */ errors: ['Could not read sheet name from workbook'] };
}
const ws = workbook.Sheets[sheetName];
if (!ws) {
  return { success: false, /* ... */ errors: ['Could not read worksheet from workbook'] };
}
```

**Phase 37 divergence** — D-02 requires name-first lookup for the sheet literally named `Template` (the name `po-template-generator.ts:41` writes via `MAIN_SHEET_NAME = 'Template'`), with index-0 fallback, AND Phase 37 throws on structural failures (D-04) rather than returning an error object like po-parser.ts does. Target shape:

```typescript
const TEMPLATE_SHEET_NAME = 'Template'; // matches po-template-generator.ts:41

const sheetName = workbook.SheetNames.includes(TEMPLATE_SHEET_NAME)
  ? TEMPLATE_SHEET_NAME
  : workbook.SheetNames[0];

if (!sheetName) {
  throw new Error('Workbook has no sheets');
}

const ws = workbook.Sheets[sheetName];
if (!ws) {
  throw new Error('Workbook has no sheets');
}
```

Do NOT import `MAIN_SHEET_NAME` from `po-template-generator.ts` — it is a private module-scope const there. Re-declare `TEMPLATE_SHEET_NAME = 'Template'` locally; the string is the contract (CONTEXT.md canonical_refs confirms this is informational-only).

#### Pattern F — Range decoding and row iteration

**po-parser.ts:544-563** — the `!ref` → decoded range pattern:

```typescript
const rangeRef = ws['!ref'];
if (!rangeRef) {
  return { success: false, /* ... */ errors: ['Worksheet appears to be empty'] };
}
const range = XLSX.utils.decode_range(rangeRef);
```

**Phase 37 adaptation** — same decode, but throw/return-empty per D-04 (structural empty-workbook → throw; no-data-rows-after-header-skip → return `[]`). Planner picks exact control flow. Iteration starts at **row index 4** (zero-based, = XLSX row 5) through `range.e.r`, matching the "skip rows 1–4" contract in CONTEXT.md §Phase Boundary.

Emit `rowNumber = r + 1` on each produced `RawRow` (D-06 — 1-indexed native XLSX row number).

#### Pattern G — Per-row cell-address encoding

**po-parser.ts:281-283** — cell access inside iteration:

```typescript
for (let c = 0; c <= range.e.c; c++) {
  const cell = ws[cellAddr(r, c)];
  if (!cell || cell.v === null) continue;
```

**Phase 37 adaptation** — iterate only the 14 `PO_TEMPLATE_COLUMNS` entries (NOT `range.e.c`), per D-08. Column O and beyond are ignored automatically because the iteration bound is `PO_TEMPLATE_COLUMNS.length`:

```typescript
import { PO_TEMPLATE_COLUMNS } from './po-template-config';

// Inside the row loop (for each data row r, 0-indexed, starting at r = 4):
const cells: Record<string, unknown> = {};
for (let c = 0; c < PO_TEMPLATE_COLUMNS.length; c++) {
  const key = PO_TEMPLATE_COLUMNS[c].key; // 'po_number', 'revision', ..., 'pick_warehouse'
  cells[key] = getRawCell(ws, r, c);
}
```

All 14 keys are ALWAYS present in `cells` (D-05: never omit empty keys, `undefined` is the missing sentinel).

#### Pattern H — Lenient blank-row filter

**po-parser.ts:424-430** — the "empty row" check in the existing parser (uses Lovisa-specific signal fields):

```typescript
// Skip truly empty rows (no item no, no description, no qty)
if (!lovisaItemNo && !description && qty === null) {
  emptyRowStreak++;
  if (emptyRowStreak >= 3) break;
  continue;
}
```

**Phase 37 divergence** — D-03 lenient definition applies to ALL 14 template columns (not a signal subset) and DOES NOT terminate on streak (Phase 37 continues through the whole data range so `rowNumber` stays authentic per D-06). After building `cells`, check:

```typescript
const isBlank = Object.values(cells).every((v) => v === undefined);
if (isBlank) continue;
```

Because `getRawCell` already collapses whitespace-only strings to `undefined`, a single `=== undefined` check against all 14 values IS the lenient blank definition. No separate trim pass needed.

#### Pattern I — Function-level export + no side effects

**po-parser.ts:483** — the single exported function:

```typescript
export function parsePoExcelFile(buffer: Buffer): ExtractionResult {
```

**Phase 37 adaptation** — same pattern (named, non-async, takes Buffer), narrower return type, no try/catch wrapping (D-04 says throw on structural failures; Phase 39 is the try/catch boundary):

```typescript
export type RawRow = {
  rowNumber: number;               // 1-indexed native XLSX row number (D-06)
  cells: Record<string, unknown>;  // always all 14 keys; undefined = missing (D-05)
};

export function extractPoRows(buffer: Buffer): RawRow[] {
  // ... implementation per Patterns D → H above
}
```

Declare `RawRow` in THIS file (not in `po-template-config.ts`) — per CONTEXT.md Claude's Discretion recommendation (a): RawRow is parser-pipeline machinery; `po-template-config.ts` is a pure schema module.

#### Pattern J — Error wrapping on XLSX.read failure

**po-parser.ts:484-634** wraps the ENTIRE parse in try/catch and returns a structured error-result. **Phase 37 diverges** per D-04: throw on structural failures, Phase 39 is the try/catch boundary. Recommended wrap:

```typescript
let workbook: XLSX.WorkBook;
try {
  workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true, cellNF: false, cellFormula: false });
} catch (err) {
  throw new Error('Invalid XLSX file', { cause: err });
}
```

The `{ cause: err }` form preserves the underlying library error for logging without exposing internals in the UI message (Phase 39 converts to structured response). CONTEXT.md Claude's Discretion marks `PoParseError` class, rethrow-as-is, and `{ cause }` as all acceptable — `{ cause }` is the simplest.

---

## Shared Patterns

### Server-only module preamble

**Source:** `po-template-config.ts:1`, `po-template-generator.ts:1`
**Apply to:** The new `po-upload-actions.ts` file (and all future `_lib/server/*.ts` modules in this dir)

```typescript
import 'server-only';
```

Single line, no quotes-style variation, no trailing semicolon drift. `po-parser.ts` is older and omits this, but the newer Phase 33/34 files establish it as the convention for this module.

### xlsx cell-address encoding

**Source:** `po-parser.ts:86-103` (custom helpers) — but **preferred** approach uses the built-in:

```typescript
XLSX.utils.encode_cell({ r: rowIndex, c: colIndex })  // 0-indexed r/c → 'A1', 'B5', 'N19', ...
```

**Apply to:** Phase 37's `getRawCell` helper. No need to re-implement `colIndexToLetter` + `cellAddr` — `XLSX.utils.encode_cell` is already available via `import * as XLSX from 'xlsx'`.

### Iteration bound from config (not hardcoded)

**Source:** `po-template-generator.ts:48-52` — derives column counts from config at module load:

```typescript
const PO_HEADER_COL_COUNT  = PO_HEADER_KEYS.length;            // 8
const LINE_ITEM_COL_COUNT  = LINE_ITEM_KEYS.length;            // 6
```

**Apply to:** Phase 37's column-iteration loop — use `PO_TEMPLATE_COLUMNS.length` (=14), NOT the literal `14`, NOT the letter range `'A'..'N'`. Per CONTEXT.md §specifics: "Treat the 14-column iteration as authoritative — do NOT hardcode 'A through N' anywhere."

### Sheet-name contract

**Source:** `po-template-generator.ts:41` — `const MAIN_SHEET_NAME = 'Template'`
**Apply to:** Phase 37's sheet lookup (Pattern E above). The literal string `'Template'` is the contract. Do NOT import the const (it's module-private); re-declare locally.

---

## No Analog Found

No files in this "no analog" bucket — `po-parser.ts` is a direct structural analog for the buffer-in/rows-out shape, and the remaining details (server-only preamble, config-driven iteration, sheet-name contract) are covered by the newer sibling files.

## Non-Patterns (Explicitly Excluded)

These patterns exist in `po-parser.ts` but Phase 37 MUST NOT copy them:

| Anti-pattern in po-parser.ts | Why Phase 37 diverges |
|------------------------------|-----------------------|
| Label-scanning header fields across the first 20 rows (`scanHeaderFields`, lines 160-228) | Phase 37 uses a fixed-position template with rows 1–4 as known-skip header; no label scanning. |
| Dynamic line-item header-row detection (`findLineItemHeaderRow`, lines 250-322) | Phase 37 knows data starts at XLSX row 5; no header-row search. |
| Section-header detection (`isSectionHeader`, lines 328-360) | Phase 37's template has no section headers — 14 columns, homogeneous rows. |
| Confidence scoring (`scoreHeaderField`, `scoreLineItemField`, `FieldConfidence`) | Phase 37 does ZERO validation (CONTEXT.md §specifics — validation is Phase 38). |
| Error-result objects (`{ success: false, errors: [...] }`) | Phase 37 throws on structural failures per D-04 (Phase 39 is the try/catch boundary). |
| Empty-row streak termination (`emptyRowStreak >= 3 && break`, line 428) | Phase 37 continues through the full data range so `rowNumber` remains authentic per D-06. |
| 3-consecutive-blanks heuristic | Blanks are silently skipped individually (D-03); no streak logic. |
| Type coercion (`Number(cell.v)`, `String(cell.v)`) | Phase 37 returns raw `unknown` — coercion is Phase 38's job. CONTEXT.md §specifics: "Do NOT introduce any validation, any coercion... in Phase 37." |
| Omitting the `cellDates: true` option | Phase 37 requires it (D-01 + D-05 Date passthrough). |

## Metadata

**Analog search scope:** `apps/web/app/home/[account]/purchase-orders/_lib/server/` (all 3 existing files read)
**Files scanned:** 3 (po-parser.ts, po-template-config.ts, po-template-generator.ts partial)
**Pattern extraction date:** 2026-04-24
