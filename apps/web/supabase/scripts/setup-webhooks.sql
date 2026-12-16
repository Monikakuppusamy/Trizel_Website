-- =====================================================
-- ENVIRONMENT WEBHOOK SETUP (All 15 webhooks)
-- =====================================================
-- Run this SQL in the Supabase SQL Editor for each environment.
--
--   DEV:  domain = dev.trizel.ai    secret = '<your-dev-secret>'
--   QA:   domain = qa.trizel.ai     secret = '<your-qa-secret>'
--   PROD: domain = trizel.ai        secret = '<your-prod-secret>'
--
-- >>> BEFORE RUNNING: Find and replace these two placeholders <<<
--   1. Replace all: CHANGE_ME_DOMAIN  → your domain (e.g. qa.trizel.ai or trizel.ai)
--   2. Replace all: CHANGE_ME_SECRET  → your SUPABASE_DB_WEBHOOK_SECRET value
-- =====================================================

-- Drop existing triggers if they exist (safe re-run)
DROP TRIGGER IF EXISTS "invoice_validation_insert" ON "public"."invoices";
DROP TRIGGER IF EXISTS "invoice_validation_update" ON "public"."invoices";
DROP TRIGGER IF EXISTS "trizel-ai-account-delete" ON "public"."accounts";
DROP TRIGGER IF EXISTS "accounts_teardown" ON "public"."accounts";
DROP TRIGGER IF EXISTS "trizel-ai-subscriptions-delete" ON "public"."subscriptions";
DROP TRIGGER IF EXISTS "subscriptions_delete" ON "public"."subscriptions";
DROP TRIGGER IF EXISTS "trizel-ai-invitiations-insert" ON "public"."invitations";
DROP TRIGGER IF EXISTS "invitations_insert" ON "public"."invitations";
DROP TRIGGER IF EXISTS "subcontractor_invitations_insert" ON "public"."subcontractor_invitations";
DROP TRIGGER IF EXISTS "subscription_request_status_update" ON "public"."subscription_requests";
DROP TRIGGER IF EXISTS "billing_usage_events_insert" ON "public"."billing_usage_events";
DROP TRIGGER IF EXISTS "rate_card_approvals_insert" ON "public"."rate_card_approvals";
DROP TRIGGER IF EXISTS "usage_realtime_events_insert" ON "public"."usage_realtime_events";
DROP TRIGGER IF EXISTS "metered_charges_insert" ON "public"."metered_charges";
DROP TRIGGER IF EXISTS "billing_cycles_update" ON "public"."billing_cycles";
DROP TRIGGER IF EXISTS "partner_invitations_insert" ON "public"."partner_invitations";
DROP TRIGGER IF EXISTS "line_item_validation_changes" ON "public"."invoice_line_items";
DROP TRIGGER IF EXISTS "rate_card_approved_validation_trigger" ON "public"."rate_cards";

-- =====================================================
-- WEBHOOK TRIGGERS (15 + 1 validation trigger = 16 total)
-- =====================================================

-- 1. Invoice validation insert
CREATE TRIGGER "invoice_validation_insert"
    AFTER INSERT ON "public"."invoices"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 2. Invoice validation update
CREATE TRIGGER "invoice_validation_update"
    AFTER UPDATE ON "public"."invoices"
    FOR EACH ROW
    WHEN (
        old.status IS DISTINCT FROM new.status OR
        old.total_amount IS DISTINCT FROM new.total_amount OR
        old.carrier_id IS DISTINCT FROM new.carrier_id
    )
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 3. Account delete
CREATE TRIGGER "trizel-ai-account-delete"
    AFTER DELETE ON "public"."accounts"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 4. Subscription delete
CREATE TRIGGER "trizel-ai-subscriptions-delete"
    AFTER DELETE ON "public"."subscriptions"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 5. Invitation insert
CREATE TRIGGER "trizel-ai-invitiations-insert"
    AFTER INSERT ON "public"."invitations"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 6. Subcontractor invitations insert
CREATE TRIGGER "subcontractor_invitations_insert"
    AFTER INSERT ON "public"."subcontractor_invitations"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 7. Subscription request status update
CREATE TRIGGER "subscription_request_status_update"
    AFTER UPDATE ON "public"."subscription_requests"
    FOR EACH ROW
    WHEN (old.status IS DISTINCT FROM new.status)
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 8. Billing usage events insert
CREATE TRIGGER "billing_usage_events_insert"
    AFTER INSERT ON "public"."billing_usage_events"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 9. Rate card approvals insert
CREATE TRIGGER "rate_card_approvals_insert"
    AFTER INSERT ON "public"."rate_card_approvals"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 10. Usage realtime events insert
CREATE TRIGGER "usage_realtime_events_insert"
    AFTER INSERT ON "public"."usage_realtime_events"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 11. Metered charges insert
CREATE TRIGGER "metered_charges_insert"
    AFTER INSERT ON "public"."metered_charges"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 12. Billing cycles update
CREATE TRIGGER "billing_cycles_update"
    AFTER UPDATE ON "public"."billing_cycles"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 13. Partner invitations insert
CREATE TRIGGER "partner_invitations_insert"
    AFTER INSERT ON "public"."partner_invitations"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 14. Line item validation changes
CREATE TRIGGER "line_item_validation_changes"
    AFTER INSERT OR UPDATE OR DELETE ON "public"."invoice_line_items"
    FOR EACH ROW
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/db/webhook',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- 15. Rate card approved → trigger invoice re-validation
CREATE TRIGGER "rate_card_approved_validation_trigger"
    AFTER UPDATE ON "public"."rate_cards"
    FOR EACH ROW
    WHEN (new.approval_status = 'approved' AND old.approval_status IS DISTINCT FROM 'approved')
EXECUTE FUNCTION "supabase_functions"."http_request"(
    'https://CHANGE_ME_DOMAIN/api/invoices/trigger-validation',
    'POST',
    '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"CHANGE_ME_SECRET"}',
    '{}',
    '5000'
);

-- =====================================================
-- VERIFICATION
-- =====================================================
SELECT
    tgname AS trigger_name,
    c.relname AS table_name
FROM pg_trigger t
JOIN pg_class c ON t.tgrelid = c.oid
WHERE tgname IN (
    'invoice_validation_insert',
    'invoice_validation_update',
    'trizel-ai-account-delete',
    'trizel-ai-subscriptions-delete',
    'trizel-ai-invitiations-insert',
    'subcontractor_invitations_insert',
    'subscription_request_status_update',
    'billing_usage_events_insert',
    'rate_card_approvals_insert',
    'usage_realtime_events_insert',
    'metered_charges_insert',
    'billing_cycles_update',
    'partner_invitations_insert',
    'line_item_validation_changes',
    'rate_card_approved_validation_trigger'
)
ORDER BY c.relname, tgname;
