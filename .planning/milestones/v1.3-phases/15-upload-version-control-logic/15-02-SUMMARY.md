---
phase: 15-upload-version-control-logic
plan: 02
subsystem: api
tags: [supabase, server-actions, storage, documents, version-control]

# Dependency graph
requires:
  - phase: 15-01
    provides: UploadDocumentSchema, DownloadDocumentSchema, CheckDocumentExistsSchema, document-actions.ts shell with download/check actions

provides:
  - uploadDocumentAction: upload to Storage + atomic version supersession + rollback

affects: [16-document-ui, 17-document-ui, 18-document-ui]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Supersede-before-insert ordering to satisfy partial unique index on (entity_id, entity_type, document_type) WHERE status = 'active'
    - Rollback chain: storage cleanup on any failure after upload, supersession revert on DB insert failure
    - Case-insensitive .ilike() match on custom_type_label for 'other' document type version scoping
    - Best-effort superseded_by_id link update (non-fatal, logs warning on failure)

key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/document-actions.ts

key-decisions:
  - "Supersede existing active doc BEFORE inserting new one — satisfies partial unique index that only allows one active doc per entity+document_type"
  - "superseded_by_id link update is non-fatal (best-effort) — the core supersession (status+superseded_at) is the source of truth; the bidirectional link is convenience"
  - "Storage cleanup is always attempted on DB failures to avoid orphaned files in the bucket"
  - "Case-insensitive label match (ilike) for 'other' type ensures same semantic type supersedes regardless of user casing"

# Metrics
duration: 2min
completed: 2026-03-10
---

# Phase 15 Plan 02: Upload Server Action with Atomic Version Supersession Summary

**uploadDocumentAction implementing storage upload, pre-insert supersession, insert, bidirectional version linking, and full rollback on any failure path**

## Performance

- **Duration:** ~2 min
- **Started:** 2026-03-10T23:14:09Z
- **Completed:** 2026-03-10T23:15:32Z
- **Tasks:** 1
- **Files modified:** 1

## Accomplishments

- Extended `document-actions.ts` with `uploadDocumentAction` — the core business logic of Phase 15
- Six-step ordered operation: lookup existing → upload to storage → supersede old → insert new → set bidirectional link → revalidate + return
- Supersession order is enforced by the partial unique index: old doc set to `status='superseded'` before new `status='active'` doc is inserted
- Full rollback: storage file removed on any post-upload failure; superseded doc reverted to `status='active'` on DB insert failure
- `'other'` document type version scoping via case-insensitive `custom_type_label` match (two different labels = two separate types, no supersession)
- Response payload: `{ success, document: { id, versionNumber, fileName, storagePath }, superseded, previousVersion, newVersion }`

## Task Commits

1. **Task 1: Implement uploadDocumentAction with version supersession** - `202bb8cd` (feat)

## Files Created/Modified

- `apps/web/app/home/[account]/shipments/_lib/server/document-actions.ts` (modified) — added `uploadDocumentAction` export and `revalidatePath`/`UploadDocumentSchema` imports

## Decisions Made

- Supersede-before-insert is mandatory due to the partial unique index `idx_shipment_documents_active_unique` on `(entity_id, entity_type, document_type) WHERE status = 'active'` — inserting a second active doc with the same entity+type would fail
- The `superseded_by_id` link update (step 5) is treated as non-fatal because step 3 (status+superseded_at) is the authoritative record; the pointer is a query convenience
- Storage cleanup is always attempted after any post-upload failure to prevent orphaned files accumulating in the private bucket

## Deviations from Plan

None - plan executed exactly as written.

## Self-Check: PASSED

- File exists: `apps/web/app/home/[account]/shipments/_lib/server/document-actions.ts` - FOUND
- Commit exists: `202bb8cd` - FOUND
- No TypeScript errors in target file confirmed via `tsc --noEmit | grep shipments/_lib/server/document-actions`

---
*Phase: 15-upload-version-control-logic*
*Completed: 2026-03-10*
