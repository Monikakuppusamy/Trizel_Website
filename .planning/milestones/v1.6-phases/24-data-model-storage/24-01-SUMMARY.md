---
phase: 24-data-model-storage
plan: "01"
subsystem: database
tags: [schema, rls, storage, purchase-orders, permissions]
dependency_graph:
  requires: [accounts table, app_permissions enum, trigger_set_timestamps, trigger_set_user_tracking, kit.get_storage_path_account_id]
  provides: [purchase_orders table, purchase_order_line_items table, can_view_purchase_orders(), can_manage_purchase_orders(), po-documents storage bucket]
  affects: [Phase 25 AI extraction, Phase 26 PO-shipment linkage, Phase 27 status management, Phase 28 PO list/detail UI]
tech_stack:
  added: [po_status enum, po_type enum, purchase_orders.view permission, purchase_orders.manage permission]
  patterns: [RLS with security definer helpers, account_id path isolation in storage, trigger_set_timestamps + trigger_set_user_tracking]
key_files:
  created:
    - apps/web/supabase/schemas/70-purchase-orders-core.sql
    - apps/web/supabase/schemas/71-purchase-orders-permissions.sql
    - apps/web/supabase/schemas/72-purchase-orders-rls.sql
    - apps/web/supabase/schemas/73-po-documents-storage.sql
  modified: []
decisions:
  - "Used updated_at (not last_modified) for PO tables — trigger_set_timestamps targets updated_at, confirmed from 02-config.sql"
  - "Denormalized account_id on purchase_order_line_items for direct RLS without JOIN — same pattern used in existing tables"
  - "Storage DELETE policy uses is_account_owner() not is_super_admin() — more appropriate for PO documents vs shipment documents"
metrics:
  duration: "101 seconds"
  completed: "2026-03-28"
  tasks: 2
  files: 4
requirements: [DATA-01, DATA-02, DATA-03]
---

# Phase 24 Plan 01: PO Data Model & Storage Summary

**One-liner:** PostgreSQL schema for purchase orders — two tables with enums, account-scoped RLS via helper functions, and a private 10MB Excel-only storage bucket with path-based multi-tenant isolation.

## What Was Built

Four SQL schema files (70–73) establishing the PO data foundation for the v1.6 PO Intake Module:

**`70-purchase-orders-core.sql`**
- `po_status` enum: `draft`, `active`, `shipped`, `closed` (D-15 — all values upfront)
- `po_type` enum: `ex_china`, `local_pick` (D-16)
- `purchase_orders` table: po_number, revision, store_name, store_number, country, po_type, status, raw_file_url, raw_file_name — scoped to account_id
- `purchase_order_line_items` table: lovisa_item_no, supplier_item_no, description, qty, pick_warehouse, supplier, price_per_unit, total_price, section (free text varchar per D-17)
- Unique constraint on `(account_id, po_number, revision)` per D-18
- 5 indexes + 4 triggers (timestamps and user_tracking per existing codebase pattern)

**`71-purchase-orders-permissions.sql`**
- `purchase_orders.view` and `purchase_orders.manage` added to `app_permissions` enum
- `can_view_purchase_orders(uuid)` SECURITY DEFINER helper — checks view OR manage OR owner
- `can_manage_purchase_orders(uuid)` SECURITY DEFINER helper — checks manage OR owner

**`72-purchase-orders-rls.sql`**
- RLS enabled on both tables
- revoke/grant pattern for authenticated and service_role
- 8 policies total (4 per table): select uses `can_view_purchase_orders`, insert/update use `can_manage_purchase_orders`, delete restricted to account owner

**`73-po-documents-storage.sql`**
- `po-documents` private bucket: 10MB limit, accepts `.xlsx` and `.xls` MIME types only
- 4 storage RLS policies using `kit.get_storage_path_account_id()` for account_id path isolation
- Path format: `{account_id}/purchase-orders/{po_id}/{timestamp}_{filename}`

## Commits

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | PO core schema with enums and tables | 90cf475b | apps/web/supabase/schemas/70-purchase-orders-core.sql |
| 2 | PO permissions, RLS policies, and storage bucket | f3c22209 | apps/web/supabase/schemas/71-purchase-orders-permissions.sql, 72-purchase-orders-rls.sql, 73-po-documents-storage.sql |

## Deviations from Plan

None — plan executed exactly as written.

The plan noted to confirm `trigger_set_timestamps` targets `updated_at` not `last_modified`. Verified from `02-config.sql`: the function sets `new.updated_at = now()`. Schema uses `updated_at` which is correct.

## Known Stubs

None. These are pure schema files — no UI stubs or placeholder data.

## Self-Check: PASSED

- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/supabase/schemas/70-purchase-orders-core.sql` — exists, 2 tables, 2 enums, 5 indexes, 4 triggers, no RLS
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/supabase/schemas/71-purchase-orders-permissions.sql` — exists, 2 permission values, 2 helper functions
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/supabase/schemas/72-purchase-orders-rls.sql` — exists, RLS enabled on 2 tables, 8 policies, revoke/grant
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/supabase/schemas/73-po-documents-storage.sql` — exists, po-documents bucket, 10MB, xlsx/xls, 4 policies
- Commits 90cf475b and f3c22209 verified in git log
