-- ============================================================================
-- TRZ-561 · rate card lane pairs, charges and summaries follow the rate card read rule · pgTAP
-- ============================================================================
-- THE RULE UNDER TEST (migration 20261127200500). A row of rate_card_lane_pairs, rate_card_charges or
-- rate_card_summaries is read by whoever may read its rate card (rate_cards_select, TRZ-560), and by no one else.
--
-- THE CLAIMS.
--   STR   Each of the three tables has exactly one permissive policy that can admit a SELECT, and no restrictive one.
--   SEE   For every seat kind below, the cards whose lane pairs it reads, the cards whose charges it reads and the cards
--         whose summaries it reads are each exactly the cards it reads, and those are the cards the TRZ-560 rule gives it.
--         Seat kinds: the LSP's owner and its staff; a shipper_* seat on the LSP; a customer, vendor, subcontractor and
--         partner seat on the LSP; the shipper's owner; a vendor company's owner seated on the shipper as a vendor;
--         another vendor; a customer seat on the shipper; a person with no seat.
--   SPOT  A spot lane names a team customer (a shipper company with a member of its own, as the spot rates page offers).
--         That member does not read the lane through it: a customer reads a spot lane when it reads the card, and it
--         does not read the LSP's card.
--   VND   A vendor's lane, stamped with the vendor's account (the production shape), is read by the shipper who owns the
--         card and by the vendor; a member of the vendor company reads it through the card, not through the lane's own
--         account.
--   WEAK  Each table's probe is shown able to fail: a copy of its old own-account clause (any role on the row's
--         account_id) and the first part of the old spot_rates_view_policy, as its rollback restores it (a member of
--         the spot lane's customer_account_id), each makes a seat read rows of a card it cannot read; dropping the
--         copy puts the answer back. Run against the policies before this change, the guest-seat probes fail too.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(65);

select tests.create_supabase_user('crc_lspo',  'crc_lspo@test.com');   -- owner of the LSP
select tests.create_supabase_user('crc_ops',   'crc_ops@test.com');    -- lsp_operations_manager on the LSP
select tests.create_supabase_user('crc_sam',   'crc_sam@test.com');    -- shipper_account_manager seat on the LSP (outside)
select tests.create_supabase_user('crc_cust',  'crc_cust@test.com');   -- customer seat on the LSP; its personal account holds a copy
select tests.create_supabase_user('crc_vh',    'crc_vh@test.com');     -- vendor seat on the LSP
select tests.create_supabase_user('crc_sub',   'crc_sub@test.com');    -- subcontractor seat on the LSP
select tests.create_supabase_user('crc_part',  'crc_part@test.com');   -- partner seat on the LSP, partner relationship CRC-P1
select tests.create_supabase_user('crc_so',    'crc_so@test.com');     -- owner of the shipper
select tests.create_supabase_user('crc_vend',  'crc_vend@test.com');   -- owner of CrcVendCo; vendor seat on the shipper
select tests.create_supabase_user('crc_vstaff','crc_vstaff@test.com'); -- lsp_operations_manager of CrcVendCo (not the owner)
select tests.create_supabase_user('crc_ovend', 'crc_ovend@test.com');  -- owner of CrcOthVend; vendor seat on the shipper
select tests.create_supabase_user('crc_cs',    'crc_cs@test.com');     -- customer seat on the shipper
select tests.create_supabase_user('crc_ccm',   'crc_ccm@test.com');    -- owner of CrcCustCo, a team customer named on the spot lane; no seat on the LSP
select tests.create_supabase_user('crc_out',   'crc_out@test.com');    -- no seat
set local role postgres;

select public.create_team_account('CrcLsp'::text,     tests.get_supabase_uid('crc_lspo'));
select public.create_team_account('CrcShip'::text,    tests.get_supabase_uid('crc_so'));
select public.create_team_account('CrcVendCo'::text,  tests.get_supabase_uid('crc_vend'));
select public.create_team_account('CrcOthVend'::text, tests.get_supabase_uid('crc_ovend'));
select public.create_team_account('CrcCustCo'::text,  tests.get_supabase_uid('crc_ccm'));
update public.accounts set account_type = 'lsp'     where slug in ('crclsp', 'crcvendco', 'crcothvend');
update public.accounts set account_type = 'shipper' where slug in ('crcship', 'crccustco');

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('crc_ops'),    makerkit.get_account_id_by_slug('crclsp'),    'lsp_operations_manager'),
  (tests.get_supabase_uid('crc_sam'),    makerkit.get_account_id_by_slug('crclsp'),    'shipper_account_manager'),
  (tests.get_supabase_uid('crc_cust'),   makerkit.get_account_id_by_slug('crclsp'),    'customer'),
  (tests.get_supabase_uid('crc_vh'),     makerkit.get_account_id_by_slug('crclsp'),    'vendor'),
  (tests.get_supabase_uid('crc_sub'),    makerkit.get_account_id_by_slug('crclsp'),    'subcontractor'),
  (tests.get_supabase_uid('crc_part'),   makerkit.get_account_id_by_slug('crclsp'),    'partner'),
  (tests.get_supabase_uid('crc_vstaff'), makerkit.get_account_id_by_slug('crcvendco'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('crc_vend'),   makerkit.get_account_id_by_slug('crcship'),   'vendor'),
  (tests.get_supabase_uid('crc_ovend'),  makerkit.get_account_id_by_slug('crcship'),   'vendor'),
  (tests.get_supabase_uid('crc_cs'),     makerkit.get_account_id_by_slug('crcship'),   'customer')
on conflict (user_id, account_id) do nothing;

insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name) values
  (makerkit.get_account_id_by_slug('crcship'), makerkit.get_account_id_by_slug('crcvendco'),  'CrcVendCo'),
  (makerkit.get_account_id_by_slug('crcship'), makerkit.get_account_id_by_slug('crcothvend'), 'CrcOthVend')
on conflict (shipper_account_id, vendor_account_id) do nothing;
insert into public.partner_relationships (primary_lsp_account_id, partner_user_id, partner_code, status) values
  (makerkit.get_account_id_by_slug('crclsp'), tests.get_supabase_uid('crc_part'), 'CRC-P1', 'active')
on conflict (primary_lsp_account_id, partner_user_id) do nothing;

-- The cards. Names start CRC- and are the probes' keys.
insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, partner_relationship_id, rate_card_id, rate_card_name, approval_status) values
  -- the LSP's own card, a partner card of CRC-P1, and a card that carries the LSP's spot lane for the customer
  (makerkit.get_account_id_by_slug('crclsp'), null, null, null, 'CRC-h-own', 'CRC-h-own', 'approved'),
  (makerkit.get_account_id_by_slug('crclsp'), null, null,
     (select id from public.partner_relationships where partner_code = 'CRC-P1'), 'CRC-h-p1', 'CRC-h-p1', 'approved'),
  (makerkit.get_account_id_by_slug('crclsp'), null, null, null, 'CRC-h-spot', 'CRC-h-spot', 'approved'),
  -- the customer's copy on its personal account, the LSP as vendor
  (tests.get_supabase_uid('crc_cust'), makerkit.get_account_id_by_slug('crclsp'), null, null, 'CRC-copy', 'CRC-copy', 'approved'),
  -- the shipper's own card, and one card from each of its two vendors
  (makerkit.get_account_id_by_slug('crcship'), null, null, null, 'CRC-s-own', 'CRC-s-own', 'approved'),
  (makerkit.get_account_id_by_slug('crcship'), makerkit.get_account_id_by_slug('crcvendco'),
     (select id from public.vendor_relationships where shipper_account_id = makerkit.get_account_id_by_slug('crcship')
         and vendor_account_id = makerkit.get_account_id_by_slug('crcvendco')), null, 'CRC-s-v', 'CRC-s-v', 'approved'),
  (makerkit.get_account_id_by_slug('crcship'), makerkit.get_account_id_by_slug('crcothvend'),
     (select id from public.vendor_relationships where shipper_account_id = makerkit.get_account_id_by_slug('crcship')
         and vendor_account_id = makerkit.get_account_id_by_slug('crcothvend')), null, 'CRC-s-w', 'CRC-s-w', 'approved');

-- One lane pair per card, stamped with the card's account, except the vendor cards' lanes, which carry the vendor's
-- account as production does; the spot lane names a team customer, CrcCustCo, which has a member of its own.
insert into public.rate_card_lane_pairs (account_id, rate_card_id, service_scope, port_of_loading_code, port_of_discharge_code,
                                         lane_valid_from, lane_valid_to, lane_type, customer_account_id)
select coalesce(rc.vendor_account_id, rc.account_id), rc.id, 'PORT_TO_PORT', 'AUMEL', 'INMAA', '2026-01-01', '2026-12-31',
       case when rc.rate_card_name = 'CRC-h-spot' then 'spot' end,
       case when rc.rate_card_name = 'CRC-h-spot' then makerkit.get_account_id_by_slug('crccustco') end
  from public.rate_cards rc
 where rc.rate_card_name like 'CRC-%' and rc.rate_card_name <> 'CRC-copy';
insert into public.rate_card_lane_pairs (account_id, rate_card_id, service_scope, port_of_loading_code, port_of_discharge_code,
                                         lane_valid_from, lane_valid_to)
select rc.account_id, rc.id, 'PORT_TO_PORT', 'AUMEL', 'INMAA', '2026-01-01', '2026-12-31'
  from public.rate_cards rc where rc.rate_card_name = 'CRC-copy';
-- one charge per lane; the summary is written by the charges trigger
insert into public.rate_card_charges (account_id, lane_pair_id, charge_amount, charge_segment, charge_code, charge_description)
select lp.account_id, lp.id, 100, 'freight', 'OFR', 'Ocean freight'
  from public.rate_card_lane_pairs lp join public.rate_cards rc on rc.id = lp.rate_card_id
 where rc.rate_card_name like 'CRC-%';

-- The map from each card to its lane, charge and summary, read by the probe as a plain table, and the probe: for a
-- kind ('card', 'lane', 'charge', 'summary'), the names of the cards whose row of that kind the CALLER reads.
create table public.crc561_map as
select rc.rate_card_name as name, rc.id as card, lp.id as lane,
       (select c.id from public.rate_card_charges c where c.lane_pair_id = lp.id limit 1) as charge,
       (select s.id from public.rate_card_summaries s where s.lane_pair_id = lp.id limit 1) as summary
  from public.rate_cards rc join public.rate_card_lane_pairs lp on lp.rate_card_id = rc.id
 where rc.rate_card_name like 'CRC-%';
grant select on public.crc561_map to authenticated;

create function public.crc561_seen(p_kind text) returns text[]
language sql stable security invoker set search_path = '' as $$
  select coalesce(array_agg(m.name order by m.name), '{}'::text[])
    from public.crc561_map m
   where case p_kind
           when 'card'    then exists (select 1 from public.rate_cards x          where x.id = m.card)
           when 'lane'    then exists (select 1 from public.rate_card_lane_pairs x where x.id = m.lane)
           when 'charge'  then exists (select 1 from public.rate_card_charges x    where x.id = m.charge)
           when 'summary' then exists (select 1 from public.rate_card_summaries x  where x.id = m.summary)
         end;
$$;
grant execute on function public.crc561_seen(text) to authenticated;

select is((select count(*)::int from public.crc561_map where charge is not null and summary is not null), 7,
  'FIX-01: seven cards, each with a lane pair, a charge and a summary');

-- ── STR · the policies ──────────────────────────────────────────────────────────────────────────────────
select is((select array_agg(policyname::text order by policyname::text) from pg_policies
            where schemaname = 'public' and tablename = 'rate_card_lane_pairs' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')),
  array['rate_card_lane_pairs_select'], 'STR-01: one permissive policy admits a SELECT on rate_card_lane_pairs');
select is((select array_agg(policyname::text order by policyname::text) from pg_policies
            where schemaname = 'public' and tablename = 'rate_card_charges' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')),
  array['rate_card_charges_select'], 'STR-02: one permissive policy admits a SELECT on rate_card_charges');
select is((select array_agg(policyname::text order by policyname::text) from pg_policies
            where schemaname = 'public' and tablename = 'rate_card_summaries' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')),
  array['rate_card_summaries_select'], 'STR-03: one permissive policy admits a SELECT on rate_card_summaries');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename in ('rate_card_lane_pairs', 'rate_card_charges', 'rate_card_summaries')
              and permissive <> 'PERMISSIVE' and cmd in ('SELECT', 'ALL')), 0,
  'STR-04: and no restrictive policy narrows or widens a read on any of the three');

-- ── SEE · per seat kind: card, lane, charge and summary agree, and match the card rule ──────────────────
-- Four assertions per seat: the cards it reads are the TRZ-560 set, and its lanes, charges and summaries are of
-- exactly those cards.
create function pg_temp.see(p_user text, p_expected text[], p_what text) returns setof text language plpgsql as $$
begin
  perform makerkit.authenticate_as(p_user);
  return next is(public.crc561_seen('card'),    p_expected, p_what || ': the cards it reads');
  return next is(public.crc561_seen('lane'),    p_expected, p_what || ': lane pairs of exactly those cards');
  return next is(public.crc561_seen('charge'),  p_expected, p_what || ': charges of exactly those cards');
  return next is(public.crc561_seen('summary'), p_expected, p_what || ': summaries of exactly those cards');
  set local role postgres;
end $$;

select * from pg_temp.see('crc_lspo', array['CRC-copy', 'CRC-h-own', 'CRC-h-p1', 'CRC-h-spot'],
  'SEE-01 the LSP owner');
select * from pg_temp.see('crc_ops',  array['CRC-copy', 'CRC-h-own', 'CRC-h-p1', 'CRC-h-spot'],
  'SEE-02 an LSP staff role');
select * from pg_temp.see('crc_sam',  '{}'::text[], 'SEE-03 a shipper_* seat on the LSP');
select * from pg_temp.see('crc_cust', array['CRC-copy'],
  'SEE-04 a customer seat on the LSP (its own copy; not the LSP''s cards)');
select * from pg_temp.see('crc_ccm',  '{}'::text[],
  'SEE-13 the member of the team customer named on the spot lane (not the spot lane: it does not read the LSP''s card)');
select * from pg_temp.see('crc_vh',   '{}'::text[], 'SEE-05 a vendor seat on the LSP');
select * from pg_temp.see('crc_sub',  '{}'::text[], 'SEE-06 a subcontractor seat on the LSP');
select * from pg_temp.see('crc_part', array['CRC-h-p1'], 'SEE-07 a partner seat with its partner relationship');
select * from pg_temp.see('crc_so',   array['CRC-s-own', 'CRC-s-v', 'CRC-s-w'], 'SEE-08 the shipper owner');
select * from pg_temp.see('crc_vend', array['CRC-s-v'],
  'SEE-09 a vendor company''s owner seated on the shipper (its own card, not the shipper''s or the other vendor''s)');
select * from pg_temp.see('crc_vstaff', array['CRC-s-v'],
  'SEE-10 a non-owner staff role of the vendor company');
select * from pg_temp.see('crc_cs',   '{}'::text[], 'SEE-11 a customer seat on the shipper');
select * from pg_temp.see('crc_out',  '{}'::text[], 'SEE-12 a person with no seat');

-- ── WEAK · each table's probe can fail ──────────────────────────────────────────────────────────────────
-- the old own-account clause on the lane pairs: any role on the lane's account_id
create policy crc_weak_lane on public.rate_card_lane_pairs for select to authenticated
  using (public.has_role_on_account(account_id));
select makerkit.authenticate_as('crc_cust');
select is(public.crc561_seen('lane'), array['CRC-copy', 'CRC-h-own', 'CRC-h-p1', 'CRC-h-spot'],
  'WEAK-01: with the old own-account clause a customer seat on the LSP reads the lanes of the LSP''s cards (SEE-04 fails)');
set local role postgres;
drop policy crc_weak_lane on public.rate_card_lane_pairs;

create policy crc_weak_charge on public.rate_card_charges for select to authenticated
  using (public.has_role_on_account(account_id));
select makerkit.authenticate_as('crc_vh');
select is(public.crc561_seen('charge'), array['CRC-h-own', 'CRC-h-p1', 'CRC-h-spot'],
  'WEAK-02: with it on the charges a vendor seat on the LSP reads the LSP''s charges (SEE-05 fails)');
set local role postgres;
drop policy crc_weak_charge on public.rate_card_charges;

create policy crc_weak_summary on public.rate_card_summaries for select to authenticated
  using (public.has_role_on_account(account_id));
select makerkit.authenticate_as('crc_sub');
select is(public.crc561_seen('summary'), array['CRC-h-own', 'CRC-h-p1', 'CRC-h-spot'],
  'WEAK-03: with it on the summaries a subcontractor seat on the LSP reads the LSP''s summaries (SEE-06 fails)');
set local role postgres;
drop policy crc_weak_summary on public.rate_card_summaries;

-- the old spot clause, its first part exactly as the rollback writes spot_rates_view_policy: a member of the spot lane's
-- customer_account_id reads the lane without reading its card (its other two parts read rate_cards as the caller, so
-- the card's own rule already stops them)
create policy crc_weak_spot on public.rate_card_lane_pairs for select to authenticated
  using (((lane_type)::text = 'spot'::text) and (auth.uid() in (select accounts_memberships.user_id from public.accounts_memberships
                                                                 where accounts_memberships.account_id = rate_card_lane_pairs.customer_account_id)));
select makerkit.authenticate_as('crc_ccm');
select is(public.crc561_seen('lane'), array['CRC-h-spot'],
  'WEAK-04: with the old spot clause the team customer''s member reads the spot lane of a card it cannot read (SEE-13 fails)');
set local role postgres;
drop policy crc_weak_spot on public.rate_card_lane_pairs;

-- the same clause read by a vendor seat on the LSP
create policy crc_weak_vnd on public.rate_card_lane_pairs for select to authenticated
  using (public.has_role_on_account(account_id));
select makerkit.authenticate_as('crc_vh');
select is(public.crc561_seen('lane'), array['CRC-h-own', 'CRC-h-p1', 'CRC-h-spot'],
  'WEAK-05: and a vendor seat on the LSP reads the LSP''s lanes through their account (SEE-05 fails)');
set local role postgres;
drop policy crc_weak_vnd on public.rate_card_lane_pairs;

-- dropping each copy puts the answers back
select makerkit.authenticate_as('crc_cust');
select is(public.crc561_seen('lane'), array['CRC-copy'], 'WEAK-06: with the copies dropped the customer reads its copy''s lane only');
select makerkit.authenticate_as('crc_vh');
select is(public.crc561_seen('charge'), '{}'::text[], 'WEAK-07: and the vendor seat reads no charge');
select makerkit.authenticate_as('crc_sub');
select is(public.crc561_seen('summary'), '{}'::text[], 'WEAK-08: and the subcontractor seat no summary');

select * from finish();
ROLLBACK;
