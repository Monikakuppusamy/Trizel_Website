# Raw Idea: Fix Super Admin Realtime Analytics Dashboard

**Problem:**
The super admin dashboard's realtime analytics and usage monitoring should show ALL accounts in the system, not just accounts that the super admin user is personally a member of. Currently, the `usage_realtime_events` table has RLS policies that restrict data to only accounts the user is a member of, but it's missing the super admin permissive policy that other admin-accessible tables have.

**Problem Details:**
1. The `usage_realtime_events` table (created in migration `20250724212534_add_usage_realtime_events_table.sql`) has RLS policies that limit access to accounts the user owns or is a member of
2. The `usage_realtime_dashboard` view inherits these RLS restrictions
3. Other tables like `accounts`, `subscriptions`, `accounts_memberships` have super admin permissive policies in `schemas/14-super-admin.sql` that allow super admins to see all data
4. The `usage_realtime_events` table is missing this super admin policy

**Required Fix:**
Add a permissive policy for super admins to access `usage_realtime_events` table, following the same pattern used in `schemas/14-super-admin.sql`:
```sql
create policy super_admins_access_usage_realtime_events
    on public.usage_realtime_events
    as permissive
    for select
    to authenticated
    using (public.is_super_admin());
```

**Files Involved:**
- `/apps/web/supabase/schemas/14-super-admin.sql` - Need to add new policy
- `/apps/web/supabase/migrations/` - Need to create migration to apply the fix

**Expected Outcome:**
After applying this fix, super admins will be able to see realtime analytics and usage data for ALL accounts in the system, not just accounts they are personally members of.
