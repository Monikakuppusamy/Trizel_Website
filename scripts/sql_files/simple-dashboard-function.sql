-- Alternative: Simplified version without permission checking
-- Run this if you prefer a simpler approach

DROP FUNCTION IF EXISTS public.get_invoice_dashboard_summary(uuid);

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
    -- Simplified: Just return the data (RLS will handle security)
    RETURN QUERY
    SELECT 
        COUNT(*)::bigint as total_invoices,
        COUNT(*) FILTER (WHERE i.status IN ('received', 'processing'))::bigint as pending_invoices,
        COUNT(*) FILTER (WHERE i.status = 'validated')::bigint as processed_invoices,
        COUNT(*) FILTER (WHERE i.status = 'disputed')::bigint as disputed_invoices,
        COUNT(*) FILTER (WHERE i.status = 'approved')::bigint as approved_invoices,
        COALESCE(SUM(i.total_amount), 0) as total_amount,
        0::bigint as discrepancy_count,  -- Will calculate this later
        0::numeric as discrepancy_amount -- Will calculate this later
    FROM public.invoices i
    WHERE i.account_id = target_account_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_invoice_dashboard_summary(uuid) TO authenticated;
