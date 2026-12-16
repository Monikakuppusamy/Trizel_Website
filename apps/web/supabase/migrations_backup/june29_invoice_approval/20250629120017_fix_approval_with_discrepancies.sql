-- Fix approval process for invoices with discrepancies
-- When an invoice has discrepancies, approval should not automatically move it to validated status

-- Update the process_approval_response function to handle discrepancies
CREATE OR REPLACE FUNCTION public.process_approval_response(
    p_approval_id uuid,
    p_approved boolean,
    p_response_notes text DEFAULT NULL,
    p_magic_token uuid DEFAULT NULL
)
RETURNS public.invoice_approval_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_approval public.invoice_approval_requests;
    v_user_email text;
    v_user_id uuid;
    v_has_discrepancies boolean;
BEGIN
    -- Get current user info
    IF p_magic_token IS NOT NULL THEN
        -- For magic token approvals, we'll use the approver_user_id if available
        v_user_id := NULL;
        v_user_email := NULL;
    ELSE
        v_user_id := auth.uid();
        SELECT email INTO v_user_email FROM auth.users WHERE id = v_user_id;
    END IF;
    
    -- Get and lock the approval request
    SELECT * INTO v_approval
    FROM public.invoice_approval_requests
    WHERE id = p_approval_id
    FOR UPDATE;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Approval request not found';
    END IF;
    
    -- Validate access
    IF p_magic_token IS NOT NULL THEN
        -- External approver using magic token
        IF v_approval.magic_token != p_magic_token THEN
            RAISE EXCEPTION 'Invalid approval token';
        END IF;
        
        IF v_approval.token_expires_at < current_timestamp THEN
            -- Update status to expired
            UPDATE public.invoice_approval_requests
            SET status = 'expired',
                updated_at = current_timestamp
            WHERE id = p_approval_id;
            
            RAISE EXCEPTION 'Approval link has expired';
        END IF;
        
        -- Set the email for external approver
        v_user_email := v_approval.approver_email;
    ELSE
        -- Team member approval
        IF v_approval.approver_email != v_user_email THEN
            RAISE EXCEPTION 'You are not authorized to respond to this approval request';
        END IF;
    END IF;
    
    -- Update approval request
    UPDATE public.invoice_approval_requests
    SET status = CASE WHEN p_approved THEN 'approved' ELSE 'rejected' END,
        responded_at = current_timestamp,
        response_notes = p_response_notes,
        updated_at = current_timestamp
    WHERE id = p_approval_id
    RETURNING * INTO v_approval;
    
    -- Create audit trail entry for the approval action
    INSERT INTO public.invoice_audit_trail (
        invoice_id,
        table_name,
        record_id,
        action,
        changed_data,
        user_id,
        timestamp
    ) VALUES (
        v_approval.invoice_id,
        'invoice_approval_requests',
        v_approval.id,
        CASE WHEN p_approved THEN 'Approval Granted' ELSE 'Approval Rejected' END,
        jsonb_build_object(
            'approval_type', v_approval.approval_type,
            'approver_email', v_approval.approver_email,
            'status', CASE WHEN p_approved THEN 'approved' ELSE 'rejected' END,
            'response_notes', p_response_notes,
            'approval_context', v_approval.approval_context
        ),
        COALESCE(v_user_id, v_approval.approver_user_id),
        current_timestamp
    );
    
    -- If approved and it's an invoice approval, check if we can update invoice status
    IF p_approved AND v_approval.approval_type = 'invoice_approval' THEN
        -- Extract the new status from approval context
        DECLARE
            v_new_status text;
            v_can_validate boolean;
        BEGIN
            v_new_status := v_approval.approval_context->>'new_status';
            
            -- Check if invoice has discrepancies
            v_can_validate := public.check_invoice_can_be_validated(v_approval.invoice_id);
            
            IF v_new_status IS NOT NULL THEN
                -- If trying to validate but has discrepancies, keep in processing status
                IF v_new_status = 'validated' AND NOT v_can_validate THEN
                    -- Don't update status, just add a note to audit trail
                    INSERT INTO public.invoice_audit_trail (
                        invoice_id,
                        table_name,
                        record_id,
                        action,
                        changed_data,
                        user_id,
                        timestamp
                    ) VALUES (
                        v_approval.invoice_id,
                        'invoices',
                        v_approval.invoice_id,
                        'Approval Granted (Pending Discrepancy Resolution)',
                        jsonb_build_object(
                            'reason', 'Invoice approved but has unresolved discrepancies',
                            'approved_by', v_approval.approver_email,
                            'approval_id', v_approval.id,
                            'intended_status', v_new_status,
                            'actual_status', 'processing'
                        ),
                        COALESCE(v_user_id, v_approval.approver_user_id),
                        current_timestamp
                    );
                ELSE
                    -- Update invoice status as requested
                    UPDATE public.invoices
                    SET status = v_new_status,
                        updated_at = current_timestamp,
                        updated_by = COALESCE(v_user_id, v_approval.approver_user_id)
                    WHERE id = v_approval.invoice_id;
                    
                    -- Create audit trail for invoice status change
                    INSERT INTO public.invoice_audit_trail (
                        invoice_id,
                        table_name,
                        record_id,
                        action,
                        changed_data,
                        user_id,
                        timestamp
                    ) VALUES (
                        v_approval.invoice_id,
                        'invoices',
                        v_approval.invoice_id,
                        'Status Update via Approval',
                        jsonb_build_object(
                            'old_status', v_approval.approval_context->>'current_status',
                            'new_status', v_new_status,
                            'reason', 'Approved by ' || v_approval.approver_email,
                            'approval_id', v_approval.id
                        ),
                        COALESCE(v_user_id, v_approval.approver_user_id),
                        current_timestamp
                    );
                END IF;
            END IF;
        END;
    END IF;
    
    -- Create notification for requester
    DECLARE
        v_account_slug text;
    BEGIN
        -- Get account slug for the link
        SELECT slug INTO v_account_slug FROM public.accounts WHERE id = v_approval.account_id;
        
        INSERT INTO public.notifications (
            user_id,
            account_id,
            type,
            body,
            link,
            related_entity,
            related_entity_id
        ) VALUES (
            v_approval.requested_by,
            v_approval.requested_by, -- Use user_id for personal notifications
            'info'::notification_type,
            v_approval.approver_email || ' has ' || 
            CASE WHEN p_approved THEN 'approved' ELSE 'rejected' END || 
            ' your request for invoice ' || v_approval.invoice_id::text,
            '/home/' || v_account_slug || '/invoices/' || v_approval.invoice_id,
            'approval_request',
            v_approval.id
        );
    END;
    
    RETURN v_approval;
END;
$$;

-- Add comment explaining the behavior
COMMENT ON FUNCTION public.process_approval_response IS 
'Processes approval responses for invoices. When approving an invoice with unresolved discrepancies, 
the invoice remains in processing status rather than moving to validated status. The approval is 
recorded but validation is deferred until discrepancies are resolved.';