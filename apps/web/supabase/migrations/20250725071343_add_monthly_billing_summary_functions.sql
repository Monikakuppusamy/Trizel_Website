-- Function to send monthly billing summary emails
CREATE OR REPLACE FUNCTION public.send_monthly_billing_summaries()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cycle RECORD;
  v_usage RECORD;
  v_email_sequence RECORD;
BEGIN
  -- Get all active billing cycles ending today
  FOR v_cycle IN 
    SELECT bc.*, a.name as account_name, a.email as account_email
    FROM public.billing_cycles bc
    JOIN public.accounts a ON a.id = bc.account_id
    WHERE bc.period_end = CURRENT_DATE
      AND bc.status = 'active'
  LOOP
    -- Get usage summary for this cycle
    SELECT 
      SUM(CASE WHEN ut.metric_type = 'invoices_processed' THEN ut.usage_count ELSE 0 END) as invoices_count,
      SUM(CASE WHEN ut.metric_type = 'users_active' THEN ut.usage_count ELSE 0 END) as users_count,
      SUM(CASE WHEN ut.metric_type = 'storage_gb' THEN ut.usage_count ELSE 0 END) as storage_gb,
      SUM(CASE WHEN ut.metric_type = 'api_calls' THEN ut.usage_count ELSE 0 END) as api_calls
    INTO v_usage
    FROM public.usage_tracking ut
    WHERE ut.account_id = v_cycle.account_id
      AND ut.period_start = v_cycle.period_start
      AND ut.period_end = v_cycle.period_end;
    
    -- Get email sequence for monthly summary
    SELECT * INTO v_email_sequence
    FROM public.usage_email_sequences
    WHERE sequence_name = 'Monthly Billing Summary'
      AND is_active = true
    LIMIT 1;
    
    IF FOUND THEN
      -- Create billing usage event to trigger email
      INSERT INTO public.billing_usage_events (
        account_id,
        event_type,
        event_name,
        event_timestamp,
        quantity,
        metadata
      ) VALUES (
        v_cycle.account_id,
        'billing_summary',
        'monthly_summary',
        NOW(),
        1,
        jsonb_build_object(
          'billing_cycle_id', v_cycle.id,
          'period_start', v_cycle.period_start,
          'period_end', v_cycle.period_end,
          'base_amount', v_cycle.base_amount,
          'overage_amount', v_cycle.overage_amount,
          'total_amount', v_cycle.total_amount,
          'usage_summary', jsonb_build_object(
            'invoices', COALESCE(v_usage.invoices_count, 0),
            'users', COALESCE(v_usage.users_count, 0),
            'storage_gb', COALESCE(v_usage.storage_gb, 0),
            'api_calls', COALESCE(v_usage.api_calls, 0)
          ),
          'email_sequence_id', v_email_sequence.id
        )
      );
    END IF;
    
    -- Update billing cycle status to pending payment
    UPDATE public.billing_cycles
    SET status = 'pending',
        updated_at = NOW()
    WHERE id = v_cycle.id;
    
    -- Create new billing cycle for next period
    PERFORM public.create_next_billing_cycle(v_cycle.account_id, v_cycle.subscription_id);
  END LOOP;
END;
$$;

-- Function to create next billing cycle
CREATE OR REPLACE FUNCTION public.create_next_billing_cycle(
  p_account_id UUID,
  p_subscription_id TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_subscription RECORD;
  v_new_cycle_id UUID;
  v_period_start DATE;
  v_period_end DATE;
BEGIN
  -- Get subscription details
  SELECT s.*, sr.pricing_tier_id, sr.plan_interval
  INTO v_subscription
  FROM public.subscriptions s
  LEFT JOIN public.subscription_requests sr ON sr.subscription_id = s.id
  WHERE s.id = p_subscription_id
    AND s.active = true;
  
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  
  -- Calculate next period
  v_period_start := CURRENT_DATE + INTERVAL '1 day';
  
  IF v_subscription.plan_interval = 'month' THEN
    v_period_end := v_period_start + INTERVAL '1 month' - INTERVAL '1 day';
  ELSE
    v_period_end := v_period_start + INTERVAL '1 year' - INTERVAL '1 day';
  END IF;
  
  -- Create next billing cycle
  v_new_cycle_id := public.create_billing_cycle_for_subscription(
    p_subscription_id,
    p_account_id,
    v_subscription.pricing_tier_id,
    v_subscription.plan_interval
  );
  
  RETURN v_new_cycle_id;
END;
$$;

-- Function to manually trigger billing summary for an account
CREATE OR REPLACE FUNCTION public.send_billing_summary_for_account(
  p_account_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cycle RECORD;
  v_usage JSONB;
BEGIN
  -- Get current billing cycle
  SELECT * INTO v_cycle
  FROM public.billing_cycles
  WHERE account_id = p_account_id
    AND status = 'active'
  ORDER BY period_start DESC
  LIMIT 1;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active billing cycle found for account %', p_account_id;
  END IF;
  
  -- Get comprehensive usage data
  SELECT data INTO v_usage
  FROM public.get_comprehensive_usage_dashboard(p_account_id);
  
  -- Create billing event to trigger email
  INSERT INTO public.billing_usage_events (
    account_id,
    event_type,
    event_name,
    event_timestamp,
    quantity,
    metadata
  ) VALUES (
    p_account_id,
    'billing_summary',
    'manual_summary',
    NOW(),
    1,
    jsonb_build_object(
      'billing_cycle_id', v_cycle.id,
      'period_start', v_cycle.period_start,
      'period_end', v_cycle.period_end,
      'base_amount', v_cycle.base_amount,
      'usage_data', v_usage,
      'manual_trigger', true
    )
  );
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.send_monthly_billing_summaries() TO service_role;
GRANT EXECUTE ON FUNCTION public.create_next_billing_cycle(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.send_billing_summary_for_account(UUID) TO authenticated;

COMMENT ON FUNCTION public.send_monthly_billing_summaries IS 'Sends monthly billing summary emails and creates next billing cycle';
COMMENT ON FUNCTION public.create_next_billing_cycle IS 'Creates the next billing cycle for a subscription';
COMMENT ON FUNCTION public.send_billing_summary_for_account IS 'Manually triggers billing summary email for an account';