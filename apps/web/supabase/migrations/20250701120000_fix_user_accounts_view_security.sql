-- Fix security issue: user_accounts view should use security_invoker
-- This ensures the view respects the calling user's permissions and RLS policies

-- Drop the existing view
DROP VIEW IF EXISTS public.user_accounts;

-- Recreate the view with security_invoker = true
CREATE VIEW public.user_accounts
WITH (security_invoker = true) AS
SELECT 
    a.id,
    a.name,
    a.picture_url,
    a.slug,
    am.account_role as role
FROM 
    public.accounts a
    INNER JOIN public.accounts_memberships am ON a.id = am.account_id
WHERE 
    am.user_id = auth.uid();

-- Grant permissions on the view
GRANT SELECT ON public.user_accounts TO authenticated;

-- Add comment explaining the security model
COMMENT ON VIEW public.user_accounts IS 'View showing all accounts accessible to the current user. Uses security_invoker to respect RLS policies.';