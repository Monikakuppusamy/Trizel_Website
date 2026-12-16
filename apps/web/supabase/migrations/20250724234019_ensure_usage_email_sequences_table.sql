-- Ensure usage_email_sequences table exists before other migrations try to reference it
-- This is a fix for migration ordering issues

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

-- Only create indexes if table was just created and indexes don't exist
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

-- Enable RLS if not already enabled
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_tables 
        WHERE schemaname = 'public' 
        AND tablename = 'usage_email_sequences' 
        AND rowsecurity = true
    ) THEN
        ALTER TABLE public.usage_email_sequences ENABLE ROW LEVEL SECURITY;
    END IF;
END $$;

-- Grant permissions
GRANT SELECT ON public.usage_email_sequences TO authenticated;

-- Add comment
COMMENT ON TABLE public.usage_email_sequences IS 'Email notification templates for usage alerts and billing summaries - ensured by migration fix';