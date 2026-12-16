-- =====================================================
-- RATE CARD SCHEMA REDESIGN MIGRATION
-- Fixes rate card structure per requirements:
-- A. Service scope-based lane pairs with conditional fields
-- B. Charges associated to specific lane pairs (not common)
-- C. Container type/size static per lane pair
-- D. Effective dating with lane pair versioning
-- =====================================================

-- Migration file: 20250619120000_rate_card_schema_redesign.sql

-- 1. CREATE NEW ENUMS FOR SERVICE SCOPE
DO $$ BEGIN
    CREATE TYPE public.service_scope AS ENUM (
        'DOOR_TO_DOOR',   -- Origin + POL + POD + Delivery
        'DOOR_TO_PORT',   -- Origin + POL + POD (no delivery)
        'PORT_TO_PORT',   -- POL + POD only
        'PORT_TO_DOOR'    -- POL + POD + Delivery (no origin)
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 2. DROP EXISTING RATE CARD TABLES (IF THEY EXIST)
-- This is a complete redesign, so we'll recreate the structure
DROP TABLE IF EXISTS public.rate_card_summaries CASCADE;
DROP TABLE IF EXISTS public.rate_card_charge_mappings CASCADE;
DROP TABLE IF EXISTS public.rate_card_lane_pairs CASCADE;

-- 3. REDESIGN RATE_CARDS TABLE
-- Keep the main rate cards table but simplify it
ALTER TABLE public.rate_cards DROP COLUMN IF EXISTS lane_pair_id;
ALTER TABLE public.rate_cards DROP COLUMN IF EXISTS activity_id;
ALTER TABLE public.rate_cards DROP COLUMN IF EXISTS charge;
ALTER TABLE public.rate_cards DROP COLUMN IF EXISTS currency_id;
ALTER TABLE public.rate_cards DROP COLUMN IF EXISTS transport_mode_id;
ALTER TABLE public.rate_cards DROP COLUMN IF EXISTS service_type_id;
ALTER TABLE public.rate_cards DROP COLUMN IF EXISTS inco_terms_id;
ALTER TABLE public.rate_cards DROP COLUMN IF EXISTS agreement_type_id;
ALTER TABLE public.rate_cards DROP COLUMN IF EXISTS unit_of_measurement_id;

-- Add new columns to rate_cards
ALTER TABLE public.rate_cards 
    ADD COLUMN IF NOT EXISTS rate_card_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS effective_from DATE,
    ADD COLUMN IF NOT EXISTS effective_to DATE,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS base_currency VARCHAR(3) DEFAULT 'USD';

-- Update rate_card_id to be more descriptive
ALTER TABLE public.rate_cards 
    ALTER COLUMN rate_card_id TYPE VARCHAR(100);

-- 4. CREATE NEW RATE_CARD_LANE_PAIRS TABLE
CREATE TABLE public.rate_card_lane_pairs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    rate_card_id UUID NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
    
    -- Service scope determines which fields are required
    service_scope public.service_scope NOT NULL,
    
    -- Location fields - enabled/disabled based on service scope
    origin_location_code VARCHAR(10), -- UNLOCODE for origin city/location
    port_of_loading_code VARCHAR(10) NOT NULL, -- UNLOCODE for POL (always required)
    port_of_discharge_code VARCHAR(10) NOT NULL, -- UNLOCODE for POD (always required) 
    delivery_location_code VARCHAR(10), -- UNLOCODE for delivery location
    
    -- Transport and service details
    carrier_id UUID REFERENCES public.carriers(id),
    service_type_id UUID REFERENCES public.service_types(id),
    transport_mode_id UUID REFERENCES public.transport_modes(id),
    
    -- Container details (static per lane pair)
    container_type_id UUID REFERENCES public.container_types(id),
    container_size_id UUID REFERENCES public.container_sizes(id),
    
    -- Effective dating for versioning
    effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
    effective_to DATE,
    
    -- Transit and operational details
    transit_time_days INTEGER,
    cutoff_time TIME,
    frequency VARCHAR(50), -- e.g., 'Weekly', 'Bi-weekly'
    
    -- Demurrage and detention days
    demurrage_origin_days INTEGER DEFAULT 0,
    detention_origin_days INTEGER DEFAULT 0,
    demurrage_destination_days INTEGER DEFAULT 0,
    detention_destination_days INTEGER DEFAULT 0,
    
    -- Status and metadata
    is_active BOOLEAN DEFAULT true,
    notes TEXT,
    
    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id),
    
    -- Constraints to ensure service scope logic
    CONSTRAINT check_door_to_door CHECK (
        service_scope != 'DOOR_TO_DOOR' OR 
        (origin_location_code IS NOT NULL AND delivery_location_code IS NOT NULL)
    ),
    CONSTRAINT check_door_to_port CHECK (
        service_scope != 'DOOR_TO_PORT' OR 
        (origin_location_code IS NOT NULL AND delivery_location_code IS NULL)
    ),
    CONSTRAINT check_port_to_port CHECK (
        service_scope != 'PORT_TO_PORT' OR 
        (origin_location_code IS NULL AND delivery_location_code IS NULL)
    ),
    CONSTRAINT check_port_to_door CHECK (
        service_scope != 'PORT_TO_DOOR' OR 
        (origin_location_code IS NULL AND delivery_location_code IS NOT NULL)
    ),
    CONSTRAINT check_effective_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

-- 5. CREATE RATE_CARD_CHARGES TABLE
-- Charges are now linked to specific lane pairs
CREATE TABLE public.rate_card_charges (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    lane_pair_id UUID NOT NULL REFERENCES public.rate_card_lane_pairs(id) ON DELETE CASCADE,
    
    -- Charge details
    charge_code_id UUID REFERENCES public.charge_codes(id),
    charge_name VARCHAR(100) NOT NULL, -- Custom charge name if not using standard codes
    charge_description TEXT,
    
    -- Pricing
    charge_amount DECIMAL(12,2) NOT NULL,
    charge_currency VARCHAR(3) NOT NULL DEFAULT 'USD',
    unit_of_measurement_id UUID REFERENCES public.units_of_measurement(id),
    
    -- Charge classification
    charge_segment VARCHAR(10) NOT NULL, -- ORG, PTP, DEST, MGMT
    charge_category VARCHAR(50),
    charge_sub_category VARCHAR(50),
    
    -- Currency conversion (for multi-currency rate cards)
    exchange_rate_to_base DECIMAL(10,6) DEFAULT 1.0,
    base_currency_amount DECIMAL(12,2),
    
    -- Conditional application
    minimum_charge DECIMAL(12,2),
    maximum_charge DECIMAL(12,2),
    apply_per_container BOOLEAN DEFAULT true,
    
    -- Status and ordering
    is_active BOOLEAN DEFAULT true,
    is_mandatory BOOLEAN DEFAULT true,
    sort_order INTEGER DEFAULT 0,
    
    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

-- 6. CREATE RATE_CARD_SUMMARIES TABLE (for performance)
CREATE TABLE public.rate_card_summaries (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    lane_pair_id UUID NOT NULL REFERENCES public.rate_card_lane_pairs(id) ON DELETE CASCADE,
    
    -- Segment totals in base currency
    origin_charges_total DECIMAL(12,2) DEFAULT 0,
    ptp_charges_total DECIMAL(12,2) DEFAULT 0,
    destination_charges_total DECIMAL(12,2) DEFAULT 0,
    management_charges_total DECIMAL(12,2) DEFAULT 0,
    
    -- Grand total
    grand_total_amount DECIMAL(12,2) NOT NULL,
    base_currency VARCHAR(3) NOT NULL DEFAULT 'USD',
    
    -- Summary metadata
    total_charges_count INTEGER DEFAULT 0,
    last_calculated TIMESTAMPTZ DEFAULT NOW(),
    
    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(lane_pair_id)
);

-- 7. CREATE INDEXES FOR PERFORMANCE
CREATE INDEX idx_rate_card_lane_pairs_account ON public.rate_card_lane_pairs(account_id);
CREATE INDEX idx_rate_card_lane_pairs_rate_card ON public.rate_card_lane_pairs(rate_card_id);
CREATE INDEX idx_rate_card_lane_pairs_service_scope ON public.rate_card_lane_pairs(service_scope);
CREATE INDEX idx_rate_card_lane_pairs_effective_dates ON public.rate_card_lane_pairs(effective_from, effective_to);
CREATE INDEX idx_rate_card_lane_pairs_active ON public.rate_card_lane_pairs(is_active) WHERE is_active = true;

CREATE INDEX idx_rate_card_charges_account ON public.rate_card_charges(account_id);
CREATE INDEX idx_rate_card_charges_lane_pair ON public.rate_card_charges(lane_pair_id);
CREATE INDEX idx_rate_card_charges_segment ON public.rate_card_charges(charge_segment);
CREATE INDEX idx_rate_card_charges_active ON public.rate_card_charges(is_active) WHERE is_active = true;

CREATE INDEX idx_rate_card_summaries_account ON public.rate_card_summaries(account_id);
CREATE INDEX idx_rate_card_summaries_lane_pair ON public.rate_card_summaries(lane_pair_id);

-- 8. ENABLE ROW LEVEL SECURITY
ALTER TABLE public.rate_card_lane_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_card_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_card_summaries ENABLE ROW LEVEL SECURITY;

-- 9. CREATE RLS POLICIES
-- Rate Card Lane Pairs policies
CREATE POLICY "rate_card_lane_pairs_select_policy" ON public.rate_card_lane_pairs
    FOR SELECT USING (public.has_role_on_account(account_id));

CREATE POLICY "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs
    FOR INSERT WITH CHECK (public.has_role_on_account(account_id));

CREATE POLICY "rate_card_lane_pairs_update_policy" ON public.rate_card_lane_pairs
    FOR UPDATE USING (public.has_role_on_account(account_id));

CREATE POLICY "rate_card_lane_pairs_delete_policy" ON public.rate_card_lane_pairs
    FOR DELETE USING (public.has_role_on_account(account_id));

-- Rate Card Charges policies
CREATE POLICY "rate_card_charges_select_policy" ON public.rate_card_charges
    FOR SELECT USING (public.has_role_on_account(account_id));

CREATE POLICY "rate_card_charges_insert_policy" ON public.rate_card_charges
    FOR INSERT WITH CHECK (public.has_role_on_account(account_id));

CREATE POLICY "rate_card_charges_update_policy" ON public.rate_card_charges
    FOR UPDATE USING (public.has_role_on_account(account_id));

CREATE POLICY "rate_card_charges_delete_policy" ON public.rate_card_charges
    FOR DELETE USING (public.has_role_on_account(account_id));

-- Rate Card Summaries policies
CREATE POLICY "rate_card_summaries_select_policy" ON public.rate_card_summaries
    FOR SELECT USING (public.has_role_on_account(account_id));

CREATE POLICY "rate_card_summaries_insert_policy" ON public.rate_card_summaries
    FOR INSERT WITH CHECK (public.has_role_on_account(account_id));

CREATE POLICY "rate_card_summaries_update_policy" ON public.rate_card_summaries
    FOR UPDATE USING (public.has_role_on_account(account_id));

CREATE POLICY "rate_card_summaries_delete_policy" ON public.rate_card_summaries
    FOR DELETE USING (public.has_role_on_account(account_id));

-- 10. CREATE HELPER FUNCTIONS

-- Function to calculate rate card summary for a lane pair
CREATE OR REPLACE FUNCTION public.calculate_lane_pair_summary(p_lane_pair_id UUID)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_account_id UUID;
    v_origin_total DECIMAL(12,2) := 0;
    v_ptp_total DECIMAL(12,2) := 0;
    v_dest_total DECIMAL(12,2) := 0;
    v_mgmt_total DECIMAL(12,2) := 0;
    v_grand_total DECIMAL(12,2) := 0;
    v_charges_count INTEGER := 0;
    v_summary_id UUID;
BEGIN
    -- Get account_id from lane pair
    SELECT account_id INTO v_account_id 
    FROM public.rate_card_lane_pairs 
    WHERE id = p_lane_pair_id;
    
    IF v_account_id IS NULL THEN
        RAISE EXCEPTION 'Lane pair not found: %', p_lane_pair_id;
    END IF;
    
    -- Calculate totals by segment
    SELECT 
        COALESCE(SUM(CASE WHEN charge_segment = 'ORG' THEN base_currency_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN charge_segment = 'PTP' THEN base_currency_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN charge_segment = 'DEST' THEN base_currency_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN charge_segment = 'MGMT' THEN base_currency_amount ELSE 0 END), 0),
        COUNT(*)
    INTO v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total, v_charges_count
    FROM public.rate_card_charges
    WHERE lane_pair_id = p_lane_pair_id 
    AND is_active = true;
    
    v_grand_total := v_origin_total + v_ptp_total + v_dest_total + v_mgmt_total;
    
    -- Insert or update summary
    INSERT INTO public.rate_card_summaries (
        account_id, lane_pair_id,
        origin_charges_total, ptp_charges_total, 
        destination_charges_total, management_charges_total,
        grand_total_amount, total_charges_count
    ) VALUES (
        v_account_id, p_lane_pair_id,
        v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total,
        v_grand_total, v_charges_count
    )
    ON CONFLICT (lane_pair_id)
    DO UPDATE SET
        origin_charges_total = EXCLUDED.origin_charges_total,
        ptp_charges_total = EXCLUDED.ptp_charges_total,
        destination_charges_total = EXCLUDED.destination_charges_total,
        management_charges_total = EXCLUDED.management_charges_total,
        grand_total_amount = EXCLUDED.grand_total_amount,
        total_charges_count = EXCLUDED.total_charges_count,
        last_calculated = NOW(),
        updated_at = NOW()
    RETURNING id INTO v_summary_id;
    
    RETURN v_summary_id;
END;
$$;

-- Function to create new lane pair version when effective date changes
CREATE OR REPLACE FUNCTION public.create_lane_pair_version(
    p_original_lane_pair_id UUID,
    p_new_effective_from DATE,
    p_new_effective_to DATE DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_new_lane_pair_id UUID;
    v_original_effective_to DATE;
    v_charge_record RECORD;
BEGIN
    -- Update the original lane pair's effective_to date
    UPDATE public.rate_card_lane_pairs 
    SET effective_to = p_new_effective_from - INTERVAL '1 day',
        updated_at = NOW()
    WHERE id = p_original_lane_pair_id
    RETURNING effective_to INTO v_original_effective_to;
    
    -- Create new lane pair version
    INSERT INTO public.rate_card_lane_pairs (
        account_id, rate_card_id, service_scope,
        origin_location_code, port_of_loading_code, 
        port_of_discharge_code, delivery_location_code,
        carrier_id, service_type_id, transport_mode_id,
        container_type_id, container_size_id,
        effective_from, effective_to,
        transit_time_days, cutoff_time, frequency,
        demurrage_origin_days, detention_origin_days,
        demurrage_destination_days, detention_destination_days,
        is_active, notes, created_by
    )
    SELECT 
        account_id, rate_card_id, service_scope,
        origin_location_code, port_of_loading_code,
        port_of_discharge_code, delivery_location_code,
        carrier_id, service_type_id, transport_mode_id,
        container_type_id, container_size_id,
        p_new_effective_from, p_new_effective_to,
        transit_time_days, cutoff_time, frequency,
        demurrage_origin_days, detention_origin_days,
        demurrage_destination_days, detention_destination_days,
        is_active, notes, created_by
    FROM public.rate_card_lane_pairs
    WHERE id = p_original_lane_pair_id
    RETURNING id INTO v_new_lane_pair_id;
    
    -- Copy all charges from original lane pair to new version
    FOR v_charge_record IN 
        SELECT * FROM public.rate_card_charges 
        WHERE lane_pair_id = p_original_lane_pair_id AND is_active = true
    LOOP
        INSERT INTO public.rate_card_charges (
            account_id, lane_pair_id, charge_code_id, charge_name, charge_description,
            charge_amount, charge_currency, unit_of_measurement_id,
            charge_segment, charge_category, charge_sub_category,
            exchange_rate_to_base, base_currency_amount,
            minimum_charge, maximum_charge, apply_per_container,
            is_active, is_mandatory, sort_order, created_by
        ) VALUES (
            v_charge_record.account_id, v_new_lane_pair_id, v_charge_record.charge_code_id,
            v_charge_record.charge_name, v_charge_record.charge_description,
            v_charge_record.charge_amount, v_charge_record.charge_currency,
            v_charge_record.unit_of_measurement_id,
            v_charge_record.charge_segment, v_charge_record.charge_category,
            v_charge_record.charge_sub_category,
            v_charge_record.exchange_rate_to_base, v_charge_record.base_currency_amount,
            v_charge_record.minimum_charge, v_charge_record.maximum_charge,
            v_charge_record.apply_per_container,
            v_charge_record.is_active, v_charge_record.is_mandatory,
            v_charge_record.sort_order, v_charge_record.created_by
        );
    END LOOP;
    
    -- Calculate summaries for both lane pairs
    PERFORM public.calculate_lane_pair_summary(p_original_lane_pair_id);
    PERFORM public.calculate_lane_pair_summary(v_new_lane_pair_id);
    
    RETURN v_new_lane_pair_id;
END;
$$;

-- Function to validate service scope requirements
CREATE OR REPLACE FUNCTION public.validate_service_scope_requirements()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Validate DOOR_TO_DOOR requirements
    IF NEW.service_scope = 'DOOR_TO_DOOR' THEN
        IF NEW.origin_location_code IS NULL OR NEW.delivery_location_code IS NULL THEN
            RAISE EXCEPTION 'DOOR_TO_DOOR service scope requires origin_location_code and delivery_location_code';
        END IF;
    END IF;
    
    -- Validate DOOR_TO_PORT requirements
    IF NEW.service_scope = 'DOOR_TO_PORT' THEN
        IF NEW.origin_location_code IS NULL THEN
            RAISE EXCEPTION 'DOOR_TO_PORT service scope requires origin_location_code';
        END IF;
        IF NEW.delivery_location_code IS NOT NULL THEN
            RAISE EXCEPTION 'DOOR_TO_PORT service scope should not have delivery_location_code';
        END IF;
    END IF;
    
    -- Validate PORT_TO_PORT requirements
    IF NEW.service_scope = 'PORT_TO_PORT' THEN
        IF NEW.origin_location_code IS NOT NULL OR NEW.delivery_location_code IS NOT NULL THEN
            RAISE EXCEPTION 'PORT_TO_PORT service scope should only have port_of_loading_code and port_of_discharge_code';
        END IF;
    END IF;
    
    -- Validate PORT_TO_DOOR requirements
    IF NEW.service_scope = 'PORT_TO_DOOR' THEN
        IF NEW.delivery_location_code IS NULL THEN
            RAISE EXCEPTION 'PORT_TO_DOOR service scope requires delivery_location_code';
        END IF;
        IF NEW.origin_location_code IS NOT NULL THEN
            RAISE EXCEPTION 'PORT_TO_DOOR service scope should not have origin_location_code';
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- 11. CREATE TRIGGERS
-- Trigger for service scope validation
CREATE TRIGGER validate_service_scope_trigger
    BEFORE INSERT OR UPDATE ON public.rate_card_lane_pairs
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_service_scope_requirements();

-- Trigger to update summaries when charges change
CREATE OR REPLACE FUNCTION public.update_summary_on_charge_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Update summary for the affected lane pair
    IF TG_OP = 'DELETE' THEN
        PERFORM public.calculate_lane_pair_summary(OLD.lane_pair_id);
        RETURN OLD;
    ELSE
        PERFORM public.calculate_lane_pair_summary(NEW.lane_pair_id);
        RETURN NEW;
    END IF;
END;
$$;

CREATE TRIGGER update_summary_trigger
    AFTER INSERT OR UPDATE OR DELETE ON public.rate_card_charges
    FOR EACH ROW
    EXECUTE FUNCTION public.update_summary_on_charge_change();

-- 12. ADD COMMENTS FOR DOCUMENTATION
COMMENT ON TYPE public.service_scope IS 'Service scope determines which location fields are required for rate card lane pairs';

COMMENT ON TABLE public.rate_card_lane_pairs IS 'Rate card lane pairs with service scope-based conditional fields and effective dating';
COMMENT ON COLUMN public.rate_card_lane_pairs.service_scope IS 'Determines which location fields are required: DOOR_TO_DOOR, DOOR_TO_PORT, PORT_TO_PORT, PORT_TO_DOOR';
COMMENT ON COLUMN public.rate_card_lane_pairs.origin_location_code IS 'Origin city/location (required for DOOR_TO_DOOR and DOOR_TO_PORT)';
COMMENT ON COLUMN public.rate_card_lane_pairs.port_of_loading_code IS 'Port of loading (always required)';
COMMENT ON COLUMN public.rate_card_lane_pairs.port_of_discharge_code IS 'Port of discharge (always required)';
COMMENT ON COLUMN public.rate_card_lane_pairs.delivery_location_code IS 'Delivery location (required for DOOR_TO_DOOR and PORT_TO_DOOR)';
COMMENT ON COLUMN public.rate_card_lane_pairs.effective_from IS 'Start date for this lane pair version';
COMMENT ON COLUMN public.rate_card_lane_pairs.effective_to IS 'End date for this lane pair version (NULL means current)';

COMMENT ON TABLE public.rate_card_charges IS 'Individual charges associated with specific rate card lane pairs';
COMMENT ON COLUMN public.rate_card_charges.lane_pair_id IS 'Lane pair this charge belongs to (charges are specific to lane pairs)';
COMMENT ON COLUMN public.rate_card_charges.charge_segment IS 'Charge segment: ORG (origin), PTP (port-to-port), DEST (destination), MGMT (management)';

COMMENT ON TABLE public.rate_card_summaries IS 'Pre-calculated totals for rate card lane pairs (performance optimization)';

COMMENT ON FUNCTION calculate_lane_pair_summary(UUID) IS 'Calculates and stores summary totals for a specific lane pair';
COMMENT ON FUNCTION create_lane_pair_version(UUID, DATE, DATE) IS 'Creates a new version of a lane pair when effective dates change';
COMMENT ON FUNCTION validate_service_scope_requirements() IS 'Validates that required location fields are present based on service scope';

-- Migration complete
