---
phase: 15-upload-version-control-logic
plan: 01
subsystem: api
tags: [supabase, zod, server-actions, storage, documents]

# Dependency graph
requires:
  - phase: 14-document-schema-storage
    provides: shipment_documents table, shipment-documents storage bucket, document_entity_type and shipment_document_type enums

provides:
  - DOCUMENT_VALIDATION_RULES shared constants (20MB, PDF/JPG/PNG/TIFF)
  - DOCUMENT_TYPE_LABELS human-readable label map for all 11 document types
  - DOCUMENT_TYPES and ENTITY_TYPES const tuples for Zod enum usage
  - UploadDocumentSchema, DownloadDocumentSchema, CheckDocumentExistsSchema Zod schemas
  - Inferred TypeScript input types for all three schemas
  - getDocumentsByEntity and getParentHblDocuments query functions
  - downloadDocumentAction: 1-hour signed URL generation
  - checkDocumentExistsAction: pre-flight {exists, currentVersion} check

affects: [16-document-ui, 17-document-ui, 18-document-ui, 15-02-upload-action]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Pure constants module with no server/client directive importable by both sides
    - Query functions return raw Supabase result (data + error) for caller-controlled error handling
    - enhanceAction with auth:true + Zod schema for all server actions
    - Structured logging with getLogger ctx objects throughout

key-files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/document-validation.ts
    - apps/web/app/home/[account]/shipments/_lib/schemas/document.schema.ts
    - apps/web/app/home/[account]/shipments/_lib/server/document-queries.ts
    - apps/web/app/home/[account]/shipments/_lib/server/document-actions.ts
  modified: []

key-decisions:
  - "Validation constants extracted to a standalone module (no server/client directive) so UI phases can import without Next.js boundary violations"
  - "Query functions return raw Supabase result rather than throwing — lets callers decide error handling strategy"
  - "checkDocumentExistsAction uses .ilike() for case-insensitive custom_type_label match on 'other' document type"
  - "downloadDocumentAction uses 3600s (1-hour) signed URL expiry per UPVC-06 requirement"

patterns-established:
  - "Document query functions: return raw query result, let caller handle errors, rely on RLS for account scoping"
  - "Server actions: enhanceAction(async fn, { auth: true, schema }) with getLogger structured logging"

requirements-completed: [UPVC-02, UPVC-06, UPVC-07, UPVC-08]

# Metrics
duration: 15min
completed: 2026-03-10
---

# Phase 15 Plan 01: Document Validation, Schemas, Queries, and Download Actions Summary

**Shared validation constants (20MB/PDF/JPG/PNG/TIFF), Zod schemas for upload/download/pre-flight, Supabase query functions, and server actions for signed URL download and pre-upload existence check**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-03-10T23:00:00Z
- **Completed:** 2026-03-10T23:15:00Z
- **Tasks:** 3
- **Files modified:** 4 created

## Accomplishments

- Shared validation constants module importable by both server and client without Next.js directive conflicts
- Three Zod schemas covering the full upload/download/pre-flight surface with inferred TypeScript types
- Two query functions that rely on RLS for account scoping, returning raw results for flexible error handling
- Two server actions: signed URL download (1-hour expiry) and pre-flight check returning `{exists, currentVersion}` for upload warning UX

## Task Commits

Each task was committed atomically:

1. **Task 1: Create shared validation constants and Zod schemas** - `61085171` (feat)
2. **Task 2: Create document query functions** - `e6707ac0` (feat)
3. **Task 3: Create download and pre-flight check server actions** - `9bc092b4` (feat)

## Files Created/Modified

- `apps/web/app/home/[account]/shipments/_lib/document-validation.ts` - Pure constants module: DOCUMENT_VALIDATION_RULES, DOCUMENT_TYPE_LABELS, DOCUMENT_TYPES, ENTITY_TYPES
- `apps/web/app/home/[account]/shipments/_lib/schemas/document.schema.ts` - Zod schemas: UploadDocumentSchema, DownloadDocumentSchema, CheckDocumentExistsSchema + inferred types
- `apps/web/app/home/[account]/shipments/_lib/server/document-queries.ts` - getDocumentsByEntity (ordered by type asc, version desc) and getParentHblDocuments
- `apps/web/app/home/[account]/shipments/_lib/server/document-actions.ts` - downloadDocumentAction and checkDocumentExistsAction

## Decisions Made

- Validation constants in a separate file without any `'use server'` or `'use client'` directive so UI phases (16-18) can import them for client-side pre-validation without importing server code
- Query functions return raw `{ data, error }` rather than throwing — callers can decide how to handle DB errors without losing the error detail
- `checkDocumentExistsAction` matches `custom_type_label` case-insensitively (`.ilike()`) for the `other` document type to avoid false "not exists" results due to casing differences
- Signed URL expiry set to 3600 seconds (1 hour) per UPVC-06 requirement

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None - pre-existing TypeScript errors in unrelated files (`upgrade-to-shipper/`, `vendor-onboarding/`, pricing tests) were out of scope and not touched.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- All four files are ready for Plan 02 (upload action) to extend `document-actions.ts` with `uploadDocumentAction`
- UI phases (16-18) can import `DOCUMENT_VALIDATION_RULES` and schemas directly from the new shared modules
- No blockers

---
*Phase: 15-upload-version-control-logic*
*Completed: 2026-03-10*
