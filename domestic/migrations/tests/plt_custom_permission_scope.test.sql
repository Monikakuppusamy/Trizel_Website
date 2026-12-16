-- ============================================================================
-- dom180 · public.has_custom_permission answers for the signed-in caller only, and only for an active custom role · pgTAP
-- ============================================================================
-- THE CLAIMS.
--   ACT   A seat whose account_role names an ACTIVE custom role of the account, carrying the permission, answers true for
--         itself. The same role with is_active false, with is_active NULL, or without the permission answers false, as
--         does a seat on a system role only, a seat naming a role that belongs to another account, and a user with no seat.
--   SCP   A signed-in caller (auth.uid() is not null) is answered only about themself: any other p_user_id, a NULL one
--         and a user who has the active role all answer false. The anon request role answers false, with or without a
--         user, and anon holds no EXECUTE on the function.
--   NOJ   A call with no signed-in user (the table owner, which is what a migration or a scheduled job runs as) and a call
--         as service_role are answered as before, for whichever user is asked about, with the active-only rule applied.
--   NUL   The answer is never NULL: no seat, an unknown account, a NULL user, a NULL account and a NULL permission all
--         answer false.
--   HAS   public.has_permission, which calls it as its last step, still answers true from a system role and true for a
--         custom role the caller holds and has switched on, and false for a custom role that is off or not the caller's.
--   GRT   One function of that name, SECURITY DEFINER, STABLE, search_path pinned, returning boolean. authenticated and
--         service_role hold EXECUTE, PUBLIC and anon do not.
--
-- HOW THE SEATS ARE BUILT. A seat's account_role is a foreign key to public.roles(name), so a seat can only carry a custom
-- role whose name is also a row in public.roles. The test therefore adds five probe system roles (no role_permissions)
-- and then writes custom roles of the same names with owner-level inserts inside this transaction. That is deliberate:
-- the dom179 triggers on the custom role tables are scoped to current_user in ('authenticated', 'anon') and so do not bind
-- the owner, and the catalogue trigger on public.roles only looks at a role being added, which here happens first. A
-- signed-in caller could not write these rows. Nothing is committed: the suite rolls back.
--
-- The request role is set the way PostgREST sets it, as request.jwt.claims and request.jwt.claim.role together: the clean
-- room's auth.role() reads the second, a hosted project's reads both.
--
-- EVIDENCE THAT THE SUITE CAN GO RED. Measured on clean-room databases, 16 Nov 2026:
--   built without dom180                                         11 of 33 red: ACT-03, ACT-04, SCP-01, SCP-02, SCP-05,
--                                                                SCP-06, NOJ-02, NOJ-04, HAS-03, HAS-04, GRT-02
-- With dom180 applied (33 of 33 green), each rule removed on its own in a rolled-back transaction:
--   the active-only rule (no is_active condition)                ACT-03, ACT-04, NOJ-02, NOJ-04, HAS-03
--   NULL counted as on (is_active is not false)                  ACT-04, NOJ-04
--   the signed-in caller scope                                   SCP-01, SCP-02, HAS-04
--   the anon request role answer                                 SCP-05, SCP-06
--   STABLE (made VOLATILE again)                                 GRT-02
-- The remaining assertions pin what must not change (a seat on a system role, another account's role, a missing seat, NULL
-- arguments, the owner and service_role paths, has_permission from a system role) and pass in every run.
--
-- ask() returns the answer as text ('true', 'false', 'NULL'), 'denied' for a missing EXECUTE privilege, or 'error:<SQLSTATE>'.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(33);

select tests.create_supabase_user('cp_owner', 'cp_owner@test.com');   -- primary owner of CpLsp
select tests.create_supabase_user('cp_act',   'cp_act@test.com');     -- seat on CpLsp: cp_role_on, an active custom role carrying invoices.view
select tests.create_supabase_user('cp_off',   'cp_off@test.com');     -- seat on CpLsp: cp_role_off, is_active false, carrying invoices.view
select tests.create_supabase_user('cp_null',  'cp_null@test.com');    -- seat on CpLsp: cp_role_null, is_active NULL, carrying invoices.view
select tests.create_supabase_user('cp_plain', 'cp_plain@test.com');   -- seat on CpLsp: cp_role_plain, active, carrying no permission
select tests.create_supabase_user('cp_sys',   'cp_sys@test.com');     -- seat on CpLsp: lsp_viewer, a system role only
select tests.create_supabase_user('cp_away',  'cp_away@test.com');    -- seat on CpLsp: cp_role_away, a role that only CpOther defines
select tests.create_supabase_user('cp_none',  'cp_none@test.com');    -- no seat anywhere
select tests.create_supabase_user('cp_oown',  'cp_oown@test.com');    -- primary owner of CpOther
set local role postgres;

select public.create_team_account('CpLsp'::text,   tests.get_supabase_uid('cp_owner'));
select public.create_team_account('CpOther'::text, tests.get_supabase_uid('cp_oown'));
update public.accounts set account_type = 'lsp' where slug in ('cplsp', 'cpother');

-- Probe system roles first, then the custom roles of the same names (owner-level inserts, see the header).
insert into public.roles (name, hierarchy_level) values
  ('cp_role_on', 971), ('cp_role_off', 972), ('cp_role_null', 973), ('cp_role_plain', 974), ('cp_role_away', 975);

insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values
  (makerkit.get_account_id_by_slug('cplsp'),   'cp_role_on',    'On',    'fixture', true),
  (makerkit.get_account_id_by_slug('cplsp'),   'cp_role_off',   'Off',   'fixture', false),
  (makerkit.get_account_id_by_slug('cplsp'),   'cp_role_null',  'Null',  'fixture', null),
  (makerkit.get_account_id_by_slug('cplsp'),   'cp_role_plain', 'Plain', 'fixture', true),
  (makerkit.get_account_id_by_slug('cpother'), 'cp_role_away',  'Away',   'fixture', true);
insert into public.account_role_permissions (account_id, role_name, permission) values
  (makerkit.get_account_id_by_slug('cplsp'),   'cp_role_on',   'invoices.view'),
  (makerkit.get_account_id_by_slug('cplsp'),   'cp_role_off',  'invoices.view'),
  (makerkit.get_account_id_by_slug('cplsp'),   'cp_role_null', 'invoices.view'),
  (makerkit.get_account_id_by_slug('cpother'), 'cp_role_away', 'invoices.view');

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('cp_act'),   makerkit.get_account_id_by_slug('cplsp'), 'cp_role_on'),
  (tests.get_supabase_uid('cp_off'),   makerkit.get_account_id_by_slug('cplsp'), 'cp_role_off'),
  (tests.get_supabase_uid('cp_null'),  makerkit.get_account_id_by_slug('cplsp'), 'cp_role_null'),
  (tests.get_supabase_uid('cp_plain'), makerkit.get_account_id_by_slug('cplsp'), 'cp_role_plain'),
  (tests.get_supabase_uid('cp_sys'),   makerkit.get_account_id_by_slug('cplsp'), 'lsp_viewer'),
  (tests.get_supabase_uid('cp_away'),  makerkit.get_account_id_by_slug('cplsp'), 'cp_role_away')
on conflict (user_id, account_id) do nothing;

/**
 * One call of public.has_custom_permission (or another function of the same three arguments), as one session.
 *   p_as    a seat name (signed in as it), 'postgres' (no signed-in user), 'service_role' or 'anon' (that role, no user)
 *   p_role  when not null, the request role claim to carry (request.jwt.claim.role) whatever p_as is
 */
create function pg_temp.ask(p_as text, p_user uuid, p_account uuid, p_permission text,
                            p_fn text default 'has_custom_permission', p_role text default null)
returns text language plpgsql as $$
declare v_out text;
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  if p_as = 'anon' then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('request.jwt.claim.role', 'anon', true);
    execute 'set local role anon';
  elsif p_as = 'service_role' then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    perform set_config('request.jwt.claim.role', 'service_role', true);
    execute 'set local role service_role';
  elsif p_as <> 'postgres' then
    perform makerkit.authenticate_as(p_as);
  end if;
  if p_role is not null then
    perform set_config('request.jwt.claim.role', p_role, true);
  end if;
  begin
    execute format('select coalesce(public.%I(%L, %L, %L)::text, ''NULL'')', p_fn, p_user, p_account, p_permission) into v_out;
  exception when others then
    v_out := case when sqlstate = '42501' then 'denied' else 'error:' || sqlstate end;
  end;
  execute 'set local role postgres';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  return v_out;
end $$;

create function pg_temp.uid(p_seat text) returns uuid language sql as $$ select tests.get_supabase_uid(p_seat) $$;
create function pg_temp.acct(p_slug text) returns uuid language sql as $$ select makerkit.get_account_id_by_slug(p_slug) $$;

-- ── ACT · an active custom role carrying the permission ─────────────────────────────────────────
select is(pg_temp.ask('cp_act', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view'), 'true',
  'ACT-01: a seat on an active custom role that carries the permission answers true for itself');
select is(pg_temp.ask('cp_act', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.process'), 'false',
  'ACT-02: a permission the role does not carry answers false');
select is(pg_temp.ask('cp_off', pg_temp.uid('cp_off'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'ACT-03: a role with is_active false answers false, though a permission row for it exists');
select is(pg_temp.ask('cp_null', pg_temp.uid('cp_null'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'ACT-04: a role with is_active NULL answers false');
select is(pg_temp.ask('cp_plain', pg_temp.uid('cp_plain'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'ACT-05: an active role that carries no permission answers false');
select is(pg_temp.ask('cp_sys', pg_temp.uid('cp_sys'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'ACT-06: a seat on a system role only has no custom role to answer from');
select is(pg_temp.ask('cp_away', pg_temp.uid('cp_away'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'ACT-07: a seat naming a role that only another account defines answers false on this account');
select is(pg_temp.ask('cp_none', pg_temp.uid('cp_none'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'ACT-08: a user with no seat answers false for itself');

-- ── SCP · a signed-in caller is answered only about themself ────────────────────────────────────
select is(pg_temp.ask('cp_none', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'SCP-01: a signed-in caller asking about a user who holds the active role gets false');
select is(pg_temp.ask('cp_owner', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'SCP-02: so does the account owner');
select is(pg_temp.ask('cp_act', pg_temp.uid('cp_owner'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'SCP-03: and the holder of the role asking about someone else');
select is(pg_temp.ask('cp_act', null, pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'SCP-04: a signed-in caller asking about a NULL user gets false, not NULL');
select is(pg_temp.ask('postgres', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view', p_role => 'anon'), 'false',
  'SCP-05: the anon request role answers false for a user who holds the active role');
select is(pg_temp.ask('cp_act', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view', p_role => 'anon'), 'false',
  'SCP-06: and false even when a user is signed in and asks about themself');
select is(pg_temp.ask('anon', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view'), 'denied',
  'SCP-07: the anon database role cannot execute the function at all');

-- ── NOJ · no signed-in user, and service_role ──────────────────────────────────────────────────
select is(pg_temp.ask('postgres', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view'), 'true',
  'NOJ-01: with no signed-in user, an answer about another user who holds the active role is true, as before');
select is(pg_temp.ask('postgres', pg_temp.uid('cp_off'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'NOJ-02: with no signed-in user, a role that is off still answers false');
select is(pg_temp.ask('service_role', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view'), 'true',
  'NOJ-03: service_role is answered as before, true for a user who holds the active role');
select is(pg_temp.ask('service_role', pg_temp.uid('cp_null'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'NOJ-04: service_role gets false for a role whose is_active is NULL');

-- ── NUL · never NULL ───────────────────────────────────────────────────────────────────────
select is(pg_temp.ask('postgres', pg_temp.uid('cp_none'), pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'NUL-01: a user with no membership answers false, not NULL');
select is(pg_temp.ask('postgres', pg_temp.uid('cp_act'), gen_random_uuid(), 'invoices.view'), 'false',
  'NUL-02: an unknown account answers false');
select is(pg_temp.ask('postgres', null, pg_temp.acct('cplsp'), 'invoices.view'), 'false',
  'NUL-03: a NULL user with no signed-in user answers false');
select is(pg_temp.ask('postgres', pg_temp.uid('cp_act'), null, 'invoices.view'), 'false',
  'NUL-04: a NULL account answers false');
select is(pg_temp.ask('postgres', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), null), 'false',
  'NUL-05: a NULL permission answers false');
select is(pg_temp.ask('cp_act', pg_temp.uid('cp_act'), gen_random_uuid(), 'invoices.view'), 'false',
  'NUL-06: a signed-in caller asking about an unknown account answers false');

-- ── HAS · public.has_permission, which calls it last ───────────────────────────────────────────
select is(pg_temp.ask('cp_owner', pg_temp.uid('cp_owner'), pg_temp.acct('cplsp'), 'roles.manage', 'has_permission'), 'true',
  'HAS-01: has_permission still answers true from a system role''s permissions (the owner holds roles.manage)');
select is(pg_temp.ask('cp_act', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view', 'has_permission'), 'true',
  'HAS-02: has_permission answers true for a custom role that is on and carries the permission');
select is(pg_temp.ask('cp_off', pg_temp.uid('cp_off'), pg_temp.acct('cplsp'), 'invoices.view', 'has_permission'), 'false',
  'HAS-03: and false once the custom role is off');
select is(pg_temp.ask('cp_none', pg_temp.uid('cp_act'), pg_temp.acct('cplsp'), 'invoices.view', 'has_permission'), 'false',
  'HAS-04: has_permission asked by a signed-in caller about someone else''s custom role is false');

-- ── GRT · shape and grants ─────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'has_custom_permission'),
  1, 'GRT-01: there is one function named has_custom_permission');
select is((select count(*)::int from pg_proc p
            where p.oid = to_regprocedure('public.has_custom_permission(uuid, uuid, public.app_permissions)')
              and p.prosecdef and p.provolatile = 's' and p.prorettype = 'boolean'::regtype
              and p.proconfig @> array['search_path=""']),
  1, 'GRT-02: it is SECURITY DEFINER, STABLE, returns boolean and pins search_path to the empty string');
select is((select count(*)::int from pg_proc p
            where p.oid = to_regprocedure('public.has_custom_permission(uuid, uuid, public.app_permissions)')
              and has_function_privilege('authenticated', p.oid, 'execute')
              and has_function_privilege('service_role', p.oid, 'execute')),
  1, 'GRT-03: authenticated and service_role hold EXECUTE');
select is((select count(*)::int from pg_proc p
            where p.oid = to_regprocedure('public.has_custom_permission(uuid, uuid, public.app_permissions)')
              and not has_function_privilege('anon', p.oid, 'execute')
              and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                               where a.privilege_type = 'EXECUTE' and a.grantee = 0)),
  1, 'GRT-04: anon holds no EXECUTE and PUBLIC holds none');

select * from finish();
ROLLBACK;
