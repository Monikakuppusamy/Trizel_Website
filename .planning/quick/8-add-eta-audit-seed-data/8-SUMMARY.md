---
phase: quick
plan: 8
subsystem: seed-data
tags: [seed, shipment-tracking, eta-history, audit-log]
dependency_graph:
  requires: [quick-7-sample-shipments]
  provides: [eta-history-seed, audit-log-seed]
  affects: [shipment-detail-page]
tech_stack:
  added: []
  patterns: [stable-uuid-seed, on-conflict-guard]
key_files:
  created: []
  modified:
    - apps/web/supabase/seeds/shipment-seed.sql
decisions:
  - Appended ETA history and audit log after existing shipment INSERT block in same seed file
  - Used e1000000/f1000000 UUID prefixes for clear identification of seed rows
  - ON CONFLICT (id) DO NOTHING on both blocks enables idempotent re-runs
metrics:
  duration: 3 min
  completed: 2026-02-27
  tasks: 1
  files_modified: 1
---

# Quick Task 8: Add ETA History and Audit Log Seed Data

ETA history (4 rows) and audit log (6 rows) seed data for In Transit shipment LOV-2024-0847, showing realistic date revision progression and status change audit trail.

## What Was Done

Appended two INSERT blocks to `apps/web/supabase/seeds/shipment-seed.sql`:

### ETA History (4 rows — e1000000-... UUIDs)

| Entry | field_name | previous_value | new_value | change_source | created_at |
|-------|-----------|---------------|-----------|---------------|------------|
| 1 | etd | NULL | 2026-01-15 | template | 2025-12-01 09:00 |
| 2 | eta | NULL | 2026-02-20 | template | 2025-12-01 09:00 |
| 3 | eta | 2026-02-20 | 2026-02-25 | system | 2026-01-20 14:30 |
| 4 | eta | 2026-02-25 | 2026-02-28 | manual | 2026-02-10 11:15 |

### Audit Log (6 rows — f1000000-... UUIDs)

| Entry | field_name | old_value | new_value | change_source | notes |
|-------|-----------|----------|-----------|---------------|-------|
| 1 | status | NULL | booked | template | |
| 2 | order_placement_date | NULL | 2025-12-01 | template | |
| 3 | etd | NULL | 2026-01-15 | template | |
| 4 | eta | 2026-02-20 | 2026-02-25 | system | |
| 5 | eta | 2026-02-25 | 2026-02-28 | manual | Reason: Port congestion at Melbourne |
| 6 | status | booked | in_transit | system | |

## Verification

- `shipment_eta_history` INSERT block: 1 occurrence
- `shipment_audit_log` INSERT block: 1 occurrence
- ETA history rows (e1 UUIDs): 4
- Audit log rows (f1 UUIDs): 6
- All foreign keys reference existing seed data (shipment, account, user)
- All field_name values match schema CHECK constraints
- All change_source values are valid enum values
- Both INSERT blocks use ON CONFLICT (id) DO NOTHING

## Commits

| Hash | Description |
|------|-------------|
| 497885f9 | feat(quick-8): add ETA history and audit log seed data for LOV-2024-0847 |

## Deviations from Plan

None - plan executed exactly as written.

## Self-Check: PASSED

- File exists: apps/web/supabase/seeds/shipment-seed.sql - FOUND
- Commit 497885f9 - FOUND
