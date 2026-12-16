---
phase: 16-hbl-detail-integration
plan: 01
subsystem: ui
tags: [react, typescript, supabase, documents, shipments]

# Dependency graph
requires:
  - phase: 15-upload-version-control-logic
    provides: downloadDocumentAction, getDocumentsByEntity, DOCUMENT_TYPE_LABELS, document-validation constants
  - phase: 14-document-schema-storage
    provides: shipment_documents table, RLS policies, storage bucket

provides:
  - DocumentsSection client component (collapsible, accordion by type, version history)
  - HBL detail page fetches and displays all HBL documents with download support

affects:
  - container detail page (same pattern for container-scoped documents)
  - any phase adding document upload UI to HBL detail page

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Collapsible section follows container-section.tsx pattern (useState + max-h-* CSS transition)
    - Document grouping by type key (with 'other' disambiguated by custom_type_label)
    - Non-fatal document fetch: empty array default on query error so page always renders

key-files:
  created:
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/documents-section.tsx
  modified:
    - apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx

key-decisions:
  - "Documents fetch is non-fatal — default to empty array on error so HBL detail page still renders"
  - "Count badge in header shows active-only count (documents.filter status=active) not total including superseded"
  - "useTransition used for download pending state to keep UI responsive during server action"

patterns-established:
  - "DocumentRow type defined inline in component file and exported for page.tsx prop typing"
  - "Download handler: call server action, open signedUrl in new tab, toast.error on failure"

requirements-completed: [HBLI-01, HBLI-02, HBLI-03, HBLI-04]

# Metrics
duration: 3min
completed: 2026-03-11
---

# Phase 16 Plan 01: HBL Detail Integration Summary

**Read-only DocumentsSection with collapsible accordion per document type, version badges, file metadata, and signed-URL download wired into the HBL detail page**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-11T01:08:26Z
- **Completed:** 2026-03-11T01:11:10Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Created DocumentsSection client component: collapsible outer section (collapsed by default), documents grouped by type with active version as primary row (version badge, filename, size, date, download button), expandable superseded version history with opacity-60 muting, empty state
- Fixed import path during Task 2: `../../_lib/server/document-queries` → `../_lib/server/document-queries` (page is one level deeper than assumed)
- HBL detail page now fetches documents in parallel with shipment and container data, renders DocumentsSection below ShipmentDetailTabs

## Task Commits

Each task was committed atomically:

1. **Task 1: Create DocumentsSection client component** - `615b2081` (feat)
2. **Task 2: Wire DocumentsSection into HBL detail page** - `a18664be` (feat)

**Plan metadata:** (docs commit below)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/documents-section.tsx` - Collapsible documents section with accordion per document type and version history (369 lines)
- `apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx` - Added document fetch to Promise.all and DocumentsSection render below tabs

## Decisions Made
- Documents fetch is non-fatal — default to empty array on error so HBL detail page always renders
- Header count badge shows active-only document count
- useTransition wraps download state updates to avoid React 19 batching issues

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Corrected import path for document-queries module**
- **Found during:** Task 2 (Wire DocumentsSection into HBL detail page)
- **Issue:** Plan specified `../../_lib/server/document-queries` but the page is at `shipments/[shipmentId]/page.tsx` — one `..` goes to `shipments/`, not back two levels. Correct path is `../_lib/server/document-queries`
- **Fix:** Changed import path to `../  _lib/server/document-queries`
- **Files modified:** apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx
- **Verification:** `tsc --noEmit` shows no errors in the affected files
- **Committed in:** a18664be (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking - wrong import path)
**Impact on plan:** Minor path correction, no scope change.

## Issues Encountered
- Pre-existing TypeScript errors in unrelated files (vendor-onboarding, pricing, admin applications) — out of scope, not touched.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- DocumentsSection is display-only; upload UI (document upload form/button on HBL detail) can now be added on top
- Container detail page can use the same DocumentsSection component with `entity_type='container'` and `entity_id=containerId`

---
*Phase: 16-hbl-detail-integration*
*Completed: 2026-03-11*
