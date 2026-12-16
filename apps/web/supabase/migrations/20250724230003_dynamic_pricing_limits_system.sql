-- Migration: Create dynamic pricing limits system
-- This allows adding new limit types without code changes

-- Create table for defining available limit types
CREATE TABLE public.pricing_limit_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  limit_key TEXT UNIQUE NOT NULL, -- e.g., 'invoices', 'users', 'shipments'
  display_name TEXT NOT NULL, -- e.g., 'Monthly Invoices', 'Active Users'
  description TEXT,
  unit_name TEXT NOT NULL, -- e.g., 'invoices', 'users', 'shipments'
  account_types TEXT[] NOT NULL DEFAULT '{}', -- ['lsp', 'shipper', 'both']
  icon_name TEXT, -- Lucide icon name
  sort_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create table for dynamic pricing tier limits
CREATE TABLE public.pricing_tier_dynamic_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pricing_tier_id UUID NOT NULL REFERENCES public.pricing_tiers(id) ON DELETE CASCADE,
  limit_key TEXT NOT NULL REFERENCES public.pricing_limit_definitions(limit_key) ON DELETE CASCADE,
  limit_value INTEGER NOT NULL DEFAULT 0, -- -1 for unlimited
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(pricing_tier_id, limit_key)
);

-- Add indexes
CREATE INDEX idx_pricing_tier_dynamic_limits_tier ON public.pricing_tier_dynamic_limits(pricing_tier_id);
CREATE INDEX idx_pricing_tier_dynamic_limits_key ON public.pricing_tier_dynamic_limits(limit_key);
CREATE INDEX idx_pricing_limit_definitions_active ON public.pricing_limit_definitions(is_active) WHERE is_active = true;
CREATE INDEX idx_pricing_limit_definitions_account_types ON public.pricing_limit_definitions USING GIN(account_types);

-- Insert default limit definitions based on current system
INSERT INTO public.pricing_limit_definitions (limit_key, display_name, description, unit_name, account_types, sort_order) VALUES
-- Common limits
('users', 'Included Users', 'Number of team members who can access the account', 'users', ARRAY['lsp', 'shipper'], 1),
('invoices', 'Monthly Invoices', 'Number of invoices that can be processed per month', 'invoices', ARRAY['lsp', 'shipper'], 2),

-- LSP-specific limits
('customer_accounts', 'Customer Accounts', 'Number of customer relationships', 'customers', ARRAY['lsp'], 3),
('lane_pairs', 'Lane Pairs', 'Number of origin-destination pairs for rate cards', 'lane pairs', ARRAY['lsp'], 4),
('subcontractors', 'Subcontractors', 'Number of subcontractor LSPs', 'subcontractors', ARRAY['lsp'], 5),
('shipments', 'Monthly Shipments', 'Number of shipments that can be tracked', 'shipments', ARRAY['lsp'], 6),
('rfqs_sent', 'RFQs Sent', 'Number of RFQs that can be sent per month', 'RFQs', ARRAY['lsp'], 7),

-- Shipper-specific limits
('lsp_connections', 'LSP Connections', 'Number of connected LSP partners', 'connections', ARRAY['shipper'], 3),
('vendors', 'Active Vendors', 'Number of vendor relationships', 'vendors', ARRAY['shipper'], 4),
('rfqs_received', 'RFQs Received', 'Number of RFQs that can be received per month', 'RFQs', ARRAY['shipper'], 5),

-- Future expandable limits (examples)
('api_calls', 'API Calls', 'Number of API calls per month', 'calls', ARRAY['lsp', 'shipper'], 10),
('storage_gb', 'Storage', 'Document storage in gigabytes', 'GB', ARRAY['lsp', 'shipper'], 11),
('custom_reports', 'Custom Reports', 'Number of custom reports per month', 'reports', ARRAY['lsp', 'shipper'], 12);

-- Migrate existing pricing tier limits to dynamic system
INSERT INTO public.pricing_tier_dynamic_limits (pricing_tier_id, limit_key, limit_value)
SELECT 
  pt.id,
  'users',
  pt.included_users
FROM public.pricing_tiers pt
WHERE pt.included_users IS NOT NULL;

INSERT INTO public.pricing_tier_dynamic_limits (pricing_tier_id, limit_key, limit_value)
SELECT 
  pt.id,
  'invoices',
  pt.included_monthly_invoices
FROM public.pricing_tiers pt
WHERE pt.included_monthly_invoices IS NOT NULL;

-- LSP-specific migrations
INSERT INTO public.pricing_tier_dynamic_limits (pricing_tier_id, limit_key, limit_value)
SELECT 
  pt.id,
  'customer_accounts',
  pt.included_customer_accounts
FROM public.pricing_tiers pt
WHERE pt.account_type = 'lsp' AND pt.included_customer_accounts IS NOT NULL;

INSERT INTO public.pricing_tier_dynamic_limits (pricing_tier_id, limit_key, limit_value)
SELECT 
  pt.id,
  'lane_pairs',
  pt.included_lane_pairs
FROM public.pricing_tiers pt
WHERE pt.account_type = 'lsp' AND pt.included_lane_pairs IS NOT NULL;

-- Shipper-specific migrations
INSERT INTO public.pricing_tier_dynamic_limits (pricing_tier_id, limit_key, limit_value)
SELECT 
  pt.id,
  'lsp_connections',
  pt.included_lsp_connections
FROM public.pricing_tiers pt
WHERE pt.account_type = 'shipper' AND pt.included_lsp_connections IS NOT NULL;

-- Update metered_pricing_rules to use consistent resource types
UPDATE public.metered_pricing_rules 
SET resource_type = 
  CASE 
    WHEN resource_type = 'invoice' THEN 'invoices'
    WHEN resource_type = 'user' THEN 'users'
    WHEN resource_type = 'customer_account' THEN 'customer_accounts'
    WHEN resource_type = 'lane_pair' THEN 'lane_pairs'
    WHEN resource_type = 'lsp_connection' THEN 'lsp_connections'
    ELSE resource_type
  END;

-- Create view to get all limits for a pricing tier
CREATE OR REPLACE VIEW public.pricing_tier_limits_view AS
SELECT 
  pt.id as pricing_tier_id,
  pt.tier_name,
  pt.account_type,
  pld.limit_key,
  pld.display_name,
  pld.description,
  pld.unit_name,
  pld.icon_name,
  COALESCE(ptdl.limit_value, 0) as limit_value,
  EXISTS(
    SELECT 1 FROM public.metered_pricing_rules mpr 
    WHERE mpr.pricing_tier_id = pt.id 
      AND mpr.resource_type = pld.limit_key
  ) as has_overage_pricing
FROM public.pricing_tiers pt
CROSS JOIN public.pricing_limit_definitions pld
LEFT JOIN public.pricing_tier_dynamic_limits ptdl 
  ON pt.id = ptdl.pricing_tier_id 
  AND pld.limit_key = ptdl.limit_key
WHERE pld.is_active = true
  AND (
    pld.account_types @> ARRAY[pt.account_type::text]
    OR 'both' = ANY(pld.account_types)
  )
ORDER BY pt.tier_name, pld.sort_order;

-- Create function to get dynamic limits for a pricing tier
CREATE OR REPLACE FUNCTION public.get_pricing_tier_limits(p_pricing_tier_id UUID)
RETURNS TABLE (
  limit_key TEXT,
  display_name TEXT,
  limit_value INTEGER,
  unit_name TEXT,
  has_overage_pricing BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    pld.limit_key,
    pld.display_name,
    COALESCE(ptdl.limit_value, 0) as limit_value,
    pld.unit_name,
    EXISTS(
      SELECT 1 FROM public.metered_pricing_rules mpr 
      WHERE mpr.pricing_tier_id = p_pricing_tier_id 
        AND mpr.resource_type = pld.limit_key
    ) as has_overage_pricing
  FROM public.pricing_limit_definitions pld
  LEFT JOIN public.pricing_tier_dynamic_limits ptdl 
    ON ptdl.pricing_tier_id = p_pricing_tier_id 
    AND ptdl.limit_key = pld.limit_key
  WHERE pld.is_active = true
    AND EXISTS(
      SELECT 1 FROM public.pricing_tiers pt 
      WHERE pt.id = p_pricing_tier_id 
        AND (
          pld.account_types @> ARRAY[pt.account_type::text]
          OR 'both' = ANY(pld.account_types)
        )
    )
  ORDER BY pld.sort_order;
END;
$$;

-- Grant permissions
GRANT SELECT ON public.pricing_limit_definitions TO authenticated;
GRANT SELECT ON public.pricing_tier_dynamic_limits TO authenticated;
GRANT SELECT ON public.pricing_tier_limits_view TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pricing_tier_limits TO authenticated;

-- Enable RLS
ALTER TABLE public.pricing_limit_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_tier_dynamic_limits ENABLE ROW LEVEL SECURITY;

-- RLS policies - only super admins can modify
CREATE POLICY "Public read access for limit definitions" ON public.pricing_limit_definitions
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Super admin manage limit definitions" ON public.pricing_limit_definitions
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY "Public read access for tier limits" ON public.pricing_tier_dynamic_limits
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Super admin manage tier limits" ON public.pricing_tier_dynamic_limits
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- Add comments
COMMENT ON TABLE public.pricing_limit_definitions IS 'Defines available limit types that can be used in pricing tiers';
COMMENT ON TABLE public.pricing_tier_dynamic_limits IS 'Stores the actual limit values for each pricing tier';
COMMENT ON VIEW public.pricing_tier_limits_view IS 'Combines pricing tiers with their dynamic limits';