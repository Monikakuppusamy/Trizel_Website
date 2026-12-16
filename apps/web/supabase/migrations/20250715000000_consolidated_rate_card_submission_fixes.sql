-- Consolidated Rate Card Submission and Notification Fixes
-- Combines 18 migrations from July 15, 2025
-- Original files:
-- - 20250715000000_fix_lsp_rate_card_submission.sql
-- - 20250715000001_add_vendor_name_to_rate_cards.sql
-- - 20250715000003_grant_version_function_permissions.sql
-- - 20250715000008_fix_rate_card_versioning_final.sql
-- - 20250715000009_fix_notifications_title_column.sql through 20250715000023_fix_rate_card_approvals_final.sql

-- ============================================
-- PART 1: Rate Card Schema Updates
-- ============================================

-- Add vendor_name column if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'vendor_name') THEN
    ALTER TABLE public.rate_cards ADD COLUMN vendor_name TEXT;
  END IF;
END $$;

-- Add missing columns for approval workflow
DO $$ 
BEGIN
  -- Add approval_metadata column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'approval_metadata') THEN
    ALTER TABLE public.rate_cards ADD COLUMN approval_metadata JSONB DEFAULT '{}'::jsonb;
  END IF;

  -- Add approval_type column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'approval_type') THEN
    ALTER TABLE public.rate_cards ADD COLUMN approval_type TEXT DEFAULT 'submitted';
  END IF;

  -- Add submitted_at column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'submitted_at') THEN
    ALTER TABLE public.rate_cards ADD COLUMN submitted_at TIMESTAMPTZ;
  END IF;

  -- Add created_by column
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'created_by') THEN
    ALTER TABLE public.rate_cards ADD COLUMN created_by UUID REFERENCES auth.users(id);
  END IF;
END $$;

-- Update approval_status constraint to include pending_approval
ALTER TABLE public.rate_cards 
DROP CONSTRAINT IF EXISTS rate_cards_approval_status_check;

ALTER TABLE public.rate_cards 
ADD CONSTRAINT rate_cards_approval_status_check 
CHECK (approval_status IN ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'pending_approval', 'archived'));

-- ============================================
-- PART 2: Notification System Fixes
-- ============================================

-- Add title column to notifications if missing
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'notifications' 
                 AND column_name = 'title') THEN
    ALTER TABLE public.notifications ADD COLUMN title TEXT;
  END IF;
END $$;

-- ============================================
-- PART 3: Rate Card Approvers Table
-- ============================================

-- Create rate_card_approvers table for managing who can approve rate cards
CREATE TABLE IF NOT EXISTS public.rate_card_approvers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    UNIQUE(account_id, user_id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_rate_card_approvers_account_id ON rate_card_approvers(account_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_approvers_user_id ON rate_card_approvers(user_id);

-- Enable RLS
ALTER TABLE rate_card_approvers ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "rate_card_approvers_select" ON rate_card_approvers
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM accounts_memberships
            WHERE account_id = rate_card_approvers.account_id
            AND user_id = auth.uid()
        )
    );

CREATE POLICY "rate_card_approvers_insert" ON rate_card_approvers
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
    );

CREATE POLICY "rate_card_approvers_update" ON rate_card_approvers
    FOR UPDATE
    TO authenticated
    USING (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
    );

CREATE POLICY "rate_card_approvers_delete" ON rate_card_approvers
    FOR DELETE
    TO authenticated
    USING (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
    );

-- Create rate_card_approvals table for tracking approval requests
CREATE TABLE IF NOT EXISTS public.rate_card_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rate_card_id UUID NOT NULL REFERENCES rate_cards(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    approver_email VARCHAR(255) NOT NULL,
    approver_name VARCHAR(255),
    approval_role VARCHAR(100),
    approval_sequence INTEGER DEFAULT 1,
    is_final_approver BOOLEAN DEFAULT false,
    approval_status VARCHAR(50) DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
    approval_token UUID DEFAULT gen_random_uuid(),
    approver_user_id UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    comments TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_rate_card_id ON rate_card_approvals(rate_card_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_account_id ON rate_card_approvals(account_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_token ON rate_card_approvals(approval_token);

-- Enable RLS
ALTER TABLE rate_card_approvals ENABLE ROW LEVEL SECURITY;

-- RLS policies for rate_card_approvals
CREATE POLICY "rate_card_approvals_select" ON rate_card_approvals
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM accounts_memberships
            WHERE account_id = rate_card_approvals.account_id
            AND user_id = auth.uid()
        )
    );

CREATE POLICY "rate_card_approvals_insert" ON rate_card_approvals
    FOR INSERT
    TO authenticated
    WITH CHECK (true); -- Controlled by function logic

CREATE POLICY "rate_card_approvals_update" ON rate_card_approvals
    FOR UPDATE
    TO authenticated
    USING (
        approver_user_id = auth.uid() OR
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
    );

-- ============================================
-- PART 4: Rate Card Submission Function
-- ============================================

-- Drop existing function to recreate with all fixes
DROP FUNCTION IF EXISTS public.submit_rate_card_for_approval(uuid, jsonb);

-- Create consolidated submit function that handles all cases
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
  v_approval_count int;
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

  -- Update vendor_name in rate_cards table
  UPDATE public.rate_cards 
  SET vendor_name = v_vendor_name
  WHERE id = p_rate_card_id;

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

  -- Delete any existing approvals for this rate card
  DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

  -- Handle specific approvers if provided
  IF p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 THEN
    -- Create approval records for each approver
    FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
    LOOP
      v_token := gen_random_uuid();
      
      -- Try to find user by email
      SELECT id INTO v_user_id
      FROM public.accounts
      WHERE email = v_approver->>'email'
      AND is_personal_account = true;

      -- Insert approval record with the correct column structure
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
        v_shipper_account_id,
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
      ) RETURNING id INTO v_approval_id;
    END LOOP;
    
    SELECT COUNT(*) INTO v_approval_count FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;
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
      created_at,
      created_by
    )
    SELECT 
      p_rate_card_id,
      v_shipper_account_id,
      a.email,
      a.name,
      am.account_role,
      ROW_NUMBER() OVER (ORDER BY a.created_at), -- Sequential approval order
      false, -- Not final approver by default
      'pending',
      gen_random_uuid(),
      am.user_id,
      now(),
      v_current_user
    FROM public.accounts_memberships am
    JOIN public.role_permissions rp ON am.account_role = rp.role
    JOIN public.accounts a ON a.id = am.user_id AND a.is_personal_account = true
    WHERE am.account_id = v_shipper_account_id
    AND rp.permission = 'rate_cards.approve'
    AND am.user_id != v_current_user;
    
    GET DIAGNOSTICS v_approval_count = ROW_COUNT;
  END IF;

  -- Create notifications for all users with approve permission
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

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'pending_approval',
    'approvers_created', v_approval_count,
    'is_lsp_assigned', v_is_lsp_assigned
  );

  RETURN v_result;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval(uuid, jsonb) TO authenticated;

-- ============================================
-- PART 5: Rate Card Versioning Function
-- ============================================

-- Drop and recreate the versioning function with all fixes
DROP FUNCTION IF EXISTS public.create_rate_card_version(uuid, text);

CREATE OR REPLACE FUNCTION public.create_rate_card_version(
  p_rate_card_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_rate_card_id uuid;
  v_current_version integer;
  v_new_version integer;
  v_account_id uuid;
  v_result jsonb;
BEGIN
  -- Get current rate card details
  SELECT version_number, account_id
  INTO v_current_version, v_account_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Check if user has permission
  IF NOT public.has_permission(auth.uid(), v_account_id, 'rate_cards.manage') THEN
    RAISE EXCEPTION 'You do not have permission to create versions of this rate card';
  END IF;

  -- Calculate new version number
  v_new_version := v_current_version + 1;

  -- Generate new ID for the version
  v_new_rate_card_id := gen_random_uuid();

  -- Create new rate card as a copy
  INSERT INTO public.rate_cards (
    id,
    account_id,
    rate_card_id,
    rate_card_name,
    carrier_id,
    transport_mode_id,
    base_currency,
    comments,
    version_number,
    parent_rate_card_id,
    version_reason,
    is_active,
    approval_status,
    created_by,
    vendor_relationship_id,
    vendor_account_id,
    vendor_name,
    created_at,
    is_latest_version,
    version_notes
  )
  SELECT 
    v_new_rate_card_id,
    account_id,
    rate_card_id,
    rate_card_name,
    carrier_id,
    transport_mode_id,
    base_currency,
    comments,
    v_new_version,
    id, -- parent is the current rate card
    p_reason,
    false, -- new version starts as inactive
    'draft', -- new version starts as draft
    auth.uid(),
    vendor_relationship_id,
    vendor_account_id,
    vendor_name,
    now(),
    true, -- new version is latest
    p_reason
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  -- Mark current version as not latest
  UPDATE public.rate_cards
  SET is_latest_version = false
  WHERE id = p_rate_card_id;

  -- Copy lane pairs
  INSERT INTO public.rate_card_lane_pairs (
    id,
    account_id,
    rate_card_id,
    origin_location_id,
    origin_location_code,
    port_of_loading_id,
    port_of_loading_code,
    port_of_discharge_id,
    port_of_discharge_code,
    delivery_location_id,
    delivery_location_code,
    service_scope,
    container_type_id,
    container_size_id,
    transit_time_days,
    free_days,
    lane_valid_from,
    lane_valid_to,
    lane_sell_rate,
    incoterm_id,
    created_at
  )
  SELECT 
    gen_random_uuid(),
    account_id,
    v_new_rate_card_id,
    origin_location_id,
    origin_location_code,
    port_of_loading_id,
    port_of_loading_code,
    port_of_discharge_id,
    port_of_discharge_code,
    delivery_location_id,
    delivery_location_code,
    service_scope,
    container_type_id,
    container_size_id,
    transit_time_days,
    free_days,
    lane_valid_from,
    lane_valid_to,
    lane_sell_rate,
    incoterm_id,
    now()
  FROM public.rate_card_lane_pairs
  WHERE rate_card_id = p_rate_card_id;

  -- Copy charges with correct column mappings
  INSERT INTO public.rate_card_charges (
    id,
    account_id,
    lane_pair_id,
    charge_code_id,
    charge_amount,
    charge_currency,
    unit_of_measurement_id,
    charge_segment,
    exchange_rate_to_base,
    base_currency_amount,
    minimum_charge,
    maximum_charge,
    apply_per_container,
    is_active,
    is_mandatory,
    sort_order,
    created_at,
    created_by,
    updated_by,
    origin_currency,
    ptp_currency,
    destination_currency,
    uom
  )
  SELECT 
    gen_random_uuid(),
    rcc.account_id,
    new_lp.id,
    rcc.charge_code_id,
    rcc.charge_amount,
    rcc.charge_currency,
    rcc.unit_of_measurement_id,
    rcc.charge_segment,
    rcc.exchange_rate_to_base,
    rcc.base_currency_amount,
    rcc.minimum_charge,
    rcc.maximum_charge,
    rcc.apply_per_container,
    rcc.is_active,
    rcc.is_mandatory,
    rcc.sort_order,
    now(),
    auth.uid(),
    auth.uid(),
    rcc.origin_currency,
    rcc.ptp_currency,
    rcc.destination_currency,
    rcc.uom
  FROM public.rate_card_charges rcc
  JOIN public.rate_card_lane_pairs old_lp ON old_lp.id = rcc.lane_pair_id
  JOIN public.rate_card_lane_pairs new_lp ON 
    new_lp.rate_card_id = v_new_rate_card_id
    -- Match lane pairs by their location codes
    AND COALESCE(new_lp.origin_location_code, '') = COALESCE(old_lp.origin_location_code, '')
    AND COALESCE(new_lp.port_of_loading_code, '') = COALESCE(old_lp.port_of_loading_code, '')
    AND COALESCE(new_lp.port_of_discharge_code, '') = COALESCE(old_lp.port_of_discharge_code, '')
    AND COALESCE(new_lp.delivery_location_code, '') = COALESCE(old_lp.delivery_location_code, '')
  WHERE old_lp.rate_card_id = p_rate_card_id;

  -- Build result
  v_result := jsonb_build_object(
    'success', true,
    'new_rate_card_id', v_new_rate_card_id,
    'version_number', v_new_version,
    'parent_rate_card_id', p_rate_card_id
  );

  RETURN v_result;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.create_rate_card_version(uuid, text) TO authenticated;

-- ============================================
-- PART 6: Notification Trigger for Approvals
-- ============================================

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

-- ============================================
-- PART 7: Comments
-- ============================================

COMMENT ON TABLE rate_card_approvers IS 'Stores users who are designated as rate card approvers for an account';
COMMENT ON TABLE rate_card_approvals IS 'Tracks individual approval requests and their status for rate cards';
COMMENT ON FUNCTION submit_rate_card_for_approval IS 'Submits a rate card for approval with optional specific approvers';
COMMENT ON FUNCTION create_rate_card_version IS 'Creates a new version of an existing rate card';