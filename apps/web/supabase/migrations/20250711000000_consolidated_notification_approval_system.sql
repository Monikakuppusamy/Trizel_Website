-- Consolidated Notification and Approval System
-- Combines 15 migrations from July 11, 2025
-- Original files:
-- - 20250711000002_simplify_vendor_rate_card_access.sql through 20250711210000_rate_card_archive_status.sql

-- ============================================
-- PART 1: Vendor Rate Card Access Simplification
-- ============================================

-- Drop existing policies to recreate with simplified logic
DROP POLICY IF EXISTS "rate_cards_select" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_insert" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_update" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_delete" ON public.rate_cards;

-- Simplified SELECT policy for rate cards
CREATE POLICY "rate_cards_select" ON public.rate_cards
FOR SELECT TO authenticated
USING (
  -- User can see rate cards in their account
  public.has_role_on_account(account_id) 
  OR
  -- User can see rate cards through vendor relationships
  EXISTS (
    SELECT 1 
    FROM public.vendor_relationships vr
    WHERE vr.id = rate_cards.vendor_relationship_id
    AND (
      -- Shipper side
      public.has_role_on_account(vr.shipper_account_id)
      OR
      -- Vendor side
      vr.vendor_account_id IN (
        SELECT va.id 
        FROM public.accounts va
        JOIN public.accounts_memberships vam ON vam.account_id = va.id
        WHERE vam.user_id = auth.uid()
        AND va.account_type = 'vendor'
      )
    )
  )
);

-- Simplified INSERT policy for rate cards
CREATE POLICY "rate_cards_insert" ON public.rate_cards
FOR INSERT TO authenticated
WITH CHECK (
  -- Can insert if user has permission in the account
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
  OR
  -- Vendor can create rate cards for their relationships
  (
    vendor_relationship_id IS NOT NULL
    AND EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.id = vendor_relationship_id
      AND vr.vendor_account_id IN (
        SELECT va.id 
        FROM public.accounts va
        JOIN public.accounts_memberships vam ON vam.account_id = va.id
        WHERE vam.user_id = auth.uid()
        AND va.account_type = 'vendor'
      )
    )
  )
);

-- Simplified UPDATE policy for rate cards
CREATE POLICY "rate_cards_update" ON public.rate_cards
FOR UPDATE TO authenticated
USING (
  -- Can update if user has permission
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
  OR
  -- Vendor can update their own rate cards
  (
    vendor_relationship_id IS NOT NULL
    AND approval_status IN ('draft', 'rejected')
    AND EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.id = vendor_relationship_id
      AND vr.vendor_account_id IN (
        SELECT va.id 
        FROM public.accounts va
        JOIN public.accounts_memberships vam ON vam.account_id = va.id
        WHERE vam.user_id = auth.uid()
        AND va.account_type = 'vendor'
      )
    )
  )
)
WITH CHECK (
  -- Same as USING clause
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
  OR
  (
    vendor_relationship_id IS NOT NULL
    AND approval_status IN ('draft', 'rejected')
    AND EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.id = vendor_relationship_id
      AND vr.vendor_account_id IN (
        SELECT va.id 
        FROM public.accounts va
        JOIN public.accounts_memberships vam ON vam.account_id = va.id
        WHERE vam.user_id = auth.uid()
        AND va.account_type = 'vendor'
      )
    )
  )
);

-- Simplified DELETE policy for rate cards
CREATE POLICY "rate_cards_delete" ON public.rate_cards
FOR DELETE TO authenticated
USING (
  -- Can delete if user has permission
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
  OR
  -- Vendor can delete their draft rate cards
  (
    vendor_relationship_id IS NOT NULL
    AND approval_status = 'draft'
    AND EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.id = vendor_relationship_id
      AND vr.vendor_account_id IN (
        SELECT va.id 
        FROM public.accounts va
        JOIN public.accounts_memberships vam ON vam.account_id = va.id
        WHERE vam.user_id = auth.uid()
        AND va.account_type = 'vendor'
      )
    )
  )
);

-- ============================================
-- PART 2: Vendor Insert Triggers
-- ============================================

-- Create function to handle vendor data insertion
CREATE OR REPLACE FUNCTION public.insert_vendor_data_on_rate_card()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_vendor_name text;
  v_vendor_code text;
  v_vendor_email text;
  v_vendor_account_id uuid;
BEGIN
  -- Only process if vendor_relationship_id is set
  IF NEW.vendor_relationship_id IS NOT NULL THEN
    -- Get vendor data from relationship
    SELECT 
      vr.vendor_name,
      vr.vendor_code,
      vr.vendor_email,
      vr.vendor_account_id
    INTO 
      v_vendor_name,
      v_vendor_code,
      v_vendor_email,
      v_vendor_account_id
    FROM public.vendor_relationships vr
    WHERE vr.id = NEW.vendor_relationship_id;

    -- Update the NEW record with vendor data
    NEW.vendor_data = jsonb_build_object(
      'vendor_name', v_vendor_name,
      'vendor_code', v_vendor_code,
      'vendor_email', v_vendor_email,
      'vendor_account_id', v_vendor_account_id
    );
  END IF;

  RETURN NEW;
END;
$$;

-- Create trigger to insert vendor data
DROP TRIGGER IF EXISTS insert_vendor_data_on_rate_card_trigger ON public.rate_cards;
CREATE TRIGGER insert_vendor_data_on_rate_card_trigger
  BEFORE INSERT OR UPDATE ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.insert_vendor_data_on_rate_card();

-- ============================================
-- PART 3: Custom Permission Grants
-- ============================================

-- Grant necessary permissions for custom roles
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON public.roles TO authenticated;
GRANT SELECT ON public.role_permissions TO authenticated;

-- ============================================
-- PART 4: Rate Card Approval Notifications
-- ============================================

-- Create function to send approval notifications
CREATE OR REPLACE FUNCTION public.send_rate_card_approval_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_shipper_slug text;
  v_vendor_name text;
  v_vendor_account jsonb;
BEGIN
  -- Only send notification when status changes to submitted or under_review
  IF (NEW.approval_status IN ('submitted', 'under_review') AND 
      (OLD IS NULL OR OLD.approval_status != NEW.approval_status)) THEN
    
    -- Get shipper account slug
    SELECT slug INTO v_shipper_slug 
    FROM public.accounts 
    WHERE id = NEW.account_id;

    -- Get vendor information
    IF NEW.vendor_data IS NOT NULL THEN
      v_vendor_name := NEW.vendor_data->>'vendor_name';
    ELSIF NEW.vendor_relationship_id IS NOT NULL THEN
      SELECT 
        vr.vendor_name,
        jsonb_build_object(
          'id', va.id,
          'name', va.name,
          'picture_url', va.picture_url
        )
      INTO v_vendor_name, v_vendor_account
      FROM public.vendor_relationships vr
      LEFT JOIN public.accounts va ON va.id = vr.vendor_account_id
      WHERE vr.id = NEW.vendor_relationship_id;
    END IF;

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
      data,
      created_at
    )
    SELECT 
      NEW.account_id,
      am.user_id,
      'info'::public.notification_type,
      'in_app'::public.notification_channel,
      'New Rate Card Approval Request',
      format('%s has submitted rate card "%s" for approval', 
        COALESCE(v_vendor_name, 'Vendor'), 
        COALESCE(NEW.rate_card_name, 'Rate Card')),
      format('/home/%s/rate-cards/%s', v_shipper_slug, NEW.id),
      'Review Rate Card',
      'rate_cards',
      NEW.id,
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name,
        'vendor_name', v_vendor_name,
        'vendor_account', v_vendor_account,
        'submitted_at', NEW.submitted_at,
        'submitted_by', NEW.created_by
      ),
      NOW()
    FROM public.accounts_memberships am
    JOIN public.role_permissions rp ON am.account_role = rp.role
    WHERE am.account_id = NEW.account_id
    AND rp.permission = 'rate_cards.approve'
    AND am.user_id != COALESCE(NEW.created_by, '00000000-0000-0000-0000-000000000000'::uuid);
  END IF;

  RETURN NEW;
END;
$$;

-- Create trigger for sending notifications
DROP TRIGGER IF EXISTS send_rate_card_approval_notification_trigger ON public.rate_cards;
CREATE TRIGGER send_rate_card_approval_notification_trigger
  AFTER INSERT OR UPDATE OF approval_status ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.send_rate_card_approval_notification();

-- ============================================
-- PART 5: Email Queue and Notifications Fixes
-- ============================================

-- Add email_sent column to rate_card_approvals if missing
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_card_approvals' 
                 AND column_name = 'email_sent') THEN
    ALTER TABLE public.rate_card_approvals ADD COLUMN email_sent BOOLEAN DEFAULT false;
  END IF;
END $$;

-- Create email queue table if not exists
CREATE TABLE IF NOT EXISTS public.email_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    to_email VARCHAR(255) NOT NULL,
    from_email VARCHAR(255) DEFAULT 'noreply@trizel.ai',
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    template_id VARCHAR(100),
    template_data JSONB,
    status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'cancelled')),
    sent_at TIMESTAMPTZ,
    error_message TEXT,
    retry_count INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_email_queue_status ON email_queue(status);
CREATE INDEX IF NOT EXISTS idx_email_queue_created_at ON email_queue(created_at);

-- Enable RLS
ALTER TABLE email_queue ENABLE ROW LEVEL SECURITY;

-- Only service role can access email queue
CREATE POLICY "email_queue_service_role_only" ON email_queue
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- ============================================
-- PART 6: Vendor Manage Approvers Permission
-- ============================================

-- Update submit function to allow vendors to manage approvers
CREATE OR REPLACE FUNCTION public.update_rate_card_approvers(
  p_rate_card_id uuid,
  p_approvers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_account_id uuid;
  v_vendor_relationship_id uuid;
  v_result jsonb;
  v_approver jsonb;
  v_user_id uuid;
  v_token uuid;
  v_current_user uuid;
BEGIN
  v_current_user := auth.uid();
  
  -- Get rate card details
  SELECT account_id, vendor_relationship_id
  INTO v_account_id, v_vendor_relationship_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Check permissions
  IF NOT (
    -- Shipper with manage permission
    public.has_permission(v_current_user, v_account_id, 'rate_cards.manage')
    OR
    -- Vendor who owns the rate card
    (
      v_vendor_relationship_id IS NOT NULL
      AND EXISTS (
        SELECT 1 
        FROM public.vendor_relationships vr
        WHERE vr.id = v_vendor_relationship_id
        AND vr.vendor_account_id IN (
          SELECT va.id 
          FROM public.accounts va
          JOIN public.accounts_memberships vam ON vam.account_id = va.id
          WHERE vam.user_id = v_current_user
          AND va.account_type = 'vendor'
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'You do not have permission to manage approvers for this rate card';
  END IF;

  -- Delete existing approvals
  DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

  -- Insert new approvers
  FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
  LOOP
    v_token := gen_random_uuid();
    
    -- Try to find user by email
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
      created_at,
      created_by
    ) VALUES (
      p_rate_card_id,
      v_account_id,
      v_approver->>'email',
      v_approver->>'name',
      v_approver->>'role',
      (v_approver->>'sequence')::int,
      (v_approver->>'is_final')::boolean,
      'pending',
      v_token,
      v_user_id,
      now(),
      v_current_user
    );
  END LOOP;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approvers_updated', jsonb_array_length(p_approvers)
  );

  RETURN v_result;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.update_rate_card_approvers(uuid, jsonb) TO authenticated;

-- ============================================
-- PART 7: Rate Card Approval Process
-- ============================================

-- Process approval action (approve/reject)
CREATE OR REPLACE FUNCTION public.process_rate_card_approval(
  p_approval_token uuid,
  p_action text,
  p_comments text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_approval record;
  v_rate_card record;
  v_result jsonb;
  v_all_approved boolean;
  v_final_approval boolean;
BEGIN
  -- Validate action
  IF p_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid action. Must be approve or reject';
  END IF;

  -- Get approval record
  SELECT * INTO v_approval
  FROM public.rate_card_approvals
  WHERE approval_token = p_approval_token
  AND approval_status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or already processed approval token';
  END IF;

  -- Get rate card
  SELECT * INTO v_rate_card
  FROM public.rate_cards
  WHERE id = v_approval.rate_card_id;

  -- Update approval record
  UPDATE public.rate_card_approvals
  SET 
    approval_status = CASE 
      WHEN p_action = 'approve' THEN 'approved'
      ELSE 'rejected'
    END,
    approved_at = CASE 
      WHEN p_action = 'approve' THEN NOW()
      ELSE NULL
    END,
    rejected_at = CASE 
      WHEN p_action = 'reject' THEN NOW()
      ELSE NULL
    END,
    comments = p_comments,
    updated_at = NOW()
  WHERE id = v_approval.id;

  -- Check if this was the final approver or if all have approved
  IF p_action = 'approve' THEN
    -- Check if this was marked as final approver
    v_final_approval := v_approval.is_final_approver;
    
    -- Check if all approvers have approved
    SELECT NOT EXISTS(
      SELECT 1 
      FROM public.rate_card_approvals
      WHERE rate_card_id = v_approval.rate_card_id
      AND approval_status = 'pending'
    ) INTO v_all_approved;

    -- If final approver approved or all have approved, approve the rate card
    IF v_final_approval OR v_all_approved THEN
      UPDATE public.rate_cards
      SET 
        approval_status = 'approved',
        last_modified = NOW()
      WHERE id = v_approval.rate_card_id;
    END IF;
  ELSE
    -- If rejected, update rate card status
    UPDATE public.rate_cards
    SET 
      approval_status = 'rejected',
      last_modified = NOW()
    WHERE id = v_approval.rate_card_id;
  END IF;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'action', p_action,
    'rate_card_id', v_approval.rate_card_id,
    'rate_card_status', (
      SELECT approval_status 
      FROM public.rate_cards 
      WHERE id = v_approval.rate_card_id
    )
  );

  RETURN v_result;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO authenticated;

-- ============================================
-- PART 8: Rate Card Versioning System
-- ============================================

-- Add versioning columns to rate cards if missing
DO $$ 
BEGIN
  -- Add version_number column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'version_number') THEN
    ALTER TABLE public.rate_cards ADD COLUMN version_number INTEGER DEFAULT 1;
  END IF;

  -- Add parent_rate_card_id column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'parent_rate_card_id') THEN
    ALTER TABLE public.rate_cards ADD COLUMN parent_rate_card_id UUID REFERENCES public.rate_cards(id);
  END IF;

  -- Add version_reason column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'version_reason') THEN
    ALTER TABLE public.rate_cards ADD COLUMN version_reason TEXT;
  END IF;

  -- Add is_active column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'is_active') THEN
    ALTER TABLE public.rate_cards ADD COLUMN is_active BOOLEAN DEFAULT true;
  END IF;
END $$;

-- Create indexes for versioning
CREATE INDEX IF NOT EXISTS idx_rate_cards_parent_rate_card_id ON public.rate_cards(parent_rate_card_id);
CREATE INDEX IF NOT EXISTS idx_rate_cards_version_number ON public.rate_cards(version_number);
CREATE INDEX IF NOT EXISTS idx_rate_cards_is_active ON public.rate_cards(is_active);

-- Function to get version history
CREATE OR REPLACE FUNCTION public.get_rate_card_version_history(
  p_rate_card_id uuid
)
RETURNS TABLE (
  id uuid,
  rate_card_id text,
  rate_card_name text,
  version_number integer,
  version_reason text,
  is_active boolean,
  approval_status text,
  created_at timestamptz,
  created_by uuid,
  parent_rate_card_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_root_id uuid;
  v_rate_card_id text;
BEGIN
  -- Get the root rate card ID
  WITH RECURSIVE version_tree AS (
    -- Start with the given rate card
    SELECT 
      rc.id,
      rc.rate_card_id,
      rc.parent_rate_card_id,
      rc.id as root_id
    FROM public.rate_cards rc
    WHERE rc.id = p_rate_card_id
    
    UNION ALL
    
    -- Traverse up to find the root
    SELECT 
      parent.id,
      parent.rate_card_id,
      parent.parent_rate_card_id,
      parent.id as root_id
    FROM public.rate_cards parent
    JOIN version_tree vt ON parent.id = vt.parent_rate_card_id
  )
  SELECT root_id, rate_card_id 
  INTO v_root_id, v_rate_card_id
  FROM version_tree
  WHERE parent_rate_card_id IS NULL
  LIMIT 1;

  -- Return all versions of this rate card
  RETURN QUERY
  WITH RECURSIVE all_versions AS (
    -- Start with the root
    SELECT 
      rc.id,
      rc.rate_card_id,
      rc.rate_card_name,
      rc.version_number,
      rc.version_reason,
      rc.is_active,
      rc.approval_status,
      rc.created_at,
      rc.created_by,
      rc.parent_rate_card_id
    FROM public.rate_cards rc
    WHERE rc.id = v_root_id
    
    UNION ALL
    
    -- Get all children
    SELECT 
      child.id,
      child.rate_card_id,
      child.rate_card_name,
      child.version_number,
      child.version_reason,
      child.is_active,
      child.approval_status,
      child.created_at,
      child.created_by,
      child.parent_rate_card_id
    FROM public.rate_cards child
    JOIN all_versions av ON child.parent_rate_card_id = av.id
  )
  SELECT * FROM all_versions
  ORDER BY version_number DESC;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.get_rate_card_version_history(uuid) TO authenticated;

-- ============================================
-- PART 9: Archive Status
-- ============================================

-- Update approval status constraint to include archived
ALTER TABLE public.rate_cards 
DROP CONSTRAINT IF EXISTS rate_cards_approval_status_check;

ALTER TABLE public.rate_cards 
ADD CONSTRAINT rate_cards_approval_status_check 
CHECK (approval_status IN ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'pending_approval', 'archived'));

-- Function to archive/unarchive rate cards
CREATE OR REPLACE FUNCTION public.toggle_rate_card_archive(
  p_rate_card_id uuid,
  p_archive boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_account_id uuid;
  v_result jsonb;
BEGIN
  -- Get rate card account
  SELECT account_id INTO v_account_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Check permission
  IF NOT public.has_permission(auth.uid(), v_account_id, 'rate_cards.manage') THEN
    RAISE EXCEPTION 'You do not have permission to archive/unarchive this rate card';
  END IF;

  -- Update rate card
  UPDATE public.rate_cards
  SET 
    approval_status = CASE 
      WHEN p_archive THEN 'archived'
      ELSE 'approved'
    END,
    is_active = NOT p_archive,
    last_modified = NOW()
  WHERE id = p_rate_card_id;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'archived', p_archive
  );

  RETURN v_result;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.toggle_rate_card_archive(uuid, boolean) TO authenticated;

-- ============================================
-- PART 10: Comments
-- ============================================

COMMENT ON FUNCTION send_rate_card_approval_notification() IS 'Sends notifications when rate cards are submitted for approval';
COMMENT ON FUNCTION update_rate_card_approvers(uuid, jsonb) IS 'Updates the list of approvers for a rate card';
COMMENT ON FUNCTION process_rate_card_approval(uuid, text, text) IS 'Processes approval or rejection of a rate card';
COMMENT ON FUNCTION get_rate_card_version_history(uuid) IS 'Gets the complete version history of a rate card';
COMMENT ON FUNCTION toggle_rate_card_archive(uuid, boolean) IS 'Archives or unarchives a rate card';