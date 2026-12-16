-- Fix the submit_rate_card_for_approval function to remove updated_at reference

-- Drop the existing function
DROP FUNCTION IF EXISTS public.submit_rate_card_for_approval(uuid, jsonb);

-- Recreate without updated_at
CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
  p_rate_card_id uuid,
  p_approvers jsonb -- Array of {email, name, role, sequence}
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rate_card record;
  v_user_id uuid;
  v_has_vendor_access boolean := false;
  v_approver record;
BEGIN
  -- Get current user ID
  v_user_id := auth.uid();
  
  -- Get rate card and vendor relationship details
  SELECT 
    rc.id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id as shipper_account_id,
    vr.id as vendor_relationship_id,
    vr.vendor_account_id,
    vr.vendor_status
  INTO v_rate_card
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  WHERE rc.id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Check if rate card is already submitted
  IF v_rate_card.approval_status != 'draft' THEN
    RAISE EXCEPTION 'Rate card is not in draft status';
  END IF;
  
  -- Check vendor relationship is active
  IF v_rate_card.vendor_status != 'active' THEN
    RAISE EXCEPTION 'Vendor relationship is not active';
  END IF;
  
  -- Access Check: User must be associated with the vendor account
  -- This can be in one of three ways:
  
  -- 1. User's personal account IS the vendor account
  IF EXISTS (
    SELECT 1 FROM public.accounts
    WHERE id = v_rate_card.vendor_account_id
    AND primary_owner_user_id = v_user_id
    AND is_personal_account = true
  ) THEN
    v_has_vendor_access := true;
  END IF;
  
  -- 2. User is a member of the vendor account (for LSP accounts)
  IF NOT v_has_vendor_access AND EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = v_rate_card.vendor_account_id
    AND user_id = v_user_id
  ) THEN
    v_has_vendor_access := true;
  END IF;
  
  -- 3. User has vendor role in shipper account AND is associated with this vendor
  -- (This handles the case where vendor users are added directly to shipper accounts)
  IF NOT v_has_vendor_access AND EXISTS (
    SELECT 1 FROM public.accounts_memberships am
    WHERE am.account_id = v_rate_card.shipper_account_id
    AND am.user_id = v_user_id
    AND am.account_role = 'vendor'
  ) THEN
    -- Additional check: verify this user is associated with the vendor account
    -- Either as owner or member
    IF EXISTS (
      SELECT 1 FROM public.accounts a
      WHERE a.id = v_rate_card.vendor_account_id
      AND (
        (a.is_personal_account = true AND a.primary_owner_user_id = v_user_id)
        OR
        EXISTS (
          SELECT 1 FROM public.accounts_memberships
          WHERE account_id = a.id AND user_id = v_user_id
        )
      )
    ) THEN
      v_has_vendor_access := true;
    END IF;
  END IF;
  
  IF NOT v_has_vendor_access THEN
    RAISE EXCEPTION 'You do not have access to submit this rate card';
  END IF;
  
  -- Update rate card status (removed updated_at and updated_by as they don't exist)
  UPDATE public.rate_cards
  SET 
    approval_status = 'submitted',
    submitted_at = now()
  WHERE id = p_rate_card_id;
  
  -- Clear any existing approvals for this rate card
  DELETE FROM public.rate_card_approvals
  WHERE rate_card_id = p_rate_card_id;
  
  -- Create approval records
  FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
  LOOP
    INSERT INTO public.rate_card_approvals (
      rate_card_id,
      account_id,
      approver_email,
      approver_name,
      approval_role,
      approval_sequence,
      is_final_approver,
      created_by
    ) VALUES (
      p_rate_card_id,
      v_rate_card.shipper_account_id,
      v_approver->>'email',
      v_approver->>'name',
      v_approver->>'role',
      (v_approver->>'sequence')::integer,
      (v_approver->>'is_final')::boolean,
      v_user_id
    );
  END LOOP;
  
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'submitted',
    'message', 'Rate card submitted for approval'
  );
EXCEPTION
  WHEN OTHERS THEN
    -- Log the error for debugging
    RAISE NOTICE 'Error in submit_rate_card_for_approval: % (SQLSTATE: %)', SQLERRM, SQLSTATE;
    RAISE;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.submit_rate_card_for_approval IS 'Submit a rate card for approval - fixed to remove non-existent columns';