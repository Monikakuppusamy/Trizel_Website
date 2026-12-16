-- ============================================================================
-- GRANT BRIDGE · the out-of-band grants a from-scratch build cannot supply
-- ============================================================================
-- The 498 platform migrations create tables and RLS policies but withhold table
-- privileges from `authenticated` (finding: SEC-finding-missing-grants.md, 68
-- tables). Production holds these grants applied by hand; a fresh build does not,
-- so it denies authenticated SELECT on `accounts` itself and is non-functional.
--
-- This bridge is SELF-DERIVING: it grants CRUD to authenticated + service_role
-- on every public base table that has RLS enabled but lacks an authenticated
-- SELECT grant. It is idempotent and safe to re-run. It is the SVaaN test
-- harness's stand-in for what Malvin must eventually export from production into
-- a checked-in migration (recommended in the finding).
--
-- Generated approach, not a hand list, so it stays correct as tables are added.
do $$
declare r record; n int := 0;
begin
  for r in
    select c.relname
    from pg_class c
    join pg_namespace ns on ns.oid = c.relnamespace
    where ns.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
      and not exists (
        select 1 from information_schema.role_table_grants g
        where g.table_schema = 'public' and g.table_name = c.relname
          and g.grantee = 'authenticated' and g.privilege_type = 'SELECT')
      -- ... and not one whose authenticated SELECT was granted COLUMN BY COLUMN.
      -- role_table_grants does not show column level privileges at all, so the check
      -- above reads a deliberately narrowed table as ungranted, and the bridge would
      -- widen it straight back to full CRUD - including the very column the narrowing
      -- exists to withhold. public.ai_provider_api_keys is granted that way by migration
      -- dom106, which keeps encrypted_api_key out of reach of a tenant session; without
      -- this clause the bridge would hand the ciphertext back on the next run. Verified
      -- against the catalogues 9 Oct 2026: a `grant select (id, account_id) ... to
      -- authenticated` appears in role_column_grants and NOT in role_table_grants.
      -- Standing in for production's missing grants must not mean overwriting ours.
      and not exists (
        select 1 from information_schema.role_column_grants g
        where g.table_schema = 'public' and g.table_name = c.relname
          and g.grantee = 'authenticated' and g.privilege_type = 'SELECT')
  loop
    execute format('grant select, insert, update, delete on table public.%I to authenticated, service_role', r.relname);
    n := n + 1;
  end loop;
  raise notice 'GRANT BRIDGE: granted CRUD on % table(s)', n;
end $$;

-- ============================================================================
-- ── FUNCTIONS · THIS HALF IS EMPTY, AND THE HISTORY OF WHY IS THE POINT ───────────
-- ============================================================================
-- Until wave 10 the harness did the function half of this bridge as a single
-- blanket line in scripts/cleanroom-verify.sh step 5:
--
--     grant execute on all functions in schema public to authenticated, anon, service_role;
--
-- That repairs the missing-grant defect above and then keeps going: it also hands
-- `authenticated` EXECUTE on the functions the product deliberately restricts to
-- `service_role`. The test database was therefore MORE PERMISSIVE THAN PRODUCTION,
-- and every authorisation assertion run against it was weaker than it looked.
-- Four of the platform's own suites assert exactly that restriction and could not
-- see it (otp, transfer-ownership, personal-billing-subscriptions, invitations);
-- migrations/tests/mas_master_shipments.test.sql MOD-09 records it from the other
-- side ("the migration revokes it; the harness gives it back").
--
-- WHAT THE PRODUCT DECIDED, read out of its own bootstrap migration
-- (20221215192558_schema.sql, "Revoke default privileges from public schema"):
--
--     alter default privileges in schema public
--       revoke execute on functions from anon, authenticated;
--
--   service_role   is deliberately NOT in that revoke. It is the platform's
--                  bypass role and keeps blanket EXECUTE, as production does.
--   anon           is revoked, and holds no USAGE on schema public in this build
--                  either (schema.test.sql asserts that, and passes), so the
--                  blanket EXECUTE for anon was an unreachable grant whose only
--                  effect was to make the catalogue lie. It is not reinstated.
--   authenticated  is revoked by default and then granted BACK, per function, by
--                  whichever migration wants it. The ACL a function carries IS
--                  the product's decision, and is what the loop below reads.
--
-- THERE IS NO DERIVATION ANY MORE, AND THE MEASUREMENT THAT ENDED IT IS BELOW. Until 13 Oct this
-- file granted `authenticated` EXECUTE wherever the migrations left NO explicit ACL decision -
-- where no grantee other than the owner appears in proacl. The argument was that this is exactly
-- the missing-grant case: `has_role_on_account`, `is_mfa_compliant`, `trz_may_see` and their kind,
-- which RLS policies invoke AS THE CALLING ROLE, so `authenticated` must hold them or `accounts`
-- cannot be read at all.
--
-- That argument was about the wrong functions. Measured on a migrated clean room: every function
-- named above is ALREADY granted by a migration (the schema files grant has_role_on_account,
-- has_permission and trz_may_see explicitly), so none of them was ever in this loop's reach, and
-- ZERO of the thirty functions the loop actually granted appears in any RLS policy expression.
-- The loop was not repairing the policy case. It was granting the residue.
--
-- AND THE RESIDUE IS NOT HARMLESS. Of the thirty, the suites needed THREE - all three ours, all
-- three SECURITY INVOKER, now granted by dom119. The twenty-seven platform functions included two
-- cron jobs whose entire bodies are unscoped global mutations:
--
--     cleanup_old_realtime_events()  DELETE FROM usage_realtime_events WHERE created_at < ...
--     reset_usage_alerts()           UPDATE usage_alerts SET notified_at = NULL WHERE ...
--
-- no arguments, no caller anywhere in this repository, no migration granting them, invoked by
-- pg_cron as the owner. This loop handed them to `authenticated` on every fresh build, and
-- scripts/rls-coverage-audit.sql check f counted eleven functions into its platform census purely
-- because of it. docs/SEC-finding-platform-definer-functions.md carries the triage.
--
-- THE BLIND SPOT THIS FILE ALREADY NAMED IS THE REASON IT COULD NOT BE NARROWED. Both forms of it
-- are worth keeping, because they are why an inferred set cannot work here:
--
--   * `revoke all on function f from public` leaves an ACL holding nothing but the owner - the
--     SAME shape a function never granted to anyone carries, because the bootstrap's default
--     privileges already took PUBLIC off every function in the schema. `public.trz_seed_assign_mawb`
--     (dom089) is exactly that case, and migrations/tests/mas_master_shipments.test.sql MOD-09
--     asserts the consequence rather than wishing it away: a revoke-from-PUBLIC is not a testable
--     boundary in this harness, which is why that entry point ALSO refuses a session outright
--     (WR-08). A boundary that matters must be a grant to a NAMED role, or enforced inside the
--     function - never a revoke from PUBLIC.
--   * A function NOBODY ever grants is the missing-grant case as far as pg_proc is concerned,
--     whether or not production hand-granted it. `public.has_role_on_account` and
--     `public.create_invitation` were catalogue-identical here, and production grants the first
--     and not the second. Both used to be granted below - "which is why team-accounts.test.sql
--     still wants `permission denied for function create_invitation` and does not get it", as the
--     previous version of this comment put it. With the loop gone it gets it.
--
-- SO THE SET IS EXPLICIT NOW, AND IT IS SAFE TO BE EXPLICIT BECAUSE TWO GATES BRACKET IT. Too few
-- grants and a pgTAP suite fails on `permission denied for function <name>`, naming what to add.
-- Too many and check f's platform ceiling in cleanroom-verify.sh step 4b is exceeded. An inferred
-- set had neither bound; a measured one has both. A grant a suite genuinely needs goes in a
-- MIGRATION, with the suite that needs it named - see dom119 - not in a loop that granted thirty
-- to serve three.
--
do $$
begin
    -- ── THE FUNCTION HALF IS GONE, AND THIS IS THE MEASUREMENT THAT REMOVED IT ────────────────
    -- It used to grant `authenticated` EXECUTE on every public function that lacked it and whose
    -- ACL named no grantee but the owner, on the premise stated above: production holds that grant
    -- out of band. The loop could not distinguish that from a function NOBODY WAS EVER MEANT TO
    -- CALL, and said so itself - an owner-only ACL is the shape both have.
    --
    -- MEASURED 13 Oct 2026 by replacing the grant with a record of what it would have granted, and
    -- then running the harness: it granted THIRTY functions, and the suites needed THREE.
    --
    --     gst_state_code              com_cross_tenant_rls, cus_customer_master,
    --                                 gst_customer_tax_identity
    --     trz_personas_for_role       flt_fleet_management
    --     seed_default_tenant_config  rdy_tenant_provisioning
    --
    -- All three are OURS and all three are SECURITY INVOKER. They are granted by
    -- 20260823200011_dom119_grant_the_three_the_harness_needs.sql, which is where this lane's
    -- other 124 function grants already live. Iterated to a fixed point rather than read off one
    -- pass, because a suite aborts at its first permission error and hides the rest: four passes
    -- over our 39 suites and three over the platform's 26, and the set stopped growing at three.
    --
    -- NOT ONE of the twenty-seven PLATFORM functions in that thirty was needed by any suite. What
    -- they included is the reason this loop is gone rather than narrowed:
    --
    --     cleanup_old_realtime_events()  DELETE FROM usage_realtime_events WHERE created_at < ...
    --     reset_usage_alerts()           UPDATE usage_alerts SET notified_at = NULL WHERE ...
    --
    -- No arguments, no caller anywhere in this repository, no migration granting them, and bodies
    -- that mutate every tenant's rows at once. They are cron jobs; pg_cron invokes them as the
    -- owner. This loop was handing them to `authenticated` on a fresh build, and
    -- scripts/rls-coverage-audit.sql check f counted eleven such functions into its platform
    -- census purely because this loop granted them. The triage is in
    -- docs/SEC-finding-platform-definer-functions.md.
    --
    -- THE FOUR THE LOOP ALREADY WITHHELD STAY WITHHELD, and they are the evidence that the
    -- withholding half was right: add_invitations_to_account, revoke_nonce, upsert_subscription and
    -- transfer_team_account_ownership are granted to service_role by their own migrations, so the
    -- loop's `decided` test skipped them, and four of the platform's own suites assert exactly that
    -- restriction (otp, transfer-ownership, personal-billing-subscriptions, invitations). They
    -- still report `permission denied for function`, still correctly, and step 6b's register still
    -- carries them.
    --
    -- IF A SUITE EVER NEEDS A PLATFORM FUNCTION GRANTED, it will say so in the only words that
    -- matter - `permission denied for function <name>` - and the fix is a grant named HERE with
    -- the suite that needs it, not a loop that grants thirty to serve three. Both directions are
    -- bracketed: too few grants and a suite fails loudly, too many and check f's platform ceiling
    -- in cleanroom-verify.sh step 4b is exceeded. That pair is what makes an explicit set safe
    -- where an inferred one was not.
    raise notice 'GRANT BRIDGE: the function half is deliberately empty; the three grants the harness needs are dom119''s. See this file''s header.';
end $$;

-- service_role stays blanket, because that is what the product's own default
-- privileges say: the revoke above names anon and authenticated and not this role.
grant execute on all routines in schema public to service_role;
