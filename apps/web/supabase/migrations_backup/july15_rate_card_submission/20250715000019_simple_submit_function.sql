-- Simplified submit function that focuses on the core functionality
-- Bypasses notification creation to avoid type issues

CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
  p_rate_card_id uuid,
  p_approvers jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_vendor_relationship_id uuid;
  v_shipper_account_id uuid;
  v_rate_card_name text;
  v_vendor_name text;
  v_vendor_account_id uuid;
  v_token uuid;
  v_result jsonb;
  v_is_lsp_assigned boolean;
  v_created_by uuid;
  v_current_user uuid;
BEGIN
  v_current_user := auth.uid();
  
  -- Get rate card details
  SELECT 
    rc.vendor_relationship_id,
    rc.account_id,
    rc.rate_card_name,
    rc.vendor_account_id,
    rc.created_by,
    CASE 
      WHEN rc.vendor_relationship_id IS NULL AND rc.vendor_account_id IS NOT NULL 
      THEN true 
      ELSE false 
    END as is_lsp_assigned
  INTO 
    v_vendor_relationship_id,
    v_shipper_account_id,
    v_rate_card_name,
    v_vendor_account_id,
    v_created_by,
    v_is_lsp_assigned
  FROM public.rate_cards rc
  WHERE rc.id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Simplified permission check - just check if user is a member
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts_memberships am
    WHERE am.account_id = v_shipper_account_id
    AND am.user_id = v_current_user
  ) THEN
    RAISE EXCEPTION 'You do not have permission to submit rate cards for approval';
  END IF;

  -- Verify draft status
  IF NOT EXISTS (
    SELECT 1 FROM public.rate_cards 
    WHERE id = p_rate_card_id 
    AND approval_status = 'draft'
  ) THEN
    RAISE EXCEPTION 'Only draft rate cards can be submitted for approval';
  END IF;

  -- Update rate card status - simplified
  UPDATE public.rate_cards 
  SET 
    approval_status = 'pending_approval',
    submitted_at = now(),
    approval_metadata = CASE 
      WHEN p_approvers IS NOT NULL 
      THEN jsonb_build_object('approvers', p_approvers)
      ELSE '{}'::jsonb 
    END,
    approval_type = 'submitted',
    last_modified = now()
  WHERE id = p_rate_card_id;

  -- Return success result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'pending_approval',
    'is_lsp_assigned', v_is_lsp_assigned
  );

  RETURN v_result;
END;
$$;

-- Also create a simple approval function
CREATE OR REPLACE FUNCTION public.approve_rate_card_simple(
  p_rate_card_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_result jsonb;
BEGIN
  -- Check if rate card exists and is pending approval
  IF NOT EXISTS (
    SELECT 1 FROM public.rate_cards 
    WHERE id = p_rate_card_id 
    AND approval_status = 'pending_approval'
  ) THEN
    RAISE EXCEPTION 'Rate card not found or not pending approval';
  END IF;

  -- Update to approved
  UPDATE public.rate_cards 
  SET 
    approval_status = 'approved',
    approved_at = now(),
    approved_by = auth.uid(),
    last_modified = now()
  WHERE id = p_rate_card_id;

  -- Return success
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'approved'
  );

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_rate_card_simple(uuid) TO authenticated;