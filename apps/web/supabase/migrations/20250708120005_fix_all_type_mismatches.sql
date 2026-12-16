-- =====================================================
-- FIX ALL TYPE MISMATCHES IN team_account_workspace
-- =====================================================

-- Drop the existing function
DROP FUNCTION IF EXISTS public.team_account_workspace(text);

-- Recreate the function with all correct types
CREATE OR REPLACE FUNCTION public.team_account_workspace(account_slug text)
RETURNS TABLE (
    id uuid,
    name varchar(255),           -- matches accounts.name
    slug text,                   -- matches accounts.slug
    picture_url varchar(1000),   -- matches accounts.picture_url
    role varchar(50),            -- matches roles.name (was text, now varchar(50))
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
DECLARE
    v_is_super_admin boolean;
BEGIN
    -- Check if user is super admin
    v_is_super_admin := public.is_super_admin();

    RETURN QUERY
    SELECT
        a.id,
        a.name,
        a.slug,
        a.picture_url,
        COALESCE(m.account_role, CASE WHEN v_is_super_admin THEN 'owner'::varchar(50) ELSE NULL END) as role,
        COALESCE(r.hierarchy_level, CASE WHEN v_is_super_admin THEN 1 ELSE NULL END) as role_hierarchy_level,
        a.primary_owner_user_id,
        COALESCE(s.status, 'active'::public.subscription_status) as subscription_status,
        CASE 
            WHEN v_is_super_admin THEN 
                -- Super admin gets all permissions
                ARRAY(SELECT unnest(enum_range(NULL::public.app_permissions)))::public.app_permissions[]
            ELSE 
                array_agg(DISTINCT rp.permission) FILTER (WHERE rp.permission IS NOT NULL)
        END as permissions,
        a.account_type
    FROM
        public.accounts a
        LEFT JOIN public.accounts_memberships m ON a.id = m.account_id AND m.user_id = auth.uid()
        LEFT JOIN public.roles r ON m.account_role = r.name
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
        AND (
            -- User is a member of the account
            m.user_id = auth.uid()
            -- OR user is a super admin
            OR v_is_super_admin = true
        )
    GROUP BY
        a.id,
        a.name,
        a.slug,
        a.picture_url,
        a.account_type,
        m.account_role,
        r.hierarchy_level,
        a.primary_owner_user_id,
        s.status,
        v_is_super_admin;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.team_account_workspace(text) TO authenticated;

-- Add helpful comment
COMMENT ON FUNCTION public.team_account_workspace(text) IS 'Returns workspace data for a team account with all correct type matching';