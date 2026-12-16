-- dom128 · TRZ-199 · enforce dom106's column-level narrowing of public.ai_provider_api_keys.
--
-- WHAT dom106 INTENDED, AND WHY IT DID NOT HOLD EVERYWHERE. dom106 gives `authenticated` SELECT on seven
-- NAMED columns of this table so a tenant session can see that a provider key exists but never reads
-- encrypted_api_key (its own header: "encrypted_api_key and nothing else is withheld, so the ciphertext
-- and its nonce never reach a tenant session even if a later policy widens the rows"). A column grant
-- cannot narrow a TABLE-level grant, and dom106 revokes nothing. Wherever `authenticated` already holds
-- table-level SELECT on this table, the named columns withhold nothing and encrypted_api_key is readable
-- by any session that passes the row policy (has_role_on_account on the account).
--
-- MEASURED, 18 Oct 2026, on the Engine's Trizel database (it has pgsodium, so the platform migration
-- 20251124204140 completes and enables RLS): the rehearsal baseline, which runs GRANT-BRIDGE.sql after the
-- platform migrations, gives `authenticated` table-level SELECT, INSERT, UPDATE and DELETE on this table.
-- The first domestic apply left that table-level SELECT in place; the second apply, after a reverse that
-- clears it, ended with column-level grants only. That difference is what the reverse rehearsal reported
-- as "the second apply produced a different schema from the first" on every Engine run from 16 Oct.
-- cleanroom-verify.sh runs the bridge AFTER the migrations and its column clause skips this table, so the
-- clean room never saw the exposure. The rehearsal's OTHER ten differences (baseline-only grants removed
-- by the dom106 reverse, step 6) are a separate cause and are TRZ-198's, not this file's.
--
-- WHAT THIS CHANGES IN ACCESS. `authenticated` loses table-level SELECT on this one table and keeps SELECT
-- on exactly the seven columns dom106 names. In an environment that already had only column-level grants
-- (a fresh build in the right order) nothing changes. In one that had table-level SELECT, a signed-in
-- session can no longer read encrypted_api_key. Refused with 42501 for ANY authenticated session, super
-- admins included: `select *`, a PostgREST .select() with no column list, .insert(...).select(), and an
-- upsert whose ON CONFLICT DO UPDATE reads excluded.encrypted_api_key (a read of the column). The platform's
-- own ai_provider_api_keys_manage policy expects super admins to write keys from a client session; nothing in
-- this repository does, and the callers that exist (packages/token-usage api-key-resolver.ts and the
-- process-incoming-emails and process-invoice edge functions) read the key through the SECURITY DEFINER
-- function get_ai_provider_api_key, which runs as its owner and is unaffected. service_role is untouched, and so are
-- the INSERT, UPDATE and DELETE privileges: whether `authenticated` should hold those at all is a separate
-- question for the platform's own policies, and only RLS stands between a session and those writes today.
--
-- WHAT IS NOT KNOWN. The hosted project has never had this set applied and this repository holds no
-- credential for it, so whether its `authenticated` role holds the table-level grant is unchecked (the
-- read-only audit the founder still owes). No app, package or edge-function code in this repository reads
-- the table as `authenticated`: the AI features are off and the Edge Functions use the service role.
-- Anything outside this repository that selects every column of this table as a signed-in user would now
-- be refused, which is the intended outcome and the first thing to look for if something does.
--
-- ORDER, AND WHY A REVOKE THEN A GRANT. A table-level REVOKE also clears the column-level grants of the same
-- privilege (verified against the catalogues 9 Oct 2026, see the dom106 reverse's 2d comment), so the seven
-- columns are granted again straight after. Both statements are idempotent and safe to re-run.
--
-- THE RESULT IS CHECKED. A REVOKE removes only a grant made by the role running it (or by the owner when a
-- superuser runs it). It does nothing about SELECT that `authenticated` holds through PUBLIC or from another
-- grantor, and would finish cleanly while the ciphertext stayed readable. So the last statement asks the
-- catalogue, which counts those paths, and stops the migration if the answer is still yes. It does not count a
-- grant on a role that `authenticated` is only a member of: the role is NOINHERIT in the clean room, so a session
-- running as `authenticated` cannot use such a grant without SET ROLE.
--
-- TO PUT IT BACK (not recommended): grant select on table public.ai_provider_api_keys to authenticated;
--
-- THIS FILE'S REVERSE. The per-file reverse is a true no-op: the generator has no rule for a REVOKE or for a
-- column grant, so it says NOTHING TO DROP, and its header says in so many words that it does not put the
-- revoked privilege back (the generator used to write that it "puts the schema back exactly as it was
-- beforehand", which was false for this file, and now words revoke-only files differently). That differs from
-- dom106's, which revokes its own grants. A rollback should only ever leave less access, never more, so a no-op
-- is the safe way to be wrong. Where the platform migration completed and `authenticated` held the table-level
-- SELECT (the Engine), the per-file rehearsal of this one file is therefore expected to fail: the apply took the
-- grant away and the reverse puts nothing back. Simulated on a Mac without pgsodium by granting the privilege
-- first, it fails with 8 differences (the SELECT, and the seven column grants it had been hiding); see
-- domestic/docs/CLEANROOM.md, "Files whose reverse puts nothing back". The combined rehearsal does not depend on
-- this reverse; its step 4b checks the effect of this file directly (scripts/apply-reverse-rehearsal.sh), and
-- packages/domain/tests/aiProviderKeysColumnOnly.test.ts checks in the clean room that the revoke is still there.

revoke select on table public.ai_provider_api_keys from authenticated;

grant select (id, account_id, provider, is_active, created_at, updated_at, created_by)
  on table public.ai_provider_api_keys to authenticated;

do $$ begin
  if has_table_privilege('authenticated', 'public.ai_provider_api_keys', 'SELECT') then
    raise exception 'dom128: authenticated still holds table-level SELECT on public.ai_provider_api_keys after the revoke, so encrypted_api_key is readable. It comes from another grantor, from PUBLIC, or from a role authenticated inherits. Find it with \dp and revoke it there.'
      using errcode = '42501';
  end if;
end $$;
