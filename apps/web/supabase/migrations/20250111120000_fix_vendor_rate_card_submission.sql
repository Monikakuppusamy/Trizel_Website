-- Fix the submit_rate_card_for_approval function to handle vendor role access

-- Drop the existing function first
DROP FUNCTION IF EXISTS public.submit_rate_card_for_approval(uuid, jsonb);

-- Recreate with updated logic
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
  v_vendor_relationship record;
  v_approver record;
  v_result jsonb;
  v_has_vendor_access boolean := false;
BEGIN
  -- Get rate card details
  SELECT rc.*, vr.shipper_account_id, vr.vendor_account_id
  INTO v_vendor_relationship
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  WHERE rc.id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Check if user has access via vendor account membership
  IF EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = v_vendor_relationship.vendor_account_id
    AND user_id = auth.uid()
  ) THEN
    v_has_vendor_access := true;
  END IF;
  
  -- Check if user has vendor role in shipper account
  IF NOT v_has_vendor_access AND EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = v_vendor_relationship.shipper_account_id
    AND user_id = auth.uid()
    AND account_role = 'vendor'
  ) THEN
    -- Additionally check if this vendor is associated with the vendor account
    IF EXISTS (
      SELECT 1 FROM public.vendor_relationships vr2
      WHERE vr2.id = v_vendor_relationship.vendor_relationship_id
      AND EXISTS (
        SELECT 1 FROM public.accounts_memberships am
        WHERE am.user_id = auth.uid()
        AND am.account_id = vr2.vendor_account_id
      )
    ) THEN
      v_has_vendor_access := true;
    END IF;
  END IF;
  
  -- If still no access, check if user's personal account is the vendor
  IF NOT v_has_vendor_access AND EXISTS (
    SELECT 1 FROM public.accounts
    WHERE id = v_vendor_relationship.vendor_account_id
    AND primary_owner_user_id = auth.uid()
    AND is_personal_account = true
  ) THEN
    v_has_vendor_access := true;
  END IF;
  
  IF NOT v_has_vendor_access THEN
    RAISE EXCEPTION 'You do not have access to submit this rate card';
  END IF;
  
  -- Update rate card status
  UPDATE public.rate_cards
  SET 
    approval_status = 'submitted',
    submitted_at = now(),
    updated_at = now(),
    updated_by = auth.uid()
  WHERE id = p_rate_card_id;
  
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
      v_vendor_relationship.shipper_account_id,
      v_approver->>'email',
      v_approver->>'name',
      v_approver->>'role',
      (v_approver->>'sequence')::integer,
      (v_approver->>'is_final')::boolean,
      auth.uid()
    );
  END LOOP;
  
  -- TODO: Send notification emails to approvers
  
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'submitted',
    'message', 'Rate card submitted for approval'
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.submit_rate_card_for_approval IS 'Submit a rate card for approval with support for vendor role access';