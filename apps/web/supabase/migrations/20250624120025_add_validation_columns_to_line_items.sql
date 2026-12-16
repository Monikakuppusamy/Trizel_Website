-- =====================================================
-- ADD VALIDATION COLUMNS TO INVOICE LINE ITEMS
-- These columns are needed for rate validation engine
-- =====================================================

-- Add missing columns for rate validation
ALTER TABLE public.invoice_line_items 
ADD COLUMN IF NOT EXISTS charge_code_id UUID REFERENCES public.charge_codes(id),
ADD COLUMN IF NOT EXISTS uom VARCHAR(50),
ADD COLUMN IF NOT EXISTS rate DECIMAL(12,2),
ADD COLUMN IF NOT EXISTS origin_location VARCHAR(10),
ADD COLUMN IF NOT EXISTS destination_location VARCHAR(10),
ADD COLUMN IF NOT EXISTS port_of_loading VARCHAR(10),
ADD COLUMN IF NOT EXISTS port_of_discharge VARCHAR(10),
ADD COLUMN IF NOT EXISTS service_scope VARCHAR(50);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_line_items_charge_code ON public.invoice_line_items(charge_code_id);
CREATE INDEX IF NOT EXISTS idx_line_items_origin_dest ON public.invoice_line_items(origin_location, destination_location);
CREATE INDEX IF NOT EXISTS idx_line_items_ports ON public.invoice_line_items(port_of_loading, port_of_discharge);

-- Add comment
COMMENT ON COLUMN public.invoice_line_items.charge_code_id IS 'Reference to standardized charge code';
COMMENT ON COLUMN public.invoice_line_items.uom IS 'Unit of measure (CONTAINER, TEU, etc)';
COMMENT ON COLUMN public.invoice_line_items.rate IS 'Rate per unit';
COMMENT ON COLUMN public.invoice_line_items.origin_location IS 'Origin location code (UN/LOCODE)';
COMMENT ON COLUMN public.invoice_line_items.destination_location IS 'Destination location code (UN/LOCODE)';
COMMENT ON COLUMN public.invoice_line_items.port_of_loading IS 'Port of loading code';
COMMENT ON COLUMN public.invoice_line_items.port_of_discharge IS 'Port of discharge code';
COMMENT ON COLUMN public.invoice_line_items.service_scope IS 'Service scope (PORT_TO_PORT, DOOR_TO_DOOR, etc)';