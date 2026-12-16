---
phase: 27-po-list-status-management
plan: 01
subsystem: purchase-orders
tags: [database, migration, server-actions, audit-log, status-management]
dependency_graph:
  requires: [Phase 24 purchase_orders table, Phase 26 po_shipment_links, 71-purchase-orders-permissions.sql]
  provides: [po_audit_log table, updatePoStatusAction, getPoAuditLog, VALID_STATUS_TRANSITIONS]
  affects: [po-schemas.ts, po-actions.ts, po-queries.ts]
tech_stack:
  added: [po_change_source enum, po_audit_log table]
  patterns: [enhanceAction with transition validation, append-only audit log, RLS via can_view/can_manage_purchase_orders]
key_files:
  created:
    - apps/web/supabase/migrations/20260330045153_create_po_audit_log.sql
  modified:
    - apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts
decisions:
  - "Audit log is append-only — grant select, insert only (no update, no delete) matching shipment_audit_log precedent"
  - "Audit log failure is non-fatal — status update succeeds even if audit insert fails (logged via console.error)"
  - "po_change_source enum has 2 values (user, system) — simpler than shipment's 3-value enum since POs have no template import source"
  - "any-cast on getSupabaseServerClient() in getPoAuditLog — consistent with existing po-queries.ts pattern pre-typegen"
metrics:
  duration: "~10 minutes"
  completed_date: "2026-03-30"
  tasks_completed: 2
  files_created: 1
  files_modified: 3
---

# Phase 27 Plan 01: PO Audit Log Migration and Status Transition Backend Summary

## One-liner

po_audit_log table with append-only RLS plus updatePoStatusAction with VALID_STATUS_TRANSITIONS map and getPoAuditLog query with user name enrichment.

## What Was Built

### Task 1: po_audit_log Migration

Created `/apps/web/supabase/migrations/20260330045153_create_po_audit_log.sql` containing:

- `po_change_source` enum with values `'user'` and `'system'`
- `po_audit_log` table mirroring the `shipment_audit_log` pattern (id, account_id, purchase_order_id, field_name, old_value, new_value, changed_by, change_source, created_at)
- RLS enabled with `can_view_purchase_orders` (SELECT) and `can_manage_purchase_orders` (INSERT) policies
- Append-only grant: `select, insert` only — no update or delete
- Indexes on `purchase_order_id` and `account_id`

**User action required:** Run `pnpm --filter web supabase db push` then `pnpm supabase:web:typegen` to apply.

### Task 2: Schemas, Action, and Query

**po-schemas.ts additions:**
- `VALID_STATUS_TRANSITIONS` — const map enforcing `draft→[active]`, `active→[shipped, closed]`, `shipped→[closed]`, `closed→[]`
- `UpdatePoStatusSchema` — Zod schema accepting `purchaseOrderId`, `accountId`, `newStatus` (active | shipped | closed)
- `PoAuditLogEntry` — type with user display fields (`changed_by_name`, `changed_by_email`)

**po-actions.ts additions:**
- `updatePoStatusAction` — uses `enhanceAction` with server-side transition validation: fetches current status, checks `VALID_STATUS_TRANSITIONS`, updates `purchase_orders`, writes to `po_audit_log`, revalidates path

**po-queries.ts additions:**
- `getPoAuditLog` — fetches audit entries for a PO, then batch-fetches user names from `accounts` table for all unique `changed_by` UUIDs. Returns enriched `PoAuditLogEntry[]` ordered by `created_at DESC`

## Decisions Made

| Decision | Rationale |
|----------|-----------|
| Append-only audit log (select + insert only) | Audit integrity — log entries must be immutable; matches shipment_audit_log precedent |
| Non-fatal audit insert | Status update must succeed even if audit write fails; logged via console.error for ops visibility |
| 2-value po_change_source enum | POs don't have an import/template source like shipments; simpler is better |
| any-cast pre-typegen | po_audit_log not yet in generated types; consistent with all existing po-queries.ts casts |

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

None — no stubs. The `getPoAuditLog` function will return an empty array until `po_audit_log` entries exist (which requires the migration to be applied and `updatePoStatusAction` to be called).

## Self-Check: PASSED

- Migration file exists: `apps/web/supabase/migrations/20260330045153_create_po_audit_log.sql` — FOUND
- Task 1 commit `3352613e` — FOUND
- Task 2 commit `aafa4de0` — FOUND
- All exports verified via grep (16 matches across 3 files)
