---
phase: 16-hbl-detail-integration
plan: 02
subsystem: ui
tags: [react, typescript, upload, drag-and-drop, documents, shipments, modal]

# Dependency graph
requires:
  - phase: 16-01
    provides: DocumentsSection component (display-only)
  - phase: 15-upload-version-control-logic
    provides: uploadDocumentAction, checkDocumentExistsAction, DOCUMENT_VALIDATION_RULES, DOCUMENT_TYPE_LABELS, DOCUMENT_TYPES

provides:
  - UploadDocumentModal component with type selector, drag-and-drop zone, pre-flight version warning, base64 upload
  - DocumentsSection updated with Upload button that opens UploadDocumentModal
  - router.refresh() pattern for post-upload data refresh

affects:
  - container detail page (can reuse DocumentsSection with entityType='container' and entityId=containerId)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - DocumentType literal union type from DOCUMENT_TYPES tuple for type-safe server action calls
    - Pre-flight check via checkDocumentExistsAction on type selection change (useTransition)
    - FileReader.readAsDataURL → split(',')[1] for base64 extraction (same as invoice-upload-section.tsx)
    - router.refresh() in client component to trigger server component re-render after upload

key-files:
  created:
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/upload-document-modal.tsx
  modified:
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/documents-section.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx

key-decisions:
  - "selectedType typed as DocumentType | '' (union with empty string) rather than plain string to satisfy z.enum(DOCUMENT_TYPES) parameter without runtime cast at call site"
  - "Upload button always visible (not gated behind section open) — appears in header row so users can upload without expanding document list"
  - "entityType defaults to 'hbl' in DocumentsSection so page.tsx only needs entityId; container pages pass both explicitly"

requirements-completed: [HBLI-05]

# Metrics
duration: 3min
completed: 2026-03-11
---

# Phase 16 Plan 02: Upload Document Modal Summary

**UploadDocumentModal with document type selector, drag-and-drop file zone, pre-flight version warning (yellow banner), client-side validation, and base64 upload via uploadDocumentAction wired into DocumentsSection**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-11T01:13:51Z
- **Completed:** 2026-03-11T01:17:07Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- Created UploadDocumentModal (487 lines): Dialog with all 11 document types in a Select, custom label Input for 'other', pre-flight version check via checkDocumentExistsAction with yellow warning banner, drag-and-drop file zone matching invoice-upload-section.tsx pattern, client-side validation using DOCUMENT_VALIDATION_RULES, selected file display with Remove button, Upload button disabled until both type and file are chosen, base64 conversion via FileReader, uploadDocumentAction with success/error toast handling, form reset on close
- Updated DocumentsSection: added entityId/entityType props, Upload button (outline sm) in header flex row, uploadModalOpen state, UploadDocumentModal rendered with router.refresh() as onUploadSuccess callback
- Updated page.tsx: passes entityId={shipmentId} to DocumentsSection

## Task Commits

Each task was committed atomically:

1. **Task 1: Create UploadDocumentModal component** - `34a86b9c` (feat)
2. **Task 2: Add Upload button to DocumentsSection and wire modal** - `4bdc4a17` (feat)

**Plan metadata:** (docs commit below)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/upload-document-modal.tsx` - Created (487 lines): full upload flow with type selector, drag-and-drop, version warning, base64 upload
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/documents-section.tsx` - Added entityId/entityType props, Upload button, modal state and render
- `apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx` - Passes entityId={shipmentId} to DocumentsSection

## Decisions Made
- selectedType typed as `DocumentType | ''` (union with empty string) to satisfy strict `z.enum(DOCUMENT_TYPES)` parameter in server actions without unsafe `any` casts
- Upload button always visible in the header row regardless of section open/collapsed state — reduces friction for adding documents
- entityType defaults to 'hbl' in DocumentsSectionProps so existing callers need only pass entityId

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing TypeScript errors in unrelated files (admin account-applications, upgrade-to-shipper) — out of scope, not touched.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Phase 16 plan 02 is complete — HBL detail page has full document upload flow
- DocumentsSection is now reusable for container detail pages: pass `entityType="container"` and the container's `entityId`

---
*Phase: 16-hbl-detail-integration*
*Completed: 2026-03-11*
