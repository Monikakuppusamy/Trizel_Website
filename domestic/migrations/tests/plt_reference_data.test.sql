-- ============================================================================================
-- AT-PLTX-004 · PLT-05 · reference data: apply/reverse survives, constraints hold, the tenant
--                        boundary refuses cross-tenant SELECT/INSERT/UPDATE/DELETE, and the
--                        one genuinely shared table stays shared · pgTAP
-- ============================================================================================
-- AT-PLTX-004's Definition of Done, verbatim: "each of the three reference migrations applies
-- and reverses cleanly from the 493-migration baseline, constraints hold, any account-scoped
-- reference rows fail cross-tenant SELECT/INSERT/UPDATE/DELETE under the verified RLS pattern
-- (account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id)), and shared
-- (non-tenant) reference tables remain readable to all authenticated tenants."
--
-- THE THREE MIGRATIONS. No file in this repository is tagged literally "AT-PLTX-002" or
-- "PLT-05" beyond the two named below - grepped, including "PLT05", "PLT_05" and "PLT 05".
-- What IS in the repository, contiguous in the same foundation range and depending on nothing
-- but the platform:
--   dom002 (20260823140003_dom002_tenant_config.sql)             - tagged AT-PLTX-006/PLT-07,
--     but its policies are the RLS pattern this DoD quotes verbatim, on the nose, four verbs.
--   dom003 (20260823140004_dom003_indian_reference_data.sql)     - tagged AT-PLTX-001/PLT-05,
--     seeds ten Indian airports into the EXISTING, ownerless public.locations.
--   dom004 (20260823140005_dom004_transport_modes_and_divisors.sql) - tagged AT-PLTX-003/PLT-05,
--     seed_default_tenant_config(), account-scoped values written through dom002's table.
-- Together they are exactly "reference data": one account-scoped store, one seed of shared rows,
-- one seed of account-scoped rows. The apply/reverse half of this DoD is proved separately, by
-- scripts/plt05-reference-rehearsal.sh, against a platform-only (493-migration) baseline - a
-- pgTAP suite runs inside an already-fully-migrated database and cannot rebuild one mid-file.
--
-- WHAT THIS FILE DOES NOT RE-PROVE. domestic/migrations/tests/cfg_tenant_settings.test.sql
-- (AT-PLTX-008) already exercises dom075's write gate on tenant_config in detail, and its ISO
-- block already proves cross-tenant SELECT (ISO-02), UPDATE-silently-filtered (ISO-06/07) and
-- INSERT-refused (ISO-08) using an `lsp_management` seat. This file does not repeat that; it
-- adds the one verb that suite never attempts - cross-tenant DELETE - and it isolates the SAME
-- four verbs behind the `owner` role specifically, so what fails here is provably dom002's tenant
-- boundary and not dom075's separate tenant_settings.manage gate (owner holds both, but so does
-- lsp_management, which is what the other suite already used). plt_cost_visibility.test.sql
-- (LOC-01/02/03) and plt_locations_write_gate.test.sql cover who may write public.locations
-- (a super admin directly since dom143, TRZ-098; an account's staff through the admin door). What THIS file adds
-- for locations is the READ side of the DoD's last clause: that the ten rows dom003 seeded read
-- identically from three different sessions on three different accounts, including the lowest
-- privilege role in the build.
-- ============================================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(28);

select tests.create_supabase_user('rd_owner1', 'rd_owner1@test.com');
select tests.create_supabase_user('rd_owner2', 'rd_owner2@test.com');
select tests.create_supabase_user('rd_driver',  'rd_driver@test.com');
set local role postgres;

select public.create_team_account('RdOne'::text,   tests.get_supabase_uid('rd_owner1'));
select public.create_team_account('RdTwo'::text,   tests.get_supabase_uid('rd_owner2'));
select public.create_team_account('RdThree'::text, tests.get_supabase_uid('rd_owner1'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rd_driver'), makerkit.get_account_id_by_slug('rdone'),   'lsp_driver'),
  (tests.get_supabase_uid('rd_driver'), makerkit.get_account_id_by_slug('rdthree'), 'lsp_driver')
on conflict (user_id, account_id) do nothing;

-- ── BHV · dom004's seed_default_tenant_config, on its own, not as somebody else's fixture ────
select is(public.seed_default_tenant_config(makerkit.get_account_id_by_slug('rdone')), 7,
  'BHV-01: seeds exactly 7 rows - the 6 volumetric divisors and the 1 rail multiplier. A count, so a key added without a decision fails here, and an absence proved by an empty table is not a proof');
select is(public.seed_default_tenant_config(makerkit.get_account_id_by_slug('rdone')), 0,
  'BHV-02: idempotent - a second call on the same account changes nothing (on conflict do nothing)');
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('rdone') and key='volumetric_divisor.AIR_A2A'),
  '6000', 'BHV-03: the air divisor lands as written in the migration, not a value nearby');
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('rdone') and key='volumetric_divisor.SEA'),
  '1000000', 'BHV-04: and the sea divisor - the one most likely to be mistyped by an order of magnitude');
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('rdone') and key='volumetric_multiplier.RAIL'),
  '4', 'BHV-05: and the one multiplier the set carries, distinct in kind from the six divisors around it');
select is(public.seed_default_tenant_config(makerkit.get_account_id_by_slug('rdtwo')), 7,
  'BHV-06: a SECOND, unrelated tenant seeds its own 7 rows from the same function');
update public.tenant_config set value='9999'::jsonb
 where account_id=makerkit.get_account_id_by_slug('rdone') and key='volumetric_divisor.AIR_A2A';
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('rdtwo') and key='volumetric_divisor.AIR_A2A'),
  '6000', 'BHV-07: ...and changing RdOne''s copy leaves RdTwo''s untouched - these are account-scoped rows, not a shared default read through two names');
select makerkit.authenticate_as('rd_driver');
select throws_ok(
  format($q$ select public.seed_default_tenant_config(%L::uuid) $q$, makerkit.get_account_id_by_slug('rdthree')),
  '42501', null,
  'BHV-08: a driver on RdThree - a real member, so the tenant-boundary check passes - is refused by seeding it, because dom097 made this function INVOKER and dom075''s restrictive INSERT policy demands tenant_settings.manage, which lsp_driver does not hold. RdThree stays unseeded so this is a real fresh-write attempt, not a no-op behind an already-satisfied key');
set local role postgres;
select is((select count(*)::int from public.tenant_config where account_id=makerkit.get_account_id_by_slug('rdthree')), 0,
  'BHV-09: ...and it is still unseeded - the refusal above was not silently swallowed by on-conflict-do-nothing');

-- ── CST · constraints actually enforced, not merely declared ─────────────────────────────────
select is((select count(*)::int from pg_constraint con
            join pg_class c on c.oid = con.conrelid
            join pg_namespace n on n.oid = c.relnamespace
           where n.nspname='public' and c.relname='tenant_config'
             and con.contype='u' and con.conname='tenant_config_account_key_unique'), 1,
  'CST-01: the (account_id, key) unique constraint is on the table by the name dom002 gave it');
select throws_ok(
  format($q$ insert into public.tenant_config (account_id, key, value)
             values (%L, 'volumetric_divisor.AIR_A2A', '1'::jsonb) $q$,
         makerkit.get_account_id_by_slug('rdone')),
  '23505', null,
  'CST-02: ...and it actually refuses a second row for a key BHV-01 already wrote, not merely present in pg_constraint');
select throws_ok(
  format($q$ insert into public.tenant_config (account_id, key, value) values (%L, null, '"x"'::jsonb) $q$,
         makerkit.get_account_id_by_slug('rdone')),
  '23502', null,
  'CST-03: a NULL key is refused - not_null_violation, not a row nobody can look up');
select throws_ok(
  format($q$ insert into public.tenant_config (account_id, key, value) values (%L, 'cst.probe', null) $q$,
         makerkit.get_account_id_by_slug('rdone')),
  '23502', null,
  'CST-04: and a NULL value likewise');
select is((select p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='seed_default_tenant_config'), false,
  'CST-05: seed_default_tenant_config is SECURITY INVOKER - the correction dom097 made (it was DEFINER), and the reason BHV-08 above raises instead of silently seeding RdThree with elevated rights');

select is((select count(*)::int from pg_constraint con
            join pg_class c on c.oid = con.conrelid
            join pg_namespace n on n.oid = c.relnamespace
           where n.nspname='public' and c.relname='locations'
             and con.contype='u' and con.conname='locations_location_code_unique'), 1,
  'CST-06: locations carries the unique constraint dom003''s own header cites as its idempotency key');
select throws_ok($$
  insert into public.locations (location_code, description, location_type, city_name, state_province,
                                country_id, is_active, latitude, longitude)
  values ('MAA', 'a second Chennai airport', 'AIRPORT'::public.location_type, 'Chennai', 'Tamil Nadu',
          (select id from public.countries where country_code='IN'), true, 12.9941, 80.1709) $$,
  '23505', null,
  'CST-07: ...and a raw duplicate of a code dom003 already seeded is refused outright, without ON CONFLICT to catch it');
select is((select count(*)::int from public.locations
            where location_code in ('MAA','BLR','DEL','BOM','HYD','CCU','AMD','COK','PNQ','GAU')
              and location_type='AIRPORT' and is_active=true), 10,
  'CST-08: all ten seeded airports are present, AIRPORT-typed and active - an absence proved by an empty table is not a proof');
insert into public.locations (location_code, description, location_type, city_name, state_province,
                              country_id, is_active, latitude, longitude)
values ('MAA', 'Chennai International Airport', 'AIRPORT'::public.location_type, 'Chennai', 'Tamil Nadu',
        (select id from public.countries where country_code='IN'), true, 12.9941, 80.1709)
on conflict (location_code) do nothing;
select is((select count(*)::int from public.locations where location_code='MAA'), 1,
  'CST-09: re-running dom003''s own ON CONFLICT DO NOTHING insert for MAA leaves exactly one row - the migration is safe to apply twice, which is what makes the reverse-then-reapply cycle in scripts/plt05-reference-rehearsal.sh trustworthy');

-- ── GLB · public.locations is genuinely shared: three sessions, three accounts, one answer ──
select makerkit.authenticate_as('rd_owner1');
select is((select count(*)::int from public.locations
            where location_code in ('MAA','BLR','DEL','BOM','HYD','CCU','AMD','COK','PNQ','GAU')), 10,
  'GLB-01: RdOne''s owner reads all ten seeded airports');
select makerkit.authenticate_as('rd_owner2');
select is((select count(*)::int from public.locations
            where location_code in ('MAA','BLR','DEL','BOM','HYD','CCU','AMD','COK','PNQ','GAU')), 10,
  'GLB-02: RdTwo''s owner - a different account, no membership on RdOne at all - reads the SAME ten. public.locations has no account_id column and dom003 does not add one: this is the "shared, not tenant" half of the DoD, proved from a second real session rather than assumed from the schema');
select is((select description from public.locations where location_code='MAA'),
  'Chennai International Airport',
  'GLB-03: ...and the row content is identical, not merely the count - the same description RdOne''s session would read');
select makerkit.authenticate_as('rd_driver');
select is((select count(*)::int from public.locations
            where location_code in ('MAA','BLR','DEL','BOM','HYD','CCU','AMD','COK','PNQ','GAU')), 10,
  'GLB-04: and the lowest-privilege role in the build reads them too - a shared reference table gated on nothing, not even membership tier');

-- ── XT · dom002''s tenant boundary, all four verbs, refused by the OWNER role specifically ───
-- `owner` holds tenant_settings.manage (cfg_tenant_settings.test.sql MEM-01), so a refusal here
-- is provably the RLS predicate this DoD quotes - account_id = (SELECT auth.uid()) OR
-- public.has_role_on_account(account_id) - and not dom075's separate write-permission gate.
select makerkit.authenticate_as('rd_owner2');
select is((select count(*)::int from public.tenant_config where account_id=makerkit.get_account_id_by_slug('rdone')), 0,
  'XT-01 SELECT: RdTwo''s owner reads NONE of RdOne''s configuration, though BHV-01 proved seven rows are there');
select throws_ok(
  format($q$ insert into public.tenant_config (account_id, key, value) values (%L, 'xt.smuggled', '"x"'::jsonb) $q$,
         makerkit.get_account_id_by_slug('rdone')),
  '42501', null,
  'XT-02 INSERT: ...and an INSERT aimed at RdOne''s account is refused outright');
select lives_ok(
  format($q$ update public.tenant_config set value='"tampered"'::jsonb
              where account_id=%L and key='volumetric_divisor.AIR_D2D' $q$, makerkit.get_account_id_by_slug('rdone')),
  'XT-03 UPDATE: ...an UPDATE aimed at RdOne does not error - RLS filters the rows to zero rather than raising, which is why the next assertion is the one that matters');
set local role postgres;
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('rdone') and key='volumetric_divisor.AIR_D2D'),
  '6000',
  'XT-04: ...and, read as postgres where the row is actually visible, RdOne''s divisor changed NOTHING');
select makerkit.authenticate_as('rd_owner2');
select lives_ok(
  format($q$ delete from public.tenant_config where account_id=%L and key='volumetric_divisor.SEA' $q$,
         makerkit.get_account_id_by_slug('rdone')),
  'XT-05 DELETE: ...and a DELETE aimed at RdOne does not error either - the verb cfg_tenant_settings.test.sql never attempts cross-tenant');
set local role postgres;
select ok(exists (select 1 from public.tenant_config
                   where account_id=makerkit.get_account_id_by_slug('rdone') and key='volumetric_divisor.SEA'),
  'XT-06: ...and, read as postgres, the row is still there. All four verbs: refused, refused, filtered, filtered - none of them moved a row that belongs to another account');

select * from finish();
ROLLBACK;
