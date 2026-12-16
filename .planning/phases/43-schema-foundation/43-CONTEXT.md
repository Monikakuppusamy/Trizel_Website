# Phase 43: Schema Foundation - Context

**Gathered:** 2026-05-01
**Status:** Ready for planning

<domain>
## Phase Boundary

The database schema reflects the two new unresolved shipment-PO link states (`unmatched`, `no_po`) so every downstream layer (parser, UI, trigger extension) compiles against real generated types. Scope: nullable `shipments.po_number`, new `raw_po_reference` column, new `shipment_po_link_status` enum + `po_link_status` column with backfill, NULL guard on the Phase 42 trigger function, and TypeScript typegen.

Out of scope (later phases): parser branches (Phase 44), UI pills (Phase 45), mapping view (Phase 46), Path A auto-link extension (Phase 47).

</domain>

<decisions>
## Implementation Decisions

### Migration Packaging & Schema Placement
- **D-01:** Add new schema file `apps/web/supabase/schemas/79-shipment-po-link-status.sql` containing the `shipment_po_link_status` enum, the two new columns (`raw_po_reference`, `po_link_status`) co-located adjacent to `po_number` in the file's logical view, and `comment on column` annotations. Mirrors Phase 42's pattern of feature-scoped schema files (78-shipment-po-auto-link-trigger.sql).
- **D-02:** Hand-write the migration `apps/web/supabase/migrations/<timestamp>_phase43_po_optional_schema.sql` rather than using `supabase db diff`. Reason: known Dev/QA/Prod schema drift; idempotency guards must be authored by hand; mirrors Phase 42's deploy approach (commit d7352801 / migration `20260429231314_phase42_shipment_po_auto_link.sql`).
- **D-03:** Edit `apps/web/supabase/schemas/63-shipment-tracking-core.sql` only to drop `not null` on `po_number` (single-line change). All other Phase 43 additions live in schema 79. Existing v1.0 shipment definitions stay clean.

### Column & Enum Definitions
- **D-04:** `raw_po_reference TEXT` — nullable, no length cap, no CHECK constraint, no index. Verbatim storage of the LSP-submitted reference per success criterion #2. Index decisions deferred to Phase 46 when the `/shipments/unmatched-pos` query pattern is fixed.
- **D-05:** `po_link_status shipment_po_link_status NOT NULL DEFAULT 'matched'` from creation. Existing rows immediately inherit `'matched'`; a single in-migration `UPDATE` flips `po_number IS NULL` rows to `'no_po'`. One ALTER instead of three (no add-nullable / backfill / set-not-null sequence). Pre-Phase-42 every row had a non-null `po_number`, so the default is correct for >99% of rows.
- **D-06:** `shipment_po_link_status` enum lives in schema 79 alongside the column (single-feature file; type and column ship together). Distinct from `purchase_orders.po_status` enum per success criterion #3.

### Trigger NULL Guard (POOPT-PARSE-05)
- **D-07:** Apply guard via `CREATE OR REPLACE FUNCTION kit.trg_purchase_orders_auto_link_shipments()` inside the Phase 43 migration AND mirror the same change in `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` for source-of-truth lockstep. Trigger registration unchanged — do not redeclare it. Guard is the first statement in the function body: `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;`.

### Idempotency & Defensive Deploy (Dev/QA/Prod drift)
- **D-08:** Idempotent DDL throughout. `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname='shipment_po_link_status') THEN CREATE TYPE ... END IF; END $$;` for the enum. `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS ...` for both new columns. `ALTER TABLE shipments ALTER COLUMN po_number DROP NOT NULL` (always safe / idempotent by nature). `CREATE OR REPLACE FUNCTION` for the trigger function. The backfill `UPDATE` is idempotent by construction (re-running once data is correct is a no-op).
- **D-09:** Backfill expressed as a single `UPDATE public.shipments SET po_link_status = 'no_po' WHERE po_number IS NULL AND po_link_status = 'matched'` after `ADD COLUMN ... DEFAULT 'matched'`. RAISE NOTICE the row count before and after for deploy visibility (Phase 42 pattern).
- **D-10:** RAISE NOTICE diagnostics around each major migration step: `[phase43] po_number NOT NULL dropped`, `[phase43] enum/columns added`, `[phase43] backfilled N rows to no_po`, `[phase43] trigger NULL guard applied`. Gives the human deployer a per-env paper trail when running `supabase db push` against Dev / QA / Prod manually.
- **D-11:** No pre-flight RAISE EXCEPTION assertions (would block known-drift envs). Idempotent operators are the only safety mechanism; the RAISE NOTICEs document actual starting state per env.

### Test Coverage
- **D-12:** Targeted PgTAP suite at `apps/web/supabase/tests/phase43-po-optional-schema.sql` covering all 5 success criteria: (1) `col_is_null('shipments','po_number')` + insert with NULL `po_number` succeeds, (2) `has_column('shipments','raw_po_reference')` + verbatim store/retrieve of `'LOV-999'`, (3) `has_type('shipment_po_link_status')` + `has_column('shipments','po_link_status')` + backfill assertions on seeded rows for both `'matched'` and `'no_po'` paths, (4) trigger NULL guard — INSERT a PO with NULL `po_number`, assert no `po_shipment_links` rows are created. Approximately 8–10 assertions. Mirrors Phase 42's PgTAP discipline.
- **D-13:** No Vitest tests in Phase 43. Phase is pure schema; the TypeScript-side guarantee is `Tables<'shipments'>` exposing `po_link_status` and `raw_po_reference` after `pnpm supabase:web:typegen`. Application-layer tests come in Phase 44 (parser branches).

### Deploy Workflow (durable user preference)
- **D-14:** The implementer/planner produces the exact `supabase migration new`, `supabase db push`, and `pnpm supabase:web:typegen` commands; the **user runs them**. Never run `db push` (local or remote) on the user's behalf. Never run any `*reset*` command. (Auto-memory: `feedback_supabase_db_push.md`.)

### Claude's Discretion
- File-internal comment density and column-comment wording — follow Phase 42 precedent.
- Exact PgTAP test phrasing and assertion ordering — match the v1.10 / Phase 42 style.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase 42 Precedent (the pattern Phase 43 mirrors)
- `apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql` — Hand-written migration with idempotency, RAISE NOTICEs, CTE-based row counting; this is the structural template for Phase 43's migration.
- `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` — Trigger function `kit.trg_purchase_orders_auto_link_shipments()` that Phase 43 extends with a NULL guard. Edit in lockstep with the migration.
- `apps/web/supabase/schemas/74-po-shipment-links.sql` — `po_shipment_links` junction (Phase 42); Phase 43 trigger guard prevents NULL-`po_number` PO inserts from spuriously firing the linker.

### Shipments Schema (the table being modified)
- `apps/web/supabase/schemas/63-shipment-tracking-core.sql` §1 — `shipments` table definition, currently `po_number varchar(50) not null` at line 51. Phase 43 changes this single line.

### Phase 43 Inputs
- `.planning/ROADMAP.md` §"Phase 43: Schema Foundation" (lines 163–174) — 5 success criteria, requirement IDs (POOPT-SCHEMA-01..03, POOPT-PARSE-05).
- `.planning/REQUIREMENTS.md` §POOPT-SCHEMA, §POOPT-PARSE-05 — requirement-level specs.

### Project-level Constraints
- `CLAUDE.md` §"Migration Workflow" — never run reset; user runs `db push`.
- `CLAUDE.md` §"Database Security Fundamentals" — RLS on new tables (no new table here, but schema-79 enum `GRANT USAGE` may apply); SECURITY DEFINER discipline (trigger function already SECURITY DEFINER per schema 78).
- `apps/web/supabase/AGENTS.md` — schema numbering convention; typegen step.
- Auto-memory: `project_supabase_envs.md` — Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), Prod (`kobqncidlxkzzsukdpzp`); known schema drift; defensive migration pattern.
- Auto-memory: `feedback_supabase_db_push.md` — never run `db push`; present command, user executes.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`kit.normalize_po_number(text)`** (schema 78 / migration 20260429231314): `upper(trim(po))`. Already canonical; Phase 43 does not redefine it. Trigger guard is added inside the existing function body, above the SELECT.
- **Migration RAISE NOTICE style** (Phase 42): `raise notice '[phase42] ...'` — Phase 43 mirrors as `[phase43] ...`.
- **PgTAP harness** (Phase 42 + v1.10 tests in `apps/web/supabase/tests/`) — runnable via existing `pnpm` script; Phase 43 adds one new file, no harness change.

### Established Patterns
- **Hand-written migration over `db diff`**: Phase 42 (`20260429231314_*`), Phase 32 (TRZ-7 FK migration), Phase 26 multi-PO upload — all hand-written for idempotency control.
- **Schema-file lockstep with migration**: every Phase 42 DDL change appears in both the migration and the corresponding schema file (74, 78). Phase 43 follows: schema 63 (1 line), schema 78 (function body), schema 79 (new file).
- **Idempotent deploy**: `IF NOT EXISTS`, `CREATE OR REPLACE`, `ON CONFLICT DO NOTHING`. Re-runnability is a hard requirement.
- **Per-feature schema files**: 77-po-upload-history.sql, 78-shipment-po-auto-link-trigger.sql — incremental numbering. 79 is next free.

### Integration Points
- `shipments` table (`63-shipment-tracking-core.sql` line 46+) — column changes land here; trigger function reads from this table.
- `purchase_orders` table — fires the trigger; NULL guard prevents firing when a PO is inserted with a NULL `po_number` (a Phase 44 / parser-branch scenario where blank-PO PO uploads must be no-ops).
- TypeScript types (`packages/supabase/src/database.types.ts` — generated) — Phase 43's terminal artifact for downstream phases is `Tables<'shipments'>` exposing the new columns.
- App code: **none touched in Phase 43**. Parser/UI changes start in Phase 44.

### Risks / Watch-Outs
- **Drop NOT NULL on a column with existing data is always safe** (no rewrite, no scan); confirmed Postgres semantics.
- **ADD COLUMN with DEFAULT on Postgres 11+** is metadata-only (no full table rewrite). `shipments` row count is small in this app; even a rewrite would be sub-second.
- **Enum creation under `IF NOT EXISTS`** requires Postgres 13+ for native syntax, otherwise wrap in `DO $$ ... pg_type lookup ... $$`. Project is on Postgres 17 (per `config.toml`), so native `CREATE TYPE IF NOT EXISTS` is available — but the DO-block form is safer across local/CI variants. Use the DO block.
- **Trigger function `CREATE OR REPLACE`** must keep the same signature and return type; otherwise it errors. The Phase 43 change is body-only.
- **Backfill UPDATE row count** — Lovisa shipments table is the only populated tenant; expected `'no_po'` flips at deploy time = 0 rows (no shipments uploaded with NULL po_number yet because Phase 42 just shipped). RAISE NOTICE will surface this.

</code_context>

<specifics>
## Specific Ideas

- Migration filename: `<timestamp>_phase43_po_optional_schema.sql` (mirrors `20260429231314_phase42_shipment_po_auto_link.sql`).
- PgTAP filename: `apps/web/supabase/tests/phase43-po-optional-schema.sql`.
- Schema 79 filename: `apps/web/supabase/schemas/79-shipment-po-link-status.sql`.
- Enum values exact spelling (lowercase, success-criterion #3): `'matched'`, `'unmatched'`, `'no_po'`. Distinct from `purchase_orders.po_status`.
- Trigger NULL guard placement: first statement of `kit.trg_purchase_orders_auto_link_shipments()` body, above the `INSERT INTO public.po_shipment_links ...` SELECT.

</specifics>

<deferred>
## Deferred Ideas

- **Phase 46 indexing prep** (partial index on `(account_id) WHERE po_link_status IN ('unmatched','no_po')`): not added in Phase 43. Defer to Phase 46 when the `/shipments/unmatched-pos` query pattern is fixed and row volume is observed.
- **`raw_po_reference` length CHECK / index**: deliberately omitted; revisit only if a Phase 46 query needs it or LSPs submit pathological values.
- **Vitest typegen smoke test**: not added; revisit if generated types regress in any v1.12 phase.
- **Statement-level trigger optimization** for `trg_purchase_orders_auto_link_shipments` (carryover from Phase 42 watch-out): not in v1.12 scope.
- **Path B auto-link via Container Number / HBL**: explicitly deferred to v1.13 per Phase 47 success criterion #4. Not Phase 43's concern.

</deferred>

---

*Phase: 43-Schema Foundation*
*Context gathered: 2026-05-01*
