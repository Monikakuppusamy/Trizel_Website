-- Fix track_team_member_usage function to check if account exists before inserting
-- This prevents foreign key violations during account deletion cascades

CREATE OR REPLACE FUNCTION public.track_team_member_usage()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_id UUID;
  v_account_type TEXT;
  v_account_exists BOOLEAN;
  v_is_excluded BOOLEAN := FALSE;
  v_current_count INTEGER;
BEGIN
  -- Get the account ID
  v_account_id := COALESCE(NEW.account_id, OLD.account_id);

  -- Check if the account still exists (prevents FK violation during cascading deletes)
  SELECT EXISTS(SELECT 1 FROM accounts WHERE id = v_account_id) INTO v_account_exists;

  IF NOT v_account_exists THEN
    -- Account doesn't exist (likely being deleted), silently return
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Get the account type
  SELECT account_type INTO v_account_type
  FROM accounts
  WHERE id = v_account_id;

  -- Check if this role should be excluded from billing
  IF v_account_type = 'shipper' THEN
    -- For shippers, exclude vendors
    v_is_excluded := COALESCE(NEW.account_role, OLD.account_role) = 'vendor';
  ELSIF v_account_type = 'lsp' THEN
    -- For LSPs, exclude subcontractors and customers
    v_is_excluded := COALESCE(NEW.account_role, OLD.account_role) IN ('subcontractor', 'customer');
  END IF;

  -- If this is an excluded role, don't track it
  IF v_is_excluded THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Get current billable member count
  v_current_count := get_billable_team_member_count(v_account_id);

  -- Update usage tracking with the current count
  -- This will set the usage to the current total, not increment
  INSERT INTO usage_tracking (
    account_id,
    metric_type,
    quantity,
    unit,
    period_start,
    period_end,
    metadata
  ) VALUES (
    v_account_id,
    'users_active'::usage_metric_type,
    v_current_count,
    'count',
    date_trunc('month', CURRENT_DATE)::DATE,
    (date_trunc('month', CURRENT_DATE) + interval '1 month' - interval '1 day')::DATE,
    jsonb_build_object(
      'action', TG_OP,
      'user_id', COALESCE(NEW.user_id, OLD.user_id),
      'role', COALESCE(NEW.account_role, OLD.account_role),
      'timestamp', NOW()
    )
  )
  ON CONFLICT (account_id, metric_type, period_start, period_end)
  DO UPDATE SET
    quantity = EXCLUDED.quantity,
    metadata = usage_tracking.metadata || EXCLUDED.metadata,
    updated_at = NOW();

  RETURN COALESCE(NEW, OLD);
END;
$$;

COMMENT ON FUNCTION public.track_team_member_usage IS 'Tracks team member changes for usage billing, excluding external roles based on account type. Now checks if account exists to prevent FK violations during deletion.';
