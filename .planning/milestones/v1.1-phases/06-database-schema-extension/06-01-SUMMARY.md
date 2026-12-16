---
phase: 06-database-schema-extension
plan: 01
subsystem: database
tags: [postgres, supabase, rls, triggers, enum, migration, master-bill]

# Dependency graph
requires:
  - phase: 05-shipment-tracking
    provides: shipments table, shipment_containers, shipment_eta_history, shipment_audit_log, can_view_shipments/can_manage_shipments permission functions
provides:
  - master_bills table with mbl_status enum and vessel milestone columns
  - shipments.master_bill_id nullable FK linking HBLs to MBLs
  - shipment_containers physical milestone columns (empty_pickup_date, container_loading_date, gate_in_date)
  - shipment_eta_history and shipment_audit_log extended for MBL-level entries with XOR constraint
  - MBL status auto-derivation trigger from milestone dates
  - Auto-close trigger (MBL closes when all linked shipments complete)
  - RLS policies on master_bills using existing shipment permission functions
affects: [07-data-access-layer, 08-mbl-detail-page, 09-mbl-list-views]

# Tech tracking
tech-stack:
  added: []
  patterns: [mbl-status-derivation-trigger, xor-constraint-for-polymorphic-fk, auto-close-trigger]

key-files:
  created:
    - apps/web/supabase/schemas/66-master-bills.sql
    - apps/web/supabase/migrations/20260306234717_create_master_bills_schema.sql
  modified:
    - apps/web/lib/database.types.ts
    - packages/supabase/src/database.types.ts

key-decisions:
  - "MBL status auto-derived from milestone dates via BEFORE UPDATE trigger, not application code"
  - "Auto-close MBL uses AFTER UPDATE on shipments to check all linked HBLs completed"
  - "XOR CHECK constraint on eta_history/audit_log ensures exactly one of shipment_id/master_bill_id is set"
  - "Reused can_view_shipments/can_manage_shipments for MBL RLS - no new permission types needed"

patterns-established:
  - "XOR constraint pattern: CHECK ((col_a IS NOT NULL) != (col_b IS NOT NULL)) for polymorphic entity references"
  - "Status derivation trigger: BEFORE UPDATE with WHEN clause on milestone columns only"
  - "Cross-table auto-close: AFTER UPDATE trigger on child table updates parent status"

requirements-completed: [SCHM-01, SCHM-02, SCHM-03, SCHM-04]

# Metrics
duration: 5min
completed: 2026-03-06
---

# Phase 6 Plan 1: Master Bills Schema Summary

**master_bills table with 5-state vessel status enum, auto-derivation triggers, MBL-HBL FK hierarchy, and extended audit/ETA tables with XOR constraints**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-06T23:45:54Z
- **Completed:** 2026-03-06T23:50:31Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- Created master_bills table as first-class entity with vessel milestones (ETD/ATD/ETA/ATA), carrier, vessel, voyage, route
- Implemented MBL status auto-derivation from milestone dates and auto-close when all linked shipments complete
- Extended shipment_eta_history and shipment_audit_log for MBL-level entries with XOR constraints
- Added 3 physical milestone columns to shipment_containers
- Applied migration to local Supabase and regenerated TypeScript types

## Task Commits

Each task was committed atomically:

1. **Task 1: Create master_bills schema and extend existing tables** - `2c6f7c4a` (feat)
2. **Task 2: Create migration, apply schema, regenerate types** - `663af2ca` (chore)

## Files Created/Modified
- `apps/web/supabase/schemas/66-master-bills.sql` - Full MBL schema: table, enum, triggers, RLS, indexes, ALTER statements for existing tables
- `apps/web/supabase/migrations/20260306234717_create_master_bills_schema.sql` - Migration applying all schema changes
- `apps/web/lib/database.types.ts` - Regenerated with master_bills type
- `packages/supabase/src/database.types.ts` - Regenerated shared types

## Decisions Made
- Reused `public.update_shipment_last_modified()` for master_bills `last_modified` tracking (same function, different trigger)
- Used `public.trigger_set_user_tracking()` for `created_by`/`updated_by` on master_bills
- Status derivation trigger only fires when milestone columns change (WHEN clause on etd/atd/eta/ata)
- Auto-close trigger guards against redundant updates (`status <> 'closed'` check)
- Kept `in_transit` enum value for future granularity but maps to `departed` in derivation logic

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Applied prerequisite schemas to local DB**
- **Found during:** Task 2 (migration apply)
- **Issue:** Local Supabase DB was missing shipment tracking tables (schemas 63-65) despite migrations being recorded as applied. Our migration references these tables via ALTER/FK.
- **Fix:** Applied schemas 63-65 directly via psql, then applied our migration
- **Files modified:** None (DB state only)
- **Verification:** `\d public.master_bills` shows correct table structure
- **Committed in:** 663af2ca (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Pre-existing DB state issue resolved to unblock migration. No scope creep.

## Issues Encountered
- Pre-existing typecheck errors in `@kit/team-accounts` package (`rate-validation.service.ts`) - confirmed unrelated to our changes by testing with original types. Logged to `deferred-items.md`.
- `pnpm --filter web supabase db push` requires linked remote project - used direct psql application for local DB instead.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- master_bills table created and types available for DAL implementation (Phase 07)
- All FK relationships in place: MBL -> HBL (shipment) -> Container
- RLS policies active using existing permission functions
- Auto-derivation and auto-close triggers operational at DB level

## Self-Check: PASSED

All files and commits verified:
- FOUND: apps/web/supabase/schemas/66-master-bills.sql
- FOUND: apps/web/supabase/migrations/20260306234717_create_master_bills_schema.sql
- FOUND: apps/web/lib/database.types.ts
- FOUND: commit 2c6f7c4a (Task 1)
- FOUND: commit 663af2ca (Task 2)

---
*Phase: 06-database-schema-extension*
*Completed: 2026-03-06*
