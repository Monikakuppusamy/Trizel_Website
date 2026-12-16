-- Fix rate card approval account assignment to use team accounts
-- This ensures rate cards and their approvals are associated with team accounts, not personal accounts

-- 1. First, let's add a helper function to find the appropriate team account for a user
CREATE OR REPLACE FUNCTION public.get_user_team_account_for_approval(
  p_user_email text,
  p_account_type text DEFAULT 'shipper'
)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_user_id uuid;
  v_team_account_id uuid;
BEGIN
  -- First try to find user by email in auth.users
  SELECT id INTO v_user_id
  FROM auth.users
  WHERE email = p_user_email
  LIMIT 1;
  
  IF v_user_id IS NULL THEN
    -- Try to find in accounts table (for personal accounts)
    SELECT primary_owner_user_id INTO v_user_id
    FROM public.accounts
    WHERE email = p_user_email
    AND is_personal_account = true
    LIMIT 1;
  END IF;
  
  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;
  
  -- Now find the user's team account of the specified type
  SELECT am.account_id INTO v_team_account_id
  FROM public.accounts_memberships am
  JOIN public.accounts a ON a.id = am.account_id
  WHERE am.user_id = v_user_id
  AND a.is_personal_account = false
  AND a.account_type = p_account_type
  ORDER BY 
    CASE 
      WHEN am.account_role = 'owner' THEN 1
      WHEN am.account_role = 'admin' THEN 2
      ELSE 3
    END,
    a.created_at DESC
  LIMIT 1;
  
  RETURN v_team_account_id;
END;
$$;

-- 2. Update the submit_rate_card_for_approval function to handle account resolution better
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
  v_approval_id uuid;
  v_approver jsonb;
  v_user_id uuid;
  v_email_sent boolean := false;
  v_token uuid;
  v_result jsonb;
  v_is_lsp_assigned boolean;
  v_created_by uuid;
  v_current_user uuid;
  v_approval_count int;
  v_approver_user_id uuid;
  v_approver_team_account_id uuid;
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

  -- Handle vendor name
  IF v_is_lsp_assigned THEN
    SELECT name INTO v_vendor_name
    FROM public.accounts
    WHERE id = v_vendor_account_id;
  ELSE
    SELECT vr.vendor_name
    INTO v_vendor_name
    FROM public.vendor_relationships vr
    WHERE vr.id = v_vendor_relationship_id;
  END IF;

  IF v_vendor_name IS NULL THEN
    v_vendor_name := 'Unknown Vendor';
  END IF;

  -- Update vendor_name in rate_cards table
  UPDATE public.rate_cards 
  SET vendor_name = v_vendor_name
  WHERE id = p_rate_card_id;

  -- Verify permissions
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

  -- Update rate card status
  UPDATE public.rate_cards 
  SET 
    approval_status = 'pending_approval',
    submitted_at = now(),
    approval_metadata = CASE 
      WHEN p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 
      THEN jsonb_build_object('approvers', p_approvers)
      ELSE '{}'::jsonb 
    END,
    approval_type = 'under_review',
    last_modified = now()
  WHERE id = p_rate_card_id;

  -- Delete any existing approvals for this rate card
  DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

  -- Handle specific approvers if provided
  IF p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 THEN
    -- Create approval records for each approver
    FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
    LOOP
      v_token := gen_random_uuid();
      
      -- Try to find user by email - look for both personal accounts and user emails
      SELECT a.primary_owner_user_id INTO v_approver_user_id
      FROM public.accounts a
      WHERE a.email = v_approver->>'email'
      AND a.is_personal_account = true
      LIMIT 1;
      
      -- If not found in accounts, try auth.users
      IF v_approver_user_id IS NULL THEN
        SELECT id INTO v_approver_user_id
        FROM auth.users
        WHERE email = v_approver->>'email'
        LIMIT 1;
      END IF;
      
      -- Get the approver's team account (shipper account)
      v_approver_team_account_id := public.get_user_team_account_for_approval(
        v_approver->>'email',
        'shipper'
      );
      
      -- If no shipper account found, check if they're a customer in the LSP account
      IF v_approver_team_account_id IS NULL AND v_approver_user_id IS NOT NULL THEN
        -- Check if the user is a customer in the current LSP account
        IF EXISTS (
          SELECT 1 
          FROM public.accounts_memberships am
          WHERE am.user_id = v_approver_user_id
          AND am.account_id = v_shipper_account_id
          AND am.account_role = 'customer'
        ) THEN
          -- Use the LSP account for customer approvals
          v_approver_team_account_id := v_shipper_account_id;
        END IF;
      END IF;
      
      -- Final fallback: use the shipper account
      IF v_approver_team_account_id IS NULL THEN
        v_approver_team_account_id := v_shipper_account_id;
      END IF;

      -- Insert approval record with the correct column structure
      INSERT INTO public.rate_card_approvals (
        rate_card_id,
        account_id,
        approval_type,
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
        v_approver_team_account_id,
        'rate_card',
        v_approver->>'email',
        v_approver->>'name',
        v_approver->>'role',
        (v_approver->>'sequence')::int,
        (v_approver->>'is_final')::boolean,
        'pending',
        v_token,
        v_approver_user_id,
        now() + interval '7 days',
        now(),
        v_current_user
      ) RETURNING id INTO v_approval_id;
      
      -- Create notification for internal users
      IF v_approver_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
          account_id,
          user_id,
          type,
          channel,
          title,
          body,
          link,
          link_text,
          related_entity,
          related_entity_id,
          data
        ) VALUES (
          v_approver_team_account_id,
          v_approver_user_id,
          'info'::public.notification_type,
          'in_app'::public.notification_channel,
          'Rate Card Approval Required',
          format('%s has submitted rate card "%s" for your approval', v_vendor_name, v_rate_card_name),
          format('/home/%s/rate-cards/%s', 
            (SELECT slug FROM public.accounts WHERE id = v_approver_team_account_id),
            p_rate_card_id
          ),
          'Review Rate Card',
          'rate_cards',
          p_rate_card_id,
          jsonb_build_object(
            'rate_card_id', p_rate_card_id,
            'rate_card_name', v_rate_card_name,
            'vendor_name', v_vendor_name,
            'approval_id', v_approval_id,
            'approval_token', v_token
          )
        );
      END IF;
    END LOOP;
    
    SELECT COUNT(*) INTO v_approval_count FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;
  ELSE
    -- No specific approvers provided, create approval records for all users with approve permission
    INSERT INTO public.rate_card_approvals (
      rate_card_id,
      account_id,
      approval_type,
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
    )
    SELECT 
      p_rate_card_id,
      v_shipper_account_id,
      'rate_card',
      COALESCE(a.email, u.email),
      a.name,
      am.account_role,
      ROW_NUMBER() OVER (ORDER BY a.created_at),
      false,
      'pending',
      gen_random_uuid(),
      am.user_id,
      now() + interval '7 days',
      now(),
      v_current_user
    FROM public.accounts_memberships am
    JOIN public.role_permissions rp ON am.account_role = rp.role
    JOIN public.accounts a ON a.id = am.user_id AND a.is_personal_account = true
    LEFT JOIN auth.users u ON u.id = am.user_id
    WHERE am.account_id = v_shipper_account_id
    AND rp.permission = 'rate_cards.approve'
    AND am.user_id != v_current_user;
    
    GET DIAGNOSTICS v_approval_count = ROW_COUNT;
  END IF;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'pending_approval',
    'approvers_created', v_approval_count,
    'is_lsp_assigned', v_is_lsp_assigned
  );

  RETURN v_result;
END;
$$;

-- 3. Fix existing rate cards that have wrong account assignments
-- Update rate cards that are assigned to personal accounts to use team accounts
UPDATE public.rate_cards rc
SET account_id = am.account_id
FROM public.accounts a
JOIN public.accounts_memberships am ON am.user_id = a.primary_owner_user_id
JOIN public.accounts team ON team.id = am.account_id AND team.is_personal_account = false
WHERE rc.account_id = a.id
AND a.is_personal_account = true
AND team.account_type = 'shipper';

-- 4. Fix existing approvals that have wrong account assignments
UPDATE public.rate_card_approvals rca
SET account_id = rc.account_id
FROM public.rate_cards rc
WHERE rca.rate_card_id = rc.id
AND rca.account_id != rc.account_id;

-- 5. Add comments
COMMENT ON FUNCTION public.get_user_team_account_for_approval IS 'Finds the appropriate team account for a user based on email and account type';
COMMENT ON FUNCTION public.submit_rate_card_for_approval IS 'Submits a rate card for approval with proper team account assignment';