---
phase: 04-tracking-alerts
plan: 01
subsystem: api
tags: [risk-engine, lead-time, supabase, server-actions, react-hook-form, zod]

# Dependency graph
requires:
  - phase: 01-shipment-list-core-crud
    provides: shipments table, shipment_audit_log table, shipment_lead_time_config table, RLS policies
  - phase: 03-data-ingestion
    provides: milestone update patterns, shipment-queries.ts structure
provides:
  - recalculateShipmentRisk function for single-shipment risk calculation
  - batchRecalculateAccountRisk function for account-wide recalculation
  - getOrCreateLeadTimeConfigAction server action with auto-create defaults
  - updateLeadTimeConfigAction server action with batch recalculation trigger
  - getLeadTimeConfig query function in shipment-queries.ts
  - LeadTimeSettingsDialog component for admin benchmark configuration
affects:
  - 04-02-PLAN (wires risk engine into milestone-actions.ts and dashboard)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Risk engine as pure server-side module (server-only) accepting client parameter for reuse"
    - "addDays with T00:00:00 suffix for timezone-safe date arithmetic"
    - "batchRecalculate triggered synchronously after config save"
    - "useEffect on dialog open for config loading with isLoading state"
    - "p2p_days empty string to null conversion in form onSubmit handler"

key-files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/server/risk-engine.ts
    - apps/web/app/home/[account]/shipments/_lib/server/lead-time-actions.ts
    - apps/web/app/home/[account]/shipments/_components/lead-time-settings.tsx
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts

key-decisions:
  - "No config = no-op: recalculateShipmentRisk returns early if no config exists (defaults created on first settings access, not on shipment creation)"
  - "batchRecalculateAccountRisk accepts userId for audit log attribution on batch config-triggered changes"
  - "BR-06 delayed check overrides BR-05 at-risk (same isAtRisk flag, different reason message)"
  - "p2p_days treated as nullable — empty form field converts to null before action call"
  - "isLoading separate from isPending — isLoading covers initial config fetch, isPending covers form submission"

patterns-established:
  - "Risk engine: server-only module exports functions that accept SupabaseClient (not create their own)"
  - "Audit log: change_source=system, changed_by=null for automated risk flag changes"

requirements-completed:
  - TRCK-01
  - TRCK-02
  - TRCK-03
  - TRCK-04

# Metrics
duration: 2min
completed: 2026-02-28
---

# Phase 04 Plan 01: Risk Engine & Lead Time Config Summary

**Risk calculation engine with BR-03/BR-05/BR-06 rules, lead time config CRUD actions with auto-create defaults, and settings dialog for admin benchmark configuration**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-28T19:19:37Z
- **Completed:** 2026-02-28T19:21:37Z
- **Tasks:** 3
- **Files modified:** 4

## Accomplishments
- Risk engine with full BR-03 (target date calculation), BR-05 (at-risk), and BR-06 (delayed) business rules implemented
- Lead time config auto-creates with Lovisa-confirmed defaults (origin=21, destination=7, threshold=7) on first settings access
- Batch recalculation triggered synchronously when config is saved — all account shipments updated
- Audit log entries created for system-generated risk flag changes with change_source='system'
- LeadTimeSettingsDialog with 6-field form, loads current config on open, toasts updated count on save

## Task Commits

Each task was committed atomically:

1. **Task 1: Create risk engine** - `6224f38b` (feat)
2. **Task 2: Lead time actions + getLeadTimeConfig query** - `96761c83` (feat)
3. **Task 3: LeadTimeSettingsDialog component** - `39a34565` (feat)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/_lib/server/risk-engine.ts` - Risk calculation engine with recalculateShipmentRisk and batchRecalculateAccountRisk
- `apps/web/app/home/[account]/shipments/_lib/server/lead-time-actions.ts` - Server actions for config CRUD + batch recalc
- `apps/web/app/home/[account]/shipments/_components/lead-time-settings.tsx` - Settings dialog component with react-hook-form
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` - Added getLeadTimeConfig query

## Decisions Made
- No config = no-op in recalculateShipmentRisk (returns early without changes). Defaults are created on first settings access via getOrCreateLeadTimeConfigAction, not on shipment creation.
- batchRecalculateAccountRisk accepts userId for proper audit trail on batch operations triggered by admin config changes.
- BR-06 delayed check runs after BR-05 and takes priority (same is_at_risk=true flag, different risk_reason message).
- p2pDays nullable: empty form input converts to null before passing to action; Zod schema uses `.nullable()`.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Risk engine ready to be wired into milestone-actions.ts (Plan 02 will call recalculateShipmentRisk after each milestone update)
- LeadTimeSettingsDialog ready to be placed in shipment-dashboard.tsx toolbar
- getLeadTimeConfig available for any server component that needs to check config state

## Self-Check: PASSED

All 3 files created and all 3 commits present.

---
*Phase: 04-tracking-alerts*
*Completed: 2026-02-28*
