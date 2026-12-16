-- Fix the monthly billing summary function to use correct column names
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
    -- Get usage summary for this cycle (using quantity instead of usage_count)
    SELECT 
      SUM(CASE WHEN ut.metric_type = 'invoices_processed' THEN ut.quantity ELSE 0 END) as invoices_count,
      SUM(CASE WHEN ut.metric_type = 'users_active' THEN ut.quantity ELSE 0 END) as users_count,
      SUM(CASE WHEN ut.metric_type = 'storage_gb' THEN ut.quantity ELSE 0 END) as storage_gb,
      SUM(CASE WHEN ut.metric_type = 'api_calls' THEN ut.quantity ELSE 0 END) as api_calls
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

COMMENT ON FUNCTION public.send_monthly_billing_summaries IS 'Sends monthly billing summary emails and creates next billing cycle - fixed column names';