-- =====================================================
-- SAMPLE RATE CARD DATA - CNYTN TO AUMEL
-- Based on the actual rate card structure provided
-- =====================================================

-- Create sample rate card that matches the images
DO $$
DECLARE
    v_account_id UUID;
    v_carrier_id UUID;
    v_service_type_id UUID;
    v_currency_usd_id UUID;
    v_currency_aud_id UUID;
    v_rate_card_id UUID;
    v_lane_pair_id UUID;
    v_container_40ft_id UUID;
    v_container_20ft_id UUID;
    v_charge_code_id UUID;
BEGIN
    -- Get or create required reference data
    
    -- Get the first account (for demo purposes)
    SELECT id INTO v_account_id FROM accounts WHERE is_personal_account = false LIMIT 1;
    
    IF v_account_id IS NULL THEN
        RAISE NOTICE 'No team account found. Please create a team account first.';
        RETURN;
    END IF;
    
    -- Get or create carrier
    SELECT id INTO v_carrier_id FROM carriers WHERE carrier_name = 'ANLU' LIMIT 1;
    IF v_carrier_id IS NULL THEN
        INSERT INTO carriers (account_id, carrier_name, description)
        VALUES (v_account_id, 'ANLU', 'Asia-Australia Logistics Union')
        RETURNING id INTO v_carrier_id;
    END IF;
    
    -- Get or create service type
    SELECT id INTO v_service_type_id FROM service_types WHERE service_type = 'Ocean Freight' LIMIT 1;
    IF v_service_type_id IS NULL THEN
        INSERT INTO service_types (account_id, service_type, description)
        VALUES (v_account_id, 'Ocean Freight', 'Ocean freight transportation')
        RETURNING id INTO v_service_type_id;
    END IF;
    
    -- Get currencies
    SELECT id INTO v_currency_usd_id FROM currencies WHERE currency_code = 'USD' LIMIT 1;
    SELECT id INTO v_currency_aud_id FROM currencies WHERE currency_code = 'AUD' LIMIT 1;
    
    -- Get container types
    SELECT id INTO v_container_40ft_id FROM container_types WHERE container_type = 'fcl' LIMIT 1;
    SELECT id INTO v_container_20ft_id FROM container_types WHERE container_type = 'fcl' LIMIT 1;
    
    -- Create the main rate card
    INSERT INTO rate_cards (
        account_id,
        rate_card_id,
        carrier_id,
        service_type_id,
        currency_id,
        comments,
        created_by
    ) VALUES (
        v_account_id,
        'ANLU-2025-001',
        v_carrier_id,
        v_service_type_id,
        v_currency_usd_id,
        'ANLU China to Australia - 2025 Rate Card',
        (SELECT id FROM auth.users WHERE email LIKE '%@trizel.ai' LIMIT 1)
    ) RETURNING id INTO v_rate_card_id;
    
    -- Create lane pair: CNYTN → AUMEL
    INSERT INTO rate_card_lane_pairs (
        rate_card_id,
        origin_location_code,
        port_of_loading_code,
        port_of_discharge_code,
        delivery_location_code,
        service_scope,
        is_active
    ) VALUES (
        v_rate_card_id,
        'UNECE',  -- Origin Location
        'CNYTN',  -- Port of Loading (Yantai, China)
        'AUMEL',  -- Port of Discharge (Melbourne, Australia)
        'AULVH',  -- Delivery Location (Laverton, Australia)
        'DOOR_TO_DOOR',
        true
    ) RETURNING id INTO v_lane_pair_id;
    
    -- Seed exchange rates for this account
    PERFORM seed_sample_exchange_rates(v_account_id);
    
    -- Create charge mappings based on the rate card images
    
    -- PTP CHARGES (USD)
    -- Ocean Freight: $840
    SELECT id INTO v_charge_code_id FROM charge_codes WHERE charge_code = 2001 LIMIT 1; -- Basic Ocean Freight
    INSERT INTO rate_card_charge_mappings (
        rate_card_id, charge_code_id, charge_amount, charge_currency, charge_segment,
        container_type_id, lane_pair_id, exchange_rate_to_base, base_currency_amount
    ) VALUES (
        v_rate_card_id, v_charge_code_id, 840.00, 'USD', 'PTP',
        v_container_40ft_id, v_lane_pair_id, 1.0, 840.00
    );
    
    -- Bunker Adjustment Factor: $610
    SELECT id INTO v_charge_code_id FROM charge_codes WHERE charge_code = 2004 LIMIT 1; -- BAF
    INSERT INTO rate_card_charge_mappings (
        rate_card_id, charge_code_id, charge_amount, charge_currency, charge_segment,
        container_type_id, lane_pair_id, exchange_rate_to_base, base_currency_amount
    ) VALUES (
        v_rate_card_id, v_charge_code_id, 610.00, 'USD', 'PTP',
        v_container_40ft_id, v_lane_pair_id, 1.0, 610.00
    );
    
    -- Cargo Management Fee: $40
    INSERT INTO rate_card_charge_mappings (
        rate_card_id, charge_code_id, charge_amount, charge_currency, charge_segment,
        container_type_id, lane_pair_id, exchange_rate_to_base, base_currency_amount
    ) VALUES (
        v_rate_card_id, (SELECT id FROM charge_codes WHERE charge_name ILIKE '%management%' LIMIT 1), 
        40.00, 'USD', 'PTP', v_container_40ft_id, v_lane_pair_id, 1.0, 40.00
    );
    
    -- DESTINATION CHARGES (AUD)
    -- Terminal Handling Charge: A$790
    SELECT id INTO v_charge_code_id FROM charge_codes WHERE charge_code = 3001 LIMIT 1; -- THC
    INSERT INTO rate_card_charge_mappings (
        rate_card_id, charge_code_id, charge_amount, charge_currency, charge_segment,
        container_type_id, lane_pair_id, exchange_rate_to_base, base_currency_amount
    ) VALUES (
        v_rate_card_id, v_charge_code_id, 790.00, 'AUD', 'DEST',
        v_container_40ft_id, v_lane_pair_id, 0.673, 531.67 -- AUD to USD conversion
    );
    
    -- Documentation Fee: A$110
    INSERT INTO rate_card_charge_mappings (
        rate_card_id, charge_code_id, charge_amount, charge_currency, charge_segment,
        container_type_id, lane_pair_id, exchange_rate_to_base, base_currency_amount
    ) VALUES (
        v_rate_card_id, (SELECT id FROM charge_codes WHERE charge_name ILIKE '%documentation%' LIMIT 1), 
        110.00, 'AUD', 'DEST', v_container_40ft_id, v_lane_pair_id, 0.673, 74.03
    );
    
    -- Customs Clearance: A$65
    SELECT id INTO v_charge_code_id FROM charge_codes WHERE charge_code = 3003 LIMIT 1; -- Customs Clearance
    INSERT INTO rate_card_charge_mappings (
        rate_card_id, charge_code_id, charge_amount, charge_currency, charge_segment,
        container_type_id, lane_pair_id, exchange_rate_to_base, base_currency_amount
    ) VALUES (
        v_rate_card_id, v_charge_code_id, 65.00, 'AUD', 'DEST',
        v_container_40ft_id, v_lane_pair_id, 0.673, 43.75
    );
    
    -- Cmr Sea Cargo Fee: A$50
    INSERT INTO rate_card_charge_mappings (
        rate_card_id, charge_code_id, charge_amount, charge_currency, charge_segment,
        container_type_id, lane_pair_id, exchange_rate_to_base, base_currency_amount
    ) VALUES (
        v_rate_card_id, (SELECT id FROM charge_codes WHERE charge_name ILIKE '%cargo%' AND segment = 'DEST' LIMIT 1), 
        50.00, 'AUD', 'DEST', v_container_40ft_id, v_lane_pair_id, 0.673, 33.65
    );
    
    -- Delivery Order: A$30
    INSERT INTO rate_card_charge_mappings (
        rate_card_id, charge_code_id, charge_amount, charge_currency, charge_segment,
        container_type_id, lane_pair_id, exchange_rate_to_base, base_currency_amount
    ) VALUES (
        v_rate_card_id, (SELECT id FROM charge_codes WHERE charge_name ILIKE '%delivery%' LIMIT 1), 
        30.00, 'AUD', 'DEST', v_container_40ft_id, v_lane_pair_id, 0.673, 20.19
    );
    
    -- Create 20ft FCL rates (reduced rates)
    -- Ocean Freight 20ft: $765
    SELECT id INTO v_charge_code_id FROM charge_codes WHERE charge_code = 2001 LIMIT 1;
    INSERT INTO rate_card_charge_mappings (
        rate_card_id, charge_code_id, charge_amount, charge_currency, charge_segment,
        container_type_id, lane_pair_id, exchange_rate_to_base, base_currency_amount
    ) VALUES (
        v_rate_card_id, v_charge_code_id, 765.00, 'USD', 'PTP',
        v_container_20ft_id, v_lane_pair_id, 1.0, 765.00
    );
    
    -- Calculate and store rate card summary
    PERFORM calculate_rate_card_summary(v_rate_card_id, v_lane_pair_id, v_container_40ft_id);
    PERFORM calculate_rate_card_summary(v_rate_card_id, v_lane_pair_id, v_container_20ft_id);
    
    -- Create additional lane pairs for demo
    -- CNSHK → AUMEL 
    INSERT INTO rate_card_lane_pairs (
        rate_card_id,
        origin_location_code,
        port_of_loading_code,
        port_of_discharge_code,
        delivery_location_code,
        service_scope,
        is_active
    ) VALUES (
        v_rate_card_id,
        'UNECE',
        'CNSHK',  -- Hong Kong
        'AUMEL',
        'AULVH',
        'DOOR_TO_DOOR',
        true
    );
    
    RAISE NOTICE 'Sample rate card created successfully!';
    RAISE NOTICE 'Rate Card ID: %', v_rate_card_id;
    RAISE NOTICE 'Lane Pair ID: %', v_lane_pair_id;
    RAISE NOTICE 'Account ID: %', v_account_id;
    
END $$;

-- Verification queries
SELECT 
    rc.rate_card_id,
    rc.comments,
    c.carrier_name,
    st.service_type,
    COUNT(rclp.id) as lane_pairs,
    COUNT(rcm.id) as charges
FROM rate_cards rc
LEFT JOIN carriers c ON rc.carrier_id = c.id
LEFT JOIN service_types st ON rc.service_type_id = st.id
LEFT JOIN rate_card_lane_pairs rclp ON rc.id = rclp.rate_card_id
LEFT JOIN rate_card_charge_mappings rcm ON rc.id = rcm.rate_card_id
WHERE rc.rate_card_id LIKE '%ANLU%'
GROUP BY rc.id, rc.rate_card_id, rc.comments, c.carrier_name, st.service_type;

-- Show rate card details
SELECT 
    rclp.origin_location_code,
    rclp.port_of_loading_code,
    rclp.port_of_discharge_code,
    rclp.delivery_location_code,
    cc.charge_code,
    cc.charge_name,
    rcm.charge_segment,
    rcm.charge_amount,
    rcm.charge_currency,
    rcm.base_currency_amount,
    ct.container_type
FROM rate_card_lane_pairs rclp
JOIN rate_card_charge_mappings rcm ON rclp.rate_card_id = rcm.rate_card_id
JOIN charge_codes cc ON rcm.charge_code_id = cc.id
LEFT JOIN container_types ct ON rcm.container_type_id = ct.id
WHERE rclp.port_of_loading_code = 'CNYTN'
ORDER BY rcm.charge_segment, cc.charge_code;

-- Show rate card summaries
SELECT 
    rcs.*,
    rclp.origin_location_code || ' → ' || rclp.port_of_loading_code || ' → ' || 
    rclp.port_of_discharge_code || ' → ' || rclp.delivery_location_code as route,
    ct.container_type
FROM rate_card_summaries rcs
JOIN rate_card_lane_pairs rclp ON rcs.lane_pair_id = rclp.id
LEFT JOIN container_types ct ON rcs.container_type_id = ct.id
ORDER BY route, ct.container_type;
