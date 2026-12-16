-- ============================================================================
-- AT-PLT-017 · dom117's three platform revokes, asserted AFTER the grant bridge · pgTAP
-- ============================================================================
-- WHAT THIS FILE EXISTS TO PROVE, and why it could not have existed a day earlier.
--
-- dom117 withdraws EXECUTE from `authenticated` on three platform SECURITY DEFINER writes that
-- check no permission and that nothing in this repository calls. An earlier draft of that
-- migration argued at length that a pgTAP suite COULD NOT assert the revoke: cleanroom-verify.sh
-- step 5 ran `grant execute on all functions in schema public to authenticated, anon,
-- service_role` as test plumbing, step 6 runs every suite after it, so `authenticated` had the
-- privilege back before any suite could look. That was true when it was written. PR #73 then
-- removed the blanket line and bounded the function grants to migrations/grants/GRANT-BRIDGE.sql,
-- which grants only what the migrations have not already decided - so the revoke now survives into
-- step 6 and this file is possible.
--
-- THE POSITION IN THE RUN IS THE WHOLE POINT. This suite runs in step 6, which is AFTER step 4's
-- grant bridge. That ordering is what makes it an assertion about the end state a real deployment
-- has, rather than about what one statement in one migration did. And it is what would have caught
-- the version of dom117 that nearly shipped:
--
--   A BARE REVOKE LEAVES AN ACL HOLDING NOTHING BUT THE OWNER, and the bridge repairs exactly that
--   shape - its own header names the ambiguity it cannot resolve, since an owner-only ACL is
--   indistinguishable in pg_proc from one production never granted. Measured against the bridge's
--   own selection predicate on a scratch database: after a bare revoke it reports
--   `decided=false, needs_grant=true` and GRANTS EXECUTE BACK TO authenticated. The bare-revoke
--   dom117 would therefore have been undone at step 4, read 84 at step 4b, and failed its own
--   ceiling. dom117 grants `service_role` precisely so the ACL names a grantee and the bridge reads
--   the revoke as a decision. PLR-01..03 are what catch its absence; PLR-04..06 record the
--   mechanism and CANNOT catch it, for the reason their own section header gives.
--
-- NO FIXTURES, NO ROLES CREATED, NOTHING WRITTEN. Every assertion reads a catalogue through
-- has_function_privilege, so this suite is order-independent, needs no seed, and mutates nothing.
-- It does not call any of the three functions: two of them WRITE (a cascading delete and a billing
-- summary) and the third forges an audit_logs row, so proving the refusal by privilege rather than
-- by invocation is both sufficient and the only responsible way to do it.
--
-- WHY has_function_privilege AND NOT A LITERAL ACL COMPARISON. The ACL's text depends on who owns
-- the database (it reads `sr=X/sr` on this host and would read differently elsewhere), so an
-- assertion on the string would be green here and red in CI for a reason that is not about
-- privileges at all. has_function_privilege answers the question the product actually asks.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(9);

-- ── 1 · the three are not executable by `authenticated` ──────────────────────────────────────
-- The surface that had the hole. `authenticated` is the role PostgREST serves a signed-in session
-- as, and it is the only role all three were ever granted to.
select ok(not has_function_privilege('authenticated', 'public.admin_import_unlocode_file(text, uuid)', 'EXECUTE'),
  'PLR-01: authenticated may NOT execute admin_import_unlocode_file. Before dom117 a plain signed-in session got past its function entry entirely - it has no is_super_admin, has_permission, has_role_on_account or auth.uid() check anywhere in its body - and the audit_logs row it writes attributed the import to whatever user id the CALLER passed');
select ok(not has_function_privilege('authenticated', 'public.delete_rate_card_cascade(uuid, uuid)', 'EXECUTE'),
  'PLR-02: authenticated may NOT execute delete_rate_card_cascade, a SECURITY DEFINER cascading DELETE that takes the account as an argument and checks no permission on it');
select ok(not has_function_privilege('authenticated', 'public.send_billing_summary_for_account(uuid)', 'EXECUTE'),
  'PLR-03: authenticated may NOT execute send_billing_summary_for_account');

-- ── 2 · and the grant bridge has NOT handed them back ────────────────────────────────────────
-- This is the assertion with the most value in the file, because the bridge runs at step 4 and
-- this suite at step 6: it is the only thing standing between dom117 and being silently undone.
-- A bare revoke fails here, not at PLR-01, which is why the three PLR-01..03 above are not enough
-- on their own.
select ok(has_function_privilege('service_role', 'public.admin_import_unlocode_file(text, uuid)', 'EXECUTE'),
  'PLR-04: service_role MAY execute it, which is what names a grantee in the ACL and makes GRANT-BRIDGE.sql read dom117''s revoke as a decision rather than as the missing grant it exists to repair. Remove this grant and the bridge reports decided=false and grants authenticated back at step 4');
select ok(has_function_privilege('service_role', 'public.delete_rate_card_cascade(uuid, uuid)', 'EXECUTE'),
  'PLR-05: the same for delete_rate_card_cascade');
select ok(has_function_privilege('service_role', 'public.send_billing_summary_for_account(uuid)', 'EXECUTE'),
  'PLR-06: the same for send_billing_summary_for_account');

-- ── 3 · anon never had it and still does not ─────────────────────────────────────────────────
-- Stated rather than assumed: the product's bootstrap revokes default privileges from anon and
-- authenticated together, so a change that touched one and not the other would be a half-fix.
select ok(not has_function_privilege('anon', 'public.admin_import_unlocode_file(text, uuid)', 'EXECUTE'),
  'PLR-07: anon may NOT execute it either, which was already true before dom117 and is asserted so a future blanket grant cannot quietly change it');

-- ── 4 · the positive control, so the three refusals above are not vacuous ────────────────────
-- "authenticated may not execute X" is also true of a function that does not exist, of a typo in a
-- signature, and of a database where the role holds nothing at all. Each of those would make
-- PLR-01..03 pass for the wrong reason - the decoration family the GST lane paid four green
-- assertions to learn (docs/CLEANROOM.md). So: the functions resolve, and the role does hold
-- EXECUTE on something comparable in the same schema.
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname in ('admin_import_unlocode_file','delete_rate_card_cascade',
                                'send_billing_summary_for_account')), 3,
  'PLR-08: all three functions exist under these exact names, so PLR-01..03 are refusals of something real rather than of a typo');
select ok(has_function_privilege('authenticated', 'public.trz_has_any(uuid, text[])', 'EXECUTE'),
  'PLR-09: and authenticated DOES hold EXECUTE on a comparable public function in the same database, so PLR-01..03 are not just a role that holds nothing');

select * from finish();
ROLLBACK;
