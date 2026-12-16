---
phase: 02-shipment-detail
plan: "02"
subsystem: shipment-detail
tags: [shipment, audit-log, eta-history, containers, read-only, pagination]
dependency_graph:
  requires: ["02-01"]
  provides: [container-display, audit-log-tab, eta-history-tab]
  affects: [shipment-detail-page]
tech_stack:
  added: []
  patterns: [server-action-pagination, load-more-client-state, collapsible-section]
key_files:
  created:
    - apps/web/app/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-actions.ts
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/container-section.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/audit-log-tab.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/eta-history-tab.tsx
  modified:
    - apps/web/app/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-queries.ts
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-tabs.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx
decisions:
  - "Containers section uses client-side collapsible state (useState) rather than CSS-only accordion — simpler for icon toggle logic"
  - "Audit log fetches one extra row (limit+1) for hasMore detection — avoids separate count query"
  - "ETA history has no pagination (short list) — single fetch on mount"
  - "User name resolution uses secondary accounts query after main data fetch — avoids complex joins"
metrics:
  duration_seconds: 207
  completed_date: "2026-02-28"
  tasks_completed: 3
  files_created: 4
  files_modified: 4
---

# Phase 02 Plan 02: Shipment Detail — Container Display, Audit Log, ETA History Summary

**One-liner:** Collapsible read-only container list in header card, paginated audit log tab with system/template badges, and ETA/ETD history tab replacing Plan 01 placeholders.

## What Was Built

### Task 1 — Server actions and container query

**`shipment-detail-actions.ts`** — New server actions file using `enhanceAction` pattern:

- **`fetchAuditLogAction`**: Paginated (offset/limit 20), newest-first. Fetches `shipment_audit_log` then resolves `changed_by` UUIDs to names via a secondary `accounts` query. Returns `{ entries: AuditLogEntry[], hasMore: boolean }`.
- **`fetchEtaHistoryAction`**: Full history (no pagination), newest-first. Same name resolution pattern. Returns `EtaHistoryEntry[]`.

**`shipment-detail-queries.ts`** — Added `getShipmentContainers(shipmentId, accountId)` returning `ContainerItem[]` ordered by `created_at ASC`.

Shared types defined: `AuditLogEntry`, `EtaHistoryEntry`, `ContainerItem`.

### Task 2 — Container section

**`container-section.tsx`** — Client component (needs `useState` for open/close):
- Collapsible trigger: "Containers (N)" with ChevronDown/ChevronUp icon
- Expanded: read-only list showing `container_number` (mono bold), `container_type` badge, `seal_number` (muted)
- Empty state: "No containers added yet."
- No mutation controls

**`shipment-detail-header.tsx`** updated to accept `containers: ContainerItem[]` prop and render `ContainerSection` at the bottom of the card.

**`page.tsx`** updated to fetch containers in parallel with shipment detail via `Promise.all`.

### Task 3 — Audit log and ETA history tabs

**`audit-log-tab.tsx`** — Client component:
- Fetches on mount, shows spinner, empty state, or table
- Columns: Date, User (+ System/Template badge), Field Changed (humanized), Old Value, New Value, Reason
- Load-more button appends next 20 entries when `hasMore` is true
- `data-test="audit-log-tab"` and `data-test="load-more-audit"` attributes

**`eta-history-tab.tsx`** — Client component:
- Fetches on mount, shows spinner, empty state, or table
- Columns: Date Changed, Field (ETD/ETA uppercase), Previous Value (with "Initial" badge when `is_initial=true`), New Value, Changed By, Source
- `data-test="eta-history-tab"` attribute

**`shipment-detail-tabs.tsx`** — Replaced placeholder `<div>` content with `<AuditLogTab>` and `<EtaHistoryTab>` with `shipmentId` and `accountId` props.

## Deviations from Plan

None — plan executed exactly as written.

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| 1 | `3dad2ddc` | feat(02-02): add audit log, ETA history server actions and container query |
| 2 | `7c2f1e60` | feat(02-02): add read-only container section wired into shipment detail header |
| 3 | `9fb6f818` | feat(02-02): build audit log and ETA history tabs, replace placeholders |

## Self-Check: PASSED

Files verified to exist:
- `apps/web/app/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-actions.ts` — FOUND
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/container-section.tsx` — FOUND
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/audit-log-tab.tsx` — FOUND
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/eta-history-tab.tsx` — FOUND

Commits verified:
- `3dad2ddc` — FOUND
- `7c2f1e60` — FOUND
- `9fb6f818` — FOUND

Type check: zero errors in new/modified files (`audit-log-tab`, `eta-history-tab`, `container-section`, `shipment-detail-actions`, `shipment-detail-queries`).
