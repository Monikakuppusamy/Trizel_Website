-- Atomic task: AT-PLTX-001 (PLT-05)
-- Implements: 05-domain-and-data-architecture.md, reference-data seeding
--
-- Seeds Indian domestic airports into the EXISTING public.locations table.
-- Does NOT create a new table. Verified against the export's schema:
--   public.locations(id, location_code varchar(10) unique, description,
--     country_id -> public.countries(id), location_type public.location_type,
--     city_name, state_province, latitude, longitude, is_active,
--     created_at, updated_at, created_by, updated_by)
--   public.countries(id, country_code varchar(3) unique, country_name)
-- (see 20250616120000_inaudit_schema.sql, 20250624120001_locations_global_migration.sql,
--  20250624120002_populate_initial_locations.sql in the trizel-ai-develop export).
--
-- public.locations is a GLOBAL table (no account_id column, no per-account RLS
-- since the 20250624120001 migration made it shared across all accounts with
-- authenticated-read/write policies already in place). This migration only
-- seeds rows; it does not touch RLS.
--
-- No dedicated states/regions reference table exists anywhere in the export
-- (grepped; only a free-text state_province column on public.locations).
-- State names below are written into that column as plain text, not encoded
-- against any lookup table.
--
-- BOUNDARY: this seed does not encode any of Q-04..Q-12.
--
-- Idempotent: country insert uses ON CONFLICT DO NOTHING (country_code is
-- unique); location inserts key ON CONFLICT DO NOTHING on the natural code
-- (location_code, unique via locations_location_code_unique).

-- India already exists in the baseline as ISO-2 'IN' (verified: countries.country_code
-- is character(2), and 20250624120002_populate_initial_locations.sql seeds it).
-- An earlier draft inserted ISO-3 'IND' here and overflowed the column.

INSERT INTO public.locations (
  location_code,
  description,
  location_type,
  city_name,
  state_province,
  country_id,
  is_active,
  latitude,
  longitude
) VALUES
  ('MAA', 'Chennai International Airport',              'AIRPORT'::public.location_type, 'Chennai',    'Tamil Nadu',      (SELECT id FROM public.countries WHERE country_code = 'IN'), true, 12.9941,  80.1709),
  ('BLR', 'Kempegowda International Airport',            'AIRPORT'::public.location_type, 'Bengaluru',  'Karnataka',       (SELECT id FROM public.countries WHERE country_code = 'IN'), true, 13.1986,  77.7066),
  ('DEL', 'Indira Gandhi International Airport',         'AIRPORT'::public.location_type, 'Delhi',      'Delhi',           (SELECT id FROM public.countries WHERE country_code = 'IN'), true, 28.5562,  77.1000),
  ('BOM', 'Chhatrapati Shivaji Maharaj International Airport', 'AIRPORT'::public.location_type, 'Mumbai', 'Maharashtra', (SELECT id FROM public.countries WHERE country_code = 'IN'), true, 19.0896,  72.8656),
  ('HYD', 'Rajiv Gandhi International Airport',          'AIRPORT'::public.location_type, 'Hyderabad', 'Telangana',       (SELECT id FROM public.countries WHERE country_code = 'IN'), true, 17.2403,  78.4294),
  ('CCU', 'Netaji Subhas Chandra Bose International Airport', 'AIRPORT'::public.location_type, 'Kolkata', 'West Bengal', (SELECT id FROM public.countries WHERE country_code = 'IN'), true, 22.6547,  88.4467),
  ('AMD', 'Sardar Vallabhbhai Patel International Airport', 'AIRPORT'::public.location_type, 'Ahmedabad', 'Gujarat',      (SELECT id FROM public.countries WHERE country_code = 'IN'), true, 23.0772,  72.6347),
  ('COK', 'Cochin International Airport',                'AIRPORT'::public.location_type, 'Kochi',      'Kerala',         (SELECT id FROM public.countries WHERE country_code = 'IN'), true,  10.1520,  76.4019),
  ('PNQ', 'Pune Airport',                                 'AIRPORT'::public.location_type, 'Pune',       'Maharashtra',    (SELECT id FROM public.countries WHERE country_code = 'IN'), true, 18.5822,  73.9197),
  ('GAU', 'Lokpriya Gopinath Bordoloi International Airport', 'AIRPORT'::public.location_type, 'Guwahati', 'Assam',       (SELECT id FROM public.countries WHERE country_code = 'IN'), true, 26.1061,  91.5859)
ON CONFLICT (location_code) DO NOTHING;
