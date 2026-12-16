-- =====================================================
-- TRZ-315: debug and sample-data functions must not be callable by signed-in or anonymous users.
--
-- 20261103120000_drop_debug_rpc_functions.sql dropped two debug functions. More debug and
-- sample-data functions exist in public, and PostgREST serves every function a role can execute at
-- /rest/v1/rpc/<name>. The repository was searched for callers of each (apps, packages, domestic,
-- supabase migrations, seeds, scripts, tests). This migration acts on five of them.
--
-- DROPPED (no caller anywhere), every overload by name:
--
-- 1. public.debug_approval_request(uuid)
--    Defined in migrations_backup/june29_invoice_approval/20250629120008_fix_approval_magic_link_access.sql
--    (not in the applied chain), SECURITY DEFINER and granted to PUBLIC. For a given magic token it
--    returns the approval request row, including the approver's email address, with RLS bypassed.
--    The approval page no longer calls it (app/approve/page.tsx notes the RPC was removed).
--
-- 2. public.debug_current_user_info()
--    Defined in migrations_backup/july15_rate_card_submission/20250715000015_fix_rate_card_permissions_safe.sql
--    (not in the applied chain), SECURITY DEFINER and granted to authenticated. It returns the
--    caller's own memberships, roles and permissions; nothing calls it.
--
--    A database built only from this chain never had either function, so on such a database these
--    drops remove nothing. They matter on a database that was also given the migrations_backup
--    files by hand (the Dev database's schema dump lists debug_approval_request). The drop is a
--    loop over pg_proc, so any other overload, and any other public.debug_* function, goes too.
--
-- KEPT, EXECUTE LIMITED TO service_role (and the owner, which migrations and the SQL editor use),
-- every overload by name (items 3, 4 and 5):
--
-- 3. public.create_sample_invoice_data(uuid)
--    Created by 20250616120004_invoice-comments-and-seed-data.sql as SECURITY DEFINER with no
--    permission check, so a caller with EXECUTE could seed carriers, organisations, an invoice and
--    audit rows into ANY account id. Its one caller is the manual sample-data script
--    apps/web/scripts/create-sample-data.sql, run by an operator, so it stays.
--
-- 4. public.seed_sample_exchange_rates(uuid)
--    Created by 20250617120009_unlocode_import_functions.sql. It is called by
--    20250617120010_sample_rate_card_data.sql, which runs as the migration owner, so it stays. It
--    inserts and overwrites exchange rates for the account id it is given.
--
--    No migration in the applied chain grants either of these two to anon or authenticated by name.
--    A new function in public is executable by default, through Postgres' PUBLIC grant and, on
--    Supabase, the default privileges on schema public, so the REVOKE below is what closes that.
--    Nothing in the repository grants them to anyone else.
--
-- 5. public.import_sample_rate_cards(uuid, integer)
--    20250629000000_consolidated_invoice_approval_system.sql, SECURITY DEFINER, granted to
--    authenticated. It checks the caller's settings.manage permission on the target account before
--    it inserts, but nothing in the repository calls it (the vendor page button calls
--    import_sample_rate_cards_for_account, below), so it too is revoked from PUBLIC, anon and
--    authenticated and granted to service_role only. Note that it takes its caller from auth.uid(),
--    which is NULL for service_role, so only a session that carries a user's claims can pass its
--    permission check; it is kept for an operator, not for the API. (Its INSERT also names
--    rate_cards.service_type_id, a column the applied chain does not have, so the original body fails
--    with 42703 whatever p_count is; that is part of why nothing calls it, and the body is left as it was.)
--    The function is also replaced, with the same signature and the same body plus two changes:
--    p_count is capped (it was uncapped, so a permitted caller could ask for millions of rows), and
--    SET search_path = '' is added. Every object in the body is schema-qualified (public.has_permission,
--    public.carriers, public.service_types, public.rate_cards, auth.uid()) and the rest are pg_catalog
--    built-ins, so the empty search_path changes nothing it resolves. CREATE OR REPLACE keeps its owner.
--
-- NOT CHANGED, a decision for the product owner:
--
-- 6. public.import_sample_rate_cards_for_account(uuid)
--    Called by apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts from a vendor
--    page button. It checks the caller's permission on the target account, so it is a product
--    feature and stays callable by authenticated. It is defined only in
--    migrations_backup/june29_invoice_approval/20250629120020_import_sample_rate_cards_function.sql,
--    not in the applied chain, so it exists on a database that was given that file and not on one
--    built from the chain alone. Left as it is.
--
-- Whether customers should be able to import sample data at all is the product owner's call.
--
-- The REVOKE is explicit for PUBLIC because a function is executable by PUBLIC by default; anon and
-- authenticated are revoked by name because Supabase also grants them directly. The drops use no
-- CASCADE, so a dependant would fail the migration rather than be taken with it.
--
-- The rollback is docs/migrations-rollback/20261103120100_drop_remaining_debug_functions_and_restrict_sample_data.down.sql.
-- =====================================================

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND (
        p.proname IN ('debug_approval_request', 'debug_current_user_info')
        OR p.proname LIKE 'debug\_%'
      )
  LOOP
    EXECUTE format('DROP ROUTINE IF EXISTS %s', r.signature);
  END LOOP;
END
$$;

-- A function that does not exist is skipped rather than failing the migration. ROUTINE covers a
-- procedure or an aggregate of the same name as well as a function.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'create_sample_invoice_data',
        'seed_sample_exchange_rates',
        'import_sample_rate_cards'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON ROUTINE %s FROM PUBLIC, anon, authenticated', r.signature);
    EXECUTE format('GRANT EXECUTE ON ROUTINE %s TO service_role', r.signature);
  END LOOP;
END
$$;

-- public.import_sample_rate_cards: the body of 20250629000000_consolidated_invoice_approval_system.sql
-- (PART 8), unchanged except for SET search_path = '' and the p_count check after the permission
-- check. The signature, SECURITY DEFINER and owner are unchanged. CREATE OR REPLACE keeps the
-- privileges an existing function has, and gives a new one the defaults, so the REVOKE and GRANT
-- are repeated explicitly below it.
CREATE OR REPLACE FUNCTION public.import_sample_rate_cards(
  p_account_id uuid,
  p_count integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_carrier_id uuid;
  v_service_type_id uuid;
  v_rate_card_id uuid;
  v_created_count integer := 0;
  v_result jsonb;
BEGIN
  -- Check permission (use settings.manage until rate_cards permissions are added)
  IF NOT public.has_permission(auth.uid(), p_account_id, 'settings.manage') THEN
    RAISE EXCEPTION 'You do not have permission to import rate cards';
  END IF;

  IF p_count IS NULL OR p_count < 1 OR p_count > 100 THEN
    RAISE EXCEPTION 'You can import at most 100 sample rate cards at a time';
  END IF;

  -- Get default carrier and service type
  SELECT id INTO v_carrier_id FROM public.carriers LIMIT 1;
  SELECT id INTO v_service_type_id FROM public.service_types WHERE service_type = 'FCL' LIMIT 1;

  -- Create sample rate cards
  FOR i IN 1..p_count LOOP
    INSERT INTO public.rate_cards (
      account_id,
      rate_card_id,
      rate_card_name,
      carrier_id,
      service_type_id,
      base_currency,
      created_by
    ) VALUES (
      p_account_id,
      'SAMPLE-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || LPAD(i::text, 4, '0'),
      'Sample Rate Card ' || i,
      v_carrier_id,
      v_service_type_id,
      CASE WHEN i % 3 = 0 THEN 'EUR' ELSE 'USD' END,
      auth.uid()
    ) RETURNING id INTO v_rate_card_id;

    v_created_count := v_created_count + 1;
  END LOOP;

  v_result := jsonb_build_object(
    'success', true,
    'created_count', v_created_count
  );

  RETURN v_result;
END;
$$;

-- Explicitly after the CREATE OR REPLACE: on a database that did not already have this function,
-- the statement above makes a new one with the default grants (PUBLIC, and on Supabase anon and
-- authenticated), and the loop near the top ran before it existed.
REVOKE ALL ON FUNCTION public.import_sample_rate_cards(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_sample_rate_cards(uuid, integer) TO service_role;
