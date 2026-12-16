-- =====================================================
-- CREATE ACCOUNT EXCHANGE RATES TABLE
-- Custom exchange rates for LSP/vendor accounts
-- Takes precedence over OXR market rates during
-- rate card upload and comparison
-- =====================================================

-- Create account_exchange_rates table
CREATE TABLE public.account_exchange_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  from_currency VARCHAR(3) NOT NULL,
  to_currency VARCHAR(3) NOT NULL,
  rate DECIMAL(18,10) NOT NULL CHECK (rate > 0),
  effective_from DATE NOT NULL,
  effective_to DATE,
  is_active BOOLEAN DEFAULT true NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),
  UNIQUE (account_id, from_currency, to_currency, effective_from),
  CONSTRAINT valid_date_range CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

-- Create indexes
CREATE INDEX idx_account_exchange_rates_account ON public.account_exchange_rates(account_id);
CREATE INDEX idx_account_exchange_rates_currencies ON public.account_exchange_rates(account_id, from_currency, to_currency);
CREATE INDEX idx_account_exchange_rates_active ON public.account_exchange_rates(is_active) WHERE is_active = true;
CREATE INDEX idx_account_exchange_rates_effective ON public.account_exchange_rates(account_id, effective_from, effective_to);

-- Enable RLS
ALTER TABLE public.account_exchange_rates ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Account members can read their account's exchange rates
CREATE POLICY "account_exchange_rates_read" ON public.account_exchange_rates
  FOR SELECT
  TO authenticated
  USING (
    public.has_role_on_account(account_id)
  );

-- Account members can manage exchange rates
CREATE POLICY "account_exchange_rates_manage" ON public.account_exchange_rates
  FOR ALL
  TO authenticated
  USING (
    public.has_role_on_account(account_id)
  )
  WITH CHECK (
    public.has_role_on_account(account_id)
  );

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_exchange_rates TO authenticated;

-- Trigger to update updated_at timestamp and set updated_by
CREATE OR REPLACE FUNCTION public.update_account_exchange_rate_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  NEW.updated_by = auth.uid();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_account_exchange_rates_timestamp
  BEFORE UPDATE ON public.account_exchange_rates
  FOR EACH ROW
  EXECUTE FUNCTION public.update_account_exchange_rate_timestamp();

-- Trigger to set created_by on insert
CREATE OR REPLACE FUNCTION public.set_account_exchange_rate_created_by()
RETURNS TRIGGER AS $$
BEGIN
  NEW.created_by = auth.uid();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_account_exchange_rates_created_by
  BEFORE INSERT ON public.account_exchange_rates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_account_exchange_rate_created_by();

-- Comments
COMMENT ON TABLE public.account_exchange_rates IS 'Account-specific exchange rates configured by LSP/vendor accounts, taking precedence over OXR market rates';
COMMENT ON COLUMN public.account_exchange_rates.from_currency IS 'Source currency code (e.g., ZAR)';
COMMENT ON COLUMN public.account_exchange_rates.to_currency IS 'Target currency code (e.g., AUD)';
COMMENT ON COLUMN public.account_exchange_rates.rate IS '1 unit of from_currency = rate units of to_currency';
COMMENT ON COLUMN public.account_exchange_rates.effective_from IS 'Start date for this rate';
COMMENT ON COLUMN public.account_exchange_rates.effective_to IS 'End date for this rate (NULL means no end date)';
