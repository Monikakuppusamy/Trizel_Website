-- Migration: Populate Pricing Tiers
-- Date: July 22, 2025
-- Description: Populates pricing tiers from PRICING.md

-- Clear existing data (in case of re-runs)
DELETE FROM public.metered_pricing_rules;
DELETE FROM public.pricing_tiers;

-- Insert LSP pricing tiers
INSERT INTO public.pricing_tiers (
  account_type, tier_name, display_name, monthly_price, annual_price,
  included_customer_accounts, included_lane_pairs, included_users, 
  included_monthly_invoices, features, sort_order, is_popular
) VALUES
-- LSP Starter
('lsp', 'lsp_starter', 'Starter', 800, 8160,
 3, 15, 8, 500,
 '{"email_support": true, "response_time_hours": 48, "basic_dashboard": true, "standard_reporting": true}',
 1, false),

-- LSP Professional (Popular)
('lsp', 'lsp_professional', 'Professional', 2500, 25500,
 10, 50, 25, 2000,
 '{"priority_support": true, "phone_support": true, "response_time_hours": 24, "advanced_reporting": true, "api_access": true, "bulk_processing": true}',
 2, true),

-- LSP Enterprise Standard
('lsp', 'lsp_enterprise_standard', 'Enterprise Standard', 8000, 81600,
 25, 200, 20, 5000,
 '{"dedicated_csm": true, "phone_support": true, "response_time_hours": 4, "custom_integrations": true, "advanced_analytics": true, "white_labeling": true}',
 3, false),

-- LSP Enterprise Plus
('lsp', 'lsp_enterprise_plus', 'Enterprise Plus', 15000, 153000,
 50, 500, 50, 12000,
 '{"dedicated_csm": true, "phone_support_247": true, "response_time_hours": 2, "full_api_access": true, "custom_workflows": true, "dedicated_infrastructure": true}',
 4, false),

-- LSP Enterprise Custom
('lsp', 'lsp_enterprise_custom', 'Enterprise Custom', 25000, 255000,
 9999, 9999, 9999, 99999, -- Very high numbers to represent "unlimited"
 '{"dedicated_team": true, "phone_support_247": true, "response_time_hours": 1, "custom_development": true, "on_premise_deployment": true, "sla_guarantees": true, "unlimited": true}',
 5, false);

-- Insert Shipper pricing tiers
INSERT INTO public.pricing_tiers (
  account_type, tier_name, display_name, monthly_price, annual_price,
  included_lsp_connections, included_users, included_monthly_invoices, 
  features, sort_order, is_popular
) VALUES
-- Shipper Starter
('shipper', 'shipper_starter', 'Starter', 1200, 12240,
 5, 3, 200,
 '{"email_support": true, "response_time_hours": 48, "basic_dashboard": true, "standard_reporting": true, "invoice_validation": true}',
 1, false),

-- Shipper Professional (Popular)
('shipper', 'shipper_professional', 'Professional', 3500, 35700,
 15, 8, 800,
 '{"priority_support": true, "phone_support": true, "response_time_hours": 24, "advanced_analytics": true, "cost_optimization": true, "api_access": true}',
 2, true),

-- Shipper Enterprise Standard
('shipper', 'shipper_enterprise_standard', 'Enterprise Standard', 12000, 122400,
 25, 15, 3000,
 '{"dedicated_csm": true, "phone_support": true, "response_time_hours": 4, "custom_reporting": true, "erp_integrations": true, "spend_analytics": true}',
 3, false),

-- Shipper Enterprise Plus
('shipper', 'shipper_enterprise_plus', 'Enterprise Plus', 20000, 204000,
 50, 30, 8000,
 '{"dedicated_csm": true, "phone_support_247": true, "response_time_hours": 2, "advanced_spend_analytics": true, "predictive_insights": true, "custom_dashboards": true}',
 4, false),

-- Shipper Enterprise Custom
('shipper', 'shipper_enterprise_custom', 'Enterprise Custom', 35000, 357000,
 9999, 9999, 99999, -- Very high numbers to represent "unlimited"
 '{"dedicated_team": true, "phone_support_247": true, "response_time_hours": 1, "custom_development": true, "enterprise_sso": true, "compliance_reporting": true, "unlimited": true}',
 5, false);

-- Insert metered pricing rules for LSP tiers

-- LSP Starter - Invoices
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'invoice', 0, 500, 0.00 FROM pricing_tiers WHERE tier_name = 'lsp_starter'
UNION ALL
SELECT id, 'invoice', 501, 1000, 2.00 FROM pricing_tiers WHERE tier_name = 'lsp_starter'
UNION ALL
SELECT id, 'invoice', 1001, 2500, 1.50 FROM pricing_tiers WHERE tier_name = 'lsp_starter'
UNION ALL
SELECT id, 'invoice', 2501, NULL, 1.00 FROM pricing_tiers WHERE tier_name = 'lsp_starter';

-- LSP Starter - Users
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'user', 0, 8, 0.00 FROM pricing_tiers WHERE tier_name = 'lsp_starter'
UNION ALL
SELECT id, 'user', 9, NULL, 25.00 FROM pricing_tiers WHERE tier_name = 'lsp_starter';

-- LSP Starter - Customer Accounts
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'customer_account', 0, 3, 0.00 FROM pricing_tiers WHERE tier_name = 'lsp_starter'
UNION ALL
SELECT id, 'customer_account', 4, NULL, 50.00 FROM pricing_tiers WHERE tier_name = 'lsp_starter';

-- LSP Professional - Invoices
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'invoice', 0, 2000, 0.00 FROM pricing_tiers WHERE tier_name = 'lsp_professional'
UNION ALL
SELECT id, 'invoice', 2001, 4000, 1.50 FROM pricing_tiers WHERE tier_name = 'lsp_professional'
UNION ALL
SELECT id, 'invoice', 4001, 8000, 1.00 FROM pricing_tiers WHERE tier_name = 'lsp_professional'
UNION ALL
SELECT id, 'invoice', 8001, NULL, 0.75 FROM pricing_tiers WHERE tier_name = 'lsp_professional';

-- LSP Professional - Users
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'user', 0, 25, 0.00 FROM pricing_tiers WHERE tier_name = 'lsp_professional'
UNION ALL
SELECT id, 'user', 26, NULL, 20.00 FROM pricing_tiers WHERE tier_name = 'lsp_professional';

-- LSP Professional - Customer Accounts
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'customer_account', 0, 10, 0.00 FROM pricing_tiers WHERE tier_name = 'lsp_professional'
UNION ALL
SELECT id, 'customer_account', 11, NULL, 40.00 FROM pricing_tiers WHERE tier_name = 'lsp_professional';

-- Insert metered pricing rules for Shipper tiers

-- Shipper Starter - Invoices
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'invoice', 0, 200, 0.00 FROM pricing_tiers WHERE tier_name = 'shipper_starter'
UNION ALL
SELECT id, 'invoice', 201, 500, 3.00 FROM pricing_tiers WHERE tier_name = 'shipper_starter'
UNION ALL
SELECT id, 'invoice', 501, 1000, 2.50 FROM pricing_tiers WHERE tier_name = 'shipper_starter'
UNION ALL
SELECT id, 'invoice', 1001, NULL, 2.00 FROM pricing_tiers WHERE tier_name = 'shipper_starter';

-- Shipper Starter - Users
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'user', 0, 3, 0.00 FROM pricing_tiers WHERE tier_name = 'shipper_starter'
UNION ALL
SELECT id, 'user', 4, NULL, 300.00 FROM pricing_tiers WHERE tier_name = 'shipper_starter';

-- Shipper Starter - LSP Connections
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'lsp_connection', 0, 5, 0.00 FROM pricing_tiers WHERE tier_name = 'shipper_starter'
UNION ALL
SELECT id, 'lsp_connection', 6, NULL, 100.00 FROM pricing_tiers WHERE tier_name = 'shipper_starter';

-- Shipper Professional - Invoices
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'invoice', 0, 800, 0.00 FROM pricing_tiers WHERE tier_name = 'shipper_professional'
UNION ALL
SELECT id, 'invoice', 801, 2000, 2.50 FROM pricing_tiers WHERE tier_name = 'shipper_professional'
UNION ALL
SELECT id, 'invoice', 2001, 5000, 2.00 FROM pricing_tiers WHERE tier_name = 'shipper_professional'
UNION ALL
SELECT id, 'invoice', 5001, NULL, 1.50 FROM pricing_tiers WHERE tier_name = 'shipper_professional';

-- Shipper Professional - Users
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'user', 0, 8, 0.00 FROM pricing_tiers WHERE tier_name = 'shipper_professional'
UNION ALL
SELECT id, 'user', 9, NULL, 250.00 FROM pricing_tiers WHERE tier_name = 'shipper_professional';

-- Shipper Professional - LSP Connections
INSERT INTO public.metered_pricing_rules (pricing_tier_id, resource_type, from_quantity, to_quantity, price_per_unit)
SELECT id, 'lsp_connection', 0, 15, 0.00 FROM pricing_tiers WHERE tier_name = 'shipper_professional'
UNION ALL
SELECT id, 'lsp_connection', 16, NULL, 75.00 FROM pricing_tiers WHERE tier_name = 'shipper_professional';

-- Insert default email sequences
INSERT INTO public.email_sequences (sequence_key, sequence_name, description) VALUES
('approaching_limit', 'Approaching Usage Limit', 'Sent when account reaches 80% of any resource limit'),
('limit_exceeded', 'Limit Exceeded', 'Sent when account exceeds their plan limits'),
('application_submitted', 'Application Submitted', 'Sent when user submits account application'),
('application_approved', 'Application Approved', 'Sent when account application is approved'),
('application_rejected', 'Application Rejected', 'Sent when account application is rejected'),
('documents_required', 'Documents Required', 'Reminder to upload missing documents');

-- Insert email sequence steps
INSERT INTO public.email_sequence_steps (sequence_id, step_number, delay_hours, email_template, subject_template, body_template)
SELECT id, 1, 0, 'approaching_limit_initial', 
  'You''re approaching your {{resource_type}} limit', 
  'Hi {{user_name}}, you''ve used {{usage_percent}}% of your {{resource_type}} limit. Consider upgrading to avoid overage charges.'
FROM email_sequences WHERE sequence_key = 'approaching_limit'
UNION ALL
SELECT id, 2, 24, 'approaching_limit_reminder',
  'Upgrade to avoid overage charges',
  'Hi {{user_name}}, this is a reminder that you''re at {{usage_percent}}% of your {{resource_type}} limit. Upgrade now to save on overages.'
FROM email_sequences WHERE sequence_key = 'approaching_limit';

INSERT INTO public.email_sequence_steps (sequence_id, step_number, delay_hours, email_template, subject_template, body_template)
SELECT id, 1, 0, 'limit_exceeded_initial',
  'You''ve exceeded your {{resource_type}} limit',
  'Hi {{user_name}}, you''ve exceeded your {{resource_type}} limit. Overage charges of ${{overage_amount}} will apply this billing period.'
FROM email_sequences WHERE sequence_key = 'limit_exceeded'
UNION ALL
SELECT id, 2, 2, 'limit_exceeded_charges',
  'Overage charges now apply',
  'Hi {{user_name}}, you''re now being charged overage rates for {{resource_type}}. Consider upgrading to save money.'
FROM email_sequences WHERE sequence_key = 'limit_exceeded';

-- Grant necessary permissions
GRANT SELECT ON public.pricing_tiers TO authenticated;
GRANT SELECT ON public.metered_pricing_rules TO authenticated;
GRANT SELECT ON public.email_sequences TO authenticated;
GRANT SELECT ON public.email_sequence_steps TO authenticated;