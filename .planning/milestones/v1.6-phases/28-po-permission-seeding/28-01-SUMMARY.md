---
phase: 28-po-permission-seeding
plan: 01
status: complete
started: 2026-03-30T16:30:00Z
completed: 2026-03-30T16:35:00Z
---

# Summary: PO Permission Seeding

## What was built
Seeded `purchase_orders.view` and `purchase_orders.manage` permission values into the `role_permissions` table for 9 roles. This enables non-owner team members to access PO data through existing RLS policies.

## Permission matrix

| Role | view | manage |
|------|------|--------|
| owner | yes | yes |
| member | yes | - |
| lsp_owner | yes | yes |
| lsp_account_manager | yes | yes |
| lsp_operations_manager | yes | yes |
| lsp_billing_specialist | yes | - |
| lsp_viewer | yes | - |
| invoice_admin | yes | - |
| vendor | yes | - |

**Total rows:** 13 (9 view + 4 manage)

## Key files

### Created
- `apps/web/supabase/schemas/75-purchase-orders-permission-seeding.sql` — Schema source-of-truth
- `apps/web/supabase/migrations/20260330163029_seed_po_permissions_to_roles.sql` — Applied migration (identical to schema)

## Deviations
- Schema file numbered `75` instead of `74` as planned — `74-po-shipment-links.sql` already existed from Phase 26

## Self-Check: PASSED
- [x] 9 INSERT statements, one per role
- [x] All use ON CONFLICT DO NOTHING for idempotency
- [x] Schema and migration files identical
- [x] No excluded roles present (shipper_*, invoice_approver, etc.)
- [x] Follows exact pattern from shipment permission seeding migration
