/*
 * -------------------------------------------------------
 * TRZ-560 · The rate card read rule follows ADR-021 decision D9
 * (ADR-021 is in open PR #506; D9 is its open decision on what a guest portal may read on the host)
 *
 * THE RULE. A rate card is read by:
 *
 *   1. a partner seat on the card's account that holds its partner portal grant (has_portal_grant, dom182), for the
 *      cards of its own partner relationship;
 *   2. a STAFF seat on the card's account: a seat whose role is not an outside party's on that account, by the
 *      platform's own test public.trz_outside_role_on_account (dom141): not customer, vendor, partner or
 *      subcontractor, and not a shipper_* role on an account typed lsp. A shipper_* seat on a shipper account is that
 *      shipper's own staff and belongs here. The partner-draft carve-out is kept (a partner's draft card is not
 *      shown to staff);
 *   3. the owner of the account the card belongs to, when that account is the caller's own personal account
 *      (account_id = the caller);
 *   4. a caller whose own company is the card's vendor_account_id: the caller's personal account, or a company on
 *      which the caller holds a staff seat (same test as clause 2);
 *   5. a caller whose own company is the vendor of the card's vendor relationship, for a card of that relationship's
 *      shipper (vr.shipper_account_id = rate_cards.account_id): the vendor's own submissions, including a card that
 *      carries no vendor_account_id. The shipper condition keeps a customer copy made from such a card, which carries
 *      the original relationship id and belongs to the customer's account, out of this clause.
 *
 * A guest seat (customer, vendor, partner, subcontractor) on an account is therefore not a way to read that
 * account's rate cards, and no clause reads a card on the strength of a guest seat. What a guest portal may read on
 * the host is decision D9, which is open; until it is decided the answer is nothing through the seat. Clauses 3 to 5
 * are the guest's OWN-account paths and do not depend on any seat on the host.
 *
 * Scope: this file sets the read rule of public.rate_cards only. The child tables (rate_card_lane_pairs,
 * rate_card_charges, rate_card_summaries) keep their own read rules, which are not yet aligned with this one;
 * aligning them is separate work.
 *
 * WHAT CHANGES. Clauses 2 and 4 use the staff test above (the previous text excluded only 'partner' in clause 2 and
 * counted every seat in clause 4). Clauses 3 and 5 are new: a card stands on the caller's own account or own
 * relationship, whatever seats the caller holds elsewhere. Clause 1 is the partner clause as ADR-021 part 2 words it
 * (the seat and the partner grant); a partner's own-relationship cards are also admitted by the two relationship-keyed
 * partner policies from 20250823001053 ("Partners can view their own rate cards" and "Partners can manage their own
 * rate cards"), which are unchanged: what a partner portal may read and write is D9's.
 *
 * ORDER WITH PR #506. Its migration dom185 (20260823200125) re-creates rate_cards_select in the previous, wider form, and
 * its per-file reverse drops the policy. This file is dated after it, so on a fresh build this rule is the one that
 * stands. #506 must be rebased to drop or align its rate_cards_select section before it merges after this change;
 * applied after this file (an include-all push), dom185 would put the wider form back, and
 * plt_rate_card_read_rule fails if it does.
 *
 * SCOPE. SELECT on public.rate_cards only. The write policies, the approval-column guards of the open rate-card
 * series and every other table keep their own rules. Lane pairs, charges and summaries decide their reads on their own
 * checks and are not changed here.
 *
 * `(select auth.uid())` throughout, so the planner evaluates it once per query. Every membership test is a positive
 * EXISTS or IN over the caller's own rows, so a session that cannot read its memberships reads nothing through
 * clauses 2, 4 and 5.
 * -------------------------------------------------------
 */

drop policy if exists "rate_cards_select" on public.rate_cards;

create policy "rate_cards_select" on public.rate_cards
  for select to authenticated
  using (
    -- 1. a partner seat on the card's account, holding its partner grant, reads the cards of its own partner relationship
    (exists (
      select 1
        from public.accounts_memberships am
       where am.user_id = (select auth.uid())
         and am.account_id = rate_cards.account_id
         and am.account_role::text = 'partner'
         and rate_cards.partner_relationship_id is not null
         and exists (
           select 1
             from public.partner_relationships pr
            where pr.id = rate_cards.partner_relationship_id
              and pr.partner_user_id = (select auth.uid())
         )
    )
    and public.has_portal_grant(rate_cards.account_id, 'partner'))
    -- 2. a staff seat on the card's account (not an outside party's role there); partner drafts are not shown
    or (
      exists (
        select 1
          from public.accounts_memberships am
         where am.user_id = (select auth.uid())
           and am.account_id = rate_cards.account_id
           -- (a partner is outside on every account, so the next line already refuses it; this one is kept because
           -- PR #506's plt_portal_grant_readers RC-01 reads the policy text for it)
           and am.account_role::text <> 'partner'
           and not public.trz_outside_role_on_account(am.account_id, am.account_role::text)
      )
      and (
        rate_cards.partner_relationship_id is null
        or rate_cards.approval_status::text <> 'draft'
      )
    )
    -- 3. the card belongs to the caller's own personal account
    or rate_cards.account_id = (select auth.uid())
    -- 4. the card's vendor company is the caller's own: the personal account, or a company with a staff seat
    or rate_cards.vendor_account_id = (select auth.uid())
    or rate_cards.vendor_account_id in (
      select am.account_id
        from public.accounts_memberships am
       where am.user_id = (select auth.uid())
         and not public.trz_outside_role_on_account(am.account_id, am.account_role::text)
    )
    -- 5. the card is the caller's own company's submission to the relationship's shipper
    or exists (
      select 1
        from public.vendor_relationships vr
       where vr.id = rate_cards.vendor_relationship_id
         and vr.shipper_account_id = rate_cards.account_id
         and (
           vr.vendor_account_id = (select auth.uid())
           or vr.vendor_account_id in (
             select am.account_id
               from public.accounts_memberships am
              where am.user_id = (select auth.uid())
                and not public.trz_outside_role_on_account(am.account_id, am.account_role::text)
           )
         )
    )
  );

comment on policy "rate_cards_select" on public.rate_cards is
  'TRZ-560 / ADR-021 D9. A rate card is read by: a partner seat holding its partner grant, for the cards of its own partner relationship; a staff seat (not an outside party''s role there, dom141) on the card''s account, partner drafts excepted; the owner of the card''s personal account; the caller''s own company named as the card''s vendor_account_id or as the vendor of its vendor relationship for the relationship''s shipper. A guest seat is not a read path to this table; the child tables keep their own read rules. What a guest portal may read on the host is ADR-021 (PR #506) decision D9, open.';
