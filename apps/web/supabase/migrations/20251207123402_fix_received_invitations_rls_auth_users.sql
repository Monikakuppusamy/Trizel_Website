-- =====================================================
-- FIX: RLS policies that directly query auth.users
-- The previous migration created RLS policies that directly queried auth.users,
-- which regular authenticated users don't have permission to access.
-- This migration fixes those policies by using a SECURITY DEFINER helper function.
-- =====================================================

-- =====================================================
-- PART 1: Create helper function to get current user's email
-- This function runs with elevated privileges (SECURITY DEFINER)
-- and safely returns the current authenticated user's email
-- =====================================================

CREATE OR REPLACE FUNCTION public.get_current_user_email()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $$
  SELECT email FROM auth.users WHERE id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.get_current_user_email() TO authenticated;

COMMENT ON FUNCTION public.get_current_user_email IS
  'Safely returns the current authenticated user email. Uses SECURITY DEFINER to access auth.users.';

-- =====================================================
-- PART 2: Drop and recreate vendor_invitations RLS policy
-- =====================================================

-- Drop the problematic policy
DROP POLICY IF EXISTS vendor_invitations_received_view ON public.vendor_invitations;

-- Recreate with the helper function
CREATE POLICY vendor_invitations_received_view ON public.vendor_invitations
  FOR SELECT
  TO authenticated
  USING (
    -- Allow if invitation email matches an account email that user has access to
    EXISTS (
      SELECT 1
      FROM public.accounts a
      WHERE a.email = vendor_invitations.vendor_email
        AND public.has_role_on_account(a.id)
    )
    OR
    -- Allow if invitation email matches the current user's email (using safe helper function)
    vendor_invitations.vendor_email = public.get_current_user_email()
  );

-- =====================================================
-- PART 3: Drop and recreate customer_invitations RLS policy
-- =====================================================

-- Drop the problematic policy
DROP POLICY IF EXISTS customer_invitations_received_view ON public.customer_invitations;

-- Recreate with the helper function
CREATE POLICY customer_invitations_received_view ON public.customer_invitations
  FOR SELECT
  TO authenticated
  USING (
    -- Allow if invitation email matches an account email that user has access to
    EXISTS (
      SELECT 1
      FROM public.accounts a
      WHERE a.email = customer_invitations.customer_email
        AND public.has_role_on_account(a.id)
    )
    OR
    -- Allow if invitation email matches the current user's email (using safe helper function)
    customer_invitations.customer_email = public.get_current_user_email()
  );
