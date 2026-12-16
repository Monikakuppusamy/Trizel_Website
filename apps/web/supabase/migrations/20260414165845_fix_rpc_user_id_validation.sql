-- SEC fix: validate p_user_id against auth.uid() in both RPC functions
-- Prevents authenticated users from accessing other users' data by passing arbitrary UUIDs
-- Discovered during code review on Phase 31 (2026-04-13)

CREATE OR REPLACE FUNCTION public.get_user_invoice_stats(p_user_id uuid)
RETURNS TABLE (
    total_invoices_processed bigint,
    total_approvals_given bigint,
    total_teams bigint,
    average_response_time_hours numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    -- SEC: ensure caller can only query their own stats
    IF auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: cannot access another user''s invoice stats';
    END IF;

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

CREATE OR REPLACE FUNCTION public.cancel_approval_request(
    p_approval_id uuid,
    p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_approval RECORD;
    v_is_member BOOLEAN;
BEGIN
    -- SEC: ensure caller can only act as themselves
    IF auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: cannot act on behalf of another user';
    END IF;

    -- Get the approval request
    SELECT * INTO v_approval
    FROM invoice_approval_requests
    WHERE id = p_approval_id
    AND status = 'pending';

    -- Check if approval exists and is pending
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Approval request not found or not pending';
    END IF;

    -- Check if user has permission to cancel
    -- Either the requester or a member of the account
    IF v_approval.requested_by != p_user_id THEN
        SELECT EXISTS(
            SELECT 1 FROM accounts_memberships
            WHERE account_id = v_approval.account_id
            AND user_id = p_user_id
        ) INTO v_is_member;

        IF NOT v_is_member THEN
            RAISE EXCEPTION 'You do not have permission to cancel this approval request';
        END IF;
    END IF;

    -- Update the approval status
    UPDATE invoice_approval_requests
    SET
        status = 'cancelled',
        responded_at = NOW(),
        response_notes = 'Approval request cancelled'
    WHERE id = p_approval_id;

    -- Create audit trail entry
    INSERT INTO invoice_audit_trail (
        invoice_id,
        table_name,
        record_id,
        action,
        changed_data,
        user_id,
        timestamp
    ) VALUES (
        v_approval.invoice_id,
        'approval_requests',
        p_approval_id,
        'Cancelled',
        jsonb_build_object(
            'approval_type', v_approval.approval_type,
            'approver', v_approval.approver_email
        ),
        p_user_id,
        NOW()
    );

    RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_user_invoice_stats(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_approval_request(UUID, UUID) TO authenticated;