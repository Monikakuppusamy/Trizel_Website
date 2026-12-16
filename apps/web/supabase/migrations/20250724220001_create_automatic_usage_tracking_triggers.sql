-- Create automatic usage tracking triggers for common events

-- 1. Track invoice processing (only if invoices table exists)
DO $$
BEGIN
  -- Check if invoices table exists
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_name = 'invoices'
  ) THEN
    -- Create or replace the function
    CREATE OR REPLACE FUNCTION public.track_invoice_processed()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $func$
    BEGIN
      -- Only track on insert or when status changes to certain states
      IF TG_OP = 'INSERT' OR 
         (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status AND 
          NEW.status IN ('validated', 'approved', 'processing')) THEN
        
        PERFORM track_usage_event(
          p_account_id := NEW.account_id,
          p_metric_type := 'invoices_processed',
          p_quantity := 1,
          p_metadata := jsonb_build_object(
            'invoice_id', NEW.id,
            'invoice_number', NEW.invoice_number,
            'status', NEW.status
          )
        );
      END IF;
      
      RETURN NEW;
    END;
    $func$;

    -- Create trigger for invoice tracking
    DROP TRIGGER IF EXISTS track_invoice_usage ON invoices;
    CREATE TRIGGER track_invoice_usage
      AFTER INSERT OR UPDATE ON invoices
      FOR EACH ROW
      EXECUTE FUNCTION track_invoice_processed();
  ELSE
    RAISE NOTICE 'invoices table does not exist, skipping invoice tracking trigger';
  END IF;
END $$;

-- 2. Track API calls via a function
CREATE OR REPLACE FUNCTION public.track_api_call(
  p_endpoint text,
  p_method text DEFAULT 'GET',
  p_response_time_ms integer DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_id uuid;
BEGIN
  -- Get account from context or auth
  v_account_id := current_setting('app.current_account_id', true)::uuid;
  
  IF v_account_id IS NULL THEN
    -- Try to get from user's primary account
    SELECT a.id INTO v_account_id
    FROM accounts a
    WHERE a.primary_owner_user_id = auth.uid()
      AND a.is_personal_account = true
    LIMIT 1;
  END IF;
  
  IF v_account_id IS NOT NULL THEN
    PERFORM track_usage_event(
      p_account_id := v_account_id,
      p_metric_type := 'api_calls',
      p_quantity := 1,
      p_metadata := jsonb_build_object(
        'endpoint', p_endpoint,
        'method', p_method,
        'response_time_ms', p_response_time_ms
      )
    );
  END IF;
END;
$$;

-- 3. Track storage usage (periodic calculation)
CREATE OR REPLACE FUNCTION public.calculate_storage_usage(
  p_account_id uuid
)
RETURNS decimal
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_storage_gb decimal;
  v_current_date date := CURRENT_DATE;
BEGIN
  -- Calculate total storage in GB
  SELECT 
    COALESCE(SUM(metadata->>'size')::numeric / 1024 / 1024 / 1024, 0)::decimal(10,2)
  INTO v_storage_gb
  FROM storage.objects
  WHERE bucket_id IN ('invoices', 'documents', 'rate_cards')
    AND name LIKE p_account_id::text || '/%';
  
  -- Update usage tracking
  INSERT INTO usage_tracking (
    account_id,
    metric_type,
    quantity,
    period_start,
    period_end
  ) VALUES (
    p_account_id,
    'storage_gb',
    v_storage_gb,
    v_current_date,
    v_current_date
  )
  ON CONFLICT (account_id, metric_type, period_start) 
  DO UPDATE SET
    quantity = EXCLUDED.quantity,
    updated_at = now();
  
  RETURN v_storage_gb;
END;
$$;

-- 4. Track email notifications (only if email_logs table exists)
DO $$
BEGIN
  -- Check if email_logs table exists
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_name = 'email_logs'
  ) THEN
    -- Create or replace the function
    CREATE OR REPLACE FUNCTION public.track_email_sent()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $func$
    BEGIN
      IF NEW.status = 'sent' THEN
        PERFORM track_usage_event(
          p_account_id := NEW.account_id,
          p_metric_type := 'email_notifications',
          p_quantity := 1,
          p_metadata := jsonb_build_object(
            'email_log_id', NEW.id,
            'template_key', NEW.template_key,
            'recipient', NEW.recipient_email
          )
        );
      END IF;
      
      RETURN NEW;
    END;
    $func$;

    -- Create trigger for email tracking
    DROP TRIGGER IF EXISTS track_email_usage ON email_logs;
    CREATE TRIGGER track_email_usage
      AFTER INSERT OR UPDATE ON email_logs
      FOR EACH ROW
      WHEN (NEW.status = 'sent')
      EXECUTE FUNCTION track_email_sent();
  ELSE
    RAISE NOTICE 'email_logs table does not exist, skipping email tracking trigger';
  END IF;
END $$;

-- 5. Function to track custom events
CREATE OR REPLACE FUNCTION public.track_custom_usage(
  p_event_name text,
  p_quantity integer DEFAULT 1,
  p_metadata jsonb DEFAULT '{}'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_id uuid;
  v_metric_type usage_metric_type;
BEGIN
  -- Get current account
  v_account_id := current_setting('app.current_account_id', true)::uuid;
  
  IF v_account_id IS NULL THEN
    SELECT a.id INTO v_account_id
    FROM accounts a
    JOIN accounts_memberships am ON am.account_id = a.id
    WHERE am.user_id = auth.uid()
    ORDER BY a.created_at DESC
    LIMIT 1;
  END IF;
  
  -- Map event name to metric type
  v_metric_type := CASE p_event_name
    WHEN 'file_upload' THEN 'storage_gb'
    WHEN 'report_generated' THEN 'api_calls'
    WHEN 'validation_run' THEN 'invoices_processed'
    ELSE 'api_calls'  -- Default to API calls
  END;
  
  IF v_account_id IS NOT NULL THEN
    PERFORM track_usage_event(
      p_account_id := v_account_id,
      p_metric_type := v_metric_type,
      p_quantity := p_quantity,
      p_metadata := p_metadata || jsonb_build_object('event_name', p_event_name)
    );
  END IF;
END;
$$;

-- 6. Scheduled job to process usage events (run every 5 minutes)
CREATE OR REPLACE FUNCTION public.schedule_process_usage_events()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Process batch of events
  PERFORM process_usage_events_batch();
  
  -- Update storage usage for active accounts
  PERFORM calculate_storage_usage(id)
  FROM accounts
  WHERE created_at > CURRENT_DATE - interval '90 days'
    AND is_personal_account = false;
END;
$$;

-- 7. Monthly billing cycle finalization
CREATE OR REPLACE FUNCTION public.finalize_monthly_billing_cycles()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_last_day date;
BEGIN
  -- Get last day of previous month
  v_last_day := date_trunc('month', CURRENT_DATE) - interval '1 day';
  
  -- Finalize all active billing cycles that ended
  PERFORM finalize_billing_cycle(account_id, v_last_day)
  FROM billing_cycles
  WHERE status = 'active'
    AND period_end = v_last_day;
END;
$$;

-- 8. Create helper view for current usage
CREATE OR REPLACE VIEW public.current_usage_view AS
SELECT 
  a.id as account_id,
  a.name as account_name,
  bc.id as billing_cycle_id,
  bc.period_start,
  bc.period_end,
  pt.tier_name as pricing_tier_name,
  bc.base_amount,
  bc.overage_amount,
  bc.total_amount,
  ut.metric_type,
  SUM(ut.quantity) as current_usage,
  ul.limit_value,
  ul.overage_allowed,
  ul.overage_rate,
  CASE 
    WHEN ul.limit_value IS NULL THEN 0
    WHEN SUM(ut.quantity) > ul.limit_value THEN (SUM(ut.quantity) - ul.limit_value) * ul.overage_rate
    ELSE 0
  END as potential_overage_charge
FROM accounts a
JOIN billing_cycles bc ON bc.account_id = a.id AND bc.status = 'active'
LEFT JOIN pricing_tiers pt ON pt.id = bc.pricing_tier_id
LEFT JOIN usage_tracking ut ON ut.account_id = a.id 
  AND ut.period_start >= bc.period_start 
  AND ut.period_start <= bc.period_end
LEFT JOIN usage_limits ul ON ul.pricing_tier_id = bc.pricing_tier_id 
  AND ul.metric_type = ut.metric_type
WHERE a.is_personal_account = false
GROUP BY a.id, a.name, bc.id, bc.period_start, bc.period_end, 
         pt.tier_name, bc.base_amount, bc.overage_amount, 
         bc.total_amount, ut.metric_type, ul.limit_value, 
         ul.overage_allowed, ul.overage_rate;

-- Grant permissions
GRANT SELECT ON public.current_usage_view TO authenticated;
GRANT EXECUTE ON FUNCTION public.track_api_call(text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.track_custom_usage(text, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_storage_usage(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.schedule_process_usage_events() TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_monthly_billing_cycles() TO service_role;

COMMENT ON FUNCTION public.track_api_call IS 'Track API call usage for the current account';
COMMENT ON FUNCTION public.track_custom_usage IS 'Track custom usage events';
COMMENT ON FUNCTION public.calculate_storage_usage IS 'Calculate and update storage usage for an account';
COMMENT ON VIEW public.current_usage_view IS 'View of current billing cycle usage and charges';