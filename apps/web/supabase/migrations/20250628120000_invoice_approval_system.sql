-- Create approval requests table
CREATE TABLE IF NOT EXISTS public.invoice_approval_requests (
    id uuid DEFAULT extensions.uuid_generate_v4() PRIMARY KEY,
    invoice_id uuid REFERENCES public.invoices(id) ON DELETE CASCADE NOT NULL,
    account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
    
    -- Requester info
    requested_by uuid REFERENCES auth.users(id) NOT NULL,
    requested_at timestamptz DEFAULT current_timestamp NOT NULL,
    
    -- Approver info
    approver_email varchar(320) NOT NULL,
    approver_user_id uuid REFERENCES auth.users(id), -- NULL if external approver
    approver_name varchar(255),
    is_team_member boolean DEFAULT false NOT NULL,
    
    -- Approval details
    approval_type varchar(50) NOT NULL CHECK (approval_type IN ('discrepancy_resolution', 'invoice_approval', 'status_change')),
    approval_context jsonb NOT NULL, -- Contains discrepancy details, amounts, etc.
    message text,
    
    -- Status
    status varchar(50) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
    responded_at timestamptz,
    response_notes text,
    
    -- Magic link for external approvers
    magic_token uuid DEFAULT extensions.uuid_generate_v4() UNIQUE,
    token_expires_at timestamptz,
    
    created_at timestamptz DEFAULT current_timestamp NOT NULL,
    updated_at timestamptz DEFAULT current_timestamp NOT NULL
);

-- Extend the existing notifications table for approval-specific needs
-- Add new notification types for approvals
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'approval_request';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'approval_response';

-- Add columns needed for approval notifications
ALTER TABLE public.notifications 
ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
ADD COLUMN IF NOT EXISTS related_entity varchar(50),
ADD COLUMN IF NOT EXISTS related_entity_id uuid;

-- Create team settings extension for approval configuration
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS settings jsonb DEFAULT '{}'::jsonb;

-- Add default approval settings
UPDATE public.accounts 
SET settings = jsonb_set(
    COALESCE(settings, '{}'::jsonb),
    '{approval_link_validity_hours}',
    '48'::jsonb,
    true
)
WHERE settings->>'approval_link_validity_hours' IS NULL;

-- Create indexes
CREATE INDEX idx_approval_requests_invoice_id ON public.invoice_approval_requests(invoice_id);
CREATE INDEX idx_approval_requests_account_id ON public.invoice_approval_requests(account_id);
CREATE INDEX idx_approval_requests_approver_email ON public.invoice_approval_requests(approver_email);
CREATE INDEX idx_approval_requests_status ON public.invoice_approval_requests(status);
CREATE INDEX idx_approval_requests_magic_token ON public.invoice_approval_requests(magic_token) WHERE magic_token IS NOT NULL;

-- Create additional indexes for notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_related_entity ON public.notifications(related_entity, related_entity_id) WHERE related_entity IS NOT NULL;

-- Enable RLS
ALTER TABLE public.invoice_approval_requests ENABLE ROW LEVEL SECURITY;

-- RLS Policies for approval requests
CREATE POLICY "Users can view approval requests for their accounts" ON public.invoice_approval_requests
    FOR SELECT TO authenticated 
    USING (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
        OR approver_email = (SELECT email FROM auth.users WHERE id = auth.uid())
    );

CREATE POLICY "Users can create approval requests for their accounts" ON public.invoice_approval_requests
    FOR INSERT TO authenticated 
    WITH CHECK (
        public.has_permission(auth.uid(), account_id, 'invoices.process'::public.app_permissions)
    );

CREATE POLICY "Approvers can update their approval requests" ON public.invoice_approval_requests
    FOR UPDATE TO authenticated 
    USING (
        approver_email = (SELECT email FROM auth.users WHERE id = auth.uid())
        OR approver_user_id = auth.uid()
    );

-- Additional RLS Policy for user-specific notifications
CREATE POLICY "Users can view their user-specific notifications" ON public.notifications
    FOR SELECT TO authenticated 
    USING (user_id = auth.uid() AND user_id IS NOT NULL);

-- Function to create approval request and send notifications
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

-- Function to process approval response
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
BEGIN
    -- Get current user email
    SELECT email INTO v_user_email FROM auth.users WHERE id = auth.uid();
    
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

-- Function to get pending approvals count for a user
CREATE OR REPLACE FUNCTION public.get_pending_approvals_count(p_user_id uuid)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COUNT(*)::integer
    FROM public.invoice_approval_requests
    WHERE approver_email = (SELECT email FROM auth.users WHERE id = p_user_id)
    AND status = 'pending';
$$;

-- Function to get unread notifications count
CREATE OR REPLACE FUNCTION public.get_unread_notifications_count(p_user_id uuid)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COUNT(*)::integer
    FROM public.notifications
    WHERE user_id = p_user_id
    AND dismissed = false
    AND (expires_at IS NULL OR expires_at > NOW());
$$;

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.create_approval_request TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_approval_response TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_approvals_count TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_unread_notifications_count TO authenticated;