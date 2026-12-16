-- =====================================================
-- TRIZEL AI - DEVELOPMENT SEED DATA
-- =====================================================
-- This file contains:
--   1. Development webhooks (local only)
--   2. Reference data (carriers, service types, charge codes, ports)
--   3. Sample freight/invoice data for testing
--   4. Vendor/customer relationships
--
-- IMPORTANT: This file runs AFTER seed.sql (which creates users/accounts)
-- All account references use stable UUIDs from seed.sql:
--   ACME Logistics (LSP)     = b1000000-0000-0000-0000-000000000001
--   Global Trade Co (Shipper) = b2000000-0000-0000-0000-000000000002
--   Pacific Imports (Shipper)  = b3000000-0000-0000-0000-000000000003
--   Lovisa Corp (Shipper)      = b4000000-0000-0000-0000-000000000004
--   Seko Logistics (LSP)       = b5000000-0000-0000-0000-000000000005
--   CIMC Logistics (LSP)       = b6000000-0000-0000-0000-000000000006
--   DP World (LSP)             = b7000000-0000-0000-0000-000000000007
--   Yusen Logistics (LSP)      = b8000000-0000-0000-0000-000000000008
--   lsp@trizel.ai              = a3000000-0000-0000-0000-000000000003
--   shipper@trizel.ai          = a2000000-0000-0000-0000-000000000002
--   lovisa@trizel.ai           = a6000000-0000-0000-0000-000000000006
--   sekologistics@trizel.ai    = a7000000-0000-0000-0000-000000000007
--   cimc@trizel.ai             = a8000000-0000-0000-0000-000000000008
--   dpworld@trizel.ai          = a9000000-0000-0000-0000-000000000009
--   yusen@trizel.ai            = aa000000-0000-0000-0000-00000000000a

-- =====================================================
-- SECTION 1: DEVELOPMENT WEBHOOKS
-- =====================================================
-- These webhooks are only for development purposes.
-- In production, create webhooks manually in the Supabase dashboard.

-- Account teardown webhook
create trigger "accounts_teardown"
    after delete
    on "public"."accounts"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );

-- Subscription delete webhook
create trigger "subscriptions_delete"
    after delete
    on "public"."subscriptions"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );

-- Invitation insert webhook
create trigger "invitations_insert"
    after insert
    on "public"."invitations"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );

-- Invoice validation insert webhook
create trigger "invoice_validation_insert"
    after insert
    on "public"."invoices"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );

-- Invoice validation update webhook
create trigger "invoice_validation_update"
    after update
    on "public"."invoices"
    for each row
    when (
        old.status is distinct from new.status or
        old.total_amount is distinct from new.total_amount or
        old.carrier_id is distinct from new.carrier_id
    )
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );

-- Line item validation changes webhook
create trigger "line_item_validation_changes"
    after insert or update or delete
    on "public"."invoice_line_items"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );

-- Subscription request status update webhook
create trigger "subscription_request_status_update"
    after update
    on "public"."subscription_requests"
    for each row
    when (old.status is distinct from new.status)
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );

-- Billing usage events insert webhook
create trigger "billing_usage_events_insert"
    after insert
    on "public"."billing_usage_events"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );

-- Rate card approvals insert webhook
create trigger "rate_card_approvals_insert"
    after insert
    on "public"."rate_card_approvals"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );

-- Rate card approved → trigger invoice re-validation
create trigger "rate_card_approved_validation_trigger"
    after update
    on "public"."rate_cards"
    for each row
    when (new.approval_status = 'approved' and old.approval_status is distinct from 'approved')
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/invoices/trigger-validation',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
                 );


-- =====================================================
-- SECTION 2: REFERENCE DATA
-- =====================================================

-- Temporarily disable audit triggers to avoid auth.uid() issues during seeding
DROP TRIGGER IF EXISTS audit_invoices_trigger ON public.invoices;
DROP TRIGGER IF EXISTS audit_invoice_validations_trigger ON public.invoice_validations;

-- 2a. Carriers (global)
INSERT INTO public.carriers (carrier_code, carrier_name, description, created_by) VALUES
    ('MSK', 'Maersk Line', 'Global container shipping company', 'a3000000-0000-0000-0000-000000000003'),
    ('COSCO', 'COSCO Shipping', 'Chinese state-owned shipping company', 'a3000000-0000-0000-0000-000000000003'),
    ('EK', 'Emirates SkyCargo', 'Air cargo division of Emirates', 'a3000000-0000-0000-0000-000000000003'),
    ('OFI', 'Ocean Freight Inc.', 'Major ocean freight carrier', 'a3000000-0000-0000-0000-000000000003'),
    ('MAR1', 'Maritime Shipping LLC', 'Global container shipping services', 'a3000000-0000-0000-0000-000000000003'),
    ('CON2', 'Continental Transport', 'European freight specialist', 'a3000000-0000-0000-0000-000000000003'),
    ('PAC3', 'Pacific Routes Inc.', 'Trans-Pacific shipping expert', 'a3000000-0000-0000-0000-000000000003'),
    ('GLO4', 'Global Air Cargo', 'International air freight services', 'a3000000-0000-0000-0000-000000000003'),
    ('OCE5', 'Oceanic Shipping Co.', 'Deep sea container transport', 'a3000000-0000-0000-0000-000000000003'),
    ('EXP6', 'Express Logistics Ltd.', 'Fast freight solutions', 'a3000000-0000-0000-0000-000000000003')
ON CONFLICT (carrier_code) DO NOTHING;

-- 2b. Currencies
INSERT INTO public.currencies (currency_code, description) VALUES
    ('USD', 'US Dollar'),
    ('EUR', 'Euro'),
    ('GBP', 'British Pound'),
    ('CNY', 'Chinese Yuan'),
    ('JPY', 'Japanese Yen'),
    ('AUD', 'Australian Dollar'),
    ('CAD', 'Canadian Dollar'),
    ('SGD', 'Singapore Dollar'),
    ('HKD', 'Hong Kong Dollar'),
    ('INR', 'Indian Rupee')
ON CONFLICT (currency_code) DO NOTHING;

-- 2c. Countries
INSERT INTO public.countries (country_code, country_name) VALUES
    ('CN', 'China'),
    ('US', 'United States'),
    ('DE', 'Germany'),
    ('NL', 'Netherlands'),
    ('SG', 'Singapore'),
    ('AU', 'Australia')
ON CONFLICT (country_code) DO NOTHING;

-- 2d. Locations
INSERT INTO public.locations (
    location_code, description, location_type, city_name, country_id, is_active
) VALUES
    ('CNSHA', 'Shanghai Port', 'PORT'::public.location_type, 'Shanghai', (SELECT id FROM countries WHERE country_code = 'CN'), true),
    ('CNSHE', 'Shenzhen Port', 'PORT'::public.location_type, 'Shenzhen', (SELECT id FROM countries WHERE country_code = 'CN'), true),
    ('CNNGB', 'Ningbo Port', 'PORT'::public.location_type, 'Ningbo', (SELECT id FROM countries WHERE country_code = 'CN'), true),
    ('USLAX', 'Los Angeles Port', 'PORT'::public.location_type, 'Los Angeles', (SELECT id FROM countries WHERE country_code = 'US'), true),
    ('USLGB', 'Long Beach Port', 'PORT'::public.location_type, 'Long Beach', (SELECT id FROM countries WHERE country_code = 'US'), true),
    ('USNYC', 'New York Port', 'PORT'::public.location_type, 'New York', (SELECT id FROM countries WHERE country_code = 'US'), true),
    ('DEHAM', 'Hamburg Port', 'PORT'::public.location_type, 'Hamburg', (SELECT id FROM countries WHERE country_code = 'DE'), true),
    ('NLRTM', 'Rotterdam Port', 'PORT'::public.location_type, 'Rotterdam', (SELECT id FROM countries WHERE country_code = 'NL'), true),
    ('SGSIN', 'Singapore Port', 'PORT'::public.location_type, 'Singapore', (SELECT id FROM countries WHERE country_code = 'SG'), true),
    ('AUSYD', 'Sydney Port', 'PORT'::public.location_type, 'Sydney', (SELECT id FROM countries WHERE country_code = 'AU'), true),
    ('AUMEL', 'Melbourne Port', 'PORT'::public.location_type, 'Melbourne', (SELECT id FROM countries WHERE country_code = 'AU'), true)
ON CONFLICT (location_code) DO UPDATE SET
    description = EXCLUDED.description,
    location_type = EXCLUDED.location_type,
    city_name = EXCLUDED.city_name,
    is_active = EXCLUDED.is_active;

-- 2e. Container sizes
INSERT INTO public.container_sizes (size_code, description) VALUES
    ('20GP', '20ft General Purpose'),
    ('40GP', '40ft General Purpose'),
    ('40HC', '40ft High Cube'),
    ('45HC', '45ft High Cube'),
    ('NA', 'Not Applicable')
ON CONFLICT (size_code) DO NOTHING;

-- 2f. Units of measurement
INSERT INTO public.units_of_measurement (uom_code, uom_name, uom_type) VALUES
    ('CNTR', 'Per Container', 'CONTAINER'),
    ('CBM', 'Per Cubic Meter', 'VOLUME'),
    ('KG', 'Per Kilogram', 'WEIGHT'),
    ('MT', 'Per Metric Ton', 'WEIGHT'),
    ('SHPT', 'Per Shipment', 'PIECE'),
    ('BL', 'Per Bill of Lading', 'PIECE'),
    ('DOC', 'Per Document', 'PIECE'),
    ('LS', 'Lump Sum', 'PIECE')
ON CONFLICT (uom_code) DO NOTHING;

-- 2g. Global service types
DELETE FROM public.service_types;

INSERT INTO public.service_types (service_type, description, created_at, last_modified) VALUES
    ('Ocean Freight', 'Full Container Load and Less than Container Load ocean freight services', NOW(), NOW()),
    ('Air Freight', 'Air cargo transportation services', NOW(), NOW()),
    ('Rail Freight', 'Rail transportation services', NOW(), NOW()),
    ('Road Freight', 'Truck and road transportation services', NOW(), NOW()),
    ('Multimodal', 'Combined transportation using multiple modes', NOW(), NOW()),
    ('Express', 'Express delivery services', NOW(), NOW()),
    ('Warehousing', 'Storage and warehousing services', NOW(), NOW()),
    ('FCL', 'Full Container Load - exclusive use of container', NOW(), NOW()),
    ('LCL', 'Less than Container Load - shared container', NOW(), NOW()),
    ('Break Bulk', 'Non-containerized cargo handling', NOW(), NOW()),
    ('Project Cargo', 'Oversized or heavy cargo transportation', NOW(), NOW()),
    ('Dangerous Goods', 'Hazardous materials transportation', NOW(), NOW()),
    ('Reefer', 'Temperature-controlled cargo transportation', NOW(), NOW()),
    ('Ro-Ro', 'Roll-on/Roll-off cargo services', NOW(), NOW()),
    ('Customs Clearance', 'Customs documentation and clearance services', NOW(), NOW()),
    ('Insurance', 'Cargo insurance services', NOW(), NOW()),
    ('Inland Transport', 'Domestic transportation services', NOW(), NOW()),
    ('Terminal Services', 'Port and terminal handling services', NOW(), NOW()),
    ('Documentation', 'Freight documentation and processing services', NOW(), NOW()),
    ('Consulting', 'Logistics consulting and advisory services', NOW(), NOW());

-- 2h. Global charge codes
DELETE FROM public.charge_codes WHERE charge_code >= 1000;

INSERT INTO public.charge_codes (
    charge_code, charge_name, charge_display_name, description,
    segment, category, sub_category, is_active, sort_order
) VALUES
    (1001, 'Cargo Rehandling', '1001 - Cargo Rehandling', 'Charge for re-stuffing or re-stripping work', 'ORG', 'Handling and Storage', 'Cargo Handling and Storage', true, 1),
    (1002, 'Inland Dangerous Goods Surcharge', '1002 - Inland Dangerous Goods Surcharge', 'Charge for handling cargo of a hazardous nature as classified under IMO regulations', 'ORG', 'Inland Transport', 'Surcharges', true, 2),
    (1003, 'Yard Management', '1003 - Yard Management', 'Charge for managing the trucks/containers at the yard', 'ORG', 'Additional Charge', 'Yard Management', true, 3),
    (1004, 'Inland Fuel Surcharge - Export', '1004 - Inland Fuel Surcharge - Export', 'Charge for inland fuel costs at origin', 'ORG', 'Inland Transport', 'Surcharges', true, 4),
    (1005, 'Lashing', '1005 - Lashing', 'Charge for lashing service for break bulk cargo and containers', 'ORG', 'Inland Transport', 'Equipment', true, 5),
    (1006, 'Oversize', '1006 - Oversize', 'Charge for oversize cargo', 'ORG', 'Handling and Storage', 'Container Handling and Storage', true, 6),
    (1007, 'Barcode Labelling', '1007 - Barcode Labelling', 'Charge for barcode labelling', 'ORG', 'Additional Charge', 'Barcode Labelling', true, 7),
    (1008, 'Drayage', '1008 - Drayage', 'Charge for pick-up / delivery services', 'ORG', 'Inland Transport', 'Basic transport - Trucking', true, 8),
    (2001, 'Basic Ocean Freight', '2001 - Basic Ocean Freight', 'Charge for basic ocean freight transportation', 'PTP', 'Ocean Freight', 'Basic Freight', true, 32),
    (2002, 'Container Seal', '2002 - Container Seal', 'Charge for container seal', 'PTP', 'Ocean Freight', 'Equipment', true, 33),
    (2003, 'Container Service Charge', '2003 - Container Service Charge', 'Charge for container service', 'PTP', 'Ocean Freight', 'Equipment', true, 34),
    (2004, 'Bunker Adjustment Factor', '2004 - Bunker Adjustment Factor', 'Fuel surcharge for ocean freight', 'PTP', 'Ocean Freight', 'Surcharges', true, 35),
    (3001, 'Terminal Handling Charge', '3001 - Terminal Handling Charge', 'Charge for terminal handling at destination', 'DEST', 'Terminal', 'Terminal Handling', true, 101),
    (3002, 'Import Documentation', '3002 - Import Documentation', 'Charge for import documentation processing', 'DEST', 'Documentation', 'Document Processing', true, 102),
    (3003, 'Customs Clearance', '3003 - Customs Clearance', 'Charge for customs clearance services', 'DEST', 'Customs Clearance', 'Customs Clearance', true, 103),
    (4001, 'Supply Chain Management', '4001 - Supply Chain Management', 'Charge for supply chain management services', 'MGMT', 'Management', 'Supply Chain Management', true, 121),
    (4002, 'Advanced Carrier Management', '4002 - Advanced Carrier Management', 'Charge for advanced carrier management', 'MGMT', 'Management', 'Advanced Carrier Management', true, 122);

-- 2i. UN/LOCODE Countries
DELETE FROM public.unlocode_locations;
DELETE FROM public.unlocode_countries;

INSERT INTO public.unlocode_countries (
    country_code_2, country_code_3, country_name, continent_code, is_active
) VALUES
    ('AU', 'AUS', 'Australia', 'OC', true),
    ('US', 'USA', 'United States', 'NA', true),
    ('CN', 'CHN', 'China', 'AS', true),
    ('SG', 'SGP', 'Singapore', 'AS', true),
    ('MY', 'MYS', 'Malaysia', 'AS', true),
    ('TH', 'THA', 'Thailand', 'AS', true),
    ('VN', 'VNM', 'Vietnam', 'AS', true),
    ('KR', 'KOR', 'Korea, Republic of', 'AS', true),
    ('JP', 'JPN', 'Japan', 'AS', true),
    ('DE', 'DEU', 'Germany', 'EU', true),
    ('NL', 'NLD', 'Netherlands', 'EU', true),
    ('GB', 'GBR', 'United Kingdom', 'EU', true),
    ('FR', 'FRA', 'France', 'EU', true),
    ('IT', 'ITA', 'Italy', 'EU', true),
    ('ES', 'ESP', 'Spain', 'EU', true),
    ('CA', 'CAN', 'Canada', 'NA', true),
    ('MX', 'MEX', 'Mexico', 'NA', true),
    ('BR', 'BRA', 'Brazil', 'SA', true),
    ('AR', 'ARG', 'Argentina', 'SA', true),
    ('ZA', 'ZAF', 'South Africa', 'AF', true);

-- 2j. UN/LOCODE Locations (key ports and cities)
DELETE FROM public.unlocode_locations;

INSERT INTO public.unlocode_locations (
    country_code, location_code, unlocode, location_name,
    subdivision, function_codes, is_port, is_airport, is_active
) VALUES
    -- Australia
    ('AU', 'MEL', 'AUMEL', 'Melbourne', 'VIC', '1234567', true, false, true),
    ('AU', 'SYD', 'AUSYD', 'Sydney', 'NSW', '1234567', true, false, true),
    ('AU', 'BNE', 'AUBNE', 'Brisbane', 'QLD', '1234567', true, false, true),
    ('AU', 'ADL', 'AUADL', 'Adelaide', 'SA', '1234567', true, false, true),
    ('AU', 'PER', 'AUPER', 'Perth', 'WA', '1234567', true, false, true),
    ('AU', 'FRE', 'AUFRE', 'Fremantle', 'WA', '1234567', true, false, true),
    ('AU', 'ALT', 'AUALT', 'Altona', 'VIC', '23', false, false, true),
    -- United States
    ('US', 'LAX', 'USLAX', 'Los Angeles', 'CA', '1234567', true, true, true),
    ('US', 'LGB', 'USLGB', 'Long Beach', 'CA', '1234567', true, false, true),
    ('US', 'NYC', 'USNYC', 'New York', 'NY', '1234567', true, false, true),
    ('US', 'SAV', 'USSAV', 'Savannah', 'GA', '1234567', true, false, true),
    ('US', 'SEA', 'USSEA', 'Seattle', 'WA', '1234567', true, true, true),
    ('US', 'MIA', 'USMIA', 'Miami', 'FL', '1234567', true, true, true),
    ('US', 'CHS', 'USCHS', 'Charleston', 'SC', '1234567', true, false, true),
    ('US', 'MEM', 'USMEM', 'Memphis', 'TN', '234567', false, true, true),
    -- China
    ('CN', 'SHA', 'CNSHA', 'Shanghai', '31', '1234567', true, false, true),
    ('CN', 'SZX', 'CNSZX', 'Shenzhen', '44', '1234567', true, false, true),
    ('CN', 'NGB', 'CNNGB', 'Ningbo', '33', '1234567', true, false, true),
    ('CN', 'QIN', 'CNQIN', 'Qingdao', '37', '1234567', true, false, true),
    ('CN', 'TXG', 'CNTXG', 'Tianjin', '12', '1234567', true, false, true),
    -- Singapore
    ('SG', 'SIN', 'SGSIN', 'Singapore', '01', '1234567', true, true, true),
    -- Other Key Asian Ports
    ('MY', 'PEN', 'MYPEN', 'Penang', '07', '1234567', true, false, true),
    ('MY', 'PTP', 'MYPTP', 'Port Klang', '10', '1234567', true, false, true),
    ('TH', 'BKK', 'THBKK', 'Bangkok', '10', '1234567', true, true, true),
    ('VN', 'SGN', 'VNSGN', 'Ho Chi Minh City', '79', '1234567', true, false, true),
    ('KR', 'PUS', 'KRPUS', 'Busan', '26', '1234567', true, false, true),
    ('JP', 'TOK', 'JPTOK', 'Tokyo', '13', '1234567', true, false, true),
    -- European Ports
    ('DE', 'HAM', 'DEHAM', 'Hamburg', 'HH', '1234567', true, false, true),
    ('NL', 'RTM', 'NLRTM', 'Rotterdam', 'ZH', '1234567', true, false, true),
    ('GB', 'FXT', 'GBFXT', 'Felixstowe', 'SFK', '1234567', true, false, true),
    ('FR', 'LHR', 'FRLHR', 'Le Havre', '76', '1234567', true, false, true);

-- 2k. Transport modes and container types
INSERT INTO public.transport_modes (transport_mode, description) VALUES
    ('sea', 'Ocean/Sea Freight'),
    ('air', 'Air Freight'),
    ('road', 'Road/Truck Transport'),
    ('rail', 'Rail Transport'),
    ('multimodal', 'Combined Transport')
ON CONFLICT (transport_mode) DO NOTHING;

INSERT INTO public.container_types (container_type, description) VALUES
    ('fcl', 'Full Container Load'),
    ('lcl', 'Less than Container Load'),
    ('air_cargo', 'Air Cargo'),
    ('break_bulk', 'Break Bulk Cargo'),
    ('ro_ro', 'Roll-on/Roll-off')
ON CONFLICT (container_type) DO NOTHING;

-- Weight breaks for air freight
INSERT INTO public.weight_breaks (break_name, weight_kg, display_order)
SELECT 'MIN', 0, 1 WHERE NOT EXISTS (SELECT 1 FROM public.weight_breaks WHERE break_name = 'MIN')
UNION ALL
SELECT '+45kg', 45, 2 WHERE NOT EXISTS (SELECT 1 FROM public.weight_breaks WHERE break_name = '+45kg')
UNION ALL
SELECT '+100kg', 100, 3 WHERE NOT EXISTS (SELECT 1 FROM public.weight_breaks WHERE break_name = '+100kg')
UNION ALL
SELECT '+250kg', 250, 4 WHERE NOT EXISTS (SELECT 1 FROM public.weight_breaks WHERE break_name = '+250kg')
UNION ALL
SELECT '+500kg', 500, 5 WHERE NOT EXISTS (SELECT 1 FROM public.weight_breaks WHERE break_name = '+500kg')
UNION ALL
SELECT '+1000kg', 1000, 6 WHERE NOT EXISTS (SELECT 1 FROM public.weight_breaks WHERE break_name = '+1000kg');

-- Transport mode → container type mappings
INSERT INTO public.transport_mode_container_mappings (transport_mode_id, container_type, requires_size_selection, display_order, container_sizes)
SELECT tm.id, 'fcl', true, 1,
    ARRAY[
        (SELECT id FROM public.container_sizes WHERE size_code = '20GP'),
        (SELECT id FROM public.container_sizes WHERE size_code = '40GP'),
        (SELECT id FROM public.container_sizes WHERE size_code = '40HC'),
        (SELECT id FROM public.container_sizes WHERE size_code = '45HC')
    ]
FROM public.transport_modes tm WHERE tm.transport_mode = 'sea'
ON CONFLICT (transport_mode_id, container_type) DO NOTHING;

INSERT INTO public.transport_mode_container_mappings (transport_mode_id, container_type, requires_size_selection, display_order, container_sizes)
SELECT tm.id, 'lcl', false, 2,
    ARRAY[(SELECT id FROM public.container_sizes WHERE size_code = 'NA')]
FROM public.transport_modes tm WHERE tm.transport_mode = 'sea'
ON CONFLICT (transport_mode_id, container_type) DO NOTHING;

INSERT INTO public.transport_mode_container_mappings (transport_mode_id, container_type, requires_size_selection, display_order)
SELECT tm.id, 'air_cargo', false, 1
FROM public.transport_modes tm WHERE tm.transport_mode = 'air'
ON CONFLICT (transport_mode_id, container_type) DO NOTHING;

INSERT INTO public.transport_mode_container_mappings (transport_mode_id, container_type, requires_size_selection, display_order)
SELECT tm.id, 'break_bulk', false, 1
FROM public.transport_modes tm WHERE tm.transport_mode = 'road'
ON CONFLICT (transport_mode_id, container_type) DO NOTHING;

INSERT INTO public.transport_mode_container_mappings (transport_mode_id, container_type, requires_size_selection, display_order)
SELECT tm.id, 'fcl', true, 1
FROM public.transport_modes tm WHERE tm.transport_mode = 'rail'
ON CONFLICT (transport_mode_id, container_type) DO NOTHING;

INSERT INTO public.transport_mode_container_mappings (transport_mode_id, container_type, requires_size_selection, display_order)
SELECT tm.id, 'break_bulk', false, 2
FROM public.transport_modes tm WHERE tm.transport_mode = 'rail'
ON CONFLICT (transport_mode_id, container_type) DO NOTHING;

INSERT INTO public.transport_mode_container_mappings (transport_mode_id, container_type, requires_size_selection, display_order)
SELECT tm.id, 'fcl', false, 1
FROM public.transport_modes tm WHERE tm.transport_mode = 'multimodal'
ON CONFLICT (transport_mode_id, container_type) DO NOTHING;


-- =====================================================
-- SECTION 3: ACCOUNT-SPECIFIC DOMAIN DATA
-- =====================================================
-- Using ACME Logistics (LSP) and Global Trade Co (Shipper) accounts

-- 3a. Organizations for ACME Logistics (LSP)
INSERT INTO public.organizations (account_id, org_name, city, country, created_by) VALUES
    ('b1000000-0000-0000-0000-000000000001', 'ABC Manufacturing Co.', 'Los Angeles', 'USA', 'a3000000-0000-0000-0000-000000000003'),
    ('b1000000-0000-0000-0000-000000000001', 'Global Trading Ltd.', 'Singapore', 'Singapore', 'a3000000-0000-0000-0000-000000000003'),
    ('b1000000-0000-0000-0000-000000000001', 'European Imports Inc.', 'Hamburg', 'Germany', 'a3000000-0000-0000-0000-000000000003');

-- Organizations for Global Trade Co (Shipper)
INSERT INTO public.organizations (account_id, org_name, city, country, created_by) VALUES
    ('b2000000-0000-0000-0000-000000000002', 'Shanghai Electronics Corp', 'Shanghai', 'China', 'a2000000-0000-0000-0000-000000000002'),
    ('b2000000-0000-0000-0000-000000000002', 'Pacific Parts Co.', 'Melbourne', 'Australia', 'a2000000-0000-0000-0000-000000000002');

-- 3b. Activities (charge types) for ACME Logistics
INSERT INTO public.activities (account_id, activity_name, description, category, rate, created_by) VALUES
    ('b1000000-0000-0000-0000-000000000001', 'Ocean Freight', 'Basic ocean freight transportation', 'Transportation', 1250.00, 'a3000000-0000-0000-0000-000000000003'),
    ('b1000000-0000-0000-0000-000000000001', 'Documentation Fee', 'Bill of lading and documentation', 'Documentation', 150.00, 'a3000000-0000-0000-0000-000000000003'),
    ('b1000000-0000-0000-0000-000000000001', 'Terminal Handling', 'Container terminal charges', 'Handling', 300.00, 'a3000000-0000-0000-0000-000000000003'),
    ('b1000000-0000-0000-0000-000000000001', 'Container Freight Station', 'CFS charges', 'Handling', 450.00, 'a3000000-0000-0000-0000-000000000003');

-- Activities for Global Trade Co
INSERT INTO public.activities (account_id, activity_name, description, category, rate, created_by) VALUES
    ('b2000000-0000-0000-0000-000000000002', 'Ocean Freight', 'Ocean freight transportation', 'Transportation', 1350.00, 'a2000000-0000-0000-0000-000000000002'),
    ('b2000000-0000-0000-0000-000000000002', 'Documentation', 'Shipping documentation', 'Documentation', 175.00, 'a2000000-0000-0000-0000-000000000002'),
    ('b2000000-0000-0000-0000-000000000002', 'Terminal Handling', 'Port terminal handling', 'Handling', 325.00, 'a2000000-0000-0000-0000-000000000002');

-- 3c. Vendor/Customer relationships
-- ACME Logistics is a vendor to Global Trade Co
INSERT INTO public.vendor_relationships (
    shipper_account_id, vendor_account_id, linked_lsp_account_id,
    vendor_code, vendor_name, vendor_status, vendor_category, vendor_tier,
    primary_contact_name, primary_contact_email,
    created_by
) VALUES (
    'b2000000-0000-0000-0000-000000000002',  -- Global Trade Co (shipper)
    'b1000000-0000-0000-0000-000000000001',  -- ACME Logistics (vendor LSP)
    'b1000000-0000-0000-0000-000000000001',  -- linked LSP account
    'VEN-ACME-001', 'ACME Logistics', 'active', 'logistics', 'gold',
    'LSP User', 'lsp@trizel.ai',
    'a2000000-0000-0000-0000-000000000002'   -- created by shipper
);

-- Global Trade Co is a customer of ACME Logistics
INSERT INTO public.customer_relationships (
    lsp_account_id, customer_account_id,
    customer_name, customer_code, customer_status, customer_category, customer_tier,
    primary_contact_name, primary_contact_email,
    created_by
) VALUES (
    'b1000000-0000-0000-0000-000000000001',  -- ACME Logistics (LSP)
    'b2000000-0000-0000-0000-000000000002',  -- Global Trade Co (customer shipper)
    'Global Trade Co', 'CUST-GTC-001', 'active', 'enterprise', 'gold',
    'Shipper User', 'shipper@trizel.ai',
    'a3000000-0000-0000-0000-000000000003'   -- created by LSP
)
ON CONFLICT (lsp_account_id, customer_account_id) DO NOTHING;

-- 3d. Lovisa Corp ↔ 4 LSP relationships
-- Seko Logistics is a vendor to Lovisa Corp
INSERT INTO public.vendor_relationships (
    shipper_account_id, vendor_account_id, linked_lsp_account_id,
    vendor_code, vendor_name, vendor_status, vendor_category, vendor_tier,
    primary_contact_name, primary_contact_email,
    created_by,
    vendor_tax_id, vendor_tax_id_type, vendor_country_code
) VALUES (
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp (shipper)
    'b5000000-0000-0000-0000-000000000005',  -- Seko Logistics (vendor LSP)
    'b5000000-0000-0000-0000-000000000005',  -- linked LSP account
    'VEN-SEKO-001', 'Seko Logistics', 'active', 'logistics', 'gold',
    'Seko Logistics User', 'sekologistics@trizel.ai',
    'a6000000-0000-0000-0000-000000000006',  -- created by Lovisa shipper
    '45123456789', 'abn', 'AU'               -- ABN for invoice vendor matching
);

-- Lovisa Corp is a customer of Seko Logistics
INSERT INTO public.customer_relationships (
    lsp_account_id, customer_account_id,
    customer_name, customer_code, customer_status, customer_category, customer_tier,
    primary_contact_name, primary_contact_email,
    created_by
) VALUES (
    'b5000000-0000-0000-0000-000000000005',  -- Seko Logistics (LSP)
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp (customer shipper)
    'Lovisa Corp', 'CUST-LOV-001', 'active', 'enterprise', 'platinum',
    'Lovisa User', 'lovisa@trizel.ai',
    'a7000000-0000-0000-0000-000000000007'   -- created by Seko LSP
)
ON CONFLICT (lsp_account_id, customer_account_id) DO NOTHING;

-- CIMC Logistics is a vendor to Lovisa Corp
INSERT INTO public.vendor_relationships (
    shipper_account_id, vendor_account_id, linked_lsp_account_id,
    vendor_code, vendor_name, vendor_status, vendor_category, vendor_tier,
    primary_contact_name, primary_contact_email,
    created_by
) VALUES (
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp (shipper)
    'b6000000-0000-0000-0000-000000000006',  -- CIMC Logistics (vendor LSP)
    'b6000000-0000-0000-0000-000000000006',  -- linked LSP account
    'VEN-CIMC-001', 'CIMC Logistics', 'active', 'logistics', 'silver',
    'CIMC User', 'cimc@trizel.ai',
    'a6000000-0000-0000-0000-000000000006'   -- created by Lovisa shipper
);

-- Lovisa Corp is a customer of CIMC Logistics
INSERT INTO public.customer_relationships (
    lsp_account_id, customer_account_id,
    customer_name, customer_code, customer_status, customer_category, customer_tier,
    primary_contact_name, primary_contact_email,
    created_by
) VALUES (
    'b6000000-0000-0000-0000-000000000006',  -- CIMC Logistics (LSP)
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp (customer shipper)
    'Lovisa Corp', 'CUST-LOV-002', 'active', 'enterprise', 'gold',
    'Lovisa User', 'lovisa@trizel.ai',
    'a8000000-0000-0000-0000-000000000008'   -- created by CIMC LSP
)
ON CONFLICT (lsp_account_id, customer_account_id) DO NOTHING;

-- DP World is a vendor to Lovisa Corp
INSERT INTO public.vendor_relationships (
    shipper_account_id, vendor_account_id, linked_lsp_account_id,
    vendor_code, vendor_name, vendor_status, vendor_category, vendor_tier,
    primary_contact_name, primary_contact_email,
    created_by
) VALUES (
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp (shipper)
    'b7000000-0000-0000-0000-000000000007',  -- DP World (vendor LSP)
    'b7000000-0000-0000-0000-000000000007',  -- linked LSP account
    'VEN-DPW-001', 'DP World', 'active', 'logistics', 'platinum',
    'DP World User', 'dpworld@trizel.ai',
    'a6000000-0000-0000-0000-000000000006'   -- created by Lovisa shipper
);

-- Lovisa Corp is a customer of DP World
INSERT INTO public.customer_relationships (
    lsp_account_id, customer_account_id,
    customer_name, customer_code, customer_status, customer_category, customer_tier,
    primary_contact_name, primary_contact_email,
    created_by
) VALUES (
    'b7000000-0000-0000-0000-000000000007',  -- DP World (LSP)
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp (customer shipper)
    'Lovisa Corp', 'CUST-LOV-003', 'active', 'enterprise', 'platinum',
    'Lovisa User', 'lovisa@trizel.ai',
    'a9000000-0000-0000-0000-000000000009'   -- created by DP World LSP
)
ON CONFLICT (lsp_account_id, customer_account_id) DO NOTHING;

-- Yusen Logistics is a vendor to Lovisa Corp
INSERT INTO public.vendor_relationships (
    shipper_account_id, vendor_account_id, linked_lsp_account_id,
    vendor_code, vendor_name, vendor_status, vendor_category, vendor_tier,
    primary_contact_name, primary_contact_email,
    created_by
) VALUES (
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp (shipper)
    'b8000000-0000-0000-0000-000000000008',  -- Yusen Logistics (vendor LSP)
    'b8000000-0000-0000-0000-000000000008',  -- linked LSP account
    'VEN-YUS-001', 'Yusen Logistics', 'active', 'logistics', 'gold',
    'Yusen User', 'yusen@trizel.ai',
    'a6000000-0000-0000-0000-000000000006'   -- created by Lovisa shipper
);

-- Lovisa Corp is a customer of Yusen Logistics
INSERT INTO public.customer_relationships (
    lsp_account_id, customer_account_id,
    customer_name, customer_code, customer_status, customer_category, customer_tier,
    primary_contact_name, primary_contact_email,
    created_by
) VALUES (
    'b8000000-0000-0000-0000-000000000008',  -- Yusen Logistics (LSP)
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp (customer shipper)
    'Lovisa Corp', 'CUST-LOV-004', 'active', 'enterprise', 'gold',
    'Lovisa User', 'lovisa@trizel.ai',
    'aa000000-0000-0000-0000-00000000000a'   -- created by Yusen LSP
)
ON CONFLICT (lsp_account_id, customer_account_id) DO NOTHING;


-- =====================================================
-- SECTION 4: SAMPLE INVOICES
-- =====================================================

DO $$
DECLARE
    v_lsp_account_id UUID := 'b1000000-0000-0000-0000-000000000001';
    v_shipper_account_id UUID := 'b2000000-0000-0000-0000-000000000002';
    v_lsp_user_id UUID := 'a3000000-0000-0000-0000-000000000003';
    v_shipper_user_id UUID := 'a2000000-0000-0000-0000-000000000002';
    v_carrier_id UUID;
    v_organization_id UUID;
    v_currency_usd_id UUID;
    v_currency_aud_id UUID;
    v_invoice_id_1 UUID;
    v_invoice_id_2 UUID;
    v_invoice_id_3 UUID;
    v_invoice_id_4 UUID;
    v_activity_ocean_freight UUID;
    v_activity_thc UUID;
    v_activity_docs UUID;
    v_container_40ft UUID;
    v_container_20ft UUID;
    v_uom_teu UUID;
    v_uom_each UUID;
BEGIN
    -- Get carrier
    SELECT id INTO v_carrier_id FROM carriers WHERE carrier_code = 'OFI' LIMIT 1;

    -- Get organization for ACME Logistics
    SELECT id INTO v_organization_id FROM organizations
        WHERE org_name = 'ABC Manufacturing Co.' AND account_id = v_lsp_account_id LIMIT 1;

    -- Get currencies
    SELECT id INTO v_currency_usd_id FROM currencies WHERE currency_code = 'USD' LIMIT 1;
    SELECT id INTO v_currency_aud_id FROM currencies WHERE currency_code = 'AUD' LIMIT 1;

    -- Get container sizes
    SELECT id INTO v_container_40ft FROM container_sizes WHERE size_code = '40GP' LIMIT 1;
    SELECT id INTO v_container_20ft FROM container_sizes WHERE size_code = '20GP' LIMIT 1;

    -- Get UOMs
    SELECT id INTO v_uom_teu FROM units_of_measurement WHERE uom_code = 'TEU' LIMIT 1;
    SELECT id INTO v_uom_each FROM units_of_measurement WHERE uom_code = 'EA' LIMIT 1;

    -- Get activities for ACME Logistics
    SELECT id INTO v_activity_ocean_freight FROM activities
        WHERE activity_name = 'Ocean Freight' AND account_id = v_lsp_account_id LIMIT 1;
    SELECT id INTO v_activity_thc FROM activities
        WHERE activity_name = 'Terminal Handling' AND account_id = v_lsp_account_id LIMIT 1;
    SELECT id INTO v_activity_docs FROM activities
        WHERE activity_name = 'Documentation Fee' AND account_id = v_lsp_account_id LIMIT 1;

    -- Invoice 1: Ocean Freight - Has discrepancies (for ACME Logistics)
    INSERT INTO invoices (
        account_id, invoice_number, bol_number, booking_date, bol_date, invoice_date,
        carrier_id, organization_id, currency_id, total_amount, status,
        email_subject, email_sender, email_received_at, file_name, created_by
    ) VALUES (
        v_lsp_account_id, 'INV-2024-001', 'BOL7824692', '2024-01-20', '2024-01-28', '2024-02-10',
        v_carrier_id, v_organization_id, v_currency_usd_id, 4850.75, 'discrepancy_found',
        'Invoice INV-2024-001 - Ocean Freight CNSHA-AUMEL', 'billing@oceanfreight.com',
        '2024-02-15 09:23:00+00', 'invoice-2024-001.pdf', v_lsp_user_id
    ) RETURNING id INTO v_invoice_id_1;

    -- Invoice 2: Air Freight - Approved
    INSERT INTO invoices (
        account_id, invoice_number, bol_number, booking_date, bol_date, invoice_date,
        carrier_id, organization_id, currency_id, total_amount, status,
        email_subject, email_sender, email_received_at, file_name, created_by
    ) VALUES (
        v_lsp_account_id, 'INV-2024-002', 'AWB5698741', '2024-01-15', '2024-01-22', '2024-02-08',
        v_carrier_id, v_organization_id, v_currency_usd_id, 3250.50, 'approved',
        'Invoice INV-2024-002 - Air Freight SIN-MEL', 'invoices@globalair.com',
        '2024-02-12 14:30:00+00', 'invoice-2024-002.pdf', v_lsp_user_id
    ) RETURNING id INTO v_invoice_id_2;

    -- Invoice 3: Full Container Load - Disputed
    INSERT INTO invoices (
        account_id, invoice_number, bol_number, booking_date, bol_date, invoice_date,
        carrier_id, organization_id, currency_id, total_amount, status,
        email_subject, email_sender, email_received_at, file_name, created_by
    ) VALUES (
        v_lsp_account_id, 'INV-2024-003', 'BOL4587123', '2024-01-10', '2024-01-18', '2024-02-05',
        v_carrier_id, v_organization_id, v_currency_usd_id, 7850.25, 'disputed',
        'Invoice INV-2024-003 - FCL CNSHA-AUSYD', 'billing@maerskline.com',
        '2024-02-10 11:15:00+00', 'invoice-2024-003.pdf', v_lsp_user_id
    ) RETURNING id INTO v_invoice_id_3;

    -- Invoice 4: LCL Shipment - Processing
    INSERT INTO invoices (
        account_id, invoice_number, bol_number, booking_date, bol_date, invoice_date,
        carrier_id, organization_id, currency_id, total_amount, status,
        email_subject, email_sender, email_received_at, file_name, created_by
    ) VALUES (
        v_lsp_account_id, 'INV-2024-004', 'BOL3698521', '2024-01-05', '2024-01-12', '2024-02-03',
        v_carrier_id, v_organization_id, v_currency_usd_id, 2950.00, 'processing',
        'Invoice INV-2024-004 - LCL SGSIN-AUMEL', 'accounts@pacificroutes.com',
        '2024-02-08 16:45:00+00', 'invoice-2024-004.pdf', v_lsp_user_id
    ) RETURNING id INTO v_invoice_id_4;

    -- Line items for Invoice 1 (discrepancies)
    INSERT INTO invoice_line_items (
        invoice_id, line_number, activity_id, description, quantity, unit_rate, total_amount,
        currency_id, unit_of_measurement_id, container_size_id
    ) VALUES
        (v_invoice_id_1, 1, v_activity_ocean_freight, 'Ocean Freight - CNSHA to AUMEL', 2, 1250.00, 2500.00,
         v_currency_usd_id, v_uom_teu, v_container_40ft),
        (v_invoice_id_1, 2, v_activity_docs, 'Documentation Fee', 1, 150.00, 150.00,
         v_currency_usd_id, v_uom_each, NULL),
        (v_invoice_id_1, 3, v_activity_thc, 'Terminal Handling Charge', 2, 300.00, 600.00,
         v_currency_usd_id, v_uom_teu, v_container_40ft),
        (v_invoice_id_1, 4, v_activity_thc, 'Container Freight Station', 2, 450.00, 900.00,
         v_currency_usd_id, v_uom_teu, v_container_40ft);

    -- Line items for Invoice 2
    INSERT INTO invoice_line_items (
        invoice_id, line_number, activity_id, description, quantity, unit_rate, total_amount,
        currency_id, unit_of_measurement_id
    ) VALUES
        (v_invoice_id_2, 1, v_activity_ocean_freight, 'Air Freight Services', 1, 2800.00, 2800.00,
         v_currency_usd_id, v_uom_each),
        (v_invoice_id_2, 2, v_activity_docs, 'Air Waybill Processing', 1, 450.50, 450.50,
         v_currency_usd_id, v_uom_each);

    -- Line items for Invoice 3
    INSERT INTO invoice_line_items (
        invoice_id, line_number, activity_id, description, quantity, unit_rate, total_amount,
        currency_id, unit_of_measurement_id, container_size_id
    ) VALUES
        (v_invoice_id_3, 1, v_activity_ocean_freight, 'Full Container Load', 3, 2200.00, 6600.00,
         v_currency_usd_id, v_uom_teu, v_container_40ft),
        (v_invoice_id_3, 2, v_activity_thc, 'Port Handling', 3, 416.75, 1250.25,
         v_currency_usd_id, v_uom_teu, v_container_40ft);

    -- Line items for Invoice 4
    INSERT INTO invoice_line_items (
        invoice_id, line_number, activity_id, description, quantity, unit_rate, total_amount,
        currency_id, unit_of_measurement_id
    ) VALUES
        (v_invoice_id_4, 1, v_activity_ocean_freight, 'LCL Shipment', 1, 2500.00, 2500.00,
         v_currency_usd_id, v_uom_each),
        (v_invoice_id_4, 2, v_activity_docs, 'Bill of Lading', 1, 450.00, 450.00,
         v_currency_usd_id, v_uom_each);

    -- Invoice validations for Invoice 1 (discrepancies)
    INSERT INTO invoice_validations (
        invoice_id, line_item_id, expected_rate, invoiced_rate, rate_difference,
        expected_amount, invoiced_amount, amount_difference, discrepancy_type, is_discrepancy,
        validation_notes
    ) VALUES (
        v_invoice_id_1,
        (SELECT id FROM invoice_line_items WHERE invoice_id = v_invoice_id_1 AND line_number = 1),
        1200.00, 1250.00, 50.00, 2400.00, 2500.00, 100.00, 'rate_mismatch', true,
        'Ocean freight rate exceeds contracted rate of $1200 per TEU'
    );

    INSERT INTO invoice_validations (
        invoice_id, line_item_id, expected_rate, invoiced_rate, rate_difference,
        expected_amount, invoiced_amount, amount_difference, discrepancy_type, is_discrepancy,
        validation_notes
    ) VALUES (
        v_invoice_id_1,
        (SELECT id FROM invoice_line_items WHERE invoice_id = v_invoice_id_1 AND line_number = 3),
        275.00, 300.00, 25.00, 550.00, 600.00, 50.00, 'rate_mismatch', true,
        'Terminal handling charge exceeds contracted rate of $275 per TEU'
    );

    INSERT INTO invoice_validations (
        invoice_id, line_item_id, expected_rate, invoiced_rate, rate_difference,
        expected_amount, invoiced_amount, amount_difference, discrepancy_type, is_discrepancy,
        validation_notes
    ) VALUES (
        v_invoice_id_1,
        (SELECT id FROM invoice_line_items WHERE invoice_id = v_invoice_id_1 AND line_number = 2),
        150.00, 150.00, 0.00, 150.00, 150.00, 0.00, null, false,
        'Documentation fee matches contracted rate'
    );

    RAISE NOTICE 'Sample invoice data created successfully for ACME Logistics!';
    RAISE NOTICE 'Created 4 invoices with line items and validations';

END $$;


-- =====================================================
-- SECTION 5: AUDIT FUNCTION & TRIGGER RESTORE
-- =====================================================

-- Update audit function to handle null user_id during seeding
CREATE OR REPLACE FUNCTION public.audit_invoice_changes()
RETURNS trigger AS $$
BEGIN
    INSERT INTO public.invoice_audit_trail (
        invoice_id, table_name, record_id, action, changed_data, user_id
    ) VALUES (
        COALESCE(NEW.id, OLD.id),
        TG_TABLE_NAME,
        COALESCE(NEW.id::text, OLD.id::text),
        TG_OP,
        CASE
            WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD)
            WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW))
            ELSE to_jsonb(NEW)
        END,
        COALESCE(auth.uid(), 'a3000000-0000-0000-0000-000000000003'::uuid)
    );
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- Re-enable audit triggers (INSERT and UPDATE only, not DELETE — DELETE is
-- tracked via system_audit_log to avoid FK violations on invoice_audit_trail)
CREATE TRIGGER audit_invoices_trigger
    AFTER INSERT OR UPDATE ON public.invoices
    FOR EACH ROW EXECUTE FUNCTION public.audit_invoice_changes();

CREATE TRIGGER audit_invoice_validations_trigger
    AFTER INSERT OR UPDATE ON public.invoice_validations
    FOR EACH ROW EXECUTE FUNCTION public.audit_invoice_changes();


-- =====================================================
-- SECTION 6: VERIFICATION
-- =====================================================

SELECT COUNT(*) as total_service_types FROM public.service_types;
SELECT COUNT(*) as total_charge_codes FROM public.charge_codes;
SELECT COUNT(*) as total_countries FROM public.unlocode_countries;
SELECT COUNT(*) as total_locations FROM public.unlocode_locations;

DO $$
BEGIN
    RAISE NOTICE 'Trizel AI seed data loaded successfully!';
    RAISE NOTICE 'Total transport modes: %', (SELECT COUNT(*) FROM public.transport_modes);
    RAISE NOTICE 'Total container types: %', (SELECT COUNT(*) FROM public.container_types);
    RAISE NOTICE 'Total mappings: %', (SELECT COUNT(*) FROM public.transport_mode_container_mappings);
END $$;
