-- Fix rate card approval notifications to send to specific approvers only
-- Similar to invoice approval system

-- Update the submit_rate_card_for_approval function to create notifications for each approver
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
  v_notification_body text;
  v_vendor_name text;
  v_approver_user_id uuid;
  v_is_team_member boolean;
  v_account_slug text;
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
  
  -- Store account slug for later use
  v_account_slug := v_rate_card.shipper_account_slug;
  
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
    submitted_at = now(),
    last_modified = now()
  WHERE id = p_rate_card_id;
  
  -- Clear any existing approvals for this rate card
  DELETE FROM public.rate_card_approvals
  WHERE rate_card_id = p_rate_card_id;
  
  -- Create approval records and notifications for each approver
  v_vendor_name := v_rate_card.vendor_name;
  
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
      v_rate_card.shipper_account_id,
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
    AND am.account_id = v_rate_card.shipper_account_id
    LIMIT 1;
    
    -- Create notification for team members
    IF v_is_team_member AND v_approver_user_id IS NOT NULL THEN
      v_notification_body := format('New rate card "%s" from %s requires your approval', 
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
        v_rate_card.shipper_account_id,
        'info'::public.notification_type,
        v_notification_body,
        '/home/' || v_account_slug || '/rate-cards/' || p_rate_card_id,
        'in_app'::public.notification_channel
      );
    END IF;
  END LOOP;
  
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

-- Add function to update/manage approvers for a rate card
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
  
  -- Get rate card details
  SELECT 
    rc.id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id,
    vr.vendor_name,
    sa.slug as account_slug
  INTO v_rate_card
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  JOIN public.accounts sa ON rc.account_id = sa.id
  WHERE rc.id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Check permissions: user must have rate_cards.manage permission on the account
  IF public.has_permission(v_user_id, v_rate_card.account_id, 'rate_cards.manage'::public.app_permissions) THEN
    v_has_permission := true;
  END IF;
  
  -- Also allow if user is the owner of the shipper account
  IF NOT v_has_permission AND public.is_account_owner(v_rate_card.account_id) THEN
    v_has_permission := true;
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
      v_rate_card.shipper_account_id,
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
        v_rate_card.account_id,
        'info'::public.notification_type,
        v_notification_body,
        '/home/' || v_account_slug || '/rate-cards/' || p_rate_card_id,
        'in_app'::public.notification_channel
      );
    END IF;
  END LOOP;
  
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

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.update_rate_card_approvers TO authenticated;

-- Add user_id column to notifications if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'notifications' 
    AND column_name = 'user_id'
  ) THEN
    ALTER TABLE public.notifications 
    ADD COLUMN user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
    
    -- Create index for user_id
    CREATE INDEX idx_notifications_user_id ON public.notifications(user_id) WHERE user_id IS NOT NULL;
  END IF;
END $$;

-- Update notifications RLS policy to include user-specific notifications
DROP POLICY IF EXISTS "Users can view their user-specific notifications" ON public.notifications;
CREATE POLICY "Users can view their user-specific notifications" ON public.notifications
  FOR SELECT TO authenticated 
  USING (
    user_id = auth.uid() 
    OR account_id IN (
      SELECT account_id FROM public.accounts_memberships 
      WHERE user_id = auth.uid()
    )
  );