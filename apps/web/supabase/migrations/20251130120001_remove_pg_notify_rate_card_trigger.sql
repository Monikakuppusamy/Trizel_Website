-- =====================================================
-- INVOICE VALIDATION CRON FIXES
-- Task Group 2: Remove pg_notify Trigger
-- =====================================================

-- The pg_notify trigger was created but has no listener in the application.
-- We keep the HTTP webhook trigger in seed.sql (rate_card_approved_validation_trigger)
-- which directly calls the API endpoint.

-- Drop the pg_notify trigger from rate_cards table
DROP TRIGGER IF EXISTS trigger_rate_card_approval_validation ON public.rate_cards;

-- Drop the associated function
DROP FUNCTION IF EXISTS public.on_rate_card_approved();

-- =====================================================
-- PRODUCTION DEPLOYMENT NOTE
-- =====================================================
-- The HTTP webhook trigger for rate card approval is defined in seed.sql
-- and only runs in local development. For production deployments:
--
-- 1. Create the webhook trigger via Supabase Dashboard > Database > Triggers
-- 2. Configure it to:
--    - Table: rate_cards
--    - Event: UPDATE
--    - Condition: NEW.approval_status = 'approved' AND OLD.approval_status IS DISTINCT FROM 'approved'
--    - URL: https://your-domain.com/api/invoices/trigger-validation
--    - Headers: {"Content-Type": "application/json", "X-Supabase-Event-Signature": "YOUR_WEBHOOK_SECRET"}
--
-- Or use the Supabase CLI to deploy webhooks from configuration.
-- =====================================================
