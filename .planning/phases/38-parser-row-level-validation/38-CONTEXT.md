# Phase 38: Parser — Row-Level Validation - Context

**Gathered:** 2026-04-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Per-row validation that takes one `RawRow` (14 cells, already blank-filtered by Phase 37) and returns a `ValidatedRow = { rowNumber, parsed: PoTemplateRow | null, errors: RowError[], warnings: RowError[] }`. Pure function, no cross-row logic, no PO grouping. `validateRow` is appended to the existing `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` module (alongside `extractPoRows` from Phase 37 and the later `groupByPoNumber` / `parsePoUpload` from Phase 39).

Responsibilities:
- Presence check against `REQUIRED_KEYS` (11 required keys from Phase 33 config).
- Date coercion for `order_date` via a **new shared util** `apps/web/lib/utils/date-parse.ts` (extracted from rate-card's private `parseDate()` and extended with `DD-Mon-YYYY` and `DD-Mon` variants).
- Numeric coercion for `qty` (positive integer) and `unit_price` (non-negative number).
- ISO-4217 shape validation for `currency` (warning-level, non-blocking, with silent case normalization).
- Emission of structured `RowError[]` for blocking problems and `RowError[]` for warnings.

Out of scope for Phase 38:
- PO grouping, header-conflict detection, `parsePoUpload()` combined action — Phase 39.
- Any UI wiring — Phase 40.
- Any DB writes — Phase 41.
- Revision, supplier_item_no, pick_warehouse type-invalid handling beyond a single "optional cell unparseable" error (these stay optional in `PoTemplateRow` and do NOT force `parsed: null`).

New files introduced this phase:
- `apps/web/lib/utils/date-parse.ts` (new — shared util, see D-01).

Files touched this phase:
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` — append `validateRow`, `RowError`, `ValidatedRow` exports.
- `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` — swap the private `parseDate` usage for an import from the new shared util (behavior-preserving refactor; the new util must accept every format the private one accepted).

</domain>

<decisions>
## Implementation Decisions

### Date parser

- **D-01:** Extract rate-card's private `parseDate()` (currently in `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts:690-770`) to a new shared util `apps/web/lib/utils/date-parse.ts` exporting `parseTemplateDate(raw: unknown): { value: string | null; error?: string; imputedYear?: boolean }`. Both rate-card upload and the Phase 38 PO validator import from this module. The refactor is behavior-preserving for rate-card (same accepted formats, same output strings) — it just widens the input type from `string` to `unknown` and adds the new format branches PO uploads need.
- **D-02:** Extend the shared parser (not a pre-pass in `validateRow`) to accept the two additional format variants Phase 38 requires:
  - `DD-Mon-YYYY` (e.g. `15-Mar-2026`) — 4-digit literal year.
  - `DD-Mon` (e.g. `15-Mar`) — no year supplied; see D-04.
  The full accepted format list after this extension is: `YYYY-MM-DD`, `DD/MM/YYYY`, `DD/MM/YY`, `D/M/YYYY`, `D/M/YY`, `DD.MM.YYYY`, `DD.MM.YY`, `DD-Mon-YYYY`, `DD-Mon-YY`, `DD-Mon`. Month abbreviations are case-insensitive on input (`mar`, `Mar`, `MAR` all parse) but the parser emits `YYYY-MM-DD` exclusively.
- **D-03:** When the incoming `cells.order_date` is a native JS `Date` (because Phase 37 reads with `cellDates: true`), bypass the string parser entirely and format the Date directly to `YYYY-MM-DD` via local-timezone extraction (`${getFullYear()}-${pad(getMonth()+1)}-${pad(getDate())}`) — the same pattern `parseDateFromDatabase` in `apps/web/lib/utils/date-format.ts` uses to avoid UTC-midnight off-by-one. Only fall through to `parseTemplateDate` when `order_date` is a `string`. Any other type (`number`, `boolean`, unknown) → type error (see D-09). Rationale: xlsx already produced a semantically-correct Date for date-typed cells; round-tripping it through `toString()` + regex parsing reintroduces timezone ambiguity for no gain.
- **D-04:** For `DD-Mon` (no year), impute the **current calendar year** via `new Date().getFullYear()` and emit a `warnings` entry `{ field: 'order_date', message: 'Order date year defaulted to <YYYY>' }`. The parsed value is still populated (`parsed.order_date = 'YYYY-MM-DD'`), and `errors` is NOT touched — the row remains confirmable from Phase 40's Confirm Upload button. Rationale: spec explicitly lists `DD-Mon` as an accepted variant (so rejecting it would contradict SC #3), but users uploading in early January 2026 might intend `15-Dec` as 2025 — the warning surfaces the imputation so they can sanity-check.

### Numeric coercion

- **D-05:** `qty` accepted inputs: native `number` (passed through) OR `string` matching `/^\d+$/` after `trim()` (coerced via `Number(trim(raw))`). Validity rule: must be a **positive integer** (> 0, no decimals). `qty = 0`, `qty = 1.5`, `qty = -1`, `qty = 'abc'`, `qty = '1.5'`, `qty = '1,000'` all fail with error message `'Qty must be a positive integer'`. `qty` decimal check uses `Number.isInteger(value)` on the coerced number. Output in `parsed.qty` is a clean JS `number`.
- **D-06:** `unit_price` accepted inputs: native `number` OR `string` matching `/^\d+(\.\d+)?$/` after trim (leading sign NOT accepted — a minus sign in the string fails the regex). Validity rule: must be a **non-negative number** (≥ 0, decimals allowed). `unit_price = 0` is valid. `unit_price = -0.01`, `unit_price = 'abc'`, `unit_price = '$100.50'`, `unit_price = '1,000.00'` all fail with `'Unit price must be 0 or greater'`. Output in `parsed.unit_price` is a clean JS `number`.
- **D-07:** Do **not** strip currency symbols, thousands separators, or scientific notation from numeric strings. If a user formatted the cell with Excel's Number format, `xlsx` returns a native `number` and we pass through. If a user typed `'$1,000.50'` as a text string, that's a spreadsheet-quality issue and we surface the type error so they fix the source cell. The strict regexes (D-05, D-06) are the whole format whitelist.

### Required-vs-type-error distinction

- **D-08:** Required-field presence is checked FIRST per field using `cells[key] === undefined`. If undefined → emit `{ field, message: 'Missing <Header>' }` where `<Header>` is sourced from `PO_TEMPLATE_COLUMNS.find(c => c.key === key).header` with the trailing `' *'` stripped (e.g. `'PO Number *' → 'Missing PO Number'`). No further checks run on that field for this row.
- **D-09:** If a required field is present but fails its type coercion (wrong shape, invalid date, non-numeric, etc.), emit a **single** type-error RowError (e.g. `'Qty must be a positive integer'`, `'Invalid date format'`, `'Invalid PO number'` — though po_number as a string rarely fails). One error per field, stop at first failure — no cascade of "Qty missing AND Qty invalid".
- **D-10:** `parsed: null` is returned when **any required field** is either missing (D-08) OR type-invalid (D-09). Optional fields (`revision`, `supplier_item_no`, `pick_warehouse`) that are present-but-unparseable emit a RowError but do NOT force `parsed: null` — the optional field is just set to `undefined` in `parsed` and the error is logged for user visibility. Rationale: spec says "parsed: null if any required field missing", extended to "or uncoercable" because a present-but-junk required field still can't produce a valid `PoTemplateRow` that Phase 41's UPSERT can consume. Optional type-errors are rare (optional fields are text-typed and accept any string) — this mostly future-proofs against adding optional date/number columns later.

### Warning channel

- **D-11:** `ValidatedRow` shape extends the spec with a fourth field: `{ rowNumber: number, parsed: PoTemplateRow | null, errors: RowError[], warnings: RowError[] }`. `warnings` reuses the `RowError = { field: string; message: string }` shape. Phase 39's grouper aggregates both `errors` and `warnings` up to the PO level; Phase 40's review grid renders errors in destructive color and warnings in an amber/informational color. Warnings NEVER block Confirm Upload (D-13).
- **D-12:** `currency` is normalized to uppercase silently before validation (`currency.toString().trim().toUpperCase()`). If the normalized value matches `/^[A-Z]{3}$/`, no warning — `parsed.currency` is the uppercased value. If it doesn't match (e.g. `'US Dollar'`, `'USD '` post-trim still wrong, `'Dollar'`, `'$'`), emit a `warnings` entry `{ field: 'currency', message: 'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)' }` and pass the raw trimmed value through to `parsed.currency`. Rationale: a missing currency is still an `errors` entry (via D-08) because `currency` is required; only a present-but-off-standard currency hits the warning channel.
- **D-13:** Warning-only rows return a fully-populated `parsed` (not null). Phase 40's "Confirm Upload" button stays enabled for that PO as long as its rows have no `errors`; warnings are purely informational.
- **D-14:** Phase 38's warning channel carries **two** signals today:
  1. Non-ISO-4217 currency shape (D-12).
  2. DD-Mon imputed year on `order_date` (D-04).
  Future phases may add more warning cases; the channel is intentionally open.

### Error message conventions

- **D-15:** `RowError.field` is the raw key from `PO_TEMPLATE_COLUMNS[i].key` (e.g. `'order_date'`, `'qty'`), not the human-facing header string. Phase 40's review grid looks up the header via `PO_TEMPLATE_COLUMNS.find(c => c.key === field)?.header` at render time. Single source of truth for column labels stays in the config.
- **D-16:** Message strings are **problem-first and concise**, trailing-asterisk-stripped. Exact strings Phase 38 emits:
  - Missing required: `'Missing <Header>'` — e.g. `'Missing Order Date'`, `'Missing Description'`, `'Missing PO Number'`.
  - Invalid date: `'Invalid date format'` (no "expected formats" verbose tail — the template Instructions sheet documents the accepted variants).
  - Invalid qty: `'Qty must be a positive integer'`.
  - Invalid unit_price: `'Unit price must be 0 or greater'`.
  - Invalid optional text field: `'Invalid <Header>'` (rare — only fires if a future optional field gets a stricter type).
  - Currency warning: `'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)'`.
  - DD-Mon year imputation warning: `'Order date year defaulted to <YYYY>'`.
  Rationale: matches the spec's own example `'Missing Description'` and Phase 40's render pattern `'Row 14: Missing Description'` (plain text prefix + problem description).

### Cross-phase grouping key (added retroactively for Phase 39)

- **D-19:** `ValidatedRow` carries an optional `poKey?: string` field set by `validateRow` BEFORE validation runs. `poKey` is the trimmed string form of `raw.cells.po_number` (`raw.cells.po_number.trim()` for strings, `formatDateLocal(value)` for Date, `String(value)` otherwise) when the cell is defined; `undefined` when the cell is missing/blank/whitespace-only (per Phase 37 D-03/D-05). Crucially, `poKey` is populated regardless of whether `parsed === null` — so Phase 39's grouper can route orphan rows (`poKey === undefined → __no_po__`) separately from rows that had a `po_number` but failed validation on another field (group under `poKey`). When `parsed !== null`, `poKey === parsed.po_number` by construction. Rationale: D-13 in Phase 39's CONTEXT specified this routing semantic but `ValidatedRow` did not originally expose the raw po_number — once `parsed === null`, the original key was unrecoverable. Rather than reshape `parsePoUpload` to pass both `RawRow[]` and `ValidatedRow[]` to the grouper (which would change `groupByPoNumber`'s SC#1 signature), we extended `ValidatedRow` itself with a stable grouping key. The change is purely additive (existing tests assert on `errors`/`warnings` arrays, not whole-row equality) and the implementation lives in a small `extractPoKey(raw)` helper next to `validateRow`.

### Claude's Discretion

- **Exact regex characters / escaping in the numeric coercion helpers.** D-05/D-06 lock the accepted shape but the implementer may choose between `/^\d+$/.test(trimmed) && Number(trimmed)` style vs `Number.isInteger(parseInt(trimmed, 10))` style — any approach that produces the same accept/reject set is fine.
- **Internal helper layout inside `po-upload-actions.ts`.** Whether `validateRow` factors into per-field helpers (`validateQty`, `validateDate`, `validateCurrency`) or inlines the checks. Recommend factoring for readability; a single `Array<{ key, check }>` drive-table is even better if it stays legible.
- **Where `RowError` and `ValidatedRow` types are declared.** Recommend exporting them from `po-upload-actions.ts` alongside `validateRow` (same pattern as `RawRow` from Phase 37). Alternative: add to `po-template-config.ts` — but config should stay schema-only, so prefer actions file.
- **Whether to add a unit-test file in Phase 38.** A `po-upload-actions.validate.test.ts` exercising the SC matrix (missing required, each date variant, negative qty, zero qty, decimal qty, non-numeric string, wrong-case currency, `DD-Mon` year imputation) is strongly recommended. Using fixtures minted via `RawRow` literals (not full xlsx buffers) keeps the test surface tight.
- **Import refactor timing for rate-card-upload.ts.** The import swap from private `parseDate` to `parseTemplateDate` is part of Phase 38 scope per D-01. The implementer may either (a) land the extract + extend + rate-card import-swap in one PR, or (b) split into two commits inside the phase (extract first, verify rate-cards still work, then extend + wire PO validator). Either is fine as long as Phase 38 leaves the codebase with a single shared parser.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone spec (primary)
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 6 "Parser: Row-Level Validation (25 min)" lines 303-333 — file path, `ValidatedRow` / `RowError` types, 6 checks, 5 pass criteria. The "reuse the TRZ-20 shipment date parser" directive on line 321 is operationalized by D-01 (the existing TRZ-20-era parser is the private one in `rate-card-upload.ts`).
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Verification Matrix lines 468-483 — tests #5 (invalid date surfaces error, no silent fail), #8 (header conflict is Phase 39 but warnings channel set up here), #9 (zero-row file shows "No POs found" — Phase 40 surfaces what Phase 38 returns).
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §UPLD-03 line 37 — user-facing requirement: per-row validation errors inline under each PO, date variants `DD/MM/YYYY`, `D/M/YY`, `DD-Mon-YYYY`, `DD-Mon-YY` all parse via reused TRZ-20 parser.

### Roadmap + requirements
- `.planning/ROADMAP.md` §Phase 38 "Parser — Row-Level Validation" lines 210-223 — 6 success criteria (canonical SC list), including explicit list of date format variants (`DD/MM/YYYY`, `D/M/YYYY`, `D/M/YY`, `DD-Mon-YYYY`, `DD-Mon-YY`, `DD-Mon`) and the `32/13/2026 → structured error` example.
- `.planning/REQUIREMENTS.md` §UPLD-03 — binding user requirement; Phase 38 delivers the validation engine, Phase 40 renders it.

### Upstream phase contexts (consumed by this phase)
- `.planning/phases/37-parser-extract-raw-rows/37-CONTEXT.md` — D-05 locks the `RawRow.cells` missing sentinel (`undefined` for empty; all 14 keys always present), which is what Phase 38's presence check (D-08) depends on. D-04 locks `cellDates: true` — this is WHY D-03 here bypasses the string parser for native `Date` cells. D-07 locks "no file-level `'use server'`" — Phase 38 inherits.
- `.planning/phases/33-po-template-column-config/33-CONTEXT.md` — locks `PO_TEMPLATE_COLUMNS` (14 entries with `type: 'date' | 'number' | 'text'` + `required: boolean`), `REQUIRED_KEYS` helper (11 keys), and `PoTemplateRow` output type (`qty: number`, `unit_price: number`, `order_date: string`, optional `revision`/`supplier_item_no`/`pick_warehouse`). Phase 38 reads `PO_TEMPLATE_COLUMNS[i].type` to dispatch the right coerce function per column.

### Downstream phase contracts (Phase 38 scaffolds for these)
- Phase 39 (`groupByPoNumber(rows: ValidatedRow[]): ParsedPo[]`) — iterates `ValidatedRow[]` and relies on the contract that any row with `parsed !== null` has a fully-typed `PoTemplateRow`. D-10 is the invariant Phase 39 depends on.
- Phase 40 (Review Grid UI) — renders `errors[]` and `warnings[]` separately (see D-11, D-13). Error messages follow D-16 conventions; rendering uses `PO_TEMPLATE_COLUMNS` to map `field` key → header (D-15).
- Phase 41 (`confirmPoUpload`) — UPSERTs rows where `parsed !== null` and the owning `ParsedPo.errors` is empty. Warnings do NOT block upsert (D-13).

### Pattern to mirror / extract
- `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` lines 687-770 — the existing `parseDate()` private helper that D-01 extracts. Accepted formats: `DD/MM/YYYY`, `DD/MM/YY`, `DD.MM.YY`, `DD.MM.YYYY`, `DD-Mon-YY`, `YYYY-MM-DD`. Output: `YYYY-MM-DD` string or null. D-02 extends this with `DD-Mon-YYYY` and `DD-Mon`; D-01 makes it a shared util.
- `apps/web/lib/utils/date-format.ts` lines 14-29 — `parseDateFromDatabase` local-timezone-safe Date parser. The pattern D-03 uses for the "Date → YYYY-MM-DD" bypass path in `validateRow`.
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` lines 122-159 — older `normalizeDateValue` inline pattern. Kept as a secondary reference; do NOT copy this code (the rate-card parser is more complete).
- `apps/web/app/home/[account]/rate-cards/_lib/rate-card-validation.ts` lines 283-310, 515-540 — error-message style reference for date-format failures ("is not a valid date format. Supported formats: …"). Phase 38's shorter `'Invalid date format'` is deliberate per D-16; Phase 40's UI can link to Instructions sheet if users need the full format list.

### Schema + data context
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` — the 14-column config, `PoTemplateColumn`, `PoTemplateRow`, `REQUIRED_KEYS` helper. Phase 38's sole schema dependency.
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` — the file Phase 38 appends to. Currently contains Phase 37's `RawRow` + `extractPoRows`. After Phase 38 it also contains `RowError`, `ValidatedRow`, `validateRow`.

### Dependencies (already in `apps/web/package.json`)
- `xlsx@^0.18.5` — Phase 37 uses it; Phase 38 inherits the resulting cell types (`string | number | Date | boolean | undefined` per D-05 on the upstream context) and adds coercion on top.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`rate-card-upload.ts:parseDate()` (lines 687-770)** — the working date parser with 6 of Phase 38's 10 target formats already handled. D-01 extracts this to a shared util; D-02 adds the two new branches (`DD-Mon-YYYY`, `DD-Mon`).
- **`date-format.ts:parseDateFromDatabase` (lines 14-29)** — local-timezone Date extraction pattern. D-03 reuses this approach for the "Date cell → YYYY-MM-DD" bypass.
- **Phase 33's `PO_TEMPLATE_COLUMNS` + `REQUIRED_KEYS`** — Phase 38 iterates `PO_TEMPLATE_COLUMNS` to dispatch coercers by `type`, and uses `REQUIRED_KEYS` for the presence check loop.
- **Phase 37's `RawRow` contract** — all 14 keys present, `undefined` = missing. Phase 38's presence check is a single `cells[key] === undefined` across `REQUIRED_KEYS`.
- **`rate-card-validation.ts` error message patterns** — a reference (not a copy-source) for how rate-card surfaces validation failures per row. Phase 38's messages are shorter per D-16.

### Established Patterns
- **`import 'server-only'` at the top of `_lib/server/*.ts`** — `po-upload-actions.ts` already has this from Phase 37. Phase 38's appended code inherits.
- **Per-function `'use server'` (not file-level)** — `po-upload-actions.ts` already follows this from Phase 37 D-07. `validateRow` does NOT get `'use server'`; it's a pure function called from within other server actions (Phase 39's `parsePoUpload` will be the first `'use server'` export).
- **YYYY-MM-DD string for database date columns** — `purchase_orders.order_date` is a `DATE` column. Phase 38 emits `YYYY-MM-DD` per the shared parser's contract; Phase 41 passes it straight through to the UPSERT.
- **Structured error objects with `field` + `message`** — consistent with `rate-card-validation.ts` and makes Phase 40's grid rendering a simple iterate-and-label.

### Integration Points
- **Upstream:** `RawRow` from Phase 37's `extractPoRows` + `PO_TEMPLATE_COLUMNS` / `REQUIRED_KEYS` from Phase 33's config.
- **Sibling (new shared util):** `apps/web/lib/utils/date-parse.ts` — new file Phase 38 creates via the D-01 extract. Rate-card-upload.ts flips its private parseDate over to the new import in the same phase.
- **Parallel (same file, later phases):** Phase 39 appends `groupByPoNumber(rows: ValidatedRow[]): ParsedPo[]` + `parsePoUpload(buffer: Buffer): Promise<ParsedPo[]>`. Phase 41 appends `confirmPoUpload(pos: ParsedPo[])`.
- **Downstream:** Phase 40 consumes `errors[]` + `warnings[]` after Phase 39's grouper aggregates them to the PO level.

</code_context>

<specifics>
## Specific Ideas

- **The `DD-Mon` year imputation warning (D-04 + D-14) was a user-added signal beyond the spec's currency-only warning case.** The motivation: a user uploading in early January might type `15-Dec` intending last December; surfacing the imputed year in the review grid lets them catch it before Confirm Upload. Implementer should render the warning with the resolved year filled in (`'Order date year defaulted to 2026'`) so it's immediately clear what was assumed.
- **`parsed: null` means "can't produce a clean `PoTemplateRow`".** D-10 is slightly stricter than the spec's wording ("any required field missing") because a present-but-junk required cell also fails the contract — UPSERTing a row with `qty = NaN` or `order_date = undefined` would blow up Phase 41. Phase 38 is the right gatekeeper.
- **Do NOT strip commas, currency symbols, or scientific notation from numeric strings (D-07).** Users formatting cells as "Number" or "Currency" in Excel get native `number` values from xlsx — the regex-string path only fires when a user typed the value as text, which is already a data-quality yellow flag.
- **Do NOT add format-list tails to date error messages.** The Instructions sheet in the generated template (Phase 34) documents the 10 accepted formats; the validator just says `'Invalid date format'` and lets the UI link to Instructions if that UX evolves in Phase 40.
- **Test the rate-card upload flow after the D-01 extract.** The refactor is behavior-preserving but rate-card has its own validation test suite (`rate-card-validation.ts`) — a quick local run confirms no accidental regression on the shared util's original 6 formats before Phase 38 is declared done.

</specifics>

<deferred>
## Deferred Ideas

- **Locale-aware date parsing.** D-02's format list doesn't include MM/DD/YYYY (US order) because Lovisa is Australia/Singapore oriented. If a US customer is onboarded later, the shared parser would need a locale-aware mode. Not in scope until a US customer exists.
- **Comma/currency-symbol tolerance for numeric inputs.** D-07 explicitly rejects `'1,000'` and `'$100.50'`. If UAT shows Property team users routinely type these as text, extend the numeric parser to strip non-digit-non-dot chars before coercion. Revisit only if it's a recurring support ticket.
- **Server-side logging of validation outcomes.** Structured logs like `{ file_bytes, rows_total, rows_valid, rows_errored, warning_count_by_field }` would help diagnose "my 50 POs became 30" reports. Deferred to Phase 41 per Phase 37's same deferral — the confirm action has the richest correlation context.
- **Rejecting DD-Mon outright if business evolves.** If UAT surfaces that imputed years cause real confusion, flip D-04 to "reject, emit error" and update the spec. For now, the warning channel is the softer path.
- **Cross-field consistency checks.** e.g. `order_date` must be in the past/today, `store_no` must match `store_name`. None are in the Phase 38 spec; any cross-row or business-rule checks belong in Phase 39 (`groupByPoNumber` has PO-level context) or Phase 41 (DB-side). Phase 38 stays purely row-local.
- **PO number format validation.** Lovisa PO numbers follow a `LOV...` prefix pattern in the single-PO flow (`po-parser.ts:68-75`). Multi-PO upload currently accepts any non-empty string as `po_number`. Revisit only if Lovisa operations insists on prefix enforcement — and even then, the check likely belongs in Phase 39 (grouping) or Phase 41 (DB CHECK constraint).
- **Internationalization of error messages.** All D-16 messages are English literals. i18n would route them through `@kit/ui/trans`. Deferred because (a) the review grid UI will drive the i18n story in Phase 40, (b) the app is English-only today per `i18n.settings.ts:languages = [defaultLanguage]`.

</deferred>

---

*Phase: 38-parser-row-level-validation*
*Context gathered: 2026-04-24*
