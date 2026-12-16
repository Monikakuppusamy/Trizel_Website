-- =====================================================
-- CREATE TAX TYPES TABLE
-- Super admin managed table for tax types per jurisdiction
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create tax_types table
CREATE TABLE public.tax_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jurisdiction_id UUID NOT NULL REFERENCES public.tax_jurisdictions(id) ON DELETE CASCADE,
  code VARCHAR(20) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  default_rate DECIMAL(5,2),
  is_active BOOLEAN DEFAULT true NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  UNIQUE (jurisdiction_id, code)
);

-- Create indexes
CREATE INDEX idx_tax_types_jurisdiction ON public.tax_types(jurisdiction_id);
CREATE INDEX idx_tax_types_code ON public.tax_types(code);
CREATE INDEX idx_tax_types_active ON public.tax_types(is_active) WHERE is_active = true;

-- Enable RLS
ALTER TABLE public.tax_types ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- All authenticated users can read tax types
CREATE POLICY "tax_types_read" ON public.tax_types
  FOR SELECT
  TO authenticated
  USING (true);

-- Only super admins can manage tax types
CREATE POLICY "tax_types_manage" ON public.tax_types
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Grant permissions
GRANT SELECT ON public.tax_types TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tax_types TO service_role;

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_tax_type_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_tax_types_timestamp
  BEFORE UPDATE ON public.tax_types
  FOR EACH ROW
  EXECUTE FUNCTION public.update_tax_type_timestamp();

-- Comments
COMMENT ON TABLE public.tax_types IS 'Tax types per jurisdiction (e.g., CGST, SGST, IGST for India, VAT for EU) - managed by super admin';
COMMENT ON COLUMN public.tax_types.code IS 'Tax type code (e.g., CGST, SGST, IGST, VAT, GST)';
COMMENT ON COLUMN public.tax_types.name IS 'Full name of the tax type (e.g., Central GST, State GST)';
COMMENT ON COLUMN public.tax_types.default_rate IS 'Default rate as guidance (can be overridden by accounts)';
