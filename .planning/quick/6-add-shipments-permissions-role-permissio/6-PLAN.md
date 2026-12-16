---
phase: quick
plan: 6
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/supabase/migrations/20260226120000_seed_shipment_permissions_to_roles.sql
autonomous: true
requirements: []
must_haves:
  truths:
    - "All roles that need shipment access have the correct shipments.* permissions seeded in role_permissions"
    - "RLS policies on shipments tables resolve correctly for each role"
  artifacts:
    - path: "apps/web/supabase/migrations/20260226120000_seed_shipment_permissions_to_roles.sql"
      provides: "INSERT statements seeding shipments.view, shipments.manage, shipments.admin into role_permissions for each role"
      contains: "ON CONFLICT"
  key_links:
    - from: "role_permissions rows"
      to: "has_permission() calls in RLS policies"
      via: "app_permissions enum values shipments.view, shipments.manage, shipments.admin"
      pattern: "has_permission.*shipments"
---

<objective>
Seed shipments permissions (shipments.view, shipments.manage, shipments.admin) into the role_permissions table for all relevant roles.

Purpose: The enum values and RLS policies already exist (migrations 20260225120001 and 20260225120002) but the role_permissions table was never populated with these permissions, so no role can actually pass the has_permission() checks in the RLS policies.

Output: A new migration file that INSERTs the permission mappings with ON CONFLICT DO NOTHING for idempotency.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@apps/web/supabase/migrations/20260225120001_shipment_tracking_permissions.sql
@apps/web/supabase/migrations/20260225120002_shipment_tracking_rls_policies.sql
@apps/web/supabase/migrations/20250708232000_assign_platform_permissions_to_roles.sql
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create migration seeding shipment permissions into role_permissions</name>
  <files>apps/web/supabase/migrations/20260226120000_seed_shipment_permissions_to_roles.sql</files>
  <action>
Create a new migration file at `apps/web/supabase/migrations/20260226120000_seed_shipment_permissions_to_roles.sql`.

Follow the exact INSERT pattern from `20250708232000_assign_platform_permissions_to_roles.sql` — grouped INSERT per role with `ON CONFLICT (role, permission) DO NOTHING`.

Permission assignments per role:

| Role | shipments.view | shipments.manage | shipments.admin |
|------|---------------|-----------------|-----------------|
| owner | YES | YES | YES |
| member | YES | - | - |
| lsp_owner | YES | YES | YES |
| lsp_account_manager | YES | YES | - |
| lsp_operations_manager | YES | YES | - |
| lsp_billing_specialist | YES | - | - |
| lsp_viewer | YES | - | - |
| invoice_admin | YES | - | - |
| vendor | YES | - | - |

Each role gets its own INSERT block. Cast permission values as bare strings (the column type handles the enum cast). Add a header comment explaining this migration seeds shipment tracking permissions that were missing from the initial schema migration.

Commit message: `fix(shipments): add shipments permissions to role_permissions migration`
  </action>
  <verify>
    Run: `grep -c "ON CONFLICT" apps/web/supabase/migrations/20260226120000_seed_shipment_permissions_to_roles.sql` — should return 9 (one per role block).
    Run: `grep -c "shipments\." apps/web/supabase/migrations/20260226120000_seed_shipment_permissions_to_roles.sql` — should return at least 15 (total permission rows).
  </verify>
  <done>Migration file exists with all 9 roles seeded with correct shipments permissions using idempotent ON CONFLICT DO NOTHING pattern. User runs `pnpm --filter web supabase db push` and `pnpm supabase:web:typegen` to apply.</done>
</task>

</tasks>

<verification>
- Migration file exists at the correct path
- All 9 roles have INSERT statements
- All INSERTs use ON CONFLICT (role, permission) DO NOTHING
- Permission values match the enum: shipments.view, shipments.manage, shipments.admin
- No roles receive permissions they should not have per the matrix above
</verification>

<success_criteria>
- Migration file created and committed
- User can apply with `pnpm --filter web supabase db push`
- After applying, roles can pass has_permission() checks for shipment RLS policies
</success_criteria>

<output>
After completion, create `.planning/quick/6-add-shipments-permissions-role-permissio/6-SUMMARY.md`
</output>
