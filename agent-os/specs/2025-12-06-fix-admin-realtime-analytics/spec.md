# Specification: Fix Super Admin Realtime Analytics Dashboard

## Goal
Add missing RLS super admin policies to usage-related tables so that super admin users can view ALL system-wide analytics data in the admin dashboard, not just accounts they are personally members of.

## User Stories
- As a super admin, I want to see realtime usage analytics for ALL accounts in the system so that I can monitor platform-wide activity and usage patterns.
- As a super admin, I want to view billing cycles and metered charges across all accounts so that I can have complete visibility into the billing system.

## Specific Requirements

**Add super admin SELECT policy to usage_realtime_events table**
- Follow the established pattern from `schemas/14-super-admin.sql`
- Create permissive policy named `super_admins_access_usage_realtime_events`
- Grant SELECT access to authenticated users where `public.is_super_admin()` returns true
- This enables super admins to read all realtime usage events regardless of account membership

**Add super admin SELECT policy to billing_cycles table**
- Follow the established pattern from `schemas/14-super-admin.sql`
- Create permissive policy named `super_admins_access_billing_cycles`
- Grant SELECT access to authenticated users where `public.is_super_admin()` returns true
- This enables super admins to view all billing cycle data across all accounts

**Add super admin SELECT policy to metered_charges table**
- Follow the established pattern from `schemas/14-super-admin.sql`
- Create permissive policy named `super_admins_access_metered_charges`
- Grant SELECT access to authenticated users where `public.is_super_admin()` returns true
- This enables super admins to view all metered billing charges across all accounts

**Update usage_realtime_dashboard view with security_invoker**
- Recreate the view with `WITH (security_invoker = true)` option
- This ensures the view respects the caller's RLS context
- Super admins will see all data; regular users will see only their accounts
- Preserve all existing columns and query logic

**Create database migration file**
- Use descriptive name: `add_super_admin_usage_policies`
- Migration must be additive only (no destructive changes)
- Use `CREATE POLICY IF NOT EXISTS` pattern or check for existing policies
- Include comment explaining the purpose of each policy

**Update schema file for consistency**
- Add the new policies to `/apps/web/supabase/schemas/14-super-admin.sql`
- Maintain alphabetical or logical ordering with existing policies
- Ensure migration and schema file stay in sync

## Existing Code to Leverage

**Super admin policy pattern in schemas/14-super-admin.sql**
- Contains 8 existing super admin access policies following exact pattern needed
- Uses `as permissive`, `for select`, `to authenticated`, `using (public.is_super_admin())`
- Policy naming convention: `super_admins_access_[table_name]`

**is_super_admin() function in migrations/20250302043537_mfa-rls-super-admin.sql**
- Already defined and grants execute to authenticated users
- Checks both AAL2 (MFA enabled) and super-admin role in app_metadata
- No need to recreate; just use in policies

**Usage realtime events migration in migrations/20250724212534_add_usage_realtime_events_table.sql**
- Contains table definition and existing RLS policies
- Shows current view definition without security_invoker
- Existing read policy: `usage_realtime_events_read` - remains unchanged for regular users

**Metered billing migration in migrations/20250724220000_implement_metered_billing_system.sql**
- Contains billing_cycles and metered_charges table definitions
- Existing policies: `billing_cycles_own_read`, `metered_charges_own_read`
- Shows the tables have RLS enabled but no super admin access

## Out of Scope
- Modifying the React component `/apps/web/app/admin/usage/_components/real-time-usage-monitor.tsx`
- Adding INSERT, UPDATE, or DELETE policies for super admins on these tables
- Adding MFA restrictive policies to the usage tables (can be done separately if needed)
- Changing the underlying data aggregation logic in the view
- Adding any new columns or indexes to the tables
- Modifying the existing regular user RLS policies
- Creating new UI components or admin pages
- Adding super admin policies to other tables not mentioned in scope
- Implementing real-time subscription changes for the admin dashboard
- Adding audit logging for super admin data access
