-- Fix the check_and_create_vendor_relationship function
-- Remove the requirement for vendor to have LSP account type
-- Vendor relationship should be created when vendor joins team, regardless of LSP status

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
  v_user_email text;
BEGIN
  -- Only process if the new member has vendor role
  IF NEW.account_role != 'vendor' THEN
    RETURN NEW;
  END IF;

  -- Get the user's email from auth.users
  SELECT email INTO v_user_email
  FROM auth.users
  WHERE id = NEW.user_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- Check if there's a pending vendor invitation for this email and shipper account
  SELECT vi.*
  INTO v_vendor_invitation
  FROM public.vendor_invitations vi
  WHERE vi.vendor_email = v_user_email
  AND vi.shipper_account_id = NEW.account_id
  AND vi.status = 'pending';

  -- If no vendor invitation found, skip
  IF NOT FOUND THEN
    RAISE NOTICE 'No vendor invitation found for % at account %', v_user_email, NEW.account_id;
    RETURN NEW;
  END IF;

  -- Get the shipper account details
  SELECT * INTO v_shipper_account
  FROM public.accounts
  WHERE id = NEW.account_id;

  -- Verify this is a shipper account
  IF v_shipper_account.account_type != 'shipper' THEN
    RAISE NOTICE 'Account % is not a shipper account', NEW.account_id;
    RETURN NEW;
  END IF;

  -- Get the user's personal account
  SELECT * INTO v_user_account
  FROM public.accounts
  WHERE id = NEW.user_id
  AND is_personal_account = true;

  IF NOT FOUND THEN
    RAISE NOTICE 'No personal account found for user %', NEW.user_id;
    RETURN NEW;
  END IF;

  -- Generate vendor code
  v_vendor_code := upper(substring(v_vendor_invitation.vendor_name from 1 for 3)) || '-' || 
                   to_char(now(), 'MMDD') || '-' || 
                   substring(md5(random()::text) from 1 for 4);

  -- Create vendor relationship (vendor doesn't need LSP account)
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
    v_user_email,
    jsonb_build_object(
      'joined_via', 'team_invitation',
      'invitation_id', v_vendor_invitation.id,
      'joined_at', now(),
      'onboarding_completed', false
    )
  ) ON CONFLICT DO NOTHING;

  -- Update vendor invitation status
  UPDATE public.vendor_invitations
  SET 
    status = 'accepted',
    responded_at = now(),
    vendor_account_id = v_user_account.id,
    updated_at = now()
  WHERE id = v_vendor_invitation.id;

  -- Log the vendor relationship creation
  RAISE NOTICE 'Created vendor relationship for % with shipper %', 
    v_user_email, 
    v_shipper_account.name;

  RETURN NEW;
END;
$$;

-- Also create a function to manually fix existing vendor memberships that don't have relationships
CREATE OR REPLACE FUNCTION public.fix_missing_vendor_relationships()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_membership record;
  v_invitation record;
  v_vendor_code text;
  v_user_email text;
  v_count integer := 0;
BEGIN
  -- Find all vendor memberships without corresponding vendor relationships
  FOR v_membership IN
    SELECT am.*, a.email as user_email, a.name as user_name
    FROM public.accounts_memberships am
    JOIN public.accounts a ON a.id = am.user_id
    WHERE am.account_role = 'vendor'
    AND NOT EXISTS (
      SELECT 1 FROM public.vendor_relationships vr
      WHERE vr.vendor_account_id = am.user_id
      AND vr.shipper_account_id = am.account_id
    )
  LOOP
    -- Get user email
    SELECT email INTO v_user_email
    FROM auth.users
    WHERE id = v_membership.user_id;
    
    -- Check for vendor invitation
    SELECT * INTO v_invitation
    FROM public.vendor_invitations
    WHERE vendor_email = COALESCE(v_user_email, v_membership.user_email)
    AND shipper_account_id = v_membership.account_id
    LIMIT 1;
    
    IF FOUND THEN
      -- Generate vendor code
      v_vendor_code := upper(substring(COALESCE(v_invitation.vendor_name, v_membership.user_name) from 1 for 3)) || '-' || 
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
        v_membership.account_id,
        v_membership.user_id,
        COALESCE(v_invitation.vendor_name, v_membership.user_name),
        v_vendor_code,
        'active',
        COALESCE(v_user_email, v_membership.user_email),
        jsonb_build_object(
          'joined_via', 'manual_fix',
          'fixed_at', now(),
          'onboarding_completed', false
        )
      ) ON CONFLICT DO NOTHING;
      
      -- Update invitation if it exists
      IF v_invitation.status = 'pending' THEN
        UPDATE public.vendor_invitations
        SET 
          status = 'accepted',
          responded_at = now(),
          vendor_account_id = v_membership.user_id,
          updated_at = now()
        WHERE id = v_invitation.id;
      END IF;
      
      v_count := v_count + 1;
      RAISE NOTICE 'Fixed vendor relationship for user % in account %', v_membership.user_id, v_membership.account_id;
    END IF;
  END LOOP;
  
  RAISE NOTICE 'Fixed % vendor relationships', v_count;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.fix_missing_vendor_relationships() TO service_role;

-- Don't run the fix automatically during migration to avoid search path issues
-- Run this manually after migration: SELECT public.fix_missing_vendor_relationships();