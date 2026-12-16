# Specification: Fix Super Admin Usage and Analytics Dashboard Security

## Goal
Fix security vulnerabilities in the super admin usage tracking and analytics dashboard by adding missing RLS policies for `usage_tracking` and `usage_alerts` tables, and adding `is_super_admin()` authorization checks inside the RPC analytics functions.

## User Stories
- As a super admin, I want to access comprehensive usage analytics across all accounts so that I can monitor platform health and billing metrics
- As a regular user, I want to be prevented from accessing admin-only analytics functions so that platform data remains secure

## Specific Requirements

**Add Super Admin RLS Policy on usage_tracking Table**
- Table defined in migration `20250722040743_fix_usage_tracking_schema.sql`
- Has RLS enabled but lacks super admin access policy
- Follow pattern from `/apps/web/supabase/schemas/14-super-admin.sql` for policy naming and structure
- Policy should allow SELECT for authenticated users where `public.is_super_admin()` returns true
- This is permissive policy (allows super admin access in addition to existing row-based policies)

**Add Super Admin RLS Policy on usage_alerts Table**
- Same migration file as usage_tracking table
- Same pattern as usage_tracking policy
- Permissive SELECT policy for super admins

**Add is_super_admin() Check to get_usage_analytics RPC Function**
- Located in `/apps/web/supabase/migrations/20250724213112_add_usage_analytics_functions.sql`
- Currently grants EXECUTE to ALL authenticated users
- Add check at function start before any data access
- Raise exception with message: `'Access denied: Super admin privileges required'`
- Keep existing GRANT to authenticated (function will self-authorize)

**Add is_super_admin() Check to get_usage_comparison RPC Function**
- Same migration file as get_usage_analytics
- Same authorization pattern with early exit exception
- Consistent error message with other functions

**Add is_super_admin() Check to get_revenue_analytics RPC Function**
- Same migration file as other analytics functions
- Same authorization pattern
- Consistent error message

**Frontend Error Handling for Unauthorized Access**
- Component: `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx`
- Add error state handling using `isError` from useQuery hooks
- Display user-friendly error Alert component when RPC calls fail
- Use existing patterns from admin components with toast.error for error messages
- Handle access denied errors specifically with clear messaging

## Visual Design
No visual mockups provided. Use existing admin error handling patterns from the codebase.

## Existing Code to Leverage

**Super Admin RLS Policy Pattern (14-super-admin.sql)**
- Use exact naming convention: `super_admins_access_[table_name]`
- Use `as permissive` for additive access
- Pattern: `create policy ... on public.[table] as permissive for select to authenticated using (public.is_super_admin())`
- Already has policies for billing_cycles, subscriptions, accounts - follow same structure

**is_super_admin() Function (13-mfa.sql)**
- Already exists and checks MFA (aal2) + JWT app_metadata role
- Granted to authenticated users
- Simply call `public.is_super_admin()` in RPC functions
- Returns false if user lacks MFA or super-admin role

**Error Handling Pattern in Admin Components**
- Use `Alert` component with `variant="destructive"` for error states
- Use `ExclamationTriangleIcon` from radix-ui/react-icons
- Pattern from `/packages/ui/src/makerkit/if.tsx` for conditional rendering
- Use `toast.error()` for transient error messages

**useQuery Error Handling Pattern**
- Access `isError` and `error` from useQuery return
- Handle errors in render with conditional fallback UI
- Follow existing admin dashboard patterns

## Out of Scope
- Modifying the is_super_admin() function itself
- Changing MFA requirements for super admin access
- Adding write (INSERT/UPDATE/DELETE) policies for usage_tracking and usage_alerts tables
- Modifying the AdminGuard HOC (page-level protection already exists)
- Creating new admin permissions or roles
- Adding server-side error logging (existing logger patterns are sufficient)
- Modifying other RPC functions not related to usage analytics
- Adding real-time subscription to analytics data
- Pagination or filtering for analytics results
- Export functionality for analytics data
