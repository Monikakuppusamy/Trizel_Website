-- Fix track_usage function to check if account exists before inserting
-- This prevents foreign key violations during account deletion cascades

CREATE OR REPLACE FUNCTION public.track_usage(
  p_account_id UUID,
  p_metric_type usage_metric_type,
  p_quantity DECIMAL,
  p_unit TEXT,
  p_metadata JSONB DEFAULT '{}'
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_period_start DATE;
  v_period_end DATE;
  v_account_exists BOOLEAN;
BEGIN
  -- Check if the account exists first (prevents FK violation during cascading deletes)
  SELECT EXISTS(SELECT 1 FROM accounts WHERE id = p_account_id) INTO v_account_exists;

  IF NOT v_account_exists THEN
    -- Account doesn't exist (likely deleted), silently return
    RETURN;
  END IF;

  -- Get current billing period (assuming monthly for now)
  v_period_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_period_end := (date_trunc('month', CURRENT_DATE) + interval '1 month' - interval '1 day')::DATE;

  -- Insert or update usage
  INSERT INTO usage_tracking (
    account_id,
    metric_type,
    quantity,
    unit,
    period_start,
    period_end,
    metadata
  ) VALUES (
    p_account_id,
    p_metric_type,
    p_quantity,
    p_unit,
    v_period_start,
    v_period_end,
    p_metadata
  )
  ON CONFLICT (account_id, metric_type, period_start, period_end)
  DO UPDATE SET
    quantity = usage_tracking.quantity + EXCLUDED.quantity,
    metadata = usage_tracking.metadata || EXCLUDED.metadata,
    updated_at = NOW();

  -- Check for usage alerts
  PERFORM check_usage_alerts(p_account_id, p_metric_type);
END;
$$;

-- Also fix the aggregate_ai_token_usage function to check account existence
CREATE OR REPLACE FUNCTION public.aggregate_ai_token_usage(
  p_account_id UUID,
  p_period_start DATE,
  p_period_end DATE,
  p_provider public.ai_provider DEFAULT NULL -- NULL means aggregate all providers
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_input_tokens DECIMAL(10, 2);
  v_output_tokens DECIMAL(10, 2);
  v_total_tokens DECIMAL(10, 2);
  v_account_exists BOOLEAN;
BEGIN
  -- Check if the account exists first (prevents FK violation during cascading deletes)
  SELECT EXISTS(SELECT 1 FROM public.accounts WHERE id = p_account_id) INTO v_account_exists;

  IF NOT v_account_exists THEN
    -- Account doesn't exist (likely deleted), silently return
    RETURN;
  END IF;

  -- Aggregate input tokens
  SELECT COALESCE(SUM(input_tokens), 0) INTO v_input_tokens
  FROM public.ai_token_usage
  WHERE account_id = p_account_id
    AND processing_timestamp >= p_period_start::timestamptz
    AND processing_timestamp < (p_period_end + interval '1 day')::timestamptz
    AND (p_provider IS NULL OR provider = p_provider);

  -- Aggregate output tokens
  SELECT COALESCE(SUM(output_tokens), 0) INTO v_output_tokens
  FROM public.ai_token_usage
  WHERE account_id = p_account_id
    AND processing_timestamp >= p_period_start::timestamptz
    AND processing_timestamp < (p_period_end + interval '1 day')::timestamptz
    AND (p_provider IS NULL OR provider = p_provider);

  -- Aggregate total tokens
  SELECT COALESCE(SUM(total_tokens), 0) INTO v_total_tokens
  FROM public.ai_token_usage
  WHERE account_id = p_account_id
    AND processing_timestamp >= p_period_start::timestamptz
    AND processing_timestamp < (p_period_end + interval '1 day')::timestamptz
    AND (p_provider IS NULL OR provider = p_provider);

  -- Insert or update usage_tracking for input tokens
  IF v_input_tokens > 0 THEN
    INSERT INTO public.usage_tracking (
      account_id,
      metric_type,
      quantity,
      unit,
      period_start,
      period_end
    ) VALUES (
      p_account_id,
      'ai_input_tokens'::usage_metric_type,
      v_input_tokens,
      'tokens',
      p_period_start,
      p_period_end
    )
    ON CONFLICT (account_id, metric_type, period_start, period_end)
    DO UPDATE SET
      quantity = EXCLUDED.quantity,
      updated_at = NOW();
  END IF;

  -- Insert or update usage_tracking for output tokens
  IF v_output_tokens > 0 THEN
    INSERT INTO public.usage_tracking (
      account_id,
      metric_type,
      quantity,
      unit,
      period_start,
      period_end
    ) VALUES (
      p_account_id,
      'ai_output_tokens'::usage_metric_type,
      v_output_tokens,
      'tokens',
      p_period_start,
      p_period_end
    )
    ON CONFLICT (account_id, metric_type, period_start, period_end)
    DO UPDATE SET
      quantity = EXCLUDED.quantity,
      updated_at = NOW();
  END IF;

  -- Insert or update usage_tracking for total tokens
  IF v_total_tokens > 0 THEN
    INSERT INTO public.usage_tracking (
      account_id,
      metric_type,
      quantity,
      unit,
      period_start,
      period_end
    ) VALUES (
      p_account_id,
      'ai_total_tokens'::usage_metric_type,
      v_total_tokens,
      'tokens',
      p_period_start,
      p_period_end
    )
    ON CONFLICT (account_id, metric_type, period_start, period_end)
    DO UPDATE SET
      quantity = EXCLUDED.quantity,
      updated_at = NOW();
  END IF;
END;
$$;

COMMENT ON FUNCTION public.track_usage IS 'Tracks usage metrics for an account. Now checks if account exists to prevent FK violations during deletion.';
COMMENT ON FUNCTION public.aggregate_ai_token_usage IS 'Aggregates AI token usage from ai_token_usage table into usage_tracking for billing periods. Now checks if account exists.';
