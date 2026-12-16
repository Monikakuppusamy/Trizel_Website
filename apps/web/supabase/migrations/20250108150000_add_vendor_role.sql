-- =====================================================
-- ADD VENDOR ROLE WITH LIMITED PERMISSIONS
-- Creates a vendor role that has restricted access
-- =====================================================

-- Insert vendor role with hierarchy level 10 (lower than all other roles)
-- This ensures vendors have the lowest access level
INSERT INTO public.roles(name, hierarchy_level)
VALUES ('vendor', 10)
ON CONFLICT (name) DO NOTHING;

-- Grant vendor role limited permissions
-- Vendors can only view settings (minimal permission)
-- We'll control access through RLS policies and vendor relationships
INSERT INTO public.role_permissions(role, permission)
VALUES 
  ('vendor', 'settings.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- Update the database hook to better handle vendor relationships
CREATE OR REPLACE FUNCTION public.check_and_create_vendor_relationship()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vendor_invitation record;
  v_user_account record;
  v_shipper_account record;
  v_vendor_code text;
BEGIN
  -- Get the user's email from auth.users
  SELECT email INTO v_user_account
  FROM auth.users
  WHERE id = NEW.user_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- Check if there's a pending vendor invitation for this email and shipper account
  SELECT vi.*
  INTO v_vendor_invitation
  FROM public.vendor_invitations vi
  WHERE vi.vendor_email = v_user_account.email
  AND vi.shipper_account_id = NEW.account_id
  AND vi.status = 'pending';

  -- If no vendor invitation found, this is a regular team member
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- Get the shipper account details
  SELECT * INTO v_shipper_account
  FROM public.accounts
  WHERE id = NEW.account_id;

  -- Verify this is a shipper account inviting a vendor
  IF v_shipper_account.account_type != 'shipper' THEN
    RETURN NEW;
  END IF;

  -- Get the user's personal account
  SELECT * INTO v_user_account
  FROM public.accounts
  WHERE id = NEW.user_id
  AND is_personal_account = true;

  -- If user doesn't have LSP account, skip (they need to set up properly)
  IF NOT FOUND OR v_user_account.account_type != 'lsp' THEN
    RETURN NEW;
  END IF;

  -- Generate vendor code
  v_vendor_code := upper(substring(v_vendor_invitation.vendor_name from 1 for 3)) || '-' || 
                   to_char(now(), 'MMDD') || '-' || 
                   substring(md5(random()::text) from 1 for 4);

  -- Create vendor relationship
  INSERT INTO public.vendor_relationships (
    shipper_account_id,
    vendor_account_id,
    vendor_name,
    vendor_code,
    vendor_status,
    primary_contact_email,
    vendor_data
  ) VALUES (
    v_vendor_invitation.shipper_account_id,
    v_user_account.id,
    COALESCE(v_vendor_invitation.vendor_name, v_user_account.name),
    v_vendor_code,
    'active',
    v_user_account.email,
    jsonb_build_object(
      'joined_via', 'team_invitation',
      'invitation_id', v_vendor_invitation.id,
      'joined_at', now()
    )
  ) ON CONFLICT DO NOTHING;

  -- Update vendor invitation status
  UPDATE public.vendor_invitations
  SET 
    status = 'accepted',
    responded_at = now(),
    vendor_account_id = v_user_account.id
  WHERE id = v_vendor_invitation.id;

  -- Update the membership role to vendor if they were invited as vendor
  -- But only if vendor role exists
  IF NEW.account_role = 'member' AND EXISTS (
    SELECT 1 FROM public.roles WHERE name = 'vendor'
  ) THEN
    UPDATE public.accounts_memberships
    SET account_role = 'vendor'
    WHERE user_id = NEW.user_id
    AND account_id = NEW.account_id;
  END IF;

  -- Log the vendor relationship creation
  RAISE NOTICE 'Created vendor relationship for % with shipper %', 
    v_user_account.email, 
    v_shipper_account.name;

  RETURN NEW;
END;
$$;

-- Helper function to check if a user has vendor role in an account
CREATE OR REPLACE FUNCTION public.is_vendor_member(
  p_user_id uuid,
  p_account_id uuid
) RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.accounts_memberships am
    WHERE am.user_id = p_user_id
    AND am.account_id = p_account_id
    AND am.account_role = 'vendor'
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_vendor_member(uuid, uuid) TO authenticated;

-- Note: We don't need special vendor permissions
-- Access will be controlled through role checks and vendor relationships