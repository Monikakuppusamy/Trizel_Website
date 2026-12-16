-- =============================================================================
-- SECURITY ADVISORY FIX: Enable RLS and Security Invoker on Views
-- =============================================================================
-- This migration addresses Supabase security advisory findings by:
-- 1. Enabling RLS on audit_logs table with appropriate policies
-- 2. Adding security_invoker = true to views that bypass RLS
--
-- NOTE: Uses DO blocks to conditionally alter views only if they exist,
-- since some views may not exist in all environments.
-- =============================================================================

-- =============================================================================
-- SECTION 1: AUDIT_LOGS TABLE - HIGHEST PRIORITY
-- =============================================================================
-- The audit_logs table currently has NO RLS, allowing any authenticated user
-- to read all audit entries. This is a security vulnerability.

DO $$
BEGIN
  -- Check if audit_logs table exists
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'audit_logs') THEN
    -- Enable Row Level Security
    ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

    -- Revoke default permissions
    REVOKE ALL ON public.audit_logs FROM authenticated, service_role;

    -- Grant SELECT to authenticated (will be controlled by RLS policies)
    GRANT SELECT ON public.audit_logs TO authenticated;

    -- Grant INSERT only to service_role (audit logs should be system-generated)
    GRANT INSERT ON public.audit_logs TO service_role;

    -- Policy: Super admins can read ALL audit logs (drop first if exists)
    DROP POLICY IF EXISTS "audit_logs_super_admin_read" ON public.audit_logs;
    CREATE POLICY "audit_logs_super_admin_read" ON public.audit_logs
      AS PERMISSIVE
      FOR SELECT
      TO authenticated
      USING (public.is_super_admin());

    -- Policy: Users can read their own audit entries (drop first if exists)
    DROP POLICY IF EXISTS "audit_logs_own_actions" ON public.audit_logs;
    CREATE POLICY "audit_logs_own_actions" ON public.audit_logs
      FOR SELECT
      TO authenticated
      USING (user_id = auth.uid());

    -- Add comment explaining the security model
    COMMENT ON TABLE public.audit_logs IS 'Audit trail for user actions. Protected by RLS: super admins see all, users see their own actions only.';

    RAISE NOTICE 'audit_logs: RLS enabled with policies';
  ELSE
    RAISE NOTICE 'audit_logs: table does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- SECTION 2: HIGH PRIORITY VIEW - lsp_profiles_decrypted
-- =============================================================================
-- This view exposes decrypted banking details and MUST enforce RLS

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'lsp_profiles_decrypted') THEN
    ALTER VIEW public.lsp_profiles_decrypted SET (security_invoker = true);
    COMMENT ON VIEW public.lsp_profiles_decrypted IS 'Decrypted LSP profile data including banking details. Uses security_invoker to respect RLS policies.';
    RAISE NOTICE 'lsp_profiles_decrypted: security_invoker enabled';
  ELSE
    RAISE NOTICE 'lsp_profiles_decrypted: view does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- SECTION 3: MEDIUM PRIORITY VIEWS - Rate Card Related
-- =============================================================================
-- These views expose commercially sensitive rate card data

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'rate_card_version_history') THEN
    ALTER VIEW public.rate_card_version_history SET (security_invoker = true);
    COMMENT ON VIEW public.rate_card_version_history IS 'Rate card version history with security_invoker to respect RLS policies.';
    RAISE NOTICE 'rate_card_version_history: security_invoker enabled';
  ELSE
    RAISE NOTICE 'rate_card_version_history: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'customer_rate_cards_list') THEN
    ALTER VIEW public.customer_rate_cards_list SET (security_invoker = true);
    COMMENT ON VIEW public.customer_rate_cards_list IS 'Customer rate cards list with security_invoker to respect RLS policies.';
    RAISE NOTICE 'customer_rate_cards_list: security_invoker enabled';
  ELSE
    RAISE NOTICE 'customer_rate_cards_list: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'rate_card_lane_pairs_with_access') THEN
    ALTER VIEW public.rate_card_lane_pairs_with_access SET (security_invoker = true);
    COMMENT ON VIEW public.rate_card_lane_pairs_with_access IS 'Rate card lane pairs with security_invoker to respect RLS policies.';
    RAISE NOTICE 'rate_card_lane_pairs_with_access: security_invoker enabled';
  ELSE
    RAISE NOTICE 'rate_card_lane_pairs_with_access: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'rate_card_version_status') THEN
    ALTER VIEW public.rate_card_version_status SET (security_invoker = true);
    COMMENT ON VIEW public.rate_card_version_status IS 'Rate card version status with security_invoker to respect RLS policies.';
    RAISE NOTICE 'rate_card_version_status: security_invoker enabled';
  ELSE
    RAISE NOTICE 'rate_card_version_status: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'rate_card_ownership_monitor') THEN
    ALTER VIEW public.rate_card_ownership_monitor SET (security_invoker = true);
    COMMENT ON VIEW public.rate_card_ownership_monitor IS 'Rate card ownership monitor with security_invoker to respect RLS policies.';
    RAISE NOTICE 'rate_card_ownership_monitor: security_invoker enabled';
  ELSE
    RAISE NOTICE 'rate_card_ownership_monitor: view does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- SECTION 4: MEDIUM PRIORITY VIEWS - Usage and Billing
-- =============================================================================
-- These views expose usage metrics and billing data

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'usage_summary_view') THEN
    ALTER VIEW public.usage_summary_view SET (security_invoker = true);
    COMMENT ON VIEW public.usage_summary_view IS 'Usage summary with security_invoker to respect RLS policies.';
    RAISE NOTICE 'usage_summary_view: security_invoker enabled';
  ELSE
    RAISE NOTICE 'usage_summary_view: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'current_usage_view') THEN
    ALTER VIEW public.current_usage_view SET (security_invoker = true);
    COMMENT ON VIEW public.current_usage_view IS 'Current usage metrics with security_invoker to respect RLS policies.';
    RAISE NOTICE 'current_usage_view: security_invoker enabled';
  ELSE
    RAISE NOTICE 'current_usage_view: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'billable_lane_pairs_summary') THEN
    ALTER VIEW public.billable_lane_pairs_summary SET (security_invoker = true);
    COMMENT ON VIEW public.billable_lane_pairs_summary IS 'Billable lane pairs summary with security_invoker to respect RLS policies.';
    RAISE NOTICE 'billable_lane_pairs_summary: security_invoker enabled';
  ELSE
    RAISE NOTICE 'billable_lane_pairs_summary: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'pricing_tier_limits_view') THEN
    ALTER VIEW public.pricing_tier_limits_view SET (security_invoker = true);
    COMMENT ON VIEW public.pricing_tier_limits_view IS 'Pricing tier limits with security_invoker to respect RLS policies.';
    RAISE NOTICE 'pricing_tier_limits_view: security_invoker enabled';
  ELSE
    RAISE NOTICE 'pricing_tier_limits_view: view does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- SECTION 5: MEDIUM PRIORITY VIEWS - Business Relationships
-- =============================================================================
-- These views expose business relationships and approval workflows

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'subcontractor_rate_cards_aggregated') THEN
    ALTER VIEW public.subcontractor_rate_cards_aggregated SET (security_invoker = true);
    COMMENT ON VIEW public.subcontractor_rate_cards_aggregated IS 'Subcontractor rate cards with security_invoker to respect RLS policies.';
    RAISE NOTICE 'subcontractor_rate_cards_aggregated: security_invoker enabled';
  ELSE
    RAISE NOTICE 'subcontractor_rate_cards_aggregated: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'active_spot_rates') THEN
    ALTER VIEW public.active_spot_rates SET (security_invoker = true);
    COMMENT ON VIEW public.active_spot_rates IS 'Active spot rates with security_invoker to respect RLS policies.';
    RAISE NOTICE 'active_spot_rates: security_invoker enabled';
  ELSE
    RAISE NOTICE 'active_spot_rates: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'shipper_lsp_connections') THEN
    ALTER VIEW public.shipper_lsp_connections SET (security_invoker = true);
    COMMENT ON VIEW public.shipper_lsp_connections IS 'Shipper-LSP connections with security_invoker to respect RLS policies.';
    RAISE NOTICE 'shipper_lsp_connections: security_invoker enabled';
  ELSE
    RAISE NOTICE 'shipper_lsp_connections: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'lsp_partners_view') THEN
    ALTER VIEW public.lsp_partners_view SET (security_invoker = true);
    COMMENT ON VIEW public.lsp_partners_view IS 'LSP partners view with security_invoker to respect RLS policies.';
    RAISE NOTICE 'lsp_partners_view: security_invoker enabled';
  ELSE
    RAISE NOTICE 'lsp_partners_view: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'pending_rate_card_approvals') THEN
    ALTER VIEW public.pending_rate_card_approvals SET (security_invoker = true);
    COMMENT ON VIEW public.pending_rate_card_approvals IS 'Pending rate card approvals with security_invoker to respect RLS policies.';
    RAISE NOTICE 'pending_rate_card_approvals: security_invoker enabled';
  ELSE
    RAISE NOTICE 'pending_rate_card_approvals: view does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- SECTION 6: LOW PRIORITY VIEWS - Templates and Configuration
-- =============================================================================
-- Lower risk but should still enforce RLS for defense in depth

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'subscription_requests_with_details') THEN
    ALTER VIEW public.subscription_requests_with_details SET (security_invoker = true);
    COMMENT ON VIEW public.subscription_requests_with_details IS 'Subscription requests with security_invoker to respect RLS policies.';
    RAISE NOTICE 'subscription_requests_with_details: security_invoker enabled';
  ELSE
    RAISE NOTICE 'subscription_requests_with_details: view does not exist, skipping';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'charge_templates_with_usage') THEN
    ALTER VIEW public.charge_templates_with_usage SET (security_invoker = true);
    COMMENT ON VIEW public.charge_templates_with_usage IS 'Charge templates usage with security_invoker to respect RLS policies.';
    RAISE NOTICE 'charge_templates_with_usage: security_invoker enabled';
  ELSE
    RAISE NOTICE 'charge_templates_with_usage: view does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- ROLLBACK DOCUMENTATION
-- =============================================================================
-- To rollback this migration, run the following SQL:
--
-- -- Rollback audit_logs RLS
-- DROP POLICY IF EXISTS "audit_logs_super_admin_read" ON public.audit_logs;
-- DROP POLICY IF EXISTS "audit_logs_own_actions" ON public.audit_logs;
-- ALTER TABLE public.audit_logs DISABLE ROW LEVEL SECURITY;
-- REVOKE ALL ON public.audit_logs FROM authenticated, service_role;
-- GRANT ALL ON public.audit_logs TO authenticated, service_role;
--
-- -- Rollback views (set security_invoker back to false)
-- ALTER VIEW public.lsp_profiles_decrypted SET (security_invoker = false);
-- ALTER VIEW public.rate_card_version_history SET (security_invoker = false);
-- ALTER VIEW public.customer_rate_cards_list SET (security_invoker = false);
-- ALTER VIEW public.rate_card_lane_pairs_with_access SET (security_invoker = false);
-- ALTER VIEW public.rate_card_version_status SET (security_invoker = false);
-- ALTER VIEW public.rate_card_ownership_monitor SET (security_invoker = false);
-- ALTER VIEW public.usage_summary_view SET (security_invoker = false);
-- ALTER VIEW public.current_usage_view SET (security_invoker = false);
-- ALTER VIEW public.billable_lane_pairs_summary SET (security_invoker = false);
-- ALTER VIEW public.pricing_tier_limits_view SET (security_invoker = false);
-- ALTER VIEW public.subcontractor_rate_cards_aggregated SET (security_invoker = false);
-- ALTER VIEW public.active_spot_rates SET (security_invoker = false);
-- ALTER VIEW public.shipper_lsp_connections SET (security_invoker = false);
-- ALTER VIEW public.lsp_partners_view SET (security_invoker = false);
-- ALTER VIEW public.pending_rate_card_approvals SET (security_invoker = false);
-- ALTER VIEW public.subscription_requests_with_details SET (security_invoker = false);
-- ALTER VIEW public.charge_templates_with_usage SET (security_invoker = false);
