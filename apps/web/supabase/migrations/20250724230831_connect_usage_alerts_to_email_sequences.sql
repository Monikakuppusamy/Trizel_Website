-- Migration: Connect usage alerts to email sequences with per-customer customization

-- Table to track sent emails and prevent duplicates
CREATE TABLE IF NOT EXISTS public.usage_email_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  email_sequence_id UUID NOT NULL REFERENCES public.usage_email_sequences(id),
  metric_type TEXT NOT NULL,
  threshold_percentage INTEGER,
  billing_period_start DATE,
  email_sent_to TEXT NOT NULL,
  email_subject TEXT NOT NULL,
  email_body TEXT NOT NULL,
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  metadata JSONB DEFAULT '{}',
  UNIQUE(account_id, email_sequence_id, billing_period_start, metric_type)
);

-- Table for customer-specific email customizations
CREATE TABLE IF NOT EXISTS public.customer_email_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  email_sequence_id UUID REFERENCES public.usage_email_sequences(id),
  -- If email_sequence_id is NULL, these are global preferences for the account
  is_enabled BOOLEAN DEFAULT true,
  custom_subject TEXT,
  custom_template TEXT,
  additional_recipients TEXT[], -- Array of additional email addresses
  reply_to_email TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(account_id, email_sequence_id)
);

-- Create billing events table for webhook processing (separate from conversion tracking usage_events)
CREATE TABLE IF NOT EXISTS public.billing_usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL CHECK (event_type IN ('usage_threshold_reached', 'billing_cycle_end', 'overage_detected')),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  event_data JSONB NOT NULL,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Function to get email template with customer customizations
CREATE OR REPLACE FUNCTION public.get_customized_email_template(
  p_account_id UUID,
  p_email_sequence_id UUID
) RETURNS TABLE (
  is_enabled BOOLEAN,
  email_subject TEXT,
  email_template TEXT,
  additional_recipients TEXT[],
  reply_to_email TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sequence RECORD;
  v_preferences RECORD;
BEGIN
  -- Get the base email sequence
  SELECT * INTO v_sequence
  FROM usage_email_sequences
  WHERE id = p_email_sequence_id
    AND is_active = true;
    
  IF NOT FOUND THEN
    RETURN;
  END IF;
  
  -- Get customer preferences
  SELECT * INTO v_preferences
  FROM customer_email_preferences
  WHERE account_id = p_account_id
    AND email_sequence_id = p_email_sequence_id;
  
  -- Return merged configuration
  RETURN QUERY
  SELECT
    COALESCE(v_preferences.is_enabled, true) AS is_enabled,
    COALESCE(v_preferences.custom_subject, v_sequence.email_subject) AS email_subject,
    COALESCE(v_preferences.custom_template, v_sequence.email_template) AS email_template,
    COALESCE(v_preferences.additional_recipients, ARRAY[]::TEXT[]) AS additional_recipients,
    v_preferences.reply_to_email AS reply_to_email;
END;
$$;

-- Updated check_usage_alerts function to create events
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
  v_account RECORD;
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
  
  -- Get account details
  SELECT * INTO v_account
  FROM accounts
  WHERE id = p_account_id;
  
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
    -- Mark as notified
    UPDATE usage_alerts
    SET notified_at = NOW()
    WHERE id = v_alert.id;
    
    -- Create event for email processing
    INSERT INTO billing_usage_events (
      event_type,
      account_id,
      event_data
    ) VALUES (
      'usage_threshold_reached',
      p_account_id,
      jsonb_build_object(
        'metric_type', p_metric_type::TEXT,
        'metric_display_name', CASE p_metric_type::TEXT
          WHEN 'invoices_processed' THEN 'Invoices'
          WHEN 'storage_gb' THEN 'Storage'
          WHEN 'users_active' THEN 'Active Users'
          WHEN 'rate_cards_active' THEN 'Rate Cards'
          ELSE p_metric_type::TEXT
        END,
        'usage_percentage', v_usage_percentage,
        'threshold_percentage', v_alert.threshold_percentage,
        'current_usage', v_usage_record.quantity,
        'limit', v_limit.limit_value,
        'unit', v_usage_record.unit,
        'overage_allowed', v_limit.overage_allowed,
        'overage_rate', v_limit.overage_rate,
        'account_name', v_account.name,
        'account_email', v_account.email,
        'period_start', v_usage_record.period_start,
        'period_end', v_usage_record.period_end
      )
    );
  END LOOP;
END;
$$;

-- Function to process billing cycle end
CREATE OR REPLACE FUNCTION public.process_billing_cycle_end(
  p_billing_cycle_id UUID
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cycle RECORD;
  v_account RECORD;
  v_usage RECORD;
  v_overages JSONB := '[]'::JSONB;
  v_total_base DECIMAL := 0;
  v_total_overage DECIMAL := 0;
BEGIN
  -- Get billing cycle
  SELECT * INTO v_cycle
  FROM billing_cycles
  WHERE id = p_billing_cycle_id;
  
  IF NOT FOUND THEN
    RETURN;
  END IF;
  
  -- Get account
  SELECT * INTO v_account
  FROM accounts
  WHERE id = v_cycle.account_id;
  
  -- Get pricing tier info
  SELECT monthly_price INTO v_total_base
  FROM pricing_tiers
  WHERE id = v_cycle.pricing_tier_id;
  
  -- Calculate overages
  FOR v_usage IN
    SELECT 
      ut.metric_type,
      ut.quantity as current_usage,
      ul.limit_value,
      ul.overage_rate,
      GREATEST(0, ut.quantity - ul.limit_value) as overage_quantity,
      GREATEST(0, ut.quantity - ul.limit_value) * ul.overage_rate as overage_charge
    FROM usage_tracking ut
    JOIN usage_limits ul ON ul.metric_type = ut.metric_type
    WHERE ut.account_id = v_cycle.account_id
      AND ut.period_start = v_cycle.period_start
      AND ul.pricing_tier_id = v_cycle.pricing_tier_id
      AND ul.overage_allowed = true
      AND ut.quantity > ul.limit_value
  LOOP
    v_total_overage := v_total_overage + v_usage.overage_charge;
    v_overages := v_overages || jsonb_build_object(
      'metric', v_usage.metric_type::TEXT,
      'overage_quantity', v_usage.overage_quantity,
      'unit', CASE v_usage.metric_type::TEXT
        WHEN 'storage_gb' THEN 'GB'
        ELSE 'units'
      END,
      'charge_amount', v_usage.overage_charge
    );
  END LOOP;
  
  -- Create billing cycle end event
  INSERT INTO billing_usage_events (
    event_type,
    account_id,
    event_data
  ) VALUES (
    'billing_cycle_end',
    v_cycle.account_id,
    jsonb_build_object(
      'billing_cycle_id', p_billing_cycle_id,
      'account_name', v_account.name,
      'account_email', v_account.email,
      'month', TO_CHAR(v_cycle.period_start, 'Month YYYY'),
      'period_start', v_cycle.period_start,
      'period_end', v_cycle.period_end,
      'plan_name', (SELECT display_name FROM pricing_tiers WHERE id = v_cycle.pricing_tier_id),
      'base_amount', v_total_base,
      'has_overages', jsonb_array_length(v_overages) > 0,
      'overages', v_overages,
      'total_amount', v_total_base + v_total_overage
    )
  );
END;
$$;

-- Create indexes
CREATE INDEX idx_usage_email_log_account ON public.usage_email_log(account_id);
CREATE INDEX idx_usage_email_log_sent_at ON public.usage_email_log(sent_at);
CREATE INDEX idx_customer_email_preferences_account ON public.customer_email_preferences(account_id);
CREATE INDEX idx_billing_usage_events_unprocessed ON public.billing_usage_events(created_at) WHERE processed_at IS NULL;
CREATE INDEX idx_billing_usage_events_account ON public.billing_usage_events(account_id);

-- Enable RLS
ALTER TABLE public.usage_email_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_email_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_usage_events ENABLE ROW LEVEL SECURITY;

-- RLS Policies

-- Email log: Users can see their own email history
CREATE POLICY "usage_email_log_read" ON public.usage_email_log
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM public.accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- Email preferences: Users can manage their own preferences
CREATE POLICY "customer_email_preferences_manage" ON public.customer_email_preferences
  FOR ALL TO authenticated
  USING (
    account_id IN (
      SELECT id FROM public.accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM public.accounts_memberships 
      WHERE user_id = auth.uid() 
        AND public.has_permission(auth.uid(), account_id, 'settings.manage'::app_permissions)
    )
  );

-- Billing usage events: System only
CREATE POLICY "billing_usage_events_system" ON public.billing_usage_events
  FOR ALL TO service_role
  USING (true);

-- Grant permissions
GRANT SELECT ON public.usage_email_log TO authenticated;
GRANT ALL ON public.customer_email_preferences TO authenticated;
GRANT SELECT ON public.billing_usage_events TO service_role;
GRANT INSERT ON public.billing_usage_events TO authenticated; -- For triggers

-- Add comments
COMMENT ON TABLE public.usage_email_log IS 'Log of all usage-related emails sent to prevent duplicates';
COMMENT ON TABLE public.customer_email_preferences IS 'Customer-specific email customizations and preferences';
COMMENT ON TABLE public.billing_usage_events IS 'Events queue for processing billing usage notifications and billing cycles';