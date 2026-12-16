-- =====================================================================================================================
-- public.toggle_rate_card_archive(uuid, boolean): no longer executable by a signed-in user, search_path pinned
--
-- WHY. The function (20250711000000_consolidated_notification_approval_system.sql) is SECURITY DEFINER with no
-- search_path, and EXECUTE was held by PUBLIC (the default) and granted to authenticated. When called to unarchive
-- (p_archive false) it sets approval_status to 'approved' and is_active to true on ANY card of the account, whatever
-- the card's status, and it asks only for rate_cards.manage on the card's account. A member who holds
-- rate_cards.manage but not rate_cards.approve (invoice_admin is one) could therefore turn a draft, a rejected or an
-- expired card into an approved, active one through it, which the column guard in
-- 20261127150000_guard_rate_card_approval_columns.sql refuses for a direct update. A definer function runs as its
-- owner, so that guard returns at once inside it: it has to be closed here.
--
-- WHAT THIS CHANGES
--   1. EXECUTE is revoked from PUBLIC, anon and authenticated and granted to service_role only.
--   2. search_path is pinned to the empty string (ALTER FUNCTION; the body is not redefined). Its body already
--      schema-qualifies every table and function it uses; the unqualified calls left are pg_catalog's.
--
-- WHY REVOKE AND NOT REPAIR. No application code calls it: the repository was searched for the name (the only
-- hits are the migration that created it, the generated types, and tests), and archive and reactivate in the app are
-- a direct update of is_active on an approved card, which the column guard admits for the party that owns the card.
-- Repairing a function nothing calls (restrict it to cards that are archived now, restore the previous status, ask for
-- rate_cards.approve) would keep a second path to the same columns alive for no caller. If an archive function is
-- wanted again it should be written with its own tests.
--
-- ROLLBACK: docs/migrations-rollback/20261127150099_revoke_toggle_rate_card_archive.down.sql
-- =====================================================================================================================

REVOKE ALL ON FUNCTION public.toggle_rate_card_archive(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_rate_card_archive(uuid, boolean) TO service_role;

ALTER FUNCTION public.toggle_rate_card_archive(uuid, boolean) SET search_path = '';

DO $$
DECLARE
  v_fn regprocedure := 'public.toggle_rate_card_archive(uuid, boolean)'::regprocedure;
BEGIN
  IF pg_catalog.has_function_privilege('authenticated', v_fn, 'EXECUTE')
     OR pg_catalog.has_function_privilege('anon', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'toggle_rate_card_archive is still executable by a signed-in or anonymous role';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid = v_fn AND p.proconfig @> ARRAY['search_path=""']
  ) THEN
    RAISE EXCEPTION 'toggle_rate_card_archive does not carry an empty search_path';
  END IF;
END
$$;
