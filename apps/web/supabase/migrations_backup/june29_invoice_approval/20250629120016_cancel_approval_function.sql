-- Create a function to cancel approval requests
-- This avoids RLS complexity by using a function with proper security

CREATE OR REPLACE FUNCTION public.cancel_approval_request(
    p_approval_id UUID,
    p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_approval RECORD;
    v_is_member BOOLEAN;
BEGIN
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
        -- Check if user is a member of the account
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

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.cancel_approval_request(UUID, UUID) TO authenticated;