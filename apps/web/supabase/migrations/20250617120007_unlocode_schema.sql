-- =====================================================
-- UN/LOCODE LOCATIONS SCHEMA MIGRATION
-- =====================================================

-- 1. UN/LOCODE COUNTRIES TABLE
-- Extend or replace existing countries with UN/LOCODE structure
CREATE TABLE IF NOT EXISTS public.unlocode_countries (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    country_code_2 CHAR(2) NOT NULL UNIQUE, -- ISO 2-letter code (AU, US, CN)
    country_code_3 CHAR(3), -- ISO 3-letter code (AUS, USA, CHN) 
    country_name VARCHAR(255) NOT NULL,
    continent_code VARCHAR(2), -- AS, NA, EU, AF, SA, OC, AN
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. UN/LOCODE LOCATIONS TABLE
CREATE TABLE IF NOT EXISTS public.unlocode_locations (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    country_code CHAR(2) NOT NULL REFERENCES unlocode_countries(country_code_2),
    location_code CHAR(3) NOT NULL, -- 3-letter location code (MEL, NYC, SHA)
    unlocode CHAR(5) NOT NULL UNIQUE, -- Full UN/LOCODE (AUMEL, USNYC, CNSHA)
    location_name VARCHAR(255) NOT NULL,
    location_name_wo_diacritics VARCHAR(255), -- Name without special characters
    subdivision VARCHAR(10), -- State/Province code
    function_codes VARCHAR(10), -- Port functions (1=Port, 2=Rail, 3=Road, etc.)
    status CHAR(2), -- Status codes (AA=Approved, AC=Approved with Change, etc.)
    date_added DATE,
    date_updated DATE,
    is_port BOOLEAN DEFAULT false,
    is_airport BOOLEAN DEFAULT false,
    is_rail_terminal BOOLEAN DEFAULT false,
    is_road_terminal BOOLEAN DEFAULT false,
    latitude DECIMAL(10, 7),
    longitude DECIMAL(10, 7),
    time_zone VARCHAR(50),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT unlocode_format CHECK (unlocode = country_code || location_code),
    CONSTRAINT unique_country_location UNIQUE (country_code, location_code)
);

-- 3. LOCATION ALIASES TABLE
-- Handle alternative names and codes for locations
CREATE TABLE IF NOT EXISTS public.location_aliases (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    location_id UUID NOT NULL REFERENCES unlocode_locations(id) ON DELETE CASCADE,
    alias_type VARCHAR(50) NOT NULL, -- 'COMMON_NAME', 'IATA_CODE', 'ICAO_CODE', 'LOCAL_NAME'
    alias_value VARCHAR(255) NOT NULL,
    is_primary BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(location_id, alias_type, alias_value)
);

-- 4. CREATE INDEXES FOR PERFORMANCE
CREATE INDEX IF NOT EXISTS idx_unlocode_countries_code_2 ON public.unlocode_countries(country_code_2);
CREATE INDEX IF NOT EXISTS idx_unlocode_countries_code_3 ON public.unlocode_countries(country_code_3);
CREATE INDEX IF NOT EXISTS idx_unlocode_countries_active ON public.unlocode_countries(is_active);

CREATE INDEX IF NOT EXISTS idx_unlocode_locations_country ON public.unlocode_locations(country_code);
CREATE INDEX IF NOT EXISTS idx_unlocode_locations_unlocode ON public.unlocode_locations(unlocode);
CREATE INDEX IF NOT EXISTS idx_unlocode_locations_name ON public.unlocode_locations(location_name);
CREATE INDEX IF NOT EXISTS idx_unlocode_locations_functions ON public.unlocode_locations(function_codes);
CREATE INDEX IF NOT EXISTS idx_unlocode_locations_port ON public.unlocode_locations(is_port);
CREATE INDEX IF NOT EXISTS idx_unlocode_locations_airport ON public.unlocode_locations(is_airport);
CREATE INDEX IF NOT EXISTS idx_unlocode_locations_active ON public.unlocode_locations(is_active);

CREATE INDEX IF NOT EXISTS idx_location_aliases_location ON public.location_aliases(location_id);
CREATE INDEX IF NOT EXISTS idx_location_aliases_type ON public.location_aliases(alias_type);
CREATE INDEX IF NOT EXISTS idx_location_aliases_value ON public.location_aliases(alias_value);

-- 5. UPDATE EXISTING TABLES TO REFERENCE UN/LOCODE LOCATIONS
-- Update city_location table to reference unlocode_locations if needed
DO $$ 
BEGIN
    -- Add unlocode_location_id to existing location-related tables
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'city_location') THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_name = 'city_location' 
            AND column_name = 'unlocode_location_id'
        ) THEN
            ALTER TABLE public.city_location 
            ADD COLUMN unlocode_location_id UUID REFERENCES public.unlocode_locations(id);
            
            CREATE INDEX idx_city_location_unlocode ON public.city_location(unlocode_location_id);
        END IF;
    END IF;
    
    -- Add origin/destination location references to rate cards
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_card_lane_pairs' 
        AND column_name = 'origin_unlocode_id'
    ) THEN
        ALTER TABLE public.rate_card_lane_pairs 
        ADD COLUMN origin_unlocode_id UUID REFERENCES public.unlocode_locations(id),
        ADD COLUMN destination_unlocode_id UUID REFERENCES public.unlocode_locations(id);
        
        CREATE INDEX idx_rate_card_lane_pairs_origin_unlocode ON public.rate_card_lane_pairs(origin_unlocode_id);
        CREATE INDEX idx_rate_card_lane_pairs_dest_unlocode ON public.rate_card_lane_pairs(destination_unlocode_id);
    END IF;
END $$;

-- 6. CREATE HELPER FUNCTIONS
CREATE OR REPLACE FUNCTION public.parse_unlocode(locode TEXT)
RETURNS TABLE(country_code CHAR(2), location_code CHAR(3)) 
LANGUAGE plpgsql
AS $$
BEGIN
    IF LENGTH(locode) = 5 THEN
        country_code := UPPER(SUBSTRING(locode FROM 1 FOR 2));
        location_code := UPPER(SUBSTRING(locode FROM 3 FOR 3));
        RETURN NEXT;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.build_unlocode(country CHAR(2), location CHAR(3))
RETURNS CHAR(5)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN UPPER(country) || UPPER(location);
END;
$$;

-- 7. COMMENTS FOR DOCUMENTATION
COMMENT ON TABLE public.unlocode_countries IS 'UN/LOCODE country codes and names';
COMMENT ON TABLE public.unlocode_locations IS 'UN/LOCODE location codes following UN/EDIFACT standard';
COMMENT ON TABLE public.location_aliases IS 'Alternative names and codes for locations';

COMMENT ON COLUMN public.unlocode_locations.unlocode IS 'Full 5-character UN/LOCODE (e.g., AUMEL, USNYC)';
COMMENT ON COLUMN public.unlocode_locations.function_codes IS 'Port function codes: 1=Port, 2=Rail, 3=Road, 4=Airport, 5=Postal, 6=Multimodal, 7=Fixed transport';
COMMENT ON COLUMN public.unlocode_locations.status IS 'Status: AA=Approved, AC=Approved with Change, AF=Approved to be Added, AI=Approved with Incorrect Data, etc.';
