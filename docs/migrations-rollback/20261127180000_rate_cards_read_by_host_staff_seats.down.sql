-- Rollback for 20261127180000_rate_cards_read_by_host_staff_seats.sql
--
-- Restores the rate_cards_select policy as 20250827003908_fix_partner_draft_visibility.sql left it: the partner clause,
-- the clause for every seat on the card's account other than a partner seat (partner drafts excepted), and the clause
-- for a card whose vendor_account_id is any account the caller holds a seat on.
--
-- This puts back the rule that does not separate the four guest roles (customer, vendor, partner, subcontractor) from
-- staff, and takes away the own-account clauses (the caller's personal account, the vendor relationship) that the
-- migration added. Run it deliberately, not as a reflex: decision D9 of ADR-021 (in open PR #506) is where the guest reads
-- are decided.
--
-- If 20260823200125_dom185_portal_grant_readers.sql (PR #506) is applied, the partner clause it words (the seat and the
-- partner grant) is the one to restore in its place: take that file's rate_cards_select instead of the text below.
--
-- ORDER WITH PR #506: dom185 re-creates rate_cards_select in the older form, and its per-file reverse drops the policy.
-- #506 must be rebased to drop or align its rate_cards_select section before it merges after this change; after this
-- rollback runs, the text below is the older form that dom185 also writes.
--
-- Nothing else to undo: the migration replaced one policy and set its comment. The comment is restored to the text the
-- previous migration gave it.

drop policy if exists "rate_cards_select" on public.rate_cards;

create policy "rate_cards_select" on public.rate_cards
for select to authenticated
using (
    -- Partners can only see their own partner rate cards
    (exists (
        select 1 from public.accounts_memberships am
        where am.user_id = auth.uid()
        and am.account_id = rate_cards.account_id
        and am.account_role = 'partner'
        and rate_cards.partner_relationship_id is not null
        and exists (
            select 1 from public.partner_relationships pr
            where pr.id = rate_cards.partner_relationship_id
            and pr.partner_user_id = auth.uid()
        )
    ))
    or
    -- Non-partners can see all non-partner rate cards, and partner rate cards that are not drafts
    (exists (
        select 1 from public.accounts_memberships am
        where am.user_id = auth.uid()
        and am.account_id = rate_cards.account_id
        and am.account_role != 'partner'
    ) and (
        rate_cards.partner_relationship_id is null
        or
        (rate_cards.partner_relationship_id is not null
         and rate_cards.approval_status != 'draft')
    ))
    or
    -- Vendor accounts can see their rate cards
    (rate_cards.vendor_account_id in (
        select account_id from public.accounts_memberships
        where user_id = auth.uid()
    ))
);

comment on policy "rate_cards_select" on public.rate_cards is
'Restricts partners to only see their own rate cards, LSP members see all non-partner cards and partner cards that are not drafts';
