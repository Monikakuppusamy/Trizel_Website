-- Create triggers to automatically track usage

-- Track invoice processing
CREATE OR REPLACE FUNCTION public.track_invoice_usage()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only track when invoice is first received or processing
  IF (TG_OP = 'INSERT' AND NEW.status IN ('received', 'processing')) OR
     (TG_OP = 'UPDATE' AND OLD.status NOT IN ('received', 'processing') AND NEW.status IN ('received', 'processing')) THEN
    
    PERFORM track_usage(
      NEW.account_id,
      'invoices_processed'::usage_metric_type,
      1,
      'count',
      jsonb_build_object(
        'invoice_id', NEW.id,
        'invoice_number', NEW.invoice_number
      )
    );
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger for invoice tracking (only if invoices table exists)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'invoices') THEN
    CREATE TRIGGER track_invoice_usage_trigger
    AFTER INSERT OR UPDATE ON public.invoices
    FOR EACH ROW
    EXECUTE FUNCTION track_invoice_usage();
  END IF;
END;
$$;

-- Track rate card usage
CREATE OR REPLACE FUNCTION public.track_rate_card_usage()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_active = true AND (OLD IS NULL OR OLD.is_active = false) THEN
    -- Rate card activated
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      1,
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name
      )
    );
  ELSIF NEW.is_active = false AND OLD.is_active = true THEN
    -- Rate card deactivated
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      -1,
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name
      )
    );
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger for rate card tracking (only if rate_cards table exists)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'rate_cards') THEN
    CREATE TRIGGER track_rate_card_usage_trigger
    AFTER INSERT OR UPDATE ON public.rate_cards
    FOR EACH ROW
    EXECUTE FUNCTION track_rate_card_usage();
  END IF;
END;
$$;

-- Function to get current usage summary
CREATE OR REPLACE FUNCTION public.get_usage_summary(p_account_id UUID)
RETURNS TABLE (
  metric_type usage_metric_type,
  current_usage DECIMAL,
  usage_limit DECIMAL,
  percentage_used INTEGER,
  overage_allowed BOOLEAN,
  overage_rate DECIMAL
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    metrics.metric_type,
    COALESCE(ut.quantity, 0) as current_usage,
    ul.limit_value as usage_limit,
    CASE 
      WHEN ul.limit_value IS NULL THEN 0
      WHEN ul.limit_value = 0 THEN 100
      ELSE LEAST(100, (COALESCE(ut.quantity, 0) / ul.limit_value * 100)::INTEGER)
    END as percentage_used,
    COALESCE(ul.overage_allowed, false) as overage_allowed,
    ul.overage_rate
  FROM (
    SELECT DISTINCT unnest(enum_range(NULL::usage_metric_type)) as metric_type
  ) metrics
  LEFT JOIN usage_tracking ut ON ut.metric_type = metrics.metric_type
    AND ut.account_id = p_account_id
    AND ut.period_start = date_trunc('month', CURRENT_DATE)::DATE
  LEFT JOIN billing_cycles bc ON bc.account_id = p_account_id
    AND bc.status = 'active'
  LEFT JOIN usage_limits ul ON ul.pricing_tier_id = bc.pricing_tier_id
    AND ul.metric_type = metrics.metric_type
  ORDER BY metrics.metric_type;
END;
$$;

-- Function to initialize billing cycle for new accounts
CREATE OR REPLACE FUNCTION public.initialize_billing_cycle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pricing_tier_id UUID;
  v_base_price DECIMAL;
  v_billing_period TEXT;
BEGIN
  -- Only for team accounts
  IF NEW.is_personal_account THEN
    RETURN NEW;
  END IF;
  
  -- Get pricing tier from application if it's a shipper account
  IF NEW.account_type = 'shipper' THEN
    SELECT saa.selected_tier_id, saa.billing_cycle, pt.monthly_price
    INTO v_pricing_tier_id, v_billing_period, v_base_price
    FROM shipper_account_applications saa
    JOIN pricing_tiers pt ON pt.id = saa.selected_tier_id
    WHERE saa.created_account_id = NEW.id;
  END IF;
  
  -- Default to monthly if not specified
  v_billing_period := COALESCE(v_billing_period, 'monthly');
  v_base_price := COALESCE(v_base_price, 0);
  
  -- Create initial billing cycle
  INSERT INTO billing_cycles (
    account_id,
    pricing_tier_id,
    billing_period,
    period_start,
    period_end,
    base_amount,
    status
  ) VALUES (
    NEW.id,
    v_pricing_tier_id,
    v_billing_period,
    date_trunc('month', CURRENT_DATE)::DATE,
    (date_trunc('month', CURRENT_DATE) + interval '1 month' - interval '1 day')::DATE,
    v_base_price,
    'active'
  );
  
  RETURN NEW;
END;
$$;

-- Create trigger for billing cycle initialization
CREATE TRIGGER initialize_billing_cycle_trigger
AFTER INSERT ON public.accounts
FOR EACH ROW
EXECUTE FUNCTION initialize_billing_cycle();

-- Function to reset usage alerts at the beginning of each billing period
CREATE OR REPLACE FUNCTION public.reset_usage_alerts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE usage_alerts
  SET notified_at = NULL
  WHERE DATE_TRUNC('month', notified_at) < DATE_TRUNC('month', CURRENT_DATE);
END;
$$;

-- Function to track active users on sign in
CREATE OR REPLACE FUNCTION public.track_user_sign_in(p_user_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_id UUID;
  v_last_tracked TIMESTAMPTZ;
  v_current_month_start DATE;
BEGIN
  v_current_month_start := date_trunc('month', CURRENT_DATE)::DATE;
  
  -- Get user's accounts
  FOR v_account_id IN 
    SELECT id FROM public.accounts WHERE primary_owner_user_id = p_user_id
    UNION
    SELECT account_id FROM public.accounts_memberships WHERE user_id = p_user_id
  LOOP
    -- Check if we already tracked this user this month
    SELECT updated_at INTO v_last_tracked
    FROM usage_tracking
    WHERE account_id = v_account_id
      AND metric_type = 'users_active'
      AND period_start = v_current_month_start
      AND metadata->>'user_id' = p_user_id::text;
    
    -- Only track if not already tracked this month
    IF v_last_tracked IS NULL THEN
      PERFORM track_usage(
        v_account_id,
        'users_active'::usage_metric_type,
        1,
        'count',
        jsonb_build_object(
          'user_id', p_user_id,
          'first_sign_in_this_month', NOW()
        )
      );
    END IF;
  END LOOP;
END;
$$;

-- Grant execute permission for track_user_sign_in
GRANT EXECUTE ON FUNCTION public.track_user_sign_in(UUID) TO authenticated, service_role;