-- Add audit trail logging for approval actions

-- Update the process_approval_response function to include audit trail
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

-- Also update the create_approval_request function to add audit trail
CREATE OR REPLACE FUNCTION public.create_approval_request(
    p_invoice_id uuid,
    p_account_id uuid,
    p_approver_emails text[],
    p_approval_type varchar,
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
    v_is_team_member boolean;
    v_validity_hours integer;
    v_invoice record;
BEGIN
    -- Check permissions
    IF NOT public.has_permission(auth.uid(), p_account_id, 'invoices.process'::public.app_permissions) THEN
        RAISE EXCEPTION 'Insufficient permissions to create approval requests';
    END IF;
    
    -- Get invoice details
    SELECT * INTO v_invoice FROM public.invoices WHERE id = p_invoice_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice not found';
    END IF;
    
    -- Get approval link validity from account settings
    SELECT COALESCE((settings->>'approval_link_validity_hours')::integer, 48) 
    INTO v_validity_hours
    FROM public.accounts 
    WHERE id = p_account_id;
    
    -- Create audit trail entry for approval request creation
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
        NULL, -- We don't have the ID yet
        'Approval Request Created',
        jsonb_build_object(
            'approval_type', p_approval_type,
            'approver_count', array_length(p_approver_emails, 1),
            'approvers', p_approver_emails,
            'message', p_message,
            'context', p_approval_context
        ),
        auth.uid(),
        current_timestamp
    );
    
    -- Process each approver
    FOREACH v_approver_email IN ARRAY p_approver_emails
    LOOP
        -- Check if approver is a team member
        SELECT u.id, true
        INTO v_approver_user_id, v_is_team_member
        FROM auth.users u
        INNER JOIN public.accounts_memberships am ON am.user_id = u.id
        WHERE u.email = v_approver_email
        AND am.account_id = p_account_id
        LIMIT 1;
        
        -- Create approval request
        INSERT INTO public.invoice_approval_requests (
            invoice_id,
            account_id,
            requested_by,
            approver_email,
            approver_user_id,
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
            COALESCE(v_is_team_member, false),
            p_approval_type,
            p_approval_context,
            p_message,
            CASE 
                WHEN v_is_team_member THEN NULL
                ELSE current_timestamp + (v_validity_hours || ' hours')::interval
            END
        )
        RETURNING * INTO v_approval_request;
        
        -- Create notification for team members
        IF v_is_team_member AND v_approver_user_id IS NOT NULL THEN
            -- Get account slug for the link
            DECLARE
                v_account_slug text;
            BEGIN
                SELECT slug INTO v_account_slug FROM public.accounts WHERE id = p_account_id;
                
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
                    'approval_request',
                    v_approval_request.id
                );
            END;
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
    
    RETURN;
END;
$$;