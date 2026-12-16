-- =============================================================================
-- FIX REMAINING SECURITY ISSUES
-- =============================================================================
-- This migration fixes 3 remaining security advisory errors in production:
-- 1. invoices_with_validation - needs security_invoker
-- 2. user_accounts - needs security_invoker
-- 3. email_log - table needs RLS enabled
-- =============================================================================

-- =============================================================================
-- FIX 1: invoices_with_validation view
-- =============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'invoices_with_validation') THEN
    ALTER VIEW public.invoices_with_validation SET (security_invoker = true);
    COMMENT ON VIEW public.invoices_with_validation IS 'Invoices with validation results. Uses security_invoker to respect RLS policies.';
    RAISE NOTICE 'invoices_with_validation: security_invoker enabled';
  ELSE
    RAISE NOTICE 'invoices_with_validation: view does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- FIX 2: user_accounts view
-- =============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.views WHERE table_schema = 'public' AND table_name = 'user_accounts') THEN
    ALTER VIEW public.user_accounts SET (security_invoker = true);
    COMMENT ON VIEW public.user_accounts IS 'User accessible accounts. Uses security_invoker to respect RLS policies.';
    RAISE NOTICE 'user_accounts: security_invoker enabled';
  ELSE
    RAISE NOTICE 'user_accounts: view does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- FIX 3: email_log table - Enable RLS
-- =============================================================================
-- This table exists in production but not locally. It stores email logging data
-- and should be restricted to super admins and service_role only.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'email_log') THEN
    -- Enable Row Level Security
    ALTER TABLE public.email_log ENABLE ROW LEVEL SECURITY;

    -- Revoke default permissions
    REVOKE ALL ON public.email_log FROM authenticated, service_role;

    -- Grant SELECT to authenticated (controlled by RLS)
    GRANT SELECT ON public.email_log TO authenticated;

    -- Grant INSERT to service_role (for system email logging)
    GRANT INSERT ON public.email_log TO service_role;

    -- Policy: Super admins can read all email logs
    DROP POLICY IF EXISTS "email_log_super_admin_read" ON public.email_log;
    CREATE POLICY "email_log_super_admin_read" ON public.email_log
      AS PERMISSIVE
      FOR SELECT
      TO authenticated
      USING (public.is_super_admin());

    -- Add comment
    COMMENT ON TABLE public.email_log IS 'Email logging for debugging. Protected by RLS: super admins only.';

    RAISE NOTICE 'email_log: RLS enabled with super_admin policy';
  ELSE
    RAISE NOTICE 'email_log: table does not exist, skipping';
  END IF;
END $$;
