-- Comprehensive fix for vendor invitation acceptance
-- This ensures vendor relationships are created properly for both regular vendors and LSP vendors

-- Drop and recreate the function with better logic
CREATE OR REPLACE FUNCTION public.check_and_create_vendor_relationship()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vendor_invitation record;
  v_user_email text;
  v_vendor_account record;
  v_shipper_account record;
  v_vendor_code text;
  v_user_accounts_count int;
BEGIN
  -- Get the user's email from auth.users
  SELECT email INTO v_user_email
  FROM auth.users
  WHERE id = NEW.user_id;

  IF NOT FOUND THEN
    RAISE NOTICE 'User % not found in auth.users', NEW.user_id;
    RETURN NEW;
  END IF;

  -- Check if there's a pending vendor invitation for this email and shipper account
  SELECT vi.*
  INTO v_vendor_invitation
  FROM public.vendor_invitations vi
  WHERE vi.vendor_email = v_user_email
  AND vi.shipper_account_id = NEW.account_id
  AND vi.status = 'pending';

  -- If no vendor invitation found, this is a regular team member
  IF NOT FOUND THEN
    RAISE NOTICE 'No pending vendor invitation found for % in account %', v_user_email, NEW.account_id;
    RETURN NEW;
  END IF;

  -- Get the shipper account details
  SELECT * INTO v_shipper_account
  FROM public.accounts
  WHERE id = NEW.account_id;

  -- Verify this is a shipper account inviting a vendor
  IF v_shipper_account.account_type != 'shipper' THEN
    RAISE NOTICE 'Account % is not a shipper account (type: %)', NEW.account_id, v_shipper_account.account_type;
    RETURN NEW;
  END IF;

  -- Get the user's accounts (could be personal or LSP)
  SELECT COUNT(*) INTO v_user_accounts_count
  FROM public.accounts
  WHERE primary_owner_user_id = NEW.user_id;

  IF v_user_accounts_count = 0 THEN
    RAISE NOTICE 'User % has no accounts yet', NEW.user_id;
    RETURN NEW;
  END IF;

  -- Get the vendor account - prioritize LSP accounts, then personal accounts
  SELECT * INTO v_vendor_account
  FROM public.accounts
  WHERE primary_owner_user_id = NEW.user_id
  AND (account_type = 'lsp' OR is_personal_account = true)
  ORDER BY 
    CASE WHEN account_type = 'lsp' THEN 0 ELSE 1 END,
    created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE NOTICE 'No suitable vendor account found for user %', NEW.user_id;
    RETURN NEW;
  END IF;

  RAISE NOTICE 'Found vendor account % (type: %, personal: %) for user %', 
    v_vendor_account.id, v_vendor_account.account_type, v_vendor_account.is_personal_account, NEW.user_id;

  -- Generate vendor code
  v_vendor_code := upper(substring(COALESCE(v_vendor_invitation.vendor_name, v_vendor_account.name) from 1 for 3)) || '-' || 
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
    v_vendor_account.id,
    COALESCE(v_vendor_invitation.vendor_name, v_vendor_account.name),
    v_vendor_code,
    'active',
    v_user_email,
    jsonb_build_object(
      'joined_via', 'team_invitation',
      'invitation_id', v_vendor_invitation.id,
      'joined_at', now(),
      'account_type', v_vendor_account.account_type,
      'is_lsp', v_vendor_account.account_type = 'lsp'
    )
  ) ON CONFLICT (shipper_account_id, vendor_account_id) 
  DO UPDATE SET
    vendor_status = 'active',
    updated_at = now(),
    vendor_data = public.vendor_relationships.vendor_data || 
      jsonb_build_object(
        'reactivated_at', now(),
        'reactivated_via', 'team_invitation'
      );

  -- Update vendor invitation status
  UPDATE public.vendor_invitations
  SET 
    status = 'accepted',
    responded_at = now(),
    vendor_account_id = v_vendor_account.id
  WHERE id = v_vendor_invitation.id;

  -- Log the vendor relationship creation
  RAISE NOTICE 'Created/updated vendor relationship for % (account: %) with shipper %', 
    v_user_email, v_vendor_account.id, v_shipper_account.name;

  RETURN NEW;
END;
$$;

-- Also ensure vendor invitations can handle LSP accounts properly
-- Add a function to check if user has any vendor-eligible account
CREATE OR REPLACE FUNCTION public.user_has_vendor_account(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.accounts
    WHERE primary_owner_user_id = p_user_id
    AND (account_type = 'lsp' OR is_personal_account = true)
  );
$$;

GRANT EXECUTE ON FUNCTION public.user_has_vendor_account(uuid) TO authenticated;

-- Update the is_vendor_for_account function to handle all account types
CREATE OR REPLACE FUNCTION public.is_vendor_for_account(
  p_user_id uuid,
  p_account_id uuid
) RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vendor_relationships vr
    JOIN public.accounts va ON va.id = vr.vendor_account_id
    WHERE va.primary_owner_user_id = p_user_id
    AND vr.shipper_account_id = p_account_id
    AND vr.vendor_status = 'active'
  );
$$;

-- Add helpful comments
COMMENT ON FUNCTION public.check_and_create_vendor_relationship() IS 'Creates vendor relationship when vendor accepts team invitation. Handles both personal and LSP vendor accounts.';
COMMENT ON FUNCTION public.user_has_vendor_account(uuid) IS 'Checks if a user has any account that can be used as a vendor (LSP or personal).';