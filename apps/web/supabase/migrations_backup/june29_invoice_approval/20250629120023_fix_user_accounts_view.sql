-- Drop the existing view if it exists
DROP VIEW IF EXISTS public.user_accounts;

-- Create the user_accounts view to show all accounts a user has access to
CREATE VIEW public.user_accounts AS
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

-- Drop and recreate the function to get user invoice stats
DROP FUNCTION IF EXISTS public.get_user_invoice_stats(uuid);

CREATE FUNCTION public.get_user_invoice_stats(p_user_id uuid)
RETURNS TABLE (
    total_invoices_processed bigint,
    total_approvals_given bigint,
    total_teams bigint,
    average_response_time_hours numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        COUNT(DISTINCT i.id) FILTER (WHERE iat.action IN ('Status Updated', 'Invoice Processed')) as total_invoices_processed,
        COUNT(DISTINCT iar.id) FILTER (WHERE iar.responded_at IS NOT NULL) as total_approvals_given,
        COUNT(DISTINCT am.account_id) FILTER (WHERE a.is_personal_account = false) as total_teams,
        COALESCE(
            AVG(EXTRACT(EPOCH FROM (iar.responded_at - iar.requested_at)) / 3600) 
            FILTER (WHERE iar.responded_at IS NOT NULL),
            0
        )::numeric as average_response_time_hours
    FROM 
        public.accounts_memberships am
        INNER JOIN public.accounts a ON am.account_id = a.id
        LEFT JOIN public.invoices i ON i.account_id = am.account_id
        LEFT JOIN public.invoice_audit_trail iat ON iat.invoice_id = i.id AND iat.user_id = p_user_id
        LEFT JOIN public.invoice_approval_requests iar ON iar.invoice_id = i.id AND iar.approver_email = (
            SELECT email FROM auth.users WHERE id = p_user_id
        )
    WHERE 
        am.user_id = p_user_id;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_user_invoice_stats(uuid) TO authenticated;