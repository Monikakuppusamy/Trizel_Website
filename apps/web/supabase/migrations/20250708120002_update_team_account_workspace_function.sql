-- =====================================================
-- UPDATE team_account_workspace FUNCTION TO INCLUDE account_type
-- =====================================================

-- Drop the existing function first
DROP FUNCTION IF EXISTS public.team_account_workspace(text);

-- Recreate the function with account_type included
CREATE OR REPLACE FUNCTION public.team_account_workspace(account_slug text)
RETURNS TABLE (
    id uuid,
    name text,
    slug text,
    picture_url text,
    role text,
    role_hierarchy_level integer,
    primary_owner_user_id uuid,
    subscription_status subscription_status,
    permissions app_permissions[],
    account_type text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    RETURN QUERY
    SELECT
        a.id,
        a.name,
        a.slug,
        a.picture_url,
        m.account_role as role,
        r.hierarchy_level as role_hierarchy_level,
        a.primary_owner_user_id,
        COALESCE(s.status, 'active'::public.subscription_status) as subscription_status,
        array_agg(DISTINCT rp.permission) FILTER (WHERE rp.permission IS NOT NULL) as permissions,
        a.account_type
    FROM
        public.accounts a
        JOIN public.accounts_memberships m ON a.id = m.account_id
        JOIN public.roles r ON m.account_role = r.name
        LEFT JOIN public.role_permissions rp ON m.account_role = rp.role
        LEFT JOIN LATERAL (
            SELECT sub.status
            FROM public.subscriptions sub
            WHERE sub.account_id = a.id
            ORDER BY sub.created_at DESC
            LIMIT 1
        ) s ON true
    WHERE
        a.slug = account_slug
        AND m.user_id = auth.uid()
    GROUP BY
        a.id,
        a.name,
        a.slug,
        a.picture_url,
        a.account_type,
        m.account_role,
        r.hierarchy_level,
        a.primary_owner_user_id,
        s.status;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.team_account_workspace(text) TO authenticated;

-- Add helpful comment
COMMENT ON FUNCTION public.team_account_workspace(text) IS 'Returns workspace data for a team account including the account type';