-- =====================================================
-- RATE CARD VERSIONING SYSTEM
-- Implements versioning for rate cards so that edits to
-- approved rate cards create new versions that require approval
-- =====================================================

-- Add versioning columns to rate_cards table
ALTER TABLE public.rate_cards
ADD COLUMN IF NOT EXISTS version_number INTEGER NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS parent_rate_card_id UUID REFERENCES public.rate_cards(id),
ADD COLUMN IF NOT EXISTS is_latest_version BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS versioned_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS version_notes TEXT;

-- Create index for versioning queries
CREATE INDEX IF NOT EXISTS idx_rate_cards_parent_id ON public.rate_cards(parent_rate_card_id);
CREATE INDEX IF NOT EXISTS idx_rate_cards_latest_version ON public.rate_cards(is_latest_version) WHERE is_latest_version = true;
CREATE INDEX IF NOT EXISTS idx_rate_cards_version ON public.rate_cards(parent_rate_card_id, version_number);

-- Update existing rate cards to have version 1
UPDATE public.rate_cards 
SET version_number = 1, is_latest_version = true 
WHERE version_number IS NULL;

-- Function to create a new version of a rate card
CREATE OR REPLACE FUNCTION public.create_rate_card_version(
  p_rate_card_id UUID,
  p_version_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old_rate_card RECORD;
  v_new_rate_card_id UUID;
  v_new_version_number INTEGER;
  v_account_id UUID;
BEGIN
  -- Get the current rate card
  SELECT * INTO v_old_rate_card
  FROM public.rate_cards
  WHERE id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Check if user has permission to edit this rate card
  v_account_id := v_old_rate_card.account_id;
  
  IF NOT public.has_permission(auth.uid(), v_account_id, 'rate_cards.manage'::public.app_permissions) THEN
    RAISE EXCEPTION 'You do not have permission to edit this rate card';
  END IF;
  
  -- Only allow versioning of approved rate cards
  IF v_old_rate_card.approval_status != 'approved' THEN
    RAISE EXCEPTION 'Only approved rate cards can be versioned. Current status: %', v_old_rate_card.approval_status;
  END IF;
  
  -- Calculate the new version number
  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_new_version_number
  FROM public.rate_cards
  WHERE parent_rate_card_id = p_rate_card_id
     OR (id = p_rate_card_id AND parent_rate_card_id IS NULL);
  
  -- Mark the old rate card as not the latest version
  UPDATE public.rate_cards
  SET is_latest_version = false,
      versioned_at = NOW()
  WHERE id = p_rate_card_id;
  
  -- Create the new rate card version
  INSERT INTO public.rate_cards (
    account_id,
    vendor_relationship_id,
    rate_card_id,
    rate_card_name,
    supplier_code,
    forwarder_name,
    effective_from,
    effective_to,
    base_currency,
    comments,
    parent_rate_card_id,
    version_number,
    is_latest_version,
    approval_status,
    version_notes,
    created_by,
    updated_by,
    is_active
  )
  SELECT 
    account_id,
    vendor_relationship_id,
    rate_card_id || '_V' || v_new_version_number,
    rate_card_name || ' (Version ' || v_new_version_number || ')',
    supplier_code,
    forwarder_name,
    CURRENT_DATE, -- New version starts from today
    effective_to,
    base_currency,
    comments,
    COALESCE(parent_rate_card_id, id), -- If this is version 1, use its ID as parent
    v_new_version_number,
    true, -- This is the latest version
    'draft', -- New versions start as draft
    p_version_notes,
    auth.uid(),
    auth.uid(),
    true
  FROM public.rate_cards
  WHERE id = p_rate_card_id
  RETURNING id INTO v_new_rate_card_id;
  
  -- Copy lane pairs to the new version
  INSERT INTO public.rate_card_lane_pairs (
    account_id,
    rate_card_id,
    service_scope,
    origin_location_code,
    port_of_loading_code,
    port_of_discharge_code,
    delivery_location_code,
    carrier_id,
    service_type_id,
    transport_mode_id,
    container_type_id,
    container_size_id,
    effective_from,
    effective_to,
    transit_time_days,
    cutoff_time,
    frequency,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    is_active,
    notes,
    created_by,
    updated_by
  )
  SELECT 
    account_id,
    v_new_rate_card_id, -- Link to new rate card
    service_scope,
    origin_location_code,
    port_of_loading_code,
    port_of_discharge_code,
    delivery_location_code,
    carrier_id,
    service_type_id,
    transport_mode_id,
    container_type_id,
    container_size_id,
    CURRENT_DATE, -- New effective from
    effective_to,
    transit_time_days,
    cutoff_time,
    frequency,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    is_active,
    notes,
    auth.uid(),
    auth.uid()
  FROM public.rate_card_lane_pairs
  WHERE rate_card_id = p_rate_card_id
    AND is_active = true;
  
  -- Copy charges to the new version
  INSERT INTO public.rate_card_charges (
    account_id,
    lane_pair_id,
    charge_code_id,
    charge_segment,
    charge_currency,
    charge_amount,
    is_active,
    created_by,
    updated_by
  )
  SELECT 
    rc.account_id,
    new_lp.id, -- Map to new lane pair
    rc.charge_code_id,
    rc.charge_segment,
    rc.charge_currency,
    rc.charge_amount,
    rc.is_active,
    auth.uid(),
    auth.uid()
  FROM public.rate_card_charges rc
  JOIN public.rate_card_lane_pairs old_lp ON rc.lane_pair_id = old_lp.id
  JOIN public.rate_card_lane_pairs new_lp ON 
    new_lp.rate_card_id = v_new_rate_card_id
    AND new_lp.port_of_loading_code = old_lp.port_of_loading_code
    AND new_lp.port_of_discharge_code = old_lp.port_of_discharge_code
    AND COALESCE(new_lp.origin_location_code, '') = COALESCE(old_lp.origin_location_code, '')
    AND COALESCE(new_lp.delivery_location_code, '') = COALESCE(old_lp.delivery_location_code, '')
    AND COALESCE(new_lp.container_type_id::text, '') = COALESCE(old_lp.container_type_id::text, '')
    AND COALESCE(new_lp.container_size_id::text, '') = COALESCE(old_lp.container_size_id::text, '')
  WHERE old_lp.rate_card_id = p_rate_card_id
    AND rc.is_active = true;
  
  -- Create notification for the rate card owner
  INSERT INTO public.notifications (
    account_id,
    user_id,
    type,
    body,
    link,
    channel,
    related_entity,
    related_entity_id
  ) 
  SELECT
    v_account_id,
    created_by,
    'info'::public.notification_type,
    format('A new version (V%s) of rate card "%s" has been created', 
      v_new_version_number, 
      v_old_rate_card.rate_card_name
    ),
    format('/home/%s/rate-cards/%s', 
      (SELECT slug FROM public.accounts WHERE id = v_account_id),
      v_new_rate_card_id
    ),
    'in_app'::public.notification_channel,
    'rate_card_version',
    v_new_rate_card_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;
  
  RETURN v_new_rate_card_id;
END;
$$;

-- Function to check if a rate card should be versioned on edit
CREATE OR REPLACE FUNCTION public.should_version_rate_card(
  p_rate_card_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_approval_status TEXT;
BEGIN
  SELECT approval_status INTO v_approval_status
  FROM public.rate_cards
  WHERE id = p_rate_card_id;
  
  -- Only approved rate cards need versioning
  RETURN v_approval_status = 'approved';
END;
$$;

-- Trigger function to prevent direct edits to approved rate cards
CREATE OR REPLACE FUNCTION public.prevent_approved_rate_card_edit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Allow updates to certain fields that don't affect the contract
  IF OLD.approval_status = 'approved' AND NEW.approval_status = 'approved' THEN
    -- Check if any significant fields have changed
    IF OLD.rate_card_name != NEW.rate_card_name
       OR OLD.effective_from != NEW.effective_from
       OR OLD.effective_to != NEW.effective_to
       OR OLD.base_currency != NEW.base_currency
       OR OLD.supplier_code != NEW.supplier_code
       OR OLD.forwarder_name != NEW.forwarder_name
       OR OLD.comments != NEW.comments THEN
      RAISE EXCEPTION 'Cannot edit approved rate card. Please create a new version instead.';
    END IF;
  END IF;
  
  -- Allow the update if it's just changing status or other non-contract fields
  RETURN NEW;
END;
$$;

-- Create trigger to enforce versioning
CREATE TRIGGER enforce_rate_card_versioning
BEFORE UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION public.prevent_approved_rate_card_edit();

-- Similar trigger for lane pairs
CREATE OR REPLACE FUNCTION public.prevent_approved_lane_pair_edit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rate_card_status TEXT;
BEGIN
  -- Get the rate card status
  SELECT approval_status INTO v_rate_card_status
  FROM public.rate_cards
  WHERE id = NEW.rate_card_id;
  
  -- If rate card is approved, prevent edits
  IF v_rate_card_status = 'approved' THEN
    -- Allow only deactivation
    IF OLD.is_active = true AND NEW.is_active = false THEN
      RETURN NEW;
    END IF;
    
    RAISE EXCEPTION 'Cannot edit lane pairs of an approved rate card. Please create a new version.';
  END IF;
  
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_lane_pair_versioning
BEFORE UPDATE ON public.rate_card_lane_pairs
FOR EACH ROW
EXECUTE FUNCTION public.prevent_approved_lane_pair_edit();

-- Similar trigger for charges
CREATE OR REPLACE FUNCTION public.prevent_approved_charge_edit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rate_card_status TEXT;
BEGIN
  -- Get the rate card status through lane pair
  SELECT rc.approval_status INTO v_rate_card_status
  FROM public.rate_cards rc
  JOIN public.rate_card_lane_pairs lp ON lp.rate_card_id = rc.id
  WHERE lp.id = NEW.lane_pair_id;
  
  -- If rate card is approved, prevent edits
  IF v_rate_card_status = 'approved' THEN
    -- Allow only deactivation
    IF OLD.is_active = true AND NEW.is_active = false THEN
      RETURN NEW;
    END IF;
    
    RAISE EXCEPTION 'Cannot edit charges of an approved rate card. Please create a new version.';
  END IF;
  
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_charge_versioning
BEFORE UPDATE ON public.rate_card_charges
FOR EACH ROW
EXECUTE FUNCTION public.prevent_approved_charge_edit();

-- View to get rate card version history
CREATE OR REPLACE VIEW public.rate_card_version_history AS
SELECT 
  rc.id,
  rc.rate_card_id,
  rc.rate_card_name,
  rc.version_number,
  rc.parent_rate_card_id,
  rc.is_latest_version,
  rc.approval_status,
  rc.created_at,
  rc.versioned_at,
  rc.version_notes,
  rc.created_by,
  u.email as created_by_email,
  COALESCE(parent.rate_card_name, rc.rate_card_name) as original_rate_card_name
FROM public.rate_cards rc
LEFT JOIN auth.users u ON rc.created_by = u.id
LEFT JOIN public.rate_cards parent ON rc.parent_rate_card_id = parent.id
WHERE rc.parent_rate_card_id IS NOT NULL
   OR EXISTS (
     SELECT 1 FROM public.rate_cards child 
     WHERE child.parent_rate_card_id = rc.id
   )
ORDER BY COALESCE(rc.parent_rate_card_id, rc.id), rc.version_number;

-- Grant permissions
GRANT SELECT ON public.rate_card_version_history TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_rate_card_version(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.should_version_rate_card(UUID) TO authenticated;

-- RLS policy for version history view
CREATE POLICY "Users can view version history for their rate cards" ON public.rate_cards
  FOR SELECT TO authenticated
  USING (
    public.has_role_on_account(account_id)
    OR
    -- Vendor can see their own rate cards
    EXISTS (
      SELECT 1 FROM public.vendor_relationships vr
      WHERE vr.id = rate_cards.vendor_relationship_id
      AND EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = vr.vendor_account_id
        AND user_id = auth.uid()
      )
    )
  );