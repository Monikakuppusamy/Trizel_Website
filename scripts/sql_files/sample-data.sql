-- Sample data for testing InAudit dashboard
-- Run this manually in your Supabase SQL editor after creating a team account

-- Note: Replace 'd2bd472e-759f-4947-b214-e42c62b35c8a' with actual account ID from your team

-- Insert sample carriers
INSERT INTO public.carriers (account_id, carrier_name, description, created_by) VALUES
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'Maersk Line', 'Global container shipping company', auth.uid()),
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'COSCO Shipping', 'Chinese state-owned shipping company', auth.uid()),
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'Emirates SkyCargo', 'Air cargo division of Emirates', auth.uid());

-- Insert sample organizations  
INSERT INTO public.organizations (account_id, org_name, city, country, created_by) VALUES
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'ABC Manufacturing Co.', 'Los Angeles', 'USA', auth.uid()),
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'Global Trading Ltd.', 'Singapore', 'Singapore', auth.uid()),
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'European Imports Inc.', 'Hamburg', 'Germany', auth.uid());

-- Insert sample service types
INSERT INTO public.service_types (account_id, service_type, description, created_by) VALUES
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'FCL', 'Full Container Load', auth.uid()),
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'LCL', 'Less than Container Load', auth.uid()),
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'Air Freight', 'Air cargo shipment', auth.uid());

-- Insert sample activities (charge types)
INSERT INTO public.activities (account_id, activity_name, description, category, created_by) VALUES
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'Ocean Freight', 'Main ocean transportation charge', 'Transportation', auth.uid()),
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'Documentation Fee', 'Bill of lading and documentation', 'Documentation', auth.uid()),
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'Terminal Handling', 'Container terminal charges', 'Handling', auth.uid()),
('d2bd472e-759f-4947-b214-e42c62b35c8a', 'Container Freight Station', 'CFS charges', 'Handling', auth.uid());

-- Get IDs for relationships (you'll need to update these with actual IDs)
-- First, create some sample invoices
INSERT INTO public.invoices (
    account_id, 
    invoice_number, 
    bol_number, 
    booking_date, 
    bol_date, 
    invoice_date,
    carrier_id,
    organization_id,
    currency_id,
    total_amount,
    status,
    email_subject,
    email_sender,
    email_received_at,
    created_by
) VALUES
(
    'd2bd472e-759f-4947-b214-e42c62b35c8a',
    'INV-2023-04-15',
    'BOL7824692', 
    '2023-03-28',
    '2023-04-10',
    '2023-04-15',
    (SELECT id FROM public.carriers WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND carrier_name = 'Maersk Line' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND org_name = 'ABC Manufacturing Co.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    4850.75,
    'discrepancy_found',
    'Invoice for shipment BOL7824692',
    'billing@maersk.com',
    '2023-04-15 09:23:00',
    auth.uid()
),
(
    'd2bd472e-759f-4947-b214-e42c62b35c8a',
    'INV-2023-04-12',
    'AWB5698741',
    '2023-04-08',
    '2023-04-10',
    '2023-04-12',
    (SELECT id FROM public.carriers WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND carrier_name = 'Emirates SkyCargo' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND org_name = 'Global Trading Ltd.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    3250.50,
    'approved',
    'Air freight invoice AWB5698741',
    'cargo@emirates.com',
    '2023-04-12 14:30:00',
    auth.uid()
),
(
    'd2bd472e-759f-4947-b214-e42c62b35c8a',
    'INV-2023-04-10',
    'BOL4587123',
    '2023-04-05',
    '2023-04-08',
    '2023-04-10',
    (SELECT id FROM public.carriers WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND carrier_name = 'COSCO Shipping' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND org_name = 'European Imports Inc.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'EUR' LIMIT 1),
    7850.25,
    'disputed',
    'Container shipment invoice',
    'billing@cosco.com',
    '2023-04-10 11:15:00',
    auth.uid()
),
(
    'd2bd472e-759f-4947-b214-e42c62b35c8a',
    'INV-2023-04-08',
    'BOL3698521',
    '2023-04-03',
    '2023-04-06',
    '2023-04-08',
    (SELECT id FROM public.carriers WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND carrier_name = 'Maersk Line' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND org_name = 'ABC Manufacturing Co.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    2950.00,
    'received',
    'New shipment invoice',
    'billing@maersk.com',
    '2023-04-08 16:45:00',
    auth.uid()
),
(
    'd2bd472e-759f-4947-b214-e42c62b35c8a',
    'INV-2023-04-05',
    'BOL1478523',
    '2023-03-30',
    '2023-04-02',
    '2023-04-05',
    (SELECT id FROM public.carriers WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND carrier_name = 'COSCO Shipping' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND org_name = 'Global Trading Ltd.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    6450.75,
    'approved',
    'Monthly shipment charges',
    'billing@cosco.com',
    '2023-04-05 10:20:00',
    auth.uid()
);

-- Insert sample line items for the first invoice (INV-2023-04-15) with discrepancies
INSERT INTO public.invoice_line_items (
    invoice_id,
    line_number,
    activity_id,
    description,
    quantity,
    unit_rate,
    total_amount,
    currency_id,
    unit_of_measurement_id,
    service_type_id
) VALUES
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    1,
    (SELECT id FROM public.activities WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND activity_name = 'Ocean Freight' LIMIT 1),
    'Ocean Freight',
    2,
    1250.00,
    2500.00,
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    (SELECT id FROM public.units_of_measurement WHERE unit_of_measurement = 'TEU' LIMIT 1),
    (SELECT id FROM public.service_types WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND service_type = 'FCL' LIMIT 1)
),
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    2,
    (SELECT id FROM public.activities WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND activity_name = 'Documentation Fee' LIMIT 1),
    'Documentation Fee',
    1,
    150.00,
    150.00,
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    (SELECT id FROM public.units_of_measurement WHERE unit_of_measurement = 'EACH' LIMIT 1),
    (SELECT id FROM public.service_types WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND service_type = 'FCL' LIMIT 1)
),
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    3,
    (SELECT id FROM public.activities WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND activity_name = 'Terminal Handling' LIMIT 1),
    'Terminal Handling',
    2,
    300.00,
    600.00,
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    (SELECT id FROM public.units_of_measurement WHERE unit_of_measurement = 'TEU' LIMIT 1),
    (SELECT id FROM public.service_types WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND service_type = 'FCL' LIMIT 1)
),
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    4,
    (SELECT id FROM public.activities WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND activity_name = 'Container Freight Station' LIMIT 1),
    'Container Freight Station',
    2,
    450.00,
    900.00,
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    (SELECT id FROM public.units_of_measurement WHERE unit_of_measurement = 'TEU' LIMIT 1),
    (SELECT id FROM public.service_types WHERE account_id = 'd2bd472e-759f-4947-b214-e42c62b35c8a' AND service_type = 'FCL' LIMIT 1)
);

-- Insert sample validations with discrepancies for the first invoice
INSERT INTO public.invoice_validations (
    invoice_id,
    line_item_id,
    expected_rate,
    invoiced_rate,
    rate_difference,
    expected_amount,
    invoiced_amount,
    amount_difference,
    discrepancy_type,
    is_discrepancy,
    validation_notes
) VALUES
-- Ocean Freight discrepancy
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    (SELECT id FROM public.invoice_line_items WHERE invoice_id = (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1) AND line_number = 1 LIMIT 1),
    1200.00,
    1250.00,
    50.00,
    2400.00,
    2500.00,
    100.00,
    'rate_mismatch',
    true,
    'Rate higher than contracted amount'
),
-- Documentation Fee - no discrepancy
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    (SELECT id FROM public.invoice_line_items WHERE invoice_id = (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1) AND line_number = 2 LIMIT 1),
    150.00,
    150.00,
    0.00,
    150.00,
    150.00,
    0.00,
    null,
    false,
    'Rate matches contract'
),
-- Terminal Handling discrepancy
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    (SELECT id FROM public.invoice_line_items WHERE invoice_id = (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1) AND line_number = 3 LIMIT 1),
    275.00,
    300.00,
    25.00,
    550.00,
    600.00,
    50.00,
    'rate_mismatch',
    true,
    'Terminal handling rate exceeds contract'
),
-- Container Freight Station - no discrepancy  
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    (SELECT id FROM public.invoice_line_items WHERE invoice_id = (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1) AND line_number = 4 LIMIT 1),
    450.00,
    450.00,
    0.00,
    900.00,
    900.00,
    0.00,
    null,
    false,
    'Rate matches contract'
);

-- Setup email ingestion for the account
SELECT public.setup_email_ingestion('d2bd472e-759f-4947-b214-e42c62b35c8a');

-- Add some sample audit trail entries
INSERT INTO public.invoice_audit_trail (
    invoice_id,
    table_name,
    record_id,
    action,
    changed_data,
    user_id
) VALUES
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    'invoices',
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1)::text,
    'INSERT',
    '{"status": "received"}',
    auth.uid()
),
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1),
    'invoices',
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' LIMIT 1)::text,
    'UPDATE',
    '{"old": {"status": "received"}, "new": {"status": "discrepancy_found"}}',
    auth.uid()
);

-- Instructions for use:
-- 1. Create a team account in your app first
-- 2. Copy the account ID from the accounts table  
-- 3. Replace 'd2bd472e-759f-4947-b214-e42c62b35c8a' in this file with the actual UUID
-- 4. Run this script in Supabase SQL editor
-- 5. Visit /home/{team-slug}/invoices to see the dashboard
