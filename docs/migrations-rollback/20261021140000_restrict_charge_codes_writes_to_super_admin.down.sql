/*
 * Rollback for 20261021140000_restrict_charge_codes_writes_to_super_admin.sql
 *
 * WARNING: this restores the hole. After it runs, any signed-in user can INSERT
 * into and UPDATE public.charge_codes again, and the restrictive policies that
 * would hold even against a hand-made permissive policy in production are gone.
 * Use it only to back out a deploy that broke an admin flow, and re-apply the
 * migration (or an equivalent) afterwards.
 *
 * It recreates the two original policies from the text in the repository
 * (20250617120015). If production's policies of those names had been edited by
 * hand, this does not restore that earlier state.
 */
DROP POLICY IF EXISTS "charge_codes_insert_restrictive_super_admin" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_update_restrictive_super_admin" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_delete_restrictive_super_admin" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_insert_super_admin" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_update_super_admin" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_insert_global" ON public.charge_codes;
DROP POLICY IF EXISTS "charge_codes_update_global" ON public.charge_codes;

CREATE POLICY "charge_codes_insert_global" ON public.charge_codes
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "charge_codes_update_global" ON public.charge_codes
    FOR UPDATE TO authenticated USING (true);

COMMENT ON TABLE public.charge_codes IS 'Global charge codes master data - shared across all accounts';

-- The migration also ran REVOKE TRUNCATE ON public.charge_codes FROM anon, authenticated.
-- That is NOT undone here: no application path truncates this table, and re-granting
-- TRUNCATE (which RLS does not govern) would only widen exposure. No grant was added
-- by the migration, so there is nothing else to revert. The existing
-- charge_codes_delete_global and charge_codes_select_global policies were never
-- touched by the migration and are left as they are.
