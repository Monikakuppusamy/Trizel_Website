-- Fix partner rate card assignment issues completely
  -- 1. Fix existing customer copies that were incorrectly created
  -- 2. Update assignment logic to handle partner rate cards properly
  -- 3. Ensure charges and lane pairs are copied correctly

  -- First, fix existing customer copies that have wrong data
  -- These are rate cards that have parent_rate_card_id pointing to a partner template
  UPDATE public.rate_cards
  SET
    partner_relationship_id = NULL,  -- Customer copies should not have partner relationship
    approval_status = 'draft',        -- Should start as draft for customer approval process
    parent_rate_card_id = NULL,       -- Remove parent link to prevent versioning issues
    source_rate_card_id = parent_rate_card_id  -- Track source in source_rate_card_id instead
  WHERE parent_rate_card_id IN (
    SELECT id FROM rate_cards WHERE partner_relationship_id IS NOT NULL
  )
  AND account_id != vendor_account_id;  -- This identifies customer copies

  -- Add comment to clarify the purpose of source_rate_card_id
  COMMENT ON COLUMN public.rate_cards.source_rate_card_id IS
  'Tracks the original rate card this was derived from (partner or vendor template), without triggering versioning logic';

  -- Create or replace function to handle partner rate card assignment
  CREATE OR REPLACE FUNCTION public.assign_partner_rate_card_to_customer(
    p_rate_card_id uuid,
    p_customer_account_id uuid,
    p_lsp_account_id uuid,
    p_assigned_by uuid DEFAULT auth.uid()
  )
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
  AS $$
  DECLARE
    v_source_rate_card record;
    v_new_rate_card_id uuid;
    v_new_rate_card_code text;
    v_lane_pair record;
    v_new_lane_pair_id uuid;
    v_charge record;
  BEGIN
    -- Get source rate card details
    SELECT * INTO v_source_rate_card
    FROM rate_cards
    WHERE id = p_rate_card_id;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'Rate card not found');
    END IF;

    -- Verify this is a partner rate card
    IF v_source_rate_card.partner_relationship_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Not a partner rate card');
    END IF;

    -- Generate new rate card ID
    v_new_rate_card_id := gen_random_uuid();
    v_new_rate_card_code := 'RC-' || to_char(now(), 'YYYYMMDD') || '-' || substr(v_new_rate_card_id::text, 1, 8);

    -- Create new rate card for customer
    INSERT INTO rate_cards (
      id,
      rate_card_id,
      rate_card_name,
      account_id,
      vendor_account_id,
      vendor_name,
      supplier_code,
      forwarder_name,
      effective_from,
      effective_to,
      base_currency,
      approval_status,  -- Set to draft for new approval process
      is_active,
      source_rate_card_id,  -- Track source without versioning
      partner_relationship_id,  -- Should be NULL for customer copy
      parent_rate_card_id,  -- Should be NULL to avoid versioning
      created_by,
      updated_by,
      created_at,
      transit_time_days,
      demurrage_origin_days,
      detention_origin_days,
      demurrage_destination_days,
      detention_destination_days,
      comments,
      carrier_id,
      transport_mode_id,
      agreement_type
    ) VALUES (
      v_new_rate_card_id,
      v_new_rate_card_code,
      v_source_rate_card.rate_card_name,
      p_customer_account_id,  -- Customer account
      p_lsp_account_id,  -- LSP as vendor
      (SELECT name FROM accounts WHERE id = p_lsp_account_id),
      v_source_rate_card.supplier_code,
      v_source_rate_card.forwarder_name,
      v_source_rate_card.effective_from,
      v_source_rate_card.effective_to,
      v_source_rate_card.base_currency,
      'draft',  -- Start as draft for customer approval
      false,  -- Not active until approved
      p_rate_card_id,  -- Track source
      NULL,  -- No partner relationship for customer copy
      NULL,  -- No parent to avoid versioning
      p_assigned_by,
      p_assigned_by,
      now(),
      v_source_rate_card.transit_time_days,
      v_source_rate_card.demurrage_origin_days,
      v_source_rate_card.detention_origin_days,
      v_source_rate_card.demurrage_destination_days,
      v_source_rate_card.detention_destination_days,
      v_source_rate_card.comments,
      v_source_rate_card.carrier_id,
      v_source_rate_card.transport_mode_id,
      v_source_rate_card.agreement_type
    );

    -- Copy lane pairs and charges
    FOR v_lane_pair IN
      SELECT * FROM rate_card_lane_pairs
      WHERE rate_card_id = p_rate_card_id
    LOOP
      v_new_lane_pair_id := gen_random_uuid();

      -- Insert lane pair
      INSERT INTO rate_card_lane_pairs (
        id,
        rate_card_id,
        origin_id,
        destination_id,
        carrier_id,
        service_type_id,
        container_type_id,
        cargo_type,
        is_hazardous,
        temperature_controlled,
        created_by,
        updated_by,
        created_at
      ) VALUES (
        v_new_lane_pair_id,
        v_new_rate_card_id,
        v_lane_pair.origin_id,
        v_lane_pair.destination_id,
        v_lane_pair.carrier_id,
        v_lane_pair.service_type_id,
        v_lane_pair.container_type_id,
        v_lane_pair.cargo_type,
        v_lane_pair.is_hazardous,
        v_lane_pair.temperature_controlled,
        p_assigned_by,
        p_assigned_by,
        now()
      );

      -- Copy charges for this lane pair
      FOR v_charge IN
        SELECT * FROM rate_card_charges
        WHERE lane_pair_id = v_lane_pair.id
      LOOP
        INSERT INTO rate_card_charges (
          id,
          lane_pair_id,
          charge_code,
          charge_name,
          amount,
          currency,
          unit_of_measure,
          min_amount,
          max_amount,
          remarks,
          created_by,
          updated_by,
          created_at
        ) VALUES (
          gen_random_uuid(),
          v_new_lane_pair_id,
          v_charge.charge_code,
          v_charge.charge_name,
          v_charge.amount,  -- Markup should be applied by the application layer
          v_charge.currency,
          v_charge.unit_of_measure,
          v_charge.min_amount,
          v_charge.max_amount,
          v_charge.remarks,
          p_assigned_by,
          p_assigned_by,
          now()
        );
      END LOOP;
    END LOOP;

    -- Create assignment record
    INSERT INTO rate_card_customer_assignments (
      rate_card_id,
      customer_account_id,
      assigned_by,
      assigned_at,
      is_active
    ) VALUES (
      v_new_rate_card_id,
      p_customer_account_id,
      p_assigned_by,
      now(),
      true
    );

    RETURN jsonb_build_object(
      'success', true,
      'rate_card_id', v_new_rate_card_id,
      'rate_card_code', v_new_rate_card_code
    );
  END;
  $$;

  -- Update the existing trigger to not create assignments for partner-derived rate cards
  -- since they should go through approval process first
  CREATE OR REPLACE FUNCTION public.create_assignment_on_lsp_rate_card_insert()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public
  AS $$
  BEGIN
    -- Only create assignment for approved vendor rate cards, not partner rate cards
    IF NEW.approval_status = 'approved'
       AND NEW.vendor_account_id IS NOT NULL
       AND NEW.partner_relationship_id IS NULL  -- Exclude partner rate cards
       AND NEW.account_id IS NOT NULL
       AND NEW.account_id != NEW.vendor_account_id THEN  -- Ensure it's for a customer

      -- Create the assignment
      INSERT INTO rate_card_customer_assignments (
        rate_card_id,
        customer_account_id,
        is_active,
        assigned_at,
        assigned_by
      ) VALUES (
        NEW.id,
        NEW.account_id,
        true,
        NOW(),
        COALESCE(NEW.created_by, NEW.updated_by, auth.uid())
      ) ON CONFLICT (rate_card_id, customer_account_id) DO NOTHING;

      RAISE LOG 'Created customer assignment for new approved vendor rate card %', NEW.id;
    END IF;

    RETURN NEW;
  END;
  $$;

  -- Add function comment
  COMMENT ON FUNCTION public.assign_partner_rate_card_to_customer IS
  'Properly assigns a partner rate card to a customer, creating a draft copy that needs approval, with all lane pairs and charges copied';

  -- Grant execute permission
  GRANT EXECUTE ON FUNCTION public.assign_partner_rate_card_to_customer TO authenticated;