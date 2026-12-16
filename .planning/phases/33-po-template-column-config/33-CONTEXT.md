# Phase 33: PO Template Column Config - Context

**Gathered:** 2026-04-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Single source of truth for the 14 input columns of the PO upload template. Pure TypeScript config module — no UI, no parser logic, no DB changes. Every downstream consumer in milestone v1.10 (template generator in Phase 34, parser extract in Phase 37, validator in Phase 38, grouper in Phase 39, review grid in Phase 40, save action in Phase 41) reads from this file so column drift cannot occur.

File: `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` (new)

</domain>

<decisions>
## Implementation Decisions

### Column shape
- **D-01:** Each entry in `PO_TEMPLATE_COLUMNS` carries `{ key, header, required, scope, type }`. The `type` field is a narrow union `'date' | 'number' | 'text'` so Phase 34 (XLSX generator — cell format + header styling) and Phase 38 (validator — dispatch to date parser / numeric coercion) do not re-derive per-key rules. `order_date` → `'date'`; `qty` + `unit_price` → `'number'`; all other 11 keys → `'text'`.
- **D-02:** Field for user-facing Excel header cell text is named `header` (per spec), not `label`. Value includes the ` *` required marker verbatim (e.g. `'PO Number *'`, `'Revision'`, `'Order Date *'`) — Phase 34 writes these directly into the Excel header row.
- **D-03:** Export an explicit `PoTemplateColumn` TypeScript interface alongside `PO_TEMPLATE_COLUMNS`. Downstream phases import the named interface instead of inferring `typeof PO_TEMPLATE_COLUMNS[number]`. Mirrors the shipments `TemplateColumn` interface convention.
- **D-04:** Keep `PO_TEMPLATE_COLUMNS` as a 14-entry `as const` array per spec success criterion D-01. Scope values are `'po' | 'line'` only — no `'calculated'` widening.

### Total column (col O)
- **D-05:** Total is represented as a sibling const, NOT inside `PO_TEMPLATE_COLUMNS`. Export `PO_TEMPLATE_CALCULATED_COLUMNS` with a single entry carrying `{ key: 'total', header: 'Total', formula: '=IF(Lx="","",Lx*Mx)', fill: 'grey' }` (exact formula syntax TBD at plan time — may need row-indexed variant). Phase 34 reads both arrays when building the XLSX; Phases 37–39 only touch `PO_TEMPLATE_COLUMNS`, so the extract/validate/group pipeline never sees Total. Preserves the spec's "exactly 14 entries" success criterion verbatim.

### Pre-derived helper exports
- **D-06:** Export three pre-derived `readonly` const arrays built from `PO_TEMPLATE_COLUMNS` at module load:
  - `PO_HEADER_KEYS` — 8 keys where `scope === 'po'` (po_number, revision, order_date, store_name, store_no, country, currency, supplier)
  - `LINE_ITEM_KEYS` — 6 keys where `scope === 'line'` (item_no, supplier_item_no, description, qty, unit_price, pick_warehouse)
  - `REQUIRED_KEYS` — 12 keys where `required === true` (all non-optional fields)
  These eliminate duplicated `.filter().map()` logic across Phases 37–40.

### Type naming — `store_no` vs `store_number`
- **D-07:** `PoTemplateRow` exports `store_no: string` (matching template header "Store No *") with an inline code comment: `// maps to purchase_orders.store_number`. Spec verbatim — the remap happens at the boundary (Phase 41 `confirmPoUpload`). Keeps template-side naming consistent with what users type into the spreadsheet.

### Optional fields typing
- **D-08:** `PoTemplateRow` types optional fields as `string | undefined`:
  - `revision?: string`
  - `supplier_item_no?: string`
  - `pick_warehouse?: string`
  All other fields are non-optional (required by spec). `qty: number` and `unit_price: number` (numeric coercion happens in Phase 38; Phase 33 only types the post-coercion shape).

### Claude's Discretion
- Exact column letter (`Lx`, `Mx`) substitution strategy for the Total formula across 20 pre-filled rows — Phase 34 decides at plan time (template literal vs row-index substitution).
- Whether to include JSDoc `@see` links back to the GSD spec Phase 1 — stylistic, Claude decides.
- `as const` vs satisfies-pattern on the helper arrays — Claude decides to preserve literal types.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone spec (primary)
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 1 — full Phase 33 spec including the 14-column template mapping table and example code (lines 120–166).
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Context — schema reconciliation note: `purchase_orders.store_number` (NOT `store_no`); `po_type` defaults to `'local_pick'` on INSERT only.

### Requirements + roadmap
- `.planning/REQUIREMENTS.md` §v1.10 — Phase 33 is an enabler (no direct TPLT/UPLD/SAVE REQ), but Phase 34 (TPLT-02/03) and Phases 37–41 (UPLD/SAVE chain) all consume this config.
- `.planning/ROADMAP.md` §Phase 33 — 4 success criteria (D-01 through D-04 above).

### Pattern to mirror
- `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts` — sibling shipment template config; exports `TemplateColumn` interface with `{ key, label, required, type }` + `TEMPLATE_COLUMNS` array + CSV generator helpers. Phase 33 mirrors the interface shape but uses `header` instead of `label` and adds `scope: 'po' | 'line'`.

### Schema + data context
- `apps/web/supabase/migrations/20260421090900_trz13_po_upload_schema.sql` — Phase 0 migration (already applied to Dev). Adds `order_date`, `supplier`, `currency`, `required_delivery_date` columns to `purchase_orders`; creates `po_line_items` table. Confirms the exact DB columns the template maps to.
- `apps/web/supabase/schemas/70-purchase-orders-core.sql` — declarative schema for `purchase_orders`. Confirms DB column is `store_number` (NOT `store_no`) — drives D-07's code comment.

### Existing PO code (do not modify in Phase 33)
- `apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts` — Zod schemas + types for the single-PO upload flow (Phase 24–29). Unrelated domain; Phase 33's types do NOT import from here and do NOT replace anything here.
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-parser.ts` — single-PO AI-extraction parser. Stays untouched; Phase 33's new config is consumed only by `po-upload-actions.ts` (to be created in Phase 37).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`xlsx@0.18.5`** (apps/web/package.json): already installed and used by `shipments/_lib/server/export-actions.ts` and the existing `po-parser.ts`. No new dependency needed in Phase 33 (config-only) but Phases 34/37 can count on it.
- **`shipments/_lib/server/template-config.ts` pattern**: `import 'server-only'` at the top, exported interface + const array, CSV-generation helpers. Phase 33 mirrors the module structure but does NOT ship generator helpers (those belong in Phase 34).

### Established Patterns
- **`Tables<'purchase_orders'>` / `Tables<'po_line_items'>`**: generated via `@kit/supabase/database` types (Supabase typegen). Phase 33 does NOT need to import either — `PoTemplateRow` is a template-shape type, not a DB-shape type, and the remap to DB rows happens in Phase 41.
- **`_lib/server/` naming**: server-only utilities live here and are guarded by `import 'server-only'` at the top of the module (matches shipments convention). `po-template-config.ts` gets the same guard.
- **`as const` + pre-derived arrays**: not currently used in shipments template-config, but widely used across the codebase for config modules (e.g. `config/feature-flags.config.ts`). Phase 33 introduces the pattern for template configs.

### Integration Points
- **No upstream**: Phase 33 is foundational — zero imports from other modules beyond `'server-only'`. Depends on nothing.
- **Downstream consumers**:
  - Phase 34 → reads `PO_TEMPLATE_COLUMNS` + `PO_TEMPLATE_CALCULATED_COLUMNS` for XLSX generator
  - Phase 37 → reads `PO_TEMPLATE_COLUMNS` (for col-index → key mapping)
  - Phase 38 → reads `PO_TEMPLATE_COLUMNS` (for required + type dispatch) and `REQUIRED_KEYS` helper
  - Phase 39 → reads `PO_HEADER_KEYS` + `LINE_ITEM_KEYS` helpers for header-vs-line-item grouping
  - Phase 40 → reads `PO_TEMPLATE_COLUMNS[].header` for review grid column labels
  - Phase 41 → reads `PoTemplateRow` type only (for the `confirmPoUpload` signature); remaps `store_no → store_number` at the DB boundary

</code_context>

<specifics>
## Specific Ideas

- **Mirror shipments shape, extend where needed**: module header `import 'server-only'`, interface before const, JSDoc on the const explaining what it is and why certain columns are excluded. Follow shipments' "Intentionally excludes" comment pattern for Total.
- **Keep `po-template-config.ts` scoped to config only**: no CSV / XLSX generation helpers in this file (those are Phase 34's responsibility in a separate `po-upload-actions.ts`). Phase 33 ships ~50 lines of config + types, nothing more.
- **`store_no` reconciliation is documented, not solved, at Phase 33**: the inline comment on `PoTemplateRow.store_no` is informational; the actual remap happens in Phase 41's UPSERT statement.
- **Scope union is `'po' | 'line'` exactly** — do not pre-emptively add `'calculated'` even though `PO_TEMPLATE_CALCULATED_COLUMNS` shares visual/structural similarity. Different array, different type.

</specifics>

<deferred>
## Deferred Ideas

- **`columnLetter` field on each entry** (e.g. `'A'`, `'B'`) — considered for Phase 34's Total formula wiring and error messages ("Row 14, Column K: Missing Description"). Deferred: Phase 37 can derive the column letter from the array index, and Phase 38 error messages can use the `header` string. Revisit if Phase 34 planning shows the hardcoded-letter approach gets messy.
- **Format-rich type hints** (`'integer' | 'decimal' | 'currency_code' | 'iso_4217'`) — considered for auto-wiring ISO 4217 currency validation in Phase 38. Deferred to Phase 38 planning: currency validation is a single regex in the validator, doesn't justify config-level metadata.
- **i18n keys on headers** — `header: 'PO Number *'` is English-only. No current Trizel i18n strategy for template files (shipments template is also English-only). Revisit if a multi-lingual customer appears.
- **Zod schema for `PoTemplateRow`** — co-located runtime validation schema. Deferred to Phase 38 (that's where validation lives; Phase 33 is purely structural typing).

</deferred>

---

*Phase: 33-po-template-column-config*
*Context gathered: 2026-04-22*
