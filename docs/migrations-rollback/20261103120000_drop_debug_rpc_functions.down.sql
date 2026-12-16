/*
 * Rollback for 20261103120000_drop_debug_rpc_functions.sql
 *
 * Both functions are recreated from the text in the repository, but WITHOUT any grant to
 * anon, authenticated or PUBLIC, so this rollback does not reopen the hole.
 * debug_vendor_rate_card_access (from 20250111131000_add_vendor_access_debug_function.sql) is
 * SECURITY DEFINER and reads across tenants for whoever can execute it; the original migration
 * granted it to authenticated, and that GRANT is deliberately NOT repeated. Its only caller, the
 * route app/api/debug-vendor-access, is deleted, so nothing needs the grant. A new function is
 * executable by PUBLIC by default, so each one is explicitly revoked below. Only the owner (and
 * service_role through its own privileges) can run them.
 *
 * debug_line_item_validations is from 20250624120028_fix_invoice_validation_summary.sql, which
 * issued no grant of its own. The COMMENT on debug_vendor_rate_card_access is restored.
 * If production's copies had been edited by hand, this does not restore that state.
 */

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

-- No grant to authenticated (the original had one): a new function is executable by PUBLIC by
-- default, so take that away too.
REVOKE ALL ON FUNCTION public.debug_vendor_rate_card_access(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Add comment
COMMENT ON FUNCTION public.debug_vendor_rate_card_access IS 'Debug function to check vendor access permissions for a rate card';
-- Create a debug function to check line item validations
CREATE OR REPLACE FUNCTION public.debug_line_item_validations(p_invoice_id UUID)
RETURNS TABLE (
    validation_result_id UUID,
    line_item_id UUID,
    expected_amount DECIMAL(12,2),
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        liv.validation_result_id,
        liv.line_item_id,
        liv.expected_amount,
        liv.created_at
    FROM public.line_item_validations liv
    JOIN public.invoice_validation_results ivr ON ivr.id = liv.validation_result_id
    WHERE ivr.invoice_id = p_invoice_id
    ORDER BY liv.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.debug_line_item_validations(uuid) FROM PUBLIC, anon, authenticated;
