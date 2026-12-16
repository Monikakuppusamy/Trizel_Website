-- Create real-time usage events table for monitoring
CREATE TABLE IF NOT EXISTS public.usage_realtime_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  metric_type usage_metric_type NOT NULL,
  quantity DECIMAL(10, 2) NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX idx_usage_realtime_events_account ON public.usage_realtime_events(account_id);
CREATE INDEX idx_usage_realtime_events_created ON public.usage_realtime_events(created_at DESC);
CREATE INDEX idx_usage_realtime_events_metric ON public.usage_realtime_events(metric_type);

-- Enable RLS
ALTER TABLE public.usage_realtime_events ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Users can read their own real-time events
CREATE POLICY "usage_realtime_events_read" ON public.usage_realtime_events
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM public.accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- System can insert events
CREATE POLICY "usage_realtime_events_insert" ON public.usage_realtime_events
  FOR INSERT TO authenticated
  WITH CHECK (
    account_id IN (
      SELECT id FROM public.accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- Grant permissions
GRANT SELECT ON public.usage_realtime_events TO authenticated;
GRANT INSERT ON public.usage_realtime_events TO authenticated;

-- Create a view for real-time monitoring dashboard
CREATE OR REPLACE VIEW public.usage_realtime_dashboard AS
SELECT 
  ure.account_id,
  a.name as account_name,
  ure.metric_type,
  DATE_TRUNC('hour', ure.created_at) as hour,
  COUNT(*) as event_count,
  SUM(ure.quantity) as total_quantity,
  MAX(ure.created_at) as last_event
FROM public.usage_realtime_events ure
JOIN public.accounts a ON a.id = ure.account_id
WHERE ure.created_at >= NOW() - INTERVAL '24 hours'
GROUP BY 
  ure.account_id,
  a.name,
  ure.metric_type,
  DATE_TRUNC('hour', ure.created_at)
ORDER BY hour DESC, account_name;

-- Grant access to the view
GRANT SELECT ON public.usage_realtime_dashboard TO authenticated;

-- Function to clean up old real-time events (keep only last 7 days)
CREATE OR REPLACE FUNCTION public.cleanup_old_realtime_events()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM usage_realtime_events
  WHERE created_at < NOW() - INTERVAL '7 days';
END;
$$;

-- Create a scheduled job to clean up old events (requires pg_cron extension)
-- Note: This is commented out as pg_cron might not be available in all environments
-- You can enable it in production if pg_cron is available
-- SELECT cron.schedule('cleanup-realtime-events', '0 2 * * *', 'SELECT public.cleanup_old_realtime_events();');

COMMENT ON TABLE public.usage_realtime_events IS 'Real-time usage events for monitoring dashboards';
COMMENT ON VIEW public.usage_realtime_dashboard IS 'Aggregated view of real-time usage for monitoring';