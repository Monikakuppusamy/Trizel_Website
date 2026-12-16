-- =====================================================
-- TRZ-315: debug functions must not ship.
--
-- TRZ-315 removes the debug and test routes from apps/web. Two debug functions in public stay
-- reachable after that, because PostgREST serves every function a role can execute at
-- /rest/v1/rpc/<name>. Removing the route that called a function does not remove the function.
--
-- 1. public.debug_vendor_rate_card_access(uuid, uuid)
--    Created by 20250111131000_add_vendor_access_debug_function.sql as SECURITY DEFINER and
--    granted to authenticated. It takes the user id as an argument (defaulting to auth.uid()) and
--    never checks the caller against it or against the rate card. Because it runs as its owner,
--    RLS does not apply, so any signed-in user could read another tenant's rate card name and
--    status, the shipper and vendor account names and ids, and any user's account memberships.
--    Its only caller was app/api/debug-vendor-access, deleted in the same change.
--
-- 2. public.debug_line_item_validations(uuid)
--    Created by 20250624120028_fix_invoice_validation_summary.sql as SECURITY INVOKER, so RLS on
--    line_item_validations and invoice_validation_results still applies to it. It exposes
--    nothing a caller cannot already read; it is dropped because it is a debug helper with no
--    caller, not because it leaks.
--
-- Nothing else depends on either function: no view, trigger, policy or other function calls
-- them, and no application code does. If one did, DROP without CASCADE would fail here rather
-- than take the dependant with it.
--
-- The rollback is docs/migrations-rollback/20261103120000_drop_debug_rpc_functions.down.sql.
-- =====================================================

DROP FUNCTION IF EXISTS public.debug_vendor_rate_card_access(uuid, uuid);

DROP FUNCTION IF EXISTS public.debug_line_item_validations(uuid);
