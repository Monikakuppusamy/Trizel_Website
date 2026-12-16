-- Implement comprehensive metered billing and usage tracking system

-- 1. Create billing cycles table if not exists
CREATE TABLE IF NOT EXISTS public.billing_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES accounts(id) NOT NULL,
  pricing_tier_id uuid REFERENCES pricing_tiers(id),
  pricing_tier_name text,
  
  -- Billing period
  period_start date NOT NULL,
  period_end date NOT NULL,
  
  -- Amounts
  base_amount decimal(10,2) DEFAULT 0,
  overage_amount decimal(10,2) DEFAULT 0,
  discount_amount decimal(10,2) DEFAULT 0,
  total_amount decimal(10,2) DEFAULT 0,
  
  -- Status
  status text DEFAULT 'active',
  
  -- Metadata
  usage_summary jsonb DEFAULT '{}',
  invoice_id text,
  paid_at timestamptz,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Add columns if they don't exist
ALTER TABLE public.billing_cycles 
  ADD COLUMN IF NOT EXISTS pricing_tier_name text;

-- Add constraint if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'billing_cycles_unique_period'
  ) THEN
    ALTER TABLE public.billing_cycles 
      ADD CONSTRAINT billing_cycles_unique_period 
      UNIQUE (account_id, period_start, period_end);
  END IF;
END $$;

-- Add status check constraint if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'billing_cycles_status_check'
  ) THEN
    ALTER TABLE public.billing_cycles 
      ADD CONSTRAINT billing_cycles_status_check 
      CHECK (status IN ('active', 'completed', 'invoiced', 'paid', 'overdue'));
  END IF;
END $$;

-- 2. Create metered billing charges table
CREATE TABLE IF NOT EXISTS public.metered_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_cycle_id uuid REFERENCES billing_cycles(id) NOT NULL,
  account_id uuid REFERENCES accounts(id) NOT NULL,
  
  -- Charge details
  metric_type usage_metric_type NOT NULL,
  quantity decimal(10,2) NOT NULL,
  unit_price decimal(10,4) NOT NULL,
  total_amount decimal(10,2) NOT NULL,
  
  -- Context
  description text,
  charge_date date NOT NULL,
  is_overage boolean DEFAULT false,
  
  created_at timestamptz DEFAULT now()
);

-- 3. Add missing columns to usage_realtime_events table if needed
ALTER TABLE public.usage_realtime_events 
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users,
  ADD COLUMN IF NOT EXISTS event_type text;

-- Add processed columns if they don't exist
ALTER TABLE public.usage_realtime_events 
  ADD COLUMN IF NOT EXISTS processed boolean DEFAULT false;
  
ALTER TABLE public.usage_realtime_events 
  ADD COLUMN IF NOT EXISTS processed_at timestamptz;

-- 4. Function to track metered usage event
CREATE OR REPLACE FUNCTION public.track_usage_event(
  p_account_id uuid,
  p_metric_type usage_metric_type,
  p_quantity integer DEFAULT 1,
  p_user_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id uuid;
  v_current_date date;
BEGIN
  v_current_date := CURRENT_DATE;
  
  -- Insert realtime event
  INSERT INTO usage_realtime_events (
    account_id,
    user_id,
    event_type,
    metric_type,
    quantity,
    metadata
  ) VALUES (
    p_account_id,
    COALESCE(p_user_id, auth.uid()),
    p_metric_type::text,
    p_metric_type,
    p_quantity,
    p_metadata
  ) RETURNING id INTO v_event_id;
  
  -- Update or insert usage tracking for the day
  INSERT INTO usage_tracking (
    account_id,
    metric_type,
    quantity,
    unit,
    period_start,
    period_end
  ) VALUES (
    p_account_id,
    p_metric_type,
    p_quantity,
    'count', -- Default unit for most metrics
    v_current_date,
    v_current_date
  )
  ON CONFLICT (account_id, metric_type, period_start, period_end) 
  DO UPDATE SET
    quantity = usage_tracking.quantity + p_quantity,
    updated_at = now();
  
  RETURN v_event_id;
END;
$$;

-- 5. Function to process metered charges for a billing cycle
CREATE OR REPLACE FUNCTION public.process_metered_charges(
  p_billing_cycle_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cycle record;
  v_usage record;
  v_limit record;
  v_charge_amount decimal;
  v_overage_total decimal := 0;
BEGIN
  -- Get billing cycle details
  SELECT * INTO v_cycle
  FROM billing_cycles
  WHERE id = p_billing_cycle_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Billing cycle not found';
  END IF;
  
  -- Clear existing charges for recalculation
  DELETE FROM metered_charges WHERE billing_cycle_id = p_billing_cycle_id;
  
  -- Process each metric type
  FOR v_usage IN
    SELECT 
      metric_type,
      SUM(quantity) as total_quantity
    FROM usage_tracking
    WHERE account_id = v_cycle.account_id
      AND period_start >= v_cycle.period_start
      AND period_start <= v_cycle.period_end
    GROUP BY metric_type
  LOOP
    -- Get limit and pricing for this metric
    SELECT * INTO v_limit
    FROM usage_limits
    WHERE pricing_tier_id = v_cycle.pricing_tier_id
      AND metric_type = v_usage.metric_type;
    
    IF FOUND THEN
      -- Check if usage exceeds limit
      IF v_usage.total_quantity > COALESCE(v_limit.limit_value, 0) AND v_limit.overage_allowed THEN
        -- Calculate overage
        v_charge_amount := (v_usage.total_quantity - v_limit.limit_value) * v_limit.overage_rate;
        
        -- Insert overage charge
        INSERT INTO metered_charges (
          billing_cycle_id,
          account_id,
          metric_type,
          quantity,
          unit_price,
          total_amount,
          description,
          charge_date,
          is_overage
        ) VALUES (
          p_billing_cycle_id,
          v_cycle.account_id,
          v_usage.metric_type,
          v_usage.total_quantity - v_limit.limit_value,
          v_limit.overage_rate,
          v_charge_amount,
          format('Overage charges for %s', v_usage.metric_type),
          v_cycle.period_end,
          true
        );
        
        v_overage_total := v_overage_total + v_charge_amount;
      END IF;
    END IF;
  END LOOP;
  
  -- Update billing cycle with overage amount
  UPDATE billing_cycles
  SET 
    overage_amount = v_overage_total,
    total_amount = base_amount + v_overage_total - COALESCE(discount_amount, 0),
    updated_at = now()
  WHERE id = p_billing_cycle_id;
END;
$$;

-- 6. Function to create or update billing cycle
CREATE OR REPLACE FUNCTION public.ensure_billing_cycle(
  p_account_id uuid,
  p_date date DEFAULT CURRENT_DATE
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_period_start date;
  v_period_end date;
  v_cycle_id uuid;
  v_subscription record;
  v_tier record;
BEGIN
  -- Calculate billing period (monthly)
  v_period_start := date_trunc('month', p_date)::date;
  v_period_end := (date_trunc('month', p_date) + interval '1 month - 1 day')::date;
  
  -- Check if cycle exists
  SELECT id INTO v_cycle_id
  FROM billing_cycles
  WHERE account_id = p_account_id
    AND period_start = v_period_start
    AND period_end = v_period_end;
  
  IF FOUND THEN
    RETURN v_cycle_id;
  END IF;
  
  -- Get active subscription
  SELECT * INTO v_subscription
  FROM account_subscriptions
  WHERE account_id = p_account_id
    AND status = 'active'
  ORDER BY created_at DESC
  LIMIT 1;
  
  -- Get pricing tier details
  IF v_subscription.pricing_tier_id IS NOT NULL THEN
    SELECT * INTO v_tier
    FROM pricing_tiers
    WHERE id = v_subscription.pricing_tier_id;
  END IF;
  
  -- Create new billing cycle
  INSERT INTO billing_cycles (
    account_id,
    pricing_tier_id,
    pricing_tier_name,
    period_start,
    period_end,
    base_amount,
    status
  ) VALUES (
    p_account_id,
    v_subscription.pricing_tier_id,
    v_tier.tier_name,
    v_period_start,
    v_period_end,
    COALESCE(v_tier.monthly_price, 0),
    'active'
  ) RETURNING id INTO v_cycle_id;
  
  RETURN v_cycle_id;
END;
$$;

-- 7. Trigger to process usage events periodically
CREATE OR REPLACE FUNCTION public.process_usage_events_batch()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event record;
  v_current_date date := CURRENT_DATE;
BEGIN
  -- Process unprocessed events
  FOR v_event IN
    SELECT * FROM usage_realtime_events
    WHERE processed = false
    ORDER BY created_at
    LIMIT 1000  -- Process in batches
  LOOP
    -- Update usage tracking
    INSERT INTO usage_tracking (
      account_id,
      metric_type,
      quantity,
      unit,
      period_start,
      period_end
    ) VALUES (
      v_event.account_id,
      v_event.metric_type,
      v_event.quantity,
      'count', -- Default unit for most metrics
      v_current_date,
      v_current_date
    )
    ON CONFLICT (account_id, metric_type, period_start, period_end) 
    DO UPDATE SET
      quantity = usage_tracking.quantity + EXCLUDED.quantity,
      updated_at = now();
    
    -- Mark as processed
    UPDATE usage_realtime_events
    SET processed = true, processed_at = now()
    WHERE id = v_event.id;
  END LOOP;
END;
$$;

-- 8. Function to finalize billing cycle at end of period
CREATE OR REPLACE FUNCTION public.finalize_billing_cycle(
  p_account_id uuid,
  p_period_end date DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cycle record;
  v_cycle_id uuid;
BEGIN
  -- Find the cycle to finalize
  SELECT * INTO v_cycle
  FROM billing_cycles
  WHERE account_id = p_account_id
    AND status = 'active'
    AND period_end = COALESCE(p_period_end, (date_trunc('month', CURRENT_DATE) - interval '1 day')::date)
  ORDER BY period_start DESC
  LIMIT 1;
  
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  
  v_cycle_id := v_cycle.id;
  
  -- Process metered charges
  PERFORM process_metered_charges(v_cycle_id);
  
  -- Generate usage summary
  UPDATE billing_cycles
  SET 
    usage_summary = (
      SELECT jsonb_object_agg(metric_type, jsonb_build_object(
        'quantity', total_quantity,
        'limit', limit_value,
        'overage', GREATEST(0, total_quantity - COALESCE(limit_value, total_quantity))
      ))
      FROM (
        SELECT 
          ut.metric_type,
          SUM(ut.quantity) as total_quantity,
          ul.limit_value
        FROM usage_tracking ut
        LEFT JOIN usage_limits ul ON ul.metric_type = ut.metric_type
          AND ul.pricing_tier_id = v_cycle.pricing_tier_id
        WHERE ut.account_id = v_cycle.account_id
          AND ut.period_start >= v_cycle.period_start
          AND ut.period_start <= v_cycle.period_end
        GROUP BY ut.metric_type, ul.limit_value
      ) usage_data
    ),
    status = 'completed',
    updated_at = now()
  WHERE id = v_cycle_id;
  
  -- Create next billing cycle
  PERFORM ensure_billing_cycle(p_account_id, v_cycle.period_end + interval '1 day');
  
  RETURN v_cycle_id;
END;
$$;

-- 9. Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_billing_cycles_account_period 
  ON billing_cycles(account_id, period_start, period_end);
CREATE INDEX IF NOT EXISTS idx_metered_charges_cycle 
  ON metered_charges(billing_cycle_id);

-- Create index only if processed column exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'usage_realtime_events' 
    AND column_name = 'processed'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_usage_realtime_events_unprocessed 
      ON usage_realtime_events(processed, created_at) WHERE processed = false;
  END IF;
END $$;

-- 10. Enable RLS
ALTER TABLE public.billing_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metered_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_realtime_events ENABLE ROW LEVEL SECURITY;

-- 11. RLS Policies
CREATE POLICY "billing_cycles_own_read" ON public.billing_cycles
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "metered_charges_own_read" ON public.metered_charges
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "usage_realtime_events_own_read" ON public.usage_realtime_events
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- 12. Grant permissions
GRANT EXECUTE ON FUNCTION public.track_usage_event(uuid, usage_metric_type, integer, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_billing_cycle(uuid, date) TO authenticated;

-- Admin functions
GRANT EXECUTE ON FUNCTION public.process_metered_charges(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.process_usage_events_batch() TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_billing_cycle(uuid, date) TO service_role;

COMMENT ON FUNCTION public.track_usage_event IS 'Track a usage event for metered billing';
COMMENT ON FUNCTION public.ensure_billing_cycle IS 'Ensure a billing cycle exists for the current period';
COMMENT ON FUNCTION public.process_metered_charges IS 'Calculate and process metered charges for a billing cycle';
COMMENT ON FUNCTION public.finalize_billing_cycle IS 'Finalize a billing cycle and create the next one';