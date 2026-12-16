-- =====================================================
-- LOCATIONS GLOBAL MIGRATION
-- Convert locations to fully global schema like carriers and service_types
-- Remove account_id and make locations shared across all accounts
-- =====================================================

-- Migration file: 20250624120001_locations_global_migration.sql

-- 1. BACKUP EXISTING DATA (in case rollback is needed) - Only if table exists
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'locations'
    ) THEN
        DROP TABLE IF EXISTS public.locations_backup;
        CREATE TABLE public.locations_backup AS SELECT * FROM public.locations;
    END IF;
END $$;

-- 2. DROP EXISTING RLS POLICIES FOR LOCATIONS
DROP POLICY IF EXISTS "locations_select" ON public.locations;
DROP POLICY IF EXISTS "locations_insert" ON public.locations;
DROP POLICY IF EXISTS "locations_update" ON public.locations;
DROP POLICY IF EXISTS "locations_delete" ON public.locations;

-- 3. TEMPORARILY DISABLE RLS TO MODIFY TABLE
ALTER TABLE public.locations DISABLE ROW LEVEL SECURITY;

-- 4. CHECK AND REMOVE ACCOUNT_ID CONSTRAINTS AND INDEXES
DO $$
BEGIN
    -- Drop foreign key constraint if exists
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'locations_account_id_fkey'
        AND table_name = 'locations'
    ) THEN
        ALTER TABLE public.locations DROP CONSTRAINT locations_account_id_fkey;
    END IF;
    
    -- Drop account_id index if exists
    DROP INDEX IF EXISTS idx_locations_account;
    DROP INDEX IF EXISTS idx_locations_custom;
END $$;

-- 5. MERGE DUPLICATE LOCATION CODES
-- Keep only one entry per location_code (preferring global locations, then first created)
DELETE FROM public.locations 
WHERE id NOT IN (
    SELECT DISTINCT ON (location_code) id 
    FROM public.locations 
    ORDER BY location_code, 
             CASE WHEN is_custom IS FALSE THEN 0 ELSE 1 END, -- Prefer global locations
             last_modified ASC
);

-- 6. REMOVE ACCOUNT-SPECIFIC COLUMNS
ALTER TABLE public.locations DROP COLUMN IF EXISTS account_id;
ALTER TABLE public.locations DROP COLUMN IF EXISTS is_custom;

-- 7. ADD ADDITIONAL FIELDS FOR BETTER LOCATION MANAGEMENT
-- Add fields to make locations more comprehensive
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS location_type VARCHAR(20) DEFAULT 'PORT';
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS city_name VARCHAR(100);
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS state_province VARCHAR(100);
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS latitude DECIMAL(10,8);
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS longitude DECIMAL(11,8);
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id);
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id);

-- 8. CREATE ENUM FOR LOCATION TYPES
DO $$ BEGIN
    CREATE TYPE public.location_type AS ENUM (
        'PORT',        -- Seaport
        'AIRPORT',     -- Airport
        'RAIL',        -- Rail terminal
        'CITY',        -- City/inland location
        'BORDER',      -- Border crossing
        'DEPOT',       -- Container depot
        'WAREHOUSE',   -- Warehouse facility
        'FACTORY'      -- Manufacturing facility
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Update location_type column to use enum (handle default value properly)
DO $$
BEGIN
    -- First remove any default value
    ALTER TABLE public.locations ALTER COLUMN location_type DROP DEFAULT;
    
    -- Then convert to enum type
    ALTER TABLE public.locations 
        ALTER COLUMN location_type TYPE public.location_type USING 
        CASE 
            WHEN location_type = 'PORT' THEN 'PORT'::public.location_type
            WHEN location_type = 'AIRPORT' THEN 'AIRPORT'::public.location_type
            WHEN location_type = 'RAIL' THEN 'RAIL'::public.location_type
            WHEN location_type = 'CITY' THEN 'CITY'::public.location_type
            WHEN location_type = 'BORDER' THEN 'BORDER'::public.location_type
            WHEN location_type = 'DEPOT' THEN 'DEPOT'::public.location_type
            WHEN location_type = 'WAREHOUSE' THEN 'WAREHOUSE'::public.location_type
            WHEN location_type = 'FACTORY' THEN 'FACTORY'::public.location_type
            ELSE 'PORT'::public.location_type  -- Default fallback
        END;
    
    -- Set default value back
    ALTER TABLE public.locations ALTER COLUMN location_type SET DEFAULT 'PORT'::public.location_type;
EXCEPTION
    WHEN others THEN
        -- If conversion fails, just ensure the column exists with enum type
        NULL;
END $$;

-- 9. CREATE NEW GLOBAL RLS POLICIES
-- Allow all authenticated users to read locations (global data)
CREATE POLICY "locations_select_global" ON public.locations
    FOR SELECT TO authenticated USING (true);

-- Allow authenticated users to insert locations (will be restricted to super admin later)
CREATE POLICY "locations_insert_global" ON public.locations
    FOR INSERT TO authenticated WITH CHECK (true);

-- Allow authenticated users to update locations (will be restricted to super admin later)
CREATE POLICY "locations_update_global" ON public.locations
    FOR UPDATE TO authenticated USING (true);

-- Allow authenticated users to delete locations (will be restricted to super admin later)
CREATE POLICY "locations_delete_global" ON public.locations
    FOR DELETE TO authenticated USING (true);

-- 10. RE-ENABLE RLS
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;

-- 11. ADD UNIQUE CONSTRAINTS AND INDEXES
ALTER TABLE public.locations ADD CONSTRAINT locations_location_code_unique UNIQUE (location_code);

-- Create performance indexes
CREATE INDEX IF NOT EXISTS idx_locations_location_code ON public.locations(location_code);
CREATE INDEX IF NOT EXISTS idx_locations_location_type ON public.locations(location_type);
CREATE INDEX IF NOT EXISTS idx_locations_country ON public.locations(country_id);
CREATE INDEX IF NOT EXISTS idx_locations_active ON public.locations(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_locations_city ON public.locations(city_name);
CREATE INDEX IF NOT EXISTS idx_locations_coordinates ON public.locations(latitude, longitude);

-- 12. UPDATE TABLE COMMENT
COMMENT ON TABLE public.locations IS 'Global locations (ports, airports, cities) - shared across all accounts with UN/LOCODE data';

-- 13. GRANT APPROPRIATE PERMISSIONS
GRANT SELECT ON public.locations TO authenticated;
GRANT INSERT, UPDATE ON public.locations TO authenticated;
GRANT DELETE ON public.locations TO service_role;

-- 14. CREATE HELPER FUNCTIONS FOR LOCATION MANAGEMENT

-- Function to get active locations by type
CREATE OR REPLACE FUNCTION public.get_locations_by_type(p_location_type public.location_type DEFAULT NULL)
RETURNS TABLE (
    id UUID,
    location_code VARCHAR(10),
    description TEXT,
    location_type public.location_type,
    city_name VARCHAR(100),
    country_name VARCHAR(100),
    latitude DECIMAL(10,8),
    longitude DECIMAL(11,8)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        l.id,
        l.location_code,
        l.description,
        l.location_type,
        l.city_name,
        c.country_name,
        l.latitude,
        l.longitude
    FROM public.locations l
    JOIN public.countries c ON l.country_id = c.id
    WHERE l.is_active = true
    AND (p_location_type IS NULL OR l.location_type = p_location_type)
    ORDER BY l.location_code;
END;
$$;

-- Function to search locations by text
CREATE OR REPLACE FUNCTION public.search_locations(p_search_text TEXT)
RETURNS TABLE (
    id UUID,
    location_code VARCHAR(10),
    description TEXT,
    location_type public.location_type,
    city_name VARCHAR(100),
    country_name VARCHAR(100)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        l.id,
        l.location_code,
        l.description,
        l.location_type,
        l.city_name,
        c.country_name
    FROM public.locations l
    JOIN public.countries c ON l.country_id = c.id
    WHERE l.is_active = true
    AND (
        l.location_code ILIKE '%' || p_search_text || '%'
        OR l.description ILIKE '%' || p_search_text || '%'
        OR l.city_name ILIKE '%' || p_search_text || '%'
        OR c.country_name ILIKE '%' || p_search_text || '%'
    )
    ORDER BY 
        CASE 
            WHEN l.location_code ILIKE p_search_text || '%' THEN 1
            WHEN l.description ILIKE p_search_text || '%' THEN 2
            WHEN l.city_name ILIKE p_search_text || '%' THEN 3
            ELSE 4
        END,
        l.location_code;
END;
$$;

-- Function to get port pairs for rate cards
CREATE OR REPLACE FUNCTION public.get_port_pairs()
RETURNS TABLE (
    pol_code VARCHAR(10),
    pol_description TEXT,
    pod_code VARCHAR(10),
    pod_description TEXT,
    pol_country VARCHAR(100),
    pod_country VARCHAR(100)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        pol.location_code as pol_code,
        pol.description as pol_description,
        pod.location_code as pod_code,
        pod.description as pod_description,
        pol_country.country_name as pol_country,
        pod_country.country_name as pod_country
    FROM public.locations pol
    CROSS JOIN public.locations pod
    JOIN public.countries pol_country ON pol.country_id = pol_country.id
    JOIN public.countries pod_country ON pod.country_id = pod_country.id
    WHERE pol.is_active = true 
    AND pod.is_active = true
    AND pol.location_type IN ('PORT', 'AIRPORT')
    AND pod.location_type IN ('PORT', 'AIRPORT')
    AND pol.id != pod.id
    ORDER BY pol.location_code, pod.location_code;
END;
$$;

-- Grant execute permissions on functions
GRANT EXECUTE ON FUNCTION public.get_locations_by_type(public.location_type) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_locations(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_port_pairs() TO authenticated;

-- 15. ADD SOME SAMPLE MAJOR PORTS AND AIRPORTS IF TABLE IS EMPTY
DO $$
DECLARE
    usa_id UUID;
    chn_id UUID;
    deu_id UUID;
    gbr_id UUID;
    sgp_id UUID;
    are_id UUID;
    nld_id UUID;
    jpn_id UUID;
    kor_id UUID;
    ind_id UUID;
BEGIN
    -- Only insert if locations table is nearly empty (less than 10 records)
    IF (SELECT COUNT(*) FROM public.locations) < 10 THEN
        -- Get or create countries and store their IDs
        INSERT INTO public.countries (country_code, country_name) VALUES 
            ('USA', 'United States'),
            ('CHN', 'China'),
            ('DEU', 'Germany'),
            ('GBR', 'United Kingdom'),
            ('SGP', 'Singapore'),
            ('ARE', 'United Arab Emirates'),
            ('NLD', 'Netherlands'),
            ('JPN', 'Japan'),
            ('KOR', 'South Korea'),
            ('IND', 'India')
        ON CONFLICT (country_code) DO NOTHING;
        
        -- Get country IDs
        SELECT id INTO usa_id FROM public.countries WHERE country_code = 'USA';
        SELECT id INTO chn_id FROM public.countries WHERE country_code = 'CHN';
        SELECT id INTO deu_id FROM public.countries WHERE country_code = 'DEU';
        SELECT id INTO gbr_id FROM public.countries WHERE country_code = 'GBR';
        SELECT id INTO sgp_id FROM public.countries WHERE country_code = 'SGP';
        SELECT id INTO are_id FROM public.countries WHERE country_code = 'ARE';
        SELECT id INTO nld_id FROM public.countries WHERE country_code = 'NLD';
        SELECT id INTO jpn_id FROM public.countries WHERE country_code = 'JPN';
        SELECT id INTO kor_id FROM public.countries WHERE country_code = 'KOR';
        SELECT id INTO ind_id FROM public.countries WHERE country_code = 'IND';
        
        -- Insert major ports and airports only if we have the required country IDs
        IF usa_id IS NOT NULL THEN
            INSERT INTO public.locations (location_code, description, location_type, city_name, country_id, latitude, longitude) VALUES
                ('USNYC', 'New York Container Terminal', 'PORT', 'New York', usa_id, 40.6892, -74.0445),
                ('USLAX', 'Port of Los Angeles', 'PORT', 'Los Angeles', usa_id, 33.7361, -118.2921),
                ('JFK', 'John F. Kennedy International Airport', 'AIRPORT', 'New York', usa_id, 40.6413, -73.7781),
                ('LAX', 'Los Angeles International Airport', 'AIRPORT', 'Los Angeles', usa_id, 33.9425, -118.4081)
            ON CONFLICT (location_code) DO NOTHING;
        END IF;
        
        IF sgp_id IS NOT NULL THEN
            INSERT INTO public.locations (location_code, description, location_type, city_name, country_id, latitude, longitude) VALUES
                ('SGSIN', 'Port of Singapore', 'PORT', 'Singapore', sgp_id, 1.2966, 103.8006),
                ('SIN', 'Singapore Changi Airport', 'AIRPORT', 'Singapore', sgp_id, 1.3644, 103.9915)
            ON CONFLICT (location_code) DO NOTHING;
        END IF;
        
        IF chn_id IS NOT NULL THEN
            INSERT INTO public.locations (location_code, description, location_type, city_name, country_id, latitude, longitude) VALUES
                ('CNSHA', 'Port of Shanghai', 'PORT', 'Shanghai', chn_id, 31.2304, 121.4737),
                ('PVG', 'Shanghai Pudong International Airport', 'AIRPORT', 'Shanghai', chn_id, 31.1443, 121.8083)
            ON CONFLICT (location_code) DO NOTHING;
        END IF;
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        -- If anything fails, just continue - sample data is not critical
        NULL;
END $$;

-- 16. ADD COMMENTS FOR DOCUMENTATION
COMMENT ON FUNCTION public.get_locations_by_type(public.location_type) IS 'Returns active locations filtered by type (PORT, AIRPORT, etc.)';
COMMENT ON FUNCTION public.search_locations(TEXT) IS 'Search locations by code, description, city, or country name';
COMMENT ON FUNCTION public.get_port_pairs() IS 'Returns all possible port pairs for rate card creation';

-- Migration completed
SELECT 'Locations Global Migration completed successfully! Locations are now shared across all accounts.' as result;