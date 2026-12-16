-- =====================================================
-- TS-027: a signed-in user may not change a rate card's approval columns outside the approval flow.
--
-- Covers public.rate_cards, UPDATE and INSERT by a signed-in session (the authenticated role; anon
-- is covered as well, it holds no UPDATE or INSERT grant on the table today).
--
-- BEFORE
--   The UPDATE policy "rate_cards_update" (20251126060849_fix_vendor_rate_card_update_policy.sql,
--   the newest definition; no later migration touches it) admits, for USING and for WITH CHECK
--   alike:
--     1. rate_cards.manage on the card's account_id;
--     2. rate_cards.manage on the card's vendor_account_id;
--     3. a member of the vendor account of the card's vendor relationship, draft cards only;
--     4. the vendor account's own user, draft cards only;
--     5. ANY member of the card's vendor_account_id when that account is an LSP: every role,
--        no permission test, any approval status.
--   A second permissive policy, "Partners can manage their own rate cards" (FOR ALL), admits the
--   partner of an active partner relationship on that relationship's cards.
--   Neither policy looks at which columns change, there is no column privilege on the table, and
--   no trigger limited approval_status or is_active, so a policy-admitted caller could write
--   approval_status 'approved' and is_active true on a card with no approver, or move the card to
--   another account_id.
--   The INSERT policies (rate_cards_insert, rate_cards_vendor_insert, rate_cards_insert_policy,
--   the partner policy) did not look at the status columns either, so a member of a vendor account
--   with an active relationship could insert an approved, active card into the customer's account,
--   and rate_cards_insert does not tie the new card's account_id to the vendor relationship.
--
-- WHAT THIS CHANGES
--   Three row triggers: one BEFORE UPDATE and two BEFORE INSERT (the insert guard is registered twice, first
--   and last, see below). The UPDATE trigger, public.rate_cards_guard_signed_in_update, is named so that
--   it fires FIRST among the table's BEFORE UPDATE triggers and sees the values the caller sent. It
--   is SECURITY INVOKER with the search path pinned and acts only when current_user is
--   authenticated or anon. The service role, the table owner and every SECURITY DEFINER function
--   (current_user is the function owner inside one) return at once, so the approval functions,
--   the expiry job and the other definer paths are unchanged. From a signed-in session:
--     * account_id, vendor_account_id, vendor_relationship_id, partner_relationship_id and
--       parent_rate_card_id cannot change (no app flow writes them from a user session; the parent is
--       set when a card is inserted and never updated). parent_rate_card_id is in the list because the
--       existing trigger public.validate_rate_card_ownership (20251202091206, BEFORE INSERT OR UPDATE, fires
--       after this guard) rewrites vendor_account_id from the parent card whenever parent_rate_card_id
--       is set, so a signed-in caller who could point a card at another account's parent card would
--       move the card to that parent's vendor account without ever sending a changed vendor_account_id.
--     * approved_at, rejected_at, rejection_reason, approval_notes and approval_type cannot
--       change. Only the approval functions and the expiry job write them.
--     * approval_status may change in ONE way: draft to submitted or draft to pending_approval,
--       by the party that submit_rate_card_for_approval admits for the same card shape (below),
--       with is_active unchanged by the caller. Every other change is refused: into approved,
--       rejected, archived or under_review, and back to draft.
--     * submitted_at may change only together with that submit transition.
--     * is_active may change (archive and reactivate) only on an approved card whose status stays
--       approved, by the same party.
--   The party, as submit_rate_card_for_approval defines it:
--     partner card (partner_relationship_id set): the partner of that relationship;
--     vendor card (vendor_relationship_id set): a member of the relationship's vendor account, or
--       the user whose personal account it is;
--     assigned or LSP card (vendor_account_id set): a member of that account, or its personal user;
--     any other card: rate_cards.manage on the card's own account.
--   The BEFORE INSERT trigger, public.rate_cards_guard_signed_in_insert, has the same shape (invoker,
--   pinned search path, authenticated or anon only, named to fire first). A signed-in INSERT must be
--   a draft:
--     * approval_status is 'draft' or NULL (the app's internal create sends NULL, which is stored as
--       NULL as before); submitted_at, approved_at, rejected_at, rejection_reason and approval_notes
--       are NULL; approval_type is NULL or 'submitted' (its default, which a copied card carries).
--     * is_active may be true only on a card of the inserter's own account (member of account_id, or
--       account_id is the inserter's personal account) that has no vendor relationship and no partner
--       relationship; every other card is created inactive.
--     * the inserter must be entitled to the account and relationship columns: partner card, the
--       partner of that relationship and account_id is the relationship's LSP account; vendor card,
--       a member (or the personal user) of the relationship's vendor account, account_id is the
--       relationship's customer account, vendor_account_id is null or the vendor account; card with
--       a vendor_account_id and no relationship, a member (or personal user) of that vendor account
--       (this is how an LSP creates the copy it assigns to a customer, in the customer's account);
--       any other card, a member of account_id or its personal user.
--   THE INSERT GUARD ALSO RUNS LAST. public.validate_rate_card_ownership rewrites vendor_account_id from the
--   parent card on an INSERT as well, after the first guard has checked the value the caller sent. The same
--   function is therefore registered a second time as zz_rate_cards_guard_signed_in_insert, which fires after
--   every other BEFORE INSERT trigger (triggers fire in name order) and checks the row as it will be stored.
--   Its checks read only NEW and are the same each time, so a row the first pass admitted and nothing rewrote
--   passes again.
--   Nothing else changes: the policies, the grants, the content columns (name, lanes through their
--   own tables, currency, dates, comments, approval_metadata, version columns) and the rights to
--   edit them are as before.
--
-- WHO LEGITIMATELY WRITES THESE COLUMNS (surveyed in apps/web and packages)
--   Signed-in client, the trigger applies:
--     * rate-card-upload.ts submitRateCardsForApproval: approval_status to submitted, called by
--       the CSV upload actions right after the cards are created as draft.
--     * subcontractor-rate-card-server-actions.ts submitRateCardForApproval: approval_status to
--       pending_approval and submitted_at (the list offers it on draft cards only).
--     * rate-card-vendor-actions.ts archiveRateCardAction: is_active only, offered on approved
--       cards only (archive and reactivate).
--   Inserts from a signed-in client (the INSERT trigger applies; every one sends draft):
--     * rate-card-upload.ts createRateCardsInDatabase (CSV and Excel uploads for vendor, LSP and
--       partner): status draft, is_active true for an LSP upload into the LSP's own account, false
--       for vendor and partner uploads.
--     * rate-card-actions.ts createRateCard (form): status NULL or draft; is_active true for an
--       internal or subcontractor card, false for a vendor or partner card.
--     * rate-card-actions.ts bulkImportRateCards (rate-card-bulk-import-fixed.ts): own account, no
--       status sent (default draft), is_active true.
--     * lsp-rate-card-actions.ts lines 392 and 814 (assign to a customer, with and without markup):
--       draft, is_active false, approval fields NULL, in the customer's account with vendor_account_id
--       the LSP. The copy is built by customerRateCardCopyFields, which starts the approval columns
--       fresh. The first of the two (assignRateCardsToCustomersAction) links the copy to the original
--       with parent_rate_card_id, so validate_rate_card_ownership gives the copy the ORIGINAL's
--       vendor_account_id. When the original's vendor account is not the assigning LSP's, the second
--       insert guard refuses the stored row (42501, "you are not entitled to create a rate card for
--       this account and relationship"): before, the copy was stored under the other vendor account.
--       That refusal is intended and kept. The action turns it into a sentence for the user (the card
--       belongs to another vendor account and is assigned from the account that owns it). Hiding such
--       cards from the assign screen is a later change. The markup variant sets no parent and is not
--       affected.
--     * rate-card-partner-actions.ts createPartnerRateCard and partner-upload-actions.ts: draft,
--       partner relationship, the LSP account.
--     * rate-card-versioning-actions.ts createRateCardVersionAction copies approved_at and is_active
--       from an approved card and would be refused by this trigger. Nothing calls it (the version
--       dialogs use the createRateCardVersionAction of rate-card-vendor-actions.ts, which calls the
--       SECURITY DEFINER create_rate_card_version).
--   SECURITY DEFINER functions that insert, unaffected: create_rate_card_version,
--     create_rate_card_version_from_template_update, assign_partner_rate_card_to_customer,
--     import_subcontractor_rate_card, propagate_template_to_rate_card, import_sample_rate_cards.
--   Service role (admin client), the trigger returns at once:
--     * app/api/cron/auto-reject-expired-rate-cards: approval_status rejected, is_active false,
--       rejected_at, rejection_reason; app/api/cron/rate-card-expiry-notifications writes the
--       expiry timestamps only; processRateCardApprovalAction calls process_rate_card_approval.
--   SECURITY DEFINER functions, the trigger returns at once: process_rate_card_approval,
--     submit_rate_card_for_approval, update_rate_card_approvers, create_rate_card_version,
--     merge_vendor_rate_cards_to_lsp, the version-activation triggers.
--   toggle_rate_card_archive is NOT a legitimate path and is not exempt by design: it is a SECURITY DEFINER
--     function that sets approval_status to approved and is_active on any card of an account when called
--     with unarchive, checking only rate_cards.manage, so the column guard above would not have stopped it.
--     No app code calls it (archive and reactivate are the direct is_active update above), so
--     20261127150099_revoke_toggle_rate_card_archive.sql revokes EXECUTE on it from signed-in roles and
--     pins its search_path.
--
-- NOT CHANGED (recorded so the next reader does not assume it is covered)
--   * A member of an LSP with rate_cards.manage can still insert a DRAFT, inactive card into any
--     customer account (the assign flow does exactly that and no customer relationship is checked
--     anywhere). Tying it to a customer relationship needs a product decision.
--   * Editing the CONTENT of a card by any member of an LSP vendor account (clause 5) is as before:
--     the app uses it when an LSP edits the cards it assigned to a customer. A content change to
--     name, dates or currency on an approved card already sends it back to draft through
--     kit.handle_rate_card_update_approval; that trigger runs after this one.
--   * Assigning a card whose vendor_account_id is not the assigning LSP's account is refused (see the
--     legitimate writers above); the assign screen still offers such cards, and the action answers
--     with a clear message. A filter on the screen is a later change.
--   * On a signed-in UPDATE of a legacy row (a card whose vendor_account_id already differs from its
--     parent's), validate_rate_card_ownership can still rewrite vendor_account_id from the parent.
--     The caller does not choose the value: it is the parent's, parent_rate_card_id cannot be changed
--     by the caller, and a changed vendor_account_id sent by the caller is refused before it runs.
--   * is_latest_version, version_number and approval_metadata stay writable from a user session: the
--     app writes them with a user client. (parent_rate_card_id is writable on INSERT only, see above.)
--   * check_rate_card_charges_changed (a charge edit on an approved card) names a column,
--     updated_at, that rate_cards does not have, so that charge edit already fails for every role.
--     Not touched here; if it is repaired, its card UPDATE runs as the signed-in user and this
--     trigger will refuse its approved to draft step.
--
-- Rollback: docs/migrations-rollback/20261127150000_guard_rate_card_approval_columns.down.sql.
-- =====================================================

-- Re-runs.
DROP TRIGGER IF EXISTS aa_rate_cards_guard_signed_in_update ON public.rate_cards;
DROP TRIGGER IF EXISTS aa_rate_cards_guard_signed_in_insert ON public.rate_cards;
DROP TRIGGER IF EXISTS zz_rate_cards_guard_signed_in_insert ON public.rate_cards;

CREATE OR REPLACE FUNCTION public.rate_cards_guard_signed_in_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_party boolean;
BEGIN
  -- Only a signed-in or anonymous session is limited. current_user is the role the statement runs
  -- as: the service role, the owner and any definer function return here.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  -- The card never changes owner, vendor, relationship or parent from a user session. The parent is in the
  -- list because validate_rate_card_ownership copies vendor_account_id from it, after this trigger has run.
  IF NEW.account_id IS DISTINCT FROM OLD.account_id
     OR NEW.vendor_account_id IS DISTINCT FROM OLD.vendor_account_id
     OR NEW.vendor_relationship_id IS DISTINCT FROM OLD.vendor_relationship_id
     OR NEW.partner_relationship_id IS DISTINCT FROM OLD.partner_relationship_id
     OR NEW.parent_rate_card_id IS DISTINCT FROM OLD.parent_rate_card_id THEN
    RAISE EXCEPTION 'the account and relationship of a rate card cannot be changed from a user session'
      USING ERRCODE = '42501';
  END IF;

  -- Columns only the approval flow writes.
  IF NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.rejected_at IS DISTINCT FROM OLD.rejected_at
     OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
     OR NEW.approval_notes IS DISTINCT FROM OLD.approval_notes
     OR NEW.approval_type IS DISTINCT FROM OLD.approval_type THEN
    RAISE EXCEPTION 'the approval fields of a rate card cannot be changed from a user session'
      USING ERRCODE = '42501';
  END IF;

  -- Nothing else to decide when neither the status nor is_active moves (submitted_at on its own
  -- belongs to the submit transition only).
  IF NEW.approval_status IS NOT DISTINCT FROM OLD.approval_status
     AND NEW.is_active IS NOT DISTINCT FROM OLD.is_active THEN
    IF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
      RAISE EXCEPTION 'submitted_at of a rate card cannot be changed from a user session except by submitting it'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- The party that may submit (and archive) this card: the one submit_rate_card_for_approval admits
  -- for the same card shape. The identity columns are unchanged, so OLD and NEW agree here.
  IF OLD.partner_relationship_id IS NOT NULL THEN
    v_party := EXISTS (
      SELECT 1 FROM public.partner_relationships pr
       WHERE pr.id = OLD.partner_relationship_id
         AND pr.partner_user_id = (select auth.uid()));
  ELSIF OLD.vendor_relationship_id IS NOT NULL THEN
    v_party := EXISTS (
      SELECT 1 FROM public.vendor_relationships vr
       WHERE vr.id = OLD.vendor_relationship_id
         AND (public.has_role_on_account(vr.vendor_account_id)
              OR vr.vendor_account_id = (select auth.uid())));
  ELSIF OLD.vendor_account_id IS NOT NULL THEN
    v_party := public.has_role_on_account(OLD.vendor_account_id)
               OR OLD.vendor_account_id = (select auth.uid());
  ELSE
    v_party := public.has_permission(
      (select auth.uid()), OLD.account_id, 'rate_cards.manage'::public.app_permissions);
  END IF;
  v_party := coalesce(v_party, false);

  IF NEW.approval_status IS DISTINCT FROM OLD.approval_status THEN
    -- The one status change a user session makes: submit a draft.
    IF NOT (OLD.approval_status = 'draft' AND NEW.approval_status IN ('submitted', 'pending_approval')) THEN
      RAISE EXCEPTION 'from a user session the only approval status change allowed is a draft rate card to submitted or pending_approval'
        USING ERRCODE = '42501';
    END IF;
    IF NOT v_party THEN
      RAISE EXCEPTION 'you do not have permission to submit this rate card'
        USING ERRCODE = '42501';
    END IF;
    -- The caller never sets is_active while submitting: the version trigger does that.
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'is_active of a rate card cannot be changed from a user session while its status changes'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- The status stays, is_active moves: archive or reactivate an approved card.
  IF NOT (OLD.approval_status = 'approved' AND v_party) THEN
    RAISE EXCEPTION 'from a user session is_active can only be changed on an approved rate card, by the party that owns it'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
    RAISE EXCEPTION 'submitted_at of a rate card cannot be changed from a user session except by submitting it'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.rate_cards_guard_signed_in_update() IS
  'BEFORE UPDATE guard on public.rate_cards for a signed-in session: approval_status, is_active and the approval columns move only through the approval functions, the service role, or the submit and archive paths the app uses. See 20261127150000_guard_rate_card_approval_columns.sql.';

REVOKE ALL ON FUNCTION public.rate_cards_guard_signed_in_update() FROM PUBLIC, anon, authenticated;

-- The name sorts before every other BEFORE UPDATE trigger on the table (triggers fire in name
-- order), so the guard sees what the caller sent and not what a later trigger rewrites.
CREATE TRIGGER aa_rate_cards_guard_signed_in_update
  BEFORE UPDATE ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.rate_cards_guard_signed_in_update();

-- INSERT
CREATE OR REPLACE FUNCTION public.rate_cards_guard_signed_in_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_entitled boolean;
  v_own boolean;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  -- A card created from a user session is a draft that no approver has seen.
  IF NEW.approval_status IS NOT NULL AND NEW.approval_status <> 'draft' THEN
    RAISE EXCEPTION 'a rate card created from a user session must be a draft'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.submitted_at IS NOT NULL
     OR NEW.approved_at IS NOT NULL
     OR NEW.rejected_at IS NOT NULL
     OR NEW.rejection_reason IS NOT NULL
     OR NEW.approval_notes IS NOT NULL
     OR (NEW.approval_type IS NOT NULL AND NEW.approval_type <> 'submitted') THEN
    RAISE EXCEPTION 'the approval fields of a new rate card cannot be set from a user session'
      USING ERRCODE = '42501';
  END IF;

  v_own := public.has_role_on_account(NEW.account_id) OR NEW.account_id = (select auth.uid());

  -- Active on creation only for a card of the inserter's own account, outside any vendor or partner
  -- relationship (the internal create, the bulk import and the LSP upload into its own account).
  IF NEW.is_active IS TRUE
     AND NOT (NEW.vendor_relationship_id IS NULL AND NEW.partner_relationship_id IS NULL AND v_own) THEN
    RAISE EXCEPTION 'a rate card created from a user session can be active only in the creator''s own account and outside a vendor or partner relationship'
      USING ERRCODE = '42501';
  END IF;

  -- The account and relationship columns must be ones the inserter is entitled to.
  IF NEW.partner_relationship_id IS NOT NULL THEN
    v_entitled := EXISTS (
      SELECT 1 FROM public.partner_relationships pr
       WHERE pr.id = NEW.partner_relationship_id
         AND pr.partner_user_id = (select auth.uid())
         AND pr.primary_lsp_account_id = NEW.account_id);
  ELSIF NEW.vendor_relationship_id IS NOT NULL THEN
    v_entitled := EXISTS (
      SELECT 1 FROM public.vendor_relationships vr
       WHERE vr.id = NEW.vendor_relationship_id
         AND vr.shipper_account_id = NEW.account_id
         AND (public.has_role_on_account(vr.vendor_account_id)
              OR vr.vendor_account_id = (select auth.uid()))
         AND (NEW.vendor_account_id IS NULL OR NEW.vendor_account_id = vr.vendor_account_id));
  ELSIF NEW.vendor_account_id IS NOT NULL THEN
    v_entitled := public.has_role_on_account(NEW.vendor_account_id)
                  OR NEW.vendor_account_id = (select auth.uid());
  ELSE
    v_entitled := v_own;
  END IF;

  IF NOT coalesce(v_entitled, false) THEN
    RAISE EXCEPTION 'you are not entitled to create a rate card for this account and relationship'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.rate_cards_guard_signed_in_insert() IS
  'BEFORE INSERT guard on public.rate_cards for a signed-in session: the card must be a draft with no approval fields, active only in the creator''s own account, and the account and relationship columns must be ones the creator is entitled to. See 20261127150000_guard_rate_card_approval_columns.sql.';

REVOKE ALL ON FUNCTION public.rate_cards_guard_signed_in_insert() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER aa_rate_cards_guard_signed_in_insert
  BEFORE INSERT ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.rate_cards_guard_signed_in_insert();

-- The same guard again, last: the row is checked as it will be stored, after validate_rate_card_ownership has
-- rewritten vendor_account_id from the parent card. Triggers fire in name order, and zz_ sorts after them all.
CREATE TRIGGER zz_rate_cards_guard_signed_in_insert
  BEFORE INSERT ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.rate_cards_guard_signed_in_insert();
