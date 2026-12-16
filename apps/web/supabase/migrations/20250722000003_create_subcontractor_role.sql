-- =====================================================
-- Create Subcontractor Role
-- =====================================================
-- This migration creates the subcontractor role for LSP-to-LSP relationships,
-- similar to how vendors work in shipper accounts.

-- Insert subcontractor role with hierarchy level 9 (between member and vendor)
INSERT INTO public.roles (name, hierarchy_level, description)
VALUES ('subcontractor', 9, 'Subcontractor LSP with limited access to primary LSP resources')
ON CONFLICT (name) DO NOTHING;

-- Grant basic permissions to subcontractor role
-- Subcontractors can view settings and rate cards, but cannot manage them
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('subcontractor', 'settings.manage') -- Basic access to view their relationship settings
ON CONFLICT (role, permission) DO NOTHING;

-- Create a trigger to automatically create subcontractor relationship when a team member is added with subcontractor role
CREATE OR REPLACE FUNCTION public.create_subcontractor_relationship_on_member_add()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation RECORD;
  v_subcontractor_account RECORD;
  v_relationship_id UUID;
BEGIN
  -- Only proceed if the new member has the 'subcontractor' role
  IF NEW.account_role != 'subcontractor' THEN
    RETURN NEW;
  END IF;
  
  -- Find the user's LSP account
  SELECT a.* INTO v_subcontractor_account
  FROM public.accounts a
  WHERE a.id = NEW.user_id  -- For team accounts, user_id in membership points to account
  AND a.account_type = 'lsp'
  AND a.is_personal_account = false;
  
  -- If not found, try finding via the user's personal account memberships
  IF NOT FOUND THEN
    SELECT a.* INTO v_subcontractor_account
    FROM public.accounts a
    INNER JOIN public.accounts_memberships am ON a.id = am.account_id
    INNER JOIN public.accounts pa ON pa.id = am.user_id AND pa.is_personal_account = true
    WHERE pa.primary_owner_user_id = auth.uid()
    AND a.account_type = 'lsp'
    AND a.is_personal_account = false
    LIMIT 1;
  END IF;
  
  IF NOT FOUND THEN
    -- User doesn't have an LSP account, which is required for subcontractors
    RETURN NEW;
  END IF;
  
  -- Check if there's a pending invitation
  SELECT * INTO v_invitation
  FROM public.subcontractor_invitations
  WHERE primary_lsp_account_id = NEW.account_id
  AND subcontractor_email = (
    SELECT email FROM auth.users WHERE id = NEW.created_by
  )
  AND status = 'pending'
  ORDER BY created_at DESC
  LIMIT 1;
  
  IF FOUND THEN
    -- Update the invitation
    UPDATE public.subcontractor_invitations
    SET 
      status = 'accepted',
      responded_at = NOW(),
      subcontractor_account_id = v_subcontractor_account.id,
      updated_at = NOW(),
      updated_by = NEW.created_by
    WHERE id = v_invitation.id;
  END IF;
  
  -- Check if relationship already exists
  IF NOT EXISTS (
    SELECT 1 FROM public.subcontractor_relationships
    WHERE primary_lsp_account_id = NEW.account_id
    AND subcontractor_account_id = v_subcontractor_account.id
  ) THEN
    -- Create the subcontractor relationship
    INSERT INTO public.subcontractor_relationships (
      primary_lsp_account_id,
      subcontractor_account_id,
      status,
      created_by,
      updated_by
    ) VALUES (
      NEW.account_id,
      v_subcontractor_account.id,
      'active',
      NEW.created_by,
      NEW.created_by
    );
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create the trigger
CREATE TRIGGER create_subcontractor_relationship_on_member_add_trigger
  AFTER INSERT ON public.accounts_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.create_subcontractor_relationship_on_member_add();

-- Update the accept_subcontractor_invitation function to use team membership approach
CREATE OR REPLACE FUNCTION public.accept_subcontractor_invitation(
  p_invitation_token UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation RECORD;
  v_user_account RECORD;
  v_user_id UUID;
  v_team_invitation_id UUID;
  v_result JSONB;
BEGIN
  -- Get the current user ID
  v_user_id := auth.uid();
  
  -- Get the invitation
  SELECT * INTO v_invitation
  FROM public.subcontractor_invitations
  WHERE invitation_token = p_invitation_token
  AND status = 'pending'
  AND expires_at > NOW();
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired invitation';
  END IF;
  
  -- Get the user's LSP account
  SELECT a.* INTO v_user_account
  FROM public.accounts a
  INNER JOIN public.accounts_memberships am ON a.id = am.account_id
  WHERE am.user_id = v_user_id
  AND a.account_type = 'lsp'
  AND a.is_personal_account = false
  LIMIT 1;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You must have an LSP account to accept this invitation';
  END IF;
  
  -- Create a team invitation for the subcontractor role
  INSERT INTO public.invitations (
    account_id,
    account_role,
    inviter_user_id,
    invitee_user_email,
    expires_at
  ) VALUES (
    v_invitation.primary_lsp_account_id,
    'subcontractor',
    v_invitation.created_by,
    v_invitation.subcontractor_email,
    v_invitation.expires_at
  )
  RETURNING id INTO v_team_invitation_id;
  
  -- The actual team membership and relationship creation will be handled by triggers
  -- when the user accepts the team invitation
  
  v_result := jsonb_build_object(
    'success', true,
    'team_invitation_id', v_team_invitation_id,
    'primary_lsp_account_id', v_invitation.primary_lsp_account_id,
    'subcontractor_account_id', v_user_account.id,
    'message', 'Invitation accepted. You will be added to the primary LSP team as a subcontractor.'
  );
  
  RETURN v_result;
END;
$$;

-- Create a function to check if a user is a subcontractor in a specific LSP account
CREATE OR REPLACE FUNCTION public.is_user_subcontractor(
  p_user_id UUID,
  p_primary_lsp_account_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.accounts_memberships am
    WHERE am.user_id = p_user_id
    AND am.account_id = p_primary_lsp_account_id
    AND am.account_role = 'subcontractor'
  );
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.is_user_subcontractor TO authenticated;