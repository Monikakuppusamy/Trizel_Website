-- Function to get user invoice statistics across all teams
CREATE OR REPLACE FUNCTION public.get_user_invoice_stats(p_user_id uuid)
RETURNS TABLE (
    total_invoices_processed integer,
    total_approvals_given integer,
    total_teams integer,
    average_response_time_hours numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT
        -- Total invoices the user has interacted with
        (SELECT COUNT(DISTINCT invoice_id)::integer 
         FROM invoice_audit_trail 
         WHERE user_id = p_user_id),
        
        -- Total approvals given
        (SELECT COUNT(*)::integer 
         FROM invoice_approval_requests 
         WHERE approver_user_id = p_user_id 
         AND status IN ('approved', 'rejected')),
        
        -- Total teams user is part of
        (SELECT COUNT(*)::integer 
         FROM accounts_memberships 
         WHERE user_id = p_user_id),
        
        -- Average response time for approvals (in hours)
        (SELECT COALESCE(
            AVG(EXTRACT(EPOCH FROM (responded_at - requested_at)) / 3600)::numeric(10,2), 
            0
         )
         FROM invoice_approval_requests 
         WHERE approver_user_id = p_user_id 
         AND responded_at IS NOT NULL)
    ;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_user_invoice_stats(uuid) TO authenticated;