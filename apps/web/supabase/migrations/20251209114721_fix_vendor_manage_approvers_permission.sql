-- Fix vendor manage approvers permission check
-- The issue: Personal accounts don't have accounts_memberships records,
-- so the permission check for vendors fails when vendor_account_id is a personal account.
--
-- Solution: Check either:
-- 1. User is a member of the vendor_account_id (for team vendor accounts)
-- 2. User is the primary_owner of the vendor_account_id (for personal accounts)

CREATE OR REPLACE FUNCTION public.update_rate_card_approvers(
  p_rate_card_id uuid,
  p_approvers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_account_id uuid;
  v_vendor_relationship_id uuid;
  v_partner_relationship_id uuid;
  v_vendor_account_id uuid;
  v_result jsonb;
  v_approver jsonb;
  v_user_id uuid;
  v_token uuid;
  v_current_user uuid;
  v_is_lsp_assigned boolean;
BEGIN
  v_current_user := auth.uid();

  -- Get rate card details
  SELECT
    account_id,
    vendor_relationship_id,
    partner_relationship_id,
    vendor_account_id,
    CASE
      WHEN vendor_relationship_id IS NULL AND vendor_account_id IS NOT NULL
      THEN true
      ELSE false
    END as is_lsp_assigned
  INTO v_account_id, v_vendor_relationship_id, v_partner_relationship_id, v_vendor_account_id, v_is_lsp_assigned
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Check permissions based on rate card type
  -- Partner cards: user must be the partner
  IF v_partner_relationship_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.partner_relationships
      WHERE id = v_partner_relationship_id
      AND partner_user_id = v_current_user
    ) AND NOT public.has_permission(v_current_user, v_account_id, 'rate_cards.manage'::public.app_permissions) THEN
      RAISE EXCEPTION 'You do not have permission to manage approvers for this rate card';
    END IF;
  -- Vendor cards: user must be from vendor account
  -- FIXED: Check both accounts_memberships (for team accounts) AND primary_owner_user_id (for personal accounts)
  ELSIF v_vendor_relationship_id IS NOT NULL THEN
    IF NOT (
      -- Shipper with manage permission
      public.has_permission(v_current_user, v_account_id, 'rate_cards.manage'::public.app_permissions)
      OR
      -- Vendor who owns the rate card (check both team and personal accounts)
      EXISTS (
        SELECT 1
        FROM public.vendor_relationships vr
        LEFT JOIN public.accounts_memberships am ON am.account_id = vr.vendor_account_id
        LEFT JOIN public.accounts a ON a.id = vr.vendor_account_id
        WHERE vr.id = v_vendor_relationship_id
        AND (
          -- Either user is a member of the vendor account (team accounts)
          am.user_id = v_current_user
          OR
          -- Or user is the primary owner of the vendor account (personal accounts)
          a.primary_owner_user_id = v_current_user
        )
      )
    ) THEN
      RAISE EXCEPTION 'You do not have permission to manage approvers for this rate card';
    END IF;
  -- LSP-assigned cards: user must be from LSP account or the assigned vendor
  ELSIF v_is_lsp_assigned THEN
    IF NOT (
      -- LSP/Shipper with manage permission
      public.has_permission(v_current_user, v_account_id, 'rate_cards.manage'::public.app_permissions)
      OR
      -- Vendor who is assigned to this rate card (check both team and personal accounts)
      EXISTS (
        SELECT 1 FROM public.accounts a
        LEFT JOIN public.accounts_memberships am ON am.account_id = a.id
        WHERE a.id = v_vendor_account_id
        AND (
          am.user_id = v_current_user
          OR
          a.primary_owner_user_id = v_current_user
        )
      )
    ) THEN
      RAISE EXCEPTION 'You do not have permission to manage approvers for this rate card';
    END IF;
  ELSE
    -- For rate cards without vendor relationship, check shipper permission
    IF NOT public.has_permission(v_current_user, v_account_id, 'rate_cards.manage'::public.app_permissions) THEN
      RAISE EXCEPTION 'You do not have permission to manage approvers for this rate card';
    END IF;
  END IF;

  -- Delete existing approvals
  DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

  -- Insert new approvers
  FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
  LOOP
    v_token := extensions.uuid_generate_v4();

    -- Try to find user by email
    SELECT id INTO v_user_id
    FROM auth.users
    WHERE email = v_approver->>'email';

    INSERT INTO public.rate_card_approvals (
      rate_card_id,
      account_id,
      approver_email,
      approver_name,
      approval_role,
      approval_sequence,
      is_final_approver,
      approval_status,
      approval_token,
      approver_user_id,
      token_expires_at,
      created_at,
      created_by
    ) VALUES (
      p_rate_card_id,
      v_account_id,
      v_approver->>'email',
      v_approver->>'name',
      v_approver->>'role',
      (v_approver->>'sequence')::int,
      (v_approver->>'is_final')::boolean,
      'pending',
      v_token,
      v_user_id,
      NOW() + INTERVAL '7 days',
      now(),
      v_current_user
    );
  END LOOP;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approvers_updated', jsonb_array_length(p_approvers)
  );

  RETURN v_result;

EXCEPTION
  WHEN OTHERS THEN
    -- Log error and return failure
    RAISE WARNING 'Error in update_rate_card_approvers: %', SQLERRM;
    RETURN jsonb_build_object(
      'success', false,
      'message', SQLERRM
    );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.update_rate_card_approvers(uuid, jsonb) TO authenticated;

COMMENT ON FUNCTION public.update_rate_card_approvers IS 'Updates approvers for a rate card. Fixed to handle both team and personal vendor accounts.';
