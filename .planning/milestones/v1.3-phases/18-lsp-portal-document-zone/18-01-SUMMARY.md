---
phase: 18-lsp-portal-document-zone
plan: "01"
subsystem: shipments
tags: [lsp, documents, upload, server-actions, client-component]
dependency_graph:
  requires:
    - "Phase 15: UploadDocumentModal and uploadDocumentAction"
    - "Phase 16: upload-document-modal.tsx component"
  provides:
    - fetchLspHblsAction — fetches account-scoped HBLs for entity selector
    - fetchLspContainersAction — fetches containers for a selected HBL
    - LspDocumentUploadZone — two-step entity selector with upload modal
  affects:
    - shipment-dashboard.tsx (integration target for plan 18-02)
tech_stack:
  added: []
  patterns:
    - enhanceAction with auth:true and Zod schema validation
    - useTransition for async server action calls from client components
    - Two-step cascading dropdown (HBL -> container)
key_files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/server/lsp-entity-queries.ts
    - apps/web/app/home/[account]/shipments/_components/lsp-document-upload-zone.tsx
  modified: []
decisions:
  - "RLS on shipments and shipment_containers handles account scoping — no manual authorization needed in queries"
  - "UploadDocumentModal rendered conditionally (only when canUpload) to avoid modal mounting with undefined entityId"
  - "showContainerDropdown shows the container dropdown only when HBL selected AND (loading OR containers exist) — hides dropdown for HBLs with no containers rather than showing a disabled empty select"
  - "accountSlug prop accepted but unused in this component (prefixed with _ to suppress unused-var) — kept in interface for future use"
metrics:
  duration: 2 min
  completed_date: "2026-03-11"
  tasks_completed: 2
  files_created: 2
  files_modified: 0
---

# Phase 18 Plan 01: LSP Entity Queries and Document Upload Zone Summary

**One-liner:** Two-step LSP document upload zone with HBL/container cascading dropdowns and UploadDocumentModal integration via dedicated server actions.

## What Was Built

### Task 1: LSP Entity Query Server Actions

**File:** `apps/web/app/home/[account]/shipments/_lib/server/lsp-entity-queries.ts`

Two `enhanceAction`-wrapped server actions:

- **fetchLspHblsAction** — fetches all shipments for an account (`account_id` eq, ordered by `created_at` DESC), maps to `{ id, label }` where label = `"${shipment_number ?? 'N/A'} (${po_number})"`. Used to populate the HBL dropdown on component mount.

- **fetchLspContainersAction** — fetches containers for a specific shipment (`account_id` + `shipment_id` eq, ordered by `container_number`), maps to `{ id, label }` where label = `"${container_number}${container_type ? ' (type)' : ''}"`. Used to populate the container dropdown after HBL selection.

Both rely on RLS for account scoping — no manual authorization checks needed.

### Task 2: LspDocumentUploadZone Component

**File:** `apps/web/app/home/[account]/shipments/_components/lsp-document-upload-zone.tsx`

Client component with:
- Dashed-border Card matching the template upload card pattern from `shipment-dashboard.tsx`
- HBL dropdown populated via `fetchLspHblsAction` on mount using `useTransition`
- Container dropdown conditionally rendered (only after HBL selected + containers exist or loading)
- Container populated via `fetchLspContainersAction` when HBL changes
- Derived entity: `selectedContainerId ?? selectedHblId` — container takes precedence
- "Upload Document" button enabled when any entity is selected
- `UploadDocumentModal` opened with correct `entityId` and `entityType`
- `onUploadSuccess` callback shows `toast.success('Document uploaded successfully')` and stays on dashboard
- Empty state message when no HBLs found

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check

Verified:
- `apps/web/app/home/[account]/shipments/_lib/server/lsp-entity-queries.ts` — exists
- `apps/web/app/home/[account]/shipments/_components/lsp-document-upload-zone.tsx` — exists
- Commit `8fcaf7de` — feat(18-01): create LSP entity query server actions
- Commit `0fc7ea6b` — feat(18-01): create LspDocumentUploadZone client component
- TypeScript compilation: no errors for either file

## Self-Check: PASSED
