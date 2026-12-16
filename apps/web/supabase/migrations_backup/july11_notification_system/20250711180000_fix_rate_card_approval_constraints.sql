-- Fix the rate card approval function to handle action mapping and permissions

-- Drop all existing versions to avoid overloading issues
DROP FUNCTION IF EXISTS public.process_rate_card_approval(uuid, character varying, text);
DROP FUNCTION IF EXISTS public.process_rate_card_approval(uuid, text, text);

-- Create the function with proper action mapping
CREATE OR REPLACE FUNCTION public.process_rate_card_approval(
  p_approval_token uuid,
  p_action text,
  p_comments text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_approval record;
  v_rate_card record;
  v_vendor_user_id uuid;
  v_vendor_account_slug text;
  v_notification_body text;
  v_all_approved boolean;
BEGIN
  -- Get and lock the approval record
  SELECT * INTO v_approval
  FROM rate_card_approvals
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
  FROM rate_cards rc
  JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  JOIN accounts sa ON rc.account_id = sa.id
  WHERE rc.id = v_approval.rate_card_id;
  
  -- Update approval status (map 'approve' to 'approved', 'reject' to 'rejected')
  UPDATE rate_card_approvals
  SET 
    approval_status = CASE 
      WHEN p_action = 'approve' THEN 'approved'
      WHEN p_action = 'reject' THEN 'rejected'
      ELSE p_action 
    END,
    approved_at = now(),
    comments = p_comments
  WHERE id = v_approval.id;
  
  -- Create notification for vendor
  -- First, get the vendor's user ID (primary owner of vendor account)
  SELECT primary_owner_user_id INTO v_vendor_user_id
  FROM accounts
  WHERE id = v_rate_card.vendor_account_id
  AND is_personal_account = true;
  
  IF v_vendor_user_id IS NOT NULL THEN
    -- Get vendor account slug for the link
    SELECT slug INTO v_vendor_account_slug
    FROM accounts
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
    INSERT INTO notifications (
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
        WHEN p_action = 'approve' THEN 'info'::notification_type
        ELSE 'warning'::notification_type
      END,
      v_notification_body,
      format('/home/%s/rate-cards/%s', 
        v_rate_card.shipper_account_slug,
        v_rate_card.id
      ),
      'in_app'::notification_channel,
      'rate_card_approval',
      v_approval.id
    );
  END IF;
  
  -- Check if all approvals are complete
  SELECT NOT EXISTS(
    SELECT 1 
    FROM rate_card_approvals
    WHERE rate_card_id = v_approval.rate_card_id
    AND approval_status = 'pending'
  ) INTO v_all_approved;
  
  -- Update rate card status if all approved or any rejected
  IF p_action = 'reject' THEN
    UPDATE rate_cards
    SET 
      approval_status = 'rejected',
      last_modified = now()
    WHERE id = v_approval.rate_card_id;
  ELSIF v_all_approved THEN
    -- Check if any approvals were rejected
    IF EXISTS(
      SELECT 1 
      FROM rate_card_approvals
      WHERE rate_card_id = v_approval.rate_card_id
      AND approval_status = 'rejected'
    ) THEN
      UPDATE rate_cards
      SET 
        approval_status = 'rejected',
        last_modified = now()
      WHERE id = v_approval.rate_card_id;
    ELSE
      UPDATE rate_cards
      SET 
        approval_status = 'approved',
        last_modified = now()
      WHERE id = v_approval.rate_card_id;
    END IF;
  END IF;
  
  -- Return result
  RETURN jsonb_build_object(
    'success', true,
    'approval_id', v_approval.id,
    'rate_card_id', v_approval.rate_card_id,
    'action', p_action,
    'all_approved', v_all_approved
  );
END;
$$;

-- Grant permissions for external approvers (anon role)
-- First, grant usage on the public schema to anon role
GRANT USAGE ON SCHEMA public TO anon;

-- Grant access to necessary types
GRANT USAGE ON TYPE public.notification_type TO anon;
GRANT USAGE ON TYPE public.notification_channel TO anon;
GRANT USAGE ON TYPE public.app_permissions TO anon;

-- Grant select on necessary tables for the function to work
GRANT SELECT ON public.rate_card_approvals TO anon;
GRANT SELECT ON public.rate_cards TO anon;
GRANT SELECT ON public.vendor_relationships TO anon;
GRANT SELECT ON public.accounts TO anon;
GRANT SELECT ON public.accounts_memberships TO anon;

-- Grant update on rate_card_approvals for the function
GRANT UPDATE ON public.rate_card_approvals TO anon;
GRANT UPDATE ON public.rate_cards TO anon;

-- Grant insert on notifications
GRANT INSERT ON public.notifications TO anon;

-- Grant execute on the function to both authenticated and anon
GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO anon;

-- Add RLS policy for anon users to read rate card approvals by token
CREATE POLICY "External approvers can view approvals by token" ON public.rate_card_approvals
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 
      WHERE approval_token::text = current_setting('request.headers')::json->>'x-approval-token'
    )
  );

-- Add RLS policy for anon users to read rate cards through approved tokens
CREATE POLICY "External approvers can view rate cards via valid token" ON public.rate_cards
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 
      FROM public.rate_card_approvals
      WHERE rate_card_id = rate_cards.id
      AND approval_token::text = current_setting('request.headers')::json->>'x-approval-token'
    )
  );