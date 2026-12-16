# Phase 37: Parser — Extract Raw Rows - Context

**Gathered:** 2026-04-24
**Status:** Ready for planning

<domain>
## Phase Boundary

A pure, server-side extraction step that takes the uploaded `.xlsx` buffer (already type-validated at the UI boundary in Phase 36) and returns one `RawRow` per data row. The function `extractPoRows(buffer: Buffer): RawRow[]` lives in a brand-new `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` module (first time this file exists; Phase 34 used a separate `po-template-generator.ts`).

The extractor:
- Loads the workbook, picks the `Template` sheet (name lookup with index-0 fallback — D-03),
- Skips XLSX rows 1–4 (title, instructions, section banner, column headers),
- Maps cell values for rows 5+ via column index → `PO_TEMPLATE_COLUMNS[i].key` (14 keys),
- Silently drops rows where every template column is empty under a lenient definition (trimmed-empty strings count as empty — D-02),
- Preserves the original 1-indexed XLSX row number on each returned `RawRow` (so Phase 40 UI can say "Row 14: Missing Description" and the user can find that row in their spreadsheet),
- Ignores column O "Total" entirely (a calculated column; Phase 33 already excluded it from `PO_TEMPLATE_COLUMNS` so iterating the 14 entries skips it naturally),
- Applies zero validation, zero coercion, zero grouping — those are Phases 38, 38, and 39 respectively.

Files introduced:
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` (new — first file in this module)

Files touched: none.

Out of scope for Phase 37:
- Required-field checks, type coercion, date parsing — Phase 38.
- Per-row error objects, `ValidatedRow` shape — Phase 38.
- PO grouping, header-conflict detection, `parsePoUpload()` UI-facing server action — Phase 39.
- Any UI wiring — Phase 40.
- Any DB writes — Phase 41.
- Entry-point changes on the PO list page — deferred from Phase 36.

</domain>

<decisions>
## Implementation Decisions

### XLSX library
- **D-01:** Use the `xlsx` package (`^0.18.5`, already in `apps/web/package.json` and already used by `po-parser.ts` for the single-PO AI-extraction flow). Do NOT use `exceljs` here, even though Phase 34's `po-template-generator.ts` writes the template with `exceljs`. Rationale: read-path consistency within the purchase-orders module (single-PO flow reads with `xlsx`, multi-PO flow also reads with `xlsx`), smaller runtime footprint for the read path, and the API shape the team already knows (`XLSX.read(buffer, { ... })` → `workbook.Sheets[name]` → `ws[cellAddress].v`). The existing single-PO `po-parser.ts` is the mirror pattern for HOW to read an xlsx buffer cell-by-cell; Phase 37 borrows its helper shape (`getCellString`/`getCellNumber`-style utilities) but returns raw untyped values rather than typed domain objects.

### Sheet selection
- **D-02:** Look up the worksheet by name `Template` first (the name Phase 34's generator writes via `MAIN_SHEET_NAME = 'Template'` in `po-template-generator.ts:41`), and fall back to `workbook.SheetNames[0]` if the named sheet isn't found. Rationale: if a user opens the downloaded template in Excel and drags Instructions or Legend to the front of their copy, the spec-literal "first sheet" rule would silently read the wrong sheet and produce only validation noise downstream. Name-first with fallback costs ~5 lines of defensive code and prevents that failure mode. If neither `Template` nor index 0 exists (empty workbook), this is a structural failure — see D-04.

### Blank row definition
- **D-03:** Lenient — a row is "blank" (silently filtered out) iff every cell across the 14 `PO_TEMPLATE_COLUMNS` keys is either missing, `null`, `undefined`, or (after `String(v).trim()`) the empty string. A stray space or tab typed into any of the 14 template columns does NOT resurrect the row as a data row. Rationale: users accidentally type whitespace into spreadsheet cells; treating those rows as "data rows full of validation errors" produces noisy downstream errors without any user-actionable signal. Column O ("Total") is NOT part of the emptiness check — a row where only the Total formula has a value (e.g. the formula evaluates to `""`) is still a blank row.

### Malformed-file error surface
- **D-04:** Throw on structural failures; return `[]` on "valid xlsx, no data rows after header skip". Specifically:
  - Buffer is not a valid XLSX (`XLSX.read` throws) → rethrow as-is OR wrap in a `new Error('Invalid XLSX file')` with the library error attached as `cause`. Either is acceptable at plan time (see Claude's Discretion).
  - `Template` named sheet missing AND `SheetNames[0]` missing (empty workbook) → `throw new Error('Workbook has no sheets')`.
  - Sheet exists but has zero rows beyond rows 1–4 → return `[]`. This is NOT an error; Phase 40's UI shows a neutral "No POs found in file" message for this case (matches verification matrix test #9).
  - Sheet exists with ONLY blank intermediate rows (all filtered out by D-03) → return `[]`. Same as zero-row case — no POs, no error.
  Rationale: Phase 39's `parsePoUpload()` wraps `extractPoRows` in a try/catch and converts thrown errors into a structured response the UI can render. Keeping that distinction (`throw` for "can't parse this file" vs `[]` for "file is valid but empty") lets Phase 40 show two genuinely different empty states instead of conflating them.

### RawRow shape + uniform missing sentinel
- **D-05:** `RawRow = { rowNumber: number; cells: Record<string, unknown> }` where `cells` contains all 14 keys from `PO_TEMPLATE_COLUMNS[i].key`, with `undefined` for empty cells. Downstream (Phase 38) iterates `REQUIRED_KEYS` and checks `raw.cells[key] == null` uniformly — a single missing-sentinel contract across the pipeline. Do NOT omit empty keys from `cells`; do NOT populate with empty strings (whitespace-trimmed empties become `undefined`, matching D-03's lenient blank definition). Non-empty cells pass through as-is with whatever type `xlsx` produces — `string`, `number`, `Date` (if `cellDates: true` at `XLSX.read` time), or `boolean`. No per-field coercion in this phase.

### rowNumber semantics
- **D-06:** `rowNumber` is the xlsx library's native 1-indexed sheet row number (the number shown in Excel's row header on the left), NOT a 0-indexed iteration counter or a synthetic sequence. For a canonical file with 15 data rows starting at row 5 (no blank rows), `rowNumber` runs 5, 6, 7, …, 19. For the verification-matrix file with 15 data rows + 2 blank intermediate rows, `rowNumber` skips the blank rows (e.g. 5, 6, 7, 8, 9, 10, 12, 13, …) so error messages point at the exact Excel row. This is what makes success criterion #5 verifiable — a user reading "Row 14: Missing Description" can navigate to row 14 in their copy of the spreadsheet.

### File-level directives + server-action boundary
- **D-07:** `po-upload-actions.ts` opens with `import 'server-only'` at the top. It does NOT get a top-level `'use server'` directive in Phase 37. Rationale: `extractPoRows(buffer: Buffer)` takes a Node `Buffer` parameter that cannot cross the RPC boundary from a client component, so it is not (and cannot be) a client-callable server action. The `'use server'` directive will be added at the individual-function level in Phase 39 for `parsePoUpload(buffer: Buffer)` (itself called from a server action in Phase 40 that receives a `FormData` upload and extracts the buffer server-side). Phase 41's `confirmPoUpload(pos: ParsedPo[])` will also be a named server action. Mixing `'use server'` at the file level here would force every export — including the internal helpers like `extractPoRows` — to meet the server-action serialization rules, which Buffer violates. Per-function `'use server'` inside named async functions is the escape valve.

### Column O handling
- **D-08:** Column O ("Total") is ignored automatically because `PO_TEMPLATE_COLUMNS` has exactly 14 entries (Phase 33 D-05) and the extractor iterates `PO_TEMPLATE_COLUMNS[i]` for `i ∈ [0, 13]` → maps to Excel columns A–N. No explicit skip for column O is needed; the iteration bound IS the skip. If a future phase adds a 15th entry to `PO_TEMPLATE_COLUMNS`, that's a Phase 33 schema change — Phase 37 inherits whatever the config says.

### Claude's Discretion
- **Exact `XLSX.read()` options.** Recommended: `XLSX.read(buffer, { type: 'buffer', cellDates: true, cellNF: false, cellFormula: false })`. `cellDates: true` returns JS `Date` objects for date-typed cells (saves Phase 38's date parser from dealing with serial numbers AND strings). `cellNF: false` skips number format strings (unused). `cellFormula: false` skips formula strings (we only want cached values; Total column is ignored anyway). Planner may fine-tune.
- **Error wrapping style.** Whether `XLSX.read` failure is rethrown as-is, wrapped with `new Error('Invalid XLSX file', { cause: err })`, or wrapped in a named `PoParseError` class. Any of the three is fine — Phase 39's try/catch flattens all of them to a UI-friendly message. Recommend the simplest: wrap with `{ cause: err }`.
- **Cell-reading helper shape.** Whether to introduce private helpers like `readCellValue(ws, row, colIndex): unknown` or inline the `ws[XLSX.utils.encode_cell({ r, c })]?.v` expression. `po-parser.ts:60-80` has `getCellString`/`getCellNumber` helpers; Phase 37 needs a simpler `getRawCell(ws, row, col): unknown` equivalent. Claude decides file layout at execute time.
- **Where to declare the `RawRow` type.** Options: (a) export from `po-upload-actions.ts` alongside `extractPoRows`, (b) add to `po-template-config.ts` as a sibling of `PoTemplateRow`. Recommend (a) — `RawRow` is parser-pipeline machinery, `po-template-config.ts` is a pure schema module that other (non-parser) phases may import.
- **Whether to add a unit-test file in Phase 37.** A single `po-upload-actions.extract.test.ts` exercising SC #6 (3 POs × 5 line items + 2 blanks = 15 `RawRow`) would be cheap — and Phase 34's `po-template-generator.ts` is available in-process to build the fixture buffer in-memory without checking a binary file into the repo. Strongly recommend. Plan-phase decides based on phase time budget.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone spec (primary)
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 5 "Parser: XLSX → Raw Rows (25 min)" lines 272–300 — file path, `RawRow` type, algorithm outline, 4-item pass criteria.
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Context lines 24–31 — baseline schema, the "header rows 1–4" rule and "data starts at R5", confirms no DB migration in Phase 37.
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Verification Matrix lines 468–483 — tests #2 (3 POs × 5 rows → 15 RawRow), #5 (invalid date surfaces error — Phase 38, but rowNumber threading starts here), #7 (blank rows silently skipped — Phase 37 SC #4).

### Roadmap + requirements
- `.planning/ROADMAP.md` §Phase 37 "Parser — Extract Raw Rows" — 6 success criteria (the canonical SC list for this phase).
- `.planning/REQUIREMENTS.md` — Phase 37 is an enabler (no direct UPLD REQ); feeds UPLD-02 "parser surfaces PO-grouped preview" by producing the row stream that validation (Phase 38) and grouping (Phase 39) consume.

### Upstream phase contexts (consumed by this phase)
- `.planning/phases/33-po-template-column-config/33-CONTEXT.md` — D-04 locks `PO_TEMPLATE_COLUMNS` as 14-entry `as const`, D-05 locks `PO_TEMPLATE_CALCULATED_COLUMNS` as a sibling (so Col O is already excluded when Phase 37 iterates the 14-entry array), D-06 exports `PO_HEADER_KEYS`/`LINE_ITEM_KEYS`/`REQUIRED_KEYS` helpers (Phase 37 only needs the column array; Phase 38 consumes the `REQUIRED_KEYS` helper).
- `.planning/phases/34-template-download-server-action-route/34-CONTEXT.md` — locks the Template sheet name (`Template`) that D-02 above reads from, and confirms the header structure (rows 1–4) that D-01 in Phase 37 skips.
- `.planning/phases/36-upload-page-route-empty-dropzone/36-CONTEXT.md` — D-08 (UI tightens to `.xlsx` only), D-14 (UI currently only logs file name; the parser wiring happens in Phase 40). Confirms the buffer arriving at `extractPoRows` is already `.xlsx`-validated at the UI boundary.

### Downstream phase contracts (Phase 37 scaffolds for these)
- Phase 38 (`validateRow(raw: RawRow): ValidatedRow`) — consumes the `RawRow[]` produced here. D-05 above locks the "all 14 keys present, `undefined` for empties" contract that Phase 38 depends on for uniform `REQUIRED_KEYS` iteration.
- Phase 39 (`groupByPoNumber(rows: ValidatedRow[]): ParsedPo[]` + `parsePoUpload(buffer: Buffer): Promise<ParsedPo[]>`) — wraps `extractPoRows` in a try/catch, converts thrown errors to a structured UI response per D-04 above.
- Phase 40 (Review Grid UI) — consumes the `rowNumber` from `RawRow` end-to-end for inline "Row N: <error>" messages per SC #5.

### Pattern to mirror
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-parser.ts` — existing single-PO XLSX reader using the `xlsx` package (the library D-01 adopts). Lines 60–80 show the `getCellString`/`getCellNumber` helper shape Phase 37 borrows (simplified to raw `unknown` returns). Line 1: `import * as XLSX from 'xlsx'`.
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts` — Phase 34's writer. Line 41: `const MAIN_SHEET_NAME = 'Template'` (the literal string D-02 looks up). Informational only — Phase 37 imports nothing from this file, but the sheet-name contract lives here.

### Schema + data context
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` — the 14-column config Phase 37 iterates. Sole import dependency for `extractPoRows` business logic.

### Dependencies (already in `apps/web/package.json`)
- `xlsx@^0.18.5` — used by D-01.
- `exceljs@^4.4.0` — NOT used by Phase 37 (Phase 34 uses it for writing).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`po-parser.ts` cell-reading helpers** (`po-parser.ts:60-80`) — `getCellString(ws, addr): string | null` and `getCellNumber(ws, addr): number | null`. Phase 37 needs a simpler `getRawCell(ws, row, col): unknown` variant that returns `undefined` for missing/empty cells (the D-05 missing sentinel). Same library (`xlsx`), same pattern, narrower return type.
- **`XLSX.utils.encode_cell({ r, c })`** — already used inside `po-parser.ts` for A-notation cell addresses. Phase 37 uses the same utility for `{ r: rowIndex, c: colIndex }` → `'A5'`, `'B5'`, etc.
- **Phase 33's `PO_TEMPLATE_COLUMNS` config** — `[{ key, header, required, scope, type }, ...]` × 14. Phase 37 iterates `PO_TEMPLATE_COLUMNS[i].key` for `i ∈ [0, 13]` to map column index → key.
- **Phase 34's `generatePoTemplate()` in-memory builder** — available to the Phase 37 unit test (if Claude picks that route) to construct a 15-data-row fixture buffer in-process, avoiding a binary `.xlsx` fixture file in the repo.

### Established Patterns
- **`import 'server-only'` at the top of `_lib/server/*.ts` modules** — enforced convention across `po-template-generator.ts`, `po-queries.ts`, `po-actions.ts`, `template-config.ts`. Phase 37's new file follows.
- **Per-function `'use server'` (not file-level) for server actions that coexist with internal helpers** — no current file in the PO module uses file-level `'use server'`; server-action exports are declared function-by-function. `po-upload-actions.ts` will keep that convention so its Buffer-accepting internal helpers (`extractPoRows`) can coexist with client-callable actions (added in Phase 39/41).
- **Lazy/defensive cell reads** — `po-parser.ts` treats missing cells, `null` values, and whitespace-only strings as null. Phase 37 applies the same lenient definition to "blank row" detection (D-03) but returns `undefined` rather than `null` to distinguish "cell was absent" from "cell held an explicit null value" (future-proof; no current code emits null-valued cells).
- **`xlsx` read options with `cellDates: true`** — `po-parser.ts:XLSX.read(buffer, { type: 'buffer', cellDates: true })` is the established option set across the codebase. Phase 37 matches.

### Integration Points
- **Upstream:** Phase 33's `PO_TEMPLATE_COLUMNS` array (imported). No other upstream imports.
- **Parallel (same file, later phases):** Phase 38 appends `validateRow(raw: RawRow): ValidatedRow` to `po-upload-actions.ts`; Phase 39 appends `groupByPoNumber` + `parsePoUpload`; Phase 41 appends `confirmPoUpload`. All four phases write to the same file.
- **Downstream:** Phase 40 calls the eventual `parsePoUpload` via a server action triggered from the dropzone's `onDrop` handler (wired in Phase 40, scaffolded in Phase 36).

</code_context>

<specifics>
## Specific Ideas

- **The spec's 3 POs × 5 line items + 2 blank intermediate rows fixture IS the verification spec.** `extractPoRows` must return exactly 15 `RawRow` objects on this input. This is what the Phase 37 smoke test should exercise — built via Phase 34's `generatePoTemplate` helper + programmatic cell population, OR a committed small `.xlsx` fixture. No other test matters for this phase's scope.
- **Do NOT introduce any validation, any coercion, any grouping, or any error objects in Phase 37.** The temptation will be to "helpfully" trim strings, parse dates, or surface a structured-warning channel. All of that is Phases 38/39. The phase-budget rationale is that each of those stages has its own 25-min phase; cross-contamination breaks the phase boundary and creates replan work.
- **Do NOT couple `po-upload-actions.ts` to any UI or client code.** No React imports, no Next.js `revalidatePath`, no `'use server'` at file level. The file is a server-only module that Phase 40 eventually consumes via a separate thin server-action wrapper (added in Phase 39 / Phase 40).
- **Do NOT introduce the `ValidatedRow`, `RowError`, or `ParsedPo` types in Phase 37.** They are Phase 38 and Phase 39 deliverables. Phase 37 ONLY introduces `RawRow`.
- **Treat the 14-column iteration as authoritative — do NOT hardcode "A through N" anywhere.** `PO_TEMPLATE_COLUMNS.length` is the iteration bound; `PO_TEMPLATE_COLUMNS[i].key` is the mapped key. If Phase 33 changes the column set, Phase 37's code adapts with zero edits.
- **`cellDates: true` is explicitly NOT a violation of "no coercion".** The spec's "no coercion" means "don't parse strings as dates or numbers" — a per-field job that belongs to Phase 38. Letting `xlsx` return native JS `Date` objects for date-typed cells (which already ARE date-typed in Excel) is a different thing — it's cell-type fidelity, and it keeps Phase 38's date parser from having to handle serial-number variants.

</specifics>

<deferred>
## Deferred Ideas

- **Header row validation** — Check that row 4's cell values match `PO_TEMPLATE_COLUMNS[i].header` exactly (e.g. row 4 col A says "PO Number *"). Considered as a defensive signal for "user edited the template and deleted/reordered the header row". Deferred because (a) Phase 37's spec explicitly says "no validation at this stage", (b) row-4 mismatch is detectable downstream anyway via Phase 38 required-field errors piling up uniformly across all columns, (c) Phase 34 pre-fills row 4 and users are unlikely to edit it. Revisit only if UAT surfaces a recurring "mangled template" failure mode.
- **Multi-sheet workbook warning** — If the uploaded workbook has MORE than 3 sheets (e.g. user added a "Notes" sheet of their own), silently use the `Template` sheet per D-02 but emit a console.warn. Deferred — too ambitious for Phase 37's 25-min budget and too easy to spam logs.
- **Row-level telemetry** — Emit a structured log with `{ file_bytes, sheet_name, total_rows, data_rows, blank_rows_skipped }` after extraction completes. Would help diagnose "users say they uploaded 50 POs but only 30 appeared" bug reports. Deferred to Phase 41 (where the confirm action gets the richest context to correlate with DB writes).
- **Column-letter decoding for error messages** — The deferred idea from Phase 33 to add `columnLetter: 'A'..'N'` on each `PO_TEMPLATE_COLUMNS` entry. Phase 37 derives letters from the array index (`XLSX.utils.encode_col(i)` → `'A'`), so no config change needed. Revisit only if Phase 38 error messages feel brittle.
- **Streaming / progressive extraction** — For hypothetical large files (>10k rows), stream rows to downstream validators instead of materializing the full `RawRow[]` in memory. Deferred — Phase 36 caps file size at 10 MiB (~50k rows max) and Property team real-world uploads are <200 rows. Revisit only if a customer hits the cap.
- **Fixture file check-in vs programmatic fixture** — The verification file ("3 POs × 5 line items + 2 blanks") could live as a `.xlsx` in `__fixtures__/` or be built in-memory via Phase 34's `generatePoTemplate` + programmatic row population. Not a scope-deferred item — this is Claude's Discretion at plan time. Noting here only so it's not re-litigated as a gray area.
- **`.xls` legacy support** — Phase 36 D-08 tightened `.xls` out at the UI. If the backend extractor is ever called from a non-UI code path (e.g. a future bulk-import API), it would still only accept `.xlsx`. `.xls` support would need a second parser path. Revisit only if a customer insists on `.xls` — which is unlikely for Lovisa's template-driven flow.

</deferred>

---

*Phase: 37-parser-extract-raw-rows*
*Context gathered: 2026-04-24*
