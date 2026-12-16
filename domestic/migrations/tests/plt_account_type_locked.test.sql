-- ============================================================================
-- dom174 · TRZ-318 · an account's type is set when the account is made · pgTAP
-- ============================================================================
-- THE CLAIM. No signed-in seat can change public.accounts.account_type, whatever it holds: not an outside role holding
-- settings.manage (vendor), not an inside one (lsp_account_manager), not the primary owner. Every other column the
-- accounts_self_update policy admits is still writable, an UPDATE that leaves the type as it is still passes, and the
-- paths that legitimately set it still do: service_role (the application's admin client) and a super admin session.
-- And public.roles cannot hold a hierarchy_level of 1000 or more, the premise of dom141's 1000 offset.
--
-- WHY IT MATTERS. account_type decides which roles stand outside an account (dom135 trz_outside_party_grant_refused, dom141
-- trz_outside_role_on_account). Before dom174 the vendor seat below could retype the LSP's account 'shipper' and so turn
-- every shipper_* seat on it from outside to inside (finding S2-2 of the PR 418 database review).
--
-- WHAT FAILS WITHOUT dom174. Measured with the trigger and the CHECK dropped in a rolled-back transaction: ACT-01 to ACT-04
-- (each UPDATE was admitted), CHK-01 (the probe role is admitted) and so CHK-02 (it is then in the catalogue), and FN-01.
-- ACT-05 to ACT-11 hold before and after: they are the "still works" half. FN-02 reads the function alone. On a tree
-- without dom174 at all the suite stops at FN-02, whose function does not exist.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(15);

select tests.create_supabase_user('at_owner', 'at_owner@test.com');   -- primary owner, LSP account
select tests.create_supabase_user('at_ven',   'at_ven@test.com');     -- vendor (10): outside, holds settings.manage
select tests.create_supabase_user('at_lam',   'at_lam@test.com');     -- lsp_account_manager (11): inside, holds settings.manage
set local role postgres;

select public.create_team_account('AtLsp'::text, tests.get_supabase_uid('at_owner'));
update public.accounts set account_type = 'lsp' where slug = 'atlsp';
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('at_ven'), makerkit.get_account_id_by_slug('atlsp'), 'vendor'),
  (tests.get_supabase_uid('at_lam'), makerkit.get_account_id_by_slug('atlsp'), 'lsp_account_manager')
on conflict (user_id, account_id) do nothing;

-- ── a signed-in seat cannot change it ────────────────────────────────────────────────────────────
select makerkit.authenticate_as('at_ven');
select throws_ok($$ update public.accounts set account_type = 'shipper' where slug = 'atlsp' $$,
  '42501', 'The account type cannot be changed from a signed-in session. It is set when the account is created, and only the platform administration changes it.',
  'ACT-01: a vendor seat holding settings.manage cannot retype the LSP''s account shipper');

select makerkit.authenticate_as('at_lam');
select throws_ok($$ update public.accounts set account_type = 'shipper' where slug = 'atlsp' $$,
  '42501', 'The account type cannot be changed from a signed-in session. It is set when the account is created, and only the platform administration changes it.',
  'ACT-02: nor an inside seat holding settings.manage');

select makerkit.authenticate_as('at_owner');
select throws_ok($$ update public.accounts set account_type = 'shipper' where slug = 'atlsp' $$,
  '42501', 'The account type cannot be changed from a signed-in session. It is set when the account is created, and only the platform administration changes it.',
  'ACT-03: nor the primary owner');

set local role postgres;
select is((select account_type from public.accounts where slug = 'atlsp'), 'lsp',
  'ACT-04: the account is still typed lsp');

-- ── what still works ─────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('at_lam');
select lives_ok($$ update public.accounts set settings = coalesce(settings, '{}'::jsonb) || '{"dom174_probe": 1}'::jsonb
                    where slug = 'atlsp' $$,
  'ACT-05: the settings.manage seat still writes the columns accounts_self_update admits it to');
select lives_ok($$ update public.accounts set account_type = 'lsp' where slug = 'atlsp' $$,
  'ACT-06: and an UPDATE that names account_type without changing it (a whole-row save) is not refused');
set local role postgres;
select is((select settings->>'dom174_probe' from public.accounts where slug = 'atlsp'), '1',
  'ACT-07: the settings write landed');

set local role service_role;
select lives_ok($$ update public.accounts set account_type = 'shipper' where slug = 'atlsp' $$,
  'ACT-08: service_role, the application''s admin client, still changes the type');
set local role postgres;
select is((select account_type from public.accounts where slug = 'atlsp'), 'shipper',
  'ACT-09: and the change is written');

-- A super admin is the super-admin claim AND an aal2 auth.sessions row named by the token's own session_id claim (dom176;
-- charge-codes-write-rls.test.sql documents the fixture). The primary owner's session is used so that
-- accounts_self_update admits the row; the trigger is what this asks about.
insert into auth.sessions (id, user_id, aal) values ('d1740000-0000-4000-8000-000000000001', tests.get_supabase_uid('at_owner'), 'aal2');
select makerkit.authenticate_as('at_owner');
select makerkit.set_session_aal('aal2');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'd1740000-0000-4000-8000-000000000001'))::text, true);
select lives_ok($$ update public.accounts set account_type = 'lsp' where slug = 'atlsp' $$,
  'ACT-10: a super admin session still changes the type');
set local role postgres;
select is((select account_type from public.accounts where slug = 'atlsp'), 'lsp',
  'ACT-11: and the change is written');

-- ── the roles catalogue stays below dom141's offset ──────────────────────────────────────────────
select throws_ok($$ insert into public.roles (name, hierarchy_level) values ('dom174_probe_role', 1000) $$,
  '23514', null,
  'CHK-01: public.roles refuses a hierarchy_level of 1000, which would rank an inside role with the outside ones');
select is((select max(hierarchy_level) < 1000 from public.roles), true,
  'CHK-02: every role in the catalogue is below it');

-- ── the function and the trigger ────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_trigger t join pg_proc p on p.oid = t.tgfoid
            where t.tgrelid = 'public.accounts'::regclass and t.tgname = 'trz_protect_account_type_trg'
              and t.tgenabled = 'O' and p.proname = 'trz_protect_account_type'
              and (t.tgtype & 2) = 2      -- BEFORE
              and (t.tgtype & 16) = 16    -- UPDATE
              and (t.tgtype & 1) = 1),    -- FOR EACH ROW
  1, 'FN-01: the trigger is in place: BEFORE UPDATE, FOR EACH ROW, enabled, on public.accounts');
select is((select (not p.prosecdef and p.proconfig @> array['search_path=""']
                   and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                    where a.privilege_type = 'EXECUTE'
                                      and (a.grantee = 0
                                           or a.grantee in (select r.oid from pg_roles r where r.rolname in ('anon', 'authenticated')))))
             from pg_proc p where p.oid = 'public.trz_protect_account_type()'::regprocedure),
  true, 'FN-02: its function is SECURITY INVOKER with search_path pinned, and PUBLIC, anon and authenticated hold no EXECUTE on it');

select * from finish();
ROLLBACK;
