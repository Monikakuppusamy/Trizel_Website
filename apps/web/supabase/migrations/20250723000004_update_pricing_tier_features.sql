-- Update pricing tier features to ensure all tiers have at least basic features
UPDATE public.pricing_tiers
SET features = jsonb_build_object(
  'email_support', true,
  'invoice_validation', true,
  'basic_dashboard', true,
  'standard_reporting', true
)
WHERE features = '{}' OR features IS NULL;

-- Specifically update Enterprise Custom tier with comprehensive features
UPDATE public.pricing_tiers
SET features = jsonb_build_object(
  'email_support', true,
  'phone_support', true,
  'priority_support', true,
  'basic_dashboard', true,
  'standard_reporting', true,
  'advanced_reporting', true,
  'invoice_validation', true,
  'cost_optimization', true,
  'api_access', true,
  'advanced_analytics', true,
  'spend_analytics', true,
  'erp_integrations', true,
  'custom_integrations', true,
  'dedicated_csm', true
)
WHERE tier_name = 'shipper_enterprise_custom';