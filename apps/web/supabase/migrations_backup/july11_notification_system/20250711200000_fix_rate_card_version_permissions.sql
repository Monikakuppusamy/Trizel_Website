-- Fix permission check in create_rate_card_version function
-- The function was checking rate_cards.manage permission but vendors might not have this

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
  v_is_vendor BOOLEAN;
  v_vendor_owns_card BOOLEAN;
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
  
  -- Check if user is a vendor
  SELECT EXISTS(
    SELECT 1 FROM public.accounts_memberships
    WHERE user_id = auth.uid()
    AND account_role = 'vendor'
  ) INTO v_is_vendor;
  
  -- Check if this vendor owns the rate card
  IF v_is_vendor AND v_old_rate_card.vendor_relationship_id IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM public.vendor_relationships vr
      JOIN public.accounts_memberships am ON am.account_id = vr.vendor_account_id
      WHERE vr.id = v_old_rate_card.vendor_relationship_id
      AND am.user_id = auth.uid()
    ) INTO v_vendor_owns_card;
  ELSE
    v_vendor_owns_card := false;
  END IF;
  
  -- Allow if user has manage permission OR is the vendor who owns the card
  IF NOT (
    public.has_permission(auth.uid(), v_account_id, 'rate_cards.manage'::public.app_permissions)
    OR v_vendor_owns_card
    OR public.has_role_on_account(v_account_id) -- Allow any team member of the account
  ) THEN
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
  
  -- Copy charges to the new version (without notes column)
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