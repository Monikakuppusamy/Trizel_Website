-- Add notification and email sending for rate card approvals
-- This migration must run after rate_card_approvals table is created

-- First, update the submit_rate_card_for_approval function to create notifications
DROP FUNCTION IF EXISTS public.submit_rate_card_for_approval(uuid, jsonb);

CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
  p_rate_card_id uuid,
  p_approvers jsonb -- Array of {email, name, role, sequence}
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rate_card record;
  v_user_id uuid;
  v_has_vendor_access boolean := false;
  v_approver jsonb;
  v_current_approver_email text;
  v_notification_body text;
  v_vendor_name text;
BEGIN
  -- Get current user ID
  v_user_id := auth.uid();
  
  -- Get rate card and vendor relationship details
  SELECT 
    rc.id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id as shipper_account_id,
    vr.id as vendor_relationship_id,
    vr.vendor_account_id,
    vr.vendor_status,
    vr.vendor_name,
    sa.slug as shipper_account_slug
  INTO v_rate_card
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  JOIN public.accounts sa ON rc.account_id = sa.id
  WHERE rc.id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Check if rate card is already submitted
  IF v_rate_card.approval_status != 'draft' THEN
    RAISE EXCEPTION 'Rate card is not in draft status';
  END IF;
  
  -- Check vendor relationship is active
  IF v_rate_card.vendor_status != 'active' THEN
    RAISE EXCEPTION 'Vendor relationship is not active';
  END IF;
  
  -- Access Check: User must be associated with the vendor account
  -- 1. User's personal account IS the vendor account
  IF EXISTS (
    SELECT 1 FROM public.accounts
    WHERE id = v_rate_card.vendor_account_id
    AND primary_owner_user_id = v_user_id
    AND is_personal_account = true
  ) THEN
    v_has_vendor_access := true;
  END IF;
  
  -- 2. User is a member of the vendor account (for LSP accounts)
  IF NOT v_has_vendor_access AND EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = v_rate_card.vendor_account_id
    AND user_id = v_user_id
  ) THEN
    v_has_vendor_access := true;
  END IF;
  
  -- 3. User has vendor role in shipper account AND is associated with this vendor
  IF NOT v_has_vendor_access AND EXISTS (
    SELECT 1 FROM public.accounts_memberships am
    WHERE am.account_id = v_rate_card.shipper_account_id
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
      v_has_vendor_access := true;
    END IF;
  END IF;
  
  IF NOT v_has_vendor_access THEN
    RAISE EXCEPTION 'You do not have access to submit this rate card';
  END IF;
  
  -- Update rate card status
  UPDATE public.rate_cards
  SET 
    approval_status = 'submitted',
    submitted_at = now()
  WHERE id = p_rate_card_id;
  
  -- Clear any existing approvals for this rate card
  DELETE FROM public.rate_card_approvals
  WHERE rate_card_id = p_rate_card_id;
  
  -- Create approval records
  FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
  LOOP
    INSERT INTO public.rate_card_approvals (
      rate_card_id,
      account_id,
      approver_email,
      approver_name,
      approval_role,
      approval_sequence,
      is_final_approver,
      created_by
    ) VALUES (
      p_rate_card_id,
      v_rate_card.shipper_account_id,
      (v_approver->>'email')::text,
      (v_approver->>'name')::text,
      (v_approver->>'role')::text,
      (v_approver->>'sequence')::integer,
      (v_approver->>'is_final')::boolean,
      v_user_id
    );
  END LOOP;
  
  -- Get the first approver (sequence = 1) for notification
  SELECT approver_email INTO v_current_approver_email
  FROM public.rate_card_approvals
  WHERE rate_card_id = p_rate_card_id
  AND approval_sequence = 1
  LIMIT 1;
  
  -- Create notification for internal team members
  v_vendor_name := v_rate_card.vendor_name;
  v_notification_body := format('New rate card "%s" from %s requires approval', 
    v_rate_card.rate_card_name, 
    v_vendor_name
  );
  
  -- Check if the approver is an internal user
  IF EXISTS (
    SELECT 1 FROM auth.users u
    JOIN public.accounts_memberships am ON u.id = am.user_id
    WHERE u.email = v_current_approver_email
    AND am.account_id = v_rate_card.shipper_account_id
  ) THEN
    -- Create in-app notification for internal user
    INSERT INTO public.notifications (
      account_id,
      type,
      body,
      link,
      channel
    ) VALUES (
      v_rate_card.shipper_account_id,
      'info'::public.notification_type,
      v_notification_body,
      '/home/' || v_rate_card.shipper_account_slug || '/rate-cards/' || p_rate_card_id,
      'in_app'::public.notification_channel
    );
  END IF;
  
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'submitted',
    'message', 'Rate card submitted for approval'
  );
EXCEPTION
  WHEN OTHERS THEN
    -- Log the error for debugging
    RAISE NOTICE 'Error in submit_rate_card_for_approval: % (SQLSTATE: %)', SQLERRM, SQLSTATE;
    RAISE;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval TO authenticated;

-- Function to send rate card approval emails (called by trigger)
CREATE OR REPLACE FUNCTION public.send_rate_card_approval_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rate_card record;
  v_vendor_name text;
  v_approver_name text;
  v_approval_url text;
BEGIN
  -- Only process for pending approvals
  IF NEW.approval_status != 'pending' THEN
    RETURN NEW;
  END IF;
  
  -- Get rate card details
  SELECT 
    rc.rate_card_name,
    vr.vendor_name,
    sa.slug as shipper_slug,
    sa.name as shipper_name
  INTO v_rate_card
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  JOIN public.accounts sa ON rc.account_id = sa.id
  WHERE rc.id = NEW.rate_card_id;
  
  -- Build approval URL with token
  v_approval_url := 'http://localhost:3000/home/' || v_rate_card.shipper_slug || 
                    '/rate-cards/approve?token=' || NEW.approval_token;
  
  -- The actual email sending would be handled by your email service
  -- For now, we'll insert a record that a webhook can pick up
  INSERT INTO public.email_queue (
    to_email,
    to_name,
    subject,
    template,
    template_data,
    created_at
  ) VALUES (
    NEW.approver_email,
    NEW.approver_name,
    'Rate Card Approval Required - ' || v_rate_card.rate_card_name,
    'rate_card_approval',
    jsonb_build_object(
      'rate_card_name', v_rate_card.rate_card_name,
      'vendor_name', v_rate_card.vendor_name,
      'shipper_name', v_rate_card.shipper_name,
      'approver_name', NEW.approver_name,
      'approval_url', v_approval_url,
      'role', NEW.approval_role
    ),
    now()
  );
  
  RETURN NEW;
END;
$$;

-- Create email queue table if it doesn't exist
CREATE TABLE IF NOT EXISTS public.email_queue (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  to_email text NOT NULL,
  to_name text,
  subject text NOT NULL,
  template text NOT NULL,
  template_data jsonb,
  sent_at timestamptz,
  error text,
  created_at timestamptz DEFAULT now()
);

-- Enable RLS on email_queue
ALTER TABLE public.email_queue ENABLE ROW LEVEL SECURITY;

-- Only service role can access email queue
CREATE POLICY email_queue_service_role ON public.email_queue
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Create trigger to send emails when approvals are created
DROP TRIGGER IF EXISTS send_rate_card_approval_email_trigger ON public.rate_card_approvals;
CREATE TRIGGER send_rate_card_approval_email_trigger
  AFTER INSERT ON public.rate_card_approvals
  FOR EACH ROW
  EXECUTE FUNCTION public.send_rate_card_approval_email();

-- Add function to view and manage rate card approvals
CREATE OR REPLACE FUNCTION public.get_rate_card_for_approval(
  p_approval_token uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'approval', row_to_json(rca.*),
    'rate_card', jsonb_build_object(
      'id', rc.id,
      'name', rc.rate_card_name,
      'vendor_name', vr.vendor_name,
      'effective_from', rc.effective_from,
      'effective_to', rc.effective_to,
      'base_currency', rc.base_currency,
      'lane_count', (
        SELECT COUNT(*) FROM public.rate_card_lane_pairs
        WHERE rate_card_id = rc.id
      )
    )
  )
  INTO v_result
  FROM public.rate_card_approvals rca
  JOIN public.rate_cards rc ON rca.rate_card_id = rc.id
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  WHERE rca.approval_token = p_approval_token
  AND rca.approval_status = 'pending'
  AND rca.token_expires_at > now();
  
  IF v_result IS NULL THEN
    RAISE EXCEPTION 'Invalid or expired approval token';
  END IF;
  
  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_rate_card_for_approval TO anon, authenticated;

-- Add comment
COMMENT ON FUNCTION public.submit_rate_card_for_approval IS 'Submit rate card for approval with notifications';
COMMENT ON TABLE public.email_queue IS 'Queue for emails to be sent by external service';
COMMENT ON FUNCTION public.get_rate_card_for_approval IS 'Get rate card details for approval by token';