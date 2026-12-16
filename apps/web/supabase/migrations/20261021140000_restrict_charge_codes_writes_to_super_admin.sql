-- =====================================================
-- FIX: any signed-in user could INSERT into and UPDATE the global
-- charge-code catalogue, public.charge_codes
--
-- Found by the 21 October 2026 charge-code audit and reproduced on a
-- migrated database before this change: an ordinary member of a normal
-- team account, and a user in an LSP account, could both INSERT a new
-- charge code and UPDATE the name, segment or number of an existing one
-- straight through PostgREST.
--
-- 20250617120015_make_service_types_charge_codes_global.sql created
--
--   charge_codes_insert_global  FOR INSERT TO authenticated WITH CHECK (true)
--   charge_codes_update_global  FOR UPDATE TO authenticated USING (true)
--
-- and granted INSERT, UPDATE, SELECT on the table to authenticated. Only
-- DELETE was limited to is_super_admin(). No later migration touched these
-- policies. docs/business/06-charge-codes-templates-tax.md section 2 says
-- the catalogue is super-admin-owned; that was enforced only in the admin
-- server actions (apps/web/app/admin/charge-codes/_lib/charge-codes-actions.ts).
--
-- Why it matters: the table is the canonical billing-line vocabulary. Every
-- tenant's rate cards, charge templates, vendor charge-code mappings and
-- invoice audit (rate-validation.service.ts translateChargeCode) read it, so
-- one tenant's user could rename or renumber a code and change what another
-- tenant's invoice lines are matched against, or plant a code.
--
-- WHAT THIS MIGRATION DOES
--
--   1. Replaces both write policies with public.is_super_admin() checks.
--      INSERT gets WITH CHECK; UPDATE gets USING and WITH CHECK, so an
--      ordinary user matches no row at all. The check does not depend on the
--      row, so the WITH CHECK only repeats the USING. The call is written as
--      (select public.is_super_admin()) so Postgres evaluates it once per
--      statement rather than once per row; the restrictive policies use the
--      same form.
--
--      What is_super_admin() actually checks (20251207002214): the JWT
--      app_metadata role is 'super-admin' AND the user's NEWEST row in
--      auth.sessions has aal = 'aal2'. It does not look at the session that
--      is making the request. It is the same function the admin server actions
--      already call as their own gate (adminAction -> isSuperAdmin ->
--      rpc('is_super_admin') on the signed-in user's client), so the database
--      now refuses exactly the callers the application already refused; no
--      caller that reached the write through the admin screens can be turned
--      away by this. is_super_admin() itself is not changed here.
--
--   2. Adds three RESTRICTIVE policies, one each for INSERT, UPDATE and DELETE,
--      TO public, each requiring (select public.is_super_admin()).
--
--      Why restrictive: the production grants and policies on this table were
--      applied by hand and are not in the repository, so nobody working from the
--      repository can read them. Permissive policies OR together, so replacing
--      two permissive policies by name only closes the hole if production holds
--      nothing else. A hand-made permissive policy there (for example FOR ALL
--      TO public USING (true)) would OR with the two super-admin policies above
--      and leave every write open. Restrictive policies AND with the result of
--      all permissive ones, so whatever permissive policy production carries,
--      a write still needs is_super_admin() to be true. TO public is deliberate:
--      the restriction then also covers anon and any other role that is subject
--      to row level security. service_role and the table owner bypass row level
--      security and are unaffected, which is what the seeds and the migrations
--      rely on. No grant is added or revoked for INSERT, UPDATE or DELETE.
--
--   3. Keeps the SELECT policy (every authenticated user reads the catalogue)
--      and the existing DELETE policy (is_super_admin()) as they are. The new
--      restrictive DELETE policy only narrows DELETE further for any other
--      permissive DELETE policy that may exist in production.
--
--   4. Keeps the INSERT, UPDATE and SELECT grants to authenticated. They are
--      NOT revoked on purpose: the admin server actions run on the signed-in
--      user's own client (getSupabaseServerClient), not the service role, so
--      the super admin reaches the table through those grants and the
--      policies above are the only gate. Revoking them would break
--      /admin/charge-codes create, edit and CSV import.
--
--   5. Revokes TRUNCATE from anon and authenticated. Row level security does
--      not govern TRUNCATE, it is a table privilege, and the production grants
--      on this table were applied by hand and are not in the repository, so
--      they cannot be read from here. REVOKE is idempotent and a no-op where
--      the privilege is already absent. Nothing in the application truncates
--      this table. A Supabase project normally grants ALL on a new public table
--      to anon, authenticated and service_role through default privileges, so
--      there authenticated probably holds TRUNCATE and this REVOKE is what
--      removes it; the clean-room harness never granted it. Unverified here.
--
--   DELETE grants are deliberately NOT touched. The existing delete policy is
--      is_super_admin(), and the migrations only ever granted DELETE to
--      service_role (20250617120015 line 132). On the clean-room harness, which
--      is built from migrations alone, authenticated therefore holds no DELETE
--      and a super admin's delete from the user client is refused with
--      "permission denied". A Supabase project normally grants ALL on new public
--      tables to authenticated through default privileges, so production
--      probably holds the grant and a super admin's delete probably works there.
--      That is unverified, and changing it would be a capability change, not
--      part of closing this hole. The restrictive DELETE policy added here only
--      ever narrows who may delete.
--      Still open, unchanged by this migration and needing a read of production:
--      a super admin delete cascades, as table owner, into
--      vendor_charge_code_mappings, partner_charge_code_markups and
--      subcontractor_charge_code_markups (ON DELETE CASCADE) and sets
--      charge_template_deviations.charge_code_id to NULL (ON DELETE SET NULL,
--      20251201023049), and whether that is wanted has not been decided.
--
-- WHAT IS UNAFFECTED
--
--   * Seeds and other migrations insert as the table owner and are not
--     subject to RLS (the table is not FORCE ROW LEVEL SECURITY). Verified
--     by the survey: the only INSERT or UPDATE statements against
--     charge_codes outside the admin actions are the migration seeds
--     20250708200000, 20250731042214, 20250803124345, 20250713120000 and
--     seeds/seed.sql, all owner-run. No trigger or function body writes to
--     the table, and no edge function, API route, rate-card upload, invoice
--     flow or LSP flow writes to it: they only read (the rate-card upload
--     looks up code 9999 and writes a NULL charge_code_id if it is absent,
--     it does not create it).
--   * service_role bypasses RLS.
--
-- NOT DONE HERE (recorded, not fixed; see the PR description)
--
--   Four other global catalogue tables have permissive write policies. Their
--   writers are admin-only today. Each needs its own migration and test.
--     units_of_measurement  INSERT true, UPDATE true, DELETE USING true
--     container_sizes       INSERT true, UPDATE true, DELETE USING true
--     locations             INSERT true, UPDATE true, DELETE USING true
--     service_types         INSERT true, UPDATE true; DELETE is_super_admin()
--
-- Declarative schema: charge_codes is not in apps/web/supabase/schemas, so
-- there is no schema file to keep in step. Rollback note:
-- docs/migrations-rollback/20261021140000_restrict_charge_codes_writes_to_super_admin.down.sql
-- =====================================================

-- The old policies under their original names, and the new ones for re-runs.
DROP POLICY IF EXISTS "charge_codes_insert_global" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_update_global" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_insert_super_admin" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_update_super_admin" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_insert_restrictive_super_admin" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_update_restrictive_super_admin" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_delete_restrictive_super_admin" ON public.charge_codes;

CREATE POLICY "charge_codes_insert_super_admin" ON public.charge_codes
    FOR INSERT TO authenticated
    WITH CHECK ((select public.is_super_admin()));

CREATE POLICY "charge_codes_update_super_admin" ON public.charge_codes
    FOR UPDATE TO authenticated
    USING ((select public.is_super_admin()))
    WITH CHECK ((select public.is_super_admin()));

-- RESTRICTIVE policies AND with every permissive policy, including any hand-made
-- one in production that this repository cannot see. See point 2 above.
CREATE POLICY "charge_codes_insert_restrictive_super_admin" ON public.charge_codes
    AS RESTRICTIVE FOR INSERT TO public
    WITH CHECK ((select public.is_super_admin()));

CREATE POLICY "charge_codes_update_restrictive_super_admin" ON public.charge_codes
    AS RESTRICTIVE FOR UPDATE TO public
    USING ((select public.is_super_admin()))
    WITH CHECK ((select public.is_super_admin()));

CREATE POLICY "charge_codes_delete_restrictive_super_admin" ON public.charge_codes
    AS RESTRICTIVE FOR DELETE TO public
    USING ((select public.is_super_admin()));

-- TRUNCATE is a table privilege that RLS does not govern. See point 5 above.
REVOKE TRUNCATE ON public.charge_codes FROM anon, authenticated;

COMMENT ON TABLE public.charge_codes IS
    'Global charge codes master data - shared across all accounts. Readable by every authenticated user; INSERT, UPDATE and DELETE are limited by RLS to a super admin as is_super_admin() defines it (JWT role claim plus the user''s newest auth.sessions row at aal2).';
