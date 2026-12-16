-- Fix LSP-assigned rate card submission permission check
-- Bug: For LSP-assigned cards (vendor_relationship_id IS NULL, vendor_account_id IS NOT NULL),
-- the permission check was checking if the user is a member of v_shipper_account_id (rc.account_id = customer account)
-- instead of v_vendor_account_id (rc.vendor_account_id = LSP account).
-- The LSP user needs to submit for approval to the customer, so the check should verify
-- they belong to the LSP account, not the customer account.

CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
  p_rate_card_id uuid,
  p_approvers jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vendor_relationship_id uuid;
  v_partner_relationship_id uuid;
  v_shipper_account_id uuid;
  v_rate_card_name text;
  v_vendor_name text;
  v_vendor_account_id uuid;
  v_approval_id uuid;
  v_approver jsonb;
  v_user_id uuid;
  v_email_sent boolean := false;
  v_token uuid;
  v_result jsonb;
  v_is_lsp_assigned boolean;
  v_is_partner_card boolean;
  v_created_by uuid;
  v_current_user uuid;
  v_approval_type varchar;
  v_approval_metadata jsonb;
  v_current_approval_status text;
BEGIN
  v_current_user := auth.uid();

  -- Get rate card details including partner relationship and approval_metadata
  SELECT
    rc.vendor_relationship_id,
    rc.partner_relationship_id,
    rc.account_id,
    rc.rate_card_name,
    rc.vendor_account_id,
    rc.created_by,
    rc.approval_metadata,
    rc.approval_status,
    CASE
      WHEN rc.partner_relationship_id IS NOT NULL THEN true
      ELSE false
    END as is_partner_card,
    CASE
      WHEN rc.vendor_relationship_id IS NULL AND rc.vendor_account_id IS NOT NULL
      THEN true
      ELSE false
    END as is_lsp_assigned,
    CASE
      -- Partner rate cards - get name from partner's account
      WHEN rc.partner_relationship_id IS NOT NULL THEN
        COALESCE(
          (SELECT name FROM public.accounts
           WHERE primary_owner_user_id = pr.partner_user_id
           AND is_personal_account = true),
          pr.partner_code,
          'Partner'
        )
      -- Vendor relationship rate cards
      WHEN rc.vendor_relationship_id IS NOT NULL THEN
        COALESCE(vr.vendor_name, rc.vendor_name)
      -- LSP-assigned rate cards
      ELSE
        rc.vendor_name
    END
  INTO
    v_vendor_relationship_id,
    v_partner_relationship_id,
    v_shipper_account_id,
    v_rate_card_name,
    v_vendor_account_id,
    v_created_by,
    v_approval_metadata,
    v_current_approval_status,
    v_is_partner_card,
    v_is_lsp_assigned,
    v_vendor_name
  FROM public.rate_cards rc
  LEFT JOIN public.vendor_relationships vr ON vr.id = rc.vendor_relationship_id
  LEFT JOIN public.partner_relationships pr ON pr.id = rc.partner_relationship_id
  WHERE rc.id = p_rate_card_id;

  -- Check if rate card exists
  IF v_rate_card_name IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Rate card not found'
    );
  END IF;

  -- Check if rate card needs review
  IF v_approval_metadata IS NOT NULL AND (v_approval_metadata->>'needs_review')::boolean = true THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This rate card has been flagged for review. Please resolve all validation warnings before submitting for approval.',
      'error_code', 'NEEDS_REVIEW'
    );
  END IF;

  -- Determine approval type based on rate card type
  IF v_is_partner_card THEN
    v_approval_type := 'partner_rate_card';
  ELSIF v_vendor_relationship_id IS NOT NULL THEN
    v_approval_type := 'vendor_rate_card';
  ELSE
    v_approval_type := 'lsp_rate_card';
  END IF;

  -- Verify user has permission to submit this rate card
  -- Partner cards: user must be the partner
  IF v_is_partner_card THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.partner_relationships
      WHERE id = v_partner_relationship_id
      AND partner_user_id = v_current_user
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'You do not have permission to submit this partner rate card'
      );
    END IF;
  -- Vendor cards: user must be from vendor account
  -- Check both accounts_memberships (for team accounts) AND primary_owner_user_id (for personal accounts)
  ELSIF v_vendor_relationship_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.vendor_relationships vr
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
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'You do not have permission to submit this vendor rate card'
      );
    END IF;
  -- LSP-assigned cards: user must be from the LSP/vendor account (v_vendor_account_id), NOT the customer account
  -- FIXED: Was incorrectly checking v_shipper_account_id (customer), now checks v_vendor_account_id (LSP)
  ELSIF v_is_lsp_assigned THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.accounts_memberships
      WHERE account_id = v_vendor_account_id
      AND user_id = v_current_user
    ) AND NOT EXISTS (
      SELECT 1 FROM public.accounts
      WHERE id = v_vendor_account_id
      AND primary_owner_user_id = v_current_user
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'You do not have permission to submit this rate card'
      );
    END IF;
  END IF;

  -- Update rate card status
  UPDATE public.rate_cards
  SET
    approval_status = 'submitted',
    submitted_at = NOW(),
    last_modified = NOW()
  WHERE id = p_rate_card_id;

  -- Clear any existing approvals for this rate card
  DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

  -- Process approvers if provided
  IF p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 THEN
    FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
    LOOP
      -- Generate unique token for this approval
      v_token := extensions.uuid_generate_v4();

      -- Check if approver is a user in the system
      SELECT id INTO v_user_id
      FROM auth.users
      WHERE email = v_approver->>'email';

      -- Insert approval record with all required fields
      INSERT INTO public.rate_card_approvals (
        rate_card_id,
        account_id,
        approval_type,
        approval_token,
        approver_email,
        approver_name,
        approval_role,
        approval_sequence,
        is_final_approver,
        approval_status,
        approver_user_id,
        token_expires_at,
        created_by
      ) VALUES (
        p_rate_card_id,
        v_shipper_account_id,
        v_approval_type,
        v_token,
        v_approver->>'email',
        v_approver->>'name',
        v_approver->>'role',
        (v_approver->>'sequence')::integer,
        (v_approver->>'is_final')::boolean,
        'pending',
        v_user_id,
        NOW() + INTERVAL '7 days',
        v_current_user
      ) RETURNING id INTO v_approval_id;

      -- Create notification for team member approvers
      IF v_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
          account_id,
          user_id,
          type,
          title,
          body,
          link,
          channel,
          dismissed,
          expires_at
        ) VALUES (
          v_shipper_account_id,
          v_user_id,
          'approval_request'::public.notification_type,
          'Rate Card Approval Request',
          format('Rate card "%s" from %s requires your approval', v_rate_card_name, v_vendor_name),
          format('/rate-cards/%s/approve?token=%s', p_rate_card_id, v_token),
          'in_app'::public.notification_channel,
          false,
          NOW() + INTERVAL '7 days'
        );
      END IF;

      -- Queue email for external approvers or all approvers
      IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'email_queue' AND table_schema = 'public') THEN
        INSERT INTO public.email_queue (
          to_email,
          subject,
          body,
          template_id,
          template_data,
          status
        ) VALUES (
          v_approver->>'email',
          format('Rate Card Approval Request: %s', v_rate_card_name),
          format('You have been requested to approve the rate card "%s" from %s. Please click the link to review and approve.', v_rate_card_name, v_vendor_name),
          'rate-card-approval-request',
          jsonb_build_object(
            'approver_name', v_approver->>'name',
            'rate_card_name', v_rate_card_name,
            'vendor_name', v_vendor_name,
            'approval_link', format('%s/rate-cards/%s/approve?token=%s',
              COALESCE(current_setting('app.base_url', true), 'http://localhost:3000'),
              p_rate_card_id,
              v_token),
            'expires_at', (NOW() + INTERVAL '7 days')::text
          ),
          'pending'
        );
      END IF;

      v_email_sent := true;
    END LOOP;
  END IF;

  -- Return success response
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approval_status', 'submitted',
    'approvers_count', COALESCE(jsonb_array_length(p_approvers), 0),
    'emails_queued', v_email_sent
  );

EXCEPTION
  WHEN OTHERS THEN
    -- Log error and return failure
    RAISE WARNING 'Error in submit_rate_card_for_approval: %', SQLERRM;
    RETURN jsonb_build_object(
      'success', false,
      'error', SQLERRM
    );
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval(uuid, jsonb) TO authenticated;

COMMENT ON FUNCTION public.submit_rate_card_for_approval IS 'Submits a rate card for approval. Fixed LSP-assigned card permission check to verify user belongs to LSP account (vendor_account_id) instead of customer account (account_id).';
