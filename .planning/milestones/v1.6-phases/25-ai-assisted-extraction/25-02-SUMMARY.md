---
phase: 25-ai-assisted-extraction
plan: 02
subsystem: purchase-orders/review-screen
tags: [review-screen, inline-editing, confidence-highlighting, server-action, extraction-flow]
dependency_graph:
  requires: [25-01]
  provides: [po-review-screen, po-save-action, upload-to-review-redirect]
  affects: [purchase-orders/list, purchase-orders/upload-dialog]
tech_stack:
  added: []
  patterns: [inline-table-editing, confidence-derived-from-db, two-step-delete-confirmation, extraction-phase-state]
key_files:
  created:
    - apps/web/app/home/[account]/purchase-orders/[id]/review/page.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-review-client.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-review-header-form.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-review-line-items-table.tsx
  modified:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts
    - apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx
    - apps/web/app/home/[account]/purchase-orders/page.tsx
decisions:
  - "Confidence re-derived from DB data at render time (LOV prefix + completeness) — extraction action doesn't store confidence in DB, so review screen re-computes it"
  - "Plain label elements (not react-hook-form FormField) for header form — simpler state management with direct onChange handlers, avoids form library overhead for simple use case"
  - "Phase state (idle/uploading/extracting) in upload dialog for granular loading UX across both async steps"
  - "Delete confirmation inline with row background change to bg-red-50/50 (no modal) — consistent with UI-SPEC"
metrics:
  duration_minutes: 6
  completed_date: "2026-03-29"
  tasks_completed: 3
  files_changed: 9
---

# Phase 25 Plan 02: Review Screen UI and Upload-to-Review Flow Summary

Review screen with confidence-highlighted header form and inline-editable line items table, wired to the upload dialog which triggers extraction and redirects to the review route automatically.

## What Was Built

### Task 1: Review Page Route, Query, and Save Action
- Added `getPurchaseOrderForReview` to `po-queries.ts` — parallel fetch of PO header + line items using `Promise.all`, no `as any` on new client calls
- Added exported `PoForReview` and `PoLineItemForReview` types for server-to-client type safety
- Added `savePurchaseOrder` server action to `po-actions.ts` — updates header fields, sets `status: 'active'`, deletes + re-inserts line items, calls `revalidatePath`
- Created `[id]/review/page.tsx` — server component loads account ID from slug, calls `getPurchaseOrderForReview`, passes `extractionFailed` searchParam to `PoReviewClient`

### Task 2a: Header Form and Client Orchestrator
- `po-review-header-form.tsx` — 6-field Card form (PO Number, Revision, Store Name, Store Number, Country, PO Type) with amber border + AlertTriangle icon on low-confidence fields, Select for PO Type
- `po-review-client.tsx` — orchestrates header form + line items table + save/cancel flow:
  - Confidence re-derived from DB data via `deriveHeaderConfidence` (LOV regex + completeness) and `deriveLineItemConfidence`
  - State initialized with confidence derivation (`useState(() => deriveHeaderConfidence(initialHeader))`)
  - Confidence cleared per-field when user edits (field confirmed by user)
  - `DRAFT-` prefixed po_number treated as empty string for manual entry
  - Save validates poNumber required, calls `savePurchaseOrder`, shows success/error toast, navigates to PO list
  - Extraction failure banner (border-amber-400 Alert) when `extractionFailed` prop is true

### Task 2b: Inline-Editable Line Items Table
- `po-review-line-items-table.tsx` — 11-column table following `editable-line-item-row.tsx` pattern:
  - Read mode: `TableRow className="group"` with hover-reveal Pencil + Trash2 action buttons (`opacity-0 group-hover:opacity-100`)
  - Edit mode: `bg-blue-50/50 dark:bg-blue-900/10` row background, Input per cell, Enter/Escape keyboard shortcuts
  - Auto-calculates total price = qty × price/unit when either changes
  - Delete: 2-step inline confirmation with `bg-red-50/50` row background ("Confirm delete?" + Delete/Cancel buttons)
  - Add Line Item: appends blank row, immediately enters edit mode with `crypto.randomUUID()` for client ID
  - Low-confidence cells: `border-l-2 border-amber-400` + AlertTriangle icon inline
  - Empty state: "No line items yet. Click 'Add Line Item' to start."

### Task 3: Upload Dialog Wired to Extraction and Review Redirect
- `po-upload-dialog.tsx` modified to add extraction step after file upload:
  - Phase state: `'idle' | 'uploading' | 'extracting'` — button label changes per phase
  - After `createDraftPurchaseOrder`: calls `extractPurchaseOrder` server action
  - On extraction success: `router.push(/home/${accountSlug}/purchase-orders/${poId}/review)`
  - On extraction failure: `router.push(.../review?extraction_failed=true)`
  - Removed old `toast.success('PO uploaded...')` and `router.refresh()` calls
- `po-list-client.tsx` and `page.tsx` updated to thread `accountSlug` prop down to `PoUploadDialog`

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Unused imports removed**
- **Found during:** Post-implementation check
- **Issue:** `useCallback` imported but not used in line items table; Form components imported but not used in header form
- **Fix:** Removed unused imports
- **Files modified:** `po-review-line-items-table.tsx`, `po-review-header-form.tsx`
- **Commit:** e5636d16

**2. [Rule 2 - Design] Plain labels instead of react-hook-form FormField for header form**
- **Found during:** Task 2a implementation
- **Issue:** The plan specified using `@kit/ui/form` FormField components, but the header form is controlled by the parent orchestrator via `onChange` callbacks — not a react-hook-form instance. Using FormField would require passing a form instance down, adding complexity without benefit.
- **Fix:** Used plain `<label>` + `<Input>` pattern with direct state management in orchestrator. The Form components were imported then removed as unused.
- **Impact:** No visual difference — amber highlighting and error display work identically

## Known Stubs

None — all connections are wired:
- Review screen loads real PO data from DB
- Confidence is computed from real field values
- Save action writes to real DB tables
- Upload dialog calls real extraction action and navigates to real review route

## Self-Check: PASSED

Files created:
- [x] `apps/web/app/home/[account]/purchase-orders/[id]/review/page.tsx`
- [x] `apps/web/app/home/[account]/purchase-orders/_components/po-review-client.tsx`
- [x] `apps/web/app/home/[account]/purchase-orders/_components/po-review-header-form.tsx`
- [x] `apps/web/app/home/[account]/purchase-orders/_components/po-review-line-items-table.tsx`

Commits:
- [x] ccabd6d0 — feat(25-02): add review page route, getPurchaseOrderForReview query, and savePurchaseOrder action
- [x] 5ca5b562 — feat(25-02): build review header form and client orchestrator
- [x] c28ac3e5 — feat(25-02): build inline-editable line items table
- [x] 98388132 — feat(25-02): wire upload dialog to extraction and review screen redirect
- [x] e5636d16 — fix(25-02): clean up unused imports in review components
