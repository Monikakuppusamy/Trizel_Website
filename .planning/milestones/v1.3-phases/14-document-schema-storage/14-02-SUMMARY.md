---
phase: 14-document-schema-storage
plan: 02
subsystem: database
tags: [postgres, supabase, storage, rls, shipments, documents]

# Dependency graph
requires:
  - phase: 14-document-schema-storage
    plan: 01
    provides: shipment_documents table, can_view_shipments/can_manage_shipments permission functions
  - phase: 13-shipment-tracking
    provides: shipments permission model (shipments.view, shipments.manage, shipments.admin)
provides:
  - shipment-documents private storage bucket (20MB, PDF/JPG/PNG/TIFF MIME types)
  - kit.get_storage_path_account_id() helper function for path-based account_id extraction
  - 4 storage RLS policies enforcing multi-tenant isolation via account_id in path
affects: [15-document-upload-actions, 16-document-ui]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Storage RLS with account_id as first path segment (not filename UUID) for multi-tenant bucket isolation
    - Separate per-operation storage policies (not combined FOR ALL) to allow different permissions per verb

key-files:
  created:
    - apps/web/supabase/schemas/69-shipment-documents-storage.sql
    - apps/web/supabase/migrations/20260310223740_create_shipment_documents.sql
  modified: []

key-decisions:
  - "Separate storage RLS policies per operation (select/insert/update/delete) rather than combined FOR ALL — read requires shipments.view while write requires shipments.manage"
  - "New kit.get_storage_path_account_id() helper extracts UUID from first path segment (account_id/{entity_type}/...) — different from existing kit.get_storage_filename_as_uuid() which reads the filename"
  - "DELETE restricted to super admin only — matches the table-level delete policy in 68-shipment-documents-rls.sql"

patterns-established:
  - "Path-based tenant isolation: {account_id}/{entity_type}/{entity_id}/{timestamp}_{filename} with RLS validating first segment"
  - "Per-operation storage policies for buckets where read and write permission levels differ"

requirements-completed: [DBST-06, DBST-07]

# Metrics
duration: 4min
completed: 2026-03-10
---

# Phase 14 Plan 02: Document Schema & Storage Summary

**Private shipment-documents storage bucket with account_id path-based RLS using can_view_shipments/can_manage_shipments permission functions**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-03-10T22:15:00Z
- **Completed:** 2026-03-10T22:30:28Z
- **Tasks:** 2 (1 auto + 1 checkpoint, both complete)
- **Files modified:** 2

## Accomplishments
- Created `shipment-documents` private storage bucket with 20MB file size limit and MIME type restrictions (PDF, JPG, PNG, TIFF)
- Created `kit.get_storage_path_account_id()` helper function to extract the account_id UUID from the first segment of the storage path
- Created 4 storage RLS policies: select uses `can_view_shipments`, insert/update use `can_manage_shipments`, delete requires `is_super_admin`

## Task Commits

Each auto task was committed atomically:

1. **Task 1: Create storage bucket schema with RLS policies** - `555daa49` (feat)
2. **Task 2: Verify migration and type generation** - checkpoint approved by user (migration applied, types regenerated)

**Plan metadata:** `d3119fb1` (docs: complete storage bucket schema plan)

## Files Created/Modified
- `apps/web/supabase/schemas/69-shipment-documents-storage.sql` - Private bucket creation, path helper function, 4 RLS policies
- `apps/web/supabase/migrations/20260310223740_create_shipment_documents.sql` - Combined migration covering schemas 67, 68, 69 (manually populated after db diff failure)

## Decisions Made
- Used separate per-operation policies (not `FOR ALL`) so that SELECT (requiring only `shipments.view`) and INSERT/UPDATE (requiring `shipments.manage`) can enforce different permission levels
- DELETE restricted to super admin only, consistent with the table-level delete policy in the RLS schema file

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
`pnpm --filter web supabase:db:diff` failed due to schema ordering issues when processing schemas 67, 68, and 69 together. User resolved by manually populating the migration file with the combined SQL and running `pnpm --filter web supabase db push`. Pre-existing typecheck error in `rate-validation.service.ts` (exchange_rate property) was confirmed as unrelated to this migration — no new errors introduced.

## User Setup Required

None - migration applied and types regenerated as part of checkpoint verification.

## Next Phase Readiness
- `shipment_documents` table, enums, RLS policies, and `shipment-documents` storage bucket are all applied and current
- TypeScript types include the new table and enums
- Ready for Phase 15 (document upload server actions) and Phase 16 (document UI)

---
*Phase: 14-document-schema-storage*
*Completed: 2026-03-10*
