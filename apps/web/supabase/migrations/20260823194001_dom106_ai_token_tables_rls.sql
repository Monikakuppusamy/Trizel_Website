-- =====================================================
-- Atomic task: close the row level security gap on the two AI token tables
--
-- Scope: public.ai_token_usage and public.ai_provider_api_keys ONLY.
--
-- WHY THIS FILE EXISTS
-- Both tables belong to the platform migration
-- 20251124204140_create_ai_token_tracking.sql. That file creates them at its lines 48
-- and 79, enables RLS at its lines 189 and 190, and writes four policies after that.
-- It never reaches line 189 on a database without pgsodium: line 107 is
-- "create extension if not exists pgsodium" and the file aborts there under
-- ON_ERROR_STOP, leaving the two tables created and bare. Measured on a clean-room
-- database 9 Oct 2026: relrowsecurity = f, zero policies, and zero privileges to
-- authenticated on both. No later migration disables RLS on either table; every
-- DISABLE ROW LEVEL SECURITY in the migration set was read, and the three that exist
-- name service_types, charge_codes and locations.
--
-- The state on the hosted project, where pgsodium does exist, is NOT known. This
-- repository holds no credential for that project and has never deployed to one; the
-- evidence is in domestic/docs/SEC-finding-env-tolerated-security-gap.md, which also
-- carries the check the founder still owes. This file is therefore written to be
-- correct either way, and is idempotent:
--   · where the platform file aborted, it supplies the RLS that file intended;
--   · where the platform file completed, "enable row level security" is a no-op, and
--     these policy names do not collide with the platform's four, so nothing already
--     in place is replaced, widened or weakened.
--
-- WRITE PATHS: none, so nothing is registered in trz_write_paths. Neither table is
-- reachable from an HTTP route. Both are written by the invoice processing Edge
-- Functions through the service-role client, which carries bypassrls and therefore
-- needs no policy of its own (verified: domestic/migrations/shim/supabase-shim.sql
-- line 29 creates service_role with bypassrls, and the clean room agrees).
-- =====================================================

alter table public.ai_token_usage       enable row level security;
alter table public.ai_provider_api_keys enable row level security;

-- ─────────────────────────────────────────────────────────────────────────────────────
-- public.ai_token_usage · metered consumption, per invoice. An account may read its
-- own; it may not edit it.
-- ─────────────────────────────────────────────────────────────────────────────────────
create policy "ai_token_usage_select_policy" on public.ai_token_usage
  for select using (
    account_id = (select auth.uid()) or
    public.has_role_on_account(account_id)
  );

-- Deliberately NO insert, update or delete policy on either table. RLS denies by
-- default, so the ABSENCE of a policy is the refusal, and it is the refusal we want: a
-- tenant must not be able to fabricate or erase the usage it is billed for, and must
-- not be able to write an API key row. This is the platform migration's own split, kept
-- rather than widened: its "ai_token_usage_read" was SELECT to authenticated and every
-- write it allowed went to service_role or a super admin. The canonical four-verb
-- domestic shape (dom001 and its siblings) is the right default for a table the tenant
-- owns and edits; these two are not that.
--
-- One consequence, recorded rather than hidden: a super admin managing API keys through
-- a client session has no policy here either, because the platform's
-- "ai_provider_api_keys_manage" policy is one of the four that never ran. Nothing calls
-- that path today and the AI features are off. Whoever turns them on needs a route and
-- a policy for it, and will find this paragraph.

-- ─────────────────────────────────────────────────────────────────────────────────────
-- public.ai_provider_api_keys · one encrypted provider key per account.
-- ─────────────────────────────────────────────────────────────────────────────────────
create policy "ai_provider_api_keys_select_policy" on public.ai_provider_api_keys
  for select using (
    account_id = (select auth.uid()) or
    public.has_role_on_account(account_id)
  );

-- ─────────────────────────────────────────────────────────────────────────────────────
-- Table privileges. RLS FILTERS rows on top of grants; it does not replace them.
-- Without a grant the authenticated role gets "permission denied" before RLS is
-- consulted, which is how the platform's 68 ungranted tables became
-- domestic/docs/SEC-finding-missing-grants.md.
-- ─────────────────────────────────────────────────────────────────────────────────────
grant select                         on table public.ai_token_usage to authenticated;
grant select, insert, update, delete on table public.ai_token_usage to service_role;

-- COLUMN level, and deliberately not table level. The platform migration's own comment
-- on its read policy says a member should see "that key exists, not the value"; a
-- table-level grant does not deliver that, because it carries encrypted_api_key with
-- it. Naming the columns is what delivers it. encrypted_api_key and nothing else is
-- withheld, so the ciphertext and its nonce never reach a tenant session even if a
-- later policy widens the rows.
grant select (id, account_id, provider, is_active, created_at, updated_at, created_by)
  on table public.ai_provider_api_keys to authenticated;
grant select, insert, update, delete on table public.ai_provider_api_keys to service_role;

comment on policy "ai_token_usage_select_policy" on public.ai_token_usage is
  'dom106 · the canonical account-scoped read. Supplies what 20251124204140 could not reach, because that file aborts on a missing pgsodium extension before its own ENABLE ROW LEVEL SECURITY.';
comment on policy "ai_provider_api_keys_select_policy" on public.ai_provider_api_keys is
  'dom106 · the canonical account-scoped read. Paired with a COLUMN level grant that withholds encrypted_api_key, so a member sees that a key exists without seeing the ciphertext.';
