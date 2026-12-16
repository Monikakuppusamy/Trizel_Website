-- =====================================================================================================================
-- public.shipper_lsp_connections reads as the signed-in user (TRZ-559)
--
-- WHAT. Every view in public reads under the platform's tenant read standard: security_invoker = true, so a query
-- through the view is checked against the row level security of the tables underneath it, as the caller. This
-- migration puts public.shipper_lsp_connections under that standard.
--
-- WHAT THIS DOES.
--   1. Sets security_invoker = true with ALTER VIEW, which leaves the columns, the SELECT grant to authenticated and
--      the definition as they are. A signed-in user reads the connections that the policies on vendor_relationships,
--      accounts and accounts_memberships admit to that user: the connections of the accounts the user holds a seat on.
--      What a guest seat on an account reads is set by those policies under ADR-021 decision D9, not by this view.
--   2. Revokes SELECT on the view from anon.
--   3. get_shipper_lsp_connections(p_shipper_account_id) keeps its membership check and also refuses a caller whose
--      seat on that account is an outside party's (public.trz_outside_role_on_account: customer, vendor, partner,
--      subcontractor, and shipper_* on an LSP). Nothing else in it changes.
--   4. Adds get_lsp_shipper_connections(p_lsp_account_id), the LSP-side twin of that function, with the same two checks.
--   5. Adds one sentence to the view comment, and keeps the rest of the comment as it stands.
--
-- READERS. The shipper's Vendors list calls get_shipper_lsp_connections. The dashboard's vendor and customer counts
-- (dashboard-data.loader.ts) call get_shipper_lsp_connections for a shipper and get_lsp_shipper_connections for an LSP,
-- so a count covers every connection of the account on screen, whichever member reads it. Both functions are SECURITY
-- DEFINER, read the view as their owner, and check the caller's seat on the account they are given before they read.
--
-- ORDER. A migration that drops and re-creates this view must say WITH (security_invoker = true) again, or end with the
-- ALTER VIEW above. The test fails when that is not kept:
-- apps/web/supabase/tests/database/shipper-lsp-connections-reads-as-caller.test.sql
--
-- ROLLBACK: docs/migrations-rollback/20261127170000_shipper_lsp_connections_reads_as_caller.down.sql
-- =====================================================================================================================

alter view public.shipper_lsp_connections set (security_invoker = true);

revoke select on public.shipper_lsp_connections from anon;

-- The view comment keeps whatever it says and gains one sentence, so it holds whichever definition of the view precedes
-- this file. The test for the sentence is the option itself; the comment is documentation.
do $$
declare
  v_comment text := obj_description('public.shipper_lsp_connections'::regclass, 'pg_class');
  v_sentence constant text :=
    ' Reads as the signed-in user (security_invoker = true): the policies on the tables underneath decide which '
    'connections a caller reads. A migration that re-creates this view must keep security_invoker = true.';
begin
  if v_comment is null then
    v_comment := 'Combined view of the LSP connections of shipper accounts.';
  end if;
  if position(v_sentence in v_comment) = 0 then
    execute format('comment on view public.shipper_lsp_connections is %L', v_comment || v_sentence);
  end if;
end
$$;

-- get_shipper_lsp_connections: the body is the one 20260418010841 left, plus the second check.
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

  -- A seat held as an outside party (a vendor guest, a customer, a partner, a subcontractor) is not the account's own.
  IF EXISTS (
    SELECT 1
    FROM public.accounts_memberships m
    WHERE m.account_id = p_shipper_account_id
      AND m.user_id = (SELECT auth.uid())
      AND public.trz_outside_role_on_account(m.account_id, m.account_role::text)
  ) THEN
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

-- The LSP-side twin: the connections of one LSP account, for a member of that account who holds one of its own seats.
create or replace function public.get_lsp_shipper_connections(p_lsp_account_id uuid)
returns table (
  shipper_id uuid,
  connection_type text,
  is_active boolean,
  created_at timestamptz,
  relationship_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role_on_account(p_lsp_account_id) then
    raise exception 'Access denied';
  end if;

  if exists (
    select 1
    from public.accounts_memberships m
    where m.account_id = p_lsp_account_id
      and m.user_id = (select auth.uid())
      and public.trz_outside_role_on_account(m.account_id, m.account_role::text)
  ) then
    raise exception 'Access denied';
  end if;

  return query
  select
    slc.shipper_id,
    slc.connection_type,
    slc.is_active,
    slc.created_at,
    slc.relationship_id
  from public.shipper_lsp_connections slc
  where slc.lsp_id = p_lsp_account_id
  order by slc.created_at desc;
end;
$$;

revoke all on function public.get_lsp_shipper_connections(uuid) from public, anon;
grant execute on function public.get_lsp_shipper_connections(uuid) to authenticated;
