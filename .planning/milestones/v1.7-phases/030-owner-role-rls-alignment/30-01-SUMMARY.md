---
phase: 030-owner-role-rls-alignment
plan: 01
subsystem: database
tags: [rls, postgres, permissions, supabase]

# Dependency graph
requires: []
provides:
  - "Additive has_permission() OR clauses on 3 RLS policies (accounts_self_update, purchase_orders_delete, po_line_items_delete)"
  - "Migration file ready for db push"
affects: [030-owner-role-rls-alignment plan 02 (pgTAP tests)]

# Tech tracking
tech-stack:
  added: []
  patterns: ["has_permission() OR is_account_owner() pattern for destructive RLS policies"]

key-files:
  created:
    - "apps/web/supabase/migrations/20260412043215_fix_owner_role_rls_alignment.sql"
  modified:
    - "apps/web/supabase/schemas/03-accounts.sql"
    - "apps/web/supabase/schemas/72-purchase-orders-rls.sql"

key-decisions:
  - "Schema-first workflow: edited schema files as source of truth, then hand-wrote migration with DROP+CREATE"
  - "Single migration file for all 3 policy changes (atomic deployment)"

patterns-established:
  - "accounts_self_update uses has_permission(auth.uid(), id, ...) since accounts.id IS the account_id"

requirements-completed: [PERM-01, PERM-02]

# Metrics
duration: 2min
completed: 2026-04-12
---

# Phase 30 Plan 01: Owner Role RLS Alignment Summary

**Additive has_permission() OR clauses on accounts_self_update, purchase_orders_delete, and po_line_items_delete RLS policies with hand-written migration**

## Performance

- **Duration:** 2 min
- **Started:** 2026-04-12T04:31:36Z
- **Completed:** 2026-04-12T04:33:07Z
- **Tasks:** 1
- **Files modified:** 3

## Accomplishments
- Updated `accounts_self_update` policy to accept `settings.manage` permission holders in addition to primary owner
- Updated `purchase_orders_delete` and `po_line_items_delete` policies to accept `purchase_orders.manage` permission holders
- Created migration file with 3 DROP POLICY + 3 CREATE POLICY statements ready for `db push`
- Verified `kit.protect_account_fields()` trigger remains unchanged (still blocks id, is_personal_account, primary_owner_user_id, email mutations)

## Task Commits

Each task was committed atomically:

1. **Task 1: Update 3 RLS policies in schema files and create migration** - `91415d26` (fix)

**Plan metadata:** [pending final commit] (docs: complete plan)

## Files Created/Modified
- `apps/web/supabase/schemas/03-accounts.sql` - Updated accounts_self_update policy with has_permission OR clause
- `apps/web/supabase/schemas/72-purchase-orders-rls.sql` - Updated purchase_orders_delete and po_line_items_delete policies with has_permission OR clause
- `apps/web/supabase/migrations/20260412043215_fix_owner_role_rls_alignment.sql` - Migration with 3 DROP+CREATE policy pairs

## Decisions Made
- Schema-first workflow: edited schema files as source of truth, then hand-wrote migration (skipped supabase:db:diff per D-02 decision)
- Single migration file covering all 3 policies for atomic deployment (per D-01 decision)

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required. User needs to run `pnpm --filter web supabase db push` to apply the migration (covered in Plan 02).

## Next Phase Readiness
- Schema files updated and migration ready for `db push`
- Plan 02 (pgTAP tests) can proceed to validate the policy changes

---
*Phase: 030-owner-role-rls-alignment*
*Completed: 2026-04-12*
