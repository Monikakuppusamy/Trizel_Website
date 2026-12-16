-- Fix vendor invitation for users whose personal accounts have account_type set (e.g., 'shipper')
  -- This updates the existing trigger to handle ALL account types, not just LSP or is_personal_account=true

  -- Drop and recreate the function to handle all account types
  DROP FUNCTION IF EXISTS public.check_and_create_vendor_relationship() CASCADE;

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
    v_member_role text;
    v_is_vendor_role boolean := false;
  BEGIN
    -- Get the user's email from auth.users
    SELECT email INTO v_user_email
    FROM auth.users
    WHERE id = NEW.user_id;

    IF NOT FOUND THEN
      RAISE NOTICE 'User % not found in auth.users', NEW.user_id;
      RETURN NEW;
    END IF;

    -- Get member role
    v_member_role := NEW.account_role;

    -- Check if this is a vendor role (from regular invitations)
    IF v_member_role = 'vendor' THEN
      v_is_vendor_role := true;
      RAISE NOTICE 'Member added with vendor role through regular invitation';
    END IF;

    -- Check for vendor invitation in vendor_invitations table
    SELECT vi.*
    INTO v_vendor_invitation
    FROM public.vendor_invitations vi
    WHERE vi.vendor_email = v_user_email
    AND vi.shipper_account_id = NEW.account_id
    AND vi.status = 'pending';

    -- If no vendor invitation and not vendor role, this is a regular team member
    IF NOT FOUND AND NOT v_is_vendor_role THEN
      RAISE NOTICE 'No vendor invitation found and not vendor role for % in account %', v_user_email, NEW.account_id;
      RETURN NEW;
    END IF;

    -- Get the shipper account details
    SELECT * INTO v_shipper_account
    FROM public.accounts
    WHERE id = NEW.account_id;

    -- Get the vendor account - ANY account owned by the user
    -- KEY CHANGE: Now looks for ANY account, not filtered by type
    SELECT * INTO v_vendor_account
    FROM public.accounts
    WHERE primary_owner_user_id = NEW.user_id
    ORDER BY
      -- Prefer LSP accounts first
      CASE WHEN account_type = 'lsp' THEN 0 ELSE 1 END,
      -- Then personal accounts
      CASE WHEN is_personal_account = true THEN 0 ELSE 1 END,
      -- Then by creation date
      created_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE WARNING 'No account found for user %. This should not happen.', NEW.user_id;
      RETURN NEW;
    END IF;

    RAISE NOTICE 'Found vendor account % (type: %, personal: %) for user %',
      v_vendor_account.id, v_vendor_account.account_type, v_vendor_account.is_personal_account, NEW.user_id;

    -- Generate vendor code
    v_vendor_code := upper(substring(
      COALESCE(
        v_vendor_invitation.vendor_name,
        v_vendor_account.name,
        split_part(v_user_email, '@', 1)
      ) from 1 for 3)) || '-' ||
      to_char(now(), 'MMDD') || '-' ||
      substring(md5(random()::text) from 1 for 4);

    -- Create vendor relationship
    BEGIN
      INSERT INTO public.vendor_relationships (
        shipper_account_id,
        vendor_account_id,
        vendor_name,
        vendor_code,
        vendor_status,
        primary_contact_email,
        vendor_data
      ) VALUES (
        NEW.account_id,
        v_vendor_account.id,
        COALESCE(v_vendor_invitation.vendor_name, v_vendor_account.name),
        v_vendor_code,
        'active',
        v_user_email,
        jsonb_build_object(
          'joined_via', CASE
            WHEN v_vendor_invitation.id IS NOT NULL THEN 'vendor_invitation'
            ELSE 'team_invitation_vendor_role'
          END,
          'invitation_id', v_vendor_invitation.id,
          'joined_at', now(),
          'account_type', v_vendor_account.account_type,
          'is_personal_account', v_vendor_account.is_personal_account,
          'is_lsp', v_vendor_account.account_type = 'lsp',
          'shipper_account_type', v_shipper_account.account_type
        )
      ) ON CONFLICT (shipper_account_id, vendor_account_id)
      DO UPDATE SET
        vendor_status = 'active',
        updated_at = now(),
        vendor_data = public.vendor_relationships.vendor_data ||
          jsonb_build_object(
            'reactivated_at', now(),
            'reactivated_via', CASE
              WHEN v_vendor_invitation.id IS NOT NULL THEN 'vendor_invitation'
              ELSE 'team_invitation_vendor_role'
            END
          );

      -- Update vendor invitation status if it exists
      IF v_vendor_invitation.id IS NOT NULL THEN
        UPDATE public.vendor_invitations
        SET
          status = 'accepted',
          responded_at = now(),
          vendor_account_id = v_vendor_account.id
        WHERE id = v_vendor_invitation.id;
      END IF;

      -- Log the vendor relationship creation
      RAISE NOTICE 'Created/updated vendor relationship for % (account: %) with shipper %',
        v_user_email, v_vendor_account.id, v_shipper_account.name;

    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Failed to create vendor relationship: %', SQLERRM;
      RAISE;  -- Re-raise to see the actual error
    END;

    RETURN NEW;
  END;
  $$;

  -- Recreate the trigger
  CREATE TRIGGER create_vendor_relationship_on_membership
  AFTER INSERT ON public.accounts_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.check_and_create_vendor_relationship();

  -- Helper function to get vendor account for dashboard
  CREATE OR REPLACE FUNCTION public.get_vendor_account_for_relationship(
    p_user_id uuid,
    p_shipper_account_id uuid
  )
  RETURNS TABLE (
    vendor_account_id uuid,
    vendor_account_name text,
    vendor_account_type text,
    is_personal_account boolean,
    vendor_relationship_id uuid
  )
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path = ''
  AS $$
    SELECT
      a.id as vendor_account_id,
      a.name as vendor_account_name,
      a.account_type as vendor_account_type,
      a.is_personal_account,
      vr.id as vendor_relationship_id
    FROM public.accounts a
    LEFT JOIN public.vendor_relationships vr
      ON vr.vendor_account_id = a.id
      AND vr.shipper_account_id = p_shipper_account_id
    WHERE a.primary_owner_user_id = p_user_id
    ORDER BY
      -- Prefer accounts with existing relationships
      CASE WHEN vr.id IS NOT NULL THEN 0 ELSE 1 END,
      -- Then LSP accounts
      CASE WHEN a.account_type = 'lsp' THEN 0 ELSE 1 END,
      -- Then personal accounts
      CASE WHEN a.is_personal_account = true THEN 0 ELSE 1 END,
      -- Then by creation date
      a.created_at DESC
    LIMIT 1;
  $$;

  GRANT EXECUTE ON FUNCTION public.get_vendor_account_for_relationship(uuid, uuid) TO authenticated;

  -- Update comment
  COMMENT ON FUNCTION public.check_and_create_vendor_relationship() IS
  'Creates vendor relationship when vendor accepts invitation. Works with any account type including personal accounts with specific account_type values.';

