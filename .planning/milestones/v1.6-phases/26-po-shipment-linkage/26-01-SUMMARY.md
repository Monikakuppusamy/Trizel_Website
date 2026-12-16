---
phase: 26-po-shipment-linkage
plan: "01"
subsystem: po-shipment-linkage
tags: [database, server-actions, junction-table, rls]
dependency_graph:
  requires: []
  provides: [po_shipment_links-table, PO-search-actions, link-unlink-actions]
  affects: [shipment-creation-flow, po-detail-page]
tech_stack:
  added: []
  patterns: [junction-table-m2n, enhanceAction-server-actions, ilike-autocomplete-search]
key_files:
  created:
    - apps/web/supabase/schemas/74-po-shipment-links.sql
    - apps/web/supabase/migrations/20260330032950_create_po_shipment_links.sql
  modified:
    - apps/web/supabase/schemas/63-shipment-tracking-core.sql
    - apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts
decisions:
  - "Used any-cast for po_shipment_links queries pending typegen — consistent with existing po-queries.ts pattern"
  - "checkDuplicatePo function retained in shipment-mutations.ts as dead code rather than deleted — safe removal for later cleanup"
  - "linkClient uses a fresh getSupabaseServerClient() call in createShipmentAction — consistent with existing pattern in the file"
metrics:
  duration_minutes: 3
  completed_date: "2026-03-30"
  task_count: 2
  file_count: 8
requirements:
  - LINK-03
---

# Phase 26 Plan 01: PO-Shipment Linkage — Database Foundation Summary

**One-liner:** M:N junction table with RLS for PO-shipment links, autocomplete search endpoint, and link/unlink server actions — database foundation for Phase 26 UI.

## What Was Built

### Task 1: Junction Table Schema and Migration

Created `apps/web/supabase/schemas/74-po-shipment-links.sql` — the `po_shipment_links` junction table enabling M:N relationships between purchase orders and shipments per decisions D-01, D-14, D-15.

Table design:
- `id uuid` primary key with `unique` constraint (standard pattern)
- `account_id` FK for RLS scoping
- `purchase_order_id` FK to `purchase_orders(id)` ON DELETE CASCADE
- `shipment_id` FK to `shipments(id)` ON DELETE CASCADE
- `UNIQUE(purchase_order_id, shipment_id)` — prevents duplicate links
- `created_by` + `created_at` for audit

RLS policies follow the existing PO pattern using `can_view_purchase_orders` (select) and `can_manage_purchase_orders` (insert, delete). No update policy — links are created or removed, never modified.

Migration `20260330032950_create_po_shipment_links.sql` includes both the full table DDL and:
```sql
ALTER TABLE public.shipments DROP CONSTRAINT IF EXISTS shipments_account_id_po_number_key;
```

The `unique(account_id, po_number)` line in `63-shipment-tracking-core.sql` was commented out to keep schema in sync with the migration.

### Task 2: Query Functions and Server Actions

**po-schemas.ts additions:**
- `PoSearchResult` type — id, po_number, store_name, country, supplier (first from line items)
- `LinkedShipment` type — link_id, shipment_id, shipment_number, status, eta, container_count
- `SearchPurchaseOrdersSchema` — accountId + query (min 2 chars)
- `LinkShipmentToPoSchema` — accountId + purchaseOrderId + shipmentId
- `UnlinkShipmentFromPoSchema` — accountId + linkId
- `SearchShipmentsForLinkSchema` — accountId + query + excludePoId

**po-queries.ts additions:**
- `searchActivePurchaseOrders(accountId, query)` — ilike search on active POs, fetches first supplier from line items in a second query, returns up to 10 results
- `getLinkedShipments(poId, accountId)` — joins po_shipment_links + shipments!inner + fetches container counts
- `searchShipmentsForLink(accountId, query, excludePoId)` — searches shipments by shipment_number OR po_number ilike, marks already-linked entries

**po-actions.ts additions:**
- `searchPurchaseOrdersAction` — wraps searchActivePurchaseOrders
- `linkShipmentToPo` — inserts po_shipment_links record, revalidates path
- `unlinkShipmentFromPo` — deletes by linkId + accountId, revalidates path
- `searchShipmentsForLinkAction` — wraps searchShipmentsForLink

**shipment-mutations.ts:** Removed the `checkDuplicatePo` call from `createShipment`. The UNIQUE constraint is dropped; the 23505 error handler was also removed since there is no longer a relevant constraint. The `checkDuplicatePo` function itself is retained as dead code.

**shipment-actions.ts:**
- `CreateShipmentSchema` now accepts optional `purchaseOrderId: z.string().uuid().optional()`
- `createShipmentAction` creates a `po_shipment_links` record after successful shipment creation when `purchaseOrderId` is provided (implements D-09: autocomplete selection creates junction record, free-text does not)

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

None. All server-side functions are fully implemented. The `po_shipment_links` table references in queries use `any` cast (consistent with existing `po-queries.ts` pattern) pending `pnpm supabase:web:typegen` after migration is applied.

## Next Steps for User

Before Plan 02 (UI) can be built, the user must apply the migration and regenerate types:

```bash
pnpm --filter web supabase db push
pnpm supabase:web:typegen
```

This will make `po_shipment_links` available in the generated TypeScript types, allowing the `any` casts in `po-queries.ts` to be removed.

## Self-Check: PASSED
