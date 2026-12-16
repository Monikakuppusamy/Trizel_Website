/*
 * -------------------------------------------------------
 * Section: InAudit Seed Data
 * Sample data for testing the InAudit freight invoice management system
 * -------------------------------------------------------
 */

-- Insert sample countries
INSERT INTO public.countries (country_code, country_name) VALUES
  ('USA', 'United States'),
  ('CHN', 'China'),
  ('DEU', 'Germany'),
  ('JPN', 'Japan'),
  ('GBR', 'United Kingdom')
ON CONFLICT (country_code) DO NOTHING;

-- Insert sample locations
INSERT INTO public.locations (location_code, description, country_id) VALUES
  ('SHANGHAI', 'Shanghai, China', (SELECT id FROM public.countries WHERE country_code = 'CHN')),
  ('LOSANGELES', 'Los Angeles, USA', (SELECT id FROM public.countries WHERE country_code = 'USA')),
  ('HAMBURG', 'Hamburg, Germany', (SELECT id FROM public.countries WHERE country_code = 'DEU')),
  ('TOKYO', 'Tokyo, Japan', (SELECT id FROM public.countries WHERE country_code = 'JPN')),
  ('FELIXSTOWE', 'Felixstowe, UK', (SELECT id FROM public.countries WHERE country_code = 'GBR'))
ON CONFLICT (location_code) DO NOTHING;

-- Insert sample container sizes
INSERT INTO public.container_sizes (container_size, description) VALUES
  ('20GP', '20-foot General Purpose Container'),
  ('40GP', '40-foot General Purpose Container'),
  ('40HC', '40-foot High Cube Container'),
  ('45HC', '45-foot High Cube Container')
ON CONFLICT (container_size) DO NOTHING;

-- Insert sample units of measurement
INSERT INTO public.units_of_measurement (unit_of_measurement, description) VALUES
  ('TEU', 'Twenty-foot Equivalent Unit'),
  ('CBM', 'Cubic Meter'),
  ('KG', 'Kilogram'),
  ('LB', 'Pound'),
  ('LOT', 'Lot/Shipment'),
  ('UNIT', 'Unit/Piece')
ON CONFLICT (unit_of_measurement) DO NOTHING;

-- Insert sample currencies
INSERT INTO public.currencies (currency_code, description) VALUES
  ('USD', 'US Dollar'),
  ('EUR', 'Euro'),
  ('GBP', 'British Pound'),
  ('JPY', 'Japanese Yen'),
  ('CNY', 'Chinese Yuan')
ON CONFLICT (currency_code) DO NOTHING;

-- Insert sample incoterms
INSERT INTO public.inco_terms (incoterm_code, description) VALUES
  ('FOB', 'Free On Board'),
  ('CIF', 'Cost, Insurance and Freight'),
  ('EXW', 'Ex Works'),
  ('DDP', 'Delivered Duty Paid'),
  ('CFR', 'Cost and Freight')
ON CONFLICT (incoterm_code) DO NOTHING;

-- Insert sample transport modes
INSERT INTO public.transport_modes (transport_mode, description) VALUES
  ('sea', 'Sea freight transportation'),
  ('air', 'Air freight transportation'),
  ('road', 'Road freight transportation'),
  ('rail', 'Rail freight transportation'),
  ('multimodal', 'Multiple modes of transportation')
ON CONFLICT (transport_mode) DO NOTHING;

-- Insert sample global carriers
INSERT INTO public.carriers (carrier_code, carrier_name, description)
VALUES
  ('MAEU', 'Maersk Line', 'Global container shipping company'),
  ('EMC', 'Evergreen Marine', 'Taiwanese container transportation and shipping company'),
  ('ONE', 'Ocean Network Express', 'Japanese container shipping company'),
  ('MSC', 'Mediterranean Shipping Company', 'Swiss-Italian international shipping line'),
  ('CMA', 'CMA CGM', 'French container transportation and shipping company')
ON CONFLICT (carrier_code) DO NOTHING;

-- Function to create sample data for a specific account
CREATE OR REPLACE FUNCTION public.create_sample_invoice_data(target_account_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  carrier_id uuid;
  organization_id uuid;
  activity_ocean_freight_id uuid;
  activity_doc_fee_id uuid;
  activity_thc_id uuid;
  invoice_id uuid;
  line_item_1_id uuid;
  line_item_2_id uuid;
  line_item_3_id uuid;
  usd_currency_id uuid;
  teu_unit_id uuid;
  lot_unit_id uuid;
BEGIN
  -- Get currency and unit IDs
  SELECT id INTO usd_currency_id FROM public.currencies WHERE currency_code = 'USD';
  SELECT id INTO teu_unit_id FROM public.units_of_measurement WHERE unit_of_measurement = 'TEU';
  SELECT id INTO lot_unit_id FROM public.units_of_measurement WHERE unit_of_measurement = 'LOT';

  -- Create sample carrier
  INSERT INTO public.carriers (account_id, carrier_name, description)
  VALUES (target_account_id, 'Ocean Freight Inc.', 'Major ocean freight carrier')
  RETURNING id INTO carrier_id;

  -- Create sample organization
  INSERT INTO public.organizations (
    account_id, org_name, org_street_address_1, city, state, country,
    contact_first_name, contact_last_name, email_address, phone_number
  ) VALUES (
    target_account_id, 'Acme Shipping Co.', '123 Harbor Blvd', 'Los Angeles', 'CA', 'USA',
    'John', 'Smith', 'john.smith@acme.com', '+1-555-0123'
  ) RETURNING id INTO organization_id;

  -- Create sample activities
  INSERT INTO public.activities (account_id, activity_name, description, category, sub_category)
  VALUES 
    (target_account_id, 'Ocean Freight', 'Main ocean freight charges', 'Transportation', 'Ocean'),
    (target_account_id, 'Documentation Fee', 'Document processing fees', 'Administrative', 'Documentation'),
    (target_account_id, 'Terminal Handling', 'Terminal handling charges', 'Port Charges', 'Handling')
  RETURNING id INTO activity_ocean_freight_id;
  
  SELECT id INTO activity_doc_fee_id FROM public.activities 
  WHERE account_id = target_account_id AND activity_name = 'Documentation Fee';
  
  SELECT id INTO activity_thc_id FROM public.activities 
  WHERE account_id = target_account_id AND activity_name = 'Terminal Handling';

  -- Create sample invoice
  INSERT INTO public.invoices (
    account_id, invoice_number, bol_number, awb_number,
    booking_date, bol_date, invoice_date,
    carrier_id, organization_id, currency_id,
    total_amount, status,
    email_subject, email_sender, email_received_at,
    file_name, file_type, processing_notes
  ) VALUES (
    target_account_id, 'INV-2024-001', 'BOL7824692', NULL,
    '2024-01-10'::date, '2024-01-12'::date, '2024-01-15'::date,
    carrier_id, organization_id, usd_currency_id,
    4850.75, 'discrepancy_found',
    'Invoice INV-2024-001 from Ocean Freight Inc.', 'billing@oceanfreight.com', 
    '2024-01-16T10:30:00Z'::timestamptz,
    'INV-2024-001.pdf', 'application/pdf',
    'Invoice received via email integration. Validation completed with discrepancies found.'
  ) RETURNING id INTO invoice_id;

  -- Create sample line items
  INSERT INTO public.invoice_line_items (
    invoice_id, line_number, activity_id, description,
    quantity, unit_rate, total_amount, currency_id, unit_of_measurement_id
  ) VALUES 
    (invoice_id, 1, activity_ocean_freight_id, 'Ocean Freight - Shanghai to Los Angeles',
     2, 1250.00, 2500.00, usd_currency_id, teu_unit_id),
    (invoice_id, 2, activity_doc_fee_id, 'Documentation Processing Fee',
     1, 150.00, 150.00, usd_currency_id, lot_unit_id),
    (invoice_id, 3, activity_thc_id, 'Terminal Handling Charges',
     2, 300.00, 600.00, usd_currency_id, teu_unit_id)
  RETURNING id INTO line_item_1_id;

  SELECT id INTO line_item_2_id FROM public.invoice_line_items 
  WHERE invoice_id = invoice_id AND line_number = 2;
  
  SELECT id INTO line_item_3_id FROM public.invoice_line_items 
  WHERE invoice_id = invoice_id AND line_number = 3;

  -- Create sample validations (with discrepancies)
  INSERT INTO public.invoice_validations (
    invoice_id, line_item_id, expected_rate, invoiced_rate,
    rate_difference, expected_amount, invoiced_amount, amount_difference,
    discrepancy_type, is_discrepancy, validation_notes
  ) VALUES 
    (invoice_id, line_item_1_id, 1200.00, 1250.00, 50.00, 2400.00, 2500.00, 100.00,
     'rate_mismatch', true, 'Rate higher than contracted rate of $1,200 per TEU'),
    (invoice_id, line_item_2_id, 150.00, 150.00, 0.00, 150.00, 150.00, 0.00,
     NULL, false, 'Rate matches expected documentation fee'),
    (invoice_id, line_item_3_id, 275.00, 300.00, 25.00, 550.00, 600.00, 50.00,
     'rate_mismatch', true, 'Terminal handling rate higher than expected $275 per TEU');

  -- Create sample audit trail entries
  INSERT INTO public.invoice_audit_trail (
    invoice_id, table_name, record_id, action, changed_data, user_id
  ) VALUES 
    (invoice_id, 'invoices', invoice_id::text, 'INSERT', 
     jsonb_build_object('status', 'received', 'source', 'email_integration'), 
     auth.uid()),
    (invoice_id, 'invoices', invoice_id::text, 'UPDATE',
     jsonb_build_object('old_status', 'received', 'new_status', 'processing'),
     auth.uid()),
    (invoice_id, 'invoice_validations', line_item_1_id::text, 'INSERT',
     jsonb_build_object('discrepancy_found', true, 'amount_difference', 100.00),
     auth.uid()),
    (invoice_id, 'invoices', invoice_id::text, 'UPDATE',
     jsonb_build_object('old_status', 'processing', 'new_status', 'discrepancy_found'),
     auth.uid());

  RAISE NOTICE 'Sample invoice data created successfully for account %', target_account_id;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.create_sample_invoice_data(uuid) TO authenticated;

-- Create sample comments table if it doesn't exist
CREATE TABLE IF NOT EXISTS public.invoice_comments (
    id uuid DEFAULT extensions.uuid_generate_v4() PRIMARY KEY,
    invoice_id uuid REFERENCES public.invoices(id) ON DELETE CASCADE NOT NULL,
    line_item_id uuid REFERENCES public.invoice_line_items(id) ON DELETE CASCADE,
    comment_type varchar(20) NOT NULL CHECK (comment_type IN ('general', 'discrepancy', 'approval', 'system')),
    content text NOT NULL,
    is_pinned boolean DEFAULT false NOT NULL,
    created_at timestamptz DEFAULT current_timestamp NOT NULL,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Enable RLS on comments table
ALTER TABLE public.invoice_comments ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for comments
CREATE POLICY "invoice_comments_select" ON public.invoice_comments 
FOR SELECT TO authenticated USING (
    EXISTS (
        SELECT 1 FROM public.invoices i 
        WHERE i.id = invoice_comments.invoice_id 
        AND (
            public.has_permission(auth.uid(), i.account_id, 'invoices.view'::app_permissions) OR
            public.has_role_on_account(i.account_id)
        )
    )
);

CREATE POLICY "invoice_comments_insert" ON public.invoice_comments 
FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.invoices i 
        WHERE i.id = invoice_comments.invoice_id 
        AND (
            public.has_permission(auth.uid(), i.account_id, 'invoices.process'::app_permissions) OR
            public.has_role_on_account(i.account_id)
        )
    )
);

CREATE POLICY "invoice_comments_update" ON public.invoice_comments 
FOR UPDATE TO authenticated USING (
    created_by = auth.uid() OR
    EXISTS (
        SELECT 1 FROM public.invoices i 
        WHERE i.id = invoice_comments.invoice_id 
        AND (
            public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) OR
            public.is_account_owner(i.account_id)
        )
    )
);

-- Create discrepancy resolutions table if it doesn't exist
CREATE TABLE IF NOT EXISTS public.discrepancy_resolutions (
    id uuid DEFAULT extensions.uuid_generate_v4() PRIMARY KEY,
    invoice_id uuid REFERENCES public.invoices(id) ON DELETE CASCADE NOT NULL,
    line_item_id uuid REFERENCES public.invoice_line_items(id) ON DELETE CASCADE NOT NULL,
    resolution_type varchar(20) NOT NULL CHECK (resolution_type IN ('accept_invoiced', 'accept_expected', 'negotiate_rate', 'dispute_charge')),
    resolved_rate decimal(10,2),
    resolution_notes text,
    impact_amount decimal(15,2) DEFAULT 0 NOT NULL,
    status varchar(20) DEFAULT 'pending' NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at timestamptz DEFAULT current_timestamp NOT NULL,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at timestamptz,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Enable RLS on resolutions table
ALTER TABLE public.discrepancy_resolutions ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for resolutions
CREATE POLICY "discrepancy_resolutions_select" ON public.discrepancy_resolutions 
FOR SELECT TO authenticated USING (
    EXISTS (
        SELECT 1 FROM public.invoices i 
        WHERE i.id = discrepancy_resolutions.invoice_id 
        AND (
            public.has_permission(auth.uid(), i.account_id, 'invoices.view'::app_permissions) OR
            public.has_role_on_account(i.account_id)
        )
    )
);

CREATE POLICY "discrepancy_resolutions_insert" ON public.discrepancy_resolutions 
FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.invoices i 
        WHERE i.id = discrepancy_resolutions.invoice_id 
        AND (
            public.has_permission(auth.uid(), i.account_id, 'invoices.approve'::app_permissions) OR
            public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) OR
            public.is_account_owner(i.account_id)
        )
    )
);

CREATE POLICY "discrepancy_resolutions_update" ON public.discrepancy_resolutions 
FOR UPDATE TO authenticated USING (
    created_by = auth.uid() OR
    EXISTS (
        SELECT 1 FROM public.invoices i 
        WHERE i.id = discrepancy_resolutions.invoice_id 
        AND (
            public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) OR
            public.is_account_owner(i.account_id)
        )
    )
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_invoice_comments_invoice_id ON public.invoice_comments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_comments_created_at ON public.invoice_comments(created_at);
CREATE INDEX IF NOT EXISTS idx_discrepancy_resolutions_invoice_id ON public.discrepancy_resolutions(invoice_id);
CREATE INDEX IF NOT EXISTS idx_discrepancy_resolutions_status ON public.discrepancy_resolutions(status); 