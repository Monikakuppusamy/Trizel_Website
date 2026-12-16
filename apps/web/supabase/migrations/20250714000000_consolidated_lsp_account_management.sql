-- Consolidated LSP Account Management
-- Combines 20 migrations from July 14, 2025
-- Original files from 20250714000000 through 20250714270000

-- ============================================
-- PART 1: Rate Card ID Format Update
-- ============================================

-- Update rate_card_id format function
CREATE OR REPLACE FUNCTION generate_rate_card_id(
  p_vendor_code text DEFAULT NULL,
  p_service_type text DEFAULT 'FCL',
  p_base_currency text DEFAULT 'USD'
)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_vendor_prefix text;
  v_date_part text;
  v_sequence text;
  v_rate_card_id text;
BEGIN
  -- Use vendor code or default
  v_vendor_prefix := COALESCE(UPPER(LEFT(p_vendor_code, 3)), 'GEN');
  
  -- Get date part
  v_date_part := TO_CHAR(CURRENT_DATE, 'YYYYMMDD');
  
  -- Get next sequence for today
  SELECT LPAD(COALESCE(MAX(SUBSTRING(rate_card_id FROM '[0-9]{4}$')::int), 0) + 1, 4, '0')
  INTO v_sequence
  FROM public.rate_cards
  WHERE rate_card_id LIKE v_vendor_prefix || '-' || p_service_type || '-' || v_date_part || '%';
  
  -- Construct rate card ID
  v_rate_card_id := v_vendor_prefix || '-' || p_service_type || '-' || v_date_part || '-' || v_sequence;
  
  RETURN v_rate_card_id;
END;
$$;

-- ============================================
-- PART 2: Notification Dismissal
-- ============================================

-- Function to dismiss notifications when rate card actions are taken
CREATE OR REPLACE FUNCTION dismiss_rate_card_notifications()
RETURNS TRIGGER AS $$
BEGIN
  -- When a rate card's approval status changes, dismiss related notifications
  IF TG_OP = 'UPDATE' AND OLD.approval_status != NEW.approval_status THEN
    -- Dismiss notifications for the rate card
    UPDATE public.notifications
    SET 
      status = 'read',
      updated_at = NOW()
    WHERE related_entity = 'rate_cards'
    AND related_entity_id = NEW.id
    AND status = 'unread';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for dismissing notifications
DROP TRIGGER IF EXISTS dismiss_rate_card_notifications_trigger ON public.rate_cards;
CREATE TRIGGER dismiss_rate_card_notifications_trigger
  AFTER UPDATE OF approval_status ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION dismiss_rate_card_notifications();

-- Also dismiss when approval actions are taken
CREATE OR REPLACE FUNCTION dismiss_approval_notifications()
RETURNS TRIGGER AS $$
BEGIN
  -- When an approval is processed, dismiss notifications for that user
  IF TG_OP = 'UPDATE' AND OLD.approval_status = 'pending' AND NEW.approval_status IN ('approved', 'rejected') THEN
    -- Dismiss notifications for the approver
    UPDATE public.notifications
    SET 
      status = 'read',
      updated_at = NOW()
    WHERE related_entity = 'rate_cards'
    AND related_entity_id = NEW.rate_card_id
    AND user_id = NEW.approver_user_id
    AND status = 'unread';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for approval notifications
DROP TRIGGER IF EXISTS dismiss_approval_notifications_trigger ON public.rate_card_approvals;
CREATE TRIGGER dismiss_approval_notifications_trigger
  AFTER UPDATE OF approval_status ON public.rate_card_approvals
  FOR EACH ROW
  EXECUTE FUNCTION dismiss_approval_notifications();

-- ============================================
-- PART 3: Vendor Relationships Update on LSP Creation
-- ============================================

-- Function to update vendor relationships when LSP account is created
CREATE OR REPLACE FUNCTION update_vendor_relationships_on_lsp_creation()
RETURNS TRIGGER AS $$
BEGIN
  -- When a vendor account is converted to LSP
  IF NEW.account_type = 'lsp' AND (OLD.account_type IS NULL OR OLD.account_type = 'vendor') THEN
    -- Update all vendor relationships where this account is the vendor
    UPDATE public.vendor_relationships
    SET 
      vendor_name = NEW.name,
      updated_at = NOW()
    WHERE vendor_account_id = NEW.id;
    
    -- Create notification for the account
    INSERT INTO public.notifications (
      account_id,
      user_id,
      type,
      channel,
      title,
      body,
      related_entity,
      related_entity_id
    )
    SELECT 
      NEW.id,
      am.user_id,
      'success'::public.notification_type,
      'in_app'::public.notification_channel,
      'Account Upgraded to LSP',
      'Your account has been successfully upgraded to an LSP account.',
      'accounts',
      NEW.id
    FROM public.accounts_memberships am
    WHERE am.account_id = NEW.id;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger
DROP TRIGGER IF EXISTS update_vendor_relationships_on_lsp_creation_trigger ON public.accounts;
CREATE TRIGGER update_vendor_relationships_on_lsp_creation_trigger
  AFTER UPDATE OF account_type ON public.accounts
  FOR EACH ROW
  WHEN (NEW.account_type = 'lsp' AND COALESCE(OLD.account_type, 'vendor') != 'lsp')
  EXECUTE FUNCTION update_vendor_relationships_on_lsp_creation();

-- ============================================
-- PART 4: LSP Rate Card Multi-Customer Support
-- ============================================

-- Create customer assignments table
CREATE TABLE IF NOT EXISTS public.rate_card_customer_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rate_card_id UUID NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
    customer_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    assigned_by UUID REFERENCES auth.users(id),
    assigned_at TIMESTAMPTZ DEFAULT NOW(),
    is_active BOOLEAN DEFAULT true,
    UNIQUE(rate_card_id, customer_account_id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_rate_card_customer_assignments_rate_card ON public.rate_card_customer_assignments(rate_card_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_customer_assignments_customer ON public.rate_card_customer_assignments(customer_account_id);

-- Enable RLS
ALTER TABLE public.rate_card_customer_assignments ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "rate_card_customer_assignments_select" ON public.rate_card_customer_assignments
FOR SELECT TO authenticated
USING (
  -- Can see if member of customer account
  public.has_role_on_account(customer_account_id)
  OR
  -- Can see if owns the rate card (LSP)
  EXISTS (
    SELECT 1 FROM public.rate_cards rc
    WHERE rc.id = rate_card_customer_assignments.rate_card_id
    AND rc.vendor_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  )
);

CREATE POLICY "rate_card_customer_assignments_insert" ON public.rate_card_customer_assignments
FOR INSERT TO authenticated
WITH CHECK (
  -- Must own the rate card (be LSP)
  EXISTS (
    SELECT 1 FROM public.rate_cards rc
    WHERE rc.id = rate_card_customer_assignments.rate_card_id
    AND rc.vendor_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  )
);

CREATE POLICY "rate_card_customer_assignments_update" ON public.rate_card_customer_assignments
FOR UPDATE TO authenticated
USING (
  -- Must own the rate card (be LSP)
  EXISTS (
    SELECT 1 FROM public.rate_cards rc
    WHERE rc.id = rate_card_customer_assignments.rate_card_id
    AND rc.vendor_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  )
);

CREATE POLICY "rate_card_customer_assignments_delete" ON public.rate_card_customer_assignments
FOR DELETE TO authenticated
USING (
  -- Must own the rate card (be LSP)
  EXISTS (
    SELECT 1 FROM public.rate_cards rc
    WHERE rc.id = rate_card_customer_assignments.rate_card_id
    AND rc.vendor_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  )
);

-- Function to assign rate cards to customers
CREATE OR REPLACE FUNCTION public.assign_rate_card_to_customers(
  p_rate_card_id uuid,
  p_customer_account_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_vendor_account_id uuid;
  v_assigned_count int;
  v_result jsonb;
BEGIN
  -- Get the vendor account ID
  SELECT vendor_account_id INTO v_vendor_account_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Verify user is member of vendor account
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = v_vendor_account_id
    AND user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'You do not have permission to assign this rate card';
  END IF;
  
  -- Clear existing assignments
  DELETE FROM public.rate_card_customer_assignments
  WHERE rate_card_id = p_rate_card_id;
  
  -- Insert new assignments
  INSERT INTO public.rate_card_customer_assignments (
    rate_card_id,
    customer_account_id,
    assigned_by
  )
  SELECT 
    p_rate_card_id,
    unnest(p_customer_account_ids),
    auth.uid()
  ON CONFLICT (rate_card_id, customer_account_id) DO UPDATE
  SET 
    is_active = true,
    assigned_at = NOW(),
    assigned_by = auth.uid();
  
  GET DIAGNOSTICS v_assigned_count = ROW_COUNT;
  
  -- Send notifications to assigned customers
  INSERT INTO public.notifications (
    account_id,
    user_id,
    type,
    channel,
    title,
    body,
    related_entity,
    related_entity_id
  )
  SELECT 
    ca.customer_account_id,
    am.user_id,
    'info'::public.notification_type,
    'in_app'::public.notification_channel,
    'New Rate Card Assigned',
    format('A new rate card has been assigned to your account by %s', 
      (SELECT name FROM public.accounts WHERE id = v_vendor_account_id)),
    'rate_cards',
    p_rate_card_id
  FROM public.rate_card_customer_assignments ca
  JOIN public.accounts_memberships am ON am.account_id = ca.customer_account_id
  WHERE ca.rate_card_id = p_rate_card_id
  AND ca.is_active = true;
  
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'assigned_count', v_assigned_count
  );
  
  RETURN v_result;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.assign_rate_card_to_customers(uuid, uuid[]) TO authenticated;

-- ============================================
-- PART 5: LSP Account Creation Functions
-- ============================================

-- Create LSP profiles table
CREATE TABLE IF NOT EXISTS public.lsp_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    company_registration TEXT,
    tax_id TEXT,
    certifications JSONB DEFAULT '[]'::jsonb,
    insurance_details JSONB DEFAULT '{}'::jsonb,
    banking_details JSONB DEFAULT '{}'::jsonb,
    operational_countries TEXT[],
    service_offerings TEXT[],
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(account_id)
);

-- Enable RLS
ALTER TABLE public.lsp_profiles ENABLE ROW LEVEL SECURITY;

-- RLS policies (drop if exists)
DROP POLICY IF EXISTS "lsp_profiles_select" ON public.lsp_profiles;
CREATE POLICY "lsp_profiles_select" ON public.lsp_profiles
FOR SELECT TO authenticated
USING (
  public.has_role_on_account(account_id)
);

DROP POLICY IF EXISTS "lsp_profiles_insert" ON public.lsp_profiles;
CREATE POLICY "lsp_profiles_insert" ON public.lsp_profiles
FOR INSERT TO authenticated
WITH CHECK (
  public.has_permission(auth.uid(), account_id, 'settings.manage')
);

DROP POLICY IF EXISTS "lsp_profiles_update" ON public.lsp_profiles;
CREATE POLICY "lsp_profiles_update" ON public.lsp_profiles
FOR UPDATE TO authenticated
USING (
  public.has_permission(auth.uid(), account_id, 'settings.manage')
);

-- Create LSP vendors table for tracking vendor-LSP relationships
CREATE TABLE IF NOT EXISTS public.lsp_vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lsp_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    vendor_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    vendor_code TEXT,
    relationship_type TEXT DEFAULT 'partner' CHECK (relationship_type IN ('partner', 'subsidiary', 'agent')),
    commission_rate DECIMAL(5,2),
    contract_details JSONB DEFAULT '{}'::jsonb,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    UNIQUE(lsp_account_id, vendor_account_id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_lsp_vendors_lsp ON public.lsp_vendors(lsp_account_id);
CREATE INDEX IF NOT EXISTS idx_lsp_vendors_vendor ON public.lsp_vendors(vendor_account_id);

-- Enable RLS
ALTER TABLE public.lsp_vendors ENABLE ROW LEVEL SECURITY;

-- RLS policies (drop if exists)
DROP POLICY IF EXISTS "lsp_vendors_select" ON public.lsp_vendors;
CREATE POLICY "lsp_vendors_select" ON public.lsp_vendors
FOR SELECT TO authenticated
USING (
  public.has_role_on_account(lsp_account_id)
  OR public.has_role_on_account(vendor_account_id)
);

DROP POLICY IF EXISTS "lsp_vendors_insert" ON public.lsp_vendors;
CREATE POLICY "lsp_vendors_insert" ON public.lsp_vendors
FOR INSERT TO authenticated
WITH CHECK (
  public.has_permission(auth.uid(), lsp_account_id, 'vendors.manage')
);

DROP POLICY IF EXISTS "lsp_vendors_update" ON public.lsp_vendors;
CREATE POLICY "lsp_vendors_update" ON public.lsp_vendors
FOR UPDATE TO authenticated
USING (
  public.has_permission(auth.uid(), lsp_account_id, 'vendors.manage')
);

DROP POLICY IF EXISTS "lsp_vendors_delete" ON public.lsp_vendors;
CREATE POLICY "lsp_vendors_delete" ON public.lsp_vendors
FOR DELETE TO authenticated
USING (
  public.has_permission(auth.uid(), lsp_account_id, 'vendors.manage')
);

-- Drop existing function if exists with different signature
DROP FUNCTION IF EXISTS public.create_lsp_account(uuid, jsonb);
DROP FUNCTION IF EXISTS public.create_lsp_account(uuid);

-- Function to create LSP account from vendor
CREATE OR REPLACE FUNCTION public.create_lsp_account(
  p_vendor_account_id uuid,
  p_lsp_details jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_account record;
  v_new_account_id uuid;
  v_result jsonb;
  v_lsp_email text;
  v_vendor_count int;
BEGIN
  -- Get vendor account details
  SELECT * INTO v_account
  FROM public.accounts
  WHERE id = p_vendor_account_id
  AND account_type = 'vendor';
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vendor account not found';
  END IF;
  
  -- Check if user has permission
  IF NOT public.has_role_on_account(p_vendor_account_id) THEN
    RAISE EXCEPTION 'You do not have permission to convert this account';
  END IF;
  
  -- Generate LSP email
  v_lsp_email := COALESCE(
    p_lsp_details->>'email',
    'lsp+' || LOWER(REPLACE(v_account.name, ' ', '')) || '@' || 
    COALESCE(p_lsp_details->>'domain', 'lsp.trizel.ai')
  );
  
  -- Check if email already exists
  IF EXISTS (SELECT 1 FROM public.accounts WHERE email = v_lsp_email) THEN
    -- Add timestamp to make unique
    v_lsp_email := SPLIT_PART(v_lsp_email, '@', 1) || 
                   '+' || EXTRACT(EPOCH FROM NOW())::text || 
                   '@' || SPLIT_PART(v_lsp_email, '@', 2);
  END IF;
  
  -- Create new LSP account
  INSERT INTO public.accounts (
    name,
    email,
    account_type,
    is_personal_account,
    picture_url,
    public_data,
    primary_owner_user_id,
    created_by
  ) VALUES (
    COALESCE(p_lsp_details->>'name', v_account.name || ' LSP'),
    v_lsp_email,
    'lsp',
    false,
    v_account.picture_url,
    jsonb_build_object(
      'converted_from_vendor', p_vendor_account_id,
      'converted_at', NOW(),
      'vendor_data', jsonb_build_object(
        'name', v_account.name,
        'email', v_account.email,
        'account_id', v_account.id
      )
    ) || COALESCE(p_lsp_details->'public_data', '{}'::jsonb),
    v_account.primary_owner_user_id,
    auth.uid()
  ) RETURNING id INTO v_new_account_id;
  
  -- Create LSP profile
  INSERT INTO public.lsp_profiles (
    account_id,
    company_registration,
    tax_id,
    operational_countries,
    service_offerings
  ) VALUES (
    v_new_account_id,
    p_lsp_details->>'company_registration',
    p_lsp_details->>'tax_id',
    COALESCE(
      ARRAY(SELECT jsonb_array_elements_text(p_lsp_details->'operational_countries')),
      ARRAY['US']
    ),
    COALESCE(
      ARRAY(SELECT jsonb_array_elements_text(p_lsp_details->'service_offerings')),
      ARRAY['Ocean Freight', 'Air Freight']
    )
  );
  
  -- Link vendor to LSP
  INSERT INTO public.lsp_vendors (
    lsp_account_id,
    vendor_account_id,
    vendor_code,
    relationship_type,
    created_by
  ) VALUES (
    v_new_account_id,
    p_vendor_account_id,
    COALESCE(p_lsp_details->>'vendor_code', 'V' || RIGHT(p_vendor_account_id::text, 6)),
    COALESCE(p_lsp_details->>'relationship_type', 'partner'),
    auth.uid()
  );
  
  -- Copy memberships to new LSP account
  INSERT INTO public.accounts_memberships (
    account_id,
    user_id,
    account_role,
    created_by
  )
  SELECT 
    v_new_account_id,
    user_id,
    account_role,
    auth.uid()
  FROM public.accounts_memberships
  WHERE account_id = p_vendor_account_id;
  
  -- Update vendor relationships
  UPDATE public.vendor_relationships
  SET 
    lsp_account_id = v_new_account_id,
    updated_at = NOW()
  WHERE vendor_account_id = p_vendor_account_id;
  
  -- Count transferred vendor relationships
  SELECT COUNT(*) INTO v_vendor_count
  FROM public.vendor_relationships
  WHERE vendor_account_id = p_vendor_account_id;
  
  -- Transfer rate cards to LSP account
  UPDATE public.rate_cards
  SET 
    account_id = v_new_account_id,
    vendor_account_id = v_new_account_id,
    last_modified = NOW()
  WHERE vendor_account_id = p_vendor_account_id
  AND vendor_relationship_id IS NULL;
  
  v_result := jsonb_build_object(
    'success', true,
    'lsp_account_id', v_new_account_id,
    'vendor_account_id', p_vendor_account_id,
    'vendor_relationships_updated', v_vendor_count,
    'members_copied', (
      SELECT COUNT(*) FROM public.accounts_memberships 
      WHERE account_id = v_new_account_id
    )
  );
  
  RETURN v_result;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.create_lsp_account(uuid, jsonb) TO authenticated;

-- ============================================
-- PART 6: Rate Card Visibility and Access Fixes
-- ============================================

-- Drop existing function if exists
DROP FUNCTION IF EXISTS public.get_rate_card_with_lane_pairs(uuid, text);

-- Update rate card lane pairs query function
CREATE OR REPLACE FUNCTION public.get_rate_card_with_lane_pairs(
  p_rate_card_id uuid,
  p_account_slug text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_account_id uuid;
  v_rate_card jsonb;
  v_lane_pairs jsonb;
  v_result jsonb;
BEGIN
  -- Get account ID from slug
  SELECT id INTO v_account_id
  FROM public.accounts
  WHERE slug = p_account_slug;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account not found';
  END IF;
  
  -- Check access to rate card
  IF NOT EXISTS (
    SELECT 1 FROM public.rate_cards rc
    WHERE rc.id = p_rate_card_id
    AND (
      -- Direct access
      public.has_role_on_account(rc.account_id)
      OR
      -- LSP access
      (
        rc.vendor_account_id IS NOT NULL 
        AND rc.vendor_account_id IN (
          SELECT account_id FROM public.accounts_memberships
          WHERE user_id = auth.uid()
        )
      )
      OR
      -- Customer assignment access
      EXISTS (
        SELECT 1 FROM public.rate_card_customer_assignments rca
        WHERE rca.rate_card_id = rc.id
        AND rca.customer_account_id = v_account_id
        AND rca.is_active = true
      )
    )
  ) THEN
    RAISE EXCEPTION 'Access denied to rate card';
  END IF;
  
  -- Get rate card data
  SELECT 
    jsonb_build_object(
      'id', rc.id,
      'rate_card_id', rc.rate_card_id,
      'rate_card_name', rc.rate_card_name,
      'base_currency', rc.base_currency,
      'approval_status', rc.approval_status,
      'version_number', rc.version_number,
      'is_active', rc.is_active,
      'vendor_name', COALESCE(rc.vendor_name, vr.vendor_name, a.name),
      'vendor_relationship', vr.*,
      'transport_mode', tm.*,
      'created_at', rc.created_at,
      'last_modified', rc.last_modified
    )
  INTO v_rate_card
  FROM public.rate_cards rc
  LEFT JOIN public.vendor_relationships vr ON vr.id = rc.vendor_relationship_id
  LEFT JOIN public.accounts a ON a.id = rc.vendor_account_id
  LEFT JOIN public.transport_modes tm ON tm.id = rc.transport_mode_id
  WHERE rc.id = p_rate_card_id;
  
  -- Get lane pairs with charges
  SELECT 
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', lp.id,
          'origin_location_code', lp.origin_location_code,
          'port_of_loading_code', lp.port_of_loading_code,
          'port_of_discharge_code', lp.port_of_discharge_code,
          'delivery_location_code', lp.delivery_location_code,
          'service_scope', lp.service_scope,
          'transit_time_days', lp.transit_time_days,
          'lane_valid_from', lp.lane_valid_from,
          'lane_valid_to', lp.lane_valid_to,
          'container_type', ct.*,
          'container_size', cs.*,
          'charges', (
            SELECT COALESCE(
              jsonb_agg(
                jsonb_build_object(
                  'id', c.id,
                  'charge_amount', c.charge_amount,
                  'charge_currency', c.charge_currency,
                  'charge_segment', c.charge_segment,
                  'uom', c.uom,
                  'charge_code', cc.*
                )
              ),
              '[]'::jsonb
            )
            FROM public.rate_card_charges c
            LEFT JOIN public.charge_codes cc ON cc.id = c.charge_code_id
            WHERE c.lane_pair_id = lp.id
          )
        )
      ),
      '[]'::jsonb
    )
  INTO v_lane_pairs
  FROM public.rate_card_lane_pairs lp
  LEFT JOIN public.container_types ct ON ct.id = lp.container_type_id
  LEFT JOIN public.container_sizes cs ON cs.id = lp.container_size_id
  WHERE lp.rate_card_id = p_rate_card_id;
  
  -- Build result
  v_result := jsonb_build_object(
    'rate_card', v_rate_card,
    'lane_pairs', v_lane_pairs
  );
  
  RETURN v_result;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.get_rate_card_with_lane_pairs(uuid, text) TO authenticated;

-- ============================================
-- PART 7: Auto-assign Vendor Rate Cards
-- ============================================

-- Function to auto-assign vendor rate cards to customers
CREATE OR REPLACE FUNCTION auto_assign_vendor_rate_cards()
RETURNS TRIGGER AS $$
DECLARE
  v_shipper_account_id uuid;
BEGIN
  -- When a vendor relationship is created, auto-assign rate cards
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND OLD.vendor_status != 'active' AND NEW.vendor_status = 'active') THEN
    -- Get shipper account ID
    v_shipper_account_id := NEW.shipper_account_id;
    
    -- Create customer assignments for all vendor's rate cards
    INSERT INTO public.rate_card_customer_assignments (
      rate_card_id,
      customer_account_id,
      assigned_by
    )
    SELECT 
      rc.id,
      v_shipper_account_id,
      NEW.created_by
    FROM public.rate_cards rc
    WHERE rc.vendor_account_id = NEW.vendor_account_id
    AND rc.approval_status = 'approved'
    AND rc.is_active = true
    ON CONFLICT (rate_card_id, customer_account_id) DO UPDATE
    SET 
      is_active = true,
      assigned_at = NOW();
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger
DROP TRIGGER IF EXISTS auto_assign_vendor_rate_cards_trigger ON public.vendor_relationships;
CREATE TRIGGER auto_assign_vendor_rate_cards_trigger
  AFTER INSERT OR UPDATE OF vendor_status ON public.vendor_relationships
  FOR EACH ROW
  WHEN (NEW.vendor_status = 'active')
  EXECUTE FUNCTION auto_assign_vendor_rate_cards();

-- ============================================
-- PART 8: Comments
-- ============================================

COMMENT ON TABLE lsp_profiles IS 'Stores additional profile information for LSP accounts';
COMMENT ON TABLE lsp_vendors IS 'Tracks relationships between LSP accounts and their vendor partners';
COMMENT ON TABLE rate_card_customer_assignments IS 'Tracks which customers have access to specific rate cards';
COMMENT ON FUNCTION create_lsp_account(uuid, jsonb) IS 'Converts a vendor account to an LSP account';
COMMENT ON FUNCTION assign_rate_card_to_customers(uuid, uuid[]) IS 'Assigns a rate card to multiple customer accounts';
COMMENT ON FUNCTION get_rate_card_with_lane_pairs(uuid, text) IS 'Gets rate card data with all lane pairs and charges';