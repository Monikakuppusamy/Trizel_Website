-- ================================================
-- RATE CARD APPROVAL WORKFLOW
-- ================================================

-- Add approval fields to rate_cards table
ALTER TABLE public.rate_cards
ADD COLUMN IF NOT EXISTS vendor_relationship_id uuid REFERENCES public.vendor_relationships(id),
ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'draft' 
  CHECK (approval_status IN ('draft', 'submitted', 'approved', 'rejected', 'revision_requested')),
ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
ADD COLUMN IF NOT EXISTS approved_at timestamptz,
ADD COLUMN IF NOT EXISTS approval_notes text;

-- Create index for vendor relationship
CREATE INDEX IF NOT EXISTS idx_rate_cards_vendor_relationship_id 
ON public.rate_cards(vendor_relationship_id);

-- Create index for approval status
CREATE INDEX IF NOT EXISTS idx_rate_cards_approval_status 
ON public.rate_cards(approval_status);

-- Rate card approvals table for multi-step approval workflow
CREATE TABLE IF NOT EXISTS public.rate_card_approvals (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  rate_card_id uuid NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
  approval_token uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  approver_email varchar(320) NOT NULL,
  approver_name varchar(255) NOT NULL,
  approval_role varchar(100),
  approval_sequence integer NOT NULL,
  is_final_approver boolean NOT NULL DEFAULT false,
  approval_status text NOT NULL DEFAULT 'pending' 
    CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  approved_at timestamptz,
  comments text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(rate_card_id, approver_email, approval_sequence)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_rate_card_id 
ON public.rate_card_approvals(rate_card_id);

CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_approval_token 
ON public.rate_card_approvals(approval_token);

CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_approver_email 
ON public.rate_card_approvals(approver_email);

CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_status 
ON public.rate_card_approvals(approval_status);

-- Rate card comments for communication between vendor and shipper
CREATE TABLE IF NOT EXISTS public.rate_card_comments (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  rate_card_id uuid NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_name varchar(255) NOT NULL,
  user_email varchar(320) NOT NULL,
  comment_text text NOT NULL,
  comment_type text NOT NULL DEFAULT 'general' 
    CHECK (comment_type IN ('general', 'revision_request', 'approval', 'rejection')),
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_rate_card_comments_rate_card_id 
ON public.rate_card_comments(rate_card_id);

CREATE INDEX IF NOT EXISTS idx_rate_card_comments_account_id 
ON public.rate_card_comments(account_id);

-- Enable RLS
ALTER TABLE public.rate_card_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_card_comments ENABLE ROW LEVEL SECURITY;

-- ================================================
-- RLS POLICIES
-- ================================================

-- Rate card approvals policies
CREATE POLICY "Approvers can view their approvals" ON public.rate_card_approvals
  FOR SELECT TO authenticated
  USING (approver_email = auth.jwt()->>'email');

CREATE POLICY "Vendors can view approvals for their rate cards" ON public.rate_card_approvals
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rate_cards rc
      WHERE rc.id = rate_card_approvals.rate_card_id
      AND rc.account_id IN (
        SELECT account_id FROM public.user_account_workspace
      )
    )
  );

CREATE POLICY "System can manage approvals" ON public.rate_card_approvals
  FOR ALL TO service_role
  USING (true);

-- Rate card comments policies  
CREATE POLICY "Users can view comments for their rate cards" ON public.rate_card_comments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rate_cards rc
      WHERE rc.id = rate_card_comments.rate_card_id
      AND (
        -- Vendor can see their own rate card comments
        rc.account_id IN (SELECT account_id FROM public.user_account_workspace)
        OR
        -- Shipper can see comments on rate cards from their vendors
        EXISTS (
          SELECT 1 FROM public.vendor_relationships vr
          WHERE vr.id = rc.vendor_relationship_id
          AND vr.shipper_account_id IN (SELECT account_id FROM public.user_account_workspace)
        )
      )
    )
  );

CREATE POLICY "Users can create comments on accessible rate cards" ON public.rate_card_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.rate_cards rc
      WHERE rc.id = rate_card_comments.rate_card_id
      AND (
        -- Vendor can comment on their own rate cards
        rc.account_id IN (SELECT account_id FROM public.user_account_workspace)
        OR
        -- Shipper can comment on vendor rate cards
        EXISTS (
          SELECT 1 FROM public.vendor_relationships vr
          WHERE vr.id = rc.vendor_relationship_id
          AND vr.shipper_account_id IN (SELECT account_id FROM public.user_account_workspace)
        )
      )
    )
  );

-- ================================================
-- FUNCTIONS
-- ================================================

-- Function to submit rate card for approval
CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
  p_rate_card_id uuid,
  p_approvers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rate_card record;
  v_vendor_relationship record;
  v_approver jsonb;
  v_result jsonb;
BEGIN
  -- Verify the rate card exists and belongs to the user
  SELECT rc.*, vr.*
  INTO v_rate_card
  FROM public.rate_cards rc
  LEFT JOIN public.vendor_relationships vr ON vr.id = rc.vendor_relationship_id
  WHERE rc.id = p_rate_card_id
  AND rc.account_id IN (
    SELECT account_id FROM public.user_account_workspace
  );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found or access denied';
  END IF;

  -- Verify rate card is in draft status
  IF v_rate_card.approval_status != 'draft' THEN
    RAISE EXCEPTION 'Rate card must be in draft status to submit for approval';
  END IF;

  -- Delete any existing approvals
  DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

  -- Insert new approvals
  FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
  LOOP
    INSERT INTO public.rate_card_approvals (
      rate_card_id,
      approver_email,
      approver_name,
      approval_role,
      approval_sequence,
      is_final_approver
    ) VALUES (
      p_rate_card_id,
      v_approver->>'email',
      v_approver->>'name',
      v_approver->>'role',
      (v_approver->>'sequence')::integer,
      (v_approver->>'is_final')::boolean
    );
  END LOOP;

  -- Update rate card status
  UPDATE public.rate_cards
  SET 
    approval_status = 'submitted',
    submitted_at = now()
  WHERE id = p_rate_card_id;

  -- TODO: Send email notifications to first approver

  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approval_count', jsonb_array_length(p_approvers)
  );

  RETURN v_result;
END;
$$;

-- Function to process rate card approval
CREATE OR REPLACE FUNCTION public.process_rate_card_approval(
  p_approval_token uuid,
  p_action text,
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
  v_next_approval record;
  v_result jsonb;
  v_user_email text;
BEGIN
  -- Get current user email
  v_user_email := auth.jwt()->>'email';

  -- Get the approval record
  SELECT a.*, rc.*
  INTO v_approval
  FROM public.rate_card_approvals a
  JOIN public.rate_cards rc ON rc.id = a.rate_card_id
  WHERE a.approval_token = p_approval_token
  AND a.approver_email = v_user_email
  AND a.approval_status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid approval token or approval already processed';
  END IF;

  -- Validate action
  IF p_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid action. Must be approve or reject';
  END IF;

  -- Update approval record
  UPDATE public.rate_card_approvals
  SET 
    approval_status = CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'rejected' END,
    approved_at = now(),
    comments = p_comments
  WHERE id = v_approval.id;

  -- If rejected, update rate card status and notify vendor
  IF p_action = 'reject' THEN
    UPDATE public.rate_cards
    SET 
      approval_status = 'rejected',
      approval_notes = p_comments
    WHERE id = v_approval.rate_card_id;

    -- Add rejection comment
    IF p_comments IS NOT NULL THEN
      INSERT INTO public.rate_card_comments (
        rate_card_id,
        account_id,
        user_id,
        user_name,
        user_email,
        comment_text,
        comment_type
      ) VALUES (
        v_approval.rate_card_id,
        v_approval.account_id,
        auth.uid(),
        v_approval.approver_name,
        v_approval.approver_email,
        p_comments,
        'rejection'
      );
    END IF;

    -- TODO: Send rejection notification to vendor
  ELSE
    -- If approved, check if this is the final approver
    IF v_approval.is_final_approver THEN
      -- Final approval - update rate card status
      UPDATE public.rate_cards
      SET 
        approval_status = 'approved',
        approved_at = now(),
        approval_notes = p_comments
      WHERE id = v_approval.rate_card_id;

      -- Add approval comment
      IF p_comments IS NOT NULL THEN
        INSERT INTO public.rate_card_comments (
          rate_card_id,
          account_id,
          user_id,
          user_name,
          user_email,
          comment_text,
          comment_type
        ) VALUES (
          v_approval.rate_card_id,
          v_approval.account_id,
          auth.uid(),
          v_approval.approver_name,
          v_approval.approver_email,
          p_comments,
          'approval'
        );
      END IF;

      -- TODO: Send approval notification to vendor
    ELSE
      -- Not final approver - notify next approver
      SELECT *
      INTO v_next_approval
      FROM public.rate_card_approvals
      WHERE rate_card_id = v_approval.rate_card_id
      AND approval_sequence = v_approval.approval_sequence + 1
      AND approval_status = 'pending';

      -- TODO: Send notification to next approver
    END IF;
  END IF;

  v_result := jsonb_build_object(
    'success', true,
    'action', p_action,
    'rate_card_id', v_approval.rate_card_id,
    'is_final', v_approval.is_final_approver
  );

  RETURN v_result;
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO authenticated;