-- Fixed Sample data for testing InAudit dashboard
-- Run this in Supabase SQL Editor after creating a team account

-- INSTRUCTIONS:
-- 1. Replace '5deaa894-2094-4da3-b4fd-1fada0809d1c' with your actual team account UUID
-- 2. Replace '31a03e74-1639-45b6-bfa7-77447f1a4762' with your actual user ID UUID (from auth.users table)
-- 3. Run this entire script in Supabase SQL Editor

-- Temporarily disable audit triggers to avoid auth.uid() issues
-- DROP TRIGGER IF EXISTS audit_invoices_trigger ON public.invoices;
-- DROP TRIGGER IF EXISTS audit_invoice_validations_trigger ON public.invoice_validations;

-- Insert sample carriers
INSERT INTO public.carriers (account_id, carrier_name, description, created_by) VALUES
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'Maersk Line', 'Global container shipping company', '31a03e74-1639-45b6-bfa7-77447f1a4762'),
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'COSCO Shipping', 'Chinese state-owned shipping company', '31a03e74-1639-45b6-bfa7-77447f1a4762'),
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'Emirates SkyCargo', 'Air cargo division of Emirates', '31a03e74-1639-45b6-bfa7-77447f1a4762');

-- Insert sample organizations  
INSERT INTO public.organizations (account_id, org_name, city, country, created_by) VALUES
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'ABC Manufacturing Co.', 'Los Angeles', 'USA', '31a03e74-1639-45b6-bfa7-77447f1a4762'),
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'Global Trading Ltd.', 'Singapore', 'Singapore', '31a03e74-1639-45b6-bfa7-77447f1a4762'),
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'European Imports Inc.', 'Hamburg', 'Germany', '31a03e74-1639-45b6-bfa7-77447f1a4762');

-- Insert sample service types
INSERT INTO public.service_types (account_id, service_type, description, created_by) VALUES
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'FCL', 'Full Container Load', '31a03e74-1639-45b6-bfa7-77447f1a4762'),
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'LCL', 'Less than Container Load', '31a03e74-1639-45b6-bfa7-77447f1a4762'),
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'Air Freight', 'Air cargo shipment', '31a03e74-1639-45b6-bfa7-77447f1a4762');

-- Insert sample activities (charge types)
INSERT INTO public.activities (account_id, activity_name, description, category, created_by) VALUES
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'Ocean Freight', 'Main ocean transportation charge', 'Transportation', '31a03e74-1639-45b6-bfa7-77447f1a4762'),
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'Documentation Fee', 'Bill of lading and documentation', 'Documentation', '31a03e74-1639-45b6-bfa7-77447f1a4762'),
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'Terminal Handling', 'Container terminal charges', 'Handling', '31a03e74-1639-45b6-bfa7-77447f1a4762'),
('5deaa894-2094-4da3-b4fd-1fada0809d1c', 'Container Freight Station', 'CFS charges', 'Handling', '31a03e74-1639-45b6-bfa7-77447f1a4762');

-- Create some sample invoices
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
    '5deaa894-2094-4da3-b4fd-1fada0809d1c',
    'INV-2023-04-15',
    'BOL7824692', 
    '2023-03-28',
    '2023-04-10',
    '2023-04-15',
    (SELECT id FROM public.carriers WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND carrier_name = 'Maersk Line' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND org_name = 'ABC Manufacturing Co.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    4850.75,
    'discrepancy_found',
    'Invoice for shipment BOL7824692',
    'billing@maersk.com',
    '2023-04-15 09:23:00',
    '31a03e74-1639-45b6-bfa7-77447f1a4762'
),
(
    '5deaa894-2094-4da3-b4fd-1fada0809d1c',
    'INV-2023-04-12',
    'AWB5698741',
    '2023-04-08',
    '2023-04-10',
    '2023-04-12',
    (SELECT id FROM public.carriers WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND carrier_name = 'Emirates SkyCargo' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND org_name = 'Global Trading Ltd.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    3250.50,
    'approved',
    'Air freight invoice AWB5698741',
    'cargo@emirates.com',
    '2023-04-12 14:30:00',
    '31a03e74-1639-45b6-bfa7-77447f1a4762'
),
(
    '5deaa894-2094-4da3-b4fd-1fada0809d1c',
    'INV-2023-04-10',
    'BOL4587123',
    '2023-04-05',
    '2023-04-08',
    '2023-04-10',
    (SELECT id FROM public.carriers WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND carrier_name = 'COSCO Shipping' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND org_name = 'European Imports Inc.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'EUR' LIMIT 1),
    7850.25,
    'disputed',
    'Container shipment invoice',
    'billing@cosco.com',
    '2023-04-10 11:15:00',
    '31a03e74-1639-45b6-bfa7-77447f1a4762'
),
(
    '5deaa894-2094-4da3-b4fd-1fada0809d1c',
    'INV-2023-04-08',
    'BOL3698521',
    '2023-04-03',
    '2023-04-06',
    '2023-04-08',
    (SELECT id FROM public.carriers WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND carrier_name = 'Maersk Line' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND org_name = 'ABC Manufacturing Co.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    2950.00,
    'received',
    'New shipment invoice',
    'billing@maersk.com',
    '2023-04-08 16:45:00',
    '31a03e74-1639-45b6-bfa7-77447f1a4762'
),
(
    '5deaa894-2094-4da3-b4fd-1fada0809d1c',
    'INV-2023-04-05',
    'BOL1478523',
    '2023-03-30',
    '2023-04-02',
    '2023-04-05',
    (SELECT id FROM public.carriers WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND carrier_name = 'COSCO Shipping' LIMIT 1),
    (SELECT id FROM public.organizations WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND org_name = 'Global Trading Ltd.' LIMIT 1),
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    6450.75,
    'approved',
    'Monthly shipment charges',
    'billing@cosco.com',
    '2023-04-05 10:20:00',
    '31a03e74-1639-45b6-bfa7-77447f1a4762'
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
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1),
    1,
    (SELECT id FROM public.activities WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND activity_name = 'Ocean Freight' LIMIT 1),
    'Ocean Freight',
    2,
    1250.00,
    2500.00,
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    (SELECT id FROM public.units_of_measurement WHERE unit_of_measurement = 'TEU' LIMIT 1),
    (SELECT id FROM public.service_types WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND service_type = 'FCL' LIMIT 1)
),
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1),
    2,
    (SELECT id FROM public.activities WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND activity_name = 'Documentation Fee' LIMIT 1),
    'Documentation Fee',
    1,
    150.00,
    150.00,
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    (SELECT id FROM public.units_of_measurement WHERE unit_of_measurement = 'EACH' LIMIT 1),
    (SELECT id FROM public.service_types WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND service_type = 'FCL' LIMIT 1)
),
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1),
    3,
    (SELECT id FROM public.activities WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND activity_name = 'Terminal Handling' LIMIT 1),
    'Terminal Handling',
    2,
    300.00,
    600.00,
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    (SELECT id FROM public.units_of_measurement WHERE unit_of_measurement = 'TEU' LIMIT 1),
    (SELECT id FROM public.service_types WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND service_type = 'FCL' LIMIT 1)
),
(
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1),
    4,
    (SELECT id FROM public.activities WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND activity_name = 'Container Freight Station' LIMIT 1),
    'Container Freight Station',
    2,
    450.00,
    900.00,
    (SELECT id FROM public.currencies WHERE currency_code = 'USD' LIMIT 1),
    (SELECT id FROM public.units_of_measurement WHERE unit_of_measurement = 'TEU' LIMIT 1),
    (SELECT id FROM public.service_types WHERE account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' AND service_type = 'FCL' LIMIT 1)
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
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1),
    (SELECT id FROM public.invoice_line_items WHERE invoice_id = (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1) AND line_number = 1 LIMIT 1),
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
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1),
    (SELECT id FROM public.invoice_line_items WHERE invoice_id = (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1) AND line_number = 2 LIMIT 1),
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
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1),
    (SELECT id FROM public.invoice_line_items WHERE invoice_id = (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1) AND line_number = 3 LIMIT 1),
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
    (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1),
    (SELECT id FROM public.invoice_line_items WHERE invoice_id = (SELECT id FROM public.invoices WHERE invoice_number = 'INV-2023-04-15' AND account_id = '5deaa894-2094-4da3-b4fd-1fada0809d1c' LIMIT 1) AND line_number = 4 LIMIT 1),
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

-- Re-enable audit triggers
CREATE TRIGGER audit_invoices_trigger
    AFTER INSERT OR UPDATE OR DELETE ON public.invoices
    FOR EACH ROW EXECUTE FUNCTION public.audit_invoice_changes();

CREATE TRIGGER audit_invoice_validations_trigger
    AFTER INSERT OR UPDATE OR DELETE ON public.invoice_validations
    FOR EACH ROW EXECUTE FUNCTION public.audit_invoice_changes();

-- Success message
SELECT 'Sample data inserted successfully! Visit /home/{team-slug}/invoices to see your dashboard.' as message;
