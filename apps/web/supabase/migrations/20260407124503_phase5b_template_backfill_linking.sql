-- =====================================================
-- PHASE 5b: TEMPLATE BACKFILL LINKING
--
-- Allows retroactively linking a charge template to
-- existing rate card charges that match by charge code
-- and geographic scope. Does NOT change charge amounts —
-- only establishes the template linkage for future
-- propagation.
-- =====================================================

-- =====================================================
-- Function: Find unlinked rate card charges that match
-- a template's scope (preview before linking).
--
-- Returns one row per matching rate_card_charge with
-- the rate card name, lane pair info, and current amount.
-- =====================================================

CREATE OR REPLACE FUNCTION public.find_linkable_charges_for_template(
  p_template_id uuid
)
RETURNS TABLE (
  rate_card_id uuid,
  rate_card_name text,
  rate_card_status text,
  rate_card_account_name text,
  lane_pair_id uuid,
  lane_origin text,
  lane_pol text,
  lane_pod text,
  lane_destination text,
  charge_id uuid,
  charge_code_id uuid,
  charge_amount numeric,
  charge_currency text,
  charge_uom text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_template RECORD;
  v_has_origins boolean;
  v_has_pols boolean;
  v_has_pods boolean;
  v_has_destinations boolean;
  v_has_origin_countries boolean;
  v_has_dest_countries boolean;
  v_has_container_types boolean;
  v_has_container_sizes boolean;
  v_template_charge_code_ids uuid[];
BEGIN
  -- Get template
  SELECT ct.*, tm.id as transport_mode_id
  INTO v_template
  FROM public.charge_templates ct
  LEFT JOIN public.transport_modes tm ON tm.transport_mode = ct.transport_mode
  WHERE ct.id = p_template_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template not found: %', p_template_id;
  END IF;

  -- Get charge code IDs from template charges
  SELECT COALESCE(array_agg(ctc.charge_code_id), '{}')
  INTO v_template_charge_code_ids
  FROM public.charge_template_charges ctc
  WHERE ctc.template_id = p_template_id
  AND ctc.charge_code_id IS NOT NULL;

  IF array_length(v_template_charge_code_ids, 1) IS NULL THEN
    RETURN; -- No charge codes to match
  END IF;

  -- Check which junction tables have entries (empty = wildcard/any)
  SELECT EXISTS(SELECT 1 FROM charge_template_origins WHERE template_id = p_template_id) INTO v_has_origins;
  SELECT EXISTS(SELECT 1 FROM charge_template_pols WHERE template_id = p_template_id) INTO v_has_pols;
  SELECT EXISTS(SELECT 1 FROM charge_template_pods WHERE template_id = p_template_id) INTO v_has_pods;
  SELECT EXISTS(SELECT 1 FROM charge_template_destinations WHERE template_id = p_template_id) INTO v_has_destinations;
  SELECT EXISTS(SELECT 1 FROM charge_template_origin_countries WHERE template_id = p_template_id) INTO v_has_origin_countries;
  SELECT EXISTS(SELECT 1 FROM charge_template_destination_countries WHERE template_id = p_template_id) INTO v_has_dest_countries;
  SELECT EXISTS(SELECT 1 FROM charge_template_container_types WHERE template_id = p_template_id) INTO v_has_container_types;
  SELECT EXISTS(SELECT 1 FROM charge_template_container_sizes WHERE template_id = p_template_id) INTO v_has_container_sizes;

  RETURN QUERY
  SELECT
    rc.id as rate_card_id,
    rc.rate_card_name::text as rate_card_name,
    rc.approval_status::text as rate_card_status,
    a.name::text as rate_card_account_name,
    lp.id as lane_pair_id,
    lp.origin_location_code::text as lane_origin,
    lp.port_of_loading_code::text as lane_pol,
    lp.port_of_discharge_code::text as lane_pod,
    lp.delivery_location_code::text as lane_destination,
    rcc.id as charge_id,
    rcc.charge_code_id,
    rcc.charge_amount,
    rcc.charge_currency::text,
    rcc.uom::text as charge_uom
  FROM public.rate_card_charges rcc
  JOIN public.rate_card_lane_pairs lp ON lp.id = rcc.lane_pair_id
  JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
  JOIN public.accounts a ON a.id = rc.account_id
  WHERE
    -- LSP's own rate cards OR customer copies (vendor_account_id = LSP)
    (rc.account_id = v_template.lsp_account_id OR rc.vendor_account_id = v_template.lsp_account_id)
    -- Only latest versions
    AND rc.is_latest_version = true
    -- Charge code matches template charges
    AND rcc.charge_code_id = ANY(v_template_charge_code_ids)
    -- NOT already linked to any template
    AND COALESCE(rcc.is_template_linked, false) = false
    AND rcc.charge_template_id IS NULL
    -- Transport mode match (if template specifies one)
    AND (v_template.transport_mode_id IS NULL OR lp.transport_mode_id = v_template.transport_mode_id)
    -- Container type: use junction table (empty = wildcard)
    AND (NOT v_has_container_types OR lp.container_type_id IN (
      SELECT container_type_id FROM charge_template_container_types WHERE template_id = p_template_id
    ))
    -- Container size: use junction table (empty = wildcard)
    AND (NOT v_has_container_sizes OR lp.container_size_id IN (
      SELECT container_size_id FROM charge_template_container_sizes WHERE template_id = p_template_id
    ))
    -- Origin match (wildcard if junction empty)
    AND (NOT v_has_origins OR lp.origin_location_code IN (
      SELECT location_code FROM charge_template_origins WHERE template_id = p_template_id
    ))
    -- Origin country match
    AND (NOT v_has_origin_countries OR LEFT(lp.origin_location_code, 2) IN (
      SELECT country_code FROM charge_template_origin_countries WHERE template_id = p_template_id
    ))
    -- POL match
    AND (NOT v_has_pols OR lp.port_of_loading_code IN (
      SELECT port_code FROM charge_template_pols WHERE template_id = p_template_id
    ))
    -- POD match
    AND (NOT v_has_pods OR lp.port_of_discharge_code IN (
      SELECT port_code FROM charge_template_pods WHERE template_id = p_template_id
    ))
    -- Destination match
    AND (NOT v_has_destinations OR lp.delivery_location_code IN (
      SELECT location_code FROM charge_template_destinations WHERE template_id = p_template_id
    ))
    -- Destination country match
    AND (NOT v_has_dest_countries OR LEFT(lp.delivery_location_code, 2) IN (
      SELECT country_code FROM charge_template_destination_countries WHERE template_id = p_template_id
    ))
  ORDER BY rc.rate_card_name, lp.origin_location_code, lp.port_of_loading_code;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.find_linkable_charges_for_template(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.find_linkable_charges_for_template IS
  'Phase 5b: Finds existing rate card charges that match a template scope but are not yet linked. Used for preview before backfill linking.';

-- =====================================================
-- Function: Backfill link charges to a template.
--
-- Sets charge_template_id, original_template_id,
-- is_template_linked, and template_snapshot on matching
-- charges. Does NOT change amounts.
--
-- Accepts an optional array of charge IDs to link
-- (from the preview). If null, links all matching.
-- =====================================================

CREATE OR REPLACE FUNCTION public.backfill_link_template_charges(
  p_template_id uuid,
  p_charge_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_template RECORD;
  v_linked_count INTEGER := 0;
  v_overridden_count INTEGER := 0;
  v_rate_card_count INTEGER := 0;
  v_snapshot_base JSONB;
  v_charge_ids uuid[];
  v_tc RECORD;
BEGIN
  SELECT id, name INTO v_template FROM public.charge_templates WHERE id = p_template_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Template not found: %', p_template_id; END IF;

  IF p_charge_ids IS NULL THEN
    SELECT COALESCE(array_agg(charge_id), '{}') INTO v_charge_ids
    FROM public.find_linkable_charges_for_template(p_template_id);
  ELSE
    v_charge_ids := p_charge_ids;
  END IF;

  IF array_length(v_charge_ids, 1) IS NULL OR array_length(v_charge_ids, 1) = 0 THEN
    RETURN jsonb_build_object('success', true, 'linked_count', 0, 'overridden_count', 0,
      'rate_cards_affected', 0, 'message', 'No matching unlinked charges found.');
  END IF;

  v_snapshot_base := jsonb_build_object(
    'template_id', v_template.id, 'template_name', v_template.name,
    'linked_via', 'backfill', 'linked_at', NOW()
  );

  -- Process each template charge code: store TEMPLATE values as original_values
  -- and detect override by comparing rate card values against template values.
  -- Charges with different amounts/currency/uom are negotiated rates — mark overridden.
  FOR v_tc IN
    SELECT ctc.charge_code_id, ctc.amount, ctc.currency, ctc.uom
    FROM public.charge_template_charges ctc
    WHERE ctc.template_id = p_template_id AND ctc.charge_code_id IS NOT NULL
  LOOP
    UPDATE public.rate_card_charges rcc
    SET
      charge_template_id = p_template_id,
      original_template_id = p_template_id,
      is_template_linked = true,
      template_snapshot = v_snapshot_base || jsonb_build_object(
        'original_values', jsonb_build_object(
          'charge_amount', v_tc.amount,
          'charge_currency', v_tc.currency,
          'uom', v_tc.uom,
          'charge_segment', rcc.charge_segment
        )
      ),
      is_overridden = (
        rcc.charge_amount IS DISTINCT FROM v_tc.amount
        OR rcc.charge_currency IS DISTINCT FROM v_tc.currency
        OR (v_tc.uom IS NOT NULL AND rcc.uom IS DISTINCT FROM v_tc.uom)
      ),
      overridden_at = CASE
        WHEN rcc.charge_amount IS DISTINCT FROM v_tc.amount
          OR rcc.charge_currency IS DISTINCT FROM v_tc.currency
          OR (v_tc.uom IS NOT NULL AND rcc.uom IS DISTINCT FROM v_tc.uom)
        THEN NOW() ELSE NULL
      END,
      overridden_fields = ARRAY_REMOVE(ARRAY_REMOVE(ARRAY_REMOVE(
        ARRAY[
          CASE WHEN rcc.charge_amount IS DISTINCT FROM v_tc.amount THEN 'charge_amount' END,
          CASE WHEN rcc.charge_currency IS DISTINCT FROM v_tc.currency THEN 'charge_currency' END,
          CASE WHEN v_tc.uom IS NOT NULL AND rcc.uom IS DISTINCT FROM v_tc.uom THEN 'uom' END
        ], NULL), NULL), NULL),
      updated_at = NOW()
    WHERE rcc.id = ANY(v_charge_ids)
      AND rcc.charge_code_id = v_tc.charge_code_id
      AND COALESCE(rcc.is_template_linked, false) = false;
  END LOOP;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE is_overridden = true)
  INTO v_linked_count, v_overridden_count
  FROM public.rate_card_charges
  WHERE id = ANY(v_charge_ids) AND charge_template_id = p_template_id;

  SELECT COUNT(DISTINCT rc.id) INTO v_rate_card_count
  FROM public.rate_card_charges rcc
  JOIN public.rate_card_lane_pairs lp ON lp.id = rcc.lane_pair_id
  JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
  WHERE rcc.id = ANY(v_charge_ids) AND rcc.charge_template_id = p_template_id;

  RETURN jsonb_build_object('success', true, 'linked_count', v_linked_count,
    'overridden_count', v_overridden_count, 'rate_cards_affected', v_rate_card_count,
    'message', format('Linked %s charges across %s rate cards (%s with negotiated rates preserved).',
      v_linked_count, v_rate_card_count, v_overridden_count));

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM,
    'linked_count', 0, 'overridden_count', 0, 'rate_cards_affected', 0);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.backfill_link_template_charges(uuid, uuid[]) TO authenticated, service_role;

COMMENT ON FUNCTION public.backfill_link_template_charges IS
  'Phase 5b: Retroactively links existing rate card charges to a template. Sets linkage metadata without changing amounts. Stores current values as original_values for future override detection.';
