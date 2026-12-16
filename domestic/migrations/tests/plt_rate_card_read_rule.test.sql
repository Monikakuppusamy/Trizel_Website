-- ============================================================================
-- TRZ-560 · the rate card read rule follows decision D9 of ADR-021 (open PR #506) · pgTAP
-- ============================================================================
-- THE RULE UNDER TEST (migration 20261127180000, policy rate_cards_select on public.rate_cards).
--   A rate card is read by a staff seat on the card's account (a role that is not an outside party's there, by
--   trz_outside_role_on_account), by the owner of the account the card belongs to, by the company named as the card's
--   vendor_account_id or as the vendor of its vendor relationship for that relationship's shipper, and by a partner for
--   the cards of its own partner relationship. A guest seat (customer, vendor, partner, subcontractor) is not a read path:
--   what a guest portal may read on the host is decision D9 of ADR-021 (in PR #506), and until D9 is decided the
--   answer is nothing through the seat.
--
-- THE CLAIMS.
--   STR   The SELECT-applicable policies on rate_cards are exactly the three named here. A policy added or re-created
--         with another shape is a change to the rule and must be settled with D9 (the two relationship-keyed partner
--         policies are D9's own, in the ADR-021 of PR #506).
--   STF   Staff seats read their account's cards: the owner and a staff role on an LSP, the owner and a shipper_* seat
--         (the shipper's own staff) on a shipper. A shipper_* seat on an LSP is an outside party there and reads none. A
--         partner's draft card is not shown to staff.
--   KND   Each guest kind seated on the host (customer, vendor, subcontractor, partner) reads no card of the host's
--         own account through the seat, on an LSP host and on a shipper host.
--   OWN   What a guest still reads is its OWN: a customer its own copies (personal account or company), a vendor the cards
--         of its own relationship and its own vendor_account_id (personal account or company), a subcontractor its own
--         account's cards, a partner the cards of its own partner relationship. Another customer's copy, another
--         vendor's card and another partner's card stay unread.
--   CPY   A customer copy made from a vendor's card carries the vendor relationship of the original and belongs to the
--         customer's account: the vendor company's staff, a non-owner staff role included, read the vendor's own cards and
--         not the copy, and not its lane pairs.
--   OUT   A signed-in person with no seat reads none of them.
--   WEAK  Each kind's probe is shown able to fail: a copy of the rule that admits every seat on the card's account (the
--         shape of a re-creation that re-admits guest seats) makes the same probe return the host's cards, and removing
--         it puts the answer back.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(51);

select tests.create_supabase_user('rcr_lspo',   'rcr_lspo@test.com');    -- owner of the LSP (host)
select tests.create_supabase_user('rcr_ops',    'rcr_ops@test.com');     -- lsp_operations_manager on the LSP
select tests.create_supabase_user('rcr_sam',    'rcr_sam@test.com');     -- shipper_account_manager seat on the LSP
select tests.create_supabase_user('rcr_so',     'rcr_so@test.com');      -- owner of the shipper (host)
select tests.create_supabase_user('rcr_ssam',   'rcr_ssam@test.com');    -- shipper_account_manager on the shipper (its own staff)
select tests.create_supabase_user('rcr_cust',   'rcr_cust@test.com');    -- owner of RcrCustCo; personal account; customer seat on the LSP
select tests.create_supabase_user('rcr_cust2',  'rcr_cust2@test.com');   -- another customer: personal account; customer seat on the LSP
select tests.create_supabase_user('rcr_sub',    'rcr_sub@test.com');     -- owner of RcrSubCo; subcontractor seat on the LSP
select tests.create_supabase_user('rcr_vh',     'rcr_vh@test.com');      -- vendor seat on the LSP, nothing of its own
select tests.create_supabase_user('rcr_part',   'rcr_part@test.com');    -- partner seat on the LSP, partner relationship RCR-P1
select tests.create_supabase_user('rcr_part2',  'rcr_part2@test.com');   -- partner seat on the LSP, partner relationship RCR-P2
select tests.create_supabase_user('rcr_part0',  'rcr_part0@test.com');   -- partner seat on the LSP, no partner relationship
select tests.create_supabase_user('rcr_vend',   'rcr_vend@test.com');    -- owner of RcrVendCo; vendor seat on the shipper
select tests.create_supabase_user('rcr_vstaff', 'rcr_vstaff@test.com');  -- lsp_operations_manager (not the owner) of RcrVendCo
select tests.create_supabase_user('rcr_ovend',  'rcr_ovend@test.com');   -- owner of RcrOthVend; vendor seat on the shipper
select tests.create_supabase_user('rcr_pv',     'rcr_pv@test.com');      -- vendor of the shipper through the PERSONAL account; vendor seat on the shipper
select tests.create_supabase_user('rcr_cs',     'rcr_cs@test.com');      -- customer seat on the shipper, nothing of its own
select tests.create_supabase_user('rcr_ss',     'rcr_ss@test.com');      -- subcontractor seat on the shipper, nothing of its own
select tests.create_supabase_user('rcr_ps',     'rcr_ps@test.com');      -- partner seat on the shipper, nothing of its own
select tests.create_supabase_user('rcr_out',    'rcr_out@test.com');     -- no seat anywhere
set local role postgres;

select public.create_team_account('RcrLsp'::text,     tests.get_supabase_uid('rcr_lspo'));
select public.create_team_account('RcrShip'::text,    tests.get_supabase_uid('rcr_so'));
select public.create_team_account('RcrCustCo'::text,  tests.get_supabase_uid('rcr_cust'));
select public.create_team_account('RcrSubCo'::text,   tests.get_supabase_uid('rcr_sub'));
select public.create_team_account('RcrVendCo'::text,  tests.get_supabase_uid('rcr_vend'));
select public.create_team_account('RcrOthVend'::text, tests.get_supabase_uid('rcr_ovend'));
update public.accounts set account_type = 'lsp'     where slug in ('rcrlsp', 'rcrsubco', 'rcrvendco', 'rcrothvend');
update public.accounts set account_type = 'shipper' where slug in ('rcrship');

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rcr_ops'),   makerkit.get_account_id_by_slug('rcrlsp'),  'lsp_operations_manager'),
  (tests.get_supabase_uid('rcr_sam'),   makerkit.get_account_id_by_slug('rcrlsp'),  'shipper_account_manager'),
  (tests.get_supabase_uid('rcr_ssam'),  makerkit.get_account_id_by_slug('rcrship'), 'shipper_account_manager'),
  (tests.get_supabase_uid('rcr_cust'),  makerkit.get_account_id_by_slug('rcrlsp'),  'customer'),
  (tests.get_supabase_uid('rcr_cust2'), makerkit.get_account_id_by_slug('rcrlsp'),  'customer'),
  (tests.get_supabase_uid('rcr_sub'),   makerkit.get_account_id_by_slug('rcrlsp'),  'subcontractor'),
  (tests.get_supabase_uid('rcr_vh'),    makerkit.get_account_id_by_slug('rcrlsp'),  'vendor'),
  (tests.get_supabase_uid('rcr_part'),  makerkit.get_account_id_by_slug('rcrlsp'),  'partner'),
  (tests.get_supabase_uid('rcr_part2'), makerkit.get_account_id_by_slug('rcrlsp'),  'partner'),
  (tests.get_supabase_uid('rcr_part0'), makerkit.get_account_id_by_slug('rcrlsp'),  'partner'),
  (tests.get_supabase_uid('rcr_vstaff'), makerkit.get_account_id_by_slug('rcrvendco'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('rcr_vend'),  makerkit.get_account_id_by_slug('rcrship'), 'vendor'),
  (tests.get_supabase_uid('rcr_ovend'), makerkit.get_account_id_by_slug('rcrship'), 'vendor'),
  (tests.get_supabase_uid('rcr_pv'),    makerkit.get_account_id_by_slug('rcrship'), 'vendor'),
  (tests.get_supabase_uid('rcr_cs'),    makerkit.get_account_id_by_slug('rcrship'), 'customer'),
  (tests.get_supabase_uid('rcr_ss'),    makerkit.get_account_id_by_slug('rcrship'), 'subcontractor'),
  (tests.get_supabase_uid('rcr_ps'),    makerkit.get_account_id_by_slug('rcrship'), 'partner')
on conflict (user_id, account_id) do nothing;

-- Relationships. The platform's own seat triggers may already have written some, so each insert keeps a row that is there.
insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name) values
  (makerkit.get_account_id_by_slug('rcrship'), makerkit.get_account_id_by_slug('rcrvendco'),  'RcrVendCo'),
  (makerkit.get_account_id_by_slug('rcrship'), makerkit.get_account_id_by_slug('rcrothvend'), 'RcrOthVend'),
  (makerkit.get_account_id_by_slug('rcrship'), tests.get_supabase_uid('rcr_pv'),              'RcrPersonalVendor')
on conflict (shipper_account_id, vendor_account_id) do nothing;
insert into public.partner_relationships (primary_lsp_account_id, partner_user_id, partner_code, status) values
  (makerkit.get_account_id_by_slug('rcrlsp'), tests.get_supabase_uid('rcr_part'),  'RCR-P1', 'active'),
  (makerkit.get_account_id_by_slug('rcrlsp'), tests.get_supabase_uid('rcr_part2'), 'RCR-P2', 'active')
on conflict (primary_lsp_account_id, partner_user_id) do nothing;

-- The cards. Every name starts RCR- so the probes read only these rows.
-- LSP host (account_id = the LSP):
insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status, partner_relationship_id) values
  (makerkit.get_account_id_by_slug('rcrlsp'), 'RCR-h-own',   'RCR-h-own',   'approved', null),
  (makerkit.get_account_id_by_slug('rcrlsp'), 'RCR-h-p1',    'RCR-h-p1',    'approved',
     (select id from public.partner_relationships where partner_code = 'RCR-P1')),
  (makerkit.get_account_id_by_slug('rcrlsp'), 'RCR-h-p1d',   'RCR-h-p1d',   'draft',
     (select id from public.partner_relationships where partner_code = 'RCR-P1')),
  (makerkit.get_account_id_by_slug('rcrlsp'), 'RCR-h-p2',    'RCR-h-p2',    'approved',
     (select id from public.partner_relationships where partner_code = 'RCR-P2'));
-- the host's assigned copies: the card belongs to the customer, the host is its vendor_account_id
insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_status) values
  (tests.get_supabase_uid('rcr_cust'),  makerkit.get_account_id_by_slug('rcrlsp'), 'RCR-copy-p1', 'RCR-copy-p1', 'approved'),
  (tests.get_supabase_uid('rcr_cust2'), makerkit.get_account_id_by_slug('rcrlsp'), 'RCR-copy-p2', 'RCR-copy-p2', 'approved'),
  (makerkit.get_account_id_by_slug('rcrcustco'), makerkit.get_account_id_by_slug('rcrlsp'), 'RCR-copy-cc', 'RCR-copy-cc', 'approved');
-- a subcontractor's own card
insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status) values
  (makerkit.get_account_id_by_slug('rcrsubco'), 'RCR-sub-own', 'RCR-sub-own', 'approved');
-- Shipper host (account_id = the shipper): its own card, and cards submitted by its vendors
insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status) values
  (makerkit.get_account_id_by_slug('rcrship'), 'RCR-s-own', 'RCR-s-own', 'approved');
-- vendor RcrVendCo: one card with its company as vendor_account_id, one that carries only the relationship
insert into public.rate_cards (account_id, vendor_relationship_id, vendor_account_id, rate_card_id, rate_card_name, approval_status) values
  (makerkit.get_account_id_by_slug('rcrship'),
   (select id from public.vendor_relationships where shipper_account_id = makerkit.get_account_id_by_slug('rcrship')
       and vendor_account_id = makerkit.get_account_id_by_slug('rcrvendco')),
   makerkit.get_account_id_by_slug('rcrvendco'), 'RCR-s-v-acc', 'RCR-s-v-acc', 'approved'),
  (makerkit.get_account_id_by_slug('rcrship'),
   (select id from public.vendor_relationships where shipper_account_id = makerkit.get_account_id_by_slug('rcrship')
       and vendor_account_id = makerkit.get_account_id_by_slug('rcrvendco')),
   null, 'RCR-s-v-rel', 'RCR-s-v-rel', 'draft'),
  -- the other vendor
  (makerkit.get_account_id_by_slug('rcrship'),
   (select id from public.vendor_relationships where shipper_account_id = makerkit.get_account_id_by_slug('rcrship')
       and vendor_account_id = makerkit.get_account_id_by_slug('rcrothvend')),
   makerkit.get_account_id_by_slug('rcrothvend'), 'RCR-s-w', 'RCR-s-w', 'approved'),
  -- the personal-account vendor: one with vendor_account_id, one with the relationship only
  (makerkit.get_account_id_by_slug('rcrship'),
   (select id from public.vendor_relationships where shipper_account_id = makerkit.get_account_id_by_slug('rcrship')
       and vendor_account_id = tests.get_supabase_uid('rcr_pv')),
   tests.get_supabase_uid('rcr_pv'), 'RCR-s-pv-acc', 'RCR-s-pv-acc', 'approved'),
  (makerkit.get_account_id_by_slug('rcrship'),
   (select id from public.vendor_relationships where shipper_account_id = makerkit.get_account_id_by_slug('rcrship')
       and vendor_account_id = tests.get_supabase_uid('rcr_pv')),
   null, 'RCR-s-pv-rel', 'RCR-s-pv-rel', 'draft');

-- A customer copy made from the vendor's approved card: it belongs to the customer's company, is made by another LSP, and
-- keeps the original's vendor_relationship_id. One lane pair on it, and one on the vendor's own card.
insert into public.rate_cards (account_id, vendor_relationship_id, vendor_account_id, rate_card_id, rate_card_name, approval_status) values
  (makerkit.get_account_id_by_slug('rcrcustco'),
   (select id from public.vendor_relationships where shipper_account_id = makerkit.get_account_id_by_slug('rcrship')
       and vendor_account_id = makerkit.get_account_id_by_slug('rcrvendco')),
   makerkit.get_account_id_by_slug('rcrlsp'), 'RCR-copy-v', 'RCR-copy-v', 'approved');
insert into public.rate_card_lane_pairs (account_id, rate_card_id, service_scope, port_of_loading_code, port_of_discharge_code, lane_valid_from, lane_valid_to) values
  (makerkit.get_account_id_by_slug('rcrcustco'), (select id from public.rate_cards where rate_card_name = 'RCR-copy-v'),
   'PORT_TO_PORT', 'AUMEL', 'INMAA', '2026-01-01', '2026-12-31'),
  (makerkit.get_account_id_by_slug('rcrvendco'), (select id from public.rate_cards where rate_card_name = 'RCR-s-v-acc'),
   'PORT_TO_PORT', 'AUMEL', 'INMAA', '2026-01-01', '2026-12-31');

-- ── STR · the policies that can admit a SELECT ──────────────────────────────────────────────────────────
select is(
  (select array_agg(policyname::text order by policyname::text) from pg_policies
    where schemaname = 'public' and tablename = 'rate_cards' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')),
  array['Partners can manage their own rate cards', 'Partners can view their own rate cards', 'rate_cards_select'],
  'STR-01: three permissive policies can admit a SELECT on rate_cards: the host rule and the two relationship-keyed partner policies D9 settles');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'rate_cards' and permissive <> 'PERMISSIVE' and cmd in ('SELECT', 'ALL')),
  0, 'STR-02: and no restrictive policy narrows or widens them');
select ok((select relrowsecurity from pg_class where oid = 'public.rate_cards'::regclass), 'STR-03: row level security is on for rate_cards');

-- ── STF · staff seats read their account's cards ───────────────────────────────────────────────────────
-- LSP: its own cards, the partner cards that are not drafts, and the copies it is vendor of
select makerkit.authenticate_as('rcr_lspo');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-copy-cc', 'RCR-copy-p1', 'RCR-copy-p2', 'RCR-copy-v', 'RCR-h-own', 'RCR-h-p1', 'RCR-h-p2'],
  'STF-01: the LSP owner reads the LSP''s cards and its customers'' copies, and not a partner draft, another company''s cards or the shipper''s');
select makerkit.authenticate_as('rcr_ops');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-copy-cc', 'RCR-copy-p1', 'RCR-copy-p2', 'RCR-copy-v', 'RCR-h-own', 'RCR-h-p1', 'RCR-h-p2'],
  'STF-02: an LSP staff role reads the same set');
select makerkit.authenticate_as('rcr_sam');
select is((select count(*)::int from public.rate_cards where rate_card_name like 'RCR-%'), 0,
  'STF-03: a shipper_* seat on an LSP is an outside party there and reads none of the LSP''s cards, nor the copies it is vendor of');
-- Shipper: its own cards and every card its vendors submitted to it
select makerkit.authenticate_as('rcr_so');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-s-own', 'RCR-s-pv-acc', 'RCR-s-pv-rel', 'RCR-s-v-acc', 'RCR-s-v-rel', 'RCR-s-w'],
  'STF-04: the shipper owner reads its own cards and the cards its vendors submitted, drafts included');
select makerkit.authenticate_as('rcr_ssam');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-s-own', 'RCR-s-pv-acc', 'RCR-s-pv-rel', 'RCR-s-v-acc', 'RCR-s-v-rel', 'RCR-s-w'],
  'STF-05: the shipper''s own shipper_account_manager seat reads the same set (a shipper_* seat on a shipper is its own staff)');
-- the partner draft is hidden from staff by the policy, not by the data
select makerkit.authenticate_as('rcr_lspo');
select is((select count(*)::int from public.rate_cards where rate_card_name = 'RCR-h-p1d'), 0,
  'STF-06: a partner''s draft card is not shown to the LSP''s staff');

-- ── KND · a guest seat on the host reads no card of the host's own account ──────────────────────────────
-- LSP host: customer, vendor, subcontractor, partner (with and without a relationship)
select makerkit.authenticate_as('rcr_cust');
select is((select count(*)::int from public.rate_cards
            where account_id = makerkit.get_account_id_by_slug('rcrlsp')), 0,
  'KND-01: a customer seat on the LSP reads none of the LSP''s own cards');
select makerkit.authenticate_as('rcr_cust2');
select is((select count(*)::int from public.rate_cards
            where account_id = makerkit.get_account_id_by_slug('rcrlsp')), 0,
  'KND-02: nor does another customer seat');
select makerkit.authenticate_as('rcr_vh');
select is((select count(*)::int from public.rate_cards
            where account_id = makerkit.get_account_id_by_slug('rcrlsp') or vendor_account_id = makerkit.get_account_id_by_slug('rcrlsp')), 0,
  'KND-03: a vendor seat on the LSP reads none of the LSP''s cards, nor the copies the LSP is vendor of');
select makerkit.authenticate_as('rcr_sub');
select is((select count(*)::int from public.rate_cards
            where account_id = makerkit.get_account_id_by_slug('rcrlsp') or vendor_account_id = makerkit.get_account_id_by_slug('rcrlsp')), 0,
  'KND-04: a subcontractor seat on the LSP reads none of the LSP''s cards, nor the copies the LSP is vendor of');
select makerkit.authenticate_as('rcr_part0');
select is((select count(*)::int from public.rate_cards
            where account_id = makerkit.get_account_id_by_slug('rcrlsp') or vendor_account_id = makerkit.get_account_id_by_slug('rcrlsp')), 0,
  'KND-05: a partner seat with no partner relationship reads none of the LSP''s cards, nor the copies the LSP is vendor of');
select makerkit.authenticate_as('rcr_part');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards
            where account_id = makerkit.get_account_id_by_slug('rcrlsp')),
  array['RCR-h-p1', 'RCR-h-p1d'],
  'KND-06: a partner seat reads of the LSP''s cards only those of its own partner relationship (the relationship-keyed partner policies, left to D9)');
-- Shipper host: vendor, customer, subcontractor, partner
select makerkit.authenticate_as('rcr_cs');
select is((select count(*)::int from public.rate_cards where rate_card_name like 'RCR-%'), 0,
  'KND-07: a customer seat on the shipper reads none of its cards');
select makerkit.authenticate_as('rcr_ss');
select is((select count(*)::int from public.rate_cards where rate_card_name like 'RCR-%'), 0,
  'KND-08: a subcontractor seat on the shipper reads none of its cards');
select makerkit.authenticate_as('rcr_ps');
select is((select count(*)::int from public.rate_cards where rate_card_name like 'RCR-%'), 0,
  'KND-09: a partner seat on the shipper reads none of its cards');
select makerkit.authenticate_as('rcr_vend');
select is((select count(*)::int from public.rate_cards where rate_card_name = 'RCR-s-own'), 0,
  'KND-10: a vendor seat on the shipper does not read the shipper''s own card');
select is((select count(*)::int from public.rate_cards where rate_card_name in ('RCR-s-w', 'RCR-s-pv-acc', 'RCR-s-pv-rel')), 0,
  'KND-11: nor another vendor''s cards');

-- ── OWN · what a guest still reads is its own ──────────────────────────────────────────────────────────
-- customer: its own copies (its personal account, and a company it owns)
select makerkit.authenticate_as('rcr_cust');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-copy-cc', 'RCR-copy-p1', 'RCR-copy-v'],
  'OWN-01: a customer reads its own copies, on its personal account and on a company it owns, and no other customer''s');
select makerkit.authenticate_as('rcr_cust2');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-copy-p2'],
  'OWN-02: another customer reads only its own copy');
-- the customer-side reads the app makes: the assigned copies of one host, by account and by vendor_account_id
select makerkit.authenticate_as('rcr_cust');
select is((select count(*)::int from public.rate_cards
            where account_id = tests.get_supabase_uid('rcr_cust')
              and vendor_account_id = makerkit.get_account_id_by_slug('rcrlsp') and approval_status = 'approved'), 1,
  'OWN-03: the customer dashboard read (its personal account, the host as vendor) returns the copy');
-- subcontractor
select makerkit.authenticate_as('rcr_sub');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-sub-own'],
  'OWN-04: a subcontractor reads the cards of its own account');
-- vendor with a company
select makerkit.authenticate_as('rcr_vend');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-s-v-acc', 'RCR-s-v-rel'],
  'OWN-05: a vendor reads the cards of its own relationship, with or without a vendor_account_id on the card, drafts included');
select is((select count(*)::int from public.rate_cards
            where vendor_relationship_id = (select id from public.vendor_relationships
                                              where shipper_account_id = makerkit.get_account_id_by_slug('rcrship')
                                                and vendor_account_id = makerkit.get_account_id_by_slug('rcrvendco'))), 2,
  'OWN-06: the vendor dashboard and the vendor list read (by vendor_relationship_id) return both');
select makerkit.authenticate_as('rcr_ovend');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-s-w'],
  'OWN-07: the other vendor reads only its own card');
-- vendor on a personal account
select makerkit.authenticate_as('rcr_pv');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-s-pv-acc', 'RCR-s-pv-rel'],
  'OWN-08: a vendor on its personal account reads its own cards, with or without a vendor_account_id on the card');
-- partners
select makerkit.authenticate_as('rcr_part2');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-h-p2'],
  'OWN-09: another partner reads only its own partner relationship''s cards');
-- the LSP as vendor of a copy: its staff read the copy through vendor_account_id
select makerkit.authenticate_as('rcr_ops');
select is((select count(*)::int from public.rate_cards where rate_card_name = 'RCR-copy-p1'), 1,
  'OWN-10: LSP staff read a customer''s copy because the LSP is its vendor_account_id');

-- ── CPY · a customer copy of a vendor's card is not the vendor's ───────────────────────────────────────
select makerkit.authenticate_as('rcr_vstaff');
select is((select array_agg(rate_card_name::text order by rate_card_name::text) from public.rate_cards where rate_card_name like 'RCR-%'),
  array['RCR-s-v-acc', 'RCR-s-v-rel'],
  'CPY-01: a non-owner staff role of the vendor company reads the vendor''s own submitted cards and not the customer copy made from one');
select is((select count(*)::int from public.rate_card_lane_pairs where rate_card_id = (select id from public.rate_cards where rate_card_name = 'RCR-copy-v')), 0,
  'CPY-02: and none of the copy''s lane pairs');
select is((select count(*)::int from public.rate_card_lane_pairs lp join public.rate_cards rc on rc.id = lp.rate_card_id where rc.rate_card_name = 'RCR-s-v-acc'), 1,
  'CPY-03: while the lane pair of its own card is still read');
select makerkit.authenticate_as('rcr_vend');
select is((select count(*)::int from public.rate_cards where rate_card_name = 'RCR-copy-v'), 0,
  'CPY-04: the vendor company''s owner does not read the copy either');

-- ── OUT · no seat, no card ─────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('rcr_out');
select is((select count(*)::int from public.rate_cards where rate_card_name like 'RCR-%'), 0,
  'OUT-01: a signed-in person with no seat and no card of their own reads none');
set local role postgres;
select ok(not has_table_privilege('anon', 'public.rate_cards', 'select'),
  'OUT-02: and anon holds no SELECT on rate_cards, so no rule reaches it');

-- ── WEAK · each probe can fail ──────────────────────────────────────────────────────────────────────────
-- A copy of the rule that admits every seat on the card's account: the shape of a re-creation that re-admits guest seats.
create policy rate_cards_select_weak_probe on public.rate_cards for select to authenticated
  using (exists (select 1 from public.accounts_memberships am
                  where am.user_id = (select auth.uid()) and am.account_id = rate_cards.account_id));

select makerkit.authenticate_as('rcr_cust');
select is((select count(*)::int from public.rate_cards where account_id = makerkit.get_account_id_by_slug('rcrlsp')), 4,
  'WEAK-01: with the weakened copy a customer seat reads the LSP''s cards (the KND-01 probe fails)');
select makerkit.authenticate_as('rcr_vh');
select is((select count(*)::int from public.rate_cards where account_id = makerkit.get_account_id_by_slug('rcrlsp')), 4,
  'WEAK-02: a vendor seat on the LSP does too (KND-03)');
select makerkit.authenticate_as('rcr_sub');
select is((select count(*)::int from public.rate_cards where account_id = makerkit.get_account_id_by_slug('rcrlsp')), 4,
  'WEAK-03: a subcontractor seat does too (KND-04)');
select makerkit.authenticate_as('rcr_part0');
select is((select count(*)::int from public.rate_cards where account_id = makerkit.get_account_id_by_slug('rcrlsp')), 4,
  'WEAK-04: a partner seat with no relationship does too (KND-05)');
select makerkit.authenticate_as('rcr_sam');
select is((select count(*)::int from public.rate_cards where account_id = makerkit.get_account_id_by_slug('rcrlsp')), 4,
  'WEAK-04b: a shipper_* seat on the LSP does too (STF-03)');
select makerkit.authenticate_as('rcr_cs');
select is((select count(*)::int from public.rate_cards where rate_card_name like 'RCR-s-%'), 6,
  'WEAK-05: a customer seat on the shipper reads the shipper''s cards (KND-07)');
select makerkit.authenticate_as('rcr_vend');
select is((select count(*)::int from public.rate_cards where rate_card_name = 'RCR-s-own'), 1,
  'WEAK-06: a vendor seat on the shipper reads the shipper''s own card (KND-10)');
select is((select count(*)::int from public.rate_cards where rate_card_name in ('RCR-s-w', 'RCR-s-pv-acc', 'RCR-s-pv-rel')), 3,
  'WEAK-07: and another vendor''s cards (KND-11)');
-- A relationship clause without the shipper condition: the same vendor staff reads the customer copy.
set local role postgres;
create policy rate_cards_select_weak_rel on public.rate_cards for select to authenticated
  using (exists (select 1 from public.vendor_relationships vr
                  where vr.id = rate_cards.vendor_relationship_id
                    and vr.vendor_account_id in (select am.account_id from public.accounts_memberships am
                                                  where am.user_id = (select auth.uid()))));
select makerkit.authenticate_as('rcr_vstaff');
select is((select count(*)::int from public.rate_cards where rate_card_name = 'RCR-copy-v'), 1,
  'WEAK-07b: a relationship clause without the shipper condition lets the vendor company''s staff read the customer copy (CPY-01 would fail)');
select is((select count(*)::int from public.rate_card_lane_pairs where rate_card_id = (select id from public.rate_cards where rate_card_name = 'RCR-copy-v')), 1,
  'WEAK-07c: and its lane pair (CPY-02 would fail)');
set local role postgres;

drop policy rate_cards_select_weak_probe on public.rate_cards;
drop policy rate_cards_select_weak_rel on public.rate_cards;

select makerkit.authenticate_as('rcr_cust');
select is((select count(*)::int from public.rate_cards where account_id = makerkit.get_account_id_by_slug('rcrlsp')), 0,
  'WEAK-08: with the weakened copy removed the customer seat reads none of the LSP''s cards again');
select makerkit.authenticate_as('rcr_vend');
select is((select count(*)::int from public.rate_cards where rate_card_name in ('RCR-s-own', 'RCR-s-w', 'RCR-s-pv-acc', 'RCR-s-pv-rel')), 0,
  'WEAK-09: and the vendor seat reads none of the shipper''s cards or another vendor''s');
set local role postgres;

-- The same probes against a copy of the rule that keeps the new staff test but drops the own-relationship and
-- own-account clauses show what those clauses carry: the guest's own cards disappear.
drop policy rate_cards_select on public.rate_cards;
create policy rate_cards_select on public.rate_cards for select to authenticated
  using (exists (select 1 from public.accounts_memberships am
                  where am.user_id = (select auth.uid()) and am.account_id = rate_cards.account_id
                    and not public.trz_outside_role_on_account(am.account_id, am.account_role::text)));
select makerkit.authenticate_as('rcr_cust');
select is((select count(*)::int from public.rate_cards where rate_card_name like 'RCR-%'), 2,
  'WEAK-10: a rule with the staff clause alone leaves a customer only the copies on the company it owns (OWN-01 would fail)');
select makerkit.authenticate_as('rcr_vend');
select is((select count(*)::int from public.rate_cards where rate_card_name like 'RCR-%'), 0,
  'WEAK-11: and a vendor none of its own cards, with or without a vendor_account_id (OWN-05 would fail)');
select makerkit.authenticate_as('rcr_pv');
select is((select count(*)::int from public.rate_cards where rate_card_name like 'RCR-%'), 0,
  'WEAK-12: and a personal-account vendor none (OWN-08 would fail)');
set local role postgres;
drop policy rate_cards_select on public.rate_cards;

select * from finish();
ROLLBACK;
