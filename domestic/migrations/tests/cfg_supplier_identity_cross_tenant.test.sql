-- ============================================================================================
-- TRZ-099 · public.seed_default_supplier_identity cannot write another tenant's letterhead · pgTAP
-- ============================================================================================
-- THE HOLE. Migration 076 created the function SECURITY DEFINER, granted to `authenticated`,
-- taking the target account id as its only argument and checking nothing. Any signed-in session
-- could therefore write the 12 placeholder `supplier.*` rows into ANY account that had none,
-- straight through migration 075's tenant_settings.manage gate on tenant_config.
--
-- THE FIX IS dom097, and this file is the cross-account test TRZ-099 asks for. dom097 made the
-- function SECURITY INVOKER, so 075's policies decide what it may write, exactly as they do for
-- the other three seeders and for the provisioner (trz_provision_tenant, 096) that chains them.
--
-- WHAT THE EXISTING TESTS DID NOT COVER. cfg_tenant_settings.test.sql SEED-01 refuses a driver of
-- the SAME tenant; rdy_tenant_provisioning.test.sql refuses another tenant only through the
-- provisioner's own gate (ISO-07) and asserts the security shape (DEF-04). Neither calls this
-- function directly as another tenant's MANAGER on an account that has no supplier rows, which is
-- the exact case 076 left open: a caller who passes 075 on its own account, aiming at a fresh one.
--
-- WHY `authenticated` KEEPS EXECUTE (decided on TRZ-099, 3 Nov 2026). The register asks for the
-- function to be "callable only by the provisioning path". The provisioner is SECURITY INVOKER by
-- design (096's ST-01 fails if it is ever made definer), so it calls this function AS its caller,
-- and a tenant owner provisioning their own tenant needs EXECUTE here. Revoking it would break that
-- path or force the provisioner to become a definer. With both INVOKER, a direct call can write
-- only where 075 already lets the caller write, which is exactly what the provisioning path
-- allows, so it grants nothing the provisioning path does not. XT-02 pins that grant so that
-- removing it is a decision somebody takes on purpose, and XT-04 to XT-07 prove what it permits.
--
-- FIXTURES run as postgres; ASSERTIONS run as the authenticated users via makerkit.authenticate_as
-- (NOT tests.authenticate_as, which leaves auth.uid() null and would make a refusal pass for the
-- wrong reason). The two accounts are this file's own and start with no tenant configuration.
-- ============================================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(11);

select tests.create_supabase_user('xt_owner_a', 'xt_owner_a@test.com');
select tests.create_supabase_user('xt_owner_b', 'xt_owner_b@test.com');
set local role postgres;

select public.create_team_account('XtTenantA'::text, tests.get_supabase_uid('xt_owner_a'));
select public.create_team_account('XtTenantB'::text, tests.get_supabase_uid('xt_owner_b'));

-- Resolved HERE, as postgres. Inside tenant B's session makerkit.get_account_id_by_slug('xttenanta')
-- returns NULL, because B's owner cannot see account A; every call below would then aim at NULL and
-- fail for the wrong reason. XT-PRE fails if that ever happens.
create temporary table xt_ids as
select makerkit.get_account_id_by_slug('xttenanta') as a,
       makerkit.get_account_id_by_slug('xttenantb') as b;
grant select on xt_ids to authenticated;

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('xt_owner_a'), (select a from xt_ids), 'owner'),
  (tests.get_supabase_uid('xt_owner_b'), (select b from xt_ids), 'owner')
on conflict (user_id, account_id) do nothing;

-- ── 0 · PRECONDITION AND SHAPE ───────────────────────────────────────────────────────────────
select ok((select a is not null and b is not null and a <> b from xt_ids),
  'XT-PRE: both tenants exist and are distinct, so no call below is aimed at NULL');

select is((select count(*)::int from public.tenant_config
            where account_id = (select a from xt_ids) and key like 'supplier.%'), 0,
  'XT-00: tenant A starts with no supplier rows, so a refusal below is a refusal and not on conflict do nothing inserting zero');

select is(has_function_privilege('anon', 'public.seed_default_supplier_identity(uuid)', 'execute'), false,
  'XT-01: anon cannot execute it (076 revoked it from PUBLIC)');

select is(has_function_privilege('authenticated', 'public.seed_default_supplier_identity(uuid)', 'execute'), true,
  'XT-02: authenticated keeps EXECUTE ON PURPOSE (TRZ-099): the provisioner is INVOKER and calls this as its caller. Removing the grant breaks a tenant owner provisioning their own tenant; change this assertion only with that decision');

select is((select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'seed_default_supplier_identity'), false,
  'XT-03: it is SECURITY INVOKER (dom097), so migration 075 decides what it may write');

-- ── 1 · ANOTHER TENANT'S MANAGER, AIMING AT A FRESH ACCOUNT ─────────────────────────────────
select makerkit.authenticate_as('xt_owner_b');

select throws_ok(
  format($q$ select public.seed_default_supplier_identity(%L) $q$, (select a from xt_ids)),
  '42501', null,
  'XT-04: the owner of tenant B, who holds tenant_settings.manage on B, is REFUSED when it seeds tenant A. This is the write 076 allowed');

select throws_ok(
  format($q$ select public.trz_provision_tenant(%L) $q$, (select a from xt_ids)),
  'TN003', null,
  'XT-05: and the provisioning path refuses the same caller for the same account, so the direct call is no wider than provisioning');

select is(public.seed_default_supplier_identity((select b from xt_ids)), 12,
  'XT-06: control - the same caller seeds its OWN tenant, so XT-04 is the tenant boundary and not a broken function');

select tests.clear_authentication();
set local role postgres;
select is((select count(*)::int from public.tenant_config
            where account_id = (select a from xt_ids) and key like 'supplier.%'), 0,
  'XT-07: and tenant A still has no supplier rows: nothing was written into it');

-- ── 2 · THE PROVISIONING PATH STILL WORKS FOR THE TENANT'S OWN OWNER ─────────────────────────
select makerkit.authenticate_as('xt_owner_a');
select is((public.trz_provision_tenant((select a from xt_ids)) ->> 'supplier_identity')::int, 12,
  'XT-08: tenant A''s own owner provisions tenant A, and the provisioner writes its 12 supplier rows through this function, which is why authenticated keeps EXECUTE');

select tests.clear_authentication();
set local role postgres;
select is((select count(*)::int from public.tenant_config
            where account_id = (select a from xt_ids) and key like 'supplier.%'), 12,
  'XT-09: and they are there');

select * from finish();
ROLLBACK;
