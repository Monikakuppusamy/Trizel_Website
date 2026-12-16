# Task Breakdown: Fix Super Admin Realtime Analytics Dashboard

## Overview
Total Tasks: 8

This is a database-only fix that adds missing RLS super admin policies to usage-related tables so that super admin users can view ALL system-wide analytics data in the admin dashboard.

## Task List

### Database Layer

#### Task Group 1: Add Super Admin RLS Policies
**Dependencies:** None

- [x] 1.0 Complete super admin RLS policy additions
  - [x] 1.1 Update schema file `/apps/web/supabase/schemas/14-super-admin.sql`
    - Add policy `super_admins_access_usage_realtime_events` for `usage_realtime_events` table
    - Add policy `super_admins_access_billing_cycles` for `billing_cycles` table
    - Add policy `super_admins_access_metered_charges` for `metered_charges` table
    - Follow existing pattern: `as permissive`, `for select`, `to authenticated`, `using (public.is_super_admin())`
    - Maintain alphabetical/logical ordering with existing policies
  - [x] 1.2 Create migration file for the new policies
    - Run: `pnpm --filter web supabase migration new add_super_admin_usage_policies`
    - Write migration SQL into the created file at `/apps/web/supabase/migrations/[timestamp]_add_super_admin_usage_policies.sql`
    - Use pattern:
      ```sql
      -- Allow Super Admins to access the usage_realtime_events table
      create policy super_admins_access_usage_realtime_events
          on public.usage_realtime_events
          as permissive
          for select
          to authenticated
          using (public.is_super_admin());

      -- Allow Super Admins to access the billing_cycles table
      create policy super_admins_access_billing_cycles
          on public.billing_cycles
          as permissive
          for select
          to authenticated
          using (public.is_super_admin());

      -- Allow Super Admins to access the metered_charges table
      create policy super_admins_access_metered_charges
          on public.metered_charges
          as permissive
          for select
          to authenticated
          using (public.is_super_admin());
      ```
    - Include comments explaining purpose of each policy

**Acceptance Criteria:**
- Schema file updated with 3 new super admin policies
- Migration file created with additive-only changes
- Policy naming follows convention: `super_admins_access_[table_name]`

---

#### Task Group 2: Update Usage Realtime Dashboard View
**Dependencies:** Task Group 1

- [x] 2.0 Recreate view with security_invoker option
  - [x] 2.1 Add view recreation SQL to the same migration file
    - Drop existing view: `DROP VIEW IF EXISTS public.usage_realtime_dashboard;`
    - Recreate with `WITH (security_invoker = true)` option
    - Preserve all existing columns and query logic:
      ```sql
      DROP VIEW IF EXISTS public.usage_realtime_dashboard;
      CREATE VIEW public.usage_realtime_dashboard
      WITH (security_invoker = true)
      AS
      SELECT
        ure.account_id,
        a.name as account_name,
        ure.metric_type,
        DATE_TRUNC('hour', ure.created_at) as hour,
        COUNT(*) as event_count,
        SUM(ure.quantity) as total_quantity,
        MAX(ure.created_at) as last_event
      FROM public.usage_realtime_events ure
      JOIN public.accounts a ON a.id = ure.account_id
      WHERE ure.created_at >= NOW() - INTERVAL '24 hours'
      GROUP BY
        ure.account_id,
        a.name,
        ure.metric_type,
        DATE_TRUNC('hour', ure.created_at)
      ORDER BY hour DESC, account_name;

      -- Ensure view permissions are granted
      GRANT SELECT ON public.usage_realtime_dashboard TO authenticated;
      ```
  - [x] 2.2 Add comment explaining the security_invoker change
    - Comment: `-- security_invoker=true ensures the view respects the caller's RLS context`

**Acceptance Criteria:**
- View is recreated with `security_invoker = true` option
- All existing columns and query logic preserved
- SELECT permissions granted to authenticated users

---

#### Task Group 3: Apply Migration and Generate Types
**Dependencies:** Task Group 2

- [ ] 3.0 Apply database changes and update TypeScript types
  - [ ] 3.1 Apply the migration
    - Run: `pnpm --filter web supabase db push`
    - Verify migration applies successfully without errors
  - [ ] 3.2 Generate TypeScript types
    - Run: `pnpm supabase:web:typegen`
    - Verify types are regenerated successfully
  - [ ] 3.3 Verify super admin can access data
    - Log in as a super admin user
    - Navigate to `/admin/usage` page
    - Verify the realtime analytics dashboard shows data from ALL accounts (not just accounts the super admin is a member of)

**Acceptance Criteria:**
- Migration applies without errors
- TypeScript types regenerated
- Super admin dashboard displays system-wide usage data

---

## Execution Order

Recommended implementation sequence:
1. **Task Group 1**: Add Super Admin RLS Policies (update schema + create migration)
2. **Task Group 2**: Update Usage Realtime Dashboard View (add to migration)
3. **Task Group 3**: Apply Migration and Generate Types (execute and verify)

## Files to Modify

| File | Action |
|------|--------|
| `/apps/web/supabase/schemas/14-super-admin.sql` | Add 3 new policies |
| `/apps/web/supabase/migrations/[timestamp]_add_super_admin_usage_policies.sql` | Create new migration |

## Files NOT to Modify

| File | Reason |
|------|--------|
| `/apps/web/app/admin/usage/_components/real-time-usage-monitor.tsx` | Frontend works correctly once RLS is fixed |
| Existing migration files | Never modify existing migrations |

## Policy Pattern Reference

From `/apps/web/supabase/schemas/14-super-admin.sql`:
```sql
create policy super_admins_access_[table_name]
    on public.[table_name]
    as permissive
    for select
    to authenticated
    using (public.is_super_admin());
```

## Notes

- The `is_super_admin()` function already exists and is defined in `migrations/20250302043537_mfa-rls-super-admin.sql`
- This function checks both AAL2 (MFA enabled) and super-admin role in app_metadata
- No changes to the React component are needed - it will work once RLS policies are in place
- The existing regular user RLS policies (`usage_realtime_events_read`, `billing_cycles_own_read`, `metered_charges_own_read`) remain unchanged
- Super admin policies are additive (permissive) and work alongside existing policies
