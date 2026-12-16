BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(25);

-- ============================================================
-- TRZ-315: debug functions must not ship.
--
-- PostgREST serves every function a role can execute at
-- /rest/v1/rpc/<name>, so a debug function is a debug route
-- even after the app route that called it is deleted.
--
-- THE DEFECT. public.debug_vendor_rate_card_access(uuid, uuid)
-- (20250111131000_add_vendor_access_debug_function.sql) was
-- SECURITY DEFINER and granted to authenticated. It took the user
-- id as an argument and never checked the caller, so any signed-in
-- user could read another tenant's rate card, shipper and vendor
-- names, and any user's memberships, with RLS bypassed.
-- public.debug_line_item_validations(uuid) was an unused debug
-- helper (SECURITY INVOKER, no leak).
--
-- 20261103120000_drop_debug_rpc_functions.sql drops both. This
-- file fails if either comes back, or if any other function in
-- public is named debug_*.
--
-- More were found by a repository-wide search:
-- public.debug_approval_request(uuid) and
-- public.debug_current_user_info() (SECURITY DEFINER, from
-- migrations_backup), public.create_sample_invoice_data(uuid)
-- (SECURITY DEFINER, no permission check, seeds into any account id)
-- public.seed_sample_exchange_rates(uuid) and
-- public.import_sample_rate_cards(uuid, integer).
-- 20261103120100_drop_remaining_debug_functions_and_restrict_sample_data.sql
-- drops the first two and revokes EXECUTE on the last three from
-- PUBLIC, anon and authenticated. This file fails if any of the five
-- exists with EXECUTE for anon or authenticated, or if any other
-- debug_*, create_sample_* or seed_sample_* function does, or any
-- import_sample_* function other than
-- import_sample_rate_cards_for_account (a permission-checked product
-- feature that this file leaves alone).
--
-- WHAT THESE ASSERTIONS PROVE, HONESTLY. On a database built from
-- supabase/migrations alone, debug_approval_request and
-- debug_current_user_info never existed (they live only in
-- migrations_backup), and create_sample_invoice_data and
-- seed_sample_exchange_rates are not granted to anon or authenticated by
-- any migration. So the assertions for the second migration pass for
-- that chain whether or not the migration ran. They are REGRESSION
-- GUARDS: they fail if a later migration, or a database that carries
-- the backup files, brings one of these back with EXECUTE for anon or
-- authenticated. PART 4 shows that the name-pattern assertions can fail
-- at all, by creating throwaway functions with the matching names and
-- checking that the same query finds them (a negative control).
--
-- The migration also revokes EXECUTE on
-- public.import_sample_rate_cards(uuid, integer) (no caller anywhere;
-- the vendor page button calls import_sample_rate_cards_for_account,
-- which this file does not touch) and caps its p_count. PART 3 checks
-- that authenticated cannot call it, that the cap refuses 0 and 101,
-- and that 1 and 100 are not refused BY THE CAP. They are not asserted
-- to succeed: on the applied migration chain the function's INSERT
-- names rate_cards.service_type_id, which does not exist, so a call
-- that gets past the cap fails with 42703. What those two assertions
-- prove is only that the cap does not reject everything.
-- ============================================================

-- Names of the debug and sample-data functions in public that the given
-- role can execute. has_function_privilege includes what a role inherits
-- from PUBLIC, so a function left at the default grant is caught as well
-- as one granted by name.
create function pg_temp.debug_function_offenders(p_role text) returns text
language sql as $$
  select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and (
      p.proname in (
        'debug_approval_request',
        'debug_current_user_info',
        'create_sample_invoice_data',
        'seed_sample_exchange_rates',
        'import_sample_rate_cards'
      )
      or p.proname like 'debug\_%'
      or p.proname like 'create\_sample\_%'
      or p.proname like 'seed\_sample\_%'
      or (
        p.proname like 'import\_sample\_%'
        and p.proname <> 'import_sample_rate_cards_for_account'
      )
    )
    and pg_catalog.has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

-- ============================================================
-- PART 1: STRUCTURAL
-- ============================================================

select ok(
  not exists (
    select 1 from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'debug_vendor_rate_card_access'
  ),
  'public.debug_vendor_rate_card_access does not exist in any signature'
);

select ok(
  not exists (
    select 1 from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'debug_line_item_validations'
  ),
  'public.debug_line_item_validations does not exist in any signature'
);

select is(
  (
    select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'debug\_%'
  ),
  '',
  'no function in public is named debug_*'
);

select ok(
  not exists (
    select 1 from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'debug_approval_request'
  ),
  'public.debug_approval_request does not exist in any signature'
);

select ok(
  not exists (
    select 1 from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'debug_current_user_info'
  ),
  'public.debug_current_user_info does not exist in any signature'
);

select is(
  pg_temp.debug_function_offenders('anon'),
  '',
  'no debug or sample-data function in public is executable by anon'
);

select is(
  pg_temp.debug_function_offenders('authenticated'),
  '',
  'no debug or sample-data function in public is executable by authenticated'
);

-- ============================================================
-- PART 2: BEHAVIOURAL
-- A signed-in user calling the old RPCs gets "function does not
-- exist" (42883), which PostgREST returns as a 404.
-- ============================================================

select tests.create_supabase_user('debug_rpc_caller', 'debug-rpc-caller@example.com');
-- The caller owns a team account (created as service_role with no authenticated user, so the
-- membership is not added twice). Its id is kept in a setting so it can be read after
-- authenticate_as without calling into the tests schema as a signed-in role.
set local role service_role;
select public.create_team_account('Debug RPC Team', tests.get_supabase_uid('debug_rpc_caller'));
set local role postgres;
select set_config(
  'app.debug_rpc_caller_account',
  (
    select a.id::text from public.accounts a
    where a.primary_owner_user_id = tests.get_supabase_uid('debug_rpc_caller')
      and a.is_personal_account = false
  ),
  true
);
select tests.authenticate_as('debug_rpc_caller');

select throws_ok(
  $$ select public.debug_vendor_rate_card_access(gen_random_uuid(), gen_random_uuid()) $$,
  '42883',
  null,
  'authenticated cannot call debug_vendor_rate_card_access(rate_card, user)'
);

select throws_ok(
  $$ select public.debug_vendor_rate_card_access(gen_random_uuid()) $$,
  '42883',
  null,
  'authenticated cannot call debug_vendor_rate_card_access(rate_card) with the default user'
);

select throws_ok(
  $$ select * from public.debug_line_item_validations(gen_random_uuid()) $$,
  '42883',
  null,
  'authenticated cannot call debug_line_item_validations'
);

select throws_ok(
  $$ select * from public.debug_approval_request(gen_random_uuid()) $$,
  '42883',
  null,
  'authenticated cannot call debug_approval_request'
);

select throws_ok(
  $$ select * from public.debug_current_user_info() $$,
  '42883',
  null,
  'authenticated cannot call debug_current_user_info'
);

-- The two kept functions still exist, so the refusal is a missing privilege (42501), not a
-- missing function.
select throws_ok(
  $$ select public.create_sample_invoice_data(gen_random_uuid()) $$,
  '42501',
  null,
  'authenticated cannot call create_sample_invoice_data'
);

select throws_ok(
  $$ select public.seed_sample_exchange_rates(gen_random_uuid()) $$,
  '42501',
  null,
  'authenticated cannot call seed_sample_exchange_rates'
);

-- ============================================================
-- PART 3: import_sample_rate_cards is not callable by authenticated, and is capped
-- The caller owns a team account, so the settings.manage check passes
-- and the p_count check is what answers. Authenticated no longer has
-- EXECUTE, so the cap is exercised as the owner role with the caller's
-- claims still set (auth.uid() reads the claims, not the role).
-- ============================================================

select ok(
  not pg_catalog.has_function_privilege('authenticated', 'public.import_sample_rate_cards(uuid, integer)'::regprocedure, 'EXECUTE'),
  'authenticated cannot execute import_sample_rate_cards'
);

select ok(
  not pg_catalog.has_function_privilege('anon', 'public.import_sample_rate_cards(uuid, integer)'::regprocedure, 'EXECUTE'),
  'anon cannot execute import_sample_rate_cards'
);

select throws_ok(
  $$ select public.import_sample_rate_cards(current_setting('app.debug_rpc_caller_account')::uuid, 1) $$,
  '42501',
  null,
  'authenticated calling import_sample_rate_cards is refused for lack of privilege'
);

set local role postgres;

select throws_ok(
  $$ select public.import_sample_rate_cards(current_setting('app.debug_rpc_caller_account')::uuid, 101) $$,
  'P0001',
  'You can import at most 100 sample rate cards at a time',
  'import_sample_rate_cards refuses a p_count above 100'
);

select throws_ok(
  $$ select public.import_sample_rate_cards(current_setting('app.debug_rpc_caller_account')::uuid, 0) $$,
  'P0001',
  'You can import at most 100 sample rate cards at a time',
  'import_sample_rate_cards refuses a p_count below 1'
);

-- A cap that refused everything would pass the two assertions above, so the allowed counts are
-- asserted as well: 1 and 100 must get past the cap. They cannot be asserted with lives_ok, because
-- on the applied migration chain the function's INSERT names rate_cards.service_type_id, a column
-- that does not exist (SQLSTATE 42703, a defect in the original body, unchanged here and a reason
-- the function has no caller). So the check is that the answer is not the cap's.
create function pg_temp.try_import(p_count int) returns text language plpgsql as $f$
begin
  perform public.import_sample_rate_cards(current_setting('app.debug_rpc_caller_account')::uuid, p_count);
  return 'ok';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end
$f$;
select ok(
  pg_temp.try_import(1) not like 'P0001 You can import at most%',
  'import_sample_rate_cards does not refuse a p_count of 1 at the cap'
);

select ok(
  pg_temp.try_import(100) not like 'P0001 You can import at most%',
  'import_sample_rate_cards does not refuse a p_count of 100 at the cap'
);

select tests.clear_authentication();

-- ============================================================
-- PART 4: NEGATIVE CONTROL
-- Throwaway functions with the forbidden name patterns, created inside
-- this transaction and rolled back with it. If the assertions above
-- were blind, these would not show up here either.
-- ============================================================

reset role;

create function public.debug_probe_tmp() returns int
language sql security definer as $$ select 1 $$;
create function public.create_sample_probe_tmp() returns int
language sql security definer as $$ select 1 $$;
create function public.seed_sample_probe_tmp() returns int
language sql security definer as $$ select 1 $$;

revoke all on function public.debug_probe_tmp() from public, anon, authenticated;
revoke all on function public.create_sample_probe_tmp() from public, anon, authenticated;
revoke all on function public.seed_sample_probe_tmp() from public, anon, authenticated;
grant execute on function public.debug_probe_tmp() to authenticated;
grant execute on function public.create_sample_probe_tmp() to authenticated;
grant execute on function public.seed_sample_probe_tmp() to authenticated;

select is(
  pg_temp.debug_function_offenders('authenticated'),
  'create_sample_probe_tmp, debug_probe_tmp, seed_sample_probe_tmp',
  'control: a debug_, create_sample_ and seed_sample_ function granted to authenticated IS found'
);

select is(
  pg_temp.debug_function_offenders('anon'),
  '',
  'control: the same functions are not reported for anon, which was never granted them'
);

grant execute on function public.debug_probe_tmp() to anon;

select is(
  pg_temp.debug_function_offenders('anon'),
  'debug_probe_tmp',
  'control: a debug_ function granted to anon IS found'
);

-- The structural assertion in PART 1 has its own inline query, not the helper's. Same shape here.
select is(
  (
    select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'debug\_%'
  ),
  'debug_probe_tmp',
  'control: the PART 1 query shape (debug_*) finds the planted function'
);


-- ============================================================
-- DONE
-- ============================================================

select * from finish();

ROLLBACK;
