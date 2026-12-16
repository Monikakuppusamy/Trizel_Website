-- =====================================================
-- CHARGE CODES SCHEMA MIGRATION - FIXED VERSION
-- =====================================================

-- 1. CHARGE CODES MASTER DATA TABLE
CREATE TABLE IF NOT EXISTS public.charge_codes (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    charge_code INTEGER NOT NULL UNIQUE, -- e.g., 1001, 1002, etc.
    charge_name VARCHAR(255) NOT NULL, -- e.g., 'Cargo Rehandling'
    charge_display_name VARCHAR(300), -- e.g., '1001 - Cargo Rehandling' 
    description TEXT,
    unit_of_measurement VARCHAR(10), -- M3, CNT, %, EA, DAY, HRS, DOC, KG
    segment VARCHAR(10), -- ORG, PTP, DEST, MGMT
    category VARCHAR(100), -- Handling and Storage, Inland Transport, etc.
    sub_category VARCHAR(200), -- More specific categorization
    is_active BOOLEAN DEFAULT true,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

-- 2. CREATE INDEXES FOR PERFORMANCE
CREATE INDEX IF NOT EXISTS idx_charge_codes_charge_code ON public.charge_codes(charge_code);
CREATE INDEX IF NOT EXISTS idx_charge_codes_segment ON public.charge_codes(segment);
CREATE INDEX IF NOT EXISTS idx_charge_codes_category ON public.charge_codes(category);
CREATE INDEX IF NOT EXISTS idx_charge_codes_active ON public.charge_codes(is_active);

-- 3. CREATE ENUMS FOR BETTER DATA INTEGRITY
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'charge_segment') THEN
        CREATE TYPE charge_segment AS ENUM ('ORG', 'PTP', 'DEST', 'MGMT');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'charge_uom') THEN
        CREATE TYPE charge_uom AS ENUM ('M3', 'CNT', '%', 'EA', 'DAY', 'HRS', 'DOC', 'KG');
    END IF;
END $$;

-- 4. UPDATE EXISTING RATE CARD SCHEMA TO REFERENCE CHARGE CODES
-- Add charge_code_id to rate_cards table (since rate_card_rates doesn't exist)
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_cards' 
        AND column_name = 'charge_code_id'
    ) THEN
        ALTER TABLE public.rate_cards 
        ADD COLUMN charge_code_id UUID REFERENCES public.charge_codes(id);
        
        -- Create index for the new foreign key
        CREATE INDEX idx_rate_cards_charge_code ON public.rate_cards(charge_code_id);
    END IF;
END $$;

-- Add additional columns to rate_cards for enhanced functionality
DO $$ 
BEGIN
    -- Add rate card name
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_cards' 
        AND column_name = 'rate_card_name'
    ) THEN
        ALTER TABLE public.rate_cards 
        ADD COLUMN rate_card_name VARCHAR(255);
    END IF;
    
    -- Add effective dates
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_cards' 
        AND column_name = 'effective_from'
    ) THEN
        ALTER TABLE public.rate_cards 
        ADD COLUMN effective_from DATE,
        ADD COLUMN effective_to DATE;
    END IF;
    
    -- Add active status
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_cards' 
        AND column_name = 'is_active'
    ) THEN
        ALTER TABLE public.rate_cards 
        ADD COLUMN is_active BOOLEAN DEFAULT true;
    END IF;
END $$;

-- 5. CREATE RATE CARD LANE PAIRS TABLE (Enhanced version)
CREATE TABLE IF NOT EXISTS public.rate_card_lane_pairs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    rate_card_id UUID NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
    
    -- Door-to-door structure
    origin_location_code VARCHAR(5), -- UNECE
    port_of_loading_code VARCHAR(5), -- CNYTN  
    port_of_discharge_code VARCHAR(5), -- AUMEL
    delivery_location_code VARCHAR(5), -- AULVH
    
    -- Alternative: use existing lane_pair reference
    lane_pair_id UUID REFERENCES public.lane_pairs(id),
    
    service_scope VARCHAR(20) DEFAULT 'DOOR_TO_DOOR', -- DOOR_TO_DOOR, PORT_TO_PORT, etc.
    container_type_id UUID REFERENCES public.container_types(id),
    
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(rate_card_id, origin_location_code, port_of_loading_code, port_of_discharge_code, delivery_location_code)
);

-- 6. CREATE RATE CARD RATES TABLE (What was missing)
CREATE TABLE IF NOT EXISTS public.rate_card_rates (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    rate_card_id UUID NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
    charge_code_id UUID REFERENCES public.charge_codes(id),
    
    -- Rate details
    base_rate DECIMAL(12,2) NOT NULL,
    currency_id UUID REFERENCES public.currencies(id),
    unit_of_measurement_id UUID REFERENCES public.units_of_measurement(id),
    
    -- Charge segment classification
    charge_segment VARCHAR(10), -- ORG, PTP, DEST, MGMT
    
    -- Container type specificity
    container_type_id UUID REFERENCES public.container_types(id),
    container_size_id UUID REFERENCES public.container_sizes(id),
    
    -- Lane pair specificity
    lane_pair_id UUID REFERENCES public.rate_card_lane_pairs(id),
    
    -- Rate conditions
    minimum_charge DECIMAL(12,2),
    maximum_charge DECIMAL(12,2),
    is_conditional BOOLEAN DEFAULT false,
    
    -- Validity
    effective_from DATE,
    effective_to DATE,
    is_active BOOLEAN DEFAULT true,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

-- 7. CREATE INDEXES FOR RATE_CARD_RATES
CREATE INDEX IF NOT EXISTS idx_rate_card_rates_rate_card ON public.rate_card_rates(rate_card_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_rates_charge_code ON public.rate_card_rates(charge_code_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_rates_segment ON public.rate_card_rates(charge_segment);
CREATE INDEX IF NOT EXISTS idx_rate_card_rates_container ON public.rate_card_rates(container_type_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_rates_lane_pair ON public.rate_card_rates(lane_pair_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_rates_active ON public.rate_card_rates(is_active);

-- 8. UPDATE ACTIVITIES TABLE TO REFERENCE CHARGE CODES
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'activities' 
        AND column_name = 'charge_code_id'
    ) THEN
        ALTER TABLE public.activities 
        ADD COLUMN charge_code_id UUID REFERENCES public.charge_codes(id);
        
        CREATE INDEX idx_activities_charge_code ON public.activities(charge_code_id);
    END IF;
END $$;

-- 9. COMMENTS FOR DOCUMENTATION
COMMENT ON TABLE public.charge_codes IS 'Master data for all freight and logistics charge codes';
COMMENT ON COLUMN public.charge_codes.charge_code IS 'Numeric charge code (e.g., 1001, 1002)';
COMMENT ON COLUMN public.charge_codes.segment IS 'ORG=Origin, PTP=Port to Port, DEST=Destination, MGMT=Management';
COMMENT ON COLUMN public.charge_codes.unit_of_measurement IS 'Unit of measurement for the charge';
COMMENT ON COLUMN public.charge_codes.category IS 'High-level charge category';
COMMENT ON COLUMN public.charge_codes.sub_category IS 'Detailed charge sub-category';

COMMENT ON TABLE public.rate_card_rates IS 'Individual rate entries linked to rate cards and charge codes';
COMMENT ON TABLE public.rate_card_lane_pairs IS 'Lane pair definitions for rate cards with door-to-door support';
