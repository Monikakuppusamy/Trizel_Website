---
phase: 43-schema-foundation
plan: 01
subsystem: database
tags: [supabase, postgres, schema, enum, trigger, ddl]

requires:
  - phase: 42-shipment-po-auto-link
    provides: kit.trg_purchase_orders_auto_link_shipments() function body that Plan 43-01 extends with a NULL guard
provides:
  - Schema-source-of-truth for nullable shipments.po_number
  - Schema-source-of-truth for shipment_po_link_status enum + raw_po_reference + po_link_status columns
  - Schema-source-of-truth for trigger NULL guard (POOPT-PARSE-05)
affects: [43-02-migration, 43-03-pgtap-tests, 43-04-push-and-typegen, 44-parser-and-notify, 47-autolink-extension]

tech-stack:
  added: []
  patterns:
    - "Per-feature schema file numbering (79-shipment-po-link-status.sql follows 78-shipment-po-auto-link-trigger.sql)"
    - "Idempotent DDL via DO-block enum guard + ADD COLUMN IF NOT EXISTS"
    - "Schema-file/migration lockstep — schema files describe end-state only; backfill UPDATEs and RAISE NOTICEs live exclusively in migrations"

key-files:
  created:
    - apps/web/supabase/schemas/79-shipment-po-link-status.sql
  modified:
    - apps/web/supabase/schemas/63-shipment-tracking-core.sql
    - apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql

key-decisions:
  - "Schema files declare end-state only; no UPDATE backfill or RAISE NOTICE leaked into schema 79 (those belong in Plan 43-02 migration)"
  - "Trigger NULL guard placed as the first statement of the function body (above the existing comment block) so the intent is documented at the entry point"
  - "DO-block enum guard chosen over native CREATE TYPE IF NOT EXISTS for cross-version safety even though Postgres 17 supports the native form"

patterns-established:
  - "Per-feature schema files: 79 contains exactly the v1.12 ENH-ST-002 shipment-side PO link state machine (enum + 2 columns + 3 comments) and nothing else"
  - "Lockstep edits: trigger function body change appears in both schema 78 (this plan) and the upcoming Phase 43 migration (Plan 43-02)"

requirements-completed: []  # Source-of-truth files only; requirements POOPT-SCHEMA-01..03 + POOPT-PARSE-05 mark complete after Plan 43-02 migration runs (per REQUIREMENTS.md acceptance criteria)

duration: 7min
completed: 2026-05-01
---

# Phase 43 Plan 01: Schema Source-of-Truth Files Summary

**Three Supabase schema files updated to declare the Phase 43 end-state — nullable `shipments.po_number`, new `shipment_po_link_status` enum + `raw_po_reference` + `po_link_status` columns, and a NULL guard on the Phase 42 auto-link trigger function — without writing the migration itself.**

## Performance

- **Duration:** ~7 min
- **Started:** 2026-05-01T22:04:00Z
- **Completed:** 2026-05-01T22:11:10Z
- **Tasks:** 3
- **Files modified:** 3 (1 created, 2 edited)

## Accomplishments

- `apps/web/supabase/schemas/63-shipment-tracking-core.sql`: dropped `not null` on `po_number` (single-line edit)
- `apps/web/supabase/schemas/79-shipment-po-link-status.sql`: created — `shipment_po_link_status` enum + `raw_po_reference` TEXT + `po_link_status` NOT NULL DEFAULT 'matched' + 3 comment-on annotations, all idempotent
- `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql`: added `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;` as the first statement inside `kit.trg_purchase_orders_auto_link_shipments()`; signature, return type, security clause, search_path, and trigger registration all unchanged

## Task Commits

1. **Task 1: Drop NOT NULL on shipments.po_number in schema 63** — `44decef7` (feat)
2. **Task 2: Create schema 79 — enum, raw_po_reference, po_link_status** — `c28ea2ae` (feat)
3. **Task 3: Add NULL guard to trigger function in schema 78** — `0b1fb569` (feat)

## Files Created/Modified

- `apps/web/supabase/schemas/63-shipment-tracking-core.sql` — line 51 `po_number varchar(50)` (dropped `not null`)
- `apps/web/supabase/schemas/79-shipment-po-link-status.sql` — new file (63 lines): DO-block enum guard, two `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, three `comment on` statements
- `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` — inserted 8-line NULL guard block at lines 57-65 (function body); shifted existing comment block + INSERT down by 8 lines

## Verification Results

All plan acceptance criteria pass:

- `grep -c "po_number varchar(50) not null" apps/web/supabase/schemas/63-shipment-tracking-core.sql` → **0**
- `grep -c "po_number varchar(50)," apps/web/supabase/schemas/63-shipment-tracking-core.sql` → **1**
- `apps/web/supabase/schemas/79-shipment-po-link-status.sql` exists → **yes**
- `grep -c "create type public.shipment_po_link_status as enum" .../79-...sql` → **1**
- `grep -c "'matched'" .../79-...sql` → **3** (≥2 required: enum value + column default + comment)
- `grep -c "'unmatched'" .../79-...sql` → **1**
- `grep -c "'no_po'" .../79-...sql` → **1**
- `grep -c "add column if not exists raw_po_reference text" .../79-...sql` → **1**
- `grep -c "add column if not exists po_link_status public.shipment_po_link_status" .../79-...sql` → **1**
- `grep -c "not null default 'matched'" .../79-...sql` → **1**
- No `update public.shipments` in schema 79 → **0** (backfill belongs in migration only)
- No `raise notice` in schema 79 → **0**
- `grep -c "if NEW.po_number is null then" .../78-...sql` → **1**
- `grep -c "POOPT-PARSE-05" .../78-...sql` → **1**
- NULL guard line (63) appears BEFORE INSERT line (70) → **yes**
- Trigger registration unchanged → `after insert or update of po_number on public.purchase_orders` count = **1**
- Function signature unchanged → `create or replace function kit.trg_purchase_orders_auto_link_shipments()` count = **1**

## Decisions Made

None - followed plan as specified.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## Self-Check: PASSED

- Created file present: `apps/web/supabase/schemas/79-shipment-po-link-status.sql` — FOUND
- Commit `44decef7` (Task 1) — FOUND
- Commit `c28ea2ae` (Task 2) — FOUND
- Commit `0b1fb569` (Task 3) — FOUND

## User Setup Required

None - no external service configuration required for this plan. Migration push is Plan 43-04.

## Next Phase Readiness

- **Plan 43-02 (Migration)** can now hand-write `<timestamp>_phase43_po_optional_schema.sql` mirroring exactly the shapes declared in schemas 63, 78, and 79. The migration adds the backfill `UPDATE` and RAISE NOTICEs that schema files deliberately exclude.
- **Plan 43-03 (PgTAP)** can reference the enum name `public.shipment_po_link_status` and column names `raw_po_reference` / `po_link_status` from the source-of-truth.
- **Lockstep guarantee:** after Plan 43-02's migration runs in any env, `supabase db diff` should produce no output for these three files (drift-free).

## Requirements Status

POOPT-SCHEMA-01, POOPT-SCHEMA-02, POOPT-SCHEMA-03, POOPT-PARSE-05 remain **Pending** in REQUIREMENTS.md. Per the traceability table acceptance criteria ("Migration applies; po_number accepts NULL", "raw_po_reference column present", "trigger function body has explicit NULL guard; confirmed no-op on NULL po_number event in local psql"), these requirements complete only after Plan 43-02 (migration) and Plan 43-04 (push + typegen + local verification) ship. Plan 43-01 establishes the source-of-truth files that the migration must mirror.

---
*Phase: 43-schema-foundation*
*Completed: 2026-05-01*
