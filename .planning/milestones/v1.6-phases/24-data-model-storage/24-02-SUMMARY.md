---
phase: 24-data-model-storage
plan: "02"
subsystem: frontend
tags: [purchase-orders, list-page, upload-dialog, server-action, navigation, ui]
dependency_graph:
  requires: [purchase_orders table (24-01), purchase_order_line_items table (24-01), po-documents storage bucket (24-01), can_manage_purchase_orders() (24-01)]
  provides: [/home/[account]/purchase-orders route, Purchase Orders sidebar nav, PoUploadDialog, createDraftPurchaseOrder server action]
  affects: [Phase 25 AI extraction (uploads land in po-documents), Phase 27 PO detail page (list table links)]
tech_stack:
  added: []
  patterns: [enhanceAction server action with Zod schema, server component + client wrapper pattern, drag-and-drop file upload to Supabase Storage, any-cast for pre-migration type safety]
key_files:
  created:
    - apps/web/app/home/[account]/purchase-orders/page.tsx
    - apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts
    - apps/web/app/home/[account]/purchase-orders/_components/po-status-badge.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-table.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx
  modified:
    - apps/web/config/team-account-navigation.config.tsx
decisions:
  - any-cast in po-queries.ts and po-actions.ts with explicit comments — purchase_orders types not in generated Database type until migration applied; will be removed post-typegen
  - DRAFT-{timestamp} placeholder po_number — Phase 25 AI extraction replaces with actual LOV number
  - Upload flow is client-side storage upload then server action insert — keeps file upload out of server action payload
metrics:
  duration: "4 minutes"
  completed: "2026-03-28"
  tasks_completed: 3
  tasks_total: 3
  files_created: 9
  files_modified: 1
requirements_satisfied: [DATA-03, DATA-04]
---

# Phase 24 Plan 02: PO List Page and Upload Dialog Summary

PO list page at `/home/[account]/purchase-orders` with sidebar navigation, 7-column table, empty state, drag-and-drop upload dialog, and `createDraftPurchaseOrder` server action that stores Excel files in the `po-documents` Supabase Storage bucket.

## Objective

Build the user-facing PO list page with upload flow for DATA-03 (upload) and DATA-04 (list view).

## Completed Tasks

### Task 1: Add sidebar nav, create PO list page, queries, and table components

**Commit:** `12dfa616`

Added `ClipboardList` icon import and Purchase Orders nav entry to `team-account-navigation.config.tsx` before Shipments. Created the full route at `/home/[account]/purchase-orders` with:

- `page.tsx` — server component that fetches account, membership role, and PO list in parallel
- `po-schemas.ts` — `UploadPurchaseOrderSchema` and `PurchaseOrderListItem` type
- `po-queries.ts` — `getPurchaseOrders` with nested line item count
- `po-table.tsx` — 7-column table (PO#, Store, Country, PO Type, Status, Line Items, Upload Date)
- `po-status-badge.tsx` — `PoStatusBadge` and `PoTypeBadge` with UI-SPEC colors
- `po-empty-state.tsx` — centered empty state with FileSpreadsheet icon and Upload CTA
- `po-list-client.tsx` — client wrapper controlling upload dialog open/close state

### Task 2: Create upload dialog with file drop zone and server action

**Commit:** `5588533f`

- `po-upload-dialog.tsx` — Dialog with drag-and-drop drop zone, file validation (.xlsx/.xls, 10MB limit), error alerts, and upload flow
- `po-actions.ts` — `createDraftPurchaseOrder` server action using `enhanceAction` + Zod schema

Upload flow: client uploads file to `po-documents` bucket at `{accountId}/purchase-orders/{uuid}/{timestamp}_{filename}`, then calls server action to insert Draft PO record.

### Task 3: Verify PO list page and upload flow

**Status:** APPROVED

User ran migrations with updated schema (column rename `updated_at` -> `last_modified`, commit `3d2df903`), applied via `supabase db push`, generated types, and approved the checkpoint. The PO list page, sidebar nav, upload dialog, and file validation all function as specified.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Type Safety] Pre-migration `any` cast on Supabase client**
- **Found during:** Task 1 (typecheck)
- **Issue:** TypeScript types for `purchase_orders` table do not exist until the migration is applied and `pnpm supabase:web:typegen` is run
- **Fix:** Used `as any` cast on the Supabase client in `po-queries.ts` and `po-actions.ts` with explanatory comments. All return types are explicitly annotated.
- **Files modified:** `_lib/server/po-queries.ts`, `_lib/server/po-actions.ts`
- **Commit:** included in respective task commits
- **Resolution:** Will be removed when `pnpm supabase:web:typegen` is run post-migration (Task 3 checkpoint)

## Known Stubs

None — the page renders real data from the database. Draft POs use `DRAFT-{timestamp}` as a placeholder `po_number` which is intentional and documented in decisions above (Phase 25 AI extraction replaces it).

## Self-Check

- [x] `apps/web/app/home/[account]/purchase-orders/page.tsx` — created
- [x] `apps/web/app/home/[account]/purchase-orders/_components/po-table.tsx` — created
- [x] `apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx` — created
- [x] `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts` — created
- [x] `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts` — created
- [x] `apps/web/config/team-account-navigation.config.tsx` — modified (ClipboardList + Purchase Orders entry)
- [x] Commit `12dfa616` — Task 1
- [x] Commit `5588533f` — Task 2
- [x] Task 3 checkpoint — approved by user

## Self-Check: PASSED
