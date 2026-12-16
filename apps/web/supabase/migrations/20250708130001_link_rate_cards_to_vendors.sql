-- Link Rate Cards to Vendor Management System
-- This migration runs after both vendor_relationships and rate_cards tables exist

-- Update rate_cards table to link to vendor relationships
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS vendor_relationship_id uuid REFERENCES public.vendor_relationships(id);

-- Add vendor-specific fields to rate_cards
ALTER TABLE public.rate_cards
ADD COLUMN IF NOT EXISTS supplier_code varchar(100),
ADD COLUMN IF NOT EXISTS forwarder_name varchar(255),
ADD COLUMN IF NOT EXISTS approval_status varchar(50) DEFAULT 'draft' 
  CHECK (approval_status IN ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'expired')),
ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
ADD COLUMN IF NOT EXISTS approved_at timestamptz,
ADD COLUMN IF NOT EXISTS rejected_at timestamptz,
ADD COLUMN IF NOT EXISTS rejection_reason text;

-- Create index for rate cards vendor relationship
CREATE INDEX IF NOT EXISTS idx_rate_cards_vendor_relationship ON public.rate_cards(vendor_relationship_id);
CREATE INDEX IF NOT EXISTS idx_rate_cards_approval_status ON public.rate_cards(approval_status);
CREATE INDEX IF NOT EXISTS idx_rate_cards_supplier_code ON public.rate_cards(supplier_code);

-- Update rate_card_lane_pairs to support multiple carriers and forwarders
ALTER TABLE public.rate_card_lane_pairs
ADD COLUMN IF NOT EXISTS supplier_code varchar(100),
ADD COLUMN IF NOT EXISTS forwarder_name varchar(255),
ADD COLUMN IF NOT EXISTS agreement_type varchar(50), -- 'Standard', 'Express'
ADD COLUMN IF NOT EXISTS yearly_volume varchar(100),
ADD COLUMN IF NOT EXISTS direct_or_transhipment varchar(50);

-- Create indexes for new fields
CREATE INDEX IF NOT EXISTS idx_lane_pairs_supplier_code ON public.rate_card_lane_pairs(supplier_code);
CREATE INDEX IF NOT EXISTS idx_lane_pairs_agreement_type ON public.rate_card_lane_pairs(agreement_type);

-- Add multi-currency support to rate_card_charges
ALTER TABLE public.rate_card_charges
ADD COLUMN IF NOT EXISTS origin_currency varchar(3),
ADD COLUMN IF NOT EXISTS ptp_currency varchar(3),
ADD COLUMN IF NOT EXISTS destination_currency varchar(3);

-- Update rate_card_charges to properly link with charge_codes
ALTER TABLE public.rate_card_charges
DROP COLUMN IF EXISTS charge_name,
DROP COLUMN IF EXISTS charge_description,
DROP COLUMN IF EXISTS charge_category,
DROP COLUMN IF EXISTS charge_sub_category;

-- Ensure charge_code_id exists
ALTER TABLE public.rate_card_charges
ADD COLUMN IF NOT EXISTS charge_code_id uuid REFERENCES public.charge_codes(id);

-- Create index for charge codes
CREATE INDEX IF NOT EXISTS idx_rate_card_charges_charge_code ON public.rate_card_charges(charge_code_id);

-- Create a new table for weight-based pricing (for air freight)
CREATE TABLE IF NOT EXISTS public.rate_card_weight_brackets (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  
  -- Link to charge
  charge_id uuid NOT NULL REFERENCES public.rate_card_charges(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Weight bracket details
  weight_from numeric(10,2) NOT NULL, -- Starting weight (kg)
  weight_to numeric(10,2), -- Ending weight (kg), NULL for unlimited
  rate_per_unit numeric(12,4) NOT NULL, -- Rate per kg/unit
  minimum_charge numeric(12,2), -- Minimum charge for this bracket
  
  -- Bracket name
  bracket_name varchar(50), -- e.g., 'MIN', '+45', '+100', '+250', '+500', '+1000'
  
  -- Status
  is_active boolean DEFAULT true,
  
  -- Audit fields
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  updated_at timestamptz DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id),
  
  -- Constraints
  CONSTRAINT valid_weight_range CHECK (
    weight_from >= 0 AND 
    (weight_to IS NULL OR weight_to > weight_from)
  )
);

-- Create indexes
CREATE INDEX idx_weight_brackets_charge ON public.rate_card_weight_brackets(charge_id);
CREATE INDEX idx_weight_brackets_account ON public.rate_card_weight_brackets(account_id);

-- Enable RLS
ALTER TABLE public.rate_card_weight_brackets ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY weight_brackets_select ON public.rate_card_weight_brackets
  FOR SELECT USING (public.has_role_on_account(account_id));

CREATE POLICY weight_brackets_insert ON public.rate_card_weight_brackets
  FOR INSERT WITH CHECK (public.has_role_on_account(account_id));

CREATE POLICY weight_brackets_update ON public.rate_card_weight_brackets
  FOR UPDATE USING (public.has_role_on_account(account_id));

CREATE POLICY weight_brackets_delete ON public.rate_card_weight_brackets
  FOR DELETE USING (public.has_role_on_account(account_id));

-- Function to submit rate card for approval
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
  v_vendor_relationship record;
  v_approver record;
  v_result jsonb;
BEGIN
  -- Get rate card details
  SELECT rc.*, vr.shipper_account_id, vr.vendor_account_id
  INTO v_vendor_relationship
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  WHERE rc.id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Verify user has access to vendor account
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = v_vendor_relationship.vendor_account_id
    AND user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'You do not have access to submit this rate card';
  END IF;
  
  -- Update rate card status
  UPDATE public.rate_cards
  SET 
    approval_status = 'submitted',
    submitted_at = now(),
    last_modified = now(),
    updated_by = auth.uid()
  WHERE id = p_rate_card_id;
  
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
      v_vendor_relationship.shipper_account_id,
      v_approver->>'email',
      v_approver->>'name',
      v_approver->>'role',
      (v_approver->>'sequence')::integer,
      (v_approver->>'is_final')::boolean,
      auth.uid()
    );
  END LOOP;
  
  -- TODO: Send notification emails to approvers
  
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'submitted',
    'message', 'Rate card submitted for approval'
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval TO authenticated;

-- Function to approve/reject rate card
CREATE OR REPLACE FUNCTION public.process_rate_card_approval(
  p_approval_token uuid,
  p_action varchar, -- 'approve' or 'reject'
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
  v_next_approver record;
  v_result jsonb;
BEGIN
  -- Get approval record
  SELECT * INTO v_approval
  FROM public.rate_card_approvals
  WHERE approval_token = p_approval_token
    AND approval_status = 'pending'
    AND token_expires_at > now();
    
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired approval token';
  END IF;
  
  -- Get rate card
  SELECT * INTO v_rate_card
  FROM public.rate_cards
  WHERE id = v_approval.rate_card_id;
  
  -- Process approval/rejection
  IF p_action = 'approve' THEN
    -- Update approval record
    UPDATE public.rate_card_approvals
    SET 
      approval_status = 'approved',
      approved_at = now(),
      comments = p_comments,
      updated_at = now()
    WHERE id = v_approval.id;
    
    -- Check if this was the final approver
    IF v_approval.is_final_approver THEN
      -- Update rate card status to approved
      UPDATE public.rate_cards
      SET 
        approval_status = 'approved',
        approved_at = now(),
        last_modified = now()
      WHERE id = v_approval.rate_card_id;
      
      -- Make rate card active based on validity dates
      UPDATE public.rate_cards
      SET is_active = true
      WHERE id = v_approval.rate_card_id
        AND effective_from <= CURRENT_DATE
        AND (effective_to IS NULL OR effective_to >= CURRENT_DATE);
    ELSE
      -- Find next approver
      SELECT * INTO v_next_approver
      FROM public.rate_card_approvals
      WHERE rate_card_id = v_approval.rate_card_id
        AND approval_sequence > v_approval.approval_sequence
        AND approval_status = 'pending'
      ORDER BY approval_sequence
      LIMIT 1;
      
      -- TODO: Send notification to next approver
    END IF;
    
  ELSE -- reject
    -- Update approval record
    UPDATE public.rate_card_approvals
    SET 
      approval_status = 'rejected',
      rejected_at = now(),
      rejection_reason = p_comments,
      updated_at = now()
    WHERE id = v_approval.id;
    
    -- Update rate card status
    UPDATE public.rate_cards
    SET 
      approval_status = 'rejected',
      rejected_at = now(),
      rejection_reason = p_comments,
      last_modified = now()
    WHERE id = v_approval.rate_card_id;
    
    -- Update all pending approvals to expired
    UPDATE public.rate_card_approvals
    SET 
      approval_status = 'expired',
      updated_at = now()
    WHERE rate_card_id = v_approval.rate_card_id
      AND approval_status = 'pending'
      AND id != v_approval.id;
  END IF;
  
  RETURN jsonb_build_object(
    'success', true,
    'action', p_action,
    'rate_card_id', v_approval.rate_card_id,
    'message', format('Rate card %s successfully', p_action)
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.process_rate_card_approval TO authenticated;

-- Create rate card approvals table (similar to invoice approvals)
CREATE TABLE IF NOT EXISTS public.rate_card_approvals (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  
  -- Rate card reference
  rate_card_id uuid NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Approval details
  approval_type varchar(50) NOT NULL DEFAULT 'rate_card',
  approval_status varchar(50) NOT NULL DEFAULT 'pending' 
    CHECK (approval_status IN ('pending', 'approved', 'rejected', 'expired')),
  
  -- Approver information
  approver_user_id uuid REFERENCES auth.users(id),
  approver_email varchar(320) NOT NULL,
  approver_name varchar(255),
  approval_role varchar(100), -- e.g., 'procurement_manager', 'finance_head'
  
  -- Approval context and metadata
  approval_context jsonb DEFAULT '{}',
  comments text,
  
  -- Approval actions
  approved_at timestamptz,
  rejected_at timestamptz,
  rejection_reason text,
  
  -- Token for external approval (if approver doesn't have account)
  approval_token uuid DEFAULT extensions.uuid_generate_v4(),
  token_expires_at timestamptz DEFAULT (now() + interval '30 days'),
  
  -- Sequence and hierarchy
  approval_sequence integer NOT NULL DEFAULT 1,
  is_final_approver boolean DEFAULT false,
  
  -- Audit fields
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  updated_at timestamptz DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id),
  
  -- Constraints
  UNIQUE(rate_card_id, approver_email, approval_sequence)
);

-- Create indexes
CREATE INDEX idx_rate_card_approvals_rate_card ON public.rate_card_approvals(rate_card_id);
CREATE INDEX idx_rate_card_approvals_status ON public.rate_card_approvals(approval_status);
CREATE INDEX idx_rate_card_approvals_token ON public.rate_card_approvals(approval_token);

-- Enable RLS
ALTER TABLE public.rate_card_approvals ENABLE ROW LEVEL SECURITY;

-- RLS Policies for rate card approvals
-- Vendors can view approvals for their rate cards
CREATE POLICY rate_card_approvals_vendor_view ON public.rate_card_approvals
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.rate_cards rc
      JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
      WHERE rc.id = rate_card_approvals.rate_card_id
      AND vr.vendor_account_id IN (
        SELECT account_id FROM public.accounts_memberships
        WHERE user_id = auth.uid()
      )
    )
  );

-- Shippers can manage approvals for their rate cards
CREATE POLICY rate_card_approvals_shipper_all ON public.rate_card_approvals
  FOR ALL
  USING (
    account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

-- Create rate card comments table
CREATE TABLE IF NOT EXISTS public.rate_card_comments (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  
  rate_card_id uuid NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Comment details
  comment_text text NOT NULL,
  comment_type varchar(50) DEFAULT 'general' 
    CHECK (comment_type IN ('general', 'revision_request', 'approval', 'rejection')),
  
  -- Parent comment for threading
  parent_comment_id uuid REFERENCES public.rate_card_comments(id),
  
  -- User information
  user_id uuid REFERENCES auth.users(id),
  user_name varchar(255),
  user_email varchar(320),
  
  -- Visibility
  is_internal boolean DEFAULT false, -- Internal comments only visible to shipper team
  
  -- Audit fields
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  -- Soft delete
  deleted_at timestamptz
);

-- Create indexes
CREATE INDEX idx_rate_card_comments_rate_card ON public.rate_card_comments(rate_card_id);
CREATE INDEX idx_rate_card_comments_parent ON public.rate_card_comments(parent_comment_id);

-- Enable RLS
ALTER TABLE public.rate_card_comments ENABLE ROW LEVEL SECURITY;

-- RLS Policies for comments
CREATE POLICY rate_card_comments_view ON public.rate_card_comments
  FOR SELECT
  USING (
    -- Can view if part of shipper account
    account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
    OR
    -- Can view if vendor (but not internal comments)
    (
      NOT is_internal AND
      EXISTS (
        SELECT 1 FROM public.rate_cards rc
        JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
        WHERE rc.id = rate_card_comments.rate_card_id
        AND vr.vendor_account_id IN (
          SELECT account_id FROM public.accounts_memberships
          WHERE user_id = auth.uid()
        )
      )
    )
  );

-- Only shipper team can create comments
CREATE POLICY rate_card_comments_insert ON public.rate_card_comments
  FOR INSERT
  WITH CHECK (
    account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

-- Add comments
COMMENT ON TABLE public.rate_card_weight_brackets IS 'Weight-based pricing brackets for charges like air freight';
COMMENT ON COLUMN public.rate_card_lane_pairs.supplier_code IS 'Vendor-specific supplier code';
COMMENT ON COLUMN public.rate_card_lane_pairs.forwarder_name IS 'Name of the forwarding company';
COMMENT ON COLUMN public.rate_card_lane_pairs.agreement_type IS 'Type of agreement: Standard, Express, etc.';
COMMENT ON TABLE public.rate_card_approvals IS 'Manages approval workflow for vendor rate cards';
COMMENT ON TABLE public.rate_card_comments IS 'Comments and revision requests on rate cards';