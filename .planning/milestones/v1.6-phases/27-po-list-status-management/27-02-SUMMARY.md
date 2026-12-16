---
phase: 27-po-list-status-management
plan: 02
subsystem: purchase-orders
tags: [ui-components, status-management, line-items, audit-trail, detail-page]
dependency_graph:
  requires: [27-01 po_audit_log table, updatePoStatusAction, getPoAuditLog, VALID_STATUS_TRANSITIONS]
  provides: [PoStatusDropdown, PoStatusConfirmDialog, PoLineItemsSection, PoAuditTrail, updated po-detail-client]
  affects: [po-detail-client.tsx, purchase-orders/[id]/page.tsx]
tech_stack:
  added: []
  patterns: [DropdownMenu wrapping existing badge, AlertDialog with useTransition, collapsible sections via useState<Set>, grouped Map iteration for section grouping, Intl.NumberFormat for AUD currency]
key_files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_components/po-status-dropdown.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-status-confirm-dialog.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-line-items-section.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-audit-trail.tsx
  modified:
    - apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx
    - apps/web/app/home/[account]/purchase-orders/[id]/page.tsx
decisions:
  - "PoTransitionStatus narrowed type ('active' | 'shipped' | 'closed') used in dropdown and confirm dialog to satisfy updatePoStatusAction schema constraint — avoids casting"
  - "All sections expanded by default using Set initialised with all section names at render time"
  - "PoAuditTrail collapsed by default (useState(false)) per UI-SPEC — user must open to view history"
metrics:
  duration: "~4 minutes"
  completed_date: "2026-03-30"
  tasks_completed: 2
  files_created: 4
  files_modified: 2
---

# Phase 27 Plan 02: PO Detail Page Enhancements Summary

## One-liner

PoStatusDropdown with AlertDialog confirmation, PoLineItemsSection with collapsible grouped tables, and PoAuditTrail with date/user/change columns wired into detail page via parallel server-side fetch.

## What Was Built

### Task 1: Four new UI components

**po-status-dropdown.tsx (`PoStatusDropdown`):**
- Wraps existing `PoStatusBadge` as a `DropdownMenuTrigger`
- Gates valid options via `VALID_STATUS_TRANSITIONS[currentStatus]`
- Returns plain `PoStatusBadge` (no dropdown) for closed POs or statuses with no valid transitions
- Maintains optimistic local status state (`currentStatus`) updated on success via `onSuccess` callback
- Opens `PoStatusConfirmDialog` via `pendingStatus` state

**po-status-confirm-dialog.tsx (`PoStatusConfirmDialog`):**
- Uses `AlertDialog` with `useTransition` for pending state
- Both buttons disabled during transition; spinner shown on confirm button
- Calls `updatePoStatusAction` with `{ purchaseOrderId, accountId, newStatus }`
- `toast.success` on success, `toast.error` on failure
- Uses narrowed `PoTransitionStatus = 'active' | 'shipped' | 'closed'` type for type safety

**po-line-items-section.tsx (`PoLineItemsSection`):**
- Groups `PoLineItemForReview[]` by `section` field (null/empty → "Other")
- Each section independently collapsible via `useState<Set<string>>` (all expanded by default)
- Section header: chevron + name + item count + AUD total (Intl.NumberFormat en-AU, 2dp)
- Section table: 7 columns with proper widths matching UI-SPEC
- Section total row at bottom of each table (`bg-muted/20`)
- Empty state when no line items at all

**po-audit-trail.tsx (`PoAuditTrail`):**
- Collapsed by default (`useState(false)`)
- Header: chevron + "Change History" label + `Badge variant="secondary"` count
- Table with Date (en-AU 24h format), User (name → email → "System"), Change (human-readable), Source (system badge)
- Status changes rendered as "Status: {Old} → {New}" using title case
- Empty state ("No changes recorded yet.") shown when expanded with 0 entries

### Task 2: Detail page wiring

**po-detail-client.tsx:**
- Added `lineItems: PoLineItemForReview[]` and `auditLog: PoAuditLogEntry[]` to `PoDetailClientProps`
- Status cell replaced with `PoStatusDropdown` (was read-only `PoStatusBadge`)
- Removed `PoStatusBadge` from imports (only `PoTypeBadge` remains from that file)
- Layout order: [Summary Card] → [Linked Shipments] → [Line Items] → [Audit Trail] — all `gap-6`

**[id]/page.tsx:**
- Added `getPoAuditLog` to imports
- Destructured `lineItems` from `getPurchaseOrderForReview` result (was unused before)
- Parallel `Promise.all` now fetches 3 resources: `[{ po, lineItems }, linkedShipments, auditLog]`
- Passes all new props to `PoDetailClient`

## Decisions Made

| Decision | Rationale |
|----------|-----------|
| `PoTransitionStatus` narrowed type | `updatePoStatusAction` schema excludes 'draft'; narrowing avoids unsafe cast and satisfies TypeScript |
| All sections expanded by default | Better first-time UX — users see items immediately without extra clicks |
| Collapsed audit trail by default | Audit trail is secondary information; collapsed by default reduces visual noise per UI-SPEC |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed TypeScript type mismatch on PoStatus vs PoTransitionStatus**
- **Found during:** Task 2 typecheck
- **Issue:** `updatePoStatusAction` schema type `'active' | 'shipped' | 'closed'` is incompatible with the broader `PoStatus = 'draft' | 'active' | 'shipped' | 'closed'` passed from dropdown
- **Fix:** Introduced `PoTransitionStatus = 'active' | 'shipped' | 'closed'` in both `po-status-dropdown.tsx` and `po-status-confirm-dialog.tsx`; updated `pendingStatus` state and `validNextStatuses` cast accordingly
- **Files modified:** `po-status-dropdown.tsx`, `po-status-confirm-dialog.tsx`
- **Commit:** `2013d42b`

## Known Stubs

None — all four components wire to real data (line items from DB, audit log from DB via `getPoAuditLog`). Components will show empty states when data is absent (no PO items or no audit entries).

## Self-Check: PASSED

- `po-status-dropdown.tsx` exists and contains `export function PoStatusDropdown` — FOUND
- `po-status-confirm-dialog.tsx` exists and contains `export function PoStatusConfirmDialog` — FOUND
- `po-line-items-section.tsx` exists and contains `export function PoLineItemsSection` — FOUND
- `po-audit-trail.tsx` exists and contains `export function PoAuditTrail` — FOUND
- Task 1 commit `3b393e02` — FOUND
- Task 2 commit `2013d42b` — FOUND
- All acceptance criteria verified via grep — PASSED
