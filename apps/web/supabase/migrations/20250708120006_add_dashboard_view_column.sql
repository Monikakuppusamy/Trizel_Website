-- =====================================================
-- ADD dashboard_view COLUMN TO user_preferences
-- =====================================================

-- Add the dashboard_view column to user_preferences table
ALTER TABLE public.user_preferences
ADD COLUMN IF NOT EXISTS dashboard_view text DEFAULT 'dilo' CHECK (dashboard_view IN ('dilo', 'wilo', 'milo'));

-- Add comment
COMMENT ON COLUMN public.user_preferences.dashboard_view IS 'User preference for dashboard view type: Day/Week/Month in the Life Of';