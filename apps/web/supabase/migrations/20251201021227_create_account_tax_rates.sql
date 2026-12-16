-- =====================================================
-- CREATE ACCOUNT TAX RATES TABLE
-- Team admin managed table for account-specific tax rates
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create account_tax_rates table
CREATE TABLE public.account_tax_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  tax_type_id UUID NOT NULL REFERENCES public.tax_types(id) ON DELETE CASCADE,
  rate DECIMAL(5,2) NOT NULL CHECK (rate >= 0 AND rate <= 100),
  effective_from DATE,
  effective_to DATE,
  is_active BOOLEAN DEFAULT true NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),
  UNIQUE (account_id, tax_type_id, effective_from),
  CONSTRAINT valid_date_range CHECK (effective_to IS NULL OR effective_from IS NULL OR effective_to >= effective_from)
);

-- Create indexes
CREATE INDEX idx_account_tax_rates_account ON public.account_tax_rates(account_id);
CREATE INDEX idx_account_tax_rates_tax_type ON public.account_tax_rates(tax_type_id);
CREATE INDEX idx_account_tax_rates_active ON public.account_tax_rates(is_active) WHERE is_active = true;
CREATE INDEX idx_account_tax_rates_effective ON public.account_tax_rates(account_id, effective_from, effective_to);

-- Enable RLS
ALTER TABLE public.account_tax_rates ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Account members can read their account's tax rates
CREATE POLICY "account_tax_rates_read" ON public.account_tax_rates
  FOR SELECT
  TO authenticated
  USING (
    public.has_role_on_account(account_id)
  );

-- Users with tax_rates.manage permission can manage tax rates
-- Note: We'll add the permission in a separate migration since enum values
-- cannot be used in the same transaction they are created
CREATE POLICY "account_tax_rates_manage" ON public.account_tax_rates
  FOR ALL
  TO authenticated
  USING (
    public.has_role_on_account(account_id)
  )
  WITH CHECK (
    public.has_role_on_account(account_id)
  );

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_tax_rates TO authenticated;

-- Trigger to update updated_at timestamp and set updated_by
CREATE OR REPLACE FUNCTION public.update_account_tax_rate_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  NEW.updated_by = auth.uid();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_account_tax_rates_timestamp
  BEFORE UPDATE ON public.account_tax_rates
  FOR EACH ROW
  EXECUTE FUNCTION public.update_account_tax_rate_timestamp();

-- Trigger to set created_by on insert
CREATE OR REPLACE FUNCTION public.set_account_tax_rate_created_by()
RETURNS TRIGGER AS $$
BEGIN
  NEW.created_by = auth.uid();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_account_tax_rates_created_by
  BEFORE INSERT ON public.account_tax_rates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_account_tax_rate_created_by();

-- Comments
COMMENT ON TABLE public.account_tax_rates IS 'Account-specific tax rates configured by team admins';
COMMENT ON COLUMN public.account_tax_rates.rate IS 'Tax rate as percentage (e.g., 9.00 for 9%)';
COMMENT ON COLUMN public.account_tax_rates.effective_from IS 'Start date for this rate (NULL means from beginning)';
COMMENT ON COLUMN public.account_tax_rates.effective_to IS 'End date for this rate (NULL means no end date)';
