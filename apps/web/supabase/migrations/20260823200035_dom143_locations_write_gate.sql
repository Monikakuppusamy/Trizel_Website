-- dom143 · TRZ-098 · only a super admin writes the platform-wide location list, public.locations, directly.
--
-- THE RULE. public.locations is one global list (20250624120001_locations_global_migration.sql dropped its account_id), read
-- by every tenant: rate cards, shipments, the domestic airport picker. A row belongs to no account, so "a permitted role
-- within the account" cannot be said of it. Writing it directly is therefore a platform job: a super admin, as
-- public.is_super_admin() defines it (the JWT role claim and the user's newest auth.sessions row at aal2, 20251207002214).
-- An account's own staff reach the list through public.trz_upsert_domestic_airport (dom065), which is SECURITY DEFINER and
-- checks reference_data.manage on that account itself. It is unchanged, and so is the domestic admin screen built on it.
--
-- WHAT THIS DOES NOT COVER. trz_upsert_domestic_airport inserts Indian airport rows and updates their description, city,
-- state and is_active. Those rows are part of the same global list, so a reference_data.manage holder on one account
-- (owner, lsp_owner, lsp_management, lsp_account_manager, dom061) changes them for every tenant. Whether an account's staff
-- may maintain the shared airport list, or only a super admin may, is a product decision that is open; this migration
-- closes direct writes only, and plt_locations_write_gate.test.sql LW-10 records that the door still works.
--
-- WHAT WAS THERE. 20250624120001 created locations_insert_global, locations_update_global and locations_delete_global, each
-- TO authenticated and unconditional ("will be restricted to super admin later", its comment says), and no later migration
-- touched them. plt_cost_visibility.test.sql LOC-01 recorded that, and dom064's header explains why the domestic module left
-- it open at the time.
--
-- THE POLICIES. Three RESTRICTIVE policies, one each for INSERT, UPDATE and DELETE, TO public, each requiring
-- (select public.is_super_admin()), written the way 20261021140000 (TRZ-279) gates public.charge_codes. Restrictive policies
-- AND with every permissive one, so the three permissive policies above keep their names and stop mattering, and a
-- permissive policy added by hand in a hosted project, which this repository cannot see, cannot reopen the table either.
-- TO public makes the gate cover anon and every other role subject to row level security. The SELECT policy is untouched:
-- every signed-in user still reads the list.
--
-- TRUNCATE. Row level security does not govern it; it is a table privilege. The migrations never granted it, but a hosted
-- Supabase project grants ALL on a new public table through default privileges, so it is revoked from anon and authenticated
-- here. REVOKE is a no-op where it is already absent.
--
-- WHO IS UNAFFECTED. Measured on this tree:
--   * the super-admin screen (apps/web/app/admin/locations) writes with the service-role client, which bypasses row level
--     security; its actions now also require a super admin themselves (adminAction, the same change set);
--   * trz_upsert_domestic_airport is SECURITY DEFINER and runs as the table owner (see WHAT THIS DOES NOT COVER);
--   * admin_import_unlocode_file is SECURITY DEFINER with no permission check of its own. It is safe because dom117 revoked
--     EXECUTE on it from authenticated, so only the service role calls it;
--   * migrations and seeds run as the owner (the table is not FORCE ROW LEVEL SECURITY);
--   * no other application code, edge function or route writes public.locations. public.import_unlocode_csv is SECURITY
--     INVOKER and writes it; nothing in the application calls it. For a caller who is not a super admin the gate refuses each
--     row, but the function catches the error per line and returns success with an errors[] list, so it writes nothing
--     without raising. It is still granted to authenticated; revoking that, as dom117 did for its wrapper, is a follow-up.
--
-- REVERSE. Generated (domestic/scripts/generate-reverse.py). It drops the three policies, which puts the table back exactly as
-- 20250624120001 left it, and does not grant TRUNCATE back.

create policy locations_write_gate_insert on public.locations
  as restrictive for insert to public
  with check ((select public.is_super_admin()));

create policy locations_write_gate_update on public.locations
  as restrictive for update to public
  using ((select public.is_super_admin()))
  with check ((select public.is_super_admin()));

create policy locations_write_gate_delete on public.locations
  as restrictive for delete to public
  using ((select public.is_super_admin()));

revoke truncate on table public.locations from anon, authenticated;
