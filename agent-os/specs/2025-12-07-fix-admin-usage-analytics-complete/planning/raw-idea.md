# Raw Idea: Fix Super Admin Usage and Analytics Dashboard Comprehensively

## Problem Statement

The super admin usage and analytics section has three submenus that are not showing correct information:
1. Usage Overview - Shows incomplete/empty data
2. Realtime Monitor - May work after recent fix but needs verification
3. Analytics Dashboard - May have security and data issues

## Problems Identified

### Critical Issue #1: Missing Super Admin RLS Policy on `usage_tracking` Table
- The `usage_tracking` table (created in migration `20250722040743`) has RLS enabled
- It has a `usage_tracking_read` policy for regular users (account-based)
- It has a `usage_tracking_system` policy for service_role
- **MISSING: No super admin policy allowing super admins to read all accounts**
- This prevents direct queries to `usage_tracking` from returning data for super admins

### Critical Issue #2: RPC Functions Security Vulnerability
- RPC functions `get_usage_analytics`, `get_usage_comparison`, `get_revenue_analytics` are granted to ALL authenticated users
- These use SECURITY DEFINER so they bypass RLS
- **Security Risk**: Any logged-in user can see system-wide analytics
- Should be restricted to super admins only

### Issue #3: Inconsistent Data Population
- Need to verify if `usage_tracking` table is being populated correctly
- Need to check if the correct period filters are being used

### Issue #4: Admin Dashboard Service
- `/packages/features/admin/src/lib/server/services/admin-dashboard.service.ts` uses regular client, not admin client
- May fail silently on RLS-restricted queries

## Files Involved

### Database Files
- Migration for `usage_tracking`: `/apps/web/supabase/migrations/20250722040743_fix_usage_tracking_schema.sql`
- Migration for RPC functions: `/apps/web/supabase/migrations/20250724213112_add_usage_analytics_functions.sql`
- Schema file to update: `/apps/web/supabase/schemas/14-super-admin.sql`

### Application Files
- Admin dashboard service: `/packages/features/admin/src/lib/server/services/admin-dashboard.service.ts`
- Usage Overview page: `/apps/web/app/admin/usage/page.tsx`
- Analytics Dashboard: `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx`
- Realtime Monitor: `/apps/web/app/admin/usage/_components/real-time-usage-monitor.tsx`

## Expected Outcome

1. Super admins can view all usage tracking data across all accounts
2. RPC functions are secured and only accessible to super admins
3. All three admin submenus show correct, comprehensive data
4. No security vulnerabilities where regular users can access system-wide analytics
5. Admin dashboard service uses appropriate client (admin client where needed)
6. Data is populated correctly and consistently

## Spec Name
fix-admin-usage-analytics-complete
