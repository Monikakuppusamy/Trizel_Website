-- Fix the vendor relationship creation trigger
-- The original trigger was looking for accounts.id = user_id which is incorrect
-- It should be looking for accounts.primary_owner_user_id = user_id

-- Drop the existing trigger first
DROP TRIGGER IF EXISTS create_vendor_relationship_on_membership ON public.accounts_memberships;

-- Recreate the function with the fix
CREATE OR REPLACE FUNCTION public.check_and_create_vendor_relationship()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vendor_invitation record;
  v_user_email text;
  v_user_account record;
  v_shipper_account record;
  v_vendor_code text;
BEGIN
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

  -- Get the user's personal account (FIX: use primary_owner_user_id)
  SELECT * INTO v_user_account
  FROM public.accounts
  WHERE primary_owner_user_id = NEW.user_id
  AND is_personal_account = true;

  -- If user doesn't have a personal account yet, skip
  IF NOT FOUND THEN
    RAISE NOTICE 'User % does not have a personal account yet', NEW.user_id;
    RETURN NEW;
  END IF;

  -- Generate vendor code
  v_vendor_code := upper(substring(v_vendor_invitation.vendor_name from 1 for 3)) || '-' || 
                   to_char(now(), 'MMDD') || '-' || 
                   substring(md5(random()::text) from 1 for 4);

  -- Create vendor relationship with proper vendor_data including onboarding_completed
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
    vendor_account_id = v_user_account.id
  WHERE id = v_vendor_invitation.id;

  -- Log the vendor relationship creation
  RAISE NOTICE 'Created vendor relationship for % with shipper %', 
    v_user_email, 
    v_shipper_account.name;

  RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER create_vendor_relationship_on_membership
  AFTER INSERT ON public.accounts_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.check_and_create_vendor_relationship();

-- Fix any existing vendor relationships that might be missing onboarding_completed
UPDATE public.vendor_relationships
SET vendor_data = jsonb_set(
  COALESCE(vendor_data, '{}'::jsonb),
  '{onboarding_completed}',
  'false'::jsonb
)
WHERE vendor_data IS NULL OR vendor_data->>'onboarding_completed' IS NULL;