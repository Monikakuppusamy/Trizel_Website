-- Function to import sample rate cards for a specific account
-- This allows users to import pre-defined sample rate cards into their account

CREATE OR REPLACE FUNCTION public.import_sample_rate_cards_for_account(
    p_account_id UUID
)
RETURNS TABLE (
    imported_count INTEGER,
    errors TEXT[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_carrier_anlu_id UUID;
    v_carrier_ocean_id UUID;
    v_carrier_trans_id UUID;
    v_service_ocean_id UUID;
    v_currency_usd_id UUID;
    v_currency_aud_id UUID;
    v_imported_count INTEGER := 0;
    v_errors TEXT[] := '{}';
    v_rate_card_data JSONB;
    v_rate_card_id UUID;
    v_user_id UUID;
BEGIN
    -- Check if user has permission to manage rate cards for this account
    v_user_id := auth.uid();
    
    IF NOT public.has_permission(v_user_id, p_account_id, 'rate_cards.manage'::public.app_permissions) THEN
        RAISE EXCEPTION 'Insufficient permissions to manage rate cards for this account';
    END IF;
    
    -- Get or create required reference data for the account
    
    -- Carriers
    SELECT id INTO v_carrier_anlu_id FROM carriers 
    WHERE account_id = p_account_id AND carrier_name = 'ANLU' LIMIT 1;
    
    IF v_carrier_anlu_id IS NULL THEN
        INSERT INTO carriers (account_id, carrier_name, description, created_by)
        VALUES (p_account_id, 'ANLU', 'Asia-Australia Logistics Union', v_user_id)
        RETURNING id INTO v_carrier_anlu_id;
    END IF;
    
    SELECT id INTO v_carrier_ocean_id FROM carriers 
    WHERE account_id = p_account_id AND carrier_name = 'Ocean Freight Inc' LIMIT 1;
    
    IF v_carrier_ocean_id IS NULL THEN
        INSERT INTO carriers (account_id, carrier_name, description, created_by)
        VALUES (p_account_id, 'Ocean Freight Inc', 'Global Ocean Freight Services', v_user_id)
        RETURNING id INTO v_carrier_ocean_id;
    END IF;
    
    SELECT id INTO v_carrier_trans_id FROM carriers 
    WHERE account_id = p_account_id AND carrier_name = 'Trans-Pacific Lines' LIMIT 1;
    
    IF v_carrier_trans_id IS NULL THEN
        INSERT INTO carriers (account_id, carrier_name, description, created_by)
        VALUES (p_account_id, 'Trans-Pacific Lines', 'Trans-Pacific Shipping Services', v_user_id)
        RETURNING id INTO v_carrier_trans_id;
    END IF;
    
    -- Service types (now global, no account_id needed)
    SELECT id INTO v_service_ocean_id FROM service_types WHERE service_type = 'Ocean Freight' LIMIT 1;
    
    -- Currencies
    SELECT id INTO v_currency_usd_id FROM currencies WHERE currency_code = 'USD' LIMIT 1;
    SELECT id INTO v_currency_aud_id FROM currencies WHERE currency_code = 'AUD' LIMIT 1;
    
    -- Define sample rate cards
    FOR v_rate_card_data IN 
        SELECT * FROM jsonb_array_elements('[
            {
                "rate_card_id": "ANLU-CN-AU-2025",
                "rate_card_name": "ANLU China to Australia 2025",
                "carrier": "ANLU",
                "currency": "USD",
                "transit_days": 14,
                "comments": "Standard ocean freight rates from China to Australia ports"
            },
            {
                "rate_card_id": "ANLU-PTP-2025",
                "rate_card_name": "ANLU Port to Port Service",
                "carrier": "ANLU",
                "currency": "USD",
                "transit_days": 10,
                "comments": "Port to port ocean freight service"
            },
            {
                "rate_card_id": "ANLU-YT-MEL-2025",
                "rate_card_name": "ANLU Yantai to Melbourne Service",
                "carrier": "ANLU",
                "currency": "AUD",
                "transit_days": 16,
                "comments": "Direct service from Yantai to Melbourne"
            },
            {
                "rate_card_id": "OFI-TPAC-2025",
                "rate_card_name": "Ocean Freight Inc Trans-Pacific",
                "carrier": "Ocean Freight Inc",
                "currency": "USD",
                "transit_days": 12,
                "comments": "Trans-Pacific ocean freight service"
            },
            {
                "rate_card_id": "TPL-EU-AU-2025",
                "rate_card_name": "Europe to Australia Express",
                "carrier": "Trans-Pacific Lines",
                "currency": "USD",
                "transit_days": 35,
                "comments": "Europe to Australia express service via Suez"
            },
            {
                "rate_card_id": "TPL-TPAC-EXP-2025",
                "rate_card_name": "Trans-Pacific Express Service",
                "carrier": "Trans-Pacific Lines",
                "currency": "USD",
                "transit_days": 11,
                "comments": "Express trans-pacific ocean freight"
            },
            {
                "rate_card_id": "OFI-ASIA-EU-2025",
                "rate_card_name": "Asia to Europe Express",
                "carrier": "Ocean Freight Inc",
                "currency": "USD",
                "transit_days": 30,
                "comments": "Asia to Europe direct service"
            },
            {
                "rate_card_id": "ANLU-MED-EXP-2025",
                "rate_card_name": "Mediterranean Express Service",
                "carrier": "ANLU",
                "currency": "USD",
                "transit_days": 25,
                "comments": "Mediterranean express freight service"
            },
            {
                "rate_card_id": "TPL-USEC-UK-2025",
                "rate_card_name": "US East Coast to UK Service",
                "carrier": "Trans-Pacific Lines",
                "currency": "USD",
                "transit_days": 8,
                "comments": "US East Coast to UK direct service"
            }
        ]'::jsonb)
    LOOP
        BEGIN
            -- Get the appropriate carrier ID
            CASE v_rate_card_data->>'carrier'
                WHEN 'ANLU' THEN
                    v_carrier_anlu_id := v_carrier_anlu_id;
                WHEN 'Ocean Freight Inc' THEN
                    v_carrier_anlu_id := v_carrier_ocean_id;
                WHEN 'Trans-Pacific Lines' THEN
                    v_carrier_anlu_id := v_carrier_trans_id;
                ELSE
                    v_carrier_anlu_id := v_carrier_anlu_id; -- Default
            END CASE;
            
            -- Get currency ID
            IF v_rate_card_data->>'currency' = 'AUD' THEN
                v_currency_aud_id := v_currency_aud_id;
            ELSE
                v_currency_aud_id := v_currency_usd_id;
            END IF;
            
            -- Insert rate card
            INSERT INTO public.rate_cards (
                account_id,
                rate_card_id,
                rate_card_name,
                carrier_id,
                service_type_id,
                currency_id,
                transit_time_days,
                comments,
                created_by,
                created_at
            ) VALUES (
                p_account_id,
                v_rate_card_data->>'rate_card_id',
                v_rate_card_data->>'rate_card_name',
                v_carrier_anlu_id,
                v_service_ocean_id,
                v_currency_aud_id,
                (v_rate_card_data->>'transit_days')::INTEGER,
                v_rate_card_data->>'comments',
                v_user_id,
                current_timestamp
            )
            ON CONFLICT (account_id, rate_card_id) 
            DO NOTHING
            RETURNING id INTO v_rate_card_id;
            
            IF v_rate_card_id IS NOT NULL THEN
                v_imported_count := v_imported_count + 1;
            END IF;
            
        EXCEPTION WHEN OTHERS THEN
            v_errors := array_append(v_errors, 
                format('Failed to import %s: %s', 
                    v_rate_card_data->>'rate_card_name', 
                    SQLERRM
                )
            );
        END;
    END LOOP;
    
    RETURN QUERY SELECT v_imported_count, v_errors;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.import_sample_rate_cards_for_account(UUID) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.import_sample_rate_cards_for_account IS 
'Imports a set of sample rate cards into the specified account. 
Creates necessary carriers if they don''t exist. 
Returns the count of successfully imported rate cards and any errors encountered.';