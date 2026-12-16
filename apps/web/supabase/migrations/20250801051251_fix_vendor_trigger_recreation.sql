-- Fix vendor relationship creation when vendor accepts invitation
-- The issue: vendor_account_id is NULL because the trigger can't find the vendor's account

-- Drop existing trigger and function to recreate with better error handling
DROP TRIGGER IF EXISTS create_vendor_relationship_on_membership ON public.accounts_memberships;
DROP FUNCTION IF EXISTS public.check_and_create_vendor_relationship() CASCADE;

-- Create improved function with better account lookup and error handling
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
  v_debug_info jsonb;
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
    RAISE WARNING 'User % not found in auth.users', NEW.user_id;
    RETURN NEW;
  END IF;

  -- Build debug info
  v_debug_info := jsonb_build_object(
    'user_id', NEW.user_id,
    'user_email', v_user_email,
    'account_id', NEW.account_id,
    'role', NEW.account_role
  );

  -- Check for vendor invitation
  SELECT vi.*
  INTO v_vendor_invitation
  FROM public.vendor_invitations vi
  WHERE vi.vendor_email = v_user_email
  AND vi.shipper_account_id = NEW.account_id
  AND vi.status = 'pending';

  -- Log whether invitation was found
  IF NOT FOUND THEN
    v_debug_info := v_debug_info || jsonb_build_object('vendor_invitation_found', false);
    RAISE NOTICE 'No vendor invitation found for % at account %, but user has vendor role', v_user_email, NEW.account_id;
  ELSE
    v_debug_info := v_debug_info || jsonb_build_object(
      'vendor_invitation_found', true,
      'invitation_id', v_vendor_invitation.id
    );
  END IF;

  -- Get the shipper account details
  SELECT * INTO v_shipper_account
  FROM public.accounts
  WHERE id = NEW.account_id;

  -- Try multiple strategies to find the vendor's account
  -- Strategy 1: Look for any account where user is primary owner
  SELECT * INTO v_vendor_account
  FROM public.accounts
  WHERE primary_owner_user_id = NEW.user_id
  ORDER BY
    -- Prefer LSP accounts
    CASE WHEN account_type = 'lsp' THEN 0 ELSE 1 END,
    -- Then non-personal accounts
    CASE WHEN is_personal_account = false THEN 0 ELSE 1 END,
    -- Then by creation date (newest first)
    created_at DESC
  LIMIT 1;

  -- If no account found, check if user just created and account might not exist yet
  IF NOT FOUND THEN
    -- Check if this user was just created (within last minute)
    IF EXISTS (
      SELECT 1 FROM auth.users 
      WHERE id = NEW.user_id 
      AND created_at > NOW() - INTERVAL '1 minute'
    ) THEN
      -- User was just created, their personal account might not exist yet
      -- The setup_new_user trigger should create it, but there might be a race condition
      RAISE NOTICE 'User % was just created, waiting for account creation', NEW.user_id;
      
      -- Try to wait a bit and check again
      PERFORM pg_sleep(0.5);
      
      SELECT * INTO v_vendor_account
      FROM public.accounts
      WHERE primary_owner_user_id = NEW.user_id
      LIMIT 1;
    END IF;
  END IF;

  -- If still no account found, log detailed information
  IF v_vendor_account.id IS NULL THEN
    v_debug_info := v_debug_info || jsonb_build_object(
      'vendor_account_found', false,
      'accounts_for_user', (
        SELECT COUNT(*) FROM public.accounts WHERE primary_owner_user_id = NEW.user_id
      )
    );
    
    RAISE WARNING 'No account found for vendor user %. Debug info: %', NEW.user_id, v_debug_info;
    
    -- Don't fail the entire invitation acceptance, just skip vendor relationship creation
    -- The vendor can still access the team, and relationship can be created later
    RETURN NEW;
  END IF;

  v_debug_info := v_debug_info || jsonb_build_object(
    'vendor_account_found', true,
    'vendor_account_id', v_vendor_account.id,
    'vendor_account_type', v_vendor_account.account_type,
    'vendor_account_name', v_vendor_account.name
  );

  RAISE NOTICE 'Found vendor account % for user %. Debug info: %', 
    v_vendor_account.id, NEW.user_id, v_debug_info;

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
        'shipper_account_type', v_shipper_account.account_type,
        'debug_info', v_debug_info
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
          END,
          'last_debug_info', v_debug_info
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
    RAISE NOTICE 'Successfully created/updated vendor relationship for % (account: %) with shipper %',
      v_user_email, v_vendor_account.id, v_shipper_account.name;

  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Failed to create vendor relationship. Error: %, SQLSTATE: %, Debug info: %', 
      SQLERRM, SQLSTATE, v_debug_info;
    -- Don't re-raise to avoid failing the entire invitation acceptance
    -- The vendor can still access the team
  END;

  RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER create_vendor_relationship_on_membership
AFTER INSERT ON public.accounts_memberships
FOR EACH ROW
EXECUTE FUNCTION public.check_and_create_vendor_relationship();

-- Add comment explaining the improvements
COMMENT ON FUNCTION public.check_and_create_vendor_relationship() IS
'Creates vendor relationship when vendor accepts invitation. Improved version with:
- Better error handling that doesn''t fail the entire invitation acceptance
- Detailed debug logging to help diagnose issues
- Handles race condition where user account might not exist yet
- Falls back gracefully if vendor account cannot be found';

-- Drop existing function if it exists with different signature
DROP FUNCTION IF EXISTS public.fix_missing_vendor_relationships();

-- Also create a function to manually create vendor relationships for existing vendors
-- This can be used to fix any vendors who accepted invitations but don't have relationships
CREATE OR REPLACE FUNCTION public.fix_missing_vendor_relationships()
RETURNS TABLE (
  user_id uuid,
  user_email text,
  shipper_account_id uuid,
  vendor_account_id uuid,
  status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_member record;
  v_vendor_account record;
  v_vendor_code text;
  v_status text;
BEGIN
  -- Find all vendor members without vendor relationships
  FOR v_member IN
    SELECT 
      am.user_id,
      am.account_id as shipper_account_id,
      u.email,
      a.name as shipper_name
    FROM public.accounts_memberships am
    JOIN auth.users u ON u.id = am.user_id
    JOIN public.accounts a ON a.id = am.account_id
    WHERE am.account_role = 'vendor'
    AND NOT EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.shipper_account_id = am.account_id
      AND vr.primary_contact_email = u.email
    )
  LOOP
    -- Find vendor's account
    SELECT * INTO v_vendor_account
    FROM public.accounts
    WHERE primary_owner_user_id = v_member.user_id
    ORDER BY
      CASE WHEN account_type = 'lsp' THEN 0 ELSE 1 END,
      CASE WHEN is_personal_account = false THEN 0 ELSE 1 END,
      created_at DESC
    LIMIT 1;

    IF v_vendor_account.id IS NOT NULL THEN
      -- Generate vendor code
      v_vendor_code := upper(substring(
        COALESCE(v_vendor_account.name, split_part(v_member.email, '@', 1))
        from 1 for 3)) || '-' ||
        to_char(now(), 'MMDD') || '-' ||
        substring(md5(random()::text) from 1 for 4);

      BEGIN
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
          v_member.shipper_account_id,
          v_vendor_account.id,
          v_vendor_account.name,
          v_vendor_code,
          'active',
          v_member.email,
          jsonb_build_object(
            'joined_via', 'manual_fix',
            'fixed_at', now(),
            'account_type', v_vendor_account.account_type
          )
        );
        
        v_status := 'created';
      EXCEPTION WHEN OTHERS THEN
        v_status := 'error: ' || SQLERRM;
      END;
    ELSE
      v_status := 'no_vendor_account_found';
    END IF;

    -- Return result
    user_id := v_member.user_id;
    user_email := v_member.email;
    shipper_account_id := v_member.shipper_account_id;
    vendor_account_id := v_vendor_account.id;
    status := v_status;
    RETURN NEXT;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fix_missing_vendor_relationships() TO service_role;

-- Run the fix function to create any missing vendor relationships
-- (Commented out - run manually if needed)
-- SELECT * FROM public.fix_missing_vendor_relationships();