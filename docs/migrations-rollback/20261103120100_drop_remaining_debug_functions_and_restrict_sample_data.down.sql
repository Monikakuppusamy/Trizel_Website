/*
 * Rollback for 20261103120100_drop_remaining_debug_functions_and_restrict_sample_data.sql
 *
 * Almost nothing is put back, on purpose.
 *
 * 1. public.debug_approval_request(uuid) and public.debug_current_user_info() are intentionally
 *    NEVER restored. They exist only in migrations_backup, not in the applied migration chain, so
 *    a database built from the chain never had them. Recreating them here would ADD a hole there:
 *    debug_approval_request was granted to PUBLIC and returns an approver's email for a magic
 *    token. If the Dev database really did hold them and they are wanted back, take the text from
 *    migrations_backup/june29_invoice_approval/20250629120008_fix_approval_magic_link_access.sql
 *    and migrations_backup/july15_rate_card_submission/20250715000015_fix_rate_card_permissions_safe.sql
 *    and apply it by hand, knowing what it opens.
 *
 * 2. The REVOKE of EXECUTE on public.create_sample_invoice_data(uuid),
 *    public.seed_sample_exchange_rates(uuid) and public.import_sample_rate_cards(uuid, integer)
 *    from PUBLIC, anon and authenticated is not undone: no application path calls any of them as
 *    a signed-in user, and re-granting would only widen exposure. The grant to service_role is
 *    left in place.
 *
 * 3. public.import_sample_rate_cards(uuid, integer) is put back to its original body (no p_count
 *    cap and no SET search_path), from 20250629000000_consolidated_invoice_approval_system.sql
 *    PART 8. Remove this part to keep the cap and the search_path while undoing the rest.
 *    CREATE OR REPLACE keeps its owner and the privileges it has now (service_role only).
 */

CREATE OR REPLACE FUNCTION public.import_sample_rate_cards(
  p_account_id uuid,
  p_count integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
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
