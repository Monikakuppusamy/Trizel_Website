-- Rollback for 20261126200101_rate_card_summaries_select_via_card.sql
--
-- Restores the narrow SELECT policy on rate_card_summaries: owner of the summary
-- row only, with no branch through the rate card.
--
-- THIS RE-BREAKS THE RATES TAB, and not only that. On production the lane pairs
-- carry the VENDOR's account_id (the vendor submits the card), which
-- calculate_lane_pair_summary() copies onto the summary — so under the narrow
-- policy a shipper cannot read the totals of lanes on a rate card it owns.
-- Anything else reading rate_card_summaries as a shipper goes dark with it.
--
-- Unlike most rollbacks this NARROWS access rather than widening it, so it is
-- safe from a disclosure point of view and disruptive from every other. Run it
-- deliberately, not as a reflex.
--
-- Nothing else to undo: the migration replaced one policy and rewrote a table
-- comment. The comment is restored to something accurate for the narrow state
-- rather than left describing behaviour that no longer exists.

drop policy if exists rate_card_summaries_select_policy on public.rate_card_summaries;

create policy rate_card_summaries_select_policy on public.rate_card_summaries
  for select to authenticated
  using (public.has_role_on_account(account_id));

comment on table public.rate_card_summaries is
  'Per-lane-pair charge totals, maintained by calculate_lane_pair_summary() on every rate_card_charges write.';
