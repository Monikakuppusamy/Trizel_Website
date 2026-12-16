---
phase: 43-schema-foundation
plan: 02
subsystem: database
tags: [supabase, postgres, migration, ddl, idempotent]

requires:
  - phase: 43-schema-foundation
    plan: 01
    provides: Schema source-of-truth for nullable po_number, shipment_po_link_status enum + columns, trigger NULL guard
provides:
  - Deployable Phase 43 migration file (idempotent DDL + backfill + RAISE NOTICEs + trigger function update)
affects: [43-04-push-and-typegen, 44-parser-and-notify, 47-autolink-extension]

tech-stack:
  added: []
  patterns:
    - "Hand-written migration over supabase db diff (CONTEXT D-02)"
    - "Idempotent DDL: DO-block enum guard, ADD COLUMN IF NOT EXISTS, ALTER ... DROP NOT NULL, CREATE OR REPLACE FUNCTION"
    - "Single-UPDATE backfill (filtered by current state — re-runnable as no-op)"
    - "[phase43] RAISE NOTICEs around each major step (Phase 42 pattern continued)"
    - "No pre-flight RAISE EXCEPTION (CONTEXT D-11) — known Dev/QA/Prod schema drift"

key-files:
  created:
    - apps/web/supabase/migrations/20260501222038_phase43_po_optional_schema.sql
  modified: []

key-decisions:
  - "Migration filename pre-created by user via supabase migration new (CONTEXT D-14); plan writes SQL into the user-created file rather than running migration new"
  - "Trigger function CREATE OR REPLACE'd in lockstep with schema 78; trigger registration NOT redeclared (still active from Phase 42)"
  - "Backfill expressed as single UPDATE filtered by po_link_status='matched' AND po_number IS NULL — idempotent on re-run once data is correct"

patterns-established:
  - "Phase 43 migration mirrors Phase 42's structural template: numbered DDL blocks + DO-block backfill bookended by RAISE NOTICEs"
  - "Schema-file/migration lockstep: shapes in migration byte-equivalent to schemas 63, 78, 79"

requirements-completed: []  # POOPT-SCHEMA-01..03 + POOPT-PARSE-05 mark complete only after Plan 43-04 (db push + typegen + local verification) per REQUIREMENTS.md acceptance criteria

duration: ~5min
completed: 2026-05-01
---

# Phase 43 Plan 02: Migration Summary

**One hand-written migration file (`20260501222038_phase43_po_optional_schema.sql`) deploys all Phase 43 schema changes — drops NOT NULL on `shipments.po_number`, creates the `shipment_po_link_status` enum, adds `raw_po_reference` and `po_link_status` columns, backfills NULL-PO rows to `'no_po'`, and extends the Phase 42 auto-link trigger function with a NULL guard — fully idempotent and re-runnable on Dev/QA/Prod.**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-05-01T22:18:00Z
- **Completed:** 2026-05-01T22:23:05Z
- **Tasks:** 2 (Task 1 was a user-action checkpoint; Task 2 wrote the SQL)
- **Files modified:** 1 created

## Accomplishments

- Wrote complete Phase 43 migration SQL into the user-created file at `apps/web/supabase/migrations/20260501222038_phase43_po_optional_schema.sql`
- Mirrors schemas 63 (drop NOT NULL on `po_number`), 79 (enum + 2 columns + 3 comments), and 78 (trigger NULL guard)
- Six logical sections: drop NOT NULL, create enum, add columns, backfill, replace trigger function, comments
- Four `[phase43]` RAISE NOTICEs for per-env deploy paper trail
- Trigger registration deliberately NOT redeclared (Phase 42 trigger still bound)

## Task Commits

1. **Task 1: User generates timestamped migration filename** — pre-task checkpoint (user ran `pnpm --filter web supabase migration new phase43_po_optional_schema`); resulting file `20260501222038_phase43_po_optional_schema.sql`. No commit.
2. **Task 2: Write Phase 43 migration SQL** — `105f4bc8` (feat)

## Files Created/Modified

- `apps/web/supabase/migrations/20260501222038_phase43_po_optional_schema.sql` — new file, 153 lines

## Verification Results

All 15 plan acceptance criteria pass against `MIG=apps/web/supabase/migrations/20260501222038_phase43_po_optional_schema.sql`:

- `grep -c "alter column po_number drop not null" "$MIG"` → **1**
- `grep -c "create type public.shipment_po_link_status as enum" "$MIG"` → **1**
- `grep -c "add column if not exists raw_po_reference text" "$MIG"` → **1**
- `grep -c "add column if not exists po_link_status public.shipment_po_link_status" "$MIG"` → **1**
- `grep -c "not null default 'matched'" "$MIG"` → **1**
- `grep -c "set po_link_status = 'no_po'" "$MIG"` → **1**
- `grep -c "where po_number is null" "$MIG"` → **1**
- `grep -c "if NEW.po_number is null then" "$MIG"` → **1**
- `grep -c "create or replace function kit.trg_purchase_orders_auto_link_shipments()" "$MIG"` → **1**
- `grep -c "\[phase43\] po_number NOT NULL dropped" "$MIG"` → **1**
- `grep -c "\[phase43\] enum/columns added" "$MIG"` → **1**
- `grep -cE "\[phase43\] backfilled % rows to no_po" "$MIG"` → **1**
- `grep -c "\[phase43\] trigger NULL guard applied" "$MIG"` → **1**
- `grep -c "raise exception" "$MIG"` (case-sensitive) → **0** (the only "RAISE EXCEPTION" hit is in the explanatory header comment, uppercase, documenting D-11)
- `grep -c "create trigger trg_purchase_orders_auto_link_shipments" "$MIG"` → **0** (trigger registration not redeclared)

## Decisions Made

None - followed plan as specified.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## Self-Check: PASSED

- Created file present: `apps/web/supabase/migrations/20260501222038_phase43_po_optional_schema.sql` — FOUND
- Commit `105f4bc8` (Task 2) — FOUND in `git log`

## User Setup Required

Plan 43-04 will request the user to run:

```bash
pnpm --filter web supabase db push           # apply migration locally
pnpm supabase:web:typegen                    # regenerate TS types
```

This plan does NOT execute either command (per CLAUDE.md + auto-memory `feedback_supabase_db_push.md`).

## Next Phase Readiness

- **Plan 43-04 (push + typegen + verification)** is now unblocked. The migration file is ready for `supabase db push`. After push, `supabase db diff` against schemas 63/78/79 should produce no output (drift-free lockstep guarantee).
- **Phase 44 (parser + notify)** remains blocked on 43-04 — TypeScript-side `Tables<'shipments'>` must expose `po_link_status` and `raw_po_reference` before parser branches can compile.

## Requirements Status

POOPT-SCHEMA-01, POOPT-SCHEMA-02, POOPT-SCHEMA-03, POOPT-PARSE-05 remain **Pending** in REQUIREMENTS.md. Per the traceability table acceptance criteria ("Migration applies; po_number accepts NULL", "raw_po_reference column present", "trigger function body has explicit NULL guard; confirmed no-op on NULL po_number event in local psql"), these requirements complete only after Plan 43-04 (push + typegen + local verification) ships. Plan 43-02 produces the deployable migration file; Plan 43-04 deploys it and verifies.

---
*Phase: 43-schema-foundation*
*Completed: 2026-05-01*
