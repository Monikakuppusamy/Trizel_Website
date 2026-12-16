-- ============================================================================
-- AT-PLT-018 · dom118's revoke on create_partner_notification, asserted AFTER the grant bridge
-- ============================================================================
-- WHAT THIS PROVES. public.create_partner_notification is SECURITY DEFINER, its whole body is one
-- INSERT into public.partner_rate_notifications, and it contains no is_super_admin,
-- has_permission, has_role_on_account or auth.uid() check of any kind. Before dom118 any signed-in
-- session could write a notification addressed to ANY partner user, attributed to ANY
-- lsp_account_id, with a message of its choosing - a forgery primitive, not a disclosure, because
-- a row in that list reads to the partner as something the platform said.
--
-- THE POSITION IN THE RUN IS THE POINT. This suite runs in step 6, AFTER step 4's grant bridge,
-- which is the thing that would silently undo a revoke: GRANT-BRIDGE.sql grants `authenticated`
-- EXECUTE on any public function whose ACL names no grantee but the owner, because it cannot tell
-- that state apart from one production never granted. dom118 GRANTS service_role, so the ACL still
-- names a non-owner grantee after the revoke and the bridge leaves it alone.
--
-- THE FIRST DRAFT OF dom118 DID NOT GRANT IT, on the strength of an ACL read from a database where
-- the bridge had ALREADY added service_role itself, and this suite is one of the two things that
-- caught it: the clean room reported `UNGATED_DEFINER_PLATFORM 92 exceeds its ceiling of 91` and
-- this file came back ok=5/7 with PLR-01 and PLR-05 red, because the bridge had granted
-- `authenticated` straight back at step 4. An ACL read AFTER the bridge says what the bridge
-- produced, not what the migration decided. PLR-01 and PLR-05 are what notice if that regresses.
--
-- ── WHY THE TRIGGER PATH IS TESTED THE WAY IT IS, which is the part worth reading ───────────
-- The function's one caller is public.notify_partner_on_rate_card_change(), an AFTER UPDATE
-- trigger on public.rate_cards. It is ITSELF SECURITY DEFINER and owned by the same role, so the
-- privilege check on its nested call is made against the OWNER and not against the session that
-- did the UPDATE. That is the entire reason a revoke is safe here, so it is the thing this file
-- has to assert.
--
-- FIRING THE REAL TRIGGER WAS TRIED AND ABANDONED, twice, and the reason is recorded because the
-- first attempt produced a GREEN ASSERTION THAT PROVED NOTHING. Updating public.rate_cards as an
-- authenticated session - once as the LSP owner, once as the partner - updated ZERO ROWS both
-- times, because rate_cards' own RLS hid the fixture row. An UPDATE matching zero rows raises
-- nothing, so the assertion "the update succeeded" passed while the trigger had never fired. That
-- is the decoration family docs/CLEANROOM.md records the GST lane paying four green assertions to
-- learn, and `get diagnostics row_count` is what exposed it. Building a fixture past that RLS
-- means reproducing a platform table's policy conditions in a domestic suite, which would make
-- this file fail the day Malvin changes them, for a reason that has nothing to do with dom118.
--
-- So PLR-03 asks the question the trigger's behaviour actually depends on, in isolation: it builds
-- a SECURITY DEFINER function of its own, owned by the same role as the two real ones, and calls
-- the revoked function through it. If that succeeds while the direct call is refused, the owner's
-- privilege is what governs the nested call, and the trigger is unaffected. No RLS, no platform
-- fixture, and nothing that can pass for the wrong reason.
--
-- PROVEN BOTH WAYS, 13 Oct, by applying dom118's own prescribed rollback to a copy - one GRANT -
-- and re-running this file. EXACTLY PLR-01 AND PLR-05 go red: the two that assert the revoke.
-- The other five stay green through it, and each for a stated reason rather than by luck:
-- PLR-02 (anon) and PLR-06 (service_role) are about privileges the revoke does not touch;
-- PLR-03 and PLR-04 are the definer path, which is supposed to work either way and whose staying
-- green IS the claim that the revoke breaks nothing; PLR-07 is the control. So this file's red
-- branch is two assertions wide and its green branch is not a coincidence.
--
-- NOTHING IS WRITTEN THAT SURVIVES. The one notification PLR-03 causes is written inside this
-- file's transaction and rolled back with it, and the proxy function is created and dropped here
-- too. The proxy is created BEFORE any `set role`, so it is owned by the session user - the
-- database owner, the same role that owns the two real functions - which is the property under
-- test and not an accident of ordering.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(7);

-- The session this suite authenticates as, created through the helper so makerkit.authenticate_as
-- can resolve it. USES makerkit.authenticate_as AND NOT tests.authenticate_as, for the reason
-- flt_fleet_management.test.sql states: the latter leaves auth.uid() null, and a null auth.uid()
-- is the "no end user" case half this lane's gates are built around, so every assertion would
-- pass for the wrong reason.
select tests.create_supabase_user('dom118_probe', 'dom118_probe@test.local');
set local role postgres;

-- The rest of the fixture is two auth users and one account: enough for the INSERT the function
-- performs to satisfy its foreign keys, and nothing more. No rate_cards row, deliberately - see
-- the header.
insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-00000000000a', 'dom118_lsp@test.local'),
  ('d0000000-0000-0000-0000-00000000000b', 'dom118_partner@test.local')
on conflict do nothing;
insert into public.accounts (id, primary_owner_user_id, name, slug, is_personal_account) values
  ('d0000000-0000-0000-0000-0000000000ac', 'd0000000-0000-0000-0000-00000000000a',
   'Dom118 LSP', 'dom118-lsp', false)
on conflict do nothing;

-- Owned by the session user, which is the database owner and the owner of both real functions.
-- This is notify_partner_on_rate_card_change's shape reduced to the one property under test.
create function public.zz_dom118_definer_proxy() returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return public.create_partner_notification(
    'd0000000-0000-0000-0000-00000000000b'::uuid,
    'd0000000-0000-0000-0000-0000000000ac'::uuid,
    'rate_card_approved', 'written through a SECURITY DEFINER caller');
end $$;
revoke all on function public.zz_dom118_definer_proxy() from public;
grant execute on function public.zz_dom118_definer_proxy() to authenticated;

-- ── 1 · the hole is closed for the role that had it ──────────────────────────────────────────
select ok(not has_function_privilege('authenticated',
            'public.create_partner_notification(uuid, uuid, text, text, uuid, jsonb)', 'EXECUTE'),
  'PLR-01: authenticated may NOT execute create_partner_notification. Before dom118 any signed-in session could write a notification to ANY partner user attributed to ANY lsp_account_id, with a message of its choosing, and a row in that list reads to the partner as something the platform said');

select ok(not has_function_privilege('anon',
            'public.create_partner_notification(uuid, uuid, text, text, uuid, jsonb)', 'EXECUTE'),
  'PLR-02: and anon may not either, which was already true before dom118 and is asserted so a future blanket grant cannot quietly change it');

-- ── 2 · and the only legitimate path still works ─────────────────────────────────────────────
select makerkit.authenticate_as('dom118_probe');
select lives_ok(
  $q$ select public.zz_dom118_definer_proxy() $q$,
  'PLR-03: THE ONE THAT MATTERS. A signed-in session reaches the same function through a SECURITY DEFINER caller owned by the same role as notify_partner_on_rate_card_change, and it succeeds - so the nested call is checked against the OWNER, not the caller, and the trigger is unaffected by the revoke. This is why dom118 is a revoke and not a gate');
-- COUNTED AS THE OWNER, not as the probe, and that is not a convenience. The row this asserts is
-- addressed to the PARTNER user, so RLS on public.partner_rate_notifications correctly hides it
-- from the probe's own session: the first version of this assertion counted 0 and failed for a
-- reason that had nothing to do with whether the INSERT happened. `set local role postgres` does
-- not clear request.jwt.claims, so the session is re-authenticated below before PLR-05.
set local role postgres;
select is((select count(*)::int from public.partner_rate_notifications
            where lsp_account_id = 'd0000000-0000-0000-0000-0000000000ac'), 1,
  'PLR-04: and the row was actually WRITTEN, not merely not-refused. PLR-03 on its own would pass against a function that returned null without inserting, which is the same shape as the zero-row UPDATE this file''s header records abandoning');

select makerkit.authenticate_as('dom118_probe');
select throws_ok(
  $q$ select public.create_partner_notification('d0000000-0000-0000-0000-00000000000b'::uuid,
        'd0000000-0000-0000-0000-0000000000ac'::uuid, 'rate_card_approved', 'FORGED directly') $q$,
  '42501', null,
  'PLR-05: while the SAME session calling it DIRECTLY is refused with 42501. Together with PLR-03 this is the whole claim: the owner may, the caller may not, and the difference is exactly what the trigger relies on');

-- ── 3 · the grant bridge has not handed it back ──────────────────────────────────────────────
select ok(has_function_privilege('service_role',
            'public.create_partner_notification(uuid, uuid, text, text, uuid, jsonb)', 'EXECUTE'),
  'PLR-06: service_role keeps EXECUTE, which is what stops GRANT-BRIDGE.sql reading dom118''s revoke as the missing grant it exists to repair. Unlike dom117, no migration had to ADD this: the function was already granted to service_role by 20250820214115');

-- ── 4 · the positive control ──────────────────────────────────────────────────────────────────
-- "authenticated may not execute X" is also true of a function that does not exist, of a typo in a
-- signature, and of a role that holds nothing at all. Each would make PLR-01 pass for the wrong
-- reason.
select ok(has_function_privilege('authenticated', 'public.trz_has_any(uuid, text[])', 'EXECUTE'),
  'PLR-07: and authenticated DOES hold EXECUTE on a comparable public function in the same database, so PLR-01 and PLR-02 are refusals of a real privilege rather than a role that holds nothing or a signature that resolves to nothing');

select * from finish();
ROLLBACK;
