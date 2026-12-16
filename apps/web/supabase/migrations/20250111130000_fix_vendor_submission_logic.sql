-- Fix the submit_rate_card_for_approval function logic error

-- Drop the existing function first
DROP FUNCTION IF EXISTS public.submit_rate_card_for_approval(uuid, jsonb);

-- Recreate with corrected logic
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
  v_vendor_relationship record;
  v_approver record;
  v_result jsonb;
  v_has_vendor_access boolean := false;
  v_user_id uuid;
BEGIN
  -- Get current user ID
  v_user_id := auth.uid();
  
  -- Get rate card and vendor relationship details
  SELECT 
    rc.*,
    vr.id as vr_id,
    vr.shipper_account_id,
    vr.vendor_account_id
  INTO v_vendor_relationship
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  WHERE rc.id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Debug logging
  RAISE NOTICE 'Checking access for user % on rate card % with vendor account %', 
    v_user_id, p_rate_card_id, v_vendor_relationship.vendor_account_id;
  
  -- Check 1: User is a member of the vendor account (LSP account)
  IF EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = v_vendor_relationship.vendor_account_id
    AND user_id = v_user_id
  ) THEN
    v_has_vendor_access := true;
    RAISE NOTICE 'User has access via vendor account membership';
  END IF;
  
  -- Check 2: User has vendor role in shipper account AND 
  -- their personal/LSP account is the vendor for this rate card
  IF NOT v_has_vendor_access THEN
    -- First check if user has vendor role in shipper account
    IF EXISTS (
      SELECT 1 FROM public.accounts_memberships
      WHERE account_id = v_vendor_relationship.shipper_account_id
      AND user_id = v_user_id
      AND account_role = 'vendor'
    ) THEN
      RAISE NOTICE 'User has vendor role in shipper account';
      
      -- Now check if user's LSP account matches the vendor account
      -- Get user's LSP/personal account
      IF EXISTS (
        SELECT 1 
        FROM public.accounts a
        WHERE a.id = v_vendor_relationship.vendor_account_id
        AND (
          -- User owns this personal account
          (a.is_personal_account = true AND a.primary_owner_user_id = v_user_id)
          OR
          -- User is a member of this LSP account
          EXISTS (
            SELECT 1 FROM public.accounts_memberships am
            WHERE am.account_id = a.id
            AND am.user_id = v_user_id
          )
        )
      ) THEN
        v_has_vendor_access := true;
        RAISE NOTICE 'User vendor account matches rate card vendor';
      END IF;
    END IF;
  END IF;
  
  -- Check 3: User's personal account is the vendor account
  IF NOT v_has_vendor_access AND EXISTS (
    SELECT 1 FROM public.accounts
    WHERE id = v_vendor_relationship.vendor_account_id
    AND primary_owner_user_id = v_user_id
    AND is_personal_account = true
  ) THEN
    v_has_vendor_access := true;
    RAISE NOTICE 'User personal account is the vendor';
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
    updated_by = v_user_id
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
      v_user_id
    );
  END LOOP;
  
  -- TODO: Send notification emails to approvers
  
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'submitted',
    'message', 'Rate card submitted for approval'
  );
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Error in submit_rate_card_for_approval: %', SQLERRM;
    RAISE;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.submit_rate_card_for_approval IS 'Submit a rate card for approval with support for vendor role access - fixed logic';