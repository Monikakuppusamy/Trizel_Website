-- =====================================================
-- CREATE TAX JURISDICTIONS TABLE
-- Super admin managed table for countries/regions where taxes apply
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create tax_jurisdictions table
CREATE TABLE public.tax_jurisdictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(10) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  is_active BOOLEAN DEFAULT true NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Create indexes
CREATE INDEX idx_tax_jurisdictions_code ON public.tax_jurisdictions(code);
CREATE INDEX idx_tax_jurisdictions_active ON public.tax_jurisdictions(is_active) WHERE is_active = true;

-- Enable RLS
ALTER TABLE public.tax_jurisdictions ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- All authenticated users can read tax jurisdictions
CREATE POLICY "tax_jurisdictions_read" ON public.tax_jurisdictions
  FOR SELECT
  TO authenticated
  USING (true);

-- Only super admins can manage tax jurisdictions
CREATE POLICY "tax_jurisdictions_manage" ON public.tax_jurisdictions
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Grant permissions
GRANT SELECT ON public.tax_jurisdictions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tax_jurisdictions TO service_role;

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_tax_jurisdiction_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_tax_jurisdictions_timestamp
  BEFORE UPDATE ON public.tax_jurisdictions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_tax_jurisdiction_timestamp();

-- Comments
COMMENT ON TABLE public.tax_jurisdictions IS 'Countries/regions where taxes apply - managed by super admin';
COMMENT ON COLUMN public.tax_jurisdictions.code IS 'ISO country code or region identifier (e.g., IN, SG, DE, US)';
COMMENT ON COLUMN public.tax_jurisdictions.name IS 'Full name of the jurisdiction (e.g., India, Singapore)';
