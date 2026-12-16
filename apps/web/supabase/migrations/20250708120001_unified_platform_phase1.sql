-- =====================================================
-- TRIZEL UNIFIED PLATFORM - PHASE 1: FOUNDATION
-- Week 1: Account System & Dashboard Configuration
-- =====================================================

-- 1. ACCOUNT TYPE SYSTEM
-- Add account_type to existing accounts table
ALTER TABLE public.accounts 
ADD COLUMN IF NOT EXISTS account_type text NOT NULL DEFAULT 'shipper' 
CHECK (account_type IN ('lsp', 'shipper'));

-- Create index for efficient filtering
CREATE INDEX IF NOT EXISTS idx_accounts_type ON public.accounts(account_type);

-- Add account type to account creation function
CREATE OR REPLACE FUNCTION public.create_team_account(
  account_name text,
  account_type text DEFAULT 'shipper'
) RETURNS public.accounts
AS $$
DECLARE
    new_account public.accounts;
BEGIN
    IF (NOT public.is_set('enable_team_accounts')) THEN
        RAISE EXCEPTION 'Team accounts are not enabled';
    END IF;

    -- Validate account type
    IF account_type NOT IN ('lsp', 'shipper') THEN
        RAISE EXCEPTION 'Invalid account type. Must be either "lsp" or "shipper"';
    END IF;

    INSERT INTO public.accounts(
        name,
        is_personal_account,
        account_type)
    VALUES (
        account_name,
        false,
        account_type)
    RETURNING * INTO new_account;

    RETURN new_account;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. USER PREFERENCES TABLE
CREATE TABLE IF NOT EXISTS public.user_preferences (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  
  -- Display preferences
  default_currency text DEFAULT 'USD',
  date_format text DEFAULT 'DD/MM/YYYY' CHECK (date_format IN ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
  number_format text DEFAULT 'en-US' CHECK (number_format IN ('en-US', 'en-GB', 'de-DE', 'fr-FR')),
  timezone text DEFAULT 'UTC',
  language text DEFAULT 'en' CHECK (language IN ('en', 'es', 'fr', 'de', 'zh')),
  
  -- Dashboard configuration
  dashboard_layout jsonb DEFAULT '{"type": "grid", "columns": 3}'::jsonb,
  dashboard_view_mode text DEFAULT 'daily' CHECK (dashboard_view_mode IN ('daily', 'weekly', 'monthly')),
  
  -- Saved filters and views
  saved_filters jsonb DEFAULT '[]'::jsonb,
  saved_views jsonb DEFAULT '[]'::jsonb,
  
  -- Widget preferences
  widget_settings jsonb DEFAULT '{}'::jsonb,
  
  -- UI preferences
  sidebar_collapsed boolean DEFAULT false,
  compact_mode boolean DEFAULT false,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 3. DASHBOARD WIDGETS CONFIGURATION
CREATE TABLE IF NOT EXISTS public.dashboard_widgets (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  widget_code text UNIQUE NOT NULL,
  widget_name text NOT NULL,
  widget_description text,
  widget_type text NOT NULL CHECK (widget_type IN ('chart', 'stat', 'list', 'calendar', 'table', 'map')),
  default_size text DEFAULT 'medium' CHECK (default_size IN ('small', 'medium', 'large', 'full')),
  
  -- Widget category
  category text NOT NULL CHECK (category IN ('overview', 'operations', 'financial', 'analytics', 'tasks')),
  
  -- Access control
  allowed_account_types text[] DEFAULT ARRAY['lsp', 'shipper'],
  allowed_roles text[],
  min_tier_level integer DEFAULT 1, -- Minimum pricing tier level required
  
  -- Configuration
  is_active boolean DEFAULT true,
  is_default boolean DEFAULT false, -- Show by default for new users
  config_schema jsonb, -- JSON schema for widget-specific configuration
  data_source text, -- API endpoint or function name
  refresh_interval integer DEFAULT 300, -- Seconds between auto-refresh
  
  -- Display order
  sort_order integer DEFAULT 0,
  
  created_at timestamptz DEFAULT now()
);

-- 4. USER DASHBOARD WIDGET INSTANCES
CREATE TABLE IF NOT EXISTS public.user_dashboard_widgets (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  widget_id uuid REFERENCES public.dashboard_widgets(id) ON DELETE CASCADE,
  
  -- Position and display
  position integer NOT NULL,
  size text DEFAULT 'medium' CHECK (size IN ('small', 'medium', 'large', 'full')),
  is_visible boolean DEFAULT true,
  
  -- Widget configuration
  config jsonb DEFAULT '{}'::jsonb,
  
  -- Time period preferences
  time_period text DEFAULT 'current' CHECK (time_period IN ('current', 'custom', 'comparative')),
  custom_date_range jsonb, -- {from: date, to: date}
  comparison_period text, -- 'previous_period', 'previous_year', etc.
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  UNIQUE(user_id, position)
);

-- 5. CREATE INDEXES
CREATE INDEX IF NOT EXISTS idx_user_preferences_user_id ON public.user_preferences(user_id);
CREATE INDEX IF NOT EXISTS idx_dashboard_widgets_category ON public.dashboard_widgets(category);
CREATE INDEX IF NOT EXISTS idx_dashboard_widgets_active ON public.dashboard_widgets(is_active);
CREATE INDEX IF NOT EXISTS idx_user_dashboard_widgets_user_id ON public.user_dashboard_widgets(user_id);
CREATE INDEX IF NOT EXISTS idx_user_dashboard_widgets_visible ON public.user_dashboard_widgets(user_id, is_visible);

-- 6. ENABLE RLS
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dashboard_widgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_dashboard_widgets ENABLE ROW LEVEL SECURITY;

-- 7. RLS POLICIES

-- User preferences - users can only manage their own
CREATE POLICY "user_preferences_self_select" ON public.user_preferences
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "user_preferences_self_insert" ON public.user_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_preferences_self_update" ON public.user_preferences
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_preferences_self_delete" ON public.user_preferences
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Dashboard widgets - all authenticated users can read active widgets
CREATE POLICY "dashboard_widgets_read" ON public.dashboard_widgets
  FOR SELECT TO authenticated
  USING (is_active = true);

-- User dashboard widgets - users can only manage their own
CREATE POLICY "user_dashboard_widgets_self_select" ON public.user_dashboard_widgets
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "user_dashboard_widgets_self_insert" ON public.user_dashboard_widgets
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_dashboard_widgets_self_update" ON public.user_dashboard_widgets
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_dashboard_widgets_self_delete" ON public.user_dashboard_widgets
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 8. FUNCTIONS

-- Function to get user's dashboard configuration
CREATE OR REPLACE FUNCTION public.get_user_dashboard_config(p_user_id uuid DEFAULT auth.uid())
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_preferences jsonb;
  v_widgets jsonb;
  v_account_type text;
BEGIN
  -- Get user's account type
  SELECT a.account_type INTO v_account_type
  FROM public.accounts a
  WHERE a.id = p_user_id;

  -- Get user preferences
  SELECT row_to_json(up.*) INTO v_preferences
  FROM public.user_preferences up
  WHERE up.user_id = p_user_id;

  -- Get user's widgets with details
  SELECT jsonb_agg(
    jsonb_build_object(
      'id', udw.id,
      'widget_id', udw.widget_id,
      'widget_code', dw.widget_code,
      'widget_name', dw.widget_name,
      'widget_type', dw.widget_type,
      'category', dw.category,
      'position', udw.position,
      'size', udw.size,
      'is_visible', udw.is_visible,
      'config', udw.config,
      'time_period', udw.time_period,
      'custom_date_range', udw.custom_date_range,
      'data_source', dw.data_source,
      'refresh_interval', dw.refresh_interval
    ) ORDER BY udw.position
  ) INTO v_widgets
  FROM public.user_dashboard_widgets udw
  JOIN public.dashboard_widgets dw ON dw.id = udw.widget_id
  WHERE udw.user_id = p_user_id
    AND udw.is_visible = true
    AND dw.is_active = true
    AND (
      v_account_type = ANY(dw.allowed_account_types) 
      OR dw.allowed_account_types IS NULL
    );

  RETURN jsonb_build_object(
    'preferences', COALESCE(v_preferences, '{}'::jsonb),
    'widgets', COALESCE(v_widgets, '[]'::jsonb),
    'account_type', v_account_type
  );
END;
$$;

-- Function to initialize default dashboard for new users
CREATE OR REPLACE FUNCTION public.initialize_user_dashboard(p_user_id uuid DEFAULT auth.uid())
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_account_type text;
  v_position integer := 0;
BEGIN
  -- Get user's account type
  SELECT a.account_type INTO v_account_type
  FROM public.accounts a
  WHERE a.id = p_user_id;

  -- Create default user preferences
  INSERT INTO public.user_preferences (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  -- Add default widgets based on account type
  INSERT INTO public.user_dashboard_widgets (user_id, widget_id, position, size)
  SELECT 
    p_user_id,
    dw.id,
    ROW_NUMBER() OVER (ORDER BY dw.sort_order, dw.created_at) - 1,
    dw.default_size
  FROM public.dashboard_widgets dw
  WHERE dw.is_default = true
    AND dw.is_active = true
    AND (
      v_account_type = ANY(dw.allowed_account_types) 
      OR dw.allowed_account_types IS NULL
    )
  ON CONFLICT (user_id, position) DO NOTHING;
END;
$$;

-- Trigger to initialize dashboard when user preferences are created
CREATE OR REPLACE FUNCTION public.trigger_initialize_dashboard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM public.initialize_user_dashboard(NEW.user_id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER initialize_dashboard_on_preferences
  AFTER INSERT ON public.user_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.trigger_initialize_dashboard();

-- 9. UPDATE EXISTING ACCOUNTS
-- Set all existing accounts as shippers (current customer focus)
UPDATE public.accounts 
SET account_type = 'shipper' 
WHERE account_type IS NULL 
  AND is_personal_account = false;

-- Personal accounts should also have a type
UPDATE public.accounts 
SET account_type = 'shipper' 
WHERE account_type IS NULL 
  AND is_personal_account = true;

-- 10. SEED DEFAULT DASHBOARD WIDGETS
INSERT INTO public.dashboard_widgets (
  widget_code, 
  widget_name, 
  widget_description,
  widget_type, 
  category,
  default_size,
  allowed_account_types,
  is_default,
  sort_order,
  data_source,
  refresh_interval
) VALUES
-- Common widgets for both LSP and Shipper
('pending_tasks', 'Pending Tasks', 'Tasks requiring your attention', 'list', 'tasks', 'medium', ARRAY['lsp', 'shipper'], true, 1, 'get_pending_tasks', 300),
('recent_activity', 'Recent Activity', 'Latest activities in your account', 'list', 'overview', 'large', ARRAY['lsp', 'shipper'], true, 2, 'get_recent_activity', 180),
('monthly_summary', 'Monthly Summary', 'Key metrics for the current month', 'stat', 'overview', 'small', ARRAY['lsp', 'shipper'], true, 3, 'get_monthly_summary', 600),

-- LSP-specific widgets
('active_invoices', 'Active Invoices', 'Invoices pending payment', 'stat', 'financial', 'small', ARRAY['lsp'], true, 4, 'get_active_invoices', 300),
('rate_card_usage', 'Rate Card Usage', 'Most used rate cards', 'chart', 'analytics', 'medium', ARRAY['lsp'], true, 5, 'get_rate_card_usage', 900),
('shipper_connections', 'Connected Shippers', 'Your active shipper connections', 'list', 'operations', 'medium', ARRAY['lsp'], false, 6, 'get_shipper_connections', 600),

-- Shipper-specific widgets
('pending_approvals', 'Pending Approvals', 'Invoices awaiting approval', 'stat', 'financial', 'small', ARRAY['shipper'], true, 4, 'get_pending_approvals', 180),
('spend_analytics', 'Spend Analytics', 'Monthly spend by LSP', 'chart', 'analytics', 'large', ARRAY['shipper'], true, 5, 'get_spend_analytics', 900),
('lsp_connections', 'Connected LSPs', 'Your logistics service providers', 'list', 'operations', 'medium', ARRAY['shipper'], false, 6, 'get_lsp_connections', 600),

-- DILO widgets
('today_metrics', 'Today''s Metrics', 'Key metrics for today', 'stat', 'overview', 'medium', ARRAY['lsp', 'shipper'], false, 10, 'get_today_metrics', 300),
('today_tasks', 'Today''s Tasks', 'Tasks due today', 'list', 'tasks', 'medium', ARRAY['lsp', 'shipper'], false, 11, 'get_today_tasks', 300),

-- WILO widgets
('weekly_trends', 'Weekly Trends', 'This week vs last week', 'chart', 'analytics', 'large', ARRAY['lsp', 'shipper'], false, 20, 'get_weekly_trends', 600),
('week_forecast', 'Week Forecast', 'Upcoming week overview', 'calendar', 'overview', 'medium', ARRAY['lsp', 'shipper'], false, 21, 'get_week_forecast', 600),

-- MILO widgets
('monthly_comparison', 'Monthly Comparison', 'Month over month analysis', 'chart', 'analytics', 'large', ARRAY['lsp', 'shipper'], false, 30, 'get_monthly_comparison', 900),
('month_heatmap', 'Activity Heatmap', 'Daily activity this month', 'map', 'analytics', 'large', ARRAY['lsp', 'shipper'], false, 31, 'get_month_heatmap', 900);

-- Grant necessary permissions
GRANT SELECT ON public.dashboard_widgets TO authenticated;
GRANT ALL ON public.user_preferences TO authenticated;
GRANT ALL ON public.user_dashboard_widgets TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_dashboard_config TO authenticated;
GRANT EXECUTE ON FUNCTION public.initialize_user_dashboard TO authenticated;

-- Add helpful comments
COMMENT ON TABLE public.user_preferences IS 'Stores user-specific preferences for display, formatting, and dashboard configuration';
COMMENT ON TABLE public.dashboard_widgets IS 'Master list of available dashboard widgets with their configuration';
COMMENT ON TABLE public.user_dashboard_widgets IS 'User-specific widget instances with position and configuration';
COMMENT ON COLUMN public.accounts.account_type IS 'Type of account: lsp (Logistics Service Provider) or shipper';
COMMENT ON FUNCTION public.get_user_dashboard_config IS 'Returns complete dashboard configuration for a user including preferences and widgets';
COMMENT ON FUNCTION public.initialize_user_dashboard IS 'Sets up default dashboard widgets for a new user based on their account type';