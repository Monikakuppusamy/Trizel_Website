-- =====================================================
-- CUSTOMER RELATIONSHIP AUTOMATIC CREATION TRIGGERS
-- Creates customer relationships when invitations are accepted
-- =====================================================

-- Function to automatically create customer relationship when a customer joins an LSP account
CREATE OR REPLACE FUNCTION kit.handle_customer_team_member_added()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_customer_invitation record;
    v_customer_account record;
    v_customer_code text;
BEGIN
    -- Only process if the new member has 'customer' role
    IF NEW.account_role != 'customer' THEN
        RETURN NEW;
    END IF;
    
    -- Get the customer's account (personal or team account)
    SELECT a.* INTO v_customer_account
    FROM public.accounts a
    WHERE a.primary_owner_user_id = NEW.user_id
    LIMIT 1;
    
    IF v_customer_account IS NULL THEN
        RAISE LOG 'No account found for user %', NEW.user_id;
        RETURN NEW;
    END IF;
    
    -- Check if there's a pending customer invitation for this email
    SELECT ci.* INTO v_customer_invitation
    FROM public.customer_invitations ci
    WHERE ci.lsp_account_id = NEW.account_id
    AND ci.customer_email = v_customer_account.email
    AND ci.status = 'pending'
    ORDER BY ci.created_at DESC
    LIMIT 1;
    
    IF v_customer_invitation IS NULL THEN
        RAISE LOG 'No pending customer invitation found for email %', v_customer_account.email;
        RETURN NEW;
    END IF;
    
    -- Generate customer code
    v_customer_code := public.generate_customer_code(NEW.account_id);
    
    -- Create the customer relationship
    INSERT INTO public.customer_relationships (
        lsp_account_id,
        customer_account_id,
        customer_name,
        customer_code,
        customer_status,
        primary_contact_email,
        customer_data,
        created_by
    ) VALUES (
        NEW.account_id,
        v_customer_account.id,
        COALESCE(v_customer_invitation.customer_name, v_customer_account.name),
        v_customer_code,
        'active',
        v_customer_account.email,
        jsonb_build_object(
            'invitation_id', v_customer_invitation.id,
            'joined_at', now()
        ),
        NEW.created_by
    )
    ON CONFLICT (lsp_account_id, customer_account_id) 
    DO UPDATE SET
        customer_status = 'active',
        updated_at = now(),
        updated_by = NEW.created_by;
    
    -- Update the invitation status
    UPDATE public.customer_invitations
    SET status = 'accepted',
        customer_account_id = v_customer_account.id,
        responded_at = now(),
        updated_at = now(),
        updated_by = NEW.created_by
    WHERE id = v_customer_invitation.id;
    
    RAISE LOG 'Customer relationship created for account % with customer %', NEW.account_id, v_customer_account.id;
    
    RETURN NEW;
END;
$$;

-- Create trigger for automatic customer relationship creation
CREATE TRIGGER on_customer_team_member_added
    AFTER INSERT ON public.accounts_memberships
    FOR EACH ROW
    EXECUTE FUNCTION kit.handle_customer_team_member_added();

-- Function to handle customer invitation expiration
CREATE OR REPLACE FUNCTION public.expire_old_customer_invitations()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.customer_invitations
    SET status = 'expired',
        updated_at = now()
    WHERE status = 'pending'
    AND expires_at < now();
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.expire_old_customer_invitations() TO service_role;

-- Function to cancel customer invitation
CREATE OR REPLACE FUNCTION public.cancel_customer_invitation(p_invitation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_lsp_account_id uuid;
    v_status text;
BEGIN
    -- Get invitation details
    SELECT lsp_account_id, status INTO v_lsp_account_id, v_status
    FROM public.customer_invitations
    WHERE id = p_invitation_id;
    
    IF v_lsp_account_id IS NULL THEN
        RAISE EXCEPTION 'Invitation not found';
    END IF;
    
    IF v_status != 'pending' THEN
        RAISE EXCEPTION 'Only pending invitations can be cancelled';
    END IF;
    
    -- Check permissions
    IF NOT public.has_permission(auth.uid(), v_lsp_account_id, 'invites.manage'::public.app_permissions) THEN
        RAISE EXCEPTION 'Insufficient permissions to cancel invitations';
    END IF;
    
    -- Cancel the invitation
    UPDATE public.customer_invitations
    SET status = 'cancelled',
        updated_at = now(),
        updated_by = auth.uid()
    WHERE id = p_invitation_id;
    
    -- Also cancel the corresponding team invitation if it exists
    UPDATE public.invitations
    SET expires_at = now() - interval '1 second'
    WHERE id = p_invitation_id;
    
    RETURN true;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.cancel_customer_invitation(uuid) TO authenticated;

-- Function to resend customer invitation
CREATE OR REPLACE FUNCTION public.resend_customer_invitation(p_invitation_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_invitation record;
    v_new_token uuid;
BEGIN
    -- Get invitation details
    SELECT * INTO v_invitation
    FROM public.customer_invitations
    WHERE id = p_invitation_id;
    
    IF v_invitation IS NULL THEN
        RAISE EXCEPTION 'Invitation not found';
    END IF;
    
    IF v_invitation.status != 'pending' THEN
        RAISE EXCEPTION 'Only pending invitations can be resent';
    END IF;
    
    -- Check permissions
    IF NOT public.has_permission(auth.uid(), v_invitation.lsp_account_id, 'invites.manage'::public.app_permissions) THEN
        RAISE EXCEPTION 'Insufficient permissions to resend invitations';
    END IF;
    
    -- Generate new token
    v_new_token := extensions.uuid_generate_v4();
    
    -- Update the invitation
    UPDATE public.customer_invitations
    SET invitation_token = v_new_token,
        expires_at = now() + interval '30 days',
        updated_at = now(),
        updated_by = auth.uid()
    WHERE id = p_invitation_id;
    
    RETURN v_new_token;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.resend_customer_invitation(uuid) TO authenticated;