-- ============================================================================
-- TRZ-563 · vendor relationship reads follow the tenant read standard, under decision D9 of ADR-021 (open PR #506) · pgTAP
-- ============================================================================
-- THE RULE UNDER TEST (migration 20261127190500, policy vendor_relationships_select on public.vendor_relationships).
--   A vendor relationship is read by the shipper's own (trz_caller_is_shipper_of) and the vendor's own
--   (trz_caller_is_vendor_of, dom182), both trz_holds_seat_on for the caller: the party's personal account, its primary
--   owner, or a seat in a role inside its family, a shipper_* seat counting only on a company that acts as no LSP. A
--   vendor on its personal account reads its relationship on the terms it had before: while it holds a seat on the
--   shipper or a membership row on its personal account. A guest seat (customer, vendor, partner, subcontractor, or shipper_* on an LSP) on either party is
--   not a read path: what a guest portal may read on the host is D9, open, and until it is decided the answer is nothing
--   through the seat.
--
-- THE CLAIMS.
--   STR   Exactly one permissive policy can admit a SELECT, vendor_relationships_select, and no restrictive one narrows
--         it. The writes keep their policies: the three halves split out of shipper_all and dom182's three restrictive
--         guest_vendor policies.
--   STF   The staff of both parties read the relationship: the shipper's owner and its shipper_* staff; the vendor's owner
--         and a non-owner LSP staff role; a vendor on its personal account.
--   OTH   A staff seat of any other account reads none of them, and a signed-in person with no seat reads none.
--   KND   Each guest kind seated on the shipper (customer, subcontractor, partner) reads none of the shipper's
--         relationships; a vendor seated on the shipper reads only its own, not the shipper's other vendors'. Each guest
--         kind seated on the vendor LSP (customer, vendor, partner, subcontractor, shipper_*) reads none of the LSP's.
--   HSO   An LSP made by create_team_account and still typed 'shipper': a shipper_* seat on it is a customer's guest seat,
--         and reads none of that LSP's relationships.
--   CON   The connections view (TRZ-559, reads as the caller) returns the shipper's staff the same three vendor
--         connections, and get_shipper_lsp_connections the same rows; a vendor seat on the shipper sees only its own
--         connection through the view.
--   SEAT  A vendor on its personal account whose seat on the shipper is removed no longer reads the relationship the
--         seat made (the row outlives the seat), so the upload and rate card policies that read it as the caller do not
--         start admitting it; with a membership row on its own account it reads it, as it did before.
--   INS   The shipper's own staff create a relationship; a guest seat on the shipper and the vendor company's staff
--         cannot (vendor_relationships_shipper_insert and dom182's guest insert refusal).
--   WRT   The writes the app makes still go through: the shipper's staff update a relationship, the vendor updates its
--         own; a vendor seat on the shipper still changes no other vendor's.
--   WEAK  Each probe is shown able to fail: a copy of the old vendor_view (any seat on the vendor account), of the old
--         SELECT half of shipper_all (any seat on the shipper), and of a vendor clause on the guest role names alone (which
--         lets a shipper_* seat count), each makes its probe return rows; dropping the copy puts the answer back. Run
--         against the policies before this change, the STF-05, STF-06, KND, HSO-01 and CON-04 probes fail as well.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(51);

select tests.create_supabase_user('vrs_so',     'vrs_so@test.com');      -- owner of the shipper VrsShip
select tests.create_supabase_user('vrs_ssam',   'vrs_ssam@test.com');    -- shipper_account_manager on VrsShip (its own staff)
select tests.create_supabase_user('vrs_vo',     'vrs_vo@test.com');      -- owner of the vendor LSP VrsVend; vendor seat on VrsShip
select tests.create_supabase_user('vrs_vstaff', 'vrs_vstaff@test.com');  -- lsp_operations_manager on VrsVend (not the owner)
select tests.create_supabase_user('vrs_oo',     'vrs_oo@test.com');      -- owner of another vendor LSP VrsOth; vendor seat on VrsShip
select tests.create_supabase_user('vrs_pv',     'vrs_pv@test.com');      -- vendor of VrsShip on its PERSONAL account; vendor seat on VrsShip
select tests.create_supabase_user('vrs_s2o',    'vrs_s2o@test.com');     -- owner of a second shipper VrsShip2, also a customer of VrsVend's vendor
select tests.create_supabase_user('vrs_cs',     'vrs_cs@test.com');      -- customer seat on VrsShip
select tests.create_supabase_user('vrs_ss',     'vrs_ss@test.com');      -- subcontractor seat on VrsShip
select tests.create_supabase_user('vrs_ps',     'vrs_ps@test.com');      -- partner seat on VrsShip
select tests.create_supabase_user('vrs_lc',     'vrs_lc@test.com');      -- customer seat on VrsVend
select tests.create_supabase_user('vrs_lsam',   'vrs_lsam@test.com');    -- shipper_account_manager seat on VrsVend (an outside party on an LSP)
select tests.create_supabase_user('vrs_lv',     'vrs_lv@test.com');      -- vendor seat on VrsVend
select tests.create_supabase_user('vrs_ls',     'vrs_ls@test.com');      -- subcontractor seat on VrsVend
select tests.create_supabase_user('vrs_lp',     'vrs_lp@test.com');      -- partner seat on VrsVend
select tests.create_supabase_user('vrs_ho',     'vrs_ho@test.com');      -- owner of VrsHso, an LSP still typed 'shipper'
select tests.create_supabase_user('vrs_hsam',   'vrs_hsam@test.com');    -- shipper_account_manager seat on VrsHso (a customer's guest seat there)
select tests.create_supabase_user('vrs_xo',     'vrs_xo@test.com');      -- owner of VrsX, a shipper with no relationship here
select tests.create_supabase_user('vrs_out',    'vrs_out@test.com');     -- no seat anywhere
set local role postgres;

select public.create_team_account('VrsShip'::text,  tests.get_supabase_uid('vrs_so'));
select public.create_team_account('VrsShip2'::text, tests.get_supabase_uid('vrs_s2o'));
select public.create_team_account('VrsVend'::text,  tests.get_supabase_uid('vrs_vo'));
select public.create_team_account('VrsOth'::text,   tests.get_supabase_uid('vrs_oo'));
select public.create_team_account('VrsHso'::text,   tests.get_supabase_uid('vrs_ho'));
select public.create_team_account('VrsX'::text,     tests.get_supabase_uid('vrs_xo'));
update public.accounts set account_type = 'lsp'     where slug in ('vrsvend', 'vrsoth');
update public.accounts set account_type = 'shipper' where slug in ('vrsship', 'vrsship2', 'vrsx', 'vrshso');

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('vrs_ssam'),   makerkit.get_account_id_by_slug('vrsship'), 'shipper_account_manager'),
  (tests.get_supabase_uid('vrs_vstaff'), makerkit.get_account_id_by_slug('vrsvend'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('vrs_vo'),     makerkit.get_account_id_by_slug('vrsship'), 'vendor'),
  (tests.get_supabase_uid('vrs_oo'),     makerkit.get_account_id_by_slug('vrsship'), 'vendor'),
  (tests.get_supabase_uid('vrs_pv'),     makerkit.get_account_id_by_slug('vrsship'), 'vendor'),
  (tests.get_supabase_uid('vrs_cs'),     makerkit.get_account_id_by_slug('vrsship'), 'customer'),
  (tests.get_supabase_uid('vrs_ss'),     makerkit.get_account_id_by_slug('vrsship'), 'subcontractor'),
  (tests.get_supabase_uid('vrs_ps'),     makerkit.get_account_id_by_slug('vrsship'), 'partner'),
  (tests.get_supabase_uid('vrs_lc'),     makerkit.get_account_id_by_slug('vrsvend'), 'customer'),
  (tests.get_supabase_uid('vrs_lsam'),   makerkit.get_account_id_by_slug('vrsvend'), 'shipper_account_manager'),
  (tests.get_supabase_uid('vrs_lv'),     makerkit.get_account_id_by_slug('vrsvend'), 'vendor'),
  (tests.get_supabase_uid('vrs_ls'),     makerkit.get_account_id_by_slug('vrsvend'), 'subcontractor'),
  (tests.get_supabase_uid('vrs_lp'),     makerkit.get_account_id_by_slug('vrsvend'), 'partner'),
  (tests.get_supabase_uid('vrs_hsam'),   makerkit.get_account_id_by_slug('vrshso'),  'shipper_account_manager')
on conflict (user_id, account_id) do nothing;

-- The relationships. The platform's own seat triggers may already have written some, so each insert keeps a row that is
-- there, and the names are set afterwards: every probe reads only rows named VRS-.
insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name) values
  (makerkit.get_account_id_by_slug('vrsship'),  makerkit.get_account_id_by_slug('vrsvend'), 'VRS-R1'),
  (makerkit.get_account_id_by_slug('vrsship'),  makerkit.get_account_id_by_slug('vrsoth'),  'VRS-R2'),
  (makerkit.get_account_id_by_slug('vrsship'),  tests.get_supabase_uid('vrs_pv'),           'VRS-R3'),
  (makerkit.get_account_id_by_slug('vrsship2'), makerkit.get_account_id_by_slug('vrsvend'), 'VRS-R4'),
  (makerkit.get_account_id_by_slug('vrsx'),     makerkit.get_account_id_by_slug('vrshso'),  'VRS-R5')
on conflict (shipper_account_id, vendor_account_id) do nothing;
update public.vendor_relationships set vendor_name = 'VRS-R1'
 where shipper_account_id = makerkit.get_account_id_by_slug('vrsship')  and vendor_account_id = makerkit.get_account_id_by_slug('vrsvend');
update public.vendor_relationships set vendor_name = 'VRS-R2'
 where shipper_account_id = makerkit.get_account_id_by_slug('vrsship')  and vendor_account_id = makerkit.get_account_id_by_slug('vrsoth');
update public.vendor_relationships set vendor_name = 'VRS-R3'
 where shipper_account_id = makerkit.get_account_id_by_slug('vrsship')  and vendor_account_id = tests.get_supabase_uid('vrs_pv');
update public.vendor_relationships set vendor_name = 'VRS-R4'
 where shipper_account_id = makerkit.get_account_id_by_slug('vrsship2') and vendor_account_id = makerkit.get_account_id_by_slug('vrsvend');
update public.vendor_relationships set vendor_name = 'VRS-R5'
 where shipper_account_id = makerkit.get_account_id_by_slug('vrsx')     and vendor_account_id = makerkit.get_account_id_by_slug('vrshso');

-- A write probe: the number of rows an UPDATE as the caller changes. SECURITY INVOKER, so the caller's policies decide;
-- it lives inside this test's transaction and is rolled back with it.
create function public.vr563_touch(p_name text) returns int
language plpgsql security invoker set search_path = '' as $$
declare n int;
begin
  update public.vendor_relationships set vendor_status = vendor_status where vendor_name like p_name;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.vr563_touch(text) to authenticated;

-- The five rows, as the fixture's owner sees them, so a probe that reads 0 is not 0 for want of data.
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 5,
  'FIX-01: the fixture holds the five relationships');

-- ── STR · the policies ──────────────────────────────────────────────────────────────────────────────────
select is(
  (select array_agg(policyname::text order by policyname::text) from pg_policies
    where schemaname = 'public' and tablename = 'vendor_relationships' and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')),
  array['vendor_relationships_select'],
  'STR-01: one permissive policy can admit a SELECT on vendor_relationships, the party rule');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'vendor_relationships' and permissive <> 'PERMISSIVE' and cmd in ('SELECT', 'ALL')),
  0, 'STR-02: and no restrictive policy narrows or widens it');
select is(
  (select array_agg(policyname::text || ':' || cmd || ':' || permissive order by policyname::text) from pg_policies
    where schemaname = 'public' and tablename = 'vendor_relationships' and cmd in ('INSERT', 'UPDATE', 'DELETE')),
  array['vendor_relationships_guest_vendor_delete:DELETE:RESTRICTIVE',
        'vendor_relationships_guest_vendor_insert:INSERT:RESTRICTIVE',
        'vendor_relationships_guest_vendor_update:UPDATE:RESTRICTIVE',
        'vendor_relationships_shipper_delete:DELETE:PERMISSIVE',
        'vendor_relationships_shipper_insert:INSERT:PERMISSIVE',
        'vendor_relationships_shipper_update:UPDATE:PERMISSIVE'],
  'STR-03: the writes keep the three halves of shipper_all and dom182''s three restrictive guest_vendor policies');
select ok((select relrowsecurity from pg_class where oid = 'public.vendor_relationships'::regclass),
  'STR-04: row level security is on for vendor_relationships');

-- ── STF · the staff of both parties ─────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('vrs_so');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships where vendor_name like 'VRS-%'),
  array['VRS-R1', 'VRS-R2', 'VRS-R3'], 'STF-01: the shipper''s owner reads the shipper''s three relationships');
select makerkit.authenticate_as('vrs_ssam');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships where vendor_name like 'VRS-%'),
  array['VRS-R1', 'VRS-R2', 'VRS-R3'], 'STF-02: a shipper_* seat on a shipper is its own staff and reads the same');
select makerkit.authenticate_as('vrs_vstaff');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships where vendor_name like 'VRS-%'),
  array['VRS-R1', 'VRS-R4'], 'STF-03: a non-owner LSP staff role reads its LSP''s relationships with both shippers');
select makerkit.authenticate_as('vrs_s2o');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships where vendor_name like 'VRS-%'),
  array['VRS-R4'], 'STF-04: the second shipper''s owner reads only its own relationship');
select makerkit.authenticate_as('vrs_oo');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships where vendor_name like 'VRS-%'),
  array['VRS-R2'], 'STF-05: the other vendor''s owner reads only its own relationship, its vendor seat on the shipper adding nothing');
select makerkit.authenticate_as('vrs_pv');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships where vendor_name like 'VRS-%'),
  array['VRS-R3'], 'STF-06: a vendor on its personal account reads its own relationship');
select makerkit.authenticate_as('vrs_ho');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships where vendor_name like 'VRS-%'),
  array['VRS-R5'], 'STF-07: the owner of an LSP still typed shipper reads its relationship as the vendor');

-- ── OTH · anyone else ───────────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('vrs_xo');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships where vendor_name like 'VRS-%'),
  array['VRS-R5'], 'OTH-01: a shipper''s owner reads its own relationship and none of another shipper''s');
select makerkit.authenticate_as('vrs_out');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'OTH-02: a signed-in person with no seat reads none');

-- ── KND · guest seats ───────────────────────────────────────────────────────────────────────────────────
-- on the shipper
select makerkit.authenticate_as('vrs_cs');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'KND-01: a customer seat on the shipper reads none of its relationships');
select makerkit.authenticate_as('vrs_ss');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'KND-02: a subcontractor seat on the shipper reads none');
select makerkit.authenticate_as('vrs_ps');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'KND-03: a partner seat on the shipper reads none');
select makerkit.authenticate_as('vrs_vo');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships
            where shipper_account_id = makerkit.get_account_id_by_slug('vrsship') and vendor_name like 'VRS-%'),
  array['VRS-R1'], 'KND-04: a vendor seated on the shipper reads its own relationship with it, and not the shipper''s other vendors''');
select makerkit.authenticate_as('vrs_pv');
select is((select array_agg(vendor_name::text order by vendor_name::text) from public.vendor_relationships
            where shipper_account_id = makerkit.get_account_id_by_slug('vrsship') and vendor_name like 'VRS-%'),
  array['VRS-R3'], 'KND-05: so does a vendor on its personal account');
-- on the vendor LSP
select makerkit.authenticate_as('vrs_lc');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'KND-06: a customer seat on the vendor LSP reads none of the LSP''s relationships');
select makerkit.authenticate_as('vrs_lsam');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'KND-07: a shipper_* seat on the LSP is an outside party there and reads none');
select makerkit.authenticate_as('vrs_lv');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'KND-08: a vendor seat on the LSP reads none');
select makerkit.authenticate_as('vrs_ls');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'KND-09: a subcontractor seat on the LSP reads none');
select makerkit.authenticate_as('vrs_lp');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'KND-10: a partner seat on the LSP reads none');

-- ── HSO · an LSP still typed 'shipper' ──────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('vrs_hsam');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'HSO-01: a shipper_* seat on an LSP typed shipper reads none of that LSP''s relationships');

-- ── CON · the connections view and its function ─────────────────────────────────────────────────────────
select makerkit.authenticate_as('vrs_ssam');
select is((select count(*)::int from public.shipper_lsp_connections
            where shipper_id = makerkit.get_account_id_by_slug('vrsship') and connection_type = 'vendor'
              and relationship_id in (select id from public.vendor_relationships where vendor_name like 'VRS-%')), 3,
  'CON-01: through the connections view the shipper''s staff read its three vendor connections');
select is((select count(*)::int from public.get_shipper_lsp_connections(makerkit.get_account_id_by_slug('vrsship'))
            where connection_type = 'vendor'
              and relationship_id in (select id from public.vendor_relationships where vendor_name like 'VRS-%')), 3,
  'CON-02: and get_shipper_lsp_connections returns the same three');
select makerkit.authenticate_as('vrs_vstaff');
select is((select count(*)::int from public.shipper_lsp_connections
            where lsp_id = makerkit.get_account_id_by_slug('vrsvend') and connection_type = 'vendor'), 2,
  'CON-03: the vendor LSP''s staff read its two connections, one per shipper');
select makerkit.authenticate_as('vrs_vo');
select is((select count(*)::int from public.shipper_lsp_connections
            where shipper_id = makerkit.get_account_id_by_slug('vrsship') and connection_type = 'vendor'), 1,
  'CON-04: a vendor seated on the shipper sees only its own connection through the view');

-- ── WRT · the writes the app makes ──────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('vrs_ssam');
-- (R3, whose vendor is a personal account: on a relationship with an LSP company an UPDATE also runs
-- sync_vendor_to_lsp_vendors, whose insert into lsp_vendors the shipper's staff are refused before and after this change)
select is(public.vr563_touch('VRS-R3'), 1,
  'WRT-01: the shipper''s staff update a relationship');
select makerkit.authenticate_as('vrs_vo');
select is(public.vr563_touch('VRS-R1'), 1,
  'WRT-02: a vendor seated on the shipper updates its own relationship');
select is(public.vr563_touch('VRS-R2'), 0,
  'WRT-03: and changes no other vendor''s');
select makerkit.authenticate_as('vrs_cs');
select is(public.vr563_touch('VRS-%'), 0,
  'WRT-04: a customer seat on the shipper changes none');

-- ── INS · the shipper's own staff create a relationship; a guest seat and the vendor's staff do not ────────
-- (the vendor is a personal account, so no lsp_vendors sync runs: that sync's own refusal is #745's; and it is one the
-- staff can see, a fellow member's, because validate_vendor_relationship reads accounts as the caller)
select makerkit.authenticate_as('vrs_ssam');
select lives_ok(format($q$insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name) values (%L, %L, 'VRS-I1')$q$,
                       makerkit.get_account_id_by_slug('vrsship'), tests.get_supabase_uid('vrs_ps')),
  'INS-01: the shipper''s shipper_* staff create a vendor relationship');
select makerkit.authenticate_as('vrs_cs');
select throws_ok(format($q$insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name) values (%L, %L, 'VRS-I2')$q$,
                        makerkit.get_account_id_by_slug('vrsship'), tests.get_supabase_uid('vrs_cs')),
  '42501', null, 'INS-02: a customer seat on the shipper cannot');
select makerkit.authenticate_as('vrs_vstaff');
select throws_ok(format($q$insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name) values (%L, %L, 'VRS-I3')$q$,
                        makerkit.get_account_id_by_slug('vrsship'), tests.get_supabase_uid('vrs_vstaff')),
  '42501', null, 'INS-03: nor can the vendor company''s staff, who hold no seat on the shipper');
set local role postgres;
delete from public.vendor_relationships where vendor_name = 'VRS-I1';

-- ── SEAT · a personal vendor reads its relationship on the terms it had before ──────────────────────────
set local role postgres;
delete from public.accounts_memberships
 where user_id = tests.get_supabase_uid('vrs_pv') and account_id = makerkit.get_account_id_by_slug('vrsship');
select makerkit.authenticate_as('vrs_pv');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'SEAT-01: a vendor on its personal account whose seat on the shipper was removed no longer reads the relationship');
set local role postgres;
create policy vr_weak_personal on public.vendor_relationships for select to authenticated
  using (vendor_account_id = (select auth.uid()));
select makerkit.authenticate_as('vrs_pv');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 1,
  'SEAT-02: a personal-account clause without the seat reads it again (SEAT-01 fails)');
set local role postgres;
drop policy vr_weak_personal on public.vendor_relationships;
select makerkit.authenticate_as('vrs_pv');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'SEAT-03: dropping it puts SEAT-01''s answer back');
set local role postgres;
insert into public.accounts_memberships (user_id, account_id, account_role)
  values (tests.get_supabase_uid('vrs_pv'), tests.get_supabase_uid('vrs_pv'), 'owner');
select makerkit.authenticate_as('vrs_pv');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 1,
  'SEAT-04: with a membership row on its own personal account it reads the relationship, as it did before');

-- ── WEAK · each probe can fail ──────────────────────────────────────────────────────────────────────────
-- 1. The old vendor_view: any seat on the vendor account.
set local role postgres;
create policy vr_weak_vendor_view on public.vendor_relationships for select to authenticated
  using (vendor_account_id in (select am.account_id from public.accounts_memberships am where am.user_id = (select auth.uid())));
select makerkit.authenticate_as('vrs_lc');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 2,
  'WEAK-01: with the old vendor_view a customer seat on the LSP reads its relationships (KND-06 fails)');
select makerkit.authenticate_as('vrs_lsam');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 2,
  'WEAK-02: so does a shipper_* seat on it (KND-07)');
select makerkit.authenticate_as('vrs_lv');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 2,
  'WEAK-03: and a vendor seat on it (KND-08)');
select makerkit.authenticate_as('vrs_hsam');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 1,
  'WEAK-04: and a shipper_* seat on the LSP typed shipper (HSO-01)');
set local role postgres;
drop policy vr_weak_vendor_view on public.vendor_relationships;
select makerkit.authenticate_as('vrs_lc');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'WEAK-05: dropping it puts KND-06''s answer back');

-- 2. The old SELECT half of shipper_all: any seat on the shipper account.
set local role postgres;
create policy vr_weak_shipper_all on public.vendor_relationships for select to authenticated
  using (shipper_account_id in (select am.account_id from public.accounts_memberships am where am.user_id = (select auth.uid())));
select makerkit.authenticate_as('vrs_cs');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 3,
  'WEAK-06: with the old shipper_all a customer seat on the shipper reads its relationships (KND-01 fails)');
select makerkit.authenticate_as('vrs_vo');
select is((select count(*)::int from public.vendor_relationships
            where shipper_account_id = makerkit.get_account_id_by_slug('vrsship') and vendor_name like 'VRS-%'), 3,
  'WEAK-07: and a vendor seat reads the shipper''s other vendors'' (KND-04)');
select is((select count(*)::int from public.shipper_lsp_connections
            where shipper_id = makerkit.get_account_id_by_slug('vrsship') and connection_type = 'vendor'), 3,
  'WEAK-08: and their connections through the view (CON-04)');
set local role postgres;
drop policy vr_weak_shipper_all on public.vendor_relationships;
select makerkit.authenticate_as('vrs_cs');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'WEAK-09: dropping it puts KND-01''s answer back');

-- 3. A vendor clause on the guest role names alone, which counts a shipper_* seat on an LSP typed shipper. (Not
-- trz_outside_role_on_account: it reads public.accounts as the caller, whose accounts_read_via_relationships policy reads
-- vendor_relationships, so a policy here that calls it recurses; the migration header says why.)
set local role postgres;
create policy vr_weak_family on public.vendor_relationships for select to authenticated
  using (vendor_account_id in (select am.account_id from public.accounts_memberships am
                                where am.user_id = (select auth.uid())
                                  and am.account_role::text not in ('customer', 'vendor', 'partner', 'subcontractor')));
select makerkit.authenticate_as('vrs_hsam');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 1,
  'WEAK-10: with the role names alone the shipper_* seat on the LSP typed shipper reads its relationship (HSO-01 fails)');
set local role postgres;
drop policy vr_weak_family on public.vendor_relationships;
select makerkit.authenticate_as('vrs_hsam');
select is((select count(*)::int from public.vendor_relationships where vendor_name like 'VRS-%'), 0,
  'WEAK-11: dropping it puts HSO-01''s answer back');

select * from finish();
ROLLBACK;
