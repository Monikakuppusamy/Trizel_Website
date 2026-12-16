-- =====================================================
-- UNLOCODE COUNTRY CODES AND IMPORT MIGRATION
-- Updates countries to use 2-letter ISO codes and adds UNLOCODE import functionality
-- =====================================================

-- 1. HANDLE DUPLICATE COUNTRIES AND UPDATE TO 2-LETTER ISO CODES
-- First, handle potential duplicates where multiple 3-letter codes map to the same 2-letter code

-- For Germany: if both GER and DEU exist, move all locations to GER, then delete DEU
UPDATE public.locations 
SET country_id = (SELECT id FROM public.countries WHERE country_code = 'GER' LIMIT 1)
WHERE country_id IN (SELECT id FROM public.countries WHERE country_code = 'DEU')
AND EXISTS (SELECT 1 FROM public.countries WHERE country_code = 'GER');

DELETE FROM public.locations 
WHERE country_id IN (SELECT id FROM public.countries WHERE country_code = 'DEU')
AND NOT EXISTS (SELECT 1 FROM public.countries WHERE country_code = 'GER');

DELETE FROM public.countries 
WHERE country_code = 'DEU' 
AND EXISTS (SELECT 1 FROM public.countries WHERE country_code = 'GER');

-- If DE already exists, delete GER/DEU and their locations
DELETE FROM public.locations 
WHERE country_id IN (
    SELECT id FROM public.countries 
    WHERE country_code IN ('GER', 'DEU')
)
AND EXISTS (SELECT 1 FROM public.countries WHERE country_code = 'DE');

DELETE FROM public.countries 
WHERE country_code IN ('GER', 'DEU') 
AND EXISTS (SELECT 1 FROM public.countries WHERE country_code = 'DE');

-- Now update the remaining 3-letter codes to 2-letter codes
UPDATE public.countries SET country_code = 'US' WHERE country_code = 'USA';
UPDATE public.countries SET country_code = 'CN' WHERE country_code = 'CHN';
UPDATE public.countries SET country_code = 'DE' WHERE country_code = 'GER';  -- Only GER should remain at this point
UPDATE public.countries SET country_code = 'DE' WHERE country_code = 'DEU'; -- In case only DEU exists
UPDATE public.countries SET country_code = 'GB' WHERE country_code = 'GBR';
UPDATE public.countries SET country_code = 'JP' WHERE country_code = 'JPN';
UPDATE public.countries SET country_code = 'KR' WHERE country_code = 'KOR';
UPDATE public.countries SET country_code = 'SG' WHERE country_code = 'SGP';
UPDATE public.countries SET country_code = 'AE' WHERE country_code = 'ARE';
UPDATE public.countries SET country_code = 'NL' WHERE country_code = 'NLD';
UPDATE public.countries SET country_code = 'IN' WHERE country_code = 'IND';
UPDATE public.countries SET country_code = 'FR' WHERE country_code = 'FRA';
UPDATE public.countries SET country_code = 'IT' WHERE country_code = 'ITA';
UPDATE public.countries SET country_code = 'ES' WHERE country_code = 'ESP';
UPDATE public.countries SET country_code = 'CA' WHERE country_code = 'CAN';
UPDATE public.countries SET country_code = 'AU' WHERE country_code = 'AUS';
UPDATE public.countries SET country_code = 'BR' WHERE country_code = 'BRA';
UPDATE public.countries SET country_code = 'MX' WHERE country_code = 'MEX';
UPDATE public.countries SET country_code = 'BE' WHERE country_code = 'BEL';
UPDATE public.countries SET country_code = 'TH' WHERE country_code = 'THA';
UPDATE public.countries SET country_code = 'MY' WHERE country_code = 'MYS';
UPDATE public.countries SET country_code = 'VN' WHERE country_code = 'VNM';
UPDATE public.countries SET country_code = 'ID' WHERE country_code = 'IDN';
UPDATE public.countries SET country_code = 'PH' WHERE country_code = 'PHL';
UPDATE public.countries SET country_code = 'SA' WHERE country_code = 'SAU';
UPDATE public.countries SET country_code = 'QA' WHERE country_code = 'QAT';
UPDATE public.countries SET country_code = 'KW' WHERE country_code = 'KWT';
UPDATE public.countries SET country_code = 'OM' WHERE country_code = 'OMN';
UPDATE public.countries SET country_code = 'EG' WHERE country_code = 'EGY';
UPDATE public.countries SET country_code = 'ZA' WHERE country_code = 'ZAF';
UPDATE public.countries SET country_code = 'NG' WHERE country_code = 'NGA';
UPDATE public.countries SET country_code = 'KE' WHERE country_code = 'KEN';
UPDATE public.countries SET country_code = 'MA' WHERE country_code = 'MAR';
UPDATE public.countries SET country_code = 'TN' WHERE country_code = 'TUN';
UPDATE public.countries SET country_code = 'DZ' WHERE country_code = 'DZA';
UPDATE public.countries SET country_code = 'LY' WHERE country_code = 'LBY';
UPDATE public.countries SET country_code = 'ET' WHERE country_code = 'ETH';
UPDATE public.countries SET country_code = 'TZ' WHERE country_code = 'TZA';
UPDATE public.countries SET country_code = 'UG' WHERE country_code = 'UGA';
UPDATE public.countries SET country_code = 'RW' WHERE country_code = 'RWA';
UPDATE public.countries SET country_code = 'MW' WHERE country_code = 'MWI';
UPDATE public.countries SET country_code = 'ZM' WHERE country_code = 'ZMB';
UPDATE public.countries SET country_code = 'ZW' WHERE country_code = 'ZWE';
UPDATE public.countries SET country_code = 'BW' WHERE country_code = 'BWA';
UPDATE public.countries SET country_code = 'MZ' WHERE country_code = 'MOZ';
UPDATE public.countries SET country_code = 'NA' WHERE country_code = 'NAM';
UPDATE public.countries SET country_code = 'AO' WHERE country_code = 'AGO';
UPDATE public.countries SET country_code = 'GH' WHERE country_code = 'GHA';
UPDATE public.countries SET country_code = 'CI' WHERE country_code = 'CIV';
UPDATE public.countries SET country_code = 'SN' WHERE country_code = 'SEN';
UPDATE public.countries SET country_code = 'CM' WHERE country_code = 'CMR';
UPDATE public.countries SET country_code = 'GA' WHERE country_code = 'GAB';
UPDATE public.countries SET country_code = 'CG' WHERE country_code = 'COG';
UPDATE public.countries SET country_code = 'CD' WHERE country_code = 'COD';
UPDATE public.countries SET country_code = 'SD' WHERE country_code = 'SDN';
UPDATE public.countries SET country_code = 'LR' WHERE country_code = 'LBR';
UPDATE public.countries SET country_code = 'SL' WHERE country_code = 'SLE';
UPDATE public.countries SET country_code = 'GN' WHERE country_code = 'GIN';
UPDATE public.countries SET country_code = 'ML' WHERE country_code = 'MLI';
UPDATE public.countries SET country_code = 'BF' WHERE country_code = 'BFA';
UPDATE public.countries SET country_code = 'NE' WHERE country_code = 'NER';
UPDATE public.countries SET country_code = 'TD' WHERE country_code = 'TCD';
UPDATE public.countries SET country_code = 'MR' WHERE country_code = 'MRT';
UPDATE public.countries SET country_code = 'GM' WHERE country_code = 'GMB';
UPDATE public.countries SET country_code = 'GW' WHERE country_code = 'GNB';
UPDATE public.countries SET country_code = 'GQ' WHERE country_code = 'GNQ';
UPDATE public.countries SET country_code = 'ST' WHERE country_code = 'STP';
UPDATE public.countries SET country_code = 'CV' WHERE country_code = 'CPV';
UPDATE public.countries SET country_code = 'MG' WHERE country_code = 'MDG';
UPDATE public.countries SET country_code = 'MU' WHERE country_code = 'MUS';
UPDATE public.countries SET country_code = 'SC' WHERE country_code = 'SYC';
UPDATE public.countries SET country_code = 'KM' WHERE country_code = 'COM';
UPDATE public.countries SET country_code = 'RE' WHERE country_code = 'REU';
UPDATE public.countries SET country_code = 'YT' WHERE country_code = 'MYT';
UPDATE public.countries SET country_code = 'SO' WHERE country_code = 'SOM';
UPDATE public.countries SET country_code = 'DJ' WHERE country_code = 'DJI';
UPDATE public.countries SET country_code = 'ER' WHERE country_code = 'ERI';
UPDATE public.countries SET country_code = 'SS' WHERE country_code = 'SSD';
UPDATE public.countries SET country_code = 'CF' WHERE country_code = 'CAF';
UPDATE public.countries SET country_code = 'BI' WHERE country_code = 'BDI';
UPDATE public.countries SET country_code = 'LS' WHERE country_code = 'LSO';
UPDATE public.countries SET country_code = 'SZ' WHERE country_code = 'SWZ';
UPDATE public.countries SET country_code = 'BJ' WHERE country_code = 'BEN';
UPDATE public.countries SET country_code = 'TG' WHERE country_code = 'TGO';

-- 2. HANDLE ANY REMAINING 3-LETTER CODES
-- Delete locations that reference countries we couldn't map
DELETE FROM public.locations 
WHERE country_id IN (
    SELECT id FROM public.countries 
    WHERE LENGTH(country_code) > 2
);

-- Delete any remaining countries with 3-letter codes that we couldn't map
DELETE FROM public.countries WHERE LENGTH(country_code) > 2;

-- 3. ALTER COUNTRY_CODE COLUMN TO 2 CHARACTERS
ALTER TABLE public.countries 
ALTER COLUMN country_code TYPE CHAR(2);

-- 4. UPDATE EXISTING LOCATION CODES TO MATCH NEW COUNTRY CODES
-- Fix location codes that have the old 3-letter country prefix
UPDATE public.locations 
SET location_code = 'US' || SUBSTRING(location_code FROM 4)
WHERE location_code LIKE 'USA%';

UPDATE public.locations 
SET location_code = 'CN' || SUBSTRING(location_code FROM 4)
WHERE location_code LIKE 'CHN%';

UPDATE public.locations 
SET location_code = 'DE' || SUBSTRING(location_code FROM 4)
WHERE location_code LIKE 'GER%' OR location_code LIKE 'DEU%';

UPDATE public.locations 
SET location_code = 'GB' || SUBSTRING(location_code FROM 4)
WHERE location_code LIKE 'GBR%';

UPDATE public.locations 
SET location_code = 'JP' || SUBSTRING(location_code FROM 4)
WHERE location_code LIKE 'JPN%';

-- 5. CREATE FUNCTION TO PARSE UNLOCODE COORDINATES
CREATE OR REPLACE FUNCTION public.parse_unlocode_coordinates(coord_string TEXT)
RETURNS TABLE(latitude DECIMAL(10,7), longitude DECIMAL(11,7))
LANGUAGE plpgsql
AS $$
DECLARE
    parts TEXT[];
    lat_str TEXT;
    lon_str TEXT;
    lat_deg INTEGER;
    lat_min INTEGER;
    lat_dir CHAR(1);
    lon_deg INTEGER;
    lon_min INTEGER;
    lon_dir CHAR(1);
    lat DECIMAL(10,7);
    lon DECIMAL(11,7);
BEGIN
    -- Handle null or empty coordinates
    IF coord_string IS NULL OR coord_string = '' THEN
        RETURN QUERY SELECT NULL::DECIMAL(10,7), NULL::DECIMAL(11,7);
        RETURN;
    END IF;
    
    -- Split coordinates (format: "DDMMN DDDMME" or "DDMMS DDDMMW")
    parts := string_to_array(trim(coord_string), ' ');
    
    IF array_length(parts, 1) != 2 THEN
        RETURN QUERY SELECT NULL::DECIMAL(10,7), NULL::DECIMAL(11,7);
        RETURN;
    END IF;
    
    lat_str := parts[1];
    lon_str := parts[2];
    
    -- Parse latitude (DDMMN format)
    IF length(lat_str) >= 5 THEN
        lat_deg := CAST(substring(lat_str FROM 1 FOR 2) AS INTEGER);
        lat_min := CAST(substring(lat_str FROM 3 FOR 2) AS INTEGER);
        lat_dir := substring(lat_str FROM 5 FOR 1);
        
        lat := lat_deg + (lat_min::DECIMAL / 60);
        IF lat_dir IN ('S', 's') THEN
            lat := -lat;
        END IF;
    END IF;
    
    -- Parse longitude (DDDMME format)
    IF length(lon_str) >= 6 THEN
        lon_deg := CAST(substring(lon_str FROM 1 FOR 3) AS INTEGER);
        lon_min := CAST(substring(lon_str FROM 4 FOR 2) AS INTEGER);
        lon_dir := substring(lon_str FROM 6 FOR 1);
        
        lon := lon_deg + (lon_min::DECIMAL / 60);
        IF lon_dir IN ('W', 'w') THEN
            lon := -lon;
        END IF;
    END IF;
    
    RETURN QUERY SELECT lat, lon;
END;
$$;

-- 6. CREATE FUNCTION TO DETERMINE LOCATION TYPE FROM FUNCTION CODES
CREATE OR REPLACE FUNCTION public.get_location_type_from_function_codes(function_codes TEXT)
RETURNS public.location_type
LANGUAGE plpgsql
AS $$
BEGIN
    -- Function code positions:
    -- 1: Port
    -- 2: Rail terminal
    -- 3: Road terminal
    -- 4: Airport
    -- 5: Postal exchange
    -- 6: ICD/Multimodal
    -- 7: Fixed transport
    -- 8: Border crossing
    
    IF function_codes IS NULL OR function_codes = '' THEN
        RETURN 'CITY'::public.location_type;
    END IF;
    
    -- Check in priority order
    IF substring(function_codes, 1, 1) IN ('1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'A', 'B') THEN
        RETURN 'PORT'::public.location_type;
    ELSIF substring(function_codes, 4, 1) IN ('1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'A', 'B') THEN
        RETURN 'AIRPORT'::public.location_type;
    ELSIF substring(function_codes, 2, 1) IN ('1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'A', 'B') THEN
        RETURN 'RAIL'::public.location_type;
    ELSIF substring(function_codes, 8, 1) = 'B' THEN
        RETURN 'BORDER'::public.location_type;
    ELSIF substring(function_codes, 3, 1) IN ('1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'A', 'B') THEN
        RETURN 'CITY'::public.location_type;
    ELSE
        RETURN 'CITY'::public.location_type;
    END IF;
END;
$$;

-- 7. CREATE MAIN IMPORT FUNCTION FOR UNLOCODE CSV
CREATE OR REPLACE FUNCTION public.import_unlocode_csv(csv_data TEXT)
RETURNS TABLE(
    imported_countries INTEGER,
    imported_locations INTEGER,
    updated_locations INTEGER,
    errors TEXT[]
)
LANGUAGE plpgsql
AS $$
DECLARE
    csv_line TEXT;
    cols TEXT[];
    country_code CHAR(2);
    location_code CHAR(3);
    full_location_code VARCHAR(10);
    location_name TEXT;
    location_name_clean TEXT;
    subdivision TEXT;
    function_codes TEXT;
    status_code CHAR(2);
    coord_string TEXT;
    coords RECORD;
    loc_type public.location_type;
    country_id_val UUID;
    countries_count INTEGER := 0;
    locations_inserted INTEGER := 0;
    locations_updated INTEGER := 0;
    error_messages TEXT[] := '{}';
    line_number INTEGER := 0;
BEGIN
    -- Process each line of CSV
    FOR csv_line IN SELECT unnest(string_to_array(csv_data, E'\n'))
    LOOP
        line_number := line_number + 1;
        
        BEGIN
            -- Skip empty lines
            IF trim(csv_line) = '' THEN
                CONTINUE;
            END IF;
            
            -- Parse CSV line (handle quoted fields)
            cols := string_to_array(
                regexp_replace(csv_line, '","', '|', 'g'),
                '|'
            );
            
            -- Clean up quotes from first and last columns
            IF array_length(cols, 1) > 0 THEN
                cols[1] := regexp_replace(cols[1], '^[,"]', '', 'g');
                cols[array_length(cols, 1)] := regexp_replace(cols[array_length(cols, 1)], '[",]$', '', 'g');
            END IF;
            
            -- Check if this is a country header line (column 3 is empty)
            IF array_length(cols, 1) >= 4 AND (cols[3] IS NULL OR trim(cols[3]) = '') THEN
                -- Country header line
                IF cols[4] LIKE '.%' THEN
                    country_code := cols[2];
                    location_name := replace(cols[4], '.', '');
                    
                    -- Insert or update country
                    INSERT INTO public.countries (country_code, country_name)
                    VALUES (country_code, trim(location_name))
                    ON CONFLICT (country_code) 
                    DO UPDATE SET 
                        country_name = EXCLUDED.country_name,
                        last_modified = NOW();
                    
                    countries_count := countries_count + 1;
                END IF;
                CONTINUE;
            END IF;
            
            -- Process location line
            IF array_length(cols, 1) >= 11 AND cols[2] IS NOT NULL AND cols[3] IS NOT NULL THEN
                country_code := cols[2];
                location_code := cols[3];
                location_name := cols[4];
                location_name_clean := COALESCE(cols[5], location_name);
                subdivision := cols[6];
                function_codes := cols[7];
                status_code := cols[8];
                coord_string := cols[11];
                
                -- Build full location code
                full_location_code := country_code || location_code;
                
                -- Get country ID
                SELECT id INTO country_id_val 
                FROM public.countries 
                WHERE public.countries.country_code = import_unlocode_csv.country_code;
                
                IF country_id_val IS NULL THEN
                    -- Create country if it doesn't exist
                    INSERT INTO public.countries (country_code, country_name)
                    VALUES (country_code, 'Unknown - ' || country_code)
                    RETURNING id INTO country_id_val;
                END IF;
                
                -- Parse coordinates
                SELECT * INTO coords FROM public.parse_unlocode_coordinates(coord_string);
                
                -- Determine location type
                loc_type := public.get_location_type_from_function_codes(function_codes);
                
                -- Insert or update location
                INSERT INTO public.locations (
                    location_code,
                    description,
                    country_id,
                    city_name,
                    state_province,
                    location_type,
                    latitude,
                    longitude,
                    is_active,
                    created_at,
                    updated_at
                )
                VALUES (
                    full_location_code,
                    location_name,
                    country_id_val,
                    location_name_clean,
                    subdivision,
                    loc_type,
                    coords.latitude,
                    coords.longitude,
                    CASE 
                        WHEN status_code IN ('AA', 'AC', 'AF', 'AI', 'AS', 'RL', 'RQ', 'RN', 'UR', 'RR') THEN true
                        ELSE false
                    END,
                    NOW(),
                    NOW()
                )
                ON CONFLICT (location_code) DO UPDATE
                SET 
                    description = EXCLUDED.description,
                    city_name = EXCLUDED.city_name,
                    state_province = EXCLUDED.state_province,
                    location_type = EXCLUDED.location_type,
                    latitude = COALESCE(EXCLUDED.latitude, public.locations.latitude),
                    longitude = COALESCE(EXCLUDED.longitude, public.locations.longitude),
                    updated_at = NOW();
                
                IF FOUND THEN
                    locations_inserted := locations_inserted + 1;
                ELSE
                    locations_updated := locations_updated + 1;
                END IF;
            END IF;
            
        EXCEPTION WHEN OTHERS THEN
            -- Log error but continue processing
            error_messages := array_append(
                error_messages, 
                format('Line %s: %s', line_number, SQLERRM)
            );
        END;
    END LOOP;
    
    RETURN QUERY SELECT 
        countries_count,
        locations_inserted,
        locations_updated,
        error_messages;
END;
$$;

-- 8. CREATE HELPER FUNCTION FOR ADMIN IMPORT
CREATE OR REPLACE FUNCTION public.admin_import_unlocode_file(
    file_content TEXT,
    user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    result RECORD;
    response JSONB;
BEGIN
    -- Check if user is admin (you may want to add proper admin check here)
    -- For now, we'll just log who imported
    
    -- Run the import
    SELECT * INTO result 
    FROM public.import_unlocode_csv(file_content);
    
    -- Log the import
    INSERT INTO public.audit_logs (
        user_id,
        action,
        table_name,
        details,
        created_at
    ) VALUES (
        user_id,
        'UNLOCODE_IMPORT',
        'locations',
        jsonb_build_object(
            'countries_imported', result.imported_countries,
            'locations_imported', result.imported_locations,
            'locations_updated', result.updated_locations,
            'errors', result.errors
        ),
        NOW()
    );
    
    -- Build response
    response := jsonb_build_object(
        'success', true,
        'countries_imported', result.imported_countries,
        'locations_imported', result.imported_locations,
        'locations_updated', result.updated_locations,
        'errors', result.errors,
        'total_processed', result.imported_locations + result.updated_locations
    );
    
    RETURN response;
END;
$$;

-- 9. CREATE AUDIT LOG TABLE IF NOT EXISTS
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id),
    action VARCHAR(100),
    table_name VARCHAR(100),
    record_id UUID,
    details JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index for audit logs
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- 10. GRANT PERMISSIONS
GRANT EXECUTE ON FUNCTION public.parse_unlocode_coordinates(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_location_type_from_function_codes(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_unlocode_csv(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_import_unlocode_file(TEXT, UUID) TO authenticated;

-- 11. ADD COMMENT FOR DOCUMENTATION
COMMENT ON FUNCTION public.import_unlocode_csv IS 'Imports UN/LOCODE data from CSV format. Handles country headers and location entries, parses coordinates, and determines location types from function codes.';
COMMENT ON FUNCTION public.parse_unlocode_coordinates IS 'Parses UNLOCODE coordinate format (DDMMN DDDMME) to decimal degrees';
COMMENT ON FUNCTION public.get_location_type_from_function_codes IS 'Determines location type based on UNLOCODE function codes';