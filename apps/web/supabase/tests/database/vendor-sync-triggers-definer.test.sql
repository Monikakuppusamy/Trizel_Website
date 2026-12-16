-- ============================================================================
-- The three vendor sync triggers run as their owner (20261127220000) · pgTAP
-- ============================================================================
-- THE CLAIMS.
--   SYN-01..03  sync_vendor_to_lsp_vendors, sync_lsp_vendor_relationships and handle_vendor_relationship_deactivation
--               are SECURITY DEFINER.
--   SYN-04..06  Each has search_path pinned to ''.
--   SYN-07..09  The shipper's own staff can update an active relationship whose vendor is an LSP account: the update
--               lands and sync_vendor_to_lsp_vendors writes the lsp_vendors mirror again (the setup's mirror row is
--               deleted first, so SYN-09 sees the shipper's write, not the setup's). Before 20261127220000 the mirror
--               write ran as the shipper, which has no write on lsp_vendors, and the whole update was refused.
--   SYN-10      A member of an unrelated account still reaches no row: the triggers widen nothing on the source table.
--               It asserts its own refusal, so it holds whether or not SYN-07 did.
--   SYN-11      Deactivating that relationship also succeeds for the shipper's staff. Nothing writes lsp_vendors on this
--               path (handle_vendor_relationship_deactivation keys on the owner's personal account), so it passes on
--               the base too: it guards against the change breaking deactivation, it does not test the fix.
--   SYN-12..15  THE WIDER PATH, INTENDED. sync_lsp_vendor_relationships and handle_vendor_relationship_deactivation key
--               on a vendor that is the LSP owner's PERSONAL account: they find the LSP that person owns and mirror the
--               shipper into its lsp_vendors as a customer it may serve. validate_vendor_relationship runs as the caller,
--               and a shipper cannot see the owner's LSP, so it leaves such a row on the personal account. Before
--               20261127220000 both functions then found no LSP for a shipper and did nothing, so the LSP's customer
--               list followed only the vendor's own edits. Now a shipper's edit and deactivation keep it in step the same
--               way. SYN-14 and SYN-15 fail without the migration.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(15);

select tests.create_supabase_user('syn_ship',  'syn_ship@test.com');   -- owner of the shipper
select tests.create_supabase_user('syn_lsp',   'syn_lsp@test.com');    -- owner of the LSP (the vendor)
select tests.create_supabase_user('syn_other', 'syn_other@test.com');  -- owner of an unrelated account
select tests.create_supabase_user('syn_solo',  'syn_solo@test.com');   -- a one-person vendor who also owns an LSP

set local role postgres;

select public.create_team_account('SynShip'::text,  tests.get_supabase_uid('syn_ship'));
select public.create_team_account('SynLsp'::text,   tests.get_supabase_uid('syn_lsp'));
select public.create_team_account('SynOther'::text, tests.get_supabase_uid('syn_other'));

update public.accounts set account_type = 'shipper' where slug in ('synship', 'synother');
update public.accounts set account_type = 'lsp'     where slug = 'synlsp';

insert into public.vendor_relationships (id, shipper_account_id, vendor_account_id, vendor_name, vendor_country_code, vendor_status)
values ('5e0c0000-0000-4000-8000-0000000000a1', makerkit.get_account_id_by_slug('synship'),
        makerkit.get_account_id_by_slug('synlsp'), 'Syn Freight', 'AU', 'active');

-- syn_solo is given a vendor seat on the shipper BEFORE owning an LSP, the usual way a one-person vendor starts. Adding
-- the seat creates the relationship, and with no LSP to point at it points at syn_solo's personal account. syn_solo then
-- sets up an LSP. The relationship stays on the personal account: validate_vendor_relationship runs as the caller, and the
-- shipper, which has no relationship with that LSP, cannot see it to redirect the row (SYN-12).
insert into public.accounts_memberships (account_id, user_id, account_role)
values (makerkit.get_account_id_by_slug('synship'), tests.get_supabase_uid('syn_solo'), 'vendor');
select public.create_team_account('SynSolo'::text, tests.get_supabase_uid('syn_solo'));
update public.accounts set account_type = 'lsp' where slug = 'synsolo';
delete from public.lsp_vendors
 where lsp_account_id = makerkit.get_account_id_by_slug('synsolo') and vendor_account_id = makerkit.get_account_id_by_slug('synship');

-- ── SYN-01..06 · how the three functions are declared ──
select ok((select prosecdef from pg_proc where oid = 'public.sync_vendor_to_lsp_vendors()'::regprocedure),
  'SYN-01: sync_vendor_to_lsp_vendors is SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid = 'public.sync_lsp_vendor_relationships()'::regprocedure),
  'SYN-02: sync_lsp_vendor_relationships is SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid = 'public.handle_vendor_relationship_deactivation()'::regprocedure),
  'SYN-03: handle_vendor_relationship_deactivation is SECURITY DEFINER');

select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = 'public.sync_vendor_to_lsp_vendors()'::regprocedure),
  'SYN-04: sync_vendor_to_lsp_vendors pins search_path to ''''');
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = 'public.sync_lsp_vendor_relationships()'::regprocedure),
  'SYN-05: sync_lsp_vendor_relationships pins search_path to ''''');
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = 'public.handle_vendor_relationship_deactivation()'::regprocedure),
  'SYN-06: handle_vendor_relationship_deactivation pins search_path to ''''');

-- ── SYN-07..09 · the shipper's staff update an active relationship to an LSP ──
-- The setup insert ran as postgres and wrote the mirror row; delete it, so SYN-09 can only pass on the shipper's own write.
delete from public.lsp_vendors where lsp_account_id = makerkit.get_account_id_by_slug('synlsp');
select makerkit.authenticate_as('syn_ship');
select lives_ok(
  $$ update public.vendor_relationships set vendor_name = 'Syn Freight Pty' where id = '5e0c0000-0000-4000-8000-0000000000a1' $$,
  'SYN-07: the shipper''s staff can update an active relationship whose vendor is an LSP');

set local role postgres;
select is((select vendor_name::text from public.vendor_relationships where id = '5e0c0000-0000-4000-8000-0000000000a1'),
  'Syn Freight Pty', 'SYN-08: and the update lands');
select ok(exists(select 1 from public.lsp_vendors where lsp_account_id = makerkit.get_account_id_by_slug('synlsp')),
  'SYN-09: the lsp_vendors mirror holds a row for the LSP');

-- ── SYN-10 · nothing widens on the source table ──
select makerkit.authenticate_as('syn_other');
update public.vendor_relationships set vendor_name = 'Taken' where id = '5e0c0000-0000-4000-8000-0000000000a1';
set local role postgres;
select isnt((select vendor_name::text from public.vendor_relationships where id = '5e0c0000-0000-4000-8000-0000000000a1'),
  'Taken', 'SYN-10: a member of an unrelated account reaches no row');

-- ── SYN-11 · deactivating ──
select makerkit.authenticate_as('syn_ship');
select lives_ok(
  $$ update public.vendor_relationships set vendor_status = 'inactive' where id = '5e0c0000-0000-4000-8000-0000000000a1' $$,
  'SYN-11: the shipper''s staff can deactivate the relationship');

-- ── SYN-12..15 · a vendor that is the LSP owner's personal account ──
select is((select count(*)::int from public.vendor_relationships
            where shipper_account_id = makerkit.get_account_id_by_slug('synship')
              and vendor_account_id = tests.get_supabase_uid('syn_solo')),
  1, 'SYN-12: the seat''s relationship points at syn_solo''s personal account (the path below)');

select makerkit.authenticate_as('syn_ship');
select lives_ok(
  $$ update public.vendor_relationships set vendor_name = 'Syn Solo Pty'
      where shipper_account_id = makerkit.get_account_id_by_slug('synship')
        and vendor_account_id = tests.get_supabase_uid('syn_solo') $$,
  'SYN-13: the shipper''s staff can edit it');

set local role postgres;
select ok(exists(select 1 from public.lsp_vendors
                  where lsp_account_id = makerkit.get_account_id_by_slug('synsolo')
                    and vendor_account_id = makerkit.get_account_id_by_slug('synship') and is_active),
  'SYN-14: the shipper''s edit mirrors the shipper into the owner''s LSP as an active customer');

select makerkit.authenticate_as('syn_ship');
update public.vendor_relationships set vendor_status = 'inactive'
 where shipper_account_id = makerkit.get_account_id_by_slug('synship') and vendor_account_id = tests.get_supabase_uid('syn_solo');
set local role postgres;
select is((select is_active from public.lsp_vendors
            where lsp_account_id = makerkit.get_account_id_by_slug('synsolo')
              and vendor_account_id = makerkit.get_account_id_by_slug('synship')),
  false, 'SYN-15: the shipper''s deactivation switches that mirror off');

select * from finish();
ROLLBACK;
