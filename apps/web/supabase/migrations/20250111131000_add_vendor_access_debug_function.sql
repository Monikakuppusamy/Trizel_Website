-- Drop the old function if it exists (from previous migration)
DROP FUNCTION IF EXISTS public.debug_vendor_rate_card_access(uuid, uuid);

-- Create a debug function to check vendor access for rate cards
CREATE OR REPLACE FUNCTION public.debug_vendor_rate_card_access(
  p_rate_card_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
  v_vendor_relationship record;
  v_user_memberships jsonb;
  v_vendor_role_check boolean;
  v_vendor_account_check boolean;
  v_personal_account_check boolean;
BEGIN
  -- Get rate card and vendor relationship details
  SELECT 
    rc.id as rate_card_id,
    rc.rate_card_name,
    rc.approval_status,
    vr.id as vendor_relationship_id,
    vr.shipper_account_id,
    vr.vendor_account_id,
    sa.name as shipper_name,
    va.name as vendor_name,
    va.is_personal_account as vendor_is_personal
  INTO v_vendor_relationship
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  JOIN public.accounts sa ON vr.shipper_account_id = sa.id
  JOIN public.accounts va ON vr.vendor_account_id = va.id
  WHERE rc.id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'error', 'Rate card not found',
      'rate_card_id', p_rate_card_id
    );
  END IF;
  
  -- Get all user memberships
  SELECT jsonb_agg(jsonb_build_object(
    'account_id', am.account_id,
    'account_name', a.name,
    'account_role', am.account_role,
    'is_personal_account', a.is_personal_account
  ))
  INTO v_user_memberships
  FROM public.accounts_memberships am
  JOIN public.accounts a ON am.account_id = a.id
  WHERE am.user_id = p_user_id;
  
  -- Check 1: Member of vendor account
  v_vendor_account_check := EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = v_vendor_relationship.vendor_account_id
    AND user_id = p_user_id
  );
  
  -- Check 2: Has vendor role in shipper account
  v_vendor_role_check := EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = v_vendor_relationship.shipper_account_id
    AND user_id = p_user_id
    AND account_role = 'vendor'
  );
  
  -- Check 3: Personal account is vendor
  v_personal_account_check := EXISTS (
    SELECT 1 FROM public.accounts
    WHERE id = v_vendor_relationship.vendor_account_id
    AND primary_owner_user_id = p_user_id
    AND is_personal_account = true
  );
  
  RETURN jsonb_build_object(
    'rate_card', jsonb_build_object(
      'id', v_vendor_relationship.rate_card_id,
      'name', v_vendor_relationship.rate_card_name,
      'approval_status', v_vendor_relationship.approval_status
    ),
    'vendor_relationship', jsonb_build_object(
      'id', v_vendor_relationship.vendor_relationship_id,
      'shipper_account_id', v_vendor_relationship.shipper_account_id,
      'shipper_name', v_vendor_relationship.shipper_name,
      'vendor_account_id', v_vendor_relationship.vendor_account_id,
      'vendor_name', v_vendor_relationship.vendor_name,
      'vendor_is_personal', v_vendor_relationship.vendor_is_personal
    ),
    'user', jsonb_build_object(
      'id', p_user_id,
      'memberships', v_user_memberships
    ),
    'access_checks', jsonb_build_object(
      'is_member_of_vendor_account', v_vendor_account_check,
      'has_vendor_role_in_shipper', v_vendor_role_check,
      'personal_account_is_vendor', v_personal_account_check,
      'has_access', v_vendor_account_check OR 
                   (v_vendor_role_check AND (v_vendor_account_check OR v_personal_account_check)) OR
                   v_personal_account_check
    )
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.debug_vendor_rate_card_access TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.debug_vendor_rate_card_access IS 'Debug function to check vendor access permissions for a rate card';