/*
 * -------------------------------------------------------
 * Fix: a shipper could read a rate card and its lanes, but not their totals
 *
 * Found on production. The Rates tab returned nothing for an account holding 38
 * rate cards, 25 of them approved, with 1,249 lane pairs and a summary row for
 * every one. Every check passed as `postgres` and returned zero as the signed-in
 * user, which narrowed it to RLS; running each table separately under that
 * user's session gave:
 *
 *   accounts                1     ok
 *   vendor_relationships    7     ok
 *   rate_cards             38     ok
 *   rate_card_lane_pairs 1249     ok   (joined through rate_cards)
 *   rate_card_summaries     0     <-- here
 *
 * WHY. rate_card_lane_pairs.account_id on production is the VENDOR's account,
 * not the shipper's — the vendor submits the card, so the lane rows are stamped
 * with the vendor. calculate_lane_pair_summary() copies that account_id onto the
 * summary. The summaries SELECT policy was `has_role_on_account(account_id)` and
 * nothing else, so the summary belonged to the vendor and the shipper — who owns
 * the rate card — could not read it.
 *
 * That is incoherent on its face: a user who can read a rate card and its lane
 * pairs cannot read the totals derived from those very lanes. It is also
 * inconsistent with the two tables either side of it. Both
 * rate_card_lane_pairs and rate_card_charges — the summary's own SOURCE — carry
 * a branch that reaches the rate card and allows the shipper, the vendor via the
 * relationship, and the vendor account directly. The summary, added later as a
 * derived cache, was given the narrow check and missed.
 *
 * THE FIX is to give the summary the same reachability as the charges it is
 * computed from, by mirroring rate_card_charges_select_policy with the table
 * name swapped. Deliberately a mirror rather than a fresh formulation: these two
 * always describe the same rows, and any future widening of one should be
 * copied to the other rather than re-derived.
 *
 * SCOPE. SELECT only. INSERT/UPDATE/DELETE keep `has_role_on_account(account_id)`
 * — the summary is written by calculate_lane_pair_summary() through a trigger,
 * and widening who may write a derived cache is a different question with none
 * of the same justification.
 *
 * NOT A NEW GRANT. Everything this admits was already readable: a caller who
 * satisfies the new branch can read the lane pair and every charge behind it, so
 * they can already compute these totals by hand. This lets them read the
 * pre-computed answer instead.
 *
 * `(select auth.uid())` rather than the bare call the charges policy uses — same
 * meaning, but it lets the planner evaluate it once per query instead of once
 * per row.
 * -------------------------------------------------------
 */

drop policy if exists rate_card_summaries_select_policy on public.rate_card_summaries;

create policy rate_card_summaries_select_policy on public.rate_card_summaries
  for select to authenticated
  using (
    -- The owner of the summary row, as before.
    public.has_role_on_account(account_id)
    -- ...or anyone who can reach it through the rate card the lane belongs to.
    or exists (
      select 1
      from public.rate_card_lane_pairs lp
        join public.rate_cards rc on rc.id = lp.rate_card_id
      where lp.id = rate_card_summaries.lane_pair_id
        and (
          -- The shipper who owns the card. This is the branch production needed.
          public.has_role_on_account(rc.account_id)
          -- The vendor, reached through the relationship on the card.
          or exists (
            select 1
            from public.vendor_relationships vr
            where vr.id = rc.vendor_relationship_id
              and vr.vendor_account_id in (
                select am.account_id
                from public.accounts_memberships am
                where am.user_id = (select auth.uid())
              )
          )
          -- The vendor account named directly on the card.
          or (
            rc.vendor_account_id is not null
            and public.has_role_on_account(rc.vendor_account_id)
          )
        )
    )
  );

comment on table public.rate_card_summaries is
  'Per-lane-pair charge totals, maintained by calculate_lane_pair_summary() on every rate_card_charges write. account_id is copied from the lane pair, which is the VENDOR''s account for a vendor-submitted card — so readability cannot be based on that column alone. The SELECT policy mirrors rate_card_charges_select_policy: whoever can read the charges can read their total.';
