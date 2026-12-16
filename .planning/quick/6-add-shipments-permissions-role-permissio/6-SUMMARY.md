---
phase: quick
plan: 6
subsystem: database/permissions
tags: [permissions, rbac, role_permissions, shipments, migration]
dependency_graph:
  requires:
    - 20260225120001_shipment_tracking_permissions.sql (enum values)
    - 20260225120002_shipment_tracking_rls_policies.sql (RLS policies)
  provides:
    - role_permissions rows for shipments.view, shipments.manage, shipments.admin
  affects:
    - has_permission() checks in shipments RLS policies
tech_stack:
  added: []
  patterns:
    - ON CONFLICT DO NOTHING idempotent seed pattern
key_files:
  created:
    - apps/web/supabase/migrations/20260226120000_seed_shipment_permissions_to_roles.sql
  modified: []
decisions:
  - Enum values already existed in 20260225120001 — migration only seeds role_permissions rows
  - invoice_admin gets shipments.view only (cross-reference context for invoice work)
  - vendor gets shipments.view only (read-only access consistent with their role scope)
metrics:
  duration: 3 min
  completed: "2026-02-26"
  tasks_completed: 1
  files_created: 1
---

# Quick Task 6: Add Shipments Permissions to role_permissions — Summary

**One-liner:** Seed migration inserting shipments.view/manage/admin into role_permissions for 9 roles so RLS has_permission() checks can pass.

## What Was Done

Created migration `20260226120000_seed_shipment_permissions_to_roles.sql` that seeds the `role_permissions` table with shipments permission mappings for all relevant roles.

The enum values (`shipments.view`, `shipments.manage`, `shipments.admin`) already existed from migration `20260225120001` and RLS policies referencing them existed in `20260225120002`, but the `role_permissions` table had no rows for these permission values — causing every `has_permission()` check in shipments RLS to return false, making the tables inaccessible to all authenticated users.

## Permission Matrix Applied

| Role | shipments.view | shipments.manage | shipments.admin |
|------|:--------------:|:----------------:|:---------------:|
| owner | YES | YES | YES |
| member | YES | - | - |
| lsp_owner | YES | YES | YES |
| lsp_account_manager | YES | YES | - |
| lsp_operations_manager | YES | YES | - |
| lsp_billing_specialist | YES | - | - |
| lsp_viewer | YES | - | - |
| invoice_admin | YES | - | - |
| vendor | YES | - | - |

## Verification Results

- `grep -c "ON CONFLICT"` → 9 (one block per role)
- `grep -c "shipments\."` → 16 (total permission rows across all INSERT blocks)

## Commits

| Hash | Message |
|------|---------|
| 966368ed | fix(shipments): add shipments permissions to role_permissions migration |

## Next Steps for User

Apply the migration to the local database:
```bash
pnpm --filter web supabase db push
```

Regenerate TypeScript types (no schema changes, but good practice):
```bash
pnpm supabase:web:typegen
```

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- Migration file exists: `apps/web/supabase/migrations/20260226120000_seed_shipment_permissions_to_roles.sql` — FOUND
- Commit 966368ed — FOUND
