-- dom097 · `seed_default_supplier_identity` stops being a cross-account write primitive.
--
-- Found by TRZ-RDY while building the tenant provisioner, and recorded by it as `DEF-04` rather
-- than fixed, because 076 was another lane's file in the same wave. Its own words:
--
--     "it is granted to authenticated and takes any account id, so any signed-in session can
--      write the 12 placeholder supplier rows into any account that has none"
--
-- Measured, not inferred: the function is SECURITY DEFINER with `search_path = ''`, `revoke all
-- ... from public` followed by `grant execute ... to authenticated, service_role`, and its only
-- argument is the target account id. There is no membership check anywhere in it.
--
-- Migration 075 made writing `public.tenant_config` a `tenant_settings.manage` act, enforced by
-- three policies. A SECURITY DEFINER function granted to `authenticated` runs as the function's
-- owner, so RLS on `tenant_config` never applies to what it writes: 076 was a hole straight
-- through 075, opened four migrations after it in the same wave. RDY's `trz_provision_tenant`
-- carries its own gate BEFORE it chains the four seeders precisely so the hole is not reachable
-- through the provisioner, but that closes one route, not the function.
--
-- The fix is the one RDY described and could not take: make it INVOKER and let 075 decide. It is
-- ALTER rather than CREATE OR REPLACE deliberately - the body is correct and re-typing a body to
-- change one property is how a body quietly drifts from the one that was reviewed.
--
-- What changes for each caller:
--   * `trz_provision_tenant` (096)  - unaffected in substance. It is INVOKER already and gates on
--                                     `tenant_settings.manage` before calling, so a caller that
--                                     passes its gate also passes 075's policies.
--   * the demo seed                 - runs as superuser, which is not subject to RLS.
--   * a signed-in session with no   - was: 12 rows written into an account it has no relationship
--     relationship to the account     with. Now: 075's policies match no row and it writes 0.
--
-- The other three seeders (004, 011, and the charge-tax one) are already INVOKER. This makes the
-- set consistent, which is worth as much as the fix: "the provisioning functions are INVOKER" is
-- a sentence somebody can check, where "three of the four are" is one nobody will.

alter function public.seed_default_supplier_identity(uuid) security invoker;

comment on function public.seed_default_supplier_identity(uuid) is
  'dom076, made INVOKER by dom097. Writes the 12 placeholder supplier.* rows for an account that has none, and never overwrites. INVOKER on purpose: migration 075 gates writes to tenant_config on tenant_settings.manage, and as DEFINER this function bypassed that gate for any account id a signed-in session could name.';
