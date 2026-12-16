-- Fix vendor notifications visibility
-- The issue: Vendors can see all notifications for the account, including
-- notifications for other vendors (competitors). They should only see:
-- 1. Notifications specifically addressed to them (user_id = their id)
-- 2. NOT other vendors' notifications
--
-- Solution: Update the RLS policy to check if the user is a vendor,
-- and if so, only show notifications where user_id matches them directly.

-- Drop existing policies
DROP POLICY IF EXISTS "notifications_select" ON public.notifications;
DROP POLICY IF EXISTS "notifications_read_self" ON public.notifications;

-- Create new policy that restricts vendor visibility
CREATE POLICY "notifications_select" ON public.notifications
FOR SELECT TO authenticated
USING (
  -- User can always see notifications addressed to them specifically
  user_id = auth.uid()
  OR
  -- Non-vendor team members can see account-level notifications
  (
    account_id IS NOT NULL
    AND public.has_role_on_account(account_id)
    -- Exclude vendors from seeing general account notifications
    -- (they should only see notifications addressed to them via user_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.accounts_memberships am
      WHERE am.user_id = auth.uid()
      AND am.account_id = notifications.account_id
      AND am.account_role = 'vendor'
    )
  )
  OR
  -- Personal account notifications (account_id = user's personal account id)
  (
    account_id IS NOT NULL
    AND account_id = auth.uid()
  )
);

-- Also update the update policy to be consistent
DROP POLICY IF EXISTS "notifications_update" ON public.notifications;
CREATE POLICY "notifications_update" ON public.notifications
FOR UPDATE TO authenticated
USING (
  user_id = auth.uid()
  OR
  (
    account_id IS NOT NULL
    AND public.has_role_on_account(account_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.accounts_memberships am
      WHERE am.user_id = auth.uid()
      AND am.account_id = notifications.account_id
      AND am.account_role = 'vendor'
    )
  )
  OR
  (account_id IS NOT NULL AND account_id = auth.uid())
)
WITH CHECK (
  user_id = auth.uid()
  OR
  (
    account_id IS NOT NULL
    AND public.has_role_on_account(account_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.accounts_memberships am
      WHERE am.user_id = auth.uid()
      AND am.account_id = notifications.account_id
      AND am.account_role = 'vendor'
    )
  )
  OR
  (account_id IS NOT NULL AND account_id = auth.uid())
);

COMMENT ON POLICY "notifications_select" ON public.notifications IS
'Users can see notifications addressed to them, or account-level notifications if they are non-vendor team members. Vendors can only see notifications specifically addressed to them.';
