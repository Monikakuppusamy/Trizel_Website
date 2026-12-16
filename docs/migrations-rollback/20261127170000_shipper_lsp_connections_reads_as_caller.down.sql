-- Rollback of 20261127170000_shipper_lsp_connections_reads_as_caller.sql
--
-- Returns public.shipper_lsp_connections to reading as its owner: the security_invoker option is removed and the view
-- is checked against the row level security of the tables underneath it as the owner of the view, not as the signed-in
-- user. Run it deliberately; it takes the view out of the tenant read standard (every view in public reads as the
-- caller, docs/database/01-data-model.md).
--
-- Also:
--   * get_shipper_lsp_connections is restored to the body 20260418010841_fix_vendor_listing_use_vendor_name.sql left
--     (CREATE OR REPLACE keeps its EXECUTE grant), without the outside-party check;
--   * get_lsp_shipper_connections(uuid) is dropped. After this the dashboard's LSP counts read 0, 0, 0 until
--     dashboard-data.loader.ts is reverted too: its call to the function returns an error, which the loader logs;
--   * the sentence the migration added to the view comment is removed, and the rest of the comment is left as it is.
--
-- NOT restored: the SELECT the migration revoked from anon. Whether anon held it before depends on the project's
-- default privileges and is not recorded in the repository, so this file does not grant it back.

alter view public.shipper_lsp_connections reset (security_invoker);

drop function if exists public.get_lsp_shipper_connections(uuid);

CREATE OR REPLACE FUNCTION public.get_shipper_lsp_connections(p_shipper_account_id uuid)
RETURNS TABLE (
  lsp_id uuid,
  lsp_name text,
  lsp_picture_url text,
  lsp_email text,
  connection_type text,
  is_active boolean,
  created_at timestamptz,
  relationship_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.has_role_on_account(p_shipper_account_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  RETURN QUERY
  SELECT
    slc.lsp_id,
    slc.lsp_name,
    slc.lsp_picture_url,
    slc.lsp_email,
    slc.connection_type,
    slc.is_active,
    slc.created_at,
    slc.relationship_id
  FROM public.shipper_lsp_connections slc
  WHERE slc.shipper_id = p_shipper_account_id
  ORDER BY slc.created_at DESC;
END;
$$;


do $$
declare
  v_comment text := obj_description('public.shipper_lsp_connections'::regclass, 'pg_class');
  v_sentence constant text :=
    ' Reads as the signed-in user (security_invoker = true): the policies on the tables underneath decide which '
    'connections a caller reads. A migration that re-creates this view must keep security_invoker = true.';
begin
  if v_comment is not null and position(v_sentence in v_comment) > 0 then
    execute format('comment on view public.shipper_lsp_connections is %L', replace(v_comment, v_sentence, ''));
  end if;
end
$$;
