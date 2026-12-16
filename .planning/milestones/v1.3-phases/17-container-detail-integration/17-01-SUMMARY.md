---
phase: 17-container-detail-integration
plan: "01"
subsystem: container-ui
tags: [documents, container, read-only, canUpload]
dependency_graph:
  requires: [16-02]
  provides: [container-document-sections]
  affects: [container-detail-page]
tech_stack:
  added: []
  patterns: [canUpload-prop-gate, two-section-document-display]
key_files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/documents-section.tsx
    - apps/web/app/home/[account]/shipments/container/[containerId]/_components/container-detail.tsx
    - apps/web/app/home/[account]/shipments/container/[containerId]/page.tsx
decisions:
  - canUpload prop defaults to true so existing DocumentsSection callers (HBL detail) require no changes
  - page.tsx passes empty arrays for container/hbl documents as placeholder; Plan 17-02 will add real fetching
  - Parent HBL link rendered as small text label above DocumentsSection rather than overriding section title
metrics:
  duration: 6
  completed_date: "2026-03-11"
  tasks_completed: 2
  files_modified: 3
---

# Phase 17 Plan 01: Container Document Sections Summary

**One-liner:** Added `canUpload` boolean prop to DocumentsSection for read-only mode; ContainerDetail renders two independent document sections (container uploadable, parent HBL read-only with link) between milestone stepper and ETA history.

## What Was Built

Two targeted changes that enable container detail pages to show both container-specific documents and parent HBL documents in a unified, consistent UI:

1. **DocumentsSection canUpload prop** — `canUpload?: boolean` (default `true`) added to `DocumentsSectionProps`. When `false`, the Upload button and `UploadDocumentModal` are conditionally excluded from the render tree. All existing callers (HBL detail page) receive `canUpload=true` by default with no changes required.

2. **ContainerDetail document sections** — Two `DocumentsSection` instances inserted between the milestone stepper and ETA Change History:
   - Container Documents: `entityType="container"`, `canUpload={true}` — standard upload-enabled section
   - Parent HBL Documents: `entityType="hbl"`, `canUpload={false}` — read-only section preceded by a small label showing the HBL number as a clickable link back to the HBL detail page

3. **page.tsx placeholder props** — `containerDocuments={[]}` and `hblDocuments={[]}` passed as empty arrays; Plan 17-02 will wire real document fetching.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Incorrect import path in plan spec**
- **Found during:** Task 2 TypeScript verification
- **Issue:** Plan specified `../../../../[shipmentId]/_components/documents-section` but correct relative path from `container/[containerId]/_components/` is `../../../[shipmentId]/_components/`
- **Fix:** Corrected to `../../../[shipmentId]/_components/documents-section` (3 levels up, not 4)
- **Files modified:** `container-detail.tsx`
- **Commit:** 8ab7ab77

## Self-Check: PASSED

Files exist:
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/documents-section.tsx` — FOUND
- `apps/web/app/home/[account]/shipments/container/[containerId]/_components/container-detail.tsx` — FOUND
- `apps/web/app/home/[account]/shipments/container/[containerId]/page.tsx` — FOUND

Commits:
- 866f5e7a: feat(17-01): add canUpload prop to DocumentsSection — FOUND
- 8ab7ab77: feat(17-01): add document sections to ContainerDetail — FOUND
