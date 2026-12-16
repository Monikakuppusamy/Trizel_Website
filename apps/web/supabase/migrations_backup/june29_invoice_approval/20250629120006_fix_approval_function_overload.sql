-- Fix function overloading issue by dropping all versions and creating a single one
-- Drop all existing versions of the function
DROP FUNCTION IF EXISTS public.create_approval_request(uuid, uuid, text[], character varying, jsonb, text);
DROP FUNCTION IF EXISTS public.create_approval_request(uuid, uuid, text[], text, jsonb, text);

-- Create a single version with consistent parameter types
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
        'Approval Req', -- Shortened to fit varchar(10) limit if not yet fixed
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