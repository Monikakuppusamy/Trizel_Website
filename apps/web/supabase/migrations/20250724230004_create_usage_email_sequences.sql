-- Migration: Create usage email sequences table
-- This table stores email notification sequences for usage limits

CREATE TABLE IF NOT EXISTS public.usage_email_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('usage_threshold', 'overage', 'billing_cycle')),
  threshold_percentage INTEGER CHECK (threshold_percentage >= 0 AND threshold_percentage <= 100),
  metric_type TEXT,
  email_subject TEXT NOT NULL,
  email_template TEXT NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add indexes only if they don't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes 
        WHERE schemaname = 'public' 
        AND indexname = 'idx_usage_email_sequences_active'
    ) THEN
        CREATE INDEX idx_usage_email_sequences_active 
        ON public.usage_email_sequences(is_active) 
        WHERE is_active = true;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes 
        WHERE schemaname = 'public' 
        AND indexname = 'idx_usage_email_sequences_trigger'
    ) THEN
        CREATE INDEX idx_usage_email_sequences_trigger 
        ON public.usage_email_sequences(trigger_type);
    END IF;
END $$;

-- Insert default email sequences only if they don't exist
INSERT INTO public.usage_email_sequences (name, description, trigger_type, threshold_percentage, metric_type, email_subject, email_template) 
SELECT * FROM (VALUES
-- 80% usage warning
('80% Usage Warning', 'Sent when usage reaches 80% of limit', 'usage_threshold', 80, NULL, 
 'Usage Alert: You''ve reached 80% of your {{metric}} limit', 
 'Hi {{customer_name}},

You''ve used 80% of your included {{metric}} for this billing period.

Current usage: {{current_usage}} {{unit}}
Included limit: {{limit}} {{unit}}

Consider upgrading your plan to avoid overage charges.

Best regards,
The Trizel Team'),

-- 100% usage limit reached
('Usage Limit Reached', 'Sent when usage reaches 100% of limit', 'usage_threshold', 100, NULL,
 'Important: You''ve reached your {{metric}} limit',
 'Hi {{customer_name}},

You''ve reached 100% of your included {{metric}} for this billing period.

Current usage: {{current_usage}} {{unit}}
Included limit: {{limit}} {{unit}}

Additional usage will be charged at your plan''s overage rate of {{overage_rate}} per {{unit}}.

To avoid overage charges, consider upgrading to a higher plan.

Best regards,
The Trizel Team'),

-- Monthly billing summary
('Monthly Billing Summary', 'Sent at the end of each billing cycle', 'billing_cycle', NULL, NULL,
 'Your {{month}} Billing Summary',
 'Hi {{customer_name}},

Here''s your billing summary for {{month}}:

Base Plan: {{plan_name}} - {{base_amount}}
{{#if has_overages}}
Usage Charges:
{{#each overages}}
- {{metric}}: {{charge_amount}} ({{overage_quantity}} {{unit}} over limit)
{{/each}}
{{/if}}

Total: {{total_amount}}

Thank you for using Trizel!

Best regards,
The Trizel Team')
) AS new_sequences(name, description, trigger_type, threshold_percentage, metric_type, email_subject, email_template)
WHERE NOT EXISTS (
    SELECT 1 FROM public.usage_email_sequences es 
    WHERE es.name = new_sequences.name
);

-- Enable RLS
ALTER TABLE public.usage_email_sequences ENABLE ROW LEVEL SECURITY;

-- Drop existing policy if it exists and recreate
DROP POLICY IF EXISTS "Super admins can manage email sequences" ON public.usage_email_sequences;

-- RLS policies - only super admins can manage
CREATE POLICY "Super admins can manage email sequences" ON public.usage_email_sequences
  FOR ALL TO authenticated 
  USING (public.is_super_admin()) 
  WITH CHECK (public.is_super_admin());

-- Grant permissions
GRANT SELECT ON public.usage_email_sequences TO authenticated;

-- Add comments
COMMENT ON TABLE public.usage_email_sequences IS 'Email notification templates for usage alerts and billing summaries';
COMMENT ON COLUMN public.usage_email_sequences.trigger_type IS 'When to send: usage_threshold, overage, or billing_cycle';
COMMENT ON COLUMN public.usage_email_sequences.threshold_percentage IS 'For usage_threshold type, at what percentage to trigger';