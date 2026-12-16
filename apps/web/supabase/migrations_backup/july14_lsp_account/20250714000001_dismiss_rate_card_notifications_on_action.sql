-- Add functionality to dismiss rate card approval notifications when action is taken
-- This ensures the bell icon disappears after approving/rejecting a rate card

-- First, ensure we have the related_entity columns if they don't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'notifications' 
        AND column_name = 'related_entity'
    ) THEN
        ALTER TABLE public.notifications 
        ADD COLUMN related_entity text,
        ADD COLUMN related_entity_id uuid;
        
        -- Add index for efficient lookups
        CREATE INDEX idx_notifications_related_entity 
        ON public.notifications(related_entity, related_entity_id);
    END IF;
END $$;

-- Update the process_rate_card_approval function to dismiss notifications
CREATE OR REPLACE FUNCTION public.process_rate_card_approval(
  p_approval_token uuid,
  p_action text, -- 'approve' or 'reject'
  p_comments text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_approval record;
  v_rate_card record;
  v_vendor_user_id uuid;
  v_vendor_account_slug text;
  v_notification_body text;
  v_all_approved boolean;
  v_current_user_id uuid;
BEGIN
  -- Get the current user ID
  v_current_user_id := auth.uid();
  
  -- Get and lock the approval record
  SELECT * INTO v_approval
  FROM public.rate_card_approvals
  WHERE approval_token = p_approval_token
  FOR UPDATE;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approval request not found';
  END IF;
  
  -- Check if already responded
  IF v_approval.approval_status != 'pending' THEN
    RAISE EXCEPTION 'This approval request has already been responded to';
  END IF;
  
  -- Get rate card details with vendor info
  SELECT 
    rc.*,
    vr.vendor_name,
    vr.vendor_account_id,
    sa.slug as shipper_account_slug
  INTO v_rate_card
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  JOIN public.accounts sa ON rc.account_id = sa.id
  WHERE rc.id = v_approval.rate_card_id;
  
  -- Update approval status (map 'approve' to 'approved', 'reject' to 'rejected')
  UPDATE public.rate_card_approvals
  SET 
    approval_status = CASE 
      WHEN p_action = 'approve' THEN 'approved'
      WHEN p_action = 'reject' THEN 'rejected'
      ELSE p_action 
    END,
    approved_at = now(),
    comments = p_comments
  WHERE id = v_approval.id;
  
  -- Dismiss the notification for the current user
  -- Find notifications related to this rate card for the current user
  UPDATE public.notifications
  SET dismissed = true
  WHERE related_entity = 'rate_card'
  AND related_entity_id = v_approval.rate_card_id
  AND user_id = v_current_user_id
  AND dismissed = false;
  
  -- Also dismiss any notifications where the user is the account_id (for personal notifications)
  UPDATE public.notifications
  SET dismissed = true
  WHERE related_entity = 'rate_card'
  AND related_entity_id = v_approval.rate_card_id
  AND account_id = v_current_user_id
  AND dismissed = false;
  
  -- Create notification for vendor
  -- First, get the vendor's user ID (primary owner of vendor account)
  SELECT primary_owner_user_id INTO v_vendor_user_id
  FROM public.accounts
  WHERE id = v_rate_card.vendor_account_id
  AND is_personal_account = true;
  
  IF v_vendor_user_id IS NOT NULL THEN
    -- Get vendor account slug for the link
    SELECT slug INTO v_vendor_account_slug
    FROM public.accounts
    WHERE id = v_rate_card.vendor_account_id;
    
    -- Create notification body based on action
    IF p_action = 'approve' THEN
      v_notification_body := format('Your rate card "%s" has been approved by %s', 
        v_rate_card.rate_card_name, 
        v_approval.approver_email
      );
    ELSE
      v_notification_body := format('Your rate card "%s" has been rejected by %s', 
        v_rate_card.rate_card_name, 
        v_approval.approver_email
      );
      IF p_comments IS NOT NULL THEN
        v_notification_body := v_notification_body || format('. Reason: %s', p_comments);
      END IF;
    END IF;
    
    -- Create user-specific notification for vendor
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
      v_vendor_user_id, -- Use user_id as account_id for personal notifications
      v_vendor_user_id,
      CASE 
        WHEN p_action = 'approve' THEN 'info'::public.notification_type
        ELSE 'warning'::public.notification_type
      END,
      v_notification_body,
      format('/home/%s/rate-cards/%s', 
        v_rate_card.shipper_account_slug,
        v_rate_card.id
      ),
      'in_app'::public.notification_channel,
      'rate_card_approval',
      v_approval.id
    );
  END IF;
  
  -- Check if all approvals are complete
  SELECT NOT EXISTS(
    SELECT 1 
    FROM public.rate_card_approvals
    WHERE rate_card_id = v_approval.rate_card_id
    AND approval_status = 'pending'
  ) INTO v_all_approved;
  
  -- Update rate card status if all approved or any rejected
  IF p_action = 'reject' THEN
    UPDATE public.rate_cards
    SET 
      approval_status = 'rejected',
      last_modified = now()
    WHERE id = v_approval.rate_card_id;
  ELSIF v_all_approved THEN
    -- Check if any approvals were rejected
    IF EXISTS(
      SELECT 1 
      FROM public.rate_card_approvals
      WHERE rate_card_id = v_approval.rate_card_id
      AND approval_status = 'rejected'
    ) THEN
      UPDATE public.rate_cards
      SET 
        approval_status = 'rejected',
        last_modified = now()
      WHERE id = v_approval.rate_card_id;
    ELSE
      UPDATE public.rate_cards
      SET 
        approval_status = 'approved',
        approved_at = now(),
        last_modified = now()
      WHERE id = v_approval.rate_card_id;
    END IF;
  END IF;
  
  -- Return success response
  RETURN jsonb_build_object(
    'success', true,
    'approval_id', v_approval.id,
    'rate_card_id', v_approval.rate_card_id,
    'action', p_action,
    'all_approved', v_all_approved
  );
  
EXCEPTION
  WHEN OTHERS THEN
    -- Log error and re-raise
    RAISE;
END;
$$;

-- Add comment explaining the function
COMMENT ON FUNCTION public.process_rate_card_approval IS 'Process rate card approval/rejection with automatic notification dismissal';