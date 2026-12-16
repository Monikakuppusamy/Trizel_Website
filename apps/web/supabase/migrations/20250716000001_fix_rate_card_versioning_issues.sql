-- Fix Rate Card Versioning Issues
-- 1. Remove lane pair validity check constraint
-- 2. Fix missing data propagation in version creation
-- 3. Create version history view

-- =====================================================
-- PART 1: Remove lane pair validity constraint
-- =====================================================

-- Drop the problematic trigger that prevents copying lane pairs with their original dates
DROP TRIGGER IF EXISTS ensure_lane_validity_within_rate_card ON public.rate_card_lane_pairs;
DROP FUNCTION IF EXISTS public.check_lane_validity_within_rate_card();

-- Create a more lenient constraint that only checks if dates are logical (from < to)
CREATE OR REPLACE FUNCTION public.check_lane_validity_dates()
RETURNS TRIGGER AS $$
BEGIN
  -- Only check that from date is before to date when both are provided
  IF NEW.lane_valid_from IS NOT NULL 
     AND NEW.lane_valid_to IS NOT NULL 
     AND NEW.lane_valid_from > NEW.lane_valid_to THEN
    RAISE EXCEPTION 'Lane valid from date cannot be after lane valid to date';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ensure_lane_validity_dates
  BEFORE INSERT OR UPDATE ON public.rate_card_lane_pairs
  FOR EACH ROW
  EXECUTE FUNCTION public.check_lane_validity_dates();

-- =====================================================
-- PART 2: Fix create_rate_card_version function
-- =====================================================

DROP FUNCTION IF EXISTS public.create_rate_card_version(uuid, text);

CREATE OR REPLACE FUNCTION public.create_rate_card_version(
  p_rate_card_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_rate_card_id uuid;
  v_current_version integer;
  v_new_version integer;
  v_account_id uuid;
  v_vendor_account_id uuid;
  v_result jsonb;
  v_has_permission boolean := false;
BEGIN
  -- Get current rate card details
  SELECT version_number, account_id, vendor_account_id
  INTO v_current_version, v_account_id, v_vendor_account_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Check if user has permission
  -- Allow if user has permission on either the account or vendor account (for LSP)
  IF public.has_permission(auth.uid(), v_account_id, 'rate_cards.manage') THEN
    v_has_permission := true;
  ELSIF v_vendor_account_id IS NOT NULL 
    AND public.has_permission(auth.uid(), v_vendor_account_id, 'rate_cards.manage') THEN
    v_has_permission := true;
  END IF;

  IF NOT v_has_permission THEN
    RAISE EXCEPTION 'You do not have permission to create versions of this rate card';
  END IF;

  -- Calculate new version number
  v_new_version := v_current_version + 1;

  -- Generate new ID for the version
  v_new_rate_card_id := gen_random_uuid();

  -- Create new rate card as a copy (including ALL fields)
  INSERT INTO public.rate_cards (
    id,
    account_id,
    vendor_account_id,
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
    updated_by,
    vendor_relationship_id,
    supplier_code,
    forwarder_name,
    effective_from,
    effective_to,
    is_latest_version,
    version_notes,
    vendor_name,
    approval_metadata,
    approval_type,
    incoterm_id -- Added missing field
  )
  SELECT 
    v_new_rate_card_id,
    account_id,
    vendor_account_id,
    rate_card_id || '-V' || v_new_version,
    rate_card_name || ' (Version ' || v_new_version || ')',
    carrier_id,
    transport_mode_id,
    base_currency,
    comments,
    v_new_version,
    COALESCE(parent_rate_card_id, id), -- If this is first version, parent is current
    p_reason,
    false, -- New version starts inactive
    'draft', -- New version starts as draft
    auth.uid(),
    auth.uid(),
    vendor_relationship_id,
    supplier_code,
    forwarder_name,
    effective_from,
    effective_to,
    true, -- New version is latest
    p_reason,
    vendor_name,
    '{}'::jsonb, -- Reset approval metadata
    'submitted', -- Reset approval type
    incoterm_id -- Copy incoterm
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  -- Mark current version as not latest
  UPDATE public.rate_cards
  SET is_latest_version = false
  WHERE id = p_rate_card_id;

  -- Copy lane pairs with ALL fields
  INSERT INTO public.rate_card_lane_pairs (
    id,
    account_id,
    rate_card_id,
    origin_location_code,
    port_of_loading_code,
    port_of_discharge_code,
    delivery_location_code,
    supplier_code,
    forwarder_name,
    agreement_type,
    yearly_volume,
    direct_or_transhipment,
    service_scope,
    transit_time_days,
    effective_from,
    effective_to,
    lane_valid_from,
    lane_valid_to,
    is_active,
    created_at,
    created_by,
    updated_by,
    -- Additional fields that were missing
    carrier_id,
    service_type_id,
    transport_mode_id,
    container_type_id,
    container_size_id,
    cutoff_time,
    frequency,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    notes
  )
  SELECT 
    gen_random_uuid(),
    lp.account_id,
    v_new_rate_card_id,
    lp.origin_location_code,
    lp.port_of_loading_code,
    lp.port_of_discharge_code,
    lp.delivery_location_code,
    lp.supplier_code,
    lp.forwarder_name,
    lp.agreement_type,
    lp.yearly_volume,
    lp.direct_or_transhipment,
    lp.service_scope,
    lp.transit_time_days,
    lp.effective_from,
    lp.effective_to,
    lp.lane_valid_from,
    lp.lane_valid_to,
    lp.is_active,
    now(),
    auth.uid(),
    auth.uid(),
    -- Additional fields
    lp.carrier_id,
    lp.service_type_id,
    lp.transport_mode_id,
    lp.container_type_id,
    lp.container_size_id,
    lp.cutoff_time,
    lp.frequency,
    lp.demurrage_origin_days,
    lp.detention_origin_days,
    lp.demurrage_destination_days,
    lp.detention_destination_days,
    lp.notes
  FROM public.rate_card_lane_pairs lp
  WHERE lp.rate_card_id = p_rate_card_id;

  -- Copy charges with lane pair mapping (unchanged from before)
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
    -- Match lane pairs by their location codes and characteristics
    AND COALESCE(new_lp.origin_location_code, '') = COALESCE(old_lp.origin_location_code, '')
    AND COALESCE(new_lp.port_of_loading_code, '') = COALESCE(old_lp.port_of_loading_code, '')
    AND COALESCE(new_lp.port_of_discharge_code, '') = COALESCE(old_lp.port_of_discharge_code, '')
    AND COALESCE(new_lp.delivery_location_code, '') = COALESCE(old_lp.delivery_location_code, '')
    -- Also match by container type and size for accurate charge mapping
    AND COALESCE(new_lp.container_type_id::text, '') = COALESCE(old_lp.container_type_id::text, '')
    AND COALESCE(new_lp.container_size_id::text, '') = COALESCE(old_lp.container_size_id::text, '')
  WHERE old_lp.rate_card_id = p_rate_card_id;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'new_rate_card_id', v_new_rate_card_id,
    'new_version', v_new_version,
    'message', 'Rate card version created successfully'
  );

  RETURN v_result;

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.create_rate_card_version(uuid, text) TO authenticated;

-- =====================================================
-- PART 3: Create version history view
-- =====================================================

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
  rc.version_notes,
  rc.created_by,
  u.email as created_by_email,
  COALESCE(parent.rate_card_name, rc.rate_card_name) as original_rate_card_name,
  rc.vendor_name,
  rc.effective_from,
  rc.effective_to
FROM public.rate_cards rc
LEFT JOIN auth.users u ON rc.created_by = u.id
LEFT JOIN public.rate_cards parent ON rc.parent_rate_card_id = parent.id
WHERE rc.version_number > 1
   OR EXISTS (
     SELECT 1 FROM public.rate_cards child 
     WHERE child.parent_rate_card_id = rc.id
   )
ORDER BY COALESCE(rc.parent_rate_card_id, rc.id), rc.version_number;

-- Grant permissions
GRANT SELECT ON public.rate_card_version_history TO authenticated;

-- Add comment
COMMENT ON VIEW public.rate_card_version_history IS 'View showing version history of rate cards including all versions and their relationships';

-- =====================================================
-- PART 4: Add versioned_at timestamp when creating versions
-- =====================================================

-- Add versioned_at column if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                 WHERE table_schema = 'public' 
                 AND table_name = 'rate_cards' 
                 AND column_name = 'versioned_at') THEN
    ALTER TABLE public.rate_cards ADD COLUMN versioned_at TIMESTAMPTZ;
  END IF;
END $$;

-- Update create_rate_card_version to set versioned_at on the old version
CREATE OR REPLACE FUNCTION public.update_versioned_at()
RETURNS TRIGGER AS $$
BEGIN
  -- When a rate card is no longer the latest version, set versioned_at
  IF OLD.is_latest_version = true AND NEW.is_latest_version = false THEN
    NEW.versioned_at = NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_versioned_at
  BEFORE UPDATE ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.update_versioned_at();

-- Add comments
COMMENT ON COLUMN public.rate_cards.versioned_at IS 'Timestamp when this version was superseded by a newer version';
COMMENT ON FUNCTION public.create_rate_card_version IS 'Creates a new version of a rate card, copying all lane pairs, charges, and related data';