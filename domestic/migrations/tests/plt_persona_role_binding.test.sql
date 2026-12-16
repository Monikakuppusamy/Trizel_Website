-- ============================================================================
-- AT-PLT-011 / AT-PLT-015 · field_personas is a projection, not an authority · pgTAP
-- ============================================================================
-- public.field_personas is DEMO ONLY (migration 010 says so) and is replaced by Supabase Auth on
-- landing (T-1602). Until migration 062 it was nonetheless the only thing deciding what a session
-- could do: the demo API resolves `persona` from it at sign-in and every route gates on that string.
-- Two independent facts about one person - the demo persona and the platform role - could disagree
-- with nothing in the system able to notice, and the demo one won.
--
-- This file proves the three things that make the demo value derived rather than authoritative:
--   1. the mapping is total and consistent in both directions;
--   2. the trigger REFUSES a persona that contradicts the platform role - proven by making it fire,
--      not by reading the code;
--   3. trz_persona_role_drift() reports the direction a trigger on our own table cannot see, and
--      trz_session_authority() answers the whole question from the platform tables alone.
--
-- Runs before the demo seed, so every fixture is its own.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(24);

select tests.create_supabase_user('pb_owner',   'pb_owner@test.com');
select tests.create_supabase_user('pb_driver',  'pb_driver@test.com');
select tests.create_supabase_user('pb_airport', 'pb_airport@test.com');
select tests.create_supabase_user('pb_plain',   'pb_plain@test.com');
set local role postgres;

select public.create_team_account('PbTeam'::text, tests.get_supabase_uid('pb_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('pb_owner'),   makerkit.get_account_id_by_slug('pbteam'), 'owner'),
  (tests.get_supabase_uid('pb_driver'),  makerkit.get_account_id_by_slug('pbteam'), 'lsp_driver'),
  (tests.get_supabase_uid('pb_airport'), makerkit.get_account_id_by_slug('pbteam'), 'lsp_airport_staff'),
  (tests.get_supabase_uid('pb_plain'),   makerkit.get_account_id_by_slug('pbteam'), 'member')
on conflict (user_id, account_id) do nothing;

-- ── 1 · the mapping ────────────────────────────────────────────────────────────────────────
select is(public.trz_persona_for_role('lsp_driver'), 'driver'::public.field_persona,
  'MAP-01: lsp_driver projects to the driver persona');
select is(public.trz_role_for_persona('driver'), 'lsp_driver',
  'MAP-02: and back the other way, to the role a new driver seat should be given');
select is(public.trz_personas_for_role('lsp_account_manager'), array['supervisor','operations']::public.field_persona[],
  'MAP-03: the account-manager seat accepts TWO personas, because server.ts ALLOWED and ops.ts OPS_ALLOWED give supervisor and operations byte-identical command lists - a single canonical value would be a distinction the running code does not make');
select is(public.trz_personas_for_role('member'), array[]::public.field_persona[],
  'MAP-04: a platform default is NOT a domestic seat, and says so with an empty set rather than a guess');
select is(public.trz_persona_for_role('lsp_management'), 'management'::public.field_persona,
  'MAP-05: the management seat has a persona at all - it had none before migration 060, which is why routes/rpt.ts has been gating reports on an unreachable value');
select ok((select 'management' = any (enum_range(null::public.field_persona)::text[])),
  'MAP-06: and `management` is a real value of public.field_persona now, so REPORT_PERSONAS in routes/rpt.ts can match something');
-- Totality: every role that projects to a persona must be projected BACK to by that persona, or
-- be one of the deliberately many-to-one seats. Stated as a query so a new mapping cannot be
-- half-written.
select is(
  (select coalesce(array_agg(r.name::text order by r.name::text), array[]::text[])
     from public.roles r
    where cardinality(public.trz_personas_for_role(r.name)) > 0
      and public.trz_role_for_persona(public.trz_persona_for_role(r.name)) <> r.name),
  array['lsp_billing_specialist','lsp_owner']::text[],
  'MAP-07: exactly two roles map to a persona whose canonical role is a DIFFERENT one, and both are the documented many-to-one seats (the billing specialist shares `finance` with lsp_accounts; lsp_owner shares `supervisor` with lsp_account_manager)');

-- ── 2 · the trigger · MAKE IT FIRE ─────────────────────────────────────────────────────────
-- Rule 12: a verification you have never seen fail is a decoration. So the refusal is exercised
-- before the acceptance is trusted.
select lives_ok($$
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username)
  values (makerkit.get_account_id_by_slug('pbteam'), tests.get_supabase_uid('pb_driver'), 'driver', 'PB Driver', 'pb_driver') $$,
  'TRG-01: a persona that AGREES with the platform role is accepted');
select throws_ok($$
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username)
  values (makerkit.get_account_id_by_slug('pbteam'), tests.get_supabase_uid('pb_airport'), 'finance', 'PB Wrong', 'pb_wrong') $$,
  '42501', null,
  'TRG-02: a persona that CONTRADICTS it is refused - an airport-staff seat cannot present as finance');
select throws_ok($$
  update public.field_personas set persona = 'management'
   where demo_username = 'pb_driver' $$,
  '42501', null,
  'TRG-03: and it cannot be escalated afterwards either - the trigger is on UPDATE of persona, not only INSERT');
select lives_ok($$
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username)
  values (makerkit.get_account_id_by_slug('pbteam'), tests.get_supabase_uid('pb_plain'), 'operations', 'PB Plain', 'pb_plain') $$,
  'TRG-04: a role with NO domestic mapping (`member`) is accepted, because there is nothing to contradict - the drift census below is what makes that visible instead of silent');
select is((select persona::text from public.field_personas where demo_username='pb_driver'), 'driver',
  'TRG-05: and the refused UPDATE changed nothing');

-- ── 3 · the census · the direction the trigger cannot see ──────────────────────────────────
select is((select count(*)::int from public.trz_persona_role_drift()
            where user_id = tests.get_supabase_uid('pb_plain')), 1,
  'DRIFT-01: the `member` seat IS reported - its authorisation rests on the demo persona and nothing else');
select is((select problem from public.trz_persona_role_drift() where user_id = tests.get_supabase_uid('pb_plain')),
  'platform role is not a domestic operational seat: authorisation still rests on the demo persona',
  'DRIFT-02: and the census says WHY, which is what tells the T-1602 swap what it would break');
select is((select count(*)::int from public.trz_persona_role_drift()
            where user_id = tests.get_supabase_uid('pb_driver')), 0,
  'DRIFT-03: the driver seat is not reported: it rests on lsp_driver');
-- Now move the membership out from under the persona - the case a trigger on field_personas cannot
-- catch, because accounts_memberships is a PLATFORM table this build puts no trigger on (BLK-05).
update public.accounts_memberships set account_role = 'lsp_delivery_staff'
 where user_id = tests.get_supabase_uid('pb_driver') and account_id = makerkit.get_account_id_by_slug('pbteam');
select is((select problem from public.trz_persona_role_drift() where user_id = tests.get_supabase_uid('pb_driver')),
  'persona contradicts the platform role',
  'DRIFT-04: changing the ROLE under an existing persona is caught by the census - this is the exact case the trigger cannot see, and the reason the census exists');
update public.accounts_memberships set account_role = 'lsp_driver'
 where user_id = tests.get_supabase_uid('pb_driver') and account_id = makerkit.get_account_id_by_slug('pbteam');
select is((select count(*)::int from public.trz_persona_role_drift()
            where user_id = tests.get_supabase_uid('pb_driver')), 0,
  'DRIFT-05: and it clears when the two agree again');

-- ── 4 · trz_session_authority · what production will answer, available today ───────────────
select makerkit.authenticate_as('pb_driver');
select is((select account_role from public.trz_session_authority(
            (select id from public.accounts where slug='pbteam'))), 'lsp_driver',
  'SESS-01: a session resolves its own role from accounts_memberships - field_personas is not consulted');
select is((select persona::text from public.trz_session_authority(
            (select id from public.accounts where slug='pbteam'))), 'driver',
  'SESS-02: and its persona is DERIVED from that role, which is exactly what T-1602 will do when the demo table is gone');
select is((select permissions from public.trz_session_authority(
            (select id from public.accounts where slug='pbteam'))),
  array['shipments.pickup','shipments.view']::text[],
  'SESS-03: with the full permission set, resolved from role_permissions');
select is((select count(*)::int from public.trz_session_authority(
            (select id from public.accounts where slug='pbteam')) where 'costs.view' = any(permissions)), 0,
  'SESS-04: and no cost permission anywhere in it');

set local role postgres;
-- ── 5 · the client asserts nothing · REQ-SEC-03 ────────────────────────────────────────────
-- The whole point of AT-PLT-011. There is no column, argument or claim through which a caller can
-- state their own role: trz_session_authority takes an ACCOUNT and reads auth.uid() itself.
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='trz_session_authority' and p.pronargs = 1), 1,
  'SEC-01: trz_session_authority takes exactly one argument, the account - there is no parameter through which a caller could assert a role or a persona');
select ok((select p.prosrc ~ 'auth\.uid\(\)' from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='trz_session_authority'),
  'SEC-02: and it reads auth.uid() itself rather than trusting an identity it was handed');
select is((select count(*)::int from pg_trigger t join pg_class c on c.oid=t.tgrelid
            where c.relname='field_personas' and t.tgname='trz_field_persona_matches_role_trg' and not t.tgisinternal), 1,
  'SEC-03: the binding trigger is installed on field_personas, and TRG-02/03 above proved it fires');

select * from finish();
ROLLBACK;
