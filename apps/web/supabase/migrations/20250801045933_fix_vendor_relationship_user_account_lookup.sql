-- Fix vendor relationship creation - was looking for account id = user_id instead of checking primary_owner_user_id
  -- This was causing vendor relationships to fail when vendors accept team invitations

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

    -- If no vendor invitation found, log and continue
    -- (vendor might have been invited through regular team invitation with vendor role)
    IF NOT FOUND THEN
      RAISE NOTICE 'No vendor invitation found for % at account %, checking for vendor role', v_user_email, NEW.account_id;
    END IF;

    -- Get the shipper account details
    SELECT * INTO v_shipper_account
    FROM public.accounts
    WHERE id = NEW.account_id;

    -- Get the user's personal account - FIX: check primary_owner_user_id not id
    SELECT * INTO v_user_account
    FROM public.accounts
    WHERE primary_owner_user_id = NEW.user_id
    AND is_personal_account = true;

    IF NOT FOUND THEN
      RAISE WARNING 'No personal account found for user % (email: %)', NEW.user_id, v_user_email;
      -- Try without the is_personal_account filter in case account was created differently
      SELECT * INTO v_user_account
      FROM public.accounts
      WHERE primary_owner_user_id = NEW.user_id
      ORDER BY created_at
      LIMIT 1;

      IF NOT FOUND THEN
        RAISE WARNING 'No account found at all for user % (email: %)', NEW.user_id, v_user_email;
        RETURN NEW;
      END IF;
    END IF;

    RAISE NOTICE 'Found account % for user % (email: %)', v_user_account.id, NEW.user_id, v_user_email;

    -- Generate vendor code
    v_vendor_code := upper(substring(
      COALESCE(v_vendor_invitation.vendor_name, v_user_account.name, split_part(v_user_email, '@', 1))
      from 1 for 3
    )) || '-' ||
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
      v_shipper_account.id,
      v_user_account.id,
      COALESCE(v_vendor_invitation.vendor_name, v_user_account.name),
      v_vendor_code,
      'active',
      v_user_email,
      jsonb_build_object(
        'joined_via', CASE
          WHEN v_vendor_invitation.id IS NOT NULL THEN 'vendor_invitation'
          ELSE 'team_invitation'
        END,
        'invitation_id', v_vendor_invitation.id,
        'joined_at', now(),
        'account_type', v_user_account.account_type,
        'is_personal_account', v_user_account.is_personal_account,
        'onboarding_completed', false
      )
    ) ON CONFLICT (shipper_account_id, vendor_account_id)
    DO UPDATE SET
      vendor_status = 'active',
      updated_at = now(),
      vendor_data = public.vendor_relationships.vendor_data ||
        jsonb_build_object(
          'reactivated_at', now()
        );

    -- Update vendor invitation status if it exists
    IF v_vendor_invitation.id IS NOT NULL THEN
      UPDATE public.vendor_invitations
      SET
        status = 'accepted',
        responded_at = now(),
        vendor_account_id = v_user_account.id
      WHERE id = v_vendor_invitation.id;
    END IF;

    -- Log the vendor relationship creation
    RAISE NOTICE 'Created vendor relationship for % with shipper %',
      v_user_email,
      v_shipper_account.name;

    RETURN NEW;
  END;
  $$;

  -- Add comment explaining the fix
  COMMENT ON FUNCTION public.check_and_create_vendor_relationship() IS
  'Creates vendor relationship when vendor with role=vendor joins a shipper team. Fixed to use primary_owner_user_id instead of id when looking up user accounts.';

