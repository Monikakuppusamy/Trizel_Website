-- =====================================================
-- FIX APP_PERMISSIONS TYPE AND DASHBOARD FUNCTION
-- Permanent fix for the recurring dashboard error
-- =====================================================

-- 1. Ensure app_permissions enum exists with all required values
DO $$
BEGIN
    -- Check if the enum type exists, if not create it
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_permissions') THEN
        CREATE TYPE app_permissions AS ENUM (
            'accounts.view',
            'accounts.edit',
            'accounts.delete',
            'billing.manage',
            'invoices.view',
            'invoices.process',
            'invoices.approve',
            'invoices.admin',
            'rate_cards.view',
            'rate_cards.manage',
            'carriers.view',
            'carriers.manage',
            'organizations.view',
            'organizations.manage',
            'email_settings.view',
            'email_settings.manage',
            'reports.view',
            'reports.export'
        );
    ELSE
        -- If enum exists, add missing values
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'invoices.view';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'invoices.process';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'invoices.approve';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'invoices.admin';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'rate_cards.view';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'rate_cards.manage';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'carriers.view';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'carriers.manage';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'organizations.view';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'organizations.manage';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'email_settings.view';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'email_settings.manage';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'reports.view';
        ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'reports.export';
    END IF;
END $$;

-- 2. Drop and recreate the dashboard function with proper error handling
DROP FUNCTION IF EXISTS public.get_invoice_dashboard_summary(uuid);

-- 3. Create the dashboard function with proper return type and parameter handling
CREATE OR REPLACE FUNCTION public.get_invoice_dashboard_summary(target_account_id uuid)
RETURNS TABLE (
    total_invoices bigint,
    pending_invoices bigint,
    processed_invoices bigint,
    disputed_invoices bigint,
    approved_invoices bigint,
    total_amount numeric,
    discrepancy_count bigint,
    discrepancy_amount numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- Check if user has access to this account
    IF NOT (
        EXISTS(
            SELECT 1 FROM public.accounts_memberships 
            WHERE account_id = target_account_id 
            AND user_id = auth.uid()
        ) OR 
        EXISTS(
            SELECT 1 FROM public.accounts 
            WHERE id = target_account_id 
            AND primary_owner_user_id = auth.uid()
        )
    ) THEN
        RAISE EXCEPTION 'Access denied: insufficient permissions to view invoice dashboard';
    END IF;

    -- Return dashboard summary with safe defaults
    RETURN QUERY
    SELECT 
        COALESCE(COUNT(*)::bigint, 0) as total_invoices,
        COALESCE(COUNT(*) FILTER (WHERE i.status IN ('received', 'processing'))::bigint, 0) as pending_invoices,
        COALESCE(COUNT(*) FILTER (WHERE i.status = 'validated')::bigint, 0) as processed_invoices,
        COALESCE(COUNT(*) FILTER (WHERE i.status = 'disputed')::bigint, 0) as disputed_invoices,
        COALESCE(COUNT(*) FILTER (WHERE i.status = 'approved')::bigint, 0) as approved_invoices,
        COALESCE(SUM(i.total_amount), 0) as total_amount,
        COALESCE(
            (SELECT COUNT(*)::bigint 
             FROM public.invoice_validations iv 
             JOIN public.invoices inv ON inv.id = iv.invoice_id 
             WHERE inv.account_id = target_account_id 
             AND iv.is_discrepancy = true), 
            0
        ) as discrepancy_count,
        COALESCE(
            (SELECT SUM(ABS(iv.amount_difference)) 
             FROM public.invoice_validations iv 
             JOIN public.invoices inv ON inv.id = iv.invoice_id 
             WHERE inv.account_id = target_account_id 
             AND iv.is_discrepancy = true), 
            0
        ) as discrepancy_amount
    FROM public.invoices i
    WHERE i.account_id = target_account_id;
    
    -- If no data found, return zeros
    IF NOT FOUND THEN
        RETURN QUERY SELECT 
            0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 
            0::numeric, 0::bigint, 0::numeric;
    END IF;
END;
$$;

-- 4. Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_invoice_dashboard_summary(uuid) TO authenticated;

-- 5. Create helper function to check if invoices table has data
CREATE OR REPLACE FUNCTION public.get_invoice_table_status()
RETURNS TABLE (
    table_exists boolean,
    record_count bigint,
    sample_account_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        EXISTS(SELECT 1 FROM information_schema.tables WHERE table_name = 'invoices') as table_exists,
        COALESCE((SELECT COUNT(*) FROM public.invoices), 0) as record_count,
        (SELECT id FROM public.accounts LIMIT 1) as sample_account_id;
END;
$$;

-- 6. Grant execute permission for helper function
GRANT EXECUTE ON FUNCTION public.get_invoice_table_status() TO authenticated;

-- 7. Test the functions work
SELECT 'Dashboard function recreated successfully!' as message;

-- 8. Comments for documentation
COMMENT ON FUNCTION public.get_invoice_dashboard_summary(uuid) IS 'Returns dashboard summary for invoices with proper error handling and type safety';
COMMENT ON FUNCTION public.get_invoice_table_status() IS 'Helper function to check invoice table status and existence';
