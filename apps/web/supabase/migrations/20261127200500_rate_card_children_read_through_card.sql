-- =====================================================================================================================
-- Rate card lane pairs, charges and summaries are read by whoever may read their rate card (TRZ-561, ADR-021 D9)
--
-- THE RULE. A row of rate_card_lane_pairs, rate_card_charges or rate_card_summaries is read by whoever may read the rate
-- card it belongs to, and by no one else. The rate card's read rule is rate_cards_select (TRZ-560, 20261127180000):
-- staff seats on the card's account, the card's own personal account, the card's vendor company and the vendor of its
-- vendor relationship, and a partner with its grant for the cards of its own relationship. Each child policy asks for
-- the card with an EXISTS that reads public.rate_cards as the caller, so rate_cards_select is the only place the rule
-- is written: a later change to the card's rule moves the children with it.
--
--   rate_card_lane_pairs   its card is rate_card_id
--   rate_card_charges      its card is the card of its lane pair (lane_pair_id)
--   rate_card_summaries    likewise, through lane_pair_id
-- All three links are NOT NULL foreign keys, so every row has exactly one card.
--
-- WHAT GOES. Each child table read itself on its own terms:
--   * rate_card_lane_pairs: lane_pairs_select_policy and rate_card_lane_pairs_select_policy (any role on the lane's
--     account_id, which on production is the vendor's account, or on the card's account or vendor account, by any seat)
--     and spot_rates_view_policy (a member of a spot lane's customer_account_id, whatever the card);
--   * rate_card_charges: rate_card_charges_select_policy (any role on the charge's account_id, or the card's account or
--     vendor account by any seat, or the vendor relationship's vendor by any seat);
--   * rate_card_summaries: rate_card_summaries_select_policy, the mirror of the charges policy (20261126200101).
-- "Any seat" included a guest seat on the host (customer, vendor, partner, subcontractor), which rate_cards_select no
-- longer admits; and a lane's own account_id let a caller read a lane of a card it cannot read. Each goes.
--
-- SPOT LANES. spot_rates_view_policy let the members of a spot lane's customer_account_id read that lane without
-- reading its card. Under this rule a customer reads a spot lane when it reads the card, and what a customer portal may
-- read on the host is ADR-021 (PR #506) decision D9, open. The spot rates screen is the host's own page
-- (rate-cards/[id]/spot-rates), read by the host's staff, who read the card.
--
-- WRITES are unchanged: every INSERT, UPDATE and DELETE policy on the three tables stays as it is. Postgres also applies
-- the SELECT policies to the rows an UPDATE or DELETE finds, so a write now also needs the row's card to be readable;
-- the writers the app has (the card's staff, its vendor, the summary trigger) read the card.
--
-- No cycle: rate_cards_select reads vendor_relationships, partner_relationships and accounts_memberships, and none of
-- them, nor accounts, reads these three tables.
--
-- TESTS: domestic/migrations/tests/plt_rate_card_children_read_rule.test.sql
-- ROLLBACK: docs/migrations-rollback/20261127200500_rate_card_children_read_through_card.down.sql
-- =====================================================================================================================

-- ── rate_card_lane_pairs ────────────────────────────────────────────────────────────────────────────────────────────
drop policy if exists lane_pairs_select_policy on public.rate_card_lane_pairs;
drop policy if exists rate_card_lane_pairs_select_policy on public.rate_card_lane_pairs;
drop policy if exists spot_rates_view_policy on public.rate_card_lane_pairs;

drop policy if exists rate_card_lane_pairs_select on public.rate_card_lane_pairs;
create policy rate_card_lane_pairs_select on public.rate_card_lane_pairs
  for select to authenticated
  using (
    exists (select 1 from public.rate_cards rc where rc.id = rate_card_lane_pairs.rate_card_id)
  );

comment on policy rate_card_lane_pairs_select on public.rate_card_lane_pairs is
  'TRZ-561. A lane pair is read by whoever may read its rate card (rate_cards_select, TRZ-560), and by no one else.';

-- ── rate_card_charges ───────────────────────────────────────────────────────────────────────────────────────────────
drop policy if exists rate_card_charges_select_policy on public.rate_card_charges;

drop policy if exists rate_card_charges_select on public.rate_card_charges;
create policy rate_card_charges_select on public.rate_card_charges
  for select to authenticated
  using (
    exists (
      select 1
        from public.rate_card_lane_pairs lp
        join public.rate_cards rc on rc.id = lp.rate_card_id
       where lp.id = rate_card_charges.lane_pair_id
    )
  );

comment on policy rate_card_charges_select on public.rate_card_charges is
  'TRZ-561. A charge is read by whoever may read the rate card of its lane pair (rate_cards_select, TRZ-560), and by no one else.';

-- ── rate_card_summaries ─────────────────────────────────────────────────────────────────────────────────────────────
drop policy if exists rate_card_summaries_select_policy on public.rate_card_summaries;

drop policy if exists rate_card_summaries_select on public.rate_card_summaries;
create policy rate_card_summaries_select on public.rate_card_summaries
  for select to authenticated
  using (
    exists (
      select 1
        from public.rate_card_lane_pairs lp
        join public.rate_cards rc on rc.id = lp.rate_card_id
       where lp.id = rate_card_summaries.lane_pair_id
    )
  );

comment on policy rate_card_summaries_select on public.rate_card_summaries is
  'TRZ-561. A summary is read by whoever may read the rate card of its lane pair (rate_cards_select, TRZ-560), and by no one else.';
