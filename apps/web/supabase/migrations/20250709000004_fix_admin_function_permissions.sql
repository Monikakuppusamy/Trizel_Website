-- =====================================================
-- FIX PERMISSIONS FOR ADMIN ACCOUNT CREATION
-- =====================================================

-- Grant execute permission to authenticated users
-- The function itself checks for super admin status
GRANT EXECUTE ON FUNCTION public.create_account_for_business TO authenticated;

-- Also ensure the function can be called through RPC
GRANT EXECUTE ON FUNCTION public.create_account_for_business(text, text, text, text) TO authenticated;

-- Make sure claim function is accessible
GRANT EXECUTE ON FUNCTION public.claim_business_account_ownership TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_business_account_ownership(text) TO authenticated;