-- =====================================================
-- TRZ-562: only the party that owns a rate card may update it, and a signed-in update never changes the accounts on it.
--
-- Covers public.rate_cards, UPDATE by a signed-in session (the authenticated role). anon holds no UPDATE grant.
--
-- BEFORE
--   Two permissive policies admit an UPDATE, and either is enough:
--     * "rate_cards_update" (20251126060849_fix_vendor_rate_card_update_policy.sql, the newest definition):
--         1. rate_cards.manage on the card's account_id;
--         2. rate_cards.manage on the card's vendor_account_id;
--         3. a member of the vendor account of the card's vendor relationship, draft cards only;
--         4. the vendor account's own user, draft cards only;
--         5. ANY member of the card's vendor_account_id when that account is an LSP: every role, no permission test,
--            any approval status.
--     * "Partners can manage their own rate cards" (20250823001053, FOR ALL): the partner of an active partner
--       relationship, on that relationship's cards.
--   Clause 5 is the hole. An LSP's lsp_viewer, its field seats (lsp_driver, lsp_airport_staff, lsp_delivery_staff), its
--   finance seats and a plain member could rename a card the LSP assigned to a customer, change its dates and currency,
--   submit it and archive it, on an approved card as well as a draft. The app checks no permission of its own for these
--   edits (rate-card-actions.ts updateRateCard, lsp-rate-card-actions.ts applyChangesToAssignedRateCardsAction): it
--   relies on this policy.
--
-- WHAT THIS CHANGES
--   One RESTRICTIVE policy, "rate_cards_update_owning_party", FOR UPDATE TO authenticated, the same expression for
--   USING and WITH CHECK. A restrictive policy is ANDed with every permissive one, so it can only take access away: an
--   update now needs one of the permissive policies above AND this. It admits:
--     * a holder of rate_cards.manage on the card's host account (account_id), whatever the card's shape: the host's
--       staff make the edits the app makes on any card in their account;
--     * the user whose personal account is the host (account_id = auth.uid()), e.g. a subcontractor's own card;
--     * partner card (partner_relationship_id set): the partner of that relationship;
--     * vendor card (vendor_relationship_id set): the relationship's vendor side, read by rate_card_party_may_edit;
--     * card a vendor or LSP account holds (vendor_account_id set, no relationship), e.g. the copy an LSP assigns to a
--       customer: that account's side, read by rate_card_party_may_edit.
--   rate_card_party_may_edit(account) answers for the vendor side:
--     * an LSP account (account_type 'lsp'), and any account whose row the caller cannot read (it fails closed): a
--       holder of rate_cards.manage on it, its owner seats (owner, lsp_owner) or its primary owner. Decided by Vishnu on 30 Nov 2026: lsp_owner holds rate_cards.view only, so the
--       permission alone would lock the LSP's owner out of the cards it assigned;
--     * an account the caller can read and that is not an LSP: any member of it, or the user whose personal account
--       it is (as before, and as the column guard's party is defined for these shapes).
--
--   THE APP. Row security refuses an update by matching no row, not by an error, so every user-client UPDATE of
--   rate_cards that a refused seat can reach now reads back the rows it changed and treats none as a refusal (the
--   submit after an upload, archive and reactivate, the LSP's markup and apply-changes updates, clearNeedsReviewFlag;
--   updateRateCard already did). applyChangesToAssignedRateCardsAction asks rate_card_party_may_edit before it touches
--   anything, so a seat outside the party is refused before a lane is deleted.
--   So, against clause 5: lsp_operations_manager, lsp_management, lsp_viewer, lsp_accounts, lsp_billing_specialist,
--   the field seats and a plain member of an LSP no longer update any rate card the LSP assigned or holds as a vendor.
--   The same LSP rule applies to a vendor-relationship card whose vendor is an LSP, which clause 5 also reached.
--
--   THE ACCOUNTS ON A CARD. A signed-in update cannot change account_id, vendor_account_id, vendor_relationship_id,
--   partner_relationship_id or parent_rate_card_id: the trigger aa_rate_cards_guard_signed_in_update
--   (20261127150000_guard_rate_card_approval_columns.sql, TS-027) already refuses it for every seat. This migration
--   does not touch the trigger; tests/database/rate-card-update-owning-party.test.sql proves both halves together.
--
-- WHO IS NOT AFFECTED
--   The service role (cron jobs, admin client), the table owner and every SECURITY DEFINER function bypass row level
--   security, so the approval functions, create_rate_card_version, merge_vendor_rate_cards_to_lsp,
--   assign_partner_rate_card_to_customer and the version-activation triggers are unchanged. Every app path whose caller
--   is the card's party keeps working (surveyed 30 Nov 2026 in apps/web: updateRateCard, the submit after an upload, the
--   archive and reactivate, the LSP's apply-changes-to-assigned and markup updates, clearNeedsReviewFlag, the fast upload
--   resume, the subcontractor submit), now only for the seats above.
--
-- NOT CHANGED
--   * The permissive policies stay as they are, so nothing gains access; their clause 5 is now inert for the seats
--     this policy refuses.
--   * SELECT, INSERT and DELETE on rate_cards: an LSP viewer still reads the cards it read before, and the insert and
--     delete rules are as before.
--   * Which LSP roles hold rate_cards.manage (owner, invoice_admin, lsp_account_manager at the time of writing).
--
-- Platform helpers only (has_permission, has_role_on_account, is_account_owner), not the domestic trz_* helpers: the
-- domestic reverse drops those with CASCADE and would take this policy with them.
--
-- The rollback is docs/migrations-rollback/20261130100000_rate_card_update_owning_party.down.sql.
-- =====================================================

CREATE OR REPLACE FUNCTION public.rate_card_party_may_edit(p_account uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
     AND p_account IS NOT NULL
     AND CASE
           -- Fail closed: the any-member rule only for an account the caller can see and that is provably not an LSP.
           -- An account row the caller cannot read gets the LSP rule, the stricter one.
           WHEN EXISTS (SELECT 1 FROM public.accounts a
                         WHERE a.id = p_account AND a.account_type IS DISTINCT FROM 'lsp') THEN
                public.has_role_on_account(p_account)
             OR p_account = (SELECT auth.uid())
           ELSE
                public.has_permission((SELECT auth.uid()), p_account, 'rate_cards.manage'::public.app_permissions)
             OR public.has_role_on_account(p_account, 'owner')
             OR public.has_role_on_account(p_account, 'lsp_owner')
             OR public.is_account_owner(p_account)
         END;
$$;

COMMENT ON FUNCTION public.rate_card_party_may_edit(uuid) IS
  'TRZ-562 · may the caller edit a rate card as the vendor side named by this account? An LSP: rate_cards.manage on it, an owner or lsp_owner seat, or its primary owner. Any other account: a member, or the user whose personal account it is. Read by the restrictive policy rate_cards_update_owning_party.';

REVOKE ALL ON FUNCTION public.rate_card_party_may_edit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rate_card_party_may_edit(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "rate_cards_update_owning_party" ON public.rate_cards;

CREATE POLICY "rate_cards_update_owning_party" ON public.rate_cards
AS RESTRICTIVE
FOR UPDATE TO authenticated
USING (
     public.has_permission((SELECT auth.uid()), account_id, 'rate_cards.manage'::public.app_permissions)
  OR account_id = (SELECT auth.uid())
  OR (partner_relationship_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.partner_relationships pr
         WHERE pr.id = rate_cards.partner_relationship_id
           AND pr.partner_user_id = (SELECT auth.uid())))
  OR (partner_relationship_id IS NULL AND vendor_relationship_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.vendor_relationships vr
         WHERE vr.id = rate_cards.vendor_relationship_id
           AND public.rate_card_party_may_edit(vr.vendor_account_id)))
  OR (partner_relationship_id IS NULL AND vendor_relationship_id IS NULL AND vendor_account_id IS NOT NULL
      AND public.rate_card_party_may_edit(vendor_account_id))
)
WITH CHECK (
     public.has_permission((SELECT auth.uid()), account_id, 'rate_cards.manage'::public.app_permissions)
  OR account_id = (SELECT auth.uid())
  OR (partner_relationship_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.partner_relationships pr
         WHERE pr.id = rate_cards.partner_relationship_id
           AND pr.partner_user_id = (SELECT auth.uid())))
  OR (partner_relationship_id IS NULL AND vendor_relationship_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.vendor_relationships vr
         WHERE vr.id = rate_cards.vendor_relationship_id
           AND public.rate_card_party_may_edit(vr.vendor_account_id)))
  OR (partner_relationship_id IS NULL AND vendor_relationship_id IS NULL AND vendor_account_id IS NOT NULL
      AND public.rate_card_party_may_edit(vendor_account_id))
);

COMMENT ON POLICY "rate_cards_update_owning_party" ON public.rate_cards IS
  'TRZ-562 · restrictive: an UPDATE needs the card''s party as well as a permissive policy. Host account rate_cards.manage or the personal host; the partner of a partner card; the vendor side of a vendor card or of the account the card is held by (rate_card_party_may_edit: for an LSP, rate_cards.manage, an owner or lsp_owner seat, or the primary owner).';
