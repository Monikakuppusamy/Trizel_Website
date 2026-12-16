-- Add super admin access policies for usage and billing tables
-- This allows super admins to view all system-wide analytics data
--
-- Related migrations:
-- - 20250724212534: Created usage_realtime_events table with base policies
-- - 20250731115002: Added super admin access to usage_realtime_events_read policy (combined policy)
-- - 20250724220000: Created billing_cycles and metered_charges tables
--
-- This migration:
-- 1. Adds explicit super admin policies to billing_cycles and metered_charges
-- 2. Refactors usage_realtime_events policies for consistency (separate user/admin policies)
-- 3. Recreates usage_realtime_dashboard view with security_invoker=true

-- Policy for billing_cycles table
-- Note: The billing_cycles table already has "billing_cycles_own_read" policy for regular users
-- This adds a permissive policy allowing super admins to view ALL billing cycles
DROP POLICY IF EXISTS "super_admins_access_billing_cycles" ON public.billing_cycles;
CREATE POLICY super_admins_access_billing_cycles
    ON public.billing_cycles
    AS PERMISSIVE
    FOR SELECT
    TO authenticated
    USING (public.is_super_admin());

-- Policy for metered_charges table
-- Note: The metered_charges table already has "metered_charges_own_read" policy for regular users
-- This adds a permissive policy allowing super admins to view ALL metered charges
DROP POLICY IF EXISTS "super_admins_access_metered_charges" ON public.metered_charges;
CREATE POLICY super_admins_access_metered_charges
    ON public.metered_charges
    AS PERMISSIVE
    FOR SELECT
    TO authenticated
    USING (public.is_super_admin());

-- Refactor usage_realtime_events policies for consistency with other tables
-- Drop existing policies to recreate them cleanly
DROP POLICY IF EXISTS "usage_realtime_events_read" ON public.usage_realtime_events;
DROP POLICY IF EXISTS "usage_realtime_events_own_read" ON public.usage_realtime_events;
DROP POLICY IF EXISTS "super_admins_access_usage_realtime_events" ON public.usage_realtime_events;

-- Create policy for regular users to read their own account events
CREATE POLICY "usage_realtime_events_own_read" ON public.usage_realtime_events
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM public.accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- Create super admin policy (consistent with other tables in 14-super-admin.sql)
CREATE POLICY super_admins_access_usage_realtime_events
    ON public.usage_realtime_events
    AS PERMISSIVE
    FOR SELECT
    TO authenticated
    USING (public.is_super_admin());

-- Recreate the usage_realtime_dashboard view with security_invoker option
-- security_invoker=true ensures the view respects the caller's RLS context
-- This allows super admins to see all accounts when querying the view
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

-- Re-grant access to the view
GRANT SELECT ON public.usage_realtime_dashboard TO authenticated;

COMMENT ON VIEW public.usage_realtime_dashboard IS 'Aggregated view of real-time usage for monitoring. Super admins can see all accounts due to security_invoker=true respecting RLS policies.';
