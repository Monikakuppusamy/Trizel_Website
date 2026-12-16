-- ============================================================================
-- dom176 · public.is_super_admin() uses the caller's own session and never returns null · pgTAP
-- ============================================================================
-- THE CLAIMS.
--   OWN   With the super-admin role claim, the answer is decided by the auth.sessions row the token's session_id claim
--         names, and by no other session of the user: that row at aal2 gives true, at aal1 false, whatever the user's
--         other sessions are and whichever of them is newest.
--   NUL   The answer is true or false, never NULL: a session_id naming no row, a user with no session at all, a
--         session_id that belongs to another user, a token without session_id, and a session_id that is not a uuid all
--         give false, without an error. Without the role claim the answer is false even at aal2.
--   CALL  The callers read the definite false as a refusal: create_account_for_business refuses at its super-admin
--         gate, and is_blog_editor (`is_super_admin() or exists (...)`) is false rather than NULL. A super admin in an
--         aal2 session still passes the gate.
--   EXP   The caller's own aal2 session counts only until its expiry: with not_after in the past the answer is false, with
--         not_after in the future it is true (a session with no not_after is the OWN case above).
--   FN    The signature, SECURITY DEFINER, the pinned search_path, STABLE, and the EXECUTE grants.
--
-- The session_id claim is added to request.jwt.claims after makerkit.set_super_admin(), which rebuilds the claims
-- without it. Supabase Auth writes session_id into every access token; it is auth.sessions.id.
--
-- EVIDENCE THAT THE SUITE CAN GO RED. Measured on a clean-room database, 15 Nov 2026, each run on a copy of the database
-- built from this tree:
--   the previous definition restored (20251207002214, lines 8 to 32,     13 of 22 red: OWN-01, OWN-03, NUL-01 to NUL-06,
--   which is the rollback the migration header describes)                CALL-01, CALL-03, CALL-04, EXP-01, FN-03
--                                                                        (NUL-04, NUL-06 and CALL-04 read NULL there)
--   dom176 with its not_after condition removed                          EXP-01
-- With dom176 as written, 22 of 22 pass. OWN-02, OWN-04, NUL-07, CALL-02, CALL-05, EXP-02, FN-01, FN-02 and FN-04 pin that
-- ordinary use and the grants keep working, and pass in every run.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(22);

select tests.create_supabase_user('sa_admin',  'sa_admin@test.com');   -- super admin with two sessions
select tests.create_supabase_user('sa_nosess', 'sa_nosess@test.com');  -- super-admin claim, no session row at all
select tests.create_supabase_user('sa_other',  'sa_other@test.com');   -- another user, with an aal2 session
select tests.create_supabase_user('sa_plain',  'sa_plain@test.com');   -- no role claim, aal2 session
select tests.create_supabase_user('sa_exp',    'sa_exp@test.com');     -- super admin with an expired and a current session
set local role postgres;

-- sa_admin: an older aal1 session and a newer aal2 one. sa_other and sa_plain: one aal2 session each.
insert into auth.sessions (id, user_id, aal, created_at) values
  ('d1760000-0000-4000-8000-000000000001', tests.get_supabase_uid('sa_admin'), 'aal1', now() - interval '1 hour'),
  ('d1760000-0000-4000-8000-000000000002', tests.get_supabase_uid('sa_admin'), 'aal2', now()),
  ('d1760000-0000-4000-8000-000000000003', tests.get_supabase_uid('sa_other'), 'aal2', now()),
  ('d1760000-0000-4000-8000-000000000004', tests.get_supabase_uid('sa_plain'), 'aal2', now());

-- sa_exp: two aal2 sessions, one past its not_after and one before it. A user of its own, so the OWN cases above, which
-- order sa_admin's sessions by age, are not affected.
insert into auth.sessions (id, user_id, aal, created_at, not_after) values
  ('d1760000-0000-4000-8000-000000000005', tests.get_supabase_uid('sa_exp'), 'aal2', now() - interval '2 days', now() - interval '1 minute'),
  ('d1760000-0000-4000-8000-000000000006', tests.get_supabase_uid('sa_exp'), 'aal2', now() - interval '1 day',  now() + interval '1 hour');

-- ── OWN · the caller's own session decides (the aal2 session is the NEWEST here) ─────────────────
select makerkit.authenticate_as('sa_admin');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000001'))::text, true);
select is((select public.is_super_admin()), false,
  'OWN-01: a super admin''s own aal1 session is not recognised while a newer session of the same user is at aal2');

select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000002'))::text, true);
select is((select public.is_super_admin()), true,
  'OWN-02: the same user in the aal2 session is recognised');

-- ── NUL · false, never NULL ─────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-0000000000ff'))::text, true);
select is((select public.is_super_admin()), false,
  'NUL-01: a session_id that names no session row gives false');

select makerkit.authenticate_as('sa_admin');
select makerkit.set_super_admin();
select is((select public.is_super_admin()), false,
  'NUL-02: a token with no session_id claim gives false');

select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'not-a-uuid'))::text, true);
select is((select public.is_super_admin()), false,
  'NUL-03: a session_id that is not a uuid gives false, without an error');

select makerkit.authenticate_as('sa_nosess');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-0000000000fe'))::text, true);
select is((select public.is_super_admin()), false,
  'NUL-04: the role claim for a user with no session row at all gives false');
select ok((select public.is_super_admin()) is not null,
  'NUL-05: and that answer is not NULL');

select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000003'))::text, true);
select is((select public.is_super_admin()), false,
  'NUL-06: a session_id that belongs to another user''s aal2 session gives false');

select makerkit.authenticate_as('sa_plain');
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000004'))::text, true);
select is((select public.is_super_admin()), false,
  'NUL-07: a user without the role claim, in their own aal2 session, gives false');

-- ── CALL · the callers refuse on the definite false ─────────────────────────────────────────────
-- An invalid account type is passed on purpose: past the super-admin gate the function refuses it with a different
-- message, so which message comes back says whether the gate refused, and nothing is written either way.
select makerkit.authenticate_as('sa_admin');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000001'))::text, true);
select throws_ok(
  $$ select public.create_account_for_business('Dom176 probe', 'not-a-type', 'dom176@test.com', 'Probe') $$,
  'P0001', 'Only superadmin can create accounts for businesses',
  'CALL-01: create_account_for_business refuses a super admin''s aal1 session while another session of the same user is at aal2');

select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000002'))::text, true);
select throws_ok(
  $$ select public.create_account_for_business('Dom176 probe', 'not-a-type', 'dom176@test.com', 'Probe') $$,
  'P0001', 'Invalid account type. Must be either "lsp" or "shipper"',
  'CALL-02: a super admin in an aal2 session passes the gate and reaches the next check');

select makerkit.authenticate_as('sa_nosess');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-0000000000fe'))::text, true);
select throws_ok(
  $$ select public.create_account_for_business('Dom176 probe', 'not-a-type', 'dom176@test.com', 'Probe') $$,
  'P0001', 'Only superadmin can create accounts for businesses',
  'CALL-03: create_account_for_business refuses at its super-admin gate a role claim with no session row');
select is((select public.is_blog_editor()), false,
  'CALL-04: is_blog_editor is false, not NULL, for that caller');

-- ── OWN, the other order: the aal2 session is now the OLDER one and the aal1 session the newest ───
set local role postgres;
update auth.sessions set created_at = now() - interval '2 hours' where id = 'd1760000-0000-4000-8000-000000000002';
update auth.sessions set created_at = now()                      where id = 'd1760000-0000-4000-8000-000000000001';
select makerkit.authenticate_as('sa_admin');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000002'))::text, true);
select is((select public.is_super_admin()), true,
  'OWN-03: the aal2 session is recognised when a newer session of the same user is at aal1');
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000001'))::text, true);
select is((select public.is_super_admin()), false,
  'OWN-04: and the aal1 session is not');

-- ── EXP · the session's expiry ──────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('sa_exp');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000005'))::text, true);
select is((select public.is_super_admin()), false,
  'EXP-01: the caller''s own aal2 session past its not_after gives false');
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1760000-0000-4000-8000-000000000006'))::text, true);
select is((select public.is_super_admin()), true,
  'EXP-02: the caller''s own aal2 session before its not_after gives true');

set local role postgres;
select is((select count(*)::int from public.accounts where name = 'Dom176 probe'), 0,
  'CALL-05: no probe account was written');

-- ── FN · the definition ─────────────────────────────────────────────────────────────────────────
select is((select p.prorettype = 'boolean'::regtype and p.prosecdef and p.proconfig = array['search_path=""']
             from pg_proc p where p.oid = 'public.is_super_admin()'::regprocedure),
  true, 'FN-01: is_super_admin() returns boolean, is SECURITY DEFINER, and pins search_path to ''''');
select ok(has_function_privilege('authenticated', 'public.is_super_admin()', 'EXECUTE')
          and has_function_privilege('service_role', 'public.is_super_admin()', 'EXECUTE'),
  'FN-02: authenticated and service_role still hold EXECUTE on it');
select is((select p.provolatile::text from pg_proc p where p.oid = 'public.is_super_admin()'::regprocedure), 's',
  'FN-03: it is declared STABLE');
select ok(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                       where p.oid = 'public.is_super_admin()'::regprocedure
                         and a.privilege_type = 'EXECUTE' and a.grantee = 0),
  'FN-04: PUBLIC holds no EXECUTE on it');

select * from finish();
ROLLBACK;
