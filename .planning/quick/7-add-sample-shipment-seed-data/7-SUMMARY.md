---
phase: quick
plan: 7
subsystem: shipment-tracking
tags: [seed-data, shipments, testing]
dependency_graph:
  requires: [63-shipment-tracking-core.sql, main seed.sql]
  provides: [4 sample shipments for ACME Logistics]
  affects: [shipment list UI verification]
tech_stack:
  added: []
  patterns: [idempotent seed via ON CONFLICT DO NOTHING]
key_files:
  created:
    - apps/web/supabase/seeds/shipment-seed.sql
  modified: []
decisions:
  - "Used explicit column list in INSERT to leave optional milestone columns (empty_pickup, container_loading, gate_in, customs_clearance, empty_return) as DB defaults (NULL)"
  - "ON CONFLICT (id) DO NOTHING chosen over ON CONFLICT (account_id, po_number) to match plan spec and stable UUID pattern"
metrics:
  duration: "2 min"
  completed: "2026-02-27"
  tasks_completed: 1
  files_modified: 1
---

# Quick Task 7: Add Sample Shipment Seed Data Summary

**One-liner:** 4 idempotent FCL shipment rows for ACME Logistics covering in_transit/booked/delivered statuses and all 3 phases for UI verification.

## What Was Built

Created `apps/web/supabase/seeds/shipment-seed.sql` — a single `INSERT INTO public.shipments ... ON CONFLICT (id) DO NOTHING` statement with 4 rows.

| Row | PO Number | Status | Phase | At Risk | Notes |
|-----|-----------|--------|-------|---------|-------|
| 1 | LOV-2024-0847 | in_transit | in_transit | No | Active voyage, ETD/ATD/ETA set |
| 2 | LOV-2024-0923 | booked | origin | Yes | Carrier capacity delay risk_reason |
| 3 | LOV-2024-1102 | booked | origin | No | Minimal — only order_placement_date |
| 4 | LOV-2024-1205 | delivered | final_mile | No | Complete lifecycle including ata + delivery dates |

All rows use:
- `account_id = b1000000-0000-0000-0000-000000000001` (ACME Logistics)
- `created_by = a3000000-0000-0000-0000-000000000003` (lsp@trizel.ai)
- Stable UUIDs: `s1000000-0000-0000-0000-00000000000{1..4}`

## Commits

| Task | Commit | Files |
|------|--------|-------|
| Task 1: Create shipment seed SQL | df57b1f2 | apps/web/supabase/seeds/shipment-seed.sql |

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- [x] `apps/web/supabase/seeds/shipment-seed.sql` exists
- [x] Commit df57b1f2 exists
- [x] 4 VALUES rows present with distinct s1000000-... UUIDs
- [x] ON CONFLICT (id) DO NOTHING present
- [x] All enum values match schema (shipment_status, shipment_phase)
- [x] All rows reference ACME Logistics account_id
