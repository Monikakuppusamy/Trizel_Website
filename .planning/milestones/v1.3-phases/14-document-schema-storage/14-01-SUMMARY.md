---
phase: 14-document-schema-storage
plan: 01
subsystem: database
tags: [postgres, rls, supabase, enums, shipments, documents]

# Dependency graph
requires:
  - phase: 13-shipment-tracking
    provides: shipments table, shipment_containers table, can_view_shipments/can_manage_shipments functions, shipments.view/shipments.manage permissions
provides:
  - shipment_documents table with polymorphic entity linking (hbl/container)
  - 3 enums: shipment_document_type (11 values), document_entity_type, shipment_document_status
  - Version control via partial unique index (one active doc per entity+type)
  - Soft delete columns with super admin-only enforcement via RLS
  - 4 RLS policies: select (hides deleted), insert, update (version superseding), delete (super admin only)
affects: [15-document-upload-actions, 16-document-ui, any phase building on document management]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Polymorphic entity linking with entity_id + entity_type columns (not separate nullable FKs)
    - Soft delete via status = 'deleted' + deleted_at timestamp (enforced by CHECK constraint pair)
    - Version superseding via partial unique index on (entity_id, entity_type, document_type) WHERE status = 'active'
    - RLS reusing domain-level permission functions (can_view_shipments / can_manage_shipments) rather than raw has_permission calls

key-files:
  created:
    - apps/web/supabase/schemas/67-shipment-documents-core.sql
    - apps/web/supabase/schemas/68-shipment-documents-rls.sql
  modified: []

key-decisions:
  - "Reuse existing shipments.view/shipments.manage permissions for document access — documents are part of the shipments module, no new permission values needed"
  - "Soft delete enforced at DB level via CHECK constraint (status=deleted requires deleted_at NOT NULL) rather than application-only logic"
  - "Partial unique index (WHERE status = 'active') enforces one active document per entity+document_type — application must supersede old version before inserting new one"
  - "Super admin sees soft-deleted rows via is_super_admin() override in SELECT policy; regular users are filtered to deleted_at IS NULL"

patterns-established:
  - "Polymorphic FK pattern: entity_id uuid + entity_type enum (not multiple nullable FKs)"
  - "CHECK constraint pairs: (status = X AND field IS NOT NULL) OR (status != X AND field IS NULL) for consistency enforcement"
  - "Revoke-all then explicit grant pattern matches CLAUDE.md conventions"

requirements-completed: [DBST-01, DBST-02, DBST-03, DBST-04, DBST-05]

# Metrics
duration: 8min
completed: 2026-03-10
---

# Phase 14 Plan 01: Document Schema & Storage Summary

**PostgreSQL schema for document management — shipment_documents table with 3 enums, polymorphic entity linking, version superseding, soft delete, and 4 RLS policies reusing shipments permission functions**

## Performance

- **Duration:** 8 min
- **Started:** 2026-03-10T22:22:48Z
- **Completed:** 2026-03-10T22:30:00Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Created `shipment_documents` table with polymorphic `entity_id`/`entity_type` columns linking to either HBL shipments or containers
- Established version control semantics via partial unique index (one active document per entity+type) and CHECK constraints ensuring superseded_at/deleted_at consistency with status column
- Created 4 RLS policies using existing `can_view_shipments`/`can_manage_shipments` functions — documents inherit the shipments RBAC model with super admin bypass for soft-delete visibility

## Task Commits

Each task was committed atomically:

1. **Task 1: Create shipment_documents core schema** - `714defcc` (feat)
2. **Task 2: Create RLS policies for shipment_documents** - `81d0dfb3` (feat)

## Files Created/Modified
- `apps/web/supabase/schemas/67-shipment-documents-core.sql` - 3 enums, shipment_documents table, CHECK constraints, 5 indexes (including partial unique), update timestamp trigger
- `apps/web/supabase/schemas/68-shipment-documents-rls.sql` - RLS enable, revoke/grant, 4 policies (select/insert/update/delete)

## Decisions Made
- Reused `shipments.view` / `shipments.manage` permissions for document access — no new `app_permissions` enum values needed since documents are part of the shipments module
- Soft delete enforced at the database level via paired CHECK constraints, not application-only logic
- Super admin override on SELECT allows viewing soft-deleted documents for auditing/recovery purposes

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Schema files are ready for migration generation (`pnpm --filter web supabase migration new shipment_documents` then `pnpm --filter web supabase db push`)
- Phase 15 (document upload server actions) can build on the `shipment_documents` table and use the storage path pattern `{account_id}/{entity_type}/{entity_id}/{timestamp}_{filename}`
- No blockers.

---
*Phase: 14-document-schema-storage*
*Completed: 2026-03-10*
