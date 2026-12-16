-- Fix super admin access to usage realtime events
-- Super admins should be able to see usage data from all accounts

-- Drop the existing policy
DROP POLICY IF EXISTS "usage_realtime_events_read" ON public.usage_realtime_events;

-- Create updated policy that allows super admins to see all events
CREATE POLICY "usage_realtime_events_read" ON public.usage_realtime_events
  FOR SELECT TO authenticated
  USING (
    -- Super admins can see all events
    public.is_super_admin()
    OR
    -- Regular users can only see their own account events
    account_id IN (
      SELECT id FROM public.accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- Add comment explaining the policy
COMMENT ON POLICY "usage_realtime_events_read" ON public.usage_realtime_events IS 
'Allow users to read usage events from their accounts, and super admins to read all events';
