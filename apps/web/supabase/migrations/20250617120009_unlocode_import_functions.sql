-- =====================================================
-- UN/LOCODE IMPORT AND SAMPLE DATA FUNCTIONS
-- =====================================================

-- Function to import UN/LOCODE data from external sources
CREATE OR REPLACE FUNCTION import_unlocode_country_data()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
    imported_count INTEGER := 0;
BEGIN
    -- This function will be used to import UN/LOCODE data
    -- For now, we'll insert comprehensive country data
    
    INSERT INTO unlocode_countries (country_code_2, country_code_3, country_name, continent_code) VALUES
    -- Major freight countries
    ('AU', 'AUS', 'Australia', 'OC'),
    ('CN', 'CHN', 'China', 'AS'),
    ('US', 'USA', 'United States', 'NA'),
    ('SG', 'SGP', 'Singapore', 'AS'),
    ('MY', 'MYS', 'Malaysia', 'AS'),
    ('TH', 'THA', 'Thailand', 'AS'),
    ('VN', 'VNM', 'Vietnam', 'AS'),
    ('KR', 'KOR', 'Korea, Republic of', 'AS'),
    ('JP', 'JPN', 'Japan', 'AS'),
    ('IN', 'IND', 'India', 'AS'),
    ('ID', 'IDN', 'Indonesia', 'AS'),
    ('PH', 'PHL', 'Philippines', 'AS'),
    ('TW', 'TWN', 'Taiwan', 'AS'),
    ('HK', 'HKG', 'Hong Kong', 'AS'),
    
    -- European countries
    ('DE', 'DEU', 'Germany', 'EU'),
    ('NL', 'NLD', 'Netherlands', 'EU'),
    ('GB', 'GBR', 'United Kingdom', 'EU'),
    ('FR', 'FRA', 'France', 'EU'),
    ('IT', 'ITA', 'Italy', 'EU'),
    ('ES', 'ESP', 'Spain', 'EU'),
    ('BE', 'BEL', 'Belgium', 'EU'),
    ('DK', 'DNK', 'Denmark', 'EU'),
    ('SE', 'SWE', 'Sweden', 'EU'),
    ('NO', 'NOR', 'Norway', 'EU'),
    ('FI', 'FIN', 'Finland', 'EU'),
    ('PL', 'POL', 'Poland', 'EU'),
    
    -- Americas
    ('CA', 'CAN', 'Canada', 'NA'),
    ('MX', 'MEX', 'Mexico', 'NA'),
    ('BR', 'BRA', 'Brazil', 'SA'),
    ('AR', 'ARG', 'Argentina', 'SA'),
    ('CL', 'CHL', 'Chile', 'SA'),
    ('PE', 'PER', 'Peru', 'SA'),
    ('CO', 'COL', 'Colombia', 'SA'),
    
    -- Africa & Middle East
    ('ZA', 'ZAF', 'South Africa', 'AF'),
    ('EG', 'EGY', 'Egypt', 'AF'),
    ('MA', 'MAR', 'Morocco', 'AF'),
    ('KE', 'KEN', 'Kenya', 'AF'),
    ('AE', 'ARE', 'United Arab Emirates', 'AS'),
    ('SA', 'SAU', 'Saudi Arabia', 'AS'),
    ('TR', 'TUR', 'Turkey', 'AS')
    
    ON CONFLICT (country_code_2) DO UPDATE SET
        country_code_3 = EXCLUDED.country_code_3,
        country_name = EXCLUDED.country_name,
        continent_code = EXCLUDED.continent_code,
        updated_at = NOW();
    
    GET DIAGNOSTICS imported_count = ROW_COUNT;
    
    RETURN imported_count;
END;
$$;

-- Function to populate comprehensive UN/LOCODE location data
CREATE OR REPLACE FUNCTION import_comprehensive_unlocode_data()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
    imported_count INTEGER := 0;
BEGIN
    INSERT INTO unlocode_locations (
        country_code, location_code, unlocode, location_name, 
        subdivision, function_codes, is_port, is_airport, is_rail_terminal, is_road_terminal
    ) VALUES
    
    -- Australia (AU)
    ('AU', 'MEL', 'AUMEL', 'Melbourne', 'VIC', '1234567', true, false, true, true),
    ('AU', 'SYD', 'AUSYD', 'Sydney', 'NSW', '1234567', true, false, true, true),
    ('AU', 'BNE', 'AUBNE', 'Brisbane', 'QLD', '1234567', true, false, true, true),
    ('AU', 'ADL', 'AUADL', 'Adelaide', 'SA', '1234567', true, false, true, true),
    ('AU', 'PER', 'AUPER', 'Perth', 'WA', '1234567', true, false, true, true),
    ('AU', 'FRE', 'AUFRE', 'Fremantle', 'WA', '12367', true, false, false, true),
    ('AU', 'ALT', 'AUALT', 'Altona', 'VIC', '23', false, false, false, true),
    ('AU', 'LVH', 'AULVH', 'Laverton', 'VIC', '23', false, false, false, true),
    
    -- China (CN)
    ('CN', 'SHA', 'CNSHA', 'Shanghai', '31', '1234567', true, false, true, true),
    ('CN', 'SZX', 'CNSZX', 'Shenzhen', '44', '1234567', true, false, true, true),
    ('CN', 'NGB', 'CNNGB', 'Ningbo', '33', '1234567', true, false, true, true),
    ('CN', 'QIN', 'CNQIN', 'Qingdao', '37', '1234567', true, false, true, true),
    ('CN', 'TXG', 'CNTXG', 'Tianjin', '12', '1234567', true, false, true, true),
    ('CN', 'YTN', 'CNYTN', 'Yantai', '37', '1234567', true, false, true, true),
    ('CN', 'XMN', 'CNXMN', 'Xiamen', '35', '1234567', true, false, true, true),
    ('CN', 'CAN', 'CNCAN', 'Guangzhou', '44', '1234567', true, false, true, true),
    
    -- United States (US)
    ('US', 'LAX', 'USLAX', 'Los Angeles', 'CA', '1234567', true, true, true, true),
    ('US', 'LGB', 'USLGB', 'Long Beach', 'CA', '1234567', true, false, true, true),
    ('US', 'NYC', 'USNYC', 'New York', 'NY', '1234567', true, false, true, true),
    ('US', 'SAV', 'USSAV', 'Savannah', 'GA', '1234567', true, false, true, true),
    ('US', 'SEA', 'USSEA', 'Seattle', 'WA', '1234567', true, true, true, true),
    ('US', 'MIA', 'USMIA', 'Miami', 'FL', '1234567', true, true, true, true),
    ('US', 'CHS', 'USCHS', 'Charleston', 'SC', '1234567', true, false, true, true),
    ('US', 'MEM', 'USMEM', 'Memphis', 'TN', '234567', false, true, true, true),
    ('US', 'CHI', 'USCHI', 'Chicago', 'IL', '234567', false, true, true, true),
    ('US', 'ECE', 'USECE', 'United Nations Economic Commission for Europe', 'NY', '567', false, false, false, false),
    
    -- Singapore (SG)
    ('SG', 'SIN', 'SGSIN', 'Singapore', '01', '1234567', true, true, true, true),
    
    -- Malaysia (MY)
    ('MY', 'PEN', 'MYPEN', 'Penang', '07', '1234567', true, false, true, true),
    ('MY', 'PTP', 'MYPTP', 'Port Klang', '10', '1234567', true, false, true, true),
    ('MY', 'JHB', 'MYJHB', 'Johor Bahru', '01', '1234567', true, false, true, true),
    
    -- Thailand (TH)
    ('TH', 'BKK', 'THBKK', 'Bangkok', '10', '1234567', true, true, true, true),
    ('TH', 'LCH', 'THLCH', 'Laem Chabang', '20', '1234567', true, false, false, true),
    
    -- Vietnam (VN)
    ('VN', 'SGN', 'VNSGN', 'Ho Chi Minh City', '79', '1234567', true, false, true, true),
    ('VN', 'HPH', 'VNHPH', 'Haiphong', '31', '1234567', true, false, true, true),
    
    -- South Korea (KR)
    ('KR', 'PUS', 'KRPUS', 'Busan', '26', '1234567', true, false, true, true),
    ('KR', 'ICN', 'KRICN', 'Incheon', '28', '1234567', true, true, true, true),
    
    -- Japan (JP)
    ('JP', 'TOK', 'JPTOK', 'Tokyo', '13', '1234567', true, false, true, true),
    ('JP', 'YOK', 'JPYOK', 'Yokohama', '14', '1234567', true, false, true, true),
    ('JP', 'KOB', 'JPKOB', 'Kobe', '28', '1234567', true, false, true, true),
    
    -- Germany (DE)
    ('DE', 'HAM', 'DEHAM', 'Hamburg', 'HH', '1234567', true, false, true, true),
    ('DE', 'BRE', 'DEBRE', 'Bremen', 'HB', '1234567', true, false, true, true),
    
    -- Netherlands (NL)
    ('NL', 'RTM', 'NLRTM', 'Rotterdam', 'ZH', '1234567', true, false, true, true),
    ('NL', 'AMS', 'NLAMS', 'Amsterdam', 'NH', '1234567', true, true, true, true),
    
    -- United Kingdom (GB)
    ('GB', 'FXT', 'GBFXT', 'Felixstowe', 'SFK', '1234567', true, false, false, true),
    ('GB', 'LHR', 'GBLHR', 'London Heathrow', 'LND', '4567', false, true, false, true),
    ('GB', 'SOF', 'GBSOF', 'Southampton', 'HAM', '1234567', true, false, false, true),
    
    -- France (FR)
    ('FR', 'LHR', 'FRLHR', 'Le Havre', '76', '1234567', true, false, true, true),
    ('FR', 'MRS', 'FRMRS', 'Marseille', '13', '1234567', true, false, true, true)
    
    ON CONFLICT (unlocode) DO UPDATE SET
        location_name = EXCLUDED.location_name,
        subdivision = EXCLUDED.subdivision,
        function_codes = EXCLUDED.function_codes,
        is_port = EXCLUDED.is_port,
        is_airport = EXCLUDED.is_airport,
        is_rail_terminal = EXCLUDED.is_rail_terminal,
        is_road_terminal = EXCLUDED.is_road_terminal,
        updated_at = NOW();
    
    GET DIAGNOSTICS imported_count = ROW_COUNT;
    
    RETURN imported_count;
END;
$$;

-- Function to seed sample exchange rates
CREATE OR REPLACE FUNCTION seed_sample_exchange_rates(p_account_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
    imported_count INTEGER := 0;
BEGIN
    -- Insert sample exchange rates based on the image provided
    INSERT INTO exchange_rates (
        account_id, from_currency, to_currency, exchange_rate, 
        effective_date, rate_source
    ) VALUES
    -- From the rate conversion table in the image
    (p_account_id, 'CNY', 'AUD', 0.205, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'EUR', 'AUD', 1.619, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'HKD', 'AUD', 0.192, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'PLN', 'AUD', 0.376, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'SEK', 'AUD', 0.143, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'TWD', 'AUD', 0.047, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'USD', 'AUD', 1.486, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'NZD', 'AUD', 0.911, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'AUD', 'AUD', 1.000, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'GBP', 'AUD', 1.887, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'CAD', 'AUD', 1.111, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'FJD', 'AUD', 0.667, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'JPY', 'AUD', 0.011, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'MYR', 'AUD', 0.320, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'THB', 'AUD', 0.042, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'KRW', 'AUD', 0.001, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'SGD', 'AUD', 1.140, CURRENT_DATE, 'Customer Provided'),
    
    -- Reverse rates (AUD to other currencies)
    (p_account_id, 'AUD', 'USD', 0.673, CURRENT_DATE, 'Customer Provided'),
    (p_account_id, 'NZD', 'USD', 0.613, CURRENT_DATE, 'Customer Provided')
    
    ON CONFLICT (account_id, from_currency, to_currency, effective_date) 
    DO UPDATE SET
        exchange_rate = EXCLUDED.exchange_rate,
        rate_source = EXCLUDED.rate_source,
        updated_at = NOW();
    
    GET DIAGNOSTICS imported_count = ROW_COUNT;
    
    RETURN imported_count;
END;
$$;

-- Execute the import functions
SELECT import_unlocode_country_data() as countries_imported;
SELECT import_comprehensive_unlocode_data() as locations_imported;

-- Comments
COMMENT ON FUNCTION import_unlocode_country_data() IS 'Imports UN/LOCODE country data';
COMMENT ON FUNCTION import_comprehensive_unlocode_data() IS 'Imports comprehensive UN/LOCODE location data for major freight hubs';
COMMENT ON FUNCTION seed_sample_exchange_rates(UUID) IS 'Seeds sample exchange rates for testing rate card functionality';
