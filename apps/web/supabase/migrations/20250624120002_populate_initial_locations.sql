-- =====================================================
-- POPULATE INITIAL LOCATIONS DATA
-- This migration adds initial location data for production
-- =====================================================

-- 1. Ensure we have the required countries
INSERT INTO public.countries (country_code, country_name) VALUES
    ('CHN', 'China'),
    ('USA', 'United States'),
    ('DEU', 'Germany'),
    ('NLD', 'Netherlands'),
    ('SGP', 'Singapore'),
    ('AUS', 'Australia'),
    ('GBR', 'United Kingdom'),
    ('JPN', 'Japan'),
    ('KOR', 'South Korea'),
    ('IND', 'India'),
    ('ARE', 'United Arab Emirates'),
    ('HKG', 'Hong Kong'),
    ('TWN', 'Taiwan'),
    ('MYS', 'Malaysia'),
    ('THA', 'Thailand'),
    ('VNM', 'Vietnam'),
    ('IDN', 'Indonesia'),
    ('PHL', 'Philippines'),
    ('BEL', 'Belgium'),
    ('FRA', 'France'),
    ('ITA', 'Italy'),
    ('ESP', 'Spain'),
    ('CAN', 'Canada'),
    ('MEX', 'Mexico'),
    ('BRA', 'Brazil')
ON CONFLICT (country_code) DO NOTHING;

-- 2. Insert major port locations
INSERT INTO public.locations (
    location_code, 
    description, 
    location_type, 
    city_name, 
    country_id,
    is_active,
    latitude,
    longitude
) VALUES
    -- China Ports
    ('CNSHA', 'Shanghai Port', 'PORT'::public.location_type, 'Shanghai', (SELECT id FROM countries WHERE country_code = 'CHN'), true, 31.2304, 121.4737),
    ('CNSZX', 'Shenzhen Port', 'PORT'::public.location_type, 'Shenzhen', (SELECT id FROM countries WHERE country_code = 'CHN'), true, 22.5431, 114.0579),
    ('CNNGB', 'Ningbo-Zhoushan Port', 'PORT'::public.location_type, 'Ningbo', (SELECT id FROM countries WHERE country_code = 'CHN'), true, 29.8683, 121.5440),
    ('CNQIN', 'Qingdao Port', 'PORT'::public.location_type, 'Qingdao', (SELECT id FROM countries WHERE country_code = 'CHN'), true, 36.0667, 120.3833),
    ('CNTXG', 'Tianjin Port', 'PORT'::public.location_type, 'Tianjin', (SELECT id FROM countries WHERE country_code = 'CHN'), true, 39.0851, 117.2015),
    ('CNGUA', 'Guangzhou Port', 'PORT'::public.location_type, 'Guangzhou', (SELECT id FROM countries WHERE country_code = 'CHN'), true, 23.1291, 113.2644),
    ('CNXMN', 'Xiamen Port', 'PORT'::public.location_type, 'Xiamen', (SELECT id FROM countries WHERE country_code = 'CHN'), true, 24.4798, 118.0894),
    ('CNDLC', 'Dalian Port', 'PORT'::public.location_type, 'Dalian', (SELECT id FROM countries WHERE country_code = 'CHN'), true, 38.9140, 121.6147),
    
    -- USA Ports
    ('USLAX', 'Los Angeles Port', 'PORT'::public.location_type, 'Los Angeles', (SELECT id FROM countries WHERE country_code = 'USA'), true, 33.7361, -118.2921),
    ('USLGB', 'Long Beach Port', 'PORT'::public.location_type, 'Long Beach', (SELECT id FROM countries WHERE country_code = 'USA'), true, 33.7672, -118.1938),
    ('USNYC', 'New York/New Jersey Port', 'PORT'::public.location_type, 'New York', (SELECT id FROM countries WHERE country_code = 'USA'), true, 40.6892, -74.0445),
    ('USSAV', 'Savannah Port', 'PORT'::public.location_type, 'Savannah', (SELECT id FROM countries WHERE country_code = 'USA'), true, 32.0835, -81.0998),
    ('USSEA', 'Seattle Port', 'PORT'::public.location_type, 'Seattle', (SELECT id FROM countries WHERE country_code = 'USA'), true, 47.6062, -122.3321),
    ('USMIA', 'Miami Port', 'PORT'::public.location_type, 'Miami', (SELECT id FROM countries WHERE country_code = 'USA'), true, 25.7742, -80.1706),
    ('USCHS', 'Charleston Port', 'PORT'::public.location_type, 'Charleston', (SELECT id FROM countries WHERE country_code = 'USA'), true, 32.7765, -79.9311),
    ('USHOU', 'Houston Port', 'PORT'::public.location_type, 'Houston', (SELECT id FROM countries WHERE country_code = 'USA'), true, 29.7604, -95.3698),
    ('USOAK', 'Oakland Port', 'PORT'::public.location_type, 'Oakland', (SELECT id FROM countries WHERE country_code = 'USA'), true, 37.8044, -122.2712),
    ('USTAC', 'Tacoma Port', 'PORT'::public.location_type, 'Tacoma', (SELECT id FROM countries WHERE country_code = 'USA'), true, 47.2529, -122.4443),
    
    -- Europe Ports
    ('DEHAM', 'Hamburg Port', 'PORT'::public.location_type, 'Hamburg', (SELECT id FROM countries WHERE country_code = 'DEU'), true, 53.5511, 9.9937),
    ('NLRTM', 'Rotterdam Port', 'PORT'::public.location_type, 'Rotterdam', (SELECT id FROM countries WHERE country_code = 'NLD'), true, 51.9225, 4.4792),
    ('BEANR', 'Antwerp Port', 'PORT'::public.location_type, 'Antwerp', (SELECT id FROM countries WHERE country_code = 'BEL'), true, 51.2194, 4.4025),
    ('GBFXT', 'Felixstowe Port', 'PORT'::public.location_type, 'Felixstowe', (SELECT id FROM countries WHERE country_code = 'GBR'), true, 51.9567, 1.3511),
    ('FRLEH', 'Le Havre Port', 'PORT'::public.location_type, 'Le Havre', (SELECT id FROM countries WHERE country_code = 'FRA'), true, 49.4944, 0.1079),
    ('ITGOA', 'Genoa Port', 'PORT'::public.location_type, 'Genoa', (SELECT id FROM countries WHERE country_code = 'ITA'), true, 44.4056, 8.9463),
    ('ESBCN', 'Barcelona Port', 'PORT'::public.location_type, 'Barcelona', (SELECT id FROM countries WHERE country_code = 'ESP'), true, 41.3851, 2.1734),
    ('ESALG', 'Algeciras Port', 'PORT'::public.location_type, 'Algeciras', (SELECT id FROM countries WHERE country_code = 'ESP'), true, 36.1408, -5.4576),
    
    -- Asia-Pacific Ports
    ('SGSIN', 'Singapore Port', 'PORT'::public.location_type, 'Singapore', (SELECT id FROM countries WHERE country_code = 'SGP'), true, 1.2966, 103.8006),
    ('HKHKG', 'Hong Kong Port', 'PORT'::public.location_type, 'Hong Kong', (SELECT id FROM countries WHERE country_code = 'HKG'), true, 22.3193, 114.1694),
    ('KRPUS', 'Busan Port', 'PORT'::public.location_type, 'Busan', (SELECT id FROM countries WHERE country_code = 'KOR'), true, 35.1796, 129.0756),
    ('JPYOK', 'Yokohama Port', 'PORT'::public.location_type, 'Yokohama', (SELECT id FROM countries WHERE country_code = 'JPN'), true, 35.4437, 139.6380),
    ('JPTYO', 'Tokyo Port', 'PORT'::public.location_type, 'Tokyo', (SELECT id FROM countries WHERE country_code = 'JPN'), true, 35.6548, 139.7798),
    ('JPOSA', 'Osaka Port', 'PORT'::public.location_type, 'Osaka', (SELECT id FROM countries WHERE country_code = 'JPN'), true, 34.6937, 135.5023),
    ('MYPKG', 'Port Klang', 'PORT'::public.location_type, 'Port Klang', (SELECT id FROM countries WHERE country_code = 'MYS'), true, 3.0000, 101.4000),
    ('THBKK', 'Bangkok Port', 'PORT'::public.location_type, 'Bangkok', (SELECT id FROM countries WHERE country_code = 'THA'), true, 13.7563, 100.5018),
    ('VNSGN', 'Ho Chi Minh City Port', 'PORT'::public.location_type, 'Ho Chi Minh City', (SELECT id FROM countries WHERE country_code = 'VNM'), true, 10.8231, 106.6297),
    ('VNHPH', 'Haiphong Port', 'PORT'::public.location_type, 'Haiphong', (SELECT id FROM countries WHERE country_code = 'VNM'), true, 20.8449, 106.6881),
    
    -- Australia Ports
    ('AUMEL', 'Melbourne Port', 'PORT'::public.location_type, 'Melbourne', (SELECT id FROM countries WHERE country_code = 'AUS'), true, -37.8136, 144.9631),
    ('AUSYD', 'Sydney Port', 'PORT'::public.location_type, 'Sydney', (SELECT id FROM countries WHERE country_code = 'AUS'), true, -33.8688, 151.2093),
    ('AUBNE', 'Brisbane Port', 'PORT'::public.location_type, 'Brisbane', (SELECT id FROM countries WHERE country_code = 'AUS'), true, -27.4698, 153.0251),
    ('AUFRE', 'Fremantle Port', 'PORT'::public.location_type, 'Fremantle', (SELECT id FROM countries WHERE country_code = 'AUS'), true, -32.0569, 115.7439),
    
    -- Middle East Ports
    ('AEJEA', 'Jebel Ali Port', 'PORT'::public.location_type, 'Dubai', (SELECT id FROM countries WHERE country_code = 'ARE'), true, 25.0076, 55.0800),
    
    -- India Ports
    ('INNSA', 'Nhava Sheva Port (JNPT)', 'PORT'::public.location_type, 'Mumbai', (SELECT id FROM countries WHERE country_code = 'IND'), true, 18.9388, 72.9490),
    ('INMAA', 'Chennai Port', 'PORT'::public.location_type, 'Chennai', (SELECT id FROM countries WHERE country_code = 'IND'), true, 13.0827, 80.2707)
ON CONFLICT (location_code) DO UPDATE SET
    description = EXCLUDED.description,
    location_type = EXCLUDED.location_type,
    city_name = EXCLUDED.city_name,
    is_active = EXCLUDED.is_active,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude;

-- 3. Insert major airports for air freight
INSERT INTO public.locations (
    location_code, 
    description, 
    location_type, 
    city_name, 
    country_id,
    is_active,
    latitude,
    longitude
) VALUES
    -- Major Air Cargo Hubs
    ('PVG', 'Shanghai Pudong International Airport', 'AIRPORT'::public.location_type, 'Shanghai', (SELECT id FROM countries WHERE country_code = 'CHN'), true, 31.1443, 121.8083),
    ('HKG', 'Hong Kong International Airport', 'AIRPORT'::public.location_type, 'Hong Kong', (SELECT id FROM countries WHERE country_code = 'HKG'), true, 22.3080, 113.9185),
    ('SIN', 'Singapore Changi Airport', 'AIRPORT'::public.location_type, 'Singapore', (SELECT id FROM countries WHERE country_code = 'SGP'), true, 1.3644, 103.9915),
    ('LAX', 'Los Angeles International Airport', 'AIRPORT'::public.location_type, 'Los Angeles', (SELECT id FROM countries WHERE country_code = 'USA'), true, 33.9425, -118.4081),
    ('JFK', 'John F. Kennedy International Airport', 'AIRPORT'::public.location_type, 'New York', (SELECT id FROM countries WHERE country_code = 'USA'), true, 40.6413, -73.7781),
    ('ORD', 'Chicago O''Hare International Airport', 'AIRPORT'::public.location_type, 'Chicago', (SELECT id FROM countries WHERE country_code = 'USA'), true, 41.9742, -87.9073),
    ('FRA', 'Frankfurt Airport', 'AIRPORT'::public.location_type, 'Frankfurt', (SELECT id FROM countries WHERE country_code = 'DEU'), true, 50.0379, 8.5622),
    ('AMS', 'Amsterdam Airport Schiphol', 'AIRPORT'::public.location_type, 'Amsterdam', (SELECT id FROM countries WHERE country_code = 'NLD'), true, 52.3105, 4.7683),
    ('LHR', 'London Heathrow Airport', 'AIRPORT'::public.location_type, 'London', (SELECT id FROM countries WHERE country_code = 'GBR'), true, 51.4700, -0.4543),
    ('NRT', 'Narita International Airport', 'AIRPORT'::public.location_type, 'Tokyo', (SELECT id FROM countries WHERE country_code = 'JPN'), true, 35.7720, 140.3929),
    ('ICN', 'Incheon International Airport', 'AIRPORT'::public.location_type, 'Seoul', (SELECT id FROM countries WHERE country_code = 'KOR'), true, 37.4602, 126.4407),
    ('DXB', 'Dubai International Airport', 'AIRPORT'::public.location_type, 'Dubai', (SELECT id FROM countries WHERE country_code = 'ARE'), true, 25.2532, 55.3657),
    ('SYD', 'Sydney Kingsford Smith Airport', 'AIRPORT'::public.location_type, 'Sydney', (SELECT id FROM countries WHERE country_code = 'AUS'), true, -33.9399, 151.1753),
    ('MEL', 'Melbourne Airport', 'AIRPORT'::public.location_type, 'Melbourne', (SELECT id FROM countries WHERE country_code = 'AUS'), true, -37.6733, 144.8430)
ON CONFLICT (location_code) DO UPDATE SET
    description = EXCLUDED.description,
    location_type = EXCLUDED.location_type,
    city_name = EXCLUDED.city_name,
    is_active = EXCLUDED.is_active,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude;

-- 4. Add some inland locations/depots
INSERT INTO public.locations (
    location_code, 
    description, 
    location_type, 
    city_name, 
    country_id,
    is_active
) VALUES
    ('USMEM', 'Memphis', 'CITY'::public.location_type, 'Memphis', (SELECT id FROM countries WHERE country_code = 'USA'), true),
    ('USDAL', 'Dallas', 'CITY'::public.location_type, 'Dallas', (SELECT id FROM countries WHERE country_code = 'USA'), true),
    ('USCHI', 'Chicago', 'CITY'::public.location_type, 'Chicago', (SELECT id FROM countries WHERE country_code = 'USA'), true),
    ('USATL', 'Atlanta', 'CITY'::public.location_type, 'Atlanta', (SELECT id FROM countries WHERE country_code = 'USA'), true),
    ('CNBJS', 'Beijing', 'CITY'::public.location_type, 'Beijing', (SELECT id FROM countries WHERE country_code = 'CHN'), true),
    ('CNCAN', 'Guangzhou', 'CITY'::public.location_type, 'Guangzhou', (SELECT id FROM countries WHERE country_code = 'CHN'), true),
    ('DEFRA', 'Frankfurt', 'CITY'::public.location_type, 'Frankfurt', (SELECT id FROM countries WHERE country_code = 'DEU'), true),
    ('GBLON', 'London', 'CITY'::public.location_type, 'London', (SELECT id FROM countries WHERE country_code = 'GBR'), true),
    ('FRPAR', 'Paris', 'CITY'::public.location_type, 'Paris', (SELECT id FROM countries WHERE country_code = 'FRA'), true)
ON CONFLICT (location_code) DO UPDATE SET
    description = EXCLUDED.description,
    location_type = EXCLUDED.location_type,
    city_name = EXCLUDED.city_name,
    is_active = EXCLUDED.is_active;

-- Migration completed
SELECT 'Initial locations data populated successfully!' as result;