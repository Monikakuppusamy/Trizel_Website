-- Drop the existing usage_tracking table (it has no data)
DROP TABLE IF EXISTS public.usage_tracking CASCADE;

-- Create usage tracking tables for billing with proper structure

-- Usage metrics enum
CREATE TYPE usage_metric_type AS ENUM (
  'invoices_processed',
  'api_calls',
  'storage_gb',
  'rate_cards_active',
  'users_active',
  'email_notifications',
  'custom_integrations'
);

-- Usage tracking table with proper structure
CREATE TABLE IF NOT EXISTS public.usage_tracking (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  metric_type usage_metric_type NOT NULL,
  quantity DECIMAL(10, 2) NOT NULL DEFAULT 0,
  unit TEXT NOT NULL, -- 'count', 'gb', 'hours', etc.
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(account_id, metric_type, period_start, period_end)
);

-- Usage limits based on pricing tiers
CREATE TABLE IF NOT EXISTS public.usage_limits (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  pricing_tier_id UUID NOT NULL REFERENCES public.pricing_tiers(id) ON DELETE CASCADE,
  metric_type usage_metric_type NOT NULL,
  limit_value DECIMAL(10, 2), -- NULL means unlimited
  overage_allowed BOOLEAN DEFAULT false,
  overage_rate DECIMAL(10, 2), -- Cost per unit over limit
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(pricing_tier_id, metric_type)
);

-- Billing cycles for accounts
CREATE TABLE IF NOT EXISTS public.billing_cycles (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  pricing_tier_id UUID REFERENCES public.pricing_tiers(id),
  billing_period TEXT NOT NULL CHECK (billing_period IN ('monthly', 'annual')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  base_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
  overage_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
  total_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'paid', 'overdue', 'cancelled')),
  invoice_id TEXT, -- External billing system reference
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Usage alerts/notifications
CREATE TABLE IF NOT EXISTS public.usage_alerts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  metric_type usage_metric_type NOT NULL,
  threshold_percentage INTEGER NOT NULL CHECK (threshold_percentage BETWEEN 1 AND 100),
  notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(account_id, metric_type, threshold_percentage)
);

-- Create indexes
CREATE INDEX idx_usage_tracking_account_period ON public.usage_tracking(account_id, period_start, period_end);
CREATE INDEX idx_usage_tracking_metric ON public.usage_tracking(metric_type);
CREATE INDEX idx_billing_cycles_account ON public.billing_cycles(account_id);
CREATE INDEX idx_billing_cycles_status ON public.billing_cycles(status);
CREATE INDEX idx_usage_alerts_account ON public.usage_alerts(account_id);

-- Enable RLS
ALTER TABLE public.usage_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_alerts ENABLE ROW LEVEL SECURITY;

-- RLS Policies

-- Usage tracking: Users can read their own usage
CREATE POLICY "usage_tracking_read" ON public.usage_tracking
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM public.accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- Usage tracking: System can insert/update
CREATE POLICY "usage_tracking_system" ON public.usage_tracking
  FOR ALL TO service_role
  USING (true);

-- Usage limits: Everyone can read (for pricing display)
CREATE POLICY "usage_limits_read" ON public.usage_limits
  FOR SELECT TO authenticated
  USING (true);

-- Usage limits: Only admins can modify
CREATE POLICY "usage_limits_admin" ON public.usage_limits
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Billing cycles: Users can read their own
CREATE POLICY "billing_cycles_read" ON public.billing_cycles
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM public.accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- Billing cycles: System can manage
CREATE POLICY "billing_cycles_system" ON public.billing_cycles
  FOR ALL TO service_role
  USING (true);

-- Usage alerts: Users can manage their own
CREATE POLICY "usage_alerts_manage" ON public.usage_alerts
  FOR ALL TO authenticated
  USING (
    account_id IN (
      SELECT id FROM public.accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM public.accounts_memberships 
      WHERE user_id = auth.uid() 
      AND public.has_permission(auth.uid(), account_id, 'billing.manage')
    )
  );

-- Function to track usage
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
BEGIN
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

-- Function to check usage alerts
CREATE OR REPLACE FUNCTION public.check_usage_alerts(
  p_account_id UUID,
  p_metric_type usage_metric_type
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usage_record RECORD;
  v_limit RECORD;
  v_alert RECORD;
  v_usage_percentage INTEGER;
BEGIN
  -- Get current usage
  SELECT * INTO v_usage_record
  FROM usage_tracking
  WHERE account_id = p_account_id
    AND metric_type = p_metric_type
    AND period_start = date_trunc('month', CURRENT_DATE)::DATE;
    
  IF NOT FOUND THEN
    RETURN;
  END IF;
  
  -- Get limit for this metric
  SELECT ul.* INTO v_limit
  FROM usage_limits ul
  JOIN billing_cycles bc ON bc.pricing_tier_id = ul.pricing_tier_id
  WHERE bc.account_id = p_account_id
    AND bc.status = 'active'
    AND ul.metric_type = p_metric_type;
    
  IF NOT FOUND OR v_limit.limit_value IS NULL THEN
    RETURN; -- No limit or unlimited
  END IF;
  
  -- Calculate usage percentage
  v_usage_percentage := (v_usage_record.quantity / v_limit.limit_value * 100)::INTEGER;
  
  -- Check alerts
  FOR v_alert IN 
    SELECT * FROM usage_alerts
    WHERE account_id = p_account_id
      AND metric_type = p_metric_type
      AND threshold_percentage <= v_usage_percentage
      AND notified_at IS NULL
    ORDER BY threshold_percentage DESC
    LIMIT 1
  LOOP
    -- Create notification (you would implement your notification system here)
    -- For now, just mark as notified
    UPDATE usage_alerts
    SET notified_at = NOW()
    WHERE id = v_alert.id;
    
    -- You could trigger a notification here
  END LOOP;
END;
$$;

-- Function to calculate billing for a period
CREATE OR REPLACE FUNCTION public.calculate_billing(
  p_account_id UUID,
  p_period_start DATE,
  p_period_end DATE
) RETURNS TABLE (
  base_amount DECIMAL,
  overage_amount DECIMAL,
  total_amount DECIMAL,
  usage_details JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pricing_tier_id UUID;
  v_base_price DECIMAL;
  v_overage_total DECIMAL := 0;
  v_usage_details JSONB := '[]'::JSONB;
  v_usage RECORD;
  v_limit RECORD;
  v_overage DECIMAL;
BEGIN
  -- Get account's pricing tier
  SELECT pricing_tier_id, base_amount 
  INTO v_pricing_tier_id, v_base_price
  FROM billing_cycles
  WHERE account_id = p_account_id
    AND period_start = p_period_start
    AND period_end = p_period_end;
    
  IF NOT FOUND THEN
    -- Get from shipper application or default
    SELECT pt.id, pt.monthly_price
    INTO v_pricing_tier_id, v_base_price
    FROM pricing_tiers pt
    LEFT JOIN shipper_account_applications saa ON saa.selected_tier_id = pt.id
    WHERE saa.created_account_id = p_account_id
    LIMIT 1;
    
    IF NOT FOUND THEN
      v_base_price := 0;
    END IF;
  END IF;
  
  -- Calculate overages for each metric
  FOR v_usage IN 
    SELECT ut.*, ul.limit_value, ul.overage_allowed, ul.overage_rate
    FROM usage_tracking ut
    LEFT JOIN usage_limits ul ON ul.pricing_tier_id = v_pricing_tier_id 
      AND ul.metric_type = ut.metric_type
    WHERE ut.account_id = p_account_id
      AND ut.period_start = p_period_start
      AND ut.period_end = p_period_end
  LOOP
    v_overage := 0;
    
    IF v_usage.limit_value IS NOT NULL AND v_usage.quantity > v_usage.limit_value THEN
      IF v_usage.overage_allowed THEN
        v_overage := (v_usage.quantity - v_usage.limit_value) * COALESCE(v_usage.overage_rate, 0);
        v_overage_total := v_overage_total + v_overage;
      END IF;
    END IF;
    
    v_usage_details := v_usage_details || jsonb_build_object(
      'metric_type', v_usage.metric_type,
      'quantity', v_usage.quantity,
      'limit', v_usage.limit_value,
      'overage', v_overage
    );
  END LOOP;
  
  RETURN QUERY
  SELECT 
    v_base_price,
    v_overage_total,
    v_base_price + v_overage_total,
    v_usage_details;
END;
$$;

-- Add some default usage limits for existing pricing tiers
INSERT INTO public.usage_limits (pricing_tier_id, metric_type, limit_value, overage_allowed, overage_rate)
SELECT 
  pt.id,
  'invoices_processed'::usage_metric_type,
  pt.included_monthly_invoices,
  true,
  0.10 -- $0.10 per invoice over limit
FROM public.pricing_tiers pt
WHERE pt.account_type = 'shipper'
ON CONFLICT (pricing_tier_id, metric_type) DO NOTHING;

INSERT INTO public.usage_limits (pricing_tier_id, metric_type, limit_value, overage_allowed, overage_rate)
SELECT 
  pt.id,
  'storage_gb'::usage_metric_type,
  CASE 
    WHEN pt.tier_name = 'starter' THEN 10
    WHEN pt.tier_name = 'professional' THEN 50
    WHEN pt.tier_name = 'business' THEN 200
    ELSE NULL -- Enterprise is unlimited
  END,
  true,
  0.50 -- $0.50 per GB over limit
FROM public.pricing_tiers pt
WHERE pt.account_type = 'shipper'
ON CONFLICT (pricing_tier_id, metric_type) DO NOTHING;

INSERT INTO public.usage_limits (pricing_tier_id, metric_type, limit_value, overage_allowed, overage_rate)
SELECT 
  pt.id,
  'users_active'::usage_metric_type,
  pt.included_users,
  true,
  5.00 -- $5.00 per user over limit
FROM public.pricing_tiers pt
WHERE pt.account_type = 'shipper'
ON CONFLICT (pricing_tier_id, metric_type) DO NOTHING;

INSERT INTO public.usage_limits (pricing_tier_id, metric_type, limit_value, overage_allowed, overage_rate)
SELECT 
  pt.id,
  'rate_cards_active'::usage_metric_type,
  CASE 
    WHEN pt.tier_name = 'starter' THEN 3
    WHEN pt.tier_name = 'professional' THEN 10
    WHEN pt.tier_name = 'business' THEN 50
    ELSE NULL -- Enterprise is unlimited
  END,
  true,
  2.00 -- $2.00 per rate card over limit
FROM public.pricing_tiers pt
WHERE pt.account_type = 'shipper'
ON CONFLICT (pricing_tier_id, metric_type) DO NOTHING;