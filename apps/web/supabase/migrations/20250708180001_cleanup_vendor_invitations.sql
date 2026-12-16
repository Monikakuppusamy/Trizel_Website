-- Cleanup any vendor invitations that might be stuck due to the account type issue
-- This will help fix any existing vendor relationships that weren't created

-- Function to fix existing vendor invitations where the user has joined but relationship wasn't created
CREATE OR REPLACE FUNCTION public.fix_missing_vendor_relationships()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_record record;
  v_vendor_account record;
  v_vendor_code text;
BEGIN
  -- Find all vendor invitations where the user is a team member but no vendor relationship exists
  FOR v_record IN
    SELECT DISTINCT 
      vi.id as invitation_id,
      vi.shipper_account_id,
      vi.vendor_name,
      vi.vendor_email,
      am.user_id
    FROM public.vendor_invitations vi
    JOIN public.accounts_memberships am ON am.account_id = vi.shipper_account_id
    JOIN auth.users u ON u.id = am.user_id AND u.email = vi.vendor_email
    LEFT JOIN public.vendor_relationships vr ON vr.shipper_account_id = vi.shipper_account_id
      AND vr.vendor_account_id IN (
        SELECT id FROM public.accounts WHERE primary_owner_user_id = am.user_id AND is_personal_account = true
      )
    WHERE vr.id IS NULL
  LOOP
    -- Get the vendor's personal account
    SELECT * INTO v_vendor_account
    FROM public.accounts
    WHERE primary_owner_user_id = v_record.user_id
    AND is_personal_account = true;
    
    IF FOUND THEN
      -- Generate vendor code
      v_vendor_code := upper(substring(v_record.vendor_name from 1 for 3)) || '-' || 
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
        v_record.shipper_account_id,
        v_vendor_account.id,
        COALESCE(v_record.vendor_name, v_vendor_account.name),
        v_vendor_code,
        'active',
        v_record.vendor_email,
        jsonb_build_object(
          'joined_via', 'team_invitation_fix',
          'invitation_id', v_record.invitation_id,
          'joined_at', now(),
          'onboarding_completed', false
        )
      ) ON CONFLICT (shipper_account_id, vendor_account_id) DO NOTHING;
      
      -- Update invitation status if it's still pending
      UPDATE public.vendor_invitations
      SET 
        status = 'accepted',
        responded_at = COALESCE(responded_at, now()),
        vendor_account_id = v_vendor_account.id
      WHERE id = v_record.invitation_id
      AND status = 'pending';
      
      RAISE NOTICE 'Fixed vendor relationship for % with shipper account %', 
        v_record.vendor_email, 
        v_record.shipper_account_id;
    END IF;
  END LOOP;
END;
$$;

-- Run the fix
SELECT public.fix_missing_vendor_relationships();

-- Drop the function after use
DROP FUNCTION public.fix_missing_vendor_relationships();