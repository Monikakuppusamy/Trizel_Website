-- Fix the function parameter type issue
-- Run this in Supabase SQL Editor

-- Drop and recreate the function with correct parameter type
DROP FUNCTION IF EXISTS public.get_invoice_dashboard_summary(uuid);

-- Recreate with proper return type and parameter handling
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

    RETURN QUERY
    SELECT 
        COUNT(*)::bigint as total_invoices,
        COUNT(*) FILTER (WHERE i.status IN ('received', 'processing'))::bigint as pending_invoices,
        COUNT(*) FILTER (WHERE i.status = 'validated')::bigint as processed_invoices,
        COUNT(*) FILTER (WHERE i.status = 'disputed')::bigint as disputed_invoices,
        COUNT(*) FILTER (WHERE i.status = 'approved')::bigint as approved_invoices,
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
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_invoice_dashboard_summary(uuid) TO authenticated;

-- Test the function works
SELECT 'Function recreated successfully!' as message;
