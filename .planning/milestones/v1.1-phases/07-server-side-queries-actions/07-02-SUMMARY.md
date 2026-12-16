---
phase: 07-server-side-queries-actions
plan: 02
subsystem: api
tags: [supabase, server-actions, zod, search, mutations, audit-trail]

# Dependency graph
requires:
  - phase: 06-database-schema-extension
    provides: master_bills table, shipment_eta_history MBL FK, shipment_audit_log MBL FK, XOR constraints
provides:
  - MBL CRUD mutations (create, update, link/unlink shipments)
  - MBL server actions with Zod validation and enhanceAction wrappers
  - Global hierarchy search across MBL/HBL/Container/PO entities
affects: [08-mbl-list-page, 09-mbl-detail-page, 10-global-search-bar, 11-container-detail, 12-link-unlink-ui]

# Tech tracking
tech-stack:
  added: []
  patterns: [MBL mutation pattern with audit trail, XOR entity audit logging, parallel ilike search with JS merge-sort]

key-files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/server/mbl-mutations.ts
    - apps/web/app/home/[account]/shipments/_lib/server/mbl-actions.ts
    - apps/web/app/home/[account]/shipments/_lib/server/hierarchy-search.ts
  modified: []

key-decisions:
  - "Audit log entries for MBL creation/update use master_bill_id (XOR with shipment_id null), link/unlink entries use shipment_id"
  - "Container subtitle resolution does batch lookup for parent shipment numbers not already in HBL search results"
  - "Search relevance: exact=0, prefix=1, contains=2 with entity priority tie-breaking (MBL>HBL>Container>PO)"

patterns-established:
  - "MBL mutations follow same pattern as shipment-mutations.ts: server-only import, typed inputs, DB operations with audit trail"
  - "MBL actions follow same pattern as shipment-actions.ts: enhanceAction + Zod schema + account access check + revalidatePath"

requirements-completed: [NAV-04, LIST-02]

# Metrics
duration: 5min
completed: 2026-03-07
---

# Phase 07 Plan 02: MBL Mutations, Actions & Hierarchy Search Summary

**MBL CRUD mutations with ETA history versioning and audit trail, plus cross-entity global search across MBL/HBL/Container/PO**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-07T00:26:17Z
- **Completed:** 2026-03-07T00:31:13Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- MBL mutations with full audit trail and ETA history versioning for vessel milestone changes
- Server actions with Zod validation wrapping all 4 mutation functions (create, update, link, unlink)
- Global hierarchy search resolving across MBL, HBL, Container, and PO with relevance-ranked results

## Task Commits

Each task was committed atomically:

1. **Task 1: Create MBL mutations and server actions** - `f11f8e49` (feat)
2. **Task 2: Create global hierarchy search resolver** - `30ca6dca` (feat)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/_lib/server/mbl-mutations.ts` - Pure DB mutations for MBL create, update, link/unlink with audit trail and ETA history
- `apps/web/app/home/[account]/shipments/_lib/server/mbl-actions.ts` - enhanceAction wrappers with Zod schemas for all 4 MBL operations
- `apps/web/app/home/[account]/shipments/_lib/server/hierarchy-search.ts` - Global search across MBL/HBL/Container/PO with relevance sorting

## Decisions Made
- Audit log entries for MBL-level operations (create, update) use master_bill_id with shipment_id null, satisfying the XOR constraint. Link/unlink entries use shipment_id since those are shipment-level operations.
- Container subtitle resolution does a batch lookup for parent shipment numbers not already in the HBL search results, avoiding N+1 queries.
- Search relevance ranking: exact match (rank 0), prefix match (rank 1), contains match (rank 2). Within same rank, entity priority: MBL > HBL > Container > PO.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- MBL mutations and actions ready for UI consumption in Phases 8-12
- Global hierarchy search ready for global search bar component in Phase 8/10
- Container and MBL detail page hrefs use planned URL structure (pages created in later phases)

---
*Phase: 07-server-side-queries-actions*
*Completed: 2026-03-07*
