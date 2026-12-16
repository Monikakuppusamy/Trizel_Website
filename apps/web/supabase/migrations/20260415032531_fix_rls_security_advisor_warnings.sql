-- =====================================================
-- FIX: Supabase Security Advisor warnings
--
-- Addresses three issues flagged by prod DB linter:
--
-- 1. lsp_all_customers_view lost `security_invoker = true`
--    when redefined via CREATE OR REPLACE VIEW in
--    migration 20260218210853_fix_duplicate_customers_in_unified_view.sql.
--    CREATE OR REPLACE VIEW resets view options in Postgres,
--    so the view fell back to SECURITY DEFINER semantics.
--
-- 2. template_update_batches and template_update_affected_cards
--    had RLS enabled in migration 20250803035405_charge_template_versioning_system.sql,
--    were DROPPED CASCADE in migration 20251128075808_location_based_charge_templates.sql,
--    then recreated in migration 20260407122353_phase5_template_propagation.sql
--    via CREATE TABLE IF NOT EXISTS without re-enabling RLS.
-- =====================================================

-- -----------------------------------------------------
-- 1. Restore security_invoker on lsp_all_customers_view
-- -----------------------------------------------------

ALTER VIEW public.lsp_all_customers_view SET (security_invoker = true);

-- -----------------------------------------------------
-- 2a. Enable RLS on template_update_batches and restore policies
-- -----------------------------------------------------

ALTER TABLE public.template_update_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view template update batches for their templates"
  ON public.template_update_batches;

CREATE POLICY "Users can view template update batches for their templates"
ON public.template_update_batches
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.charge_templates ct
        WHERE ct.id = template_update_batches.template_id
        AND ct.lsp_account_id IN (
            SELECT account_id FROM public.accounts_memberships
            WHERE user_id = (select auth.uid())
        )
    )
);

-- -----------------------------------------------------
-- 2b. Enable RLS on template_update_affected_cards and restore policies
-- -----------------------------------------------------

ALTER TABLE public.template_update_affected_cards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view affected cards for their rate cards"
  ON public.template_update_affected_cards;

CREATE POLICY "Users can view affected cards for their rate cards"
ON public.template_update_affected_cards
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = template_update_affected_cards.rate_card_id
        AND (
            rc.account_id = (select auth.uid())
            OR rc.account_id IN (
                SELECT account_id FROM public.accounts_memberships
                WHERE user_id = (select auth.uid())
            )
        )
    )
);
