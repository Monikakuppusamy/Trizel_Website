-- Fix version number calculation to find the maximum version across all versions
-- of a rate card family, not just use the current card's version number + 1
-- Also fix remaining trigger functions that reference tables without public. prefix

-- ============================================================================
-- PART 1: Fix remaining trigger functions with search_path issues
-- ============================================================================

-- 1. Fix handle_rate_card_update_approval (in kit schema, has SET search_path TO '')
CREATE OR REPLACE FUNCTION kit.handle_rate_card_update_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_old_status text;
    v_significant_change boolean := false;
BEGIN
    -- Get the old approval status
    v_old_status := OLD.approval_status;

    -- Check if this is a significant change that requires re-approval
    IF OLD.approval_status = 'approved' THEN
        -- Check for significant changes
        IF NEW.rate_card_name IS DISTINCT FROM OLD.rate_card_name OR
           NEW.effective_from IS DISTINCT FROM OLD.effective_from OR
           NEW.effective_to IS DISTINCT FROM OLD.effective_to OR
           NEW.base_currency IS DISTINCT FROM OLD.base_currency THEN
            v_significant_change := true;
        END IF;

        -- If significant change, reset to draft
        IF v_significant_change THEN
            NEW.approval_status := 'draft';
            NEW.approved_at := NULL;
            NEW.is_active := false;

            -- Log the change
            RAISE NOTICE 'Rate card % changed from approved to draft due to update', NEW.id;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

-- 2. Fix insert_vendor_data_on_rate_card
CREATE OR REPLACE FUNCTION public.insert_vendor_data_on_rate_card()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_vendor_name text;
  v_vendor_code text;
  v_vendor_email text;
  v_vendor_account_id uuid;
  v_vendor_data jsonb;
BEGIN
  -- Only process if vendor_relationship_id is set
  IF NEW.vendor_relationship_id IS NOT NULL THEN
    -- Get vendor data from relationship
    SELECT
      vr.vendor_name,
      vr.vendor_code,
      vr.primary_contact_email,
      vr.vendor_account_id
    INTO
      v_vendor_name,
      v_vendor_code,
      v_vendor_email,
      v_vendor_account_id
    FROM public.vendor_relationships vr
    WHERE vr.id = NEW.vendor_relationship_id;

    -- Build vendor data
    v_vendor_data := jsonb_build_object(
      'vendor_name', v_vendor_name,
      'vendor_code', v_vendor_code,
      'vendor_email', v_vendor_email,
      'vendor_account_id', v_vendor_account_id
    );

    -- Check if the table has vendor_data column
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
      AND table_name = 'rate_cards'
      AND column_name = 'vendor_data'
    ) THEN
      -- Update the NEW record with vendor data
      NEW.vendor_data = v_vendor_data;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- 3. Fix manage_rate_card_version_active_status
CREATE OR REPLACE FUNCTION public.manage_rate_card_version_active_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_parent_id UUID;
    v_original_id UUID;
    v_skip_trigger TEXT;
BEGIN
    -- Check if we should skip this trigger (to prevent recursion)
    v_skip_trigger := current_setting('app.skip_version_trigger', true);
    IF v_skip_trigger = 'true' THEN
        RETURN NEW;
    END IF;

    -- Only manage active status when approval_status actually changes
    IF (OLD IS NULL AND NEW.approval_status = 'approved') OR
       (OLD IS NOT NULL AND OLD.approval_status != NEW.approval_status) THEN

        -- Handle approval
        IF NEW.approval_status = 'approved' THEN
            -- Ensure the current rate card is active
            NEW.is_active := true;

            -- Set flag to prevent recursive trigger calls
            PERFORM set_config('app.skip_version_trigger', 'true', true);

            -- Get the parent rate card ID (for versions) or use current ID (for original)
            v_parent_id := COALESCE(NEW.parent_rate_card_id, NEW.id);

            -- Find the original rate card ID
            IF NEW.parent_rate_card_id IS NULL THEN
                v_original_id := NEW.id;
            ELSE
                WITH RECURSIVE rate_card_tree AS (
                    SELECT id, parent_rate_card_id
                    FROM public.rate_cards
                    WHERE id = NEW.parent_rate_card_id

                    UNION ALL

                    SELECT rc.id, rc.parent_rate_card_id
                    FROM public.rate_cards rc
                    INNER JOIN rate_card_tree rct ON rc.id = rct.parent_rate_card_id
                )
                SELECT id INTO v_original_id
                FROM rate_card_tree
                WHERE parent_rate_card_id IS NULL;
            END IF;

            -- Deactivate all other versions of this rate card
            UPDATE public.rate_cards
            SET is_active = false
            WHERE id != NEW.id
            AND (
                (parent_rate_card_id = v_parent_id AND parent_rate_card_id IS NOT NULL)
                OR (id = v_parent_id AND NEW.parent_rate_card_id IS NOT NULL)
                OR (id = v_original_id)
                OR (parent_rate_card_id = v_original_id)
            )
            AND approval_status = 'approved';

            -- Reset the flag
            PERFORM set_config('app.skip_version_trigger', 'false', true);

        -- Handle rejection
        ELSIF NEW.approval_status = 'rejected' THEN
            NEW.is_active := false;

        -- Handle going back to draft/pending
        ELSIF NEW.approval_status IN ('draft', 'submitted', 'pending_approval', 'under_review') THEN
            NEW.is_active := false;
        END IF;

    -- If approval_status didn't change but we're trying to activate an approved card
    ELSIF OLD IS NOT NULL AND
          OLD.approval_status = NEW.approval_status AND
          NEW.approval_status = 'approved' AND
          OLD.is_active = false AND
          NEW.is_active = true THEN
        -- This is likely an improper reactivation attempt - block it
        NEW.is_active := OLD.is_active;
    END IF;

    RETURN NEW;
END;
$function$;

-- 4. Fix track_rate_card_usage_lsp
CREATE OR REPLACE FUNCTION public.track_rate_card_usage_lsp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_affected_accounts UUID[];
  v_account_id UUID;
  v_is_lsp BOOLEAN;
BEGIN
  -- Determine which accounts are affected by this change
  v_affected_accounts := ARRAY[]::UUID[];

  -- Always include the owner account
  IF NEW IS NOT NULL THEN
    v_affected_accounts := array_append(v_affected_accounts, NEW.account_id);
    -- If there's a vendor account and it's different from owner, include it
    IF NEW.vendor_account_id IS NOT NULL AND NEW.vendor_account_id != NEW.account_id THEN
      v_affected_accounts := array_append(v_affected_accounts, NEW.vendor_account_id);
    END IF;
  END IF;

  -- For updates/deletes, also check OLD record
  IF OLD IS NOT NULL THEN
    v_affected_accounts := array_append(v_affected_accounts, OLD.account_id);
    IF OLD.vendor_account_id IS NOT NULL AND OLD.vendor_account_id != OLD.account_id THEN
      v_affected_accounts := array_append(v_affected_accounts, OLD.vendor_account_id);
    END IF;
  END IF;

  -- Remove duplicates
  v_affected_accounts := ARRAY(SELECT DISTINCT unnest(v_affected_accounts));

  -- Track usage changes for each affected account
  FOREACH v_account_id IN ARRAY v_affected_accounts
  LOOP
    -- Check if this account is an LSP
    SELECT (account_type = 'lsp') INTO v_is_lsp
    FROM public.accounts
    WHERE id = v_account_id;

    -- Only track if it's an LSP account or the owner of the rate card
    IF v_is_lsp OR
       (NEW IS NOT NULL AND NEW.account_id = v_account_id) OR
       (OLD IS NOT NULL AND OLD.account_id = v_account_id) THEN

      -- Handle different trigger operations
      IF TG_OP = 'INSERT' THEN
        -- Only track if the new card is approved and active
        IF NEW.approval_status = 'approved' AND NEW.is_active = true THEN
          -- Track for owner or vendor (if LSP)
          IF NEW.account_id = v_account_id OR
             (v_is_lsp AND NEW.vendor_account_id = v_account_id) THEN
            PERFORM public.track_usage(
              v_account_id,
              'rate_cards_active'::public.usage_metric_type,
              1,
              'count',
              jsonb_build_object(
                'rate_card_id', NEW.id,
                'rate_card_name', NEW.rate_card_name,
                'trigger_reason', 'rate_card_approved_and_active',
                'relationship', CASE
                  WHEN NEW.account_id = v_account_id THEN 'owner'
                  ELSE 'vendor'
                END,
                'approval_status', NEW.approval_status
              )
            );
          END IF;
        END IF;

      ELSIF TG_OP = 'UPDATE' THEN
        -- Check if the card's active/approved status changed
        IF (OLD.approval_status = 'approved' AND OLD.is_active = true) !=
           (NEW.approval_status = 'approved' AND NEW.is_active = true) THEN

          -- Card was active and approved, now it's not
          IF OLD.approval_status = 'approved' AND OLD.is_active = true AND
             (NEW.approval_status != 'approved' OR NEW.is_active = false) THEN

            IF OLD.account_id = v_account_id OR
               (v_is_lsp AND OLD.vendor_account_id = v_account_id) THEN
              PERFORM public.track_usage(
                v_account_id,
                'rate_cards_active'::public.usage_metric_type,
                -1,
                'count',
                jsonb_build_object(
                  'rate_card_id', NEW.id,
                  'rate_card_name', NEW.rate_card_name,
                  'trigger_reason', 'rate_card_deactivated_or_unapproved',
                  'relationship', CASE
                    WHEN OLD.account_id = v_account_id THEN 'owner'
                    ELSE 'vendor'
                  END,
                  'approval_status', NEW.approval_status,
                  'is_active', NEW.is_active
                )
              );
            END IF;

          -- Card wasn't active/approved, now it is
          ELSIF (OLD.approval_status != 'approved' OR OLD.is_active = false) AND
                NEW.approval_status = 'approved' AND NEW.is_active = true THEN

            IF NEW.account_id = v_account_id OR
               (v_is_lsp AND NEW.vendor_account_id = v_account_id) THEN
              PERFORM public.track_usage(
                v_account_id,
                'rate_cards_active'::public.usage_metric_type,
                1,
                'count',
                jsonb_build_object(
                  'rate_card_id', NEW.id,
                  'rate_card_name', NEW.rate_card_name,
                  'trigger_reason', 'rate_card_approved_and_active',
                  'relationship', CASE
                    WHEN NEW.account_id = v_account_id THEN 'owner'
                    ELSE 'vendor'
                  END,
                  'approval_status', NEW.approval_status
                )
              );
            END IF;
          END IF;
        END IF;

      ELSIF TG_OP = 'DELETE' THEN
        -- Only track if the deleted card was active
        IF OLD.is_active = true AND OLD.approval_status = 'approved' THEN
          IF OLD.account_id = v_account_id OR
             (v_is_lsp AND OLD.vendor_account_id = v_account_id) THEN
            PERFORM public.track_usage(
              v_account_id,
              'rate_cards_active'::public.usage_metric_type,
              -1,
              'count',
              jsonb_build_object(
                'rate_card_id', OLD.id,
                'rate_card_name', OLD.rate_card_name,
                'trigger_reason', 'rate_card_deleted',
                'relationship', CASE
                  WHEN OLD.account_id = v_account_id THEN 'owner'
                  ELSE 'vendor'
                END,
                'approval_status', OLD.approval_status
              )
            );
          END IF;
        END IF;
      END IF;
    END IF;
  END LOOP;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$function$;

-- ============================================================================
-- PART 2: Fix create_rate_card_version function
-- ============================================================================

DROP FUNCTION IF EXISTS public.create_rate_card_version(uuid, text);

CREATE OR REPLACE FUNCTION public.create_rate_card_version(
  p_rate_card_id uuid,
  p_reason text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_rate_card_id uuid;
  v_current_version integer;
  v_max_version integer;
  v_new_version integer;
  v_account_id uuid;
  v_vendor_account_id uuid;
  v_partner_relationship_id uuid;
  v_result jsonb;
  v_has_permission boolean := false;
  v_base_rate_card_id text;
  v_new_version_id_text text;
  v_original_rate_card_id uuid;
BEGIN
  -- Get current rate card details
  SELECT version_number, account_id, vendor_account_id, rate_card_id, partner_relationship_id,
         COALESCE(parent_rate_card_id, id)
  INTO v_current_version, v_account_id, v_vendor_account_id, v_base_rate_card_id, v_partner_relationship_id,
       v_original_rate_card_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Check if user has permission
  -- Allow if user has permission on the account
  IF public.has_permission(auth.uid(), v_account_id, 'rate_cards.manage') THEN
    v_has_permission := true;
  -- Allow if user has permission on vendor account (for LSP)
  ELSIF v_vendor_account_id IS NOT NULL
    AND public.has_permission(auth.uid(), v_vendor_account_id, 'rate_cards.manage') THEN
    v_has_permission := true;
  -- Allow if this is a partner rate card and the user is the partner
  ELSIF v_partner_relationship_id IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM public.partner_relationships pr
      WHERE pr.id = v_partner_relationship_id
      AND pr.partner_user_id = auth.uid()
      AND pr.status = 'active'
    ) INTO v_has_permission;
  END IF;

  IF NOT v_has_permission THEN
    RAISE EXCEPTION 'You do not have permission to create versions of this rate card';
  END IF;

  -- Find the maximum version number across all versions in this rate card family
  -- This includes the original card and all its versions
  SELECT COALESCE(MAX(version_number), 0)
  INTO v_max_version
  FROM public.rate_cards
  WHERE id = v_original_rate_card_id
     OR parent_rate_card_id = v_original_rate_card_id;

  -- Calculate new version number based on max version
  v_new_version := v_max_version + 1;

  -- Generate new ID for the version
  v_new_rate_card_id := gen_random_uuid();

  -- Generate new rate_card_id using the improved function
  v_new_version_id_text := public.generate_rate_card_version_id(v_base_rate_card_id, v_new_version);

  -- Mark previous versions as not latest
  UPDATE public.rate_cards
  SET is_latest_version = false
  WHERE (parent_rate_card_id = v_original_rate_card_id OR id = v_original_rate_card_id)
  AND is_latest_version = true;

  -- Create new rate card as a copy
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
    transit_time_days,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    charge_code_id,
    is_subcontractor_rate,
    source_subcontractor_id,
    source_rate_card_id,
    applied_markup_percentage,
    applied_markup_type,
    has_local_modifications,
    created_from_template_update,
    agreement_type,
    vendor_data,
    partner_relationship_id
  )
  SELECT
    v_new_rate_card_id,
    account_id,
    vendor_account_id,
    v_new_version_id_text,
    rate_card_name,
    carrier_id,
    transport_mode_id,
    base_currency,
    comments,
    v_new_version,
    v_original_rate_card_id,  -- Always point to the original rate card
    p_reason,
    false, -- New versions start as inactive
    'draft', -- New versions start as draft
    auth.uid(),
    auth.uid(),
    vendor_relationship_id,
    supplier_code,
    forwarder_name,
    effective_from,
    effective_to,
    true, -- This is the latest version
    p_reason,
    vendor_name,
    approval_metadata,
    approval_type,
    transit_time_days,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    charge_code_id,
    is_subcontractor_rate,
    source_subcontractor_id,
    source_rate_card_id,
    applied_markup_percentage,
    applied_markup_type,
    has_local_modifications,
    created_from_template_update,
    agreement_type,
    vendor_data,
    partner_relationship_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  -- Copy lane pairs with correct column names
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
    lane_valid_from,
    lane_valid_to,
    incoterms_id,
    lane_type,
    direct_or_transhipment,
    yearly_volume,
    supplier_code,
    forwarder_name,
    agreement_type,
    spot_reference,
    spot_notes,
    customer_account_id,
    original_lane_pair_id,
    created_by,
    updated_by
  )
  SELECT
    account_id,
    v_new_rate_card_id,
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
    lane_valid_from,
    lane_valid_to,
    incoterms_id,
    lane_type,
    direct_or_transhipment,
    yearly_volume,
    supplier_code,
    forwarder_name,
    agreement_type,
    spot_reference,
    spot_notes,
    customer_account_id,
    original_lane_pair_id,
    auth.uid(),
    auth.uid()
  FROM public.rate_card_lane_pairs
  WHERE rate_card_id = p_rate_card_id;

  -- Copy charges with correct column names (mapping from old lane pair IDs to new lane pair IDs)
  INSERT INTO public.rate_card_charges (
    account_id,
    lane_pair_id,
    charge_code_id,
    charge_code,
    charge_description,
    charge_amount,
    charge_currency,
    uom,
    charge_segment,
    is_mandatory,
    minimum_charge,
    maximum_charge,
    unit_of_measurement_id,
    charge_template_id,
    template_version_id,
    template_snapshot,
    original_template_id,
    is_template_linked,
    apply_per_container,
    sort_order,
    is_active,
    origin_currency,
    destination_currency,
    ptp_currency,
    base_currency_amount,
    exchange_rate_to_base,
    created_by,
    updated_by
  )
  SELECT
    c.account_id,
    new_lp.id,
    c.charge_code_id,
    c.charge_code,
    c.charge_description,
    c.charge_amount,
    c.charge_currency,
    c.uom,
    c.charge_segment,
    c.is_mandatory,
    c.minimum_charge,
    c.maximum_charge,
    c.unit_of_measurement_id,
    c.charge_template_id,
    c.template_version_id,
    c.template_snapshot,
    c.original_template_id,
    c.is_template_linked,
    c.apply_per_container,
    c.sort_order,
    c.is_active,
    c.origin_currency,
    c.destination_currency,
    c.ptp_currency,
    c.base_currency_amount,
    c.exchange_rate_to_base,
    auth.uid(),
    auth.uid()
  FROM public.rate_card_charges c
  JOIN public.rate_card_lane_pairs old_lp ON old_lp.id = c.lane_pair_id
  JOIN public.rate_card_lane_pairs new_lp ON new_lp.rate_card_id = v_new_rate_card_id
    AND new_lp.port_of_loading_code = old_lp.port_of_loading_code
    AND new_lp.port_of_discharge_code = old_lp.port_of_discharge_code
    AND COALESCE(new_lp.origin_location_code, '') = COALESCE(old_lp.origin_location_code, '')
    AND COALESCE(new_lp.delivery_location_code, '') = COALESCE(old_lp.delivery_location_code, '')
    AND COALESCE(new_lp.container_type_id::text, '') = COALESCE(old_lp.container_type_id::text, '')
    AND COALESCE(new_lp.container_size_id::text, '') = COALESCE(old_lp.container_size_id::text, '')
  WHERE old_lp.rate_card_id = p_rate_card_id;

  -- Return the new rate card ID
  v_result := jsonb_build_object(
    'new_rate_card_id', v_new_rate_card_id,
    'version_number', v_new_version,
    'rate_card_id', v_new_version_id_text
  );

  RETURN v_result;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.create_rate_card_version(uuid, text) TO authenticated;
