-- Add missing columns to rate_cards table

-- Add approval_metadata column for storing approval-related data
ALTER TABLE rate_cards 
ADD COLUMN IF NOT EXISTS approval_metadata JSONB DEFAULT '{}'::jsonb;

-- Add approval_type column for tracking approval workflow type
ALTER TABLE rate_cards 
ADD COLUMN IF NOT EXISTS approval_type VARCHAR(50);

-- Add comment to explain the columns
COMMENT ON COLUMN rate_cards.approval_metadata IS 'Stores approval-related metadata including approvers list';
COMMENT ON COLUMN rate_cards.approval_type IS 'Type of approval workflow (under_review, submitted, etc.)';

-- Also ensure we have all other columns that might be needed
ALTER TABLE rate_cards
ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES auth.users(id),
ADD COLUMN IF NOT EXISTS rejected_by UUID REFERENCES auth.users(id);

-- Update the submit function to handle cases where these columns might not exist
-- This is a safer version that checks column existence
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
  IF NOT (
    v_current_user = v_created_by OR
    public.has_permission(v_current_user, v_shipper_account_id, 'rate_cards.manage') OR
    public.is_account_owner(v_shipper_account_id) OR
    EXISTS (
      SELECT 1 FROM public.accounts_memberships am
      WHERE am.account_id = v_shipper_account_id
      AND am.user_id = v_current_user
    )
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

  -- Update rate card status - using dynamic SQL to handle missing columns
  BEGIN
    -- Try with all columns
    UPDATE public.rate_cards 
    SET 
      approval_status = 'pending_approval',
      submitted_at = now(),
      approval_metadata = CASE 
        WHEN p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 
        THEN jsonb_build_object('approvers', p_approvers)
        ELSE '{}'::jsonb 
      END,
      approval_type = CASE 
        WHEN p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 
        THEN 'under_review' 
        ELSE 'submitted' 
      END,
      last_modified = now()
    WHERE id = p_rate_card_id;
  EXCEPTION
    WHEN undefined_column THEN
      -- Fallback: update only existing columns
      UPDATE public.rate_cards 
      SET 
        approval_status = 'pending_approval',
        submitted_at = now(),
        last_modified = now()
      WHERE id = p_rate_card_id;
  END;

  -- Handle approvals and notifications
  IF p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 THEN
    DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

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

      -- Create notifications
      IF v_user_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = v_shipper_account_id
        AND user_id = v_user_id
      ) THEN
        INSERT INTO public.notifications (
          account_id,
          user_id,
          type,
          title,
          body,
          link_url,
          link_text,
          related_entity,
          related_entity_id
        ) VALUES (
          v_shipper_account_id,
          v_user_id,
          'info'::notification_type,
          'New Rate Card Approval Request',
          format('%s has submitted rate card %s for your approval', v_vendor_name, v_rate_card_name),
          format('/home/%s/rate-cards/%s', 
            (SELECT slug FROM public.accounts WHERE id = v_shipper_account_id),
            p_rate_card_id
          ),
          'Review Rate Card',
          'rate_cards',
          p_rate_card_id
        );
      END IF;
    END LOOP;
  END IF;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'pending_approval',
    'approvers_notified', COALESCE(jsonb_array_length(p_approvers), 0),
    'emails_queued', v_email_sent,
    'is_lsp_assigned', v_is_lsp_assigned
  );

  RETURN v_result;
END;
$$;