-- Drop existing function if it exists (to handle the overload issue)
DROP FUNCTION IF EXISTS public.process_rate_card_approval(uuid, text, text);

-- Create function to process rate card approval/rejection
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
BEGIN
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

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO authenticated;

-- Drop existing table if it exists (for clean migration)
DROP TABLE IF EXISTS public.rate_card_comments CASCADE;

-- Create table for rate card comments/discussion
CREATE TABLE public.rate_card_comments (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  rate_card_id uuid REFERENCES public.rate_cards(id) ON DELETE CASCADE NOT NULL,
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_name text,
  user_email text,
  comment_text text NOT NULL,
  comment_type text DEFAULT 'general' CHECK (comment_type IN ('general', 'revision_request', 'approval', 'rejection')),
  is_internal boolean DEFAULT false,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

-- Create indexes
CREATE INDEX idx_rate_card_comments_rate_card_id ON public.rate_card_comments(rate_card_id);
CREATE INDEX idx_rate_card_comments_created_at ON public.rate_card_comments(created_at);

-- Enable RLS
ALTER TABLE public.rate_card_comments ENABLE ROW LEVEL SECURITY;

-- RLS policies for comments
CREATE POLICY "Users can view comments on rate cards they have access to" ON public.rate_card_comments
  FOR SELECT TO authenticated
  USING (
    -- Can view if user has access to the account
    public.has_role_on_account(account_id)
    OR
    -- Can view if user is from vendor account
    EXISTS (
      SELECT 1 FROM public.rate_cards rc
      JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
      WHERE rc.id = rate_card_comments.rate_card_id
      AND EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = vr.vendor_account_id
        AND user_id = auth.uid()
      )
    )
  );

CREATE POLICY "Users can create comments on rate cards they have access to" ON public.rate_card_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    -- Can insert if user has role on account
    public.has_role_on_account(account_id)
    OR
    -- Can insert if user is from vendor account
    EXISTS (
      SELECT 1 FROM public.rate_cards rc
      JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
      WHERE rc.id = rate_card_comments.rate_card_id
      AND EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = vr.vendor_account_id
        AND user_id = auth.uid()
      )
    )
  );

-- Add approval history view
CREATE OR REPLACE VIEW public.rate_card_approval_history AS
SELECT 
  rca.id,
  rca.rate_card_id,
  rca.account_id,
  rca.approver_email,
  rca.approver_name,
  rca.approval_role,
  rca.approval_sequence,
  rca.is_final_approver,
  rca.approval_status,
  rca.approved_at,
  rca.comments,
  rca.created_at,
  rc.rate_card_name,
  rc.vendor_relationship_id
FROM public.rate_card_approvals rca
JOIN public.rate_cards rc ON rca.rate_card_id = rc.id
ORDER BY rca.approval_sequence, rca.created_at;

-- Grant access to the view
GRANT SELECT ON public.rate_card_approval_history TO authenticated;