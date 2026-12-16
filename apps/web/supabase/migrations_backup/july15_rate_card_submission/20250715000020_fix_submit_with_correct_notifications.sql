-- Fix submit function with correct notification structure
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

  -- Create notifications for users with approve permission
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
  )
  SELECT 
    v_shipper_account_id,
    am.user_id,
    'info'::public.notification_type,
    'in_app'::public.notification_channel,
    'New Rate Card Approval Request',
    format('%s has submitted rate card "%s" for approval', v_vendor_name, v_rate_card_name),
    format('/home/%s/rate-cards/%s', 
      (SELECT slug FROM public.accounts WHERE id = v_shipper_account_id),
      p_rate_card_id
    ),
    'Review Rate Card',
    'rate_cards',
    p_rate_card_id,
    jsonb_build_object(
      'rate_card_id', p_rate_card_id,
      'rate_card_name', v_rate_card_name,
      'vendor_name', v_vendor_name,
      'submitted_by', v_current_user
    )
  FROM public.accounts_memberships am
  JOIN public.role_permissions rp ON am.account_role = rp.role
  WHERE am.account_id = v_shipper_account_id
  AND rp.permission = 'rate_cards.approve'
  AND am.user_id != v_current_user;

  -- Delete any existing approvals for this rate card
  DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

  -- Handle specific approvers if provided
  IF p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 THEN
    FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
    LOOP
      v_token := gen_random_uuid();
      
      SELECT id INTO v_user_id
      FROM public.accounts
      WHERE email = v_approver->>'email'
      AND is_personal_account = true;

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
        created_at
      ) VALUES (
        p_rate_card_id,
        v_shipper_account_id,
        v_approver->>'email',
        v_approver->>'name',
        v_approver->>'role',
        (v_approver->>'sequence')::int,
        (v_approver->>'is_final')::boolean,
        'pending',
        v_token,
        v_user_id,
        now()
      ) RETURNING id INTO v_approval_id;
    END LOOP;
  ELSE
    -- No specific approvers provided, create approval records for all users with approve permission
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
      created_at
    )
    SELECT 
      p_rate_card_id,
      v_shipper_account_id,
      a.email,
      a.name,
      am.account_role,
      1, -- Default sequence
      false, -- Not final approver by default
      'pending',
      gen_random_uuid(),
      am.user_id,
      now()
    FROM public.accounts_memberships am
    JOIN public.role_permissions rp ON am.account_role = rp.role
    JOIN public.accounts a ON a.id = am.user_id AND a.is_personal_account = true
    WHERE am.account_id = v_shipper_account_id
    AND rp.permission = 'rate_cards.approve'
    AND am.user_id != v_current_user;
  END IF;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'pending_approval',
    'approvers_notified', COALESCE(jsonb_array_length(p_approvers), 0),
    'is_lsp_assigned', v_is_lsp_assigned
  );

  RETURN v_result;
END;
$$;

-- Also create notification on approval
CREATE OR REPLACE FUNCTION notify_rate_card_approval()
RETURNS TRIGGER AS $$
BEGIN
  -- Notify the rate card creator when their rate card is approved/rejected
  IF NEW.approval_status IN ('approved', 'rejected') AND OLD.approval_status = 'pending_approval' THEN
    INSERT INTO notifications (
      user_id,
      account_id,
      type,
      channel,
      title,
      body,
      link,
      link_text,
      related_entity,
      related_entity_id
    )
    VALUES (
      NEW.created_by,
      NEW.account_id,
      CASE 
        WHEN NEW.approval_status = 'approved' THEN 'success'::public.notification_type
        ELSE 'error'::public.notification_type
      END,
      'in_app'::public.notification_channel,
      CASE 
        WHEN NEW.approval_status = 'approved' THEN 'Rate Card Approved'
        ELSE 'Rate Card Rejected'
      END,
      format('Your rate card "%s" has been %s', 
        NEW.rate_card_name,
        NEW.approval_status
      ),
      format('/home/%s/rate-cards/%s', 
        (SELECT slug FROM accounts WHERE id = NEW.account_id),
        NEW.id
      ),
      'View Rate Card',
      'rate_cards',
      NEW.id
    );
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for approval notifications
DROP TRIGGER IF EXISTS notify_rate_card_approval_trigger ON rate_cards;
CREATE TRIGGER notify_rate_card_approval_trigger
  AFTER UPDATE OF approval_status ON rate_cards
  FOR EACH ROW
  WHEN (NEW.approval_status IN ('approved', 'rejected') AND OLD.approval_status = 'pending_approval')
  EXECUTE FUNCTION notify_rate_card_approval();