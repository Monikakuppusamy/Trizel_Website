-- =====================================================
-- Migration: Reinitialize users_active Tracking Counts
-- =====================================================
-- This migration reinitializes user counts for all team accounts
-- to ensure accurate billing for the users_active metric.
--
-- Problem: The track_team_member_usage_trigger exists but existing
-- accounts may not have their user counts populated correctly.
--
-- Solution: Re-run the initialization loop to populate all accounts
-- with their current billable team member counts.
-- =====================================================

-- First, verify the trigger exists and is properly configured
DO $$
DECLARE
  v_trigger_exists BOOLEAN;
BEGIN
  -- Check if the trigger exists
  SELECT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'track_team_member_usage_trigger'
  ) INTO v_trigger_exists;

  IF NOT v_trigger_exists THEN
    RAISE EXCEPTION 'track_team_member_usage_trigger does not exist. Please ensure the base migration has been applied.';
  END IF;

  RAISE NOTICE 'Trigger track_team_member_usage_trigger exists and is configured.';
END $$;

-- Reinitialize users_active counts for all non-personal accounts
DO $$
DECLARE
  v_account RECORD;
  v_member_count INTEGER;
  v_current_month_start DATE;
  v_current_month_end DATE;
  v_updated_count INTEGER := 0;
  v_skipped_count INTEGER := 0;
BEGIN
  -- Calculate current billing period dates
  v_current_month_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_current_month_end := (date_trunc('month', CURRENT_DATE) + interval '1 month' - interval '1 day')::DATE;

  RAISE NOTICE 'Reinitializing users_active counts for period % to %',
    v_current_month_start, v_current_month_end;

  -- For each non-personal account
  FOR v_account IN
    SELECT id, name, account_type
    FROM accounts
    WHERE is_personal_account = false
    ORDER BY created_at
  LOOP
    -- Get the current billable member count
    -- This function already excludes external roles based on account type:
    -- - For shippers: excludes 'vendor'
    -- - For LSPs: excludes 'subcontractor' and 'customer'
    v_member_count := get_billable_team_member_count(v_account.id);

    -- Track the usage (insert or update)
    IF v_member_count > 0 THEN
      INSERT INTO usage_tracking (
        account_id,
        metric_type,
        quantity,
        unit,
        period_start,
        period_end,
        metadata
      ) VALUES (
        v_account.id,
        'users_active'::usage_metric_type,
        v_member_count,
        'count',
        v_current_month_start,
        v_current_month_end,
        jsonb_build_object(
          'reinitialized', true,
          'account_type', v_account.account_type,
          'reinitialized_at', NOW(),
          'migration', '20251207034025_reinitialize_users_active_counts'
        )
      )
      ON CONFLICT (account_id, metric_type, period_start, period_end)
      DO UPDATE SET
        quantity = EXCLUDED.quantity,
        metadata = usage_tracking.metadata || EXCLUDED.metadata,
        updated_at = NOW();

      v_updated_count := v_updated_count + 1;
      RAISE NOTICE 'Updated account % (%) with % billable users',
        v_account.name, v_account.account_type, v_member_count;
    ELSE
      v_skipped_count := v_skipped_count + 1;
      RAISE NOTICE 'Skipped account % (%) - no billable members',
        v_account.name, v_account.account_type;
    END IF;
  END LOOP;

  RAISE NOTICE 'Reinitialization complete: % accounts updated, % accounts skipped (no billable members)',
    v_updated_count, v_skipped_count;
END $$;

-- Add helpful comment
COMMENT ON FUNCTION public.get_billable_team_member_count IS
  'Returns the count of team members that should be billed. Excludes vendors for shippers and subcontractors/customers for LSPs. Trigger track_team_member_usage_trigger calls this on membership changes.';
