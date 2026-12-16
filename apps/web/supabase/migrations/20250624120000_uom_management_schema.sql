-- =====================================================
-- UOM (UNIT OF MEASURE) MANAGEMENT SCHEMA
-- Creates global UOM management system similar to carriers and service_types
-- Manages units of measurement for freight charges (TEU, Cbm, Kg, etc.)
-- =====================================================

-- Migration file: 20250624120000_uom_management_schema.sql

-- 1. DROP EXISTING TABLES IF THEY EXIST (clean slate approach)
DROP TABLE IF EXISTS public.container_sizes CASCADE;
DROP TABLE IF EXISTS public.units_of_measurement CASCADE;

-- 2. CREATE ENUM FOR UOM TYPES
DO $$ BEGIN
    CREATE TYPE public.uom_type AS ENUM (
        'CONTAINER',   -- TEU, FEU, Container units
        'VOLUME',      -- CBM, CFT, Cubic measurements
        'WEIGHT',      -- KG, LBS, TONS, MT
        'DIMENSION',   -- Length, Width, Height
        'PIECE',       -- PCS, UNITS, Each
        'TIME',        -- Days, Hours for demurrage/detention
        'PERCENTAGE'   -- For percentage-based charges
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 3. CREATE CONTAINER SIZES TABLE
CREATE TABLE public.container_sizes (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    size_code VARCHAR(10) NOT NULL UNIQUE, -- e.g., '20GP', '40GP', '40HC', '45HC'
    description VARCHAR(100) NOT NULL, -- e.g., '20ft General Purpose'
    length_feet INTEGER, -- Container length in feet
    width_feet INTEGER DEFAULT 8, -- Standard width
    height_feet INTEGER, -- Height in feet
    teu_factor DECIMAL(3,2) DEFAULT 1.0, -- TEU conversion factor
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

COMMENT ON TABLE public.container_sizes IS 'Global container sizes (20GP, 40GP, 40HC, etc.) - shared across all accounts';

-- 4. CREATE UNITS OF MEASUREMENT TABLE
CREATE TABLE public.units_of_measurement (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    uom_code VARCHAR(10) NOT NULL UNIQUE, -- e.g., 'TEU', 'CBM', 'KG', 'LBS', 'TONS'
    uom_name VARCHAR(50) NOT NULL, -- e.g., 'Twenty-foot Equivalent Unit'
    description TEXT, -- Detailed description
    uom_type public.uom_type NOT NULL, -- Enum type
    base_unit VARCHAR(10), -- Base unit for conversion if applicable
    conversion_factor DECIMAL(15,6) DEFAULT 1.0, -- Conversion to base unit
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

COMMENT ON TABLE public.units_of_measurement IS 'Global units of measurement (TEU, CBM, KG, etc.) - shared across all accounts';

-- 5. CREATE INDEXES
CREATE INDEX idx_container_sizes_size_code ON public.container_sizes(size_code);
CREATE INDEX idx_container_sizes_active ON public.container_sizes(is_active) WHERE is_active = true;
CREATE INDEX idx_container_sizes_teu_factor ON public.container_sizes(teu_factor);

CREATE INDEX idx_uom_code ON public.units_of_measurement(uom_code);
CREATE INDEX idx_uom_type ON public.units_of_measurement(uom_type);
CREATE INDEX idx_uom_active ON public.units_of_measurement(is_active) WHERE is_active = true;
CREATE INDEX idx_uom_base_unit ON public.units_of_measurement(base_unit);

-- 6. ENABLE ROW LEVEL SECURITY
ALTER TABLE public.container_sizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units_of_measurement ENABLE ROW LEVEL SECURITY;

-- 7. CREATE GLOBAL RLS POLICIES (similar to carriers/service_types)

-- Container Sizes Policies
CREATE POLICY "container_sizes_select_global" ON public.container_sizes
    FOR SELECT TO authenticated USING (true);

-- Use simple admin check or allow all authenticated users for now
-- Will be updated when is_super_admin function is available
CREATE POLICY "container_sizes_insert_global" ON public.container_sizes
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "container_sizes_update_global" ON public.container_sizes
    FOR UPDATE TO authenticated USING (true);

CREATE POLICY "container_sizes_delete_global" ON public.container_sizes
    FOR DELETE TO authenticated USING (true);

-- Units of Measurement Policies
CREATE POLICY "uom_select_global" ON public.units_of_measurement
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "uom_insert_global" ON public.units_of_measurement
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "uom_update_global" ON public.units_of_measurement
    FOR UPDATE TO authenticated USING (true);

CREATE POLICY "uom_delete_global" ON public.units_of_measurement
    FOR DELETE TO authenticated USING (true);

-- 8. GRANT PERMISSIONS
GRANT SELECT ON public.container_sizes TO authenticated;
GRANT SELECT ON public.units_of_measurement TO authenticated;
GRANT INSERT, UPDATE ON public.container_sizes TO authenticated;
GRANT INSERT, UPDATE ON public.units_of_measurement TO authenticated;
GRANT DELETE ON public.container_sizes TO service_role;
GRANT DELETE ON public.units_of_measurement TO service_role;

-- 9. INSERT STANDARD CONTAINER SIZES
INSERT INTO public.container_sizes (size_code, description, length_feet, height_feet, teu_factor)
VALUES 
    ('20GP', '20ft General Purpose', 20, 8, 1.0),
    ('40GP', '40ft General Purpose', 40, 8, 2.0),
    ('40HC', '40ft High Cube', 40, 9, 2.0),
    ('45HC', '45ft High Cube', 45, 9, 2.25),
    ('20RF', '20ft Refrigerated', 20, 8, 1.0),
    ('40RF', '40ft Refrigerated', 40, 8, 2.0),
    ('40RH', '40ft Refrigerated High Cube', 40, 9, 2.0),
    ('20OT', '20ft Open Top', 20, 8, 1.0),
    ('40OT', '40ft Open Top', 40, 8, 2.0),
    ('20FL', '20ft Flat Rack', 20, 8, 1.0),
    ('40FL', '40ft Flat Rack', 40, 8, 2.0);

-- 10. INSERT STANDARD UNITS OF MEASUREMENT
INSERT INTO public.units_of_measurement (uom_code, uom_name, description, uom_type, conversion_factor)
VALUES 
    -- Container Units
    ('TEU', 'Twenty-foot Equivalent Unit', 'Standard container measurement unit', 'CONTAINER', 1.0),
    ('FEU', 'Forty-foot Equivalent Unit', 'Forty-foot container unit', 'CONTAINER', 2.0),
    ('CNTR', 'Container', 'Generic container unit', 'CONTAINER', 1.0),
    
    -- Volume Units
    ('CBM', 'Cubic Meter', 'Cubic meter volume measurement', 'VOLUME', 1.0),
    ('CFT', 'Cubic Feet', 'Cubic feet volume measurement', 'VOLUME', 0.0283168),
    ('LTR', 'Liter', 'Liter volume measurement', 'VOLUME', 0.001),
    
    -- Weight Units  
    ('KG', 'Kilogram', 'Kilogram weight measurement', 'WEIGHT', 1.0),
    ('LBS', 'Pounds', 'Pounds weight measurement', 'WEIGHT', 0.453592),
    ('MT', 'Metric Ton', 'Metric ton weight measurement', 'WEIGHT', 1000.0),
    ('TON', 'Short Ton', 'US short ton weight measurement', 'WEIGHT', 907.185),
    ('LT', 'Long Ton', 'UK long ton weight measurement', 'WEIGHT', 1016.05),
    
    -- Dimension Units
    ('M', 'Meter', 'Meter length measurement', 'DIMENSION', 1.0),
    ('CM', 'Centimeter', 'Centimeter length measurement', 'DIMENSION', 0.01),
    ('FT', 'Feet', 'Feet length measurement', 'DIMENSION', 0.3048),
    ('IN', 'Inch', 'Inch length measurement', 'DIMENSION', 0.0254),
    
    -- Piece Units
    ('PCS', 'Pieces', 'Number of pieces', 'PIECE', 1.0),
    ('UNIT', 'Unit', 'Generic unit count', 'PIECE', 1.0),
    ('EA', 'Each', 'Each item count', 'PIECE', 1.0),
    ('SET', 'Set', 'Set of items', 'PIECE', 1.0),
    
    -- Time Units (for demurrage/detention)
    ('DAY', 'Day', 'Day time measurement', 'TIME', 1.0),
    ('HOUR', 'Hour', 'Hour time measurement', 'TIME', 0.0416667),
    ('WEEK', 'Week', 'Week time measurement', 'TIME', 7.0),
    
    -- Percentage
    ('PCT', 'Percentage', 'Percentage value', 'PERCENTAGE', 1.0);

-- 11. CREATE HELPER FUNCTIONS FOR UOM MANAGEMENT

-- Function to get active container sizes
CREATE OR REPLACE FUNCTION public.get_active_container_sizes()
RETURNS TABLE (
    id UUID,
    size_code VARCHAR(10),
    description VARCHAR(100),
    length_feet INTEGER,
    height_feet INTEGER,
    teu_factor DECIMAL(3,2)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        cs.id,
        cs.size_code,
        cs.description,
        cs.length_feet,
        cs.height_feet,
        cs.teu_factor
    FROM public.container_sizes cs
    WHERE cs.is_active = true
    ORDER BY cs.size_code;
END;
$$;

-- Function to get active units of measurement by type
CREATE OR REPLACE FUNCTION public.get_uom_by_type(p_uom_type public.uom_type DEFAULT NULL)
RETURNS TABLE (
    id UUID,
    uom_code VARCHAR(10),
    uom_name VARCHAR(50),
    description TEXT,
    uom_type public.uom_type,
    conversion_factor DECIMAL(15,6)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        uom.id,
        uom.uom_code,
        uom.uom_name,
        uom.description,
        uom.uom_type,
        uom.conversion_factor
    FROM public.units_of_measurement uom
    WHERE uom.is_active = true
    AND (p_uom_type IS NULL OR uom.uom_type = p_uom_type)
    ORDER BY uom.uom_type, uom.uom_code;
END;
$$;

-- Function to convert between units
CREATE OR REPLACE FUNCTION public.convert_uom_value(
    p_value DECIMAL,
    p_from_uom_code VARCHAR(10),
    p_to_uom_code VARCHAR(10)
)
RETURNS DECIMAL
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    from_factor DECIMAL(15,6);
    to_factor DECIMAL(15,6);
    base_value DECIMAL;
BEGIN
    -- Get conversion factors
    SELECT conversion_factor INTO from_factor 
    FROM public.units_of_measurement 
    WHERE uom_code = p_from_uom_code AND is_active = true;
    
    SELECT conversion_factor INTO to_factor 
    FROM public.units_of_measurement 
    WHERE uom_code = p_to_uom_code AND is_active = true;
    
    -- Check if both UOMs exist
    IF from_factor IS NULL OR to_factor IS NULL THEN
        RAISE EXCEPTION 'One or both UOM codes not found or inactive: % -> %', p_from_uom_code, p_to_uom_code;
    END IF;
    
    -- Convert: value * from_factor / to_factor
    base_value := p_value * from_factor;
    RETURN base_value / to_factor;
END;
$$;

-- Grant execute permissions on functions
GRANT EXECUTE ON FUNCTION public.get_active_container_sizes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_uom_by_type(public.uom_type) TO authenticated;
GRANT EXECUTE ON FUNCTION public.convert_uom_value(DECIMAL, VARCHAR(10), VARCHAR(10)) TO authenticated;

-- 12. ADD COMMENTS FOR DOCUMENTATION
COMMENT ON FUNCTION public.get_active_container_sizes() IS 'Returns all active container sizes for dropdown selection';
COMMENT ON FUNCTION public.get_uom_by_type(public.uom_type) IS 'Returns units of measurement by type (CONTAINER, VOLUME, WEIGHT, etc.)';
COMMENT ON FUNCTION public.convert_uom_value(DECIMAL, VARCHAR(10), VARCHAR(10)) IS 'Converts values between different units of measurement';

-- Migration completed
SELECT 'UOM Management Schema migration completed successfully!' as result;