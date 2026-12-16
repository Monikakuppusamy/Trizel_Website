-- Fix the action column length in invoice_audit_trail to accommodate longer action descriptions
ALTER TABLE public.invoice_audit_trail 
ALTER COLUMN action TYPE varchar(50);

-- Update the process_approval_response function to use shorter action names that fit the original constraint
-- or keep the longer descriptive names now that we've expanded the column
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
BEGIN
    -- Get current user if authenticated
    IF auth.uid() IS NOT NULL THEN
        SELECT email, id INTO v_user_email, v_user_id FROM auth.users WHERE id = auth.uid();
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
            RAISE EXCEPTION 'Invalid or expired approval link';
        END IF;
        IF v_approval.token_expires_at < current_timestamp THEN
            RAISE EXCEPTION 'Approval link has expired';
        END IF;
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
    
    -- If approved and it's an invoice approval, update invoice status
    IF p_approved AND v_approval.approval_type = 'invoice_approval' THEN
        -- Extract the new status from approval context
        DECLARE
            v_new_status text;
        BEGIN
            v_new_status := v_approval.approval_context->>'new_status';
            
            IF v_new_status IS NOT NULL THEN
                -- Update invoice status
                UPDATE public.invoices
                SET status = v_new_status::invoice_status,
                    updated_at = current_timestamp
                WHERE id = v_approval.invoice_id;
                
                -- Create audit trail for status change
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
                    'Status Updated',
                    jsonb_build_object(
                        'old_status', (SELECT status FROM public.invoices WHERE id = v_approval.invoice_id),
                        'new_status', v_new_status,
                        'updated_via', 'approval_process',
                        'approval_id', v_approval.id
                    ),
                    COALESCE(v_user_id, v_approval.approver_user_id),
                    current_timestamp
                );
            END IF;
        END;
    END IF;
    
    -- Create notification for the requester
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
        'Your approval request has been ' || 
        CASE WHEN p_approved THEN 'approved' ELSE 'rejected' END ||
        ' by ' || v_approval.approver_name,
        '/home/' || (SELECT slug FROM public.accounts WHERE id = v_approval.account_id) || 
        '/invoices/' || v_approval.invoice_id,
        'approval_response',
        v_approval.id
    );
    
    RETURN v_approval;
END;
$$;

-- Also update the create_approval_request function to use shorter action names for audit trail
CREATE OR REPLACE FUNCTION public.create_approval_request(
    p_invoice_id uuid,
    p_account_id uuid,
    p_approver_emails text[],
    p_approval_type text,
    p_approval_context jsonb,
    p_message text DEFAULT NULL
)
RETURNS SETOF public.invoice_approval_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_approval_request public.invoice_approval_requests;
    v_approver_email text;
    v_approver_user_id uuid;
    v_approver_name text;
    v_is_team_member boolean;
    v_invoice record;
    v_account_slug text;
BEGIN
    -- Get invoice details
    SELECT * INTO v_invoice 
    FROM public.invoices 
    WHERE id = p_invoice_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice not found';
    END IF;
    
    -- Get account slug for notification links
    SELECT slug INTO v_account_slug 
    FROM public.accounts 
    WHERE id = p_account_id;
    
    -- Create approval request for each approver
    FOREACH v_approver_email IN ARRAY p_approver_emails
    LOOP
        -- Check if approver is a team member
        SELECT u.id, acc.name, TRUE
        INTO v_approver_user_id, v_approver_name, v_is_team_member
        FROM auth.users u
        JOIN public.accounts acc ON acc.id = u.id
        WHERE u.email = v_approver_email
        AND EXISTS (
            SELECT 1 FROM public.accounts_memberships
            WHERE account_id = p_account_id
            AND user_id = u.id
        );
        
        IF NOT FOUND THEN
            -- External approver
            v_approver_user_id := NULL;
            v_approver_name := v_approver_email;
            v_is_team_member := FALSE;
        END IF;
        
        -- Create approval request
        INSERT INTO public.invoice_approval_requests (
            invoice_id,
            account_id,
            requested_by,
            approver_email,
            approver_user_id,
            approver_name,
            is_team_member,
            approval_type,
            approval_context,
            message,
            token_expires_at
        ) VALUES (
            p_invoice_id,
            p_account_id,
            auth.uid(),
            v_approver_email,
            v_approver_user_id,
            v_approver_name,
            v_is_team_member,
            p_approval_type,
            p_approval_context,
            p_message,
            CASE WHEN NOT v_is_team_member 
                THEN current_timestamp + interval '7 days' 
                ELSE NULL 
            END
        ) RETURNING * INTO v_approval_request;
        
        -- Create notification for team member approvers only
        IF v_is_team_member THEN
            -- Only send notification if the approver is not the requester
            IF v_approver_user_id != auth.uid() THEN
                
                INSERT INTO public.notifications (
                    user_id,
                    account_id,
                    type,
                    body,
                    link,
                    related_entity,
                    related_entity_id
                ) VALUES (
                    v_approver_user_id,
                    v_approver_user_id, -- Use user_id for personal notifications, not account_id
                    'info'::notification_type,
                    'You have a new approval request for invoice ' || v_invoice.invoice_number,
                    '/home/' || v_account_slug || '/invoices/' || p_invoice_id || '?approval=' || v_approval_request.id,
                    'approval_req', -- Shortened to fit varchar(10) if needed
                    v_approval_request.id
                );
            END IF;
        END IF;
        
        RETURN NEXT v_approval_request;
    END LOOP;
    
    -- Update invoice status to show pending approvals
    UPDATE public.invoices 
    SET status = CASE 
        WHEN status = 'validated' THEN 'validated'
        WHEN status = 'processing' THEN 'processing'
        ELSE status
    END
    WHERE id = p_invoice_id;
    
    -- Create audit trail entry
    INSERT INTO public.invoice_audit_trail (
        invoice_id,
        table_name,
        record_id,
        action,
        changed_data,
        user_id,
        timestamp
    ) VALUES (
        p_invoice_id,
        'invoice_approval_requests',
        p_invoice_id,
        'Approval Req', -- Shortened to fit varchar(10) limit
        jsonb_build_object(
            'approval_type', p_approval_type,
            'approver_count', array_length(p_approver_emails, 1),
            'approvers', p_approver_emails,
            'message', p_message
        ),
        auth.uid(),
        current_timestamp
    );
    
    RETURN;
END;
$$;