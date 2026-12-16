-- =============================================================================
-- ADD MISSING RLS POLICIES
-- =============================================================================
-- This migration fixes security advisory warnings for tables that have RLS
-- enabled but no policies defined:
-- 1. email_sequences - Configuration table for email sequences
-- 2. email_sequence_steps - Steps within email sequences
-- 3. metered_pricing_rules - Pricing rules for metered billing
--
-- These are all configuration tables that should be:
-- - Readable by all authenticated users (they need pricing info)
-- - Writable only by super admins
-- =============================================================================

-- =============================================================================
-- FIX 1: email_sequences table - Add RLS policies
-- =============================================================================
-- This table stores email sequence configurations. It's a system configuration
-- table that should be readable by all authenticated users.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'email_sequences') THEN
    -- Drop existing policies if they exist
    DROP POLICY IF EXISTS "email_sequences_public_read" ON public.email_sequences;
    DROP POLICY IF EXISTS "email_sequences_super_admin_all" ON public.email_sequences;

    -- Policy: All authenticated users can read email sequences
    CREATE POLICY "email_sequences_public_read" ON public.email_sequences
      FOR SELECT
      TO authenticated
      USING (true);

    -- Policy: Super admins can manage email sequences
    CREATE POLICY "email_sequences_super_admin_all" ON public.email_sequences
      FOR ALL
      TO authenticated
      USING (public.is_super_admin())
      WITH CHECK (public.is_super_admin());

    -- Add comment
    COMMENT ON TABLE public.email_sequences IS 'Email sequence configurations. Readable by all, writable by super admins only.';

    RAISE NOTICE 'email_sequences: RLS policies added';
  ELSE
    RAISE NOTICE 'email_sequences: table does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- FIX 2: email_sequence_steps table - Add RLS policies
-- =============================================================================
-- This table stores steps within email sequences. Same access pattern as
-- email_sequences table.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'email_sequence_steps') THEN
    -- Drop existing policies if they exist
    DROP POLICY IF EXISTS "email_sequence_steps_public_read" ON public.email_sequence_steps;
    DROP POLICY IF EXISTS "email_sequence_steps_super_admin_all" ON public.email_sequence_steps;

    -- Policy: All authenticated users can read email sequence steps
    CREATE POLICY "email_sequence_steps_public_read" ON public.email_sequence_steps
      FOR SELECT
      TO authenticated
      USING (true);

    -- Policy: Super admins can manage email sequence steps
    CREATE POLICY "email_sequence_steps_super_admin_all" ON public.email_sequence_steps
      FOR ALL
      TO authenticated
      USING (public.is_super_admin())
      WITH CHECK (public.is_super_admin());

    -- Add comment
    COMMENT ON TABLE public.email_sequence_steps IS 'Email sequence step configurations. Readable by all, writable by super admins only.';

    RAISE NOTICE 'email_sequence_steps: RLS policies added';
  ELSE
    RAISE NOTICE 'email_sequence_steps: table does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- FIX 3: metered_pricing_rules table - Add RLS policies
-- =============================================================================
-- This table stores metered pricing rules for usage-based billing.
-- Users need to see these to understand their pricing structure.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'metered_pricing_rules') THEN
    -- Drop existing policies if they exist
    DROP POLICY IF EXISTS "metered_pricing_rules_public_read" ON public.metered_pricing_rules;
    DROP POLICY IF EXISTS "metered_pricing_rules_super_admin_all" ON public.metered_pricing_rules;

    -- Policy: All authenticated users can read pricing rules
    CREATE POLICY "metered_pricing_rules_public_read" ON public.metered_pricing_rules
      FOR SELECT
      TO authenticated
      USING (true);

    -- Policy: Super admins can manage pricing rules
    CREATE POLICY "metered_pricing_rules_super_admin_all" ON public.metered_pricing_rules
      FOR ALL
      TO authenticated
      USING (public.is_super_admin())
      WITH CHECK (public.is_super_admin());

    -- Add comment
    COMMENT ON TABLE public.metered_pricing_rules IS 'Metered pricing rules for usage-based billing. Readable by all, writable by super admins only.';

    RAISE NOTICE 'metered_pricing_rules: RLS policies added';
  ELSE
    RAISE NOTICE 'metered_pricing_rules: table does not exist, skipping';
  END IF;
END $$;

-- =============================================================================
-- GRANT PERMISSIONS
-- =============================================================================
-- Ensure proper grants exist for these tables

DO $$
BEGIN
  -- email_sequences
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'email_sequences') THEN
    GRANT SELECT ON public.email_sequences TO authenticated;
    GRANT ALL ON public.email_sequences TO service_role;
  END IF;

  -- email_sequence_steps
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'email_sequence_steps') THEN
    GRANT SELECT ON public.email_sequence_steps TO authenticated;
    GRANT ALL ON public.email_sequence_steps TO service_role;
  END IF;

  -- metered_pricing_rules
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'metered_pricing_rules') THEN
    GRANT SELECT ON public.metered_pricing_rules TO authenticated;
    GRANT ALL ON public.metered_pricing_rules TO service_role;
  END IF;
END $$;

-- =============================================================================
-- ROLLBACK DOCUMENTATION
-- =============================================================================
-- To rollback this migration, run:
--
-- DROP POLICY IF EXISTS "email_sequences_public_read" ON public.email_sequences;
-- DROP POLICY IF EXISTS "email_sequences_super_admin_all" ON public.email_sequences;
-- DROP POLICY IF EXISTS "email_sequence_steps_public_read" ON public.email_sequence_steps;
-- DROP POLICY IF EXISTS "email_sequence_steps_super_admin_all" ON public.email_sequence_steps;
-- DROP POLICY IF EXISTS "metered_pricing_rules_public_read" ON public.metered_pricing_rules;
-- DROP POLICY IF EXISTS "metered_pricing_rules_super_admin_all" ON public.metered_pricing_rules;
