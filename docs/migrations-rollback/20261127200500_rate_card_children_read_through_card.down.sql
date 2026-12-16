-- Rollback of 20261127200500_rate_card_children_read_through_card.sql
--
-- Puts back the five read policies the migration replaced, as the database held them before it (read from pg_policy,
-- with every name schema-qualified): lane_pairs_select_policy, rate_card_lane_pairs_select_policy and
-- spot_rates_view_policy on rate_card_lane_pairs, rate_card_charges_select_policy, and
-- rate_card_summaries_select_policy (20261126200101). Run it deliberately: it lets a guest seat on a card's account, a
-- member of a lane's account and a spot lane's customer read lanes, charges and summaries of a card they cannot read.
-- The write policies were not touched by the migration and are not touched here.

drop policy if exists rate_card_lane_pairs_select on public.rate_card_lane_pairs;
drop policy if exists rate_card_charges_select on public.rate_card_charges;
drop policy if exists rate_card_summaries_select on public.rate_card_summaries;

create policy rate_card_charges_select_policy on public.rate_card_charges
  as permissive for select to authenticated
  using (public.has_role_on_account(account_id) OR (EXISTS ( SELECT 1
   FROM public.rate_card_lane_pairs lp
     JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
  WHERE lp.id = rate_card_charges.lane_pair_id AND (public.has_role_on_account(rc.account_id) OR (EXISTS ( SELECT 1
           FROM public.vendor_relationships vr
          WHERE vr.id = rc.vendor_relationship_id AND (vr.vendor_account_id IN ( SELECT am.account_id
                   FROM public.accounts_memberships am
                  WHERE am.user_id = auth.uid())))) OR rc.vendor_account_id IS NOT NULL AND public.has_role_on_account(rc.vendor_account_id)))));

create policy lane_pairs_select_policy on public.rate_card_lane_pairs
  as permissive for select to authenticated
  using ((account_id IN ( SELECT a.id
   FROM public.accounts a
  WHERE a.primary_owner_user_id = auth.uid() OR public.has_role_on_account(a.id))) OR (EXISTS ( SELECT 1
   FROM public.rate_cards rc
  WHERE rc.id = rate_card_lane_pairs.rate_card_id AND ((rc.account_id IN ( SELECT a.id
           FROM public.accounts a
          WHERE a.primary_owner_user_id = auth.uid() OR public.has_role_on_account(a.id))) OR (rc.vendor_account_id IN ( SELECT a.id
           FROM public.accounts a
          WHERE a.primary_owner_user_id = auth.uid() OR public.has_role_on_account(a.id)))))));

create policy rate_card_lane_pairs_select_policy on public.rate_card_lane_pairs
  as permissive for select to authenticated
  using (public.has_role_on_account(account_id) OR (EXISTS ( SELECT 1
   FROM public.rate_cards rc
  WHERE rc.id = rate_card_lane_pairs.rate_card_id AND (public.has_role_on_account(rc.account_id) OR (EXISTS ( SELECT 1
           FROM public.vendor_relationships vr
          WHERE vr.id = rc.vendor_relationship_id AND (vr.vendor_account_id IN ( SELECT am.account_id
                   FROM public.accounts_memberships am
                  WHERE am.user_id = auth.uid())))) OR rc.vendor_account_id IS NOT NULL AND public.has_role_on_account(rc.vendor_account_id)))) OR (EXISTS ( SELECT 1
   FROM public.rate_cards rc
  WHERE rc.id = rate_card_lane_pairs.rate_card_id AND rc.vendor_account_id = rate_card_lane_pairs.account_id AND public.has_role_on_account(rc.account_id))) OR (EXISTS ( SELECT 1
   FROM public.rate_cards rc
  WHERE rc.id = rate_card_lane_pairs.rate_card_id AND rc.account_id = rate_card_lane_pairs.account_id AND rc.vendor_account_id IS NOT NULL AND public.has_role_on_account(rc.vendor_account_id))));

create policy spot_rates_view_policy on public.rate_card_lane_pairs
  as permissive for select to authenticated
  using (lane_type::text = 'spot'::text AND ((auth.uid() IN ( SELECT accounts_memberships.user_id
   FROM public.accounts_memberships
  WHERE accounts_memberships.account_id = rate_card_lane_pairs.customer_account_id)) OR (auth.uid() IN ( SELECT accounts_memberships.user_id
   FROM public.accounts_memberships
  WHERE accounts_memberships.account_id = (( SELECT rate_cards.account_id
           FROM public.rate_cards
          WHERE rate_cards.id = rate_card_lane_pairs.rate_card_id)))) OR (EXISTS ( SELECT 1
   FROM public.rate_cards rc
  WHERE rc.id = rate_card_lane_pairs.rate_card_id AND rc.vendor_account_id IS NOT NULL AND public.has_role_on_account(rc.vendor_account_id)))));

create policy rate_card_summaries_select_policy on public.rate_card_summaries
  as permissive for select to authenticated
  using (public.has_role_on_account(account_id) OR (EXISTS ( SELECT 1
   FROM public.rate_card_lane_pairs lp
     JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
  WHERE lp.id = rate_card_summaries.lane_pair_id AND (public.has_role_on_account(rc.account_id) OR (EXISTS ( SELECT 1
           FROM public.vendor_relationships vr
          WHERE vr.id = rc.vendor_relationship_id AND (vr.vendor_account_id IN ( SELECT am.account_id
                   FROM public.accounts_memberships am
                  WHERE am.user_id = (( SELECT auth.uid() AS uid)))))) OR rc.vendor_account_id IS NOT NULL AND public.has_role_on_account(rc.vendor_account_id)))));

