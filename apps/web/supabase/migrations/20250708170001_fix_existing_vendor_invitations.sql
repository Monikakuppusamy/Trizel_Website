-- Function to manually fix pending vendor invitations where the vendor has already joined
-- This will create the vendor relationship and update the invitation status

CREATE OR REPLACE FUNCTION public.fix_pending_vendor_invitations()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation record;
  v_vendor_account record;
  v_vendor_code text;
BEGIN
  -- Find all pending invitations where the vendor has already joined as a team member
  FOR v_invitation IN
    SELECT DISTINCT vi.*, am.user_id
    FROM public.vendor_invitations vi
    JOIN public.accounts_memberships am ON am.account_id = vi.shipper_account_id
    JOIN auth.users u ON u.id = am.user_id AND u.email = vi.vendor_email
    WHERE vi.status = 'pending'
  LOOP
    -- Get the vendor's personal account
    SELECT * INTO v_vendor_account
    FROM public.accounts
    WHERE primary_owner_user_id = v_invitation.user_id
    AND is_personal_account = true;
    
    IF FOUND THEN
      -- Generate vendor code
      v_vendor_code := upper(substring(v_invitation.vendor_name from 1 for 3)) || '-' || 
                       to_char(now(), 'MMDD') || '-' || 
                       substring(md5(random()::text) from 1 for 4);
      
      -- Create vendor relationship if it doesn't exist
      INSERT INTO public.vendor_relationships (
        shipper_account_id,
        vendor_account_id,
        vendor_name,
        vendor_code,
        vendor_status,
        primary_contact_email,
        vendor_data
      ) VALUES (
        v_invitation.shipper_account_id,
        v_vendor_account.id,
        COALESCE(v_invitation.vendor_name, v_vendor_account.name),
        v_vendor_code,
        'active',
        v_vendor_account.email,
        jsonb_build_object(
          'joined_via', 'team_invitation',
          'invitation_id', v_invitation.id,
          'joined_at', now(),
          'onboarding_completed', false
        )
      ) ON CONFLICT (shipper_account_id, vendor_account_id) DO NOTHING;
      
      -- Update invitation status
      UPDATE public.vendor_invitations
      SET 
        status = 'accepted',
        responded_at = now(),
        vendor_account_id = v_vendor_account.id
      WHERE id = v_invitation.id;
      
      RAISE NOTICE 'Fixed vendor invitation for % with shipper account %', 
        v_invitation.vendor_email, 
        v_invitation.shipper_account_id;
    END IF;
  END LOOP;
END;
$$;

-- Run the fix function
SELECT public.fix_pending_vendor_invitations();

-- Drop the function after use
DROP FUNCTION public.fix_pending_vendor_invitations();