-- =====================================================
-- PHASE 5: TEMPLATE CHANGE PROPAGATION
--
-- Adds published_at column to charge_templates for
-- explicit publish tracking, and creates propagation
-- function that works with multi-charge templates
-- and respects is_overridden (UC-5.2).
-- =====================================================

-- =====================================================
-- STEP 0: Drop legacy unique index incompatible with
-- Phase 1 multi-select templates. Multiple templates
-- can cover the same geography with different charges.
-- =====================================================

DROP INDEX IF EXISTS public.unique_location_combo;

-- =====================================================
-- STEP 0a: Recreate template_update_batches and
-- template_update_affected_cards if dropped by
-- migration 20251128075808_location_based_charge_templates
-- =====================================================
CREATE TABLE IF NOT EXISTS public.template_update_batches (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    template_id UUID NOT NULL REFERENCES public.charge_templates(id),
    update_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    created_by UUID REFERENCES auth.users(id),
    processed_at TIMESTAMPTZ,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed'))
);
CREATE INDEX IF NOT EXISTS idx_template_update_batches_status ON public.template_update_batches(status);
CREATE INDEX IF NOT EXISTS idx_template_update_batches_template_id ON public.template_update_batches(template_id);

CREATE TABLE IF NOT EXISTS public.template_update_affected_cards (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    batch_id UUID NOT NULL REFERENCES public.template_update_batches(id) ON DELETE CASCADE,
    rate_card_id UUID NOT NULL REFERENCES public.rate_cards(id),
    original_version_id UUID REFERENCES public.rate_cards(id),
    new_version_id UUID REFERENCES public.rate_cards(id),
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'versioned', 'updated', 'skipped', 'failed')),
    skip_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_template_update_affected_cards_batch_id ON public.template_update_affected_cards(batch_id);
CREATE INDEX IF NOT EXISTS idx_template_update_affected_cards_rate_card_id ON public.template_update_affected_cards(rate_card_id);

-- =====================================================
-- STEP 0b: Ensure template_update_batches and
-- template_update_affected_cards have proper grants
-- (original migration only granted SELECT)
-- =====================================================

DO $$ BEGIN
  GRANT INSERT, UPDATE ON public.template_update_batches TO authenticated;
  GRANT INSERT, UPDATE ON public.template_update_affected_cards TO authenticated;
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

-- =====================================================
-- STEP 1: Add publish tracking to charge_templates
-- =====================================================

ALTER TABLE public.charge_templates
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

ALTER TABLE public.charge_templates
  ADD COLUMN IF NOT EXISTS published_by UUID REFERENCES auth.users(id);

ALTER TABLE public.charge_templates
  ADD COLUMN IF NOT EXISTS publish_status TEXT NOT NULL DEFAULT 'draft'
  CHECK (publish_status IN ('draft', 'published', 'propagating', 'propagated'));

COMMENT ON COLUMN public.charge_templates.published_at IS
  'Timestamp of last explicit publish. Template updates do NOT auto-apply — LSP must explicitly publish.';

COMMENT ON COLUMN public.charge_templates.publish_status IS
  'draft = unpublished changes, published = publish triggered, propagating = cascade in progress, propagated = all versions created.';

CREATE INDEX idx_charge_templates_publish_status
  ON public.charge_templates(publish_status)
  WHERE publish_status != 'draft';

-- =====================================================
-- STEP 2: Propagation function
--
-- Iterates over charge_template_charges (multi-charge
-- templates) and updates matching rate card charges.
-- Creates v+1 for approved cards, updates drafts in
-- place. Skips is_overridden charges (UC-5.2).
-- =====================================================

CREATE OR REPLACE FUNCTION public.propagate_template_to_rate_card(
  p_template_id uuid,
  p_rate_card_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_template RECORD;
  v_rate_card RECORD;
  v_tc RECORD;
  v_new_rate_card_id UUID;
  v_updated_count INTEGER := 0;
  v_skipped_overrides INTEGER := 0;
  v_versions_created INTEGER := 0;
  v_row_count INTEGER;
BEGIN
  -- Get template header
  SELECT ct.id, ct.name, ct.transport_mode, ct.container_type_id, ct.container_size_id,
    tm.id as transport_mode_id
  INTO v_template
  FROM public.charge_templates ct
  LEFT JOIN public.transport_modes tm ON tm.transport_mode = ct.transport_mode
  WHERE ct.id = p_template_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Template not found: %', p_template_id; END IF;

  SELECT * INTO v_rate_card FROM public.rate_cards WHERE id = p_rate_card_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rate card not found: %', p_rate_card_id; END IF;

  IF v_rate_card.approval_status = 'approved' THEN
    -- Create new version for approved rate cards
    INSERT INTO public.rate_cards (
      id, account_id, vendor_account_id, rate_card_id, rate_card_name,
      supplier_code, forwarder_name, effective_from, effective_to,
      is_active, base_currency, vendor_relationship_id, approval_status,
      version_number, parent_rate_card_id, version_reason,
      transport_mode_id, vendor_name, approval_metadata, approval_type,
      is_latest_version, version_notes, created_at, created_by, updated_by,
      carrier_id, comments, vendor_data, is_subcontractor_rate,
      source_subcontractor_id, source_rate_card_id, applied_markup_percentage,
      applied_markup_type, has_local_modifications, created_from_template_update
    )
    SELECT
      gen_random_uuid(), account_id, vendor_account_id,
      public.generate_rate_card_version_id(rate_card_id, version_number + 1),
      rate_card_name, supplier_code, forwarder_name, effective_from, effective_to,
      false, base_currency, vendor_relationship_id, 'draft',
      version_number + 1, id, 'Template update: ' || v_template.name,
      transport_mode_id, vendor_name, approval_metadata, 'submitted',
      true, 'Version created from template propagation', NOW(), created_by, updated_by,
      carrier_id, comments, vendor_data, is_subcontractor_rate,
      source_subcontractor_id, source_rate_card_id, applied_markup_percentage,
      applied_markup_type, has_local_modifications, true
    FROM public.rate_cards WHERE id = p_rate_card_id
    RETURNING id INTO v_new_rate_card_id;

    -- Copy lane pairs
    INSERT INTO public.rate_card_lane_pairs (
      account_id, rate_card_id, service_scope, origin_location_code,
      port_of_loading_code, port_of_discharge_code, delivery_location_code,
      carrier_id, service_type_id, transport_mode_id, container_type_id,
      container_size_id, effective_from, effective_to, transit_time_days,
      cutoff_time, frequency, demurrage_origin_days, detention_origin_days,
      demurrage_destination_days, detention_destination_days, is_active,
      notes, created_at, updated_at, created_by, updated_by, incoterms_id,
      supplier_code, forwarder_name, agreement_type, yearly_volume,
      direct_or_transhipment, lane_valid_from, lane_valid_to, lane_type,
      customer_account_id, spot_reference, spot_notes, original_lane_pair_id
    )
    SELECT
      account_id, v_new_rate_card_id, service_scope, origin_location_code,
      port_of_loading_code, port_of_discharge_code, delivery_location_code,
      carrier_id, service_type_id, COALESCE(transport_mode_id, v_template.transport_mode_id),
      container_type_id, container_size_id, effective_from, effective_to, transit_time_days,
      cutoff_time, frequency, demurrage_origin_days, detention_origin_days,
      demurrage_destination_days, detention_destination_days, is_active,
      notes, created_at, updated_at, created_by, updated_by, incoterms_id,
      supplier_code, forwarder_name, agreement_type, yearly_volume,
      direct_or_transhipment, lane_valid_from, lane_valid_to, lane_type,
      customer_account_id, spot_reference, spot_notes, id
    FROM public.rate_card_lane_pairs WHERE rate_card_id = p_rate_card_id;

    -- Copy ALL charges preserving override state
    INSERT INTO public.rate_card_charges (
      account_id, lane_pair_id, charge_code_id, charge_amount, charge_currency,
      unit_of_measurement_id, charge_segment, exchange_rate_to_base,
      base_currency_amount, minimum_charge, maximum_charge, apply_per_container,
      is_active, is_mandatory, sort_order, created_at, updated_at, created_by,
      updated_by, origin_currency, ptp_currency, destination_currency, uom,
      charge_description, charge_template_id, original_template_id,
      is_template_linked, template_snapshot,
      is_overridden, overridden_at, overridden_fields,
      charge_code, base_charge_code_ids
    )
    SELECT
      rcc.account_id, new_lp.id, rcc.charge_code_id, rcc.charge_amount, rcc.charge_currency,
      rcc.unit_of_measurement_id, rcc.charge_segment, rcc.exchange_rate_to_base,
      rcc.base_currency_amount, rcc.minimum_charge, rcc.maximum_charge, rcc.apply_per_container,
      rcc.is_active, rcc.is_mandatory, rcc.sort_order, rcc.created_at, rcc.updated_at, rcc.created_by,
      rcc.updated_by, rcc.origin_currency, rcc.ptp_currency, rcc.destination_currency, rcc.uom,
      rcc.charge_description, rcc.charge_template_id, rcc.original_template_id,
      rcc.is_template_linked, rcc.template_snapshot,
      rcc.is_overridden, rcc.overridden_at, rcc.overridden_fields,
      rcc.charge_code, rcc.base_charge_code_ids
    FROM public.rate_card_charges rcc
    JOIN public.rate_card_lane_pairs old_lp ON old_lp.id = rcc.lane_pair_id
    JOIN public.rate_card_lane_pairs new_lp ON new_lp.original_lane_pair_id = old_lp.id
    WHERE old_lp.rate_card_id = p_rate_card_id AND new_lp.rate_card_id = v_new_rate_card_id;

    -- Update each template charge on non-overridden linked charges
    FOR v_tc IN
      SELECT ctc.charge_code_id, ctc.amount, ctc.currency, ctc.uom, cc.charge_name
      FROM public.charge_template_charges ctc
      LEFT JOIN public.charge_codes cc ON cc.id = ctc.charge_code_id
      WHERE ctc.template_id = p_template_id AND ctc.charge_code_id IS NOT NULL
    LOOP
      UPDATE public.rate_card_charges rcc
      SET charge_amount = v_tc.amount, charge_currency = v_tc.currency,
        charge_template_id = p_template_id, is_template_linked = true,
        charge_description = v_tc.charge_name,
        template_snapshot = jsonb_build_object(
          'template_id', p_template_id, 'template_name', v_template.name, 'propagated_at', NOW(),
          'original_values', jsonb_build_object(
            'charge_amount', v_tc.amount, 'charge_currency', v_tc.currency,
            'charge_segment', rcc.charge_segment)),
        is_overridden = false, overridden_at = NULL, overridden_fields = '{}',
        updated_at = NOW()
      FROM public.rate_card_lane_pairs lp
      WHERE rcc.lane_pair_id = lp.id AND lp.rate_card_id = v_new_rate_card_id
        AND rcc.charge_code_id = v_tc.charge_code_id
        AND rcc.charge_template_id = p_template_id
        AND COALESCE(rcc.is_overridden, false) = false;

      GET DIAGNOSTICS v_row_count = ROW_COUNT;
      v_updated_count := v_updated_count + v_row_count;
    END LOOP;

    -- Count skipped overrides
    SELECT COUNT(*) INTO v_skipped_overrides
    FROM public.rate_card_charges rcc
    JOIN public.rate_card_lane_pairs lp ON lp.id = rcc.lane_pair_id
    WHERE lp.rate_card_id = v_new_rate_card_id
      AND rcc.charge_template_id = p_template_id
      AND rcc.is_overridden = true;

    v_versions_created := 1;
    UPDATE public.rate_cards SET is_latest_version = false WHERE id = p_rate_card_id;

  ELSE
    -- Update draft rate card charges in place (skip overrides)
    FOR v_tc IN
      SELECT ctc.charge_code_id, ctc.amount, ctc.currency, ctc.uom, cc.charge_name
      FROM public.charge_template_charges ctc
      LEFT JOIN public.charge_codes cc ON cc.id = ctc.charge_code_id
      WHERE ctc.template_id = p_template_id AND ctc.charge_code_id IS NOT NULL
    LOOP
      UPDATE public.rate_card_charges rcc
      SET charge_amount = v_tc.amount, charge_currency = v_tc.currency,
        charge_description = v_tc.charge_name, charge_template_id = p_template_id,
        is_template_linked = true, updated_at = NOW()
      FROM public.rate_card_lane_pairs lp
      WHERE rcc.lane_pair_id = lp.id AND lp.rate_card_id = p_rate_card_id
        AND rcc.charge_code_id = v_tc.charge_code_id
        AND rcc.charge_template_id = p_template_id
        AND COALESCE(rcc.is_overridden, false) = false;

      GET DIAGNOSTICS v_row_count = ROW_COUNT;
      v_updated_count := v_updated_count + v_row_count;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'success', true, 'charges_updated', v_updated_count,
    'overrides_preserved', v_skipped_overrides, 'versions_created', v_versions_created,
    'new_rate_card_id', v_new_rate_card_id);

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM,
    'charges_updated', 0, 'overrides_preserved', 0, 'versions_created', 0);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.propagate_template_to_rate_card(uuid, uuid)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.propagate_template_to_rate_card IS
  'Phase 5: Propagates template changes to a rate card. Iterates charge_template_charges for multi-charge support. Creates v+1 for approved cards, updates drafts in place. Preserves manually overridden charges (UC-5.2).';

-- =====================================================
-- STEP 3: Fix template_update_affected_cards FK constraints
-- Rate card deletion should not be blocked by propagation history
-- =====================================================

ALTER TABLE public.template_update_affected_cards
  DROP CONSTRAINT IF EXISTS template_update_affected_cards_rate_card_id_fkey;
ALTER TABLE public.template_update_affected_cards
  ADD CONSTRAINT template_update_affected_cards_rate_card_id_fkey
  FOREIGN KEY (rate_card_id) REFERENCES public.rate_cards(id) ON DELETE CASCADE;

ALTER TABLE public.template_update_affected_cards
  DROP CONSTRAINT IF EXISTS template_update_affected_cards_new_version_id_fkey;
ALTER TABLE public.template_update_affected_cards
  ADD CONSTRAINT template_update_affected_cards_new_version_id_fkey
  FOREIGN KEY (new_version_id) REFERENCES public.rate_cards(id) ON DELETE SET NULL;

ALTER TABLE public.template_update_affected_cards
  DROP CONSTRAINT IF EXISTS template_update_affected_cards_original_version_id_fkey;
ALTER TABLE public.template_update_affected_cards
  ADD CONSTRAINT template_update_affected_cards_original_version_id_fkey
  FOREIGN KEY (original_version_id) REFERENCES public.rate_cards(id) ON DELETE SET NULL;
