# Phase 39: Parser — Group by PO Number - Context

**Gathered:** 2026-04-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Fold the Phase 38 `ValidatedRow[]` stream into a PO-grouped `ParsedPo[]` structure. Each `ParsedPo` carries one canonical header (drawn from the first `parsed !== null` row per PO), a `line_items[]` array (only validated rows), and aggregated `errors[]` + `warnings[]` with row attribution. Conflicting header values across rows sharing a PO Number emit row-scoped errors. Pure grouping logic — no validation (Phase 38's job), no DB writes (Phase 41), no UI (Phase 40).

The phase also exports the combined `parsePoUpload(buffer): Promise<ParsedPo[]>` entry point that composes `extractPoRows → validateRow → groupByPoNumber`. This is Phase 40's single consumption point.

New exports appended to `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`:
- `ParsedPo` type
- `groupByPoNumber(rows: ValidatedRow[]): ParsedPo[]`
- `parsePoUpload(buffer: Buffer): Promise<ParsedPo[]>`

Files touched this phase: `po-upload-actions.ts` only (append mode — `RawRow`, `extractPoRows`, `RowError`, `ValidatedRow`, `validateRow` from Phases 37/38 stay untouched).

Out of scope for Phase 39:
- UI wiring of `parsePoUpload` — Phase 40 (adds a FormData-accepting `'use server'` wrapper that calls `parsePoUpload` server-internally).
- DB upserts — Phase 41.
- Any new validation rules — all row-level checks are Phase 38's domain.
- Any changes to `RawRow` / `ValidatedRow` / `RowError` / `PoTemplateRow` shapes — those contracts are locked upstream.

</domain>

<decisions>
## Implementation Decisions

### Header conflict detection

- **D-01:** Conflict detection uses **strict `===`** equality on post-Phase-38 **parsed** values (not raw cells). Rationale: Phase 38 already normalizes inputs — `currency` uppercased (D-12), dates serialized to `YYYY-MM-DD` (D-02/D-03), text fields trimmed. Strict equality on parsed values catches genuine semantic conflicts without false positives from formatting drift. Raw-cell comparison would spuriously flag `'2026-03-15'` vs native `Date` vs `'15/3/26'` as three conflicts for the same semantic date.
- **D-02:** The header-conflict check iterates exactly **7 po-scoped fields** (all `PO_HEADER_KEYS` entries **except `po_number`**): `revision`, `order_date`, `store_name`, `store_no`, `country`, `currency`, `supplier`. `po_number` is the grouping key itself and cannot conflict with itself by construction. Phase 33's `PO_HEADER_KEYS` helper returns all 8; this phase excludes index 0 (`po_number`) explicitly, NOT by iterating `PO_HEADER_KEYS.slice(1)` — do a named filter (`.filter(k => k !== 'po_number')`) so the intent is readable.
- **D-03:** When a conflict is detected between the canonical row's value and row N's value, emit **one** error attached to **row N only** — the canonical row stays silent. Error shape: `{ rowNumber: N, field: '<raw_key>', message: 'Conflicting header value on row N: <raw_key>' }`. Rationale: ROADMAP SC #4 specifies "row-scoped errors"; spec §Phase 7 says "first row's value is kept as canonical". Cluttering the first row with "value superseded" errors doubles error count per conflict for no UX gain. If a third row (N+k) also conflicts with the canonical row, it emits its own separate error — every conflicting row gets its own entry.
- **D-04:** Optional field absence is **NOT** a conflict. Concretely: if row 5 has `revision = 'A'` and row 9 has `revision = undefined` (cell left blank), row 9 does NOT trigger a "Conflicting revision on row 9" error. The canonical row's value wins silently. A conflict requires BOTH rows to have a defined-but-different value. Rationale: users naturally fill optional fields on row 1 only for a given PO — treating absence as conflict would spam errors on the common case. Only fires for `revision`, `supplier_item_no`, `pick_warehouse` — but `supplier_item_no` and `pick_warehouse` are line-scoped, so in practice this only affects `revision`.

### Header source row

- **D-05:** The canonical header for a PO group is drawn from the **first row with `parsed !== null`** (ordered by `rowNumber`), NOT the first row overall. Rationale: Phase 38 D-10 guarantees `parsed !== null` ⇒ fully-typed `PoTemplateRow` — so a header sourced from such a row has every field correctly typed (e.g. `order_date` is `YYYY-MM-DD` string, `currency` is uppercased). Errored rows are skipped for the purpose of header selection: if row 5 has `parsed: null` (missing `qty`) and row 6 has `parsed` populated, row 6 provides the canonical header — not row 5's partial raw cells.
- **D-06:** When **every** row in a PO group has `parsed === null` (nothing validated successfully), emit a `ParsedPo` with:
  - `po_number`: the shared PO number (or `'__no_po__'` per D-14)
  - `header`: empty object `{}` (typed as `Partial<PoHeader>` — see D-08b on the header type)
  - `line_items`: `[]`
  - `errors`: flattened concatenation of every row's `errors[]`, each widened with its `rowNumber`
  - `warnings`: flattened concatenation of every row's `warnings[]`, each widened with its `rowNumber`
  
  Phase 40 renders this as "PO PO-001 — all rows errored" with per-row detail. The PO still appears as a row in the review grid so users see what they tried to upload.
- **D-07:** Rows with `parsed === null` contribute to `errors[]` (and `warnings[]` per D-11) **only**. They NEVER appear in `line_items[]`. Rationale: `line_items[]` must stay fully-typed (every entry conforms to the `PoTemplateRow`-derived line-item shape) so Phase 41's UPSERT can trust it without runtime guards. Phase 40 surfaces errored rows via `errors[]` with `rowNumber`, so the user still sees "Row 14: Missing Description" in the UI even though the row doesn't appear in `line_items[]`.
- **D-08:** `line_items[]` preserves the **input `rowNumber` order**. Achieved naturally by iterating `ValidatedRow[]` (already in `rowNumber` order from Phase 37's sequential row scan) and appending to per-PO buckets. Do NOT sort by `item_no` or any other key — the user's Excel row ordering is the canonical order for UI display and error correlation.

### Warnings propagation

- **D-09:** `ParsedPo` carries `warnings[]` **alongside** `errors[]`. Shape: `warnings: Array<{ rowNumber: number; field: string; message: string }>` — identical to `errors[]`. Every `ValidatedRow.warnings` entry is widened with its `rowNumber` and pushed into `ParsedPo.warnings` for the owning PO. Phase 40 renders the two arrays in separate visual channels (destructive color for errors, amber for warnings) per Phase 38 D-11's design.
- **D-10:** Warnings **never block** Confirm Upload — inherits Phase 38 D-13 verbatim. Phase 40's "Confirm Upload" gate checks `ParsedPo.errors.length === 0` only; warnings are informational.
- **D-11:** Warnings from errored rows (`parsed === null` but the validator still flagged a warning — e.g. currency shape warning on a row where `qty` is also missing) are **included** in `ParsedPo.warnings[]`. The grouper aggregates warnings uniformly regardless of the row's parsed status. Rationale: a currency-shape warning is independently useful signal — dropping it just because the row also has an unrelated error hides information the user may want to see and fix.
- **D-12:** Header conflicts emit **errors**, not warnings. Rationale: ROADMAP SC #4 phrasing "row-scoped errors" is explicit; a PO with mismatched `store_name` across rows can't be safely upserted (which value wins?). Block. The "first row kept as canonical" rule is a parser-internal resolution strategy, not an excuse to silence the conflict.

### __no_po__ sentinel

- **D-13:** A row lands in the `__no_po__` bucket iff `validatedRow.poKey === undefined` — i.e. the raw `cells.po_number` was missing, null, or whitespace-only per Phase 37 D-03 (Phase 38 D-19 surfaces this as `poKey`). Rationale: ROADMAP SC #5 wording "if present, else sentinel". A row with `po_number = 'PO-001'` but `parsed: null` (because e.g. `qty` failed coercion) has `poKey = 'PO-001'` and groups under `PO-001`, NOT `__no_po__`. The bucket is specifically for orphan rows the user forgot to assign to any PO. Implementation note: when `parsed !== null`, `parsed.po_number === poKey` by Phase 38 D-19 construction — the grouper should still **prefer `poKey`** as the routing field (single source of truth) and use `parsed.po_number` only when reading the canonical header value.
- **D-14:** The `ParsedPo` for the orphan bucket has `po_number` set to the literal string `'__no_po__'`. Rationale: keeps `ParsedPo.po_number` typed as plain `string` (no widening to `string | null`). Phase 40 detects the literal and renders a user-friendly label (e.g. "Unassigned rows" or "No PO Number"). Phase 41's UPSERT filters POs whose `errors.length > 0`; the `__no_po__` bucket by construction always has at least one row with missing-required-field errors, so it's excluded from persistence naturally — no special-case branch needed.
- **D-15:** Omit the `__no_po__` `ParsedPo` entry entirely when **no rows** fall into it. `groupByPoNumber([...all rows have po_number...]).map(p => p.po_number)` never contains `'__no_po__'`. The output array is canonical and non-redundant — Phase 40's "X POs found" summary counts only actual entries.
- **D-16:** When `__no_po__` IS present, it sorts **last** in the output `ParsedPo[]`. Real POs come first in first-encountered order (by the `rowNumber` of the first row referencing each `po_number`); `__no_po__` appears at the bottom. Rationale: users read top-down — "here are your POs, and at the bottom, here are the rows that didn't belong anywhere." Putting orphans first would push real content below the fold on file with many stray blank-po-number rows.

### parsePoUpload error surface

- **D-17:** `parsePoUpload(buffer: Buffer): Promise<ParsedPo[]>` — exact signature per ROADMAP SC #6. Extract-step errors from Phase 37 (`'Invalid XLSX file'`, `'Workbook has no sheets'`) **propagate unchanged** — no try/catch inside `parsePoUpload`. Phase 40's action wrapper catches these and renders user-friendly toasts. Rationale: keeps the function's return type clean (`Promise<ParsedPo[]>`, never `Promise<ParsedPo[] | { fileError: string }>`); the try/catch belongs at the UI boundary where toast context lives.
- **D-18:** `parsePoUpload` is a **plain exported async function** — it does NOT carry a `'use server'` directive. Phase 40 will add a separate `'use server'` wrapper (e.g. `parsePoUploadAction(formData: FormData)`) that extracts the `Buffer` from the incoming `File` and calls `parsePoUpload(buffer)` server-internally. Rationale: `Buffer` cannot cross the Next.js server-action RPC boundary from a client component. Per Phase 37 D-07, `po-upload-actions.ts` deliberately avoids file-level `'use server'` — per-function directives let Buffer-accepting helpers coexist with client-callable actions. The Phase 40 wrapper is where the `'use server'` directive lands.
- **D-19:** Error messages from Phase 37's extract step are preserved **verbatim** as they propagate through `parsePoUpload`. Phase 40's catch branch is responsible for mapping `'Invalid XLSX file'` → toast copy "This file isn't a valid .xlsx" and `'Workbook has no sheets'` → toast copy "The file appears empty or corrupted." Rationale: parser owns the structural distinction (which failure mode happened); Phase 40 owns the UX wording (which may be i18n'd later). Keeps concerns separated.

### Claude's Discretion

- **Internal grouping data structure.** `Map<string, ParsedPo>` keyed by `po_number` string is the obvious choice (preserves insertion order, O(1) lookup, iterates cleanly for the final sort). `Record<string, ParsedPo>` works but loses insertion-order guarantees on some code paths. Use `Map`.
- **Real-PO ordering in the output array.** D-16 specifies `__no_po__` goes last. Real POs sort in **first-encountered order** — the PO number that first appeared at row 5 comes before the PO number that first appeared at row 8 — achieved by `Map` insertion order on first push. No explicit sort needed.
- **Helper decomposition inside `groupByPoNumber`.** Whether to factor out `extractPoKey(row): string`, `mergeHeader(existing, newRow): void`, `detectConflict(existing, newRow, rowNumber): RowError[]`, etc. Recommended: keep one `groupByPoNumber` function that's <60 LOC with two inline loops (one pass to build the Map, one pass to convert to array + sort `__no_po__` last). If it grows past ~80 LOC, split out `mergeHeader` or `detectConflict`.
- **Error widening ergonomics.** `ValidatedRow.errors` is `Array<{ field, message }>`; `ParsedPo.errors` is `Array<{ rowNumber, field, message }>`. The widening map `row.errors.map(e => ({ rowNumber: row.rowNumber, ...e }))` is fine. Consider a tiny helper `widenErrorsWithRow(row): Array<{rowNumber, field, message}>` if it's used 3+ times.
- **Unit test fixtures.** Strongly recommend a colocated `po-upload-actions.group.test.ts` with 6+ ValidatedRow-literal fixtures covering each ROADMAP SC (single PO × 3 rows, 3 POs × 5 rows, conflict at row N, missing po_number → __no_po__, all-errored PO, warnings-only row). Fixtures should be plain `ValidatedRow` literals — NOT constructed by running `validateRow` on synthetic `RawRow`s — to keep the test surface focused on grouping behavior, not validation behavior. Phase 38's test file already has the `validateRow` integration coverage.
- **`parsePoUpload` integration test.** A single integration test in `po-upload-actions.parse.test.ts` that builds a small XLSX buffer via Phase 34's `generatePoTemplate` + programmatic cell population, runs `parsePoUpload(buffer)`, and asserts the full pipeline output. Validates the composition contract. Optional — plan-phase decides based on time budget.
- **Defensive guards for `parsed` after the null check.** Once the grouper confirms `row.parsed !== null`, TypeScript narrows the type. No runtime guard needed beyond that. If the implementer finds themselves writing `if (row.parsed?.po_number)` — step back and use the type-narrowed branch.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone spec (primary)
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 7 "Parser: Group by PO Number (20 min)" lines 336-389 — file path, `ParsedPo` type sketch, algorithm outline, 4 pass criteria, combined `parsePoUpload()` definition.
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Verification Matrix lines 468-483 — tests #1 (single PO × 3 line items), #2 (3 POs × 5 rows each), #4 (missing required → row excluded from line_items per D-07), #11 (header conflict on same PO Number — error surfaced per D-03/D-12).
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §UPLD-08 — user-facing requirement: conflicting header detection surfaces in review UI. Phase 39 emits; Phase 40 renders.

### Roadmap + requirements
- `.planning/ROADMAP.md` §Phase 39 lines 230-248 — 6 success criteria (canonical SC list). D-01..D-19 map back to SC #1–#6 explicitly.
- `.planning/REQUIREMENTS.md` §UPLD-08 — binding requirement; Phase 39 produces the error stream, Phase 40 renders it.

### Upstream phase contexts (consumed by this phase)
- `.planning/phases/33-po-template-column-config/33-CONTEXT.md` — locks `PO_TEMPLATE_COLUMNS` (14 entries with `scope: 'po' | 'line'` + `type: 'date' | 'number' | 'text'`), `PO_HEADER_KEYS` helper (8 keys, D-02 excludes `po_number`), `PoTemplateRow` output type (shape of `header` fields after Phase 38 validation).
- `.planning/phases/37-parser-extract-raw-rows/37-CONTEXT.md` — D-04 locks the Phase 37 throw semantics that D-17/D-19 propagate. D-05 locks `RawRow.cells` missing sentinel (`undefined` → triggers `__no_po__` per D-13). D-07 locks the "no file-level `'use server'`" convention that D-18 continues.
- `.planning/phases/38-parser-row-level-validation/38-CONTEXT.md` — D-10 locks `parsed !== null` invariant (depended on by D-05 for header source, D-07 for line_items). D-11/D-13 locks the warning channel D-09/D-10/D-11 aggregate from. D-15/D-16 locks the error message conventions this phase inherits (raw key in `field`, self-contained `message`). **D-19 (added retroactively for Phase 39) locks `ValidatedRow.poKey?: string`** — the trimmed raw `po_number` cell value, populated regardless of `parsed === null`. This is the routing key D-13 uses for the `__no_po__` sentinel.

### Downstream phase contracts (Phase 39 scaffolds for these)
- Phase 40 (Review Grid UI) — consumes `ParsedPo[]` with the shape locked by D-01..D-16. Adds a `'use server'` wrapper per D-18 (`parsePoUploadAction(formData): Promise<ParsedPo[]>` that converts File → Buffer → calls `parsePoUpload`). Catches Phase 37 throws per D-17/D-19 and maps to toast copy.
- Phase 41 (`confirmPoUpload`) — iterates `ParsedPo[]`, filters to `errors.length === 0`, UPSERTs the `header` (remapped `store_no → store_number` at DB boundary per Phase 33 D-09), full-replaces `line_items[]`. `warnings[]` is ignored at persist time per D-10.

### Sibling code (same file, written in Phases 37/38)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` — the file Phase 39 appends to. Currently contains `RawRow`, `extractPoRows`, `RowError`, `ValidatedRow`, `validateRow`. After Phase 39 also contains `ParsedPo`, `groupByPoNumber`, `parsePoUpload`.
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` — provides `PO_HEADER_KEYS` helper D-02 filters down to 7 fields, `PoTemplateRow` type that the header structure mirrors (partial-header shape for D-06).

### Pattern to mirror
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` — existing shipment multi-row upload action. Look at the grouping/validation structure at a shape level (NOT a copy-source — shipments uses a different flow). Confirms the "grouper function is pure, server-action wrapper elsewhere" pattern Phase 39 + Phase 40 mirror.

### Dependencies (already in `apps/web/package.json`)
- None new. `xlsx@^0.18.5` is used in `parsePoUpload` only via the composed `extractPoRows` call — no direct Phase 39 import.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Phase 37's `extractPoRows` + Phase 38's `validateRow`** — already exported from `po-upload-actions.ts`. Phase 39's `parsePoUpload` composes them directly: `extractPoRows(buffer).map(validateRow) |> groupByPoNumber`.
- **Phase 33's `PO_HEADER_KEYS` helper** — 8 po-scoped keys. D-02 applies `.filter(k => k !== 'po_number')` to get the 7 conflict-check fields.
- **Phase 38's `RowError` type** — reused verbatim. Only the error/warning shapes on `ParsedPo` add a `rowNumber` field (widening).
- **Phase 38's `ValidatedRow` shape** — includes `rowNumber`, `parsed`, `errors[]`, `warnings[]`. Every field is consumed in Phase 39.

### Established Patterns
- **`import 'server-only'` at the top of `po-upload-actions.ts`** — already in place from Phase 37. Phase 39's appended code inherits.
- **Per-function `'use server'` (not file-level)** — Phase 39 does NOT add `'use server'` on `parsePoUpload` (see D-18). The first `'use server'` export in the PO upload chain lands in Phase 40.
- **`Map<string, T>` for insertion-ordered grouping** — idiomatic ES pattern for this kind of fold. Used in other grouping code across `@apps/web` (e.g. rate-card-upload.ts's lane-pair grouping). Phase 39 uses a `Map<po_number_or_sentinel, ParsedPo>`.
- **Widening narrower errors into richer shapes via spread** — `{ rowNumber: row.rowNumber, ...err }` pattern is common across the codebase for attaching context during aggregation. Safe because `RowError` has no `rowNumber` field, so the spread can't shadow.

### Integration Points
- **Upstream:** `ValidatedRow[]` from `validateRow` mapped over `extractPoRows` output. `PO_HEADER_KEYS` from `po-template-config.ts`.
- **Parallel (same file):** No other phases append after Phase 39 until Phase 41 (`confirmPoUpload`) — Phase 40's action wrapper lives in a different file (`_components/po-upload-page.tsx`'s server-action imports, or a dedicated `po-upload-page-actions.ts` in Phase 40).
- **Downstream:** Phase 40 consumes `parsePoUpload` via its FormData-accepting wrapper. Phase 41 consumes `ParsedPo[]` via `confirmPoUpload(pos)`.

</code_context>

<specifics>
## Specific Ideas

- **The verification matrix is the grouper's test contract.** Tests #1 (single PO × 3 rows → 1 ParsedPo), #2 (3 POs × 5 rows → 3 ParsedPos), #11 (header conflict → row-scoped error on the conflicting row) are the three non-negotiable cases. SC #4's "Conflicting header value on row N: <field>" wording appears verbatim in the expected test assertion — the grouper's emitted message must match.
- **The `__no_po__` sentinel is a pure output concern — Phase 39 owns it, Phase 40 interprets it, Phase 41 ignores it.** Do NOT thread the sentinel through Phase 40's UI type system as a branded type or union. The `po_number: string` contract stays simple; Phase 40 uses a `isSentinel(pos.po_number)` check or an enum of sentinels if others get added.
- **`header` shape on `ParsedPo`** — align with `Pick<PoTemplateRow, 'revision' | 'order_date' | 'store_name' | 'store_no' | 'country' | 'currency' | 'supplier'>` so the type carries the exact same field shapes Phase 38 produced. This excludes `po_number` (which lives on the outer `ParsedPo`). For D-06's all-errored case, `header` is `Partial<...>` — or more precisely, an empty `{}` literal widened to the same shape. The implementer may prefer `header: Partial<HeaderShape>` uniformly OR `header: HeaderShape | null` (null for all-errored). Recommend `Partial<HeaderShape>` so Phase 40 doesn't need a null-branch everywhere.
- **Do NOT add PO-level cross-field checks in Phase 39.** e.g. "if currency is USD, supplier must be a US supplier" — that's business logic, Phase 41's DB-side CHECK constraint or a later phase. Phase 39 stays purely structural.
- **Do NOT emit warnings for empty warning arrays.** If every row in a PO has `warnings: []`, `ParsedPo.warnings` is `[]` — don't synthesize a "no warnings" placeholder entry.

</specifics>

<deferred>
## Deferred Ideas

- **Enriched header resolution with user intent cues.** Instead of strict "first `parsed !== null` wins" (D-05), detect the most-frequent value per field across all valid rows in the PO — e.g. if rows 5/6/7 say `store_name = 'Store A'` and row 8 says `'Store B'`, pick `'Store A'` as canonical and flag row 8. Rejected for Phase 39 because (a) spec SC #4 says "first row kept as canonical", (b) most-frequent introduces ambiguity when counts tie, (c) the current D-03 conflict error already surfaces the discrepancy. Revisit only if UAT shows users frequently have "majority right, one row wrong" conflicts.
- **PO-level severity aggregation / summary field.** A computed `ParsedPo.status: 'ready' | 'warnings_only' | 'errors'` field that Phase 40 could read directly instead of computing `errors.length > 0`. Rejected as premature — Phase 40 does the computation trivially at render time. Add if Phase 40's UI code ends up duplicating the status check in 3+ places.
- **PO number format validation (Lovisa `LOV*` prefix).** Single-PO flow enforces this (`po-parser.ts:68-75`). Multi-PO currently accepts any non-empty string. Deferred per Phase 38's same deferral — belongs in Phase 41 DB CHECK or a later phase, not the parser.
- **Streaming grouping for very large files.** Build the `Map` incrementally as rows flow from the extractor instead of materializing the full `ValidatedRow[]`. Not needed — Phase 36 caps file size at 10 MiB, real uploads are <200 rows.
- **Auto-fix conflict resolution.** For text fields like `store_name`, if the conflict is whitespace-only (e.g. `'Store A'` vs `'Store A '`), auto-normalize and skip the error. Rejected because Phase 38 already trims on ingest (D-12 trim pattern), so this case shouldn't occur in practice. Revisit only if UAT shows recurring whitespace conflicts.
- **Multiple `__no_po__` sub-buckets by error type.** E.g. separate buckets for "missing po_number only" vs "missing po_number + other required". Rejected — one aggregate orphan bucket is sufficient for UI.
- **Warnings-only PO highlighting on Confirm Upload.** If a PO has 0 errors but ≥1 warning, show a confirmation modal "This PO has warnings — upload anyway?" instead of silent confirm. Rejected — Phase 38 D-13 explicitly says warnings don't block. Revisit as a UX polish in Phase 40 if needed.
- **Locale-aware sentinel label.** `'__no_po__'` is a machine key; Phase 40 hardcodes "Unassigned rows" today. i18n wrapping via `<Trans i18nKey="purchase_orders:upload.unassigned" />` is deferred until the app supports multiple locales (per `i18n.settings.ts` currently English-only).

</deferred>

---

*Phase: 39-parser-group-by-po-number*
*Context gathered: 2026-04-24*
