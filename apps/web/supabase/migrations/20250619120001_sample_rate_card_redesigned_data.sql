-- =====================================================
-- SAMPLE RATE CARD DATA FOR REDESIGNED SCHEMA
-- Demonstrates the new structure with proper service scope logic
-- =====================================================

-- Migration file: 20250619120001_sample_rate_card_redesigned_data.sql

DO $$
DECLARE
    v_account_id UUID;
    v_carrier_anlu_id UUID;
    v_carrier_ofi_id UUID;
    v_service_ocean_id UUID;
    v_service_fcl_id UUID;
    v_transport_sea_id UUID;
    v_container_40ft_id UUID;
    v_container_20ft_id UUID;
    v_container_type_fcl_id UUID;
    v_uom_teu_id UUID;
    v_uom_each_id UUID;
    v_rate_card_1_id UUID;
    v_rate_card_2_id UUID;
    v_lane_pair_1_id UUID;
    v_lane_pair_2_id UUID;
    v_lane_pair_3_id UUID;
    v_lane_pair_4_id UUID;
    v_charge_code_basic_freight UUID;
    v_charge_code_baf UUID;
    v_charge_code_thc UUID;
    v_charge_code_docs UUID;
    v_charge_code_customs UUID;
    v_user_id UUID;
BEGIN
    -- Get the first team account
    SELECT id INTO v_account_id 
    FROM accounts 
    WHERE is_personal_account = false 
    LIMIT 1;
    
    IF v_account_id IS NULL THEN
        RAISE NOTICE 'No team account found. Please create a team account first.';
        RETURN;
    END IF;
    
    -- Get a user for created_by
    SELECT id INTO v_user_id
    FROM auth.users
    WHERE email LIKE '%@trizel.ai' OR email LIKE '%@makerkit.dev'
    LIMIT 1;
    
    IF v_user_id IS NULL THEN
        SELECT id INTO v_user_id FROM auth.users LIMIT 1;
    END IF;
    
    -- Get or create carriers (now global)
    SELECT id INTO v_carrier_anlu_id FROM carriers WHERE carrier_name = 'ANLU' LIMIT 1;
    IF v_carrier_anlu_id IS NULL THEN
        INSERT INTO carriers (carrier_code, carrier_name, description, created_by)
        VALUES ('ANLU', 'ANLU', 'Asia-Australia Logistics Union', v_user_id)
        RETURNING id INTO v_carrier_anlu_id;
    END IF;
    
    SELECT id INTO v_carrier_ofi_id FROM carriers WHERE carrier_name = 'Ocean Freight Inc.' LIMIT 1;
    IF v_carrier_ofi_id IS NULL THEN
        INSERT INTO carriers (carrier_code, carrier_name, description, created_by)
        VALUES ('OFI', 'Ocean Freight Inc.', 'Ocean Freight International', v_user_id)
        RETURNING id INTO v_carrier_ofi_id;
    END IF;
    
    -- Get service types (now global)
    SELECT id INTO v_service_ocean_id FROM service_types WHERE service_type = 'Ocean Freight' LIMIT 1;
    SELECT id INTO v_service_fcl_id FROM service_types WHERE service_type = 'FCL' LIMIT 1;
    
    -- Get transport mode
    SELECT id INTO v_transport_sea_id FROM transport_modes WHERE transport_mode = 'sea' LIMIT 1;
    
    -- Get container references
    SELECT id INTO v_container_40ft_id FROM container_sizes WHERE container_size = '40GP' LIMIT 1;
    SELECT id INTO v_container_20ft_id FROM container_sizes WHERE container_size = '20GP' LIMIT 1;
    SELECT id INTO v_container_type_fcl_id FROM container_types WHERE container_type = 'fcl' LIMIT 1;
    
    -- Get units of measurement
    SELECT id INTO v_uom_teu_id FROM units_of_measurement WHERE unit_of_measurement = 'TEU' LIMIT 1;
    SELECT id INTO v_uom_each_id FROM units_of_measurement WHERE unit_of_measurement = 'EACH' LIMIT 1;
    
    -- Get charge codes
    SELECT id INTO v_charge_code_basic_freight FROM charge_codes WHERE charge_code = 2001 LIMIT 1;
    SELECT id INTO v_charge_code_baf FROM charge_codes WHERE charge_code = 2004 LIMIT 1;
    SELECT id INTO v_charge_code_thc FROM charge_codes WHERE charge_code = 3001 LIMIT 1;
    SELECT id INTO v_charge_code_docs FROM charge_codes WHERE charge_code = 3002 LIMIT 1;
    SELECT id INTO v_charge_code_customs FROM charge_codes WHERE charge_code = 3003 LIMIT 1;
    
    -- ========================================
    -- CREATE RATE CARD 1: ANLU Asia-Australia
    -- ========================================
    INSERT INTO rate_cards (
        account_id, rate_card_id, rate_card_name,
        carrier_id, effective_from, effective_to,
        base_currency, is_active, comments,
        created_by, updated_by
    ) VALUES (
        v_account_id, 'ANLU-2025-001', 'ANLU Asia to Australia Q1 2025',
        v_carrier_anlu_id, '2025-01-01', '2025-12-31',
        'USD', true, 'Comprehensive rate card for ANLU Asia-Australia services',
        v_user_id, v_user_id
    ) RETURNING id INTO v_rate_card_1_id;
    
    -- ========================================
    -- LANE PAIR 1: DOOR_TO_DOOR - CNYTN to AUMEL (40ft FCL)
    -- ========================================
    INSERT INTO rate_card_lane_pairs (
        account_id, rate_card_id, service_scope,
        origin_location_code, port_of_loading_code, 
        port_of_discharge_code, delivery_location_code,
        carrier_id, service_type_id, transport_mode_id,
        container_type_id, container_size_id,
        effective_from, effective_to,
        transit_time_days, frequency,
        demurrage_origin_days, detention_origin_days,
        demurrage_destination_days, detention_destination_days,
        is_active, notes, created_by, updated_by
    ) VALUES (
        v_account_id, v_rate_card_1_id, 'DOOR_TO_DOOR',
        'UNECE', 'CNYTN', 'AUMEL', 'AULVH',  -- Origin + POL + POD + Delivery
        v_carrier_anlu_id, v_service_fcl_id, v_transport_sea_id,
        v_container_type_fcl_id, v_container_40ft_id,
        '2025-01-01', '2025-12-31',
        15, 'Weekly',
        10, 5, 7, 3,
        true, 'CNYTN (Yantai) to AUMEL (Melbourne) - Door to Door 40ft FCL',
        v_user_id, v_user_id
    ) RETURNING id INTO v_lane_pair_1_id;
    
    -- Charges for Lane Pair 1 (DOOR_TO_DOOR 40ft)
    -- Basic Ocean Freight (PTP)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_1_id, v_charge_code_basic_freight, 'Basic Ocean Freight',
        1200.00, 'USD', 'PTP',
        v_uom_teu_id, 1.0, 1200.00,
        true, true, 1, v_user_id
    );
    
    -- Bunker Adjustment Factor (PTP)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_1_id, v_charge_code_baf, 'Bunker Adjustment Factor',
        350.00, 'USD', 'PTP',
        v_uom_teu_id, 1.0, 350.00,
        true, true, 2, v_user_id
    );
    
    -- Origin Charges - Pickup and Loading (ORG)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_name, charge_description,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_1_id, 'Origin Pickup & Loading', 'Door pickup and loading at origin',
        180.00, 'USD', 'ORG',
        v_uom_teu_id, 1.0, 180.00,
        true, true, 1, v_user_id
    );
    
    -- Destination Charges - THC (DEST)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_1_id, v_charge_code_thc, 'Terminal Handling Charge',
        275.00, 'USD', 'DEST',
        v_uom_teu_id, 1.0, 275.00,
        true, true, 1, v_user_id
    );
    
    -- Destination Delivery (DEST)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_name, charge_description,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_1_id, 'Final Delivery', 'Delivery to door at destination',
        220.00, 'USD', 'DEST',
        v_uom_teu_id, 1.0, 220.00,
        true, true, 2, v_user_id
    );
    
    -- Documentation Fee (DEST)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_1_id, v_charge_code_docs, 'Import Documentation',
        150.00, 'USD', 'DEST',
        v_uom_each_id, 1.0, 150.00,
        true, true, 3, v_user_id
    );
    
    -- ========================================
    -- LANE PAIR 2: PORT_TO_PORT - CNYTN to AUMEL (20ft FCL)
    -- ========================================
    INSERT INTO rate_card_lane_pairs (
        account_id, rate_card_id, service_scope,
        origin_location_code, port_of_loading_code, 
        port_of_discharge_code, delivery_location_code,
        carrier_id, service_type_id, transport_mode_id,
        container_type_id, container_size_id,
        effective_from, effective_to,
        transit_time_days, frequency,
        demurrage_origin_days, detention_origin_days,
        demurrage_destination_days, detention_destination_days,
        is_active, notes, created_by, updated_by
    ) VALUES (
        v_account_id, v_rate_card_1_id, 'PORT_TO_PORT',
        NULL, 'CNYTN', 'AUMEL', NULL,  -- Only POL + POD for port-to-port
        v_carrier_anlu_id, v_service_fcl_id, v_transport_sea_id,
        v_container_type_fcl_id, v_container_20ft_id,
        '2025-01-01', '2025-12-31',
        15, 'Weekly',
        10, 5, 7, 3,
        true, 'CNYTN to AUMEL - Port to Port 20ft FCL',
        v_user_id, v_user_id
    ) RETURNING id INTO v_lane_pair_2_id;
    
    -- Charges for Lane Pair 2 (PORT_TO_PORT 20ft) - Lower rates
    -- Basic Ocean Freight (PTP)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_2_id, v_charge_code_basic_freight, 'Basic Ocean Freight',
        765.00, 'USD', 'PTP',  -- Lower rate for 20ft
        v_uom_teu_id, 1.0, 765.00,
        true, true, 1, v_user_id
    );
    
    -- Bunker Adjustment Factor (PTP)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_2_id, v_charge_code_baf, 'Bunker Adjustment Factor',
        250.00, 'USD', 'PTP',  -- Lower BAF for 20ft
        v_uom_teu_id, 1.0, 250.00,
        true, true, 2, v_user_id
    );
    
    -- ========================================
    -- LANE PAIR 3: DOOR_TO_PORT - Different route
    -- ========================================
    INSERT INTO rate_card_lane_pairs (
        account_id, rate_card_id, service_scope,
        origin_location_code, port_of_loading_code, 
        port_of_discharge_code, delivery_location_code,
        carrier_id, service_type_id, transport_mode_id,
        container_type_id, container_size_id,
        effective_from, effective_to,
        transit_time_days, frequency,
        demurrage_origin_days, detention_origin_days,
        demurrage_destination_days, detention_destination_days,
        is_active, notes, created_by, updated_by
    ) VALUES (
        v_account_id, v_rate_card_1_id, 'DOOR_TO_PORT',
        'UNECE', 'CNSHA', 'AUMEL', NULL,  -- Origin + POL + POD (no delivery)
        v_carrier_anlu_id, v_service_fcl_id, v_transport_sea_id,
        v_container_type_fcl_id, v_container_40ft_id,
        '2025-01-01', '2025-12-31',
        12, 'Bi-weekly',
        10, 5, 7, 3,
        true, 'CNSHA (Shanghai) to AUMEL - Door to Port 40ft FCL',
        v_user_id, v_user_id
    ) RETURNING id INTO v_lane_pair_3_id;
    
    -- Charges for Lane Pair 3 (DOOR_TO_PORT)
    -- Origin Pickup (ORG)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_name, charge_description,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_3_id, 'Door Pickup Service', 'Pickup from shipper premises',
        160.00, 'USD', 'ORG',
        v_uom_teu_id, 1.0, 160.00,
        true, true, 1, v_user_id
    );
    
    -- Basic Ocean Freight (PTP)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_3_id, v_charge_code_basic_freight, 'Basic Ocean Freight',
        1100.00, 'USD', 'PTP',
        v_uom_teu_id, 1.0, 1100.00,
        true, true, 1, v_user_id
    );
    
    -- ========================================
    -- CREATE RATE CARD 2: Ocean Freight Inc. Multi-modal
    -- ========================================
    INSERT INTO rate_cards (
        account_id, rate_card_id, rate_card_name,
        carrier_id, effective_from, effective_to,
        base_currency, is_active, comments,
        created_by, updated_by
    ) VALUES (
        v_account_id, 'OFI-2025-001', 'Ocean Freight Inc. Multi-modal Services',
        v_carrier_ofi_id, '2025-01-01', '2025-12-31',
        'USD', true, 'Multi-modal transport solutions',
        v_user_id, v_user_id
    ) RETURNING id INTO v_rate_card_2_id;
    
    -- ========================================
    -- LANE PAIR 4: PORT_TO_DOOR - Different carrier
    -- ========================================
    INSERT INTO rate_card_lane_pairs (
        account_id, rate_card_id, service_scope,
        origin_location_code, port_of_loading_code, 
        port_of_discharge_code, delivery_location_code,
        carrier_id, service_type_id, transport_mode_id,
        container_type_id, container_size_id,
        effective_from, effective_to,
        transit_time_days, frequency,
        demurrage_origin_days, detention_origin_days,
        demurrage_destination_days, detention_destination_days,
        is_active, notes, created_by, updated_by
    ) VALUES (
        v_account_id, v_rate_card_2_id, 'PORT_TO_DOOR',
        NULL, 'USLAX', 'AUMEL', 'AUSYD',  -- POL + POD + Delivery (no origin)
        v_carrier_ofi_id, v_service_fcl_id, v_transport_sea_id,
        v_container_type_fcl_id, v_container_40ft_id,
        '2025-01-01', '2025-12-31',
        18, 'Weekly',
        5, 3, 10, 5,
        true, 'USLAX to AUMEL with delivery to AUSYD - Port to Door 40ft FCL',
        v_user_id, v_user_id
    ) RETURNING id INTO v_lane_pair_4_id;
    
    -- Charges for Lane Pair 4 (PORT_TO_DOOR)
    -- Basic Ocean Freight (PTP)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_4_id, v_charge_code_basic_freight, 'Trans-Pacific Ocean Freight',
        1850.00, 'USD', 'PTP',
        v_uom_teu_id, 1.0, 1850.00,
        true, true, 1, v_user_id
    );
    
    -- Destination THC (DEST)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_4_id, v_charge_code_thc, 'Terminal Handling Charge',
        320.00, 'USD', 'DEST',
        v_uom_teu_id, 1.0, 320.00,
        true, true, 1, v_user_id
    );
    
    -- Destination Delivery (DEST)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_name, charge_description,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_4_id, 'Interstate Delivery', 'Melbourne to Sydney delivery',
        380.00, 'USD', 'DEST',
        v_uom_teu_id, 1.0, 380.00,
        true, true, 2, v_user_id
    );
    
    -- Customs Clearance (DEST)
    INSERT INTO rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_name,
        charge_amount, charge_currency, charge_segment,
        unit_of_measurement_id, exchange_rate_to_base, base_currency_amount,
        is_active, is_mandatory, sort_order, created_by
    ) VALUES (
        v_account_id, v_lane_pair_4_id, v_charge_code_customs, 'Customs Clearance',
        125.00, 'USD', 'DEST',
        v_uom_each_id, 1.0, 125.00,
        true, true, 3, v_user_id
    );
    
    -- ========================================
    -- CALCULATE SUMMARIES FOR ALL LANE PAIRS
    -- ========================================
    PERFORM public.calculate_lane_pair_summary(v_lane_pair_1_id);
    PERFORM public.calculate_lane_pair_summary(v_lane_pair_2_id);
    PERFORM public.calculate_lane_pair_summary(v_lane_pair_3_id);
    PERFORM public.calculate_lane_pair_summary(v_lane_pair_4_id);
    
    -- ========================================
    -- DEMONSTRATE EFFECTIVE DATE VERSIONING
    -- ========================================
    -- Create a new version of lane pair 1 with different effective dates
    -- This simulates changing rates mid-year
    DECLARE
        v_new_lane_pair_id UUID;
    BEGIN
        -- Create new version starting August 1st with higher rates
        SELECT create_lane_pair_version(
            v_lane_pair_1_id, 
            '2025-08-01'::DATE, 
            '2025-12-31'::DATE
        ) INTO v_new_lane_pair_id;
        
        -- Update some charges in the new version to demonstrate rate changes
        UPDATE rate_card_charges 
        SET charge_amount = 1300.00,  -- Increase basic freight
            base_currency_amount = 1300.00,
            updated_at = NOW()
        WHERE lane_pair_id = v_new_lane_pair_id 
        AND charge_name = 'Basic Ocean Freight';
        
        UPDATE rate_card_charges 
        SET charge_amount = 400.00,  -- Increase BAF
            base_currency_amount = 400.00,
            updated_at = NOW()
        WHERE lane_pair_id = v_new_lane_pair_id 
        AND charge_name = 'Bunker Adjustment Factor';
        
        -- Recalculate summary for the new version
        PERFORM public.calculate_lane_pair_summary(v_new_lane_pair_id);
        
        RAISE NOTICE 'Created new lane pair version with ID: %', v_new_lane_pair_id;
    END;
    
    RAISE NOTICE 'Sample rate card data created successfully!';
    RAISE NOTICE 'Rate Cards created: 2';
    RAISE NOTICE 'Lane Pairs created: 4 + 1 versioned = 5 total';
    RAISE NOTICE 'Account ID: %', v_account_id;
    RAISE NOTICE 'Demonstrates all service scope types:';
    RAISE NOTICE '- DOOR_TO_DOOR: Origin + POL + POD + Delivery';
    RAISE NOTICE '- PORT_TO_PORT: POL + POD only';
    RAISE NOTICE '- DOOR_TO_PORT: Origin + POL + POD';
    RAISE NOTICE '- PORT_TO_DOOR: POL + POD + Delivery';
    RAISE NOTICE 'Container types and sizes are static per lane pair';
    RAISE NOTICE 'Charges are specific to individual lane pairs';
    RAISE NOTICE 'Effective dating with versioning demonstrated';
    
END $$;

-- =====================================================
-- VERIFICATION QUERIES
-- =====================================================

-- Show all rate cards with their lane pairs
SELECT 
    rc.rate_card_id,
    rc.rate_card_name,
    rc.effective_from,
    rc.effective_to,
    COUNT(lp.id) as lane_pairs_count,
    c.carrier_name
FROM rate_cards rc
LEFT JOIN rate_card_lane_pairs lp ON rc.id = lp.rate_card_id
LEFT JOIN carriers c ON rc.carrier_id = c.id
GROUP BY rc.id, rc.rate_card_id, rc.rate_card_name, rc.effective_from, rc.effective_to, c.carrier_name
ORDER BY rc.rate_card_id;

-- Show lane pairs with their service scope and locations
SELECT 
    rc.rate_card_id,
    lp.service_scope,
    lp.origin_location_code,
    lp.port_of_loading_code,
    lp.port_of_discharge_code,
    lp.delivery_location_code,
    cs.container_size,
    ct.container_type,
    lp.effective_from,
    lp.effective_to,
    lp.is_active
FROM rate_card_lane_pairs lp
JOIN rate_cards rc ON lp.rate_card_id = rc.id
LEFT JOIN container_sizes cs ON lp.container_size_id = cs.id
LEFT JOIN container_types ct ON lp.container_type_id = ct.id
ORDER BY rc.rate_card_id, lp.service_scope, lp.effective_from;

-- Show charges by lane pair and segment
SELECT 
    rc.rate_card_id,
    lp.service_scope,
    lp.port_of_loading_code || ' → ' || lp.port_of_discharge_code as route,
    ch.charge_segment,
    ch.charge_name,
    ch.charge_amount,
    ch.charge_currency,
    uom.unit_of_measurement
FROM rate_card_charges ch
JOIN rate_card_lane_pairs lp ON ch.lane_pair_id = lp.id
JOIN rate_cards rc ON lp.rate_card_id = rc.id
LEFT JOIN units_of_measurement uom ON ch.unit_of_measurement_id = uom.id
WHERE ch.is_active = true
ORDER BY rc.rate_card_id, lp.service_scope, ch.charge_segment, ch.sort_order;

-- Show summaries by lane pair
SELECT 
    rc.rate_card_id,
    lp.service_scope,
    lp.port_of_loading_code || ' → ' || lp.port_of_discharge_code as route,
    cs.container_size,
    s.origin_charges_total,
    s.ptp_charges_total,
    s.destination_charges_total,
    s.management_charges_total,
    s.grand_total_amount,
    s.base_currency,
    s.total_charges_count
FROM rate_card_summaries s
JOIN rate_card_lane_pairs lp ON s.lane_pair_id = lp.id
JOIN rate_cards rc ON lp.rate_card_id = rc.id
LEFT JOIN container_sizes cs ON lp.container_size_id = cs.id
ORDER BY rc.rate_card_id, lp.service_scope, s.grand_total_amount DESC;

-- Show effective date versioning example
SELECT 
    rc.rate_card_id,
    lp.port_of_loading_code || ' → ' || lp.port_of_discharge_code as route,
    lp.service_scope,
    lp.effective_from,
    lp.effective_to,
    CASE 
        WHEN lp.effective_to IS NULL THEN 'Current'
        WHEN lp.effective_to >= CURRENT_DATE THEN 'Active'
        ELSE 'Expired'
    END as status,
    s.grand_total_amount
FROM rate_card_lane_pairs lp
JOIN rate_cards rc ON lp.rate_card_id = rc.id
LEFT JOIN rate_card_summaries s ON lp.id = s.lane_pair_id
WHERE lp.port_of_loading_code = 'CNYTN' AND lp.port_of_discharge_code = 'AUMEL'
ORDER BY lp.effective_from;
