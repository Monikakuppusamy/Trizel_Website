-- =====================================================
-- FIX: Recreate corrupted RLS policies from migration
-- 20260415032531_fix_rls_security_advisor_warnings.sql
--
-- Root cause: markdown hyperlink syntax in WHERE clauses
-- caused CREATE POLICY to store broken expressions.
-- Policies exist but never match any rows.
-- =====================================================

ALTER TABLE public.template_update_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.template_update_affected_cards ENABLE ROW LEVEL SECURITY;
ALTER VIEW public.lsp_all_customers_view SET (security_invoker = true);

-- Fix policy for template_update_batches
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

-- Fix policy for template_update_affected_cards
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