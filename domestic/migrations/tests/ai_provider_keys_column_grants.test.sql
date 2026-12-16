-- ============================================================================
-- dom106 + dom128 · public.ai_provider_api_keys · a tenant sees THAT a key exists, never the ciphertext · pgTAP
-- ============================================================================
-- THE CLAIM. After dom106 and dom128, `authenticated` holds no table-level SELECT on this table and holds SELECT
-- on exactly seven named columns, so encrypted_api_key is refused to a signed-in member while the other columns
-- of that member's own account row stay readable. service_role is untouched.
--
-- WHAT THIS FILE CAN AND CANNOT CATCH. cleanroom-verify.sh runs GRANT-BRIDGE.sql AFTER the migrations, and the
-- bridge skips a table that already has a column-level SELECT for authenticated, so the clean room reaches this
-- state with or without dom128 and these assertions would pass either way. They guard the FINAL STATE and the
-- behaviour, which is worth having. What fails in the clean room when dom128's revoke is deleted or broken is the
-- source census packages/domain/tests/aiProviderKeysColumnOnly.test.ts (found by step 5b, no database): it reads the
-- plain statements of the domestic migrations, and its own header lists what it cannot see. A table-level SELECT that
-- comes back later by any path has_table_privilege counts is what GR-01 below catches, in the end state. The other
-- thing that fails without dom128 is the reverse rehearsal, which grants table-level CRUD BEFORE the domestic set
-- (step 4b of apply-reverse-rehearsal.sh asserts it there), and that needs a host with pgsodium.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(6);

select tests.create_supabase_user('ak_owner', 'ak_owner@test.com');
set local role postgres;
select public.create_team_account('Ak Team'::text, tests.get_supabase_uid('ak_owner'));

insert into public.ai_provider_api_keys (account_id, provider, encrypted_api_key)
select makerkit.get_account_id_by_slug('ak-team'),
       (select e.enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid
         where t.typname = 'ai_provider' order by e.enumsortorder limit 1)::public.ai_provider,
       '{"ct": "not-a-real-key"}'::jsonb;

-- ── the grants, from the catalogue ─────────────────────────────────────────────
select is(has_table_privilege('authenticated', 'public.ai_provider_api_keys', 'SELECT'), false,
  'GR-01: authenticated holds no table-level SELECT, because a column grant cannot narrow one');

select is((select array_agg(a.attname::text order by a.attname::text)
             from pg_attribute a
            where a.attrelid = 'public.ai_provider_api_keys'::regclass and a.attnum > 0 and not a.attisdropped
              and has_column_privilege('authenticated', 'public.ai_provider_api_keys', a.attname, 'SELECT')),
  array['account_id', 'created_at', 'created_by', 'id', 'is_active', 'provider', 'updated_at'],
  'GR-02: authenticated can SELECT exactly the seven named columns, and encrypted_api_key is not among them');

select is((select count(*)::int from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
            where has_table_privilege('service_role', 'public.ai_provider_api_keys', p)), 4,
  'GR-03: service_role keeps full DML, which is how the Edge Functions read and write the key');

-- ── the behaviour, as a signed-in member of the owning account ──────────────────
select makerkit.authenticate_as('ak_owner');

select throws_ok($$ select encrypted_api_key from public.ai_provider_api_keys $$, '42501', null,
  'BH-01: a member is refused the ciphertext column');

select lives_ok($$ select id, account_id, provider, is_active, created_at, updated_at, created_by from public.ai_provider_api_keys $$,
  'BH-02: ... and can still read the named columns');

select is((select count(*)::int from public.ai_provider_api_keys), 1,
  'BH-03: ... of the one row their own account holds');

set local role postgres;
select * from finish();
ROLLBACK;
