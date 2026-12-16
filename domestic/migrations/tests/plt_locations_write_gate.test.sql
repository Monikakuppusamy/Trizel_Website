-- ============================================================================
-- dom143 · TRZ-098 · only a super admin writes public.locations directly · pgTAP
-- ============================================================================
-- public.locations is one list for the whole platform, with no account column. dom143 adds a restrictive gate per write
-- command, so a direct INSERT, UPDATE or DELETE needs public.is_super_admin(), and revokes TRUNCATE. An account's own staff
-- keep their one door, public.trz_upsert_domestic_airport (dom065), which checks reference_data.manage itself.
--
-- WHAT FAILS WITHOUT dom143. LW-01 (no gate policies), LW-02 and LW-03 (the INSERT is accepted), LW-04 and LW-05 (the UPDATE
-- and DELETE reach the row). The others pass either way: the super admin and the per-account door must keep working, and
-- LW-09 (no TRUNCATE) also holds on this harness without dom143, because the migrations never granted TRUNCATE; the revoke is
-- for a hosted project's default privileges. LW-01 also pins each gate's roles to {public}: probed 15 Nov 2026 by re-scoping
-- locations_write_gate_insert to authenticated inside the suite's transaction, which turns LW-01 red.
--
-- Runs before the demo seed; every fixture below is its own and is rolled back.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(12);

select tests.create_supabase_user('lw_owner',  'lw_owner@test.com');
select tests.create_supabase_user('lw_driver', 'lw_driver@test.com');
select tests.create_supabase_user('lw_mgmt',   'lw_mgmt@test.com');
select tests.create_supabase_user('lw_super',  'lw_super@test.com');
set local role postgres;

select public.create_team_account('LwTeam'::text, tests.get_supabase_uid('lw_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('lw_driver'), makerkit.get_account_id_by_slug('lwteam'), 'lsp_driver'),
  (tests.get_supabase_uid('lw_mgmt'),   makerkit.get_account_id_by_slug('lwteam'), 'lsp_management')
on conflict (user_id, account_id) do nothing;

-- One row to try to change and remove, written as the owner of the table.
insert into public.locations (location_code, description, location_type, city_name, country_id, is_active)
select 'LWTST', 'Gate fixture', 'PORT'::public.location_type, 'Fixture', id, true
  from public.countries where country_code = 'IN';

-- What a hosted Supabase project gives authenticated through default privileges. The migrations grant DELETE on this
-- table to service_role only (20250624120001), so without this line a signed-in DELETE is refused by the missing privilege
-- before any policy is read, and LW-05 and LW-12 would prove nothing about the gate. Rolled back with the rest of the file.
grant delete on public.locations to authenticated;

-- The super admin's aal2 session. is_super_admin() reads the session the token's session_id claim names (dom176), so the
-- id is fixed here and added to the claims after each makerkit.set_super_admin() below.
insert into auth.sessions (id, user_id, aal)
values ('d1430000-0000-4000-8000-000000000001', tests.get_supabase_uid('lw_super'), 'aal2');

-- ── 1 · the gate exists ──────────────────────────────────────────────────────────────────────
-- One gate per command, each TO public (roles = {public}), so it binds every role a request can arrive as, anon and
-- authenticated included. A gate scoped to one named role would leave the others ungated.
select is(
  (select array_agg(cmd || ' to ' || array_to_string(roles, ',') order by cmd) from pg_policies
    where schemaname = 'public' and tablename = 'locations' and permissive = 'RESTRICTIVE'
      and cmd in ('INSERT', 'UPDATE', 'DELETE')
      and coalesce(with_check, '') || coalesce(qual, '') like '%is_super_admin()%'),
  array['DELETE to public', 'INSERT to public', 'UPDATE to public'],
  'LW-01: public.locations carries a restrictive is_super_admin() gate for each of INSERT, UPDATE and DELETE, each TO public');

-- ── 2 · a seat on an account is not a platform administrator ─────────────────────────────────
select makerkit.authenticate_as('lw_owner');
select throws_ok($$
  insert into public.locations (location_code, description, location_type, city_name, country_id)
  select 'LWOWN', 'Added by an account owner', 'PORT'::public.location_type, 'Nowhere', id
    from public.countries where country_code = 'IN' $$,
  '42501', null,
  'LW-02: an account owner cannot add a location to the platform list');

select makerkit.authenticate_as('lw_driver');
select throws_ok($$
  insert into public.locations (location_code, description, location_type, city_name, country_id)
  select 'LWDRV', 'Added by a handset', 'PORT'::public.location_type, 'Nowhere', id
    from public.countries where country_code = 'IN' $$,
  '42501', null,
  'LW-03: nor can a driver');

select makerkit.authenticate_as('lw_owner');
update public.locations set description = 'Renamed by an account owner' where location_code = 'LWTST';
delete from public.locations where location_code = 'LWTST';
set local role postgres;
select is((select description from public.locations where location_code = 'LWTST'), 'Gate fixture',
  'LW-04: an account owner''s UPDATE reaches no row, so the description is unchanged');
select is((select count(*)::int from public.locations where location_code = 'LWTST'), 1,
  'LW-05: and the owner''s DELETE reaches no row either');

-- ── 3 · the super admin keeps the list ───────────────────────────────────────────────────────
select makerkit.authenticate_as('lw_super');
select makerkit.set_session_aal('aal2');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1430000-0000-4000-8000-000000000001'))::text, true);
select is((select public.is_super_admin()), true,
  'LW-06: the fixture super admin is recognised by is_super_admin()');
select lives_ok($$
  insert into public.locations (location_code, description, location_type, city_name, country_id)
  select 'LWSUP', 'Added by a super admin', 'PORT'::public.location_type, 'Nowhere', id
    from public.countries where country_code = 'IN' $$,
  'LW-07: a super admin adds a location');
update public.locations set description = 'Renamed by a super admin' where location_code = 'LWTST';
set local role postgres;
select is((select description from public.locations where location_code = 'LWTST'), 'Renamed by a super admin',
  'LW-08: and renames one');
select makerkit.authenticate_as('lw_super');
select makerkit.set_session_aal('aal2');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1430000-0000-4000-8000-000000000001'))::text, true);
delete from public.locations where location_code = 'LWSUP';
set local role postgres;
select is((select count(*)::int from public.locations where location_code = 'LWSUP'), 0,
  'LW-12: and removes one');

-- ── 4 · TRUNCATE, which row level security does not govern ───────────────────────────────────
select ok(not has_table_privilege('authenticated', 'public.locations', 'TRUNCATE')
          and not has_table_privilege('anon', 'public.locations', 'TRUNCATE'),
  'LW-09: neither authenticated nor anon holds TRUNCATE on public.locations');

-- ── 5 · the per-account door is unchanged ────────────────────────────────────────────────────
select makerkit.authenticate_as('lw_mgmt');
select lives_ok($$
  select public.trz_upsert_domestic_airport(makerkit.get_account_id_by_slug('lwteam'),
                                            'ZQX', 'Added through the admin door', 'Nowhere', 'Nowhere', true) $$,
  'LW-10: a seat holding reference_data.manage still maintains the airport list through trz_upsert_domestic_airport');
select makerkit.authenticate_as('lw_driver');
select throws_ok($$
  select public.trz_upsert_domestic_airport(makerkit.get_account_id_by_slug('lwteam'),
                                            'ZQY', 'Added by a handset', 'Nowhere', 'Nowhere', true) $$,
  '42501', null,
  'LW-11: and a driver is still refused there');

set local role postgres;
select * from finish();
ROLLBACK;
