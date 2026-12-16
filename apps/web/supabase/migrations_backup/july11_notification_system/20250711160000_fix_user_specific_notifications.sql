-- Fix notifications to be user-specific instead of team-wide
-- This ensures that rate card approval notifications only go to specific approvers

-- Update the submit_rate_card_for_approval function to create user-specific notifications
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
  v_shipper_account_id uuid;
  v_rate_card_name text;
  v_vendor_name text;
  v_vendor_account_id uuid;
  v_approval_id uuid;
  v_approver jsonb;
  v_user_id uuid;
  v_email_sent boolean;
  v_token uuid;
  v_result jsonb;
BEGIN
  -- Get rate card details
  SELECT 
    rc.vendor_relationship_id,
    rc.account_id,
    rc.rate_card_name,
    vr.vendor_name,
    vr.vendor_account_id
  INTO 
    v_vendor_relationship_id,
    v_shipper_account_id,
    v_rate_card_name,
    v_vendor_name,
    v_vendor_account_id
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  WHERE rc.id = p_rate_card_id;

  IF v_vendor_relationship_id IS NULL THEN
    RAISE EXCEPTION 'Rate card not found or not associated with a vendor relationship';
  END IF;

  -- Verify the current user is the vendor
  IF NOT EXISTS (
    SELECT 1 
    FROM public.vendor_relationships vr
    WHERE vr.id = v_vendor_relationship_id
    AND vr.vendor_account_id = (
      SELECT id FROM public.accounts 
      WHERE primary_owner_user_id = auth.uid()
      AND is_personal_account = true
    )
  ) THEN
    RAISE EXCEPTION 'Only the vendor can submit rate cards for approval';
  END IF;

  -- Update rate card status
  UPDATE public.rate_cards
  SET 
    approval_status = CASE 
      WHEN p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 
      THEN 'under_review' 
      ELSE 'submitted' 
    END,
    last_modified = now()
  WHERE id = p_rate_card_id;

  -- Only create approvals and notifications if approvers are provided
  IF p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 THEN
    -- Delete any existing approvals for this rate card
    DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

    -- Create approval records for each approver
    FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
    LOOP
      -- Generate a unique token for this approval
      v_token := gen_random_uuid();
      
      -- Try to find user by email
      SELECT id INTO v_user_id
      FROM public.accounts
      WHERE email = v_approver->>'email'
      AND is_personal_account = true;

      -- Create approval record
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
        created_by
      ) VALUES (
        p_rate_card_id,
        v_shipper_account_id,
        v_approver->>'email',
        v_approver->>'name',
        COALESCE(v_approver->>'role', 'approver'),
        COALESCE((v_approver->>'sequence')::int, 1),
        COALESCE((v_approver->>'is_final')::boolean, false),
        'pending',
        v_token,
        v_user_id,
        auth.uid()
      )
      RETURNING id INTO v_approval_id;

      -- Create notification only for users who exist in the system
      -- IMPORTANT: Check if the user found by email is actually the approver
      IF v_user_id IS NOT NULL THEN
        -- First verify this user is a member of the shipper account
        IF EXISTS (
          SELECT 1 FROM public.accounts_memberships
          WHERE user_id = v_user_id
          AND account_id = v_shipper_account_id
        ) THEN
          INSERT INTO public.notifications (
            account_id,
            user_id,
            type,
            body,
            link,
            channel,
            related_entity,
            related_entity_id
          ) VALUES (
            v_user_id,  -- Use user_id as account_id for personal notifications
            v_user_id,
            'info'::public.notification_type,
            format('New rate card "%s" from %s requires your approval', v_rate_card_name, v_vendor_name),
            format('/home/%s/rate-cards/%s', 
              (SELECT slug FROM public.accounts WHERE id = v_shipper_account_id),
              p_rate_card_id
            ),
            'in_app'::public.notification_channel,
            'rate_card',
            p_rate_card_id
          );
        END IF;
      END IF;

      -- External approvers will receive emails via the application layer
      -- No need to queue emails here as we handle it in the server action
      IF v_user_id IS NULL THEN
        v_email_sent := true; -- Mark as email needed for external approver
      END IF;
    END LOOP;
  END IF;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approval_status', CASE 
      WHEN p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 
      THEN 'under_review' 
      ELSE 'submitted' 
    END,
    'approvers_added', COALESCE(jsonb_array_length(p_approvers), 0),
    'message', CASE 
      WHEN p_approvers IS NULL OR jsonb_array_length(p_approvers) = 0 
      THEN 'Rate card submitted. Please add approvers to begin the approval process.'
      ELSE 'Rate card submitted for approval'
    END
  );

  RETURN v_result;
END;
$$;

-- Update the update_rate_card_approvers function to create user-specific notifications
CREATE OR REPLACE FUNCTION public.update_rate_card_approvers(
  p_rate_card_id uuid,
  p_approvers jsonb -- Array of {email, name, role, sequence, is_final}
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rate_card record;
  v_user_id uuid;
  v_has_permission boolean := false;
  v_approver jsonb;
  v_account_slug text;
  v_vendor_name text;
  v_approver_user_id uuid;
  v_is_team_member boolean;
  v_notification_body text;
BEGIN
  -- Get current user ID
  v_user_id := auth.uid();
  
  -- Get rate card details with vendor relationship info
  SELECT 
    rc.id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id,
    vr.vendor_name,
    vr.vendor_account_id,
    sa.slug as account_slug
  INTO v_rate_card
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  JOIN public.accounts sa ON rc.account_id = sa.id
  WHERE rc.id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Check permissions: 
  -- 1. User has rate_cards.manage permission on the account
  IF public.has_permission(v_user_id, v_rate_card.account_id, 'rate_cards.manage'::public.app_permissions) THEN
    v_has_permission := true;
  END IF;
  
  -- 2. User is the owner of the shipper account
  IF NOT v_has_permission AND public.is_account_owner(v_rate_card.account_id) THEN
    v_has_permission := true;
  END IF;
  
  -- 3. User is from the vendor account that created this rate card
  IF NOT v_has_permission THEN
    -- Check if user's personal account is the vendor account
    IF EXISTS (
      SELECT 1 FROM public.accounts
      WHERE id = v_rate_card.vendor_account_id
      AND primary_owner_user_id = v_user_id
      AND is_personal_account = true
    ) THEN
      v_has_permission := true;
    END IF;
    
    -- Check if user is a member of the vendor account (for LSP accounts)
    IF NOT v_has_permission AND EXISTS (
      SELECT 1 FROM public.accounts_memberships
      WHERE account_id = v_rate_card.vendor_account_id
      AND user_id = v_user_id
    ) THEN
      v_has_permission := true;
    END IF;
    
    -- Check if user has vendor role in shipper account AND is associated with this vendor
    IF NOT v_has_permission AND EXISTS (
      SELECT 1 FROM public.accounts_memberships am
      WHERE am.account_id = v_rate_card.account_id
      AND am.user_id = v_user_id
      AND am.account_role = 'vendor'
    ) THEN
      -- Additional check: verify this user is associated with the vendor account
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
        v_has_permission := true;
      END IF;
    END IF;
  END IF;
  
  IF NOT v_has_permission THEN
    RAISE EXCEPTION 'You do not have permission to manage approvers for this rate card';
  END IF;
  
  -- Check rate card is in submitted status
  IF v_rate_card.approval_status NOT IN ('submitted', 'under_review') THEN
    RAISE EXCEPTION 'Can only update approvers for rate cards that are submitted or under review';
  END IF;
  
  -- Store values for later use
  v_account_slug := v_rate_card.account_slug;
  v_vendor_name := v_rate_card.vendor_name;
  
  -- Clear existing pending approvals
  DELETE FROM public.rate_card_approvals
  WHERE rate_card_id = p_rate_card_id
  AND approval_status = 'pending';
  
  -- Create new approval records and notifications
  FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
  LOOP
    -- Insert approval record
    INSERT INTO public.rate_card_approvals (
      rate_card_id,
      account_id,
      approver_email,
      approver_name,
      approval_role,
      approval_sequence,
      is_final_approver,
      approver_user_id,
      created_by
    ) VALUES (
      p_rate_card_id,
      v_rate_card.account_id,
      (v_approver->>'email')::text,
      (v_approver->>'name')::text,
      (v_approver->>'role')::text,
      (v_approver->>'sequence')::integer,
      (v_approver->>'is_final')::boolean,
      v_approver_user_id,
      v_user_id
    );
    
    -- Check if approver is a team member
    SELECT u.id, true
    INTO v_approver_user_id, v_is_team_member
    FROM auth.users u
    INNER JOIN public.accounts_memberships am ON am.user_id = u.id
    WHERE u.email = (v_approver->>'email')::text
    AND am.account_id = v_rate_card.account_id
    LIMIT 1;
    
    -- Create notification for team members
    IF v_is_team_member AND v_approver_user_id IS NOT NULL THEN
      v_notification_body := format('You have been added as an approver for rate card "%s" from %s', 
        v_rate_card.rate_card_name, 
        v_vendor_name
      );
      
      -- Create user-specific notification
      INSERT INTO public.notifications (
        user_id,
        account_id,
        type,
        body,
        link,
        channel
      ) VALUES (
        v_approver_user_id,
        v_approver_user_id,  -- Use user_id as account_id for personal notifications
        'info'::public.notification_type,
        v_notification_body,
        '/home/' || v_account_slug || '/rate-cards/' || p_rate_card_id,
        'in_app'::public.notification_channel
      );
    END IF;
  END LOOP;
  
  -- Update rate card status to under_review if it was just submitted
  IF v_rate_card.approval_status = 'submitted' THEN
    UPDATE public.rate_cards
    SET approval_status = 'under_review',
        last_modified = now()
    WHERE id = p_rate_card_id;
  END IF;
  
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'message', 'Approvers updated successfully'
  );
EXCEPTION
  WHEN OTHERS THEN
    -- Log the error for debugging
    RAISE NOTICE 'Error in update_rate_card_approvers: % (SQLSTATE: %)', SQLERRM, SQLSTATE;
    RAISE;
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_rate_card_approvers TO authenticated;