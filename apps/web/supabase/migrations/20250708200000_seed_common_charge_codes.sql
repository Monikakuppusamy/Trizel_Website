-- Seed common charge codes for rate cards
-- These are the charge codes used in the CSV template
-- Based on the actual charge_codes table structure

-- Insert charges matching the CSV template columns
-- First, insert the ones that appear in our rate card CSV template

-- THC Origin
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (1024, 'THC Origin', 'THC Origin (Terminal Handling)', 'Terminal Handling Charges at Origin', 'ORG', true)
ON CONFLICT (charge_code) DO NOTHING;

-- Documentation Fee  
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (1027, 'Documentation Fee', 'Documentation Fee', 'Carrier SI handling, coordination with carriers to issue carrier BL at origin and release in destination, FCR or HBL issuance, coordination with vendor to collect, validate and send documents to Essity and Essity nominated broker in destination.', 'ORG', true)
ON CONFLICT (charge_code) DO NOTHING;

-- Base Rate (Ocean Freight)
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (2003, 'Base Rate', 'Ocean Freight - 20GP', 'Carrier charge for handling transportation of cargo from the first port of loading to the final port of discharge', 'PTP', true),
  (2005, 'Base Rate 40GP', 'Ocean Freight - 40GP', 'Carrier charge for handling transportation of cargo from the first port of loading to the final port of discharge', 'PTP', true),
  (2006, 'Base Rate 40HC', 'Ocean Freight - 40HC', 'Carrier charge for handling transportation of cargo from the first port of loading to the final port of discharge', 'PTP', true)
ON CONFLICT (charge_code) DO NOTHING;

-- BAF (Bunker Adjustment Factor)
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (2008, 'BAF', 'Bunker Adjustment Factor', 'Carrier charge to compensate for fluctuations in the price of vessel fuel (bunker)', 'PTP', true)
ON CONFLICT (charge_code) DO NOTHING;

-- CAF (Currency Adjustment Factor)
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (4008, 'CAF', 'Currency Adjustment Factor', 'Carrier charge applied to offset losses or gains resulting from fluctuations in currency exchange rates', 'MGMT', true)
ON CONFLICT (charge_code) DO NOTHING;

-- PSS (Peak Season Surcharge)
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (2014, 'PSS', 'Congestion Surcharge', 'Surcharge for port or inland congestion', 'PTP', true)
ON CONFLICT (charge_code) DO NOTHING;

-- THC Destination
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (2023, 'THC Destination', 'Destination Terminal Handling Charge', 'Shipping line charges at discharge terminal', 'DEST', true)
ON CONFLICT (charge_code) DO NOTHING;

-- Customs Clearance
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (3031, 'Customs Clearance', 'Customs Clearance', 'Charge for arranging customs clearance of cargo', 'DEST', true)
ON CONFLICT (charge_code) DO NOTHING;

-- Security Fee (ISPS)
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (2010, 'Security Fee', 'ISPS / Security Charge', 'Charge imposed by carrier or terminal to recover costs related to making ships compliant with the International Ship and Port Facility Security (ISPS) Code', 'PTP', true)
ON CONFLICT (charge_code) DO NOTHING;

-- Other Charges
INSERT INTO public.charge_codes (charge_code, charge_name, charge_display_name, description, segment, is_active)
VALUES 
  (4027, 'Other Charges', 'SCM - Other', 'Other Charges related to SCM services', 'MGMT', true)
ON CONFLICT (charge_code) DO NOTHING;