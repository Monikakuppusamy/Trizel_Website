-- =====================================================================
-- Phase 42 (v1.11) — Shipment Upload PO Optional + Deferred Auto-Linking
--
-- Mirrors schemas/74-po-shipment-links.sql (RLS INSERT policy update)
-- and schemas/78-shipment-po-auto-link-trigger.sql (helper + trigger fn
-- + trigger registration), plus a one-shot deploy-time backfill that
-- creates po_shipment_links rows for every pre-existing shipment-PO
-- pair that matches by normalized po_number within the same account.
--
-- Idempotency: drop+recreate policy, create-or-replace functions,
-- drop+recreate trigger, INSERT ... ON CONFLICT DO NOTHING for backfill.
-- Re-running this migration on a database where it has already applied
-- is a no-op (AC-18, AC-20).
--
-- created_by on backfilled rows: NULL. The kit.set_created_by() BEFORE
-- INSERT trigger sets NEW.created_by := auth.uid(), which is NULL when
-- the migration runs as the `postgres` superuser. This is acceptable
-- per CONTEXT.md `<code_context>` "Risks / Watch-Outs" — the row's
-- existence and FK targets are what matter; created_by is best-effort
-- audit metadata only.
--
-- D-14 deviation note:
-- D-14 specified counting via
--   `(SELECT COUNT(*) FROM po_shipment_links WHERE created_at >= :migration_start)`.
-- This migration uses a CTE-based count (`with backfill as
-- (insert ... returning 1) select count(*) from backfill`) which is
-- semantically more accurate (counts only THIS INSERT's rows, not
-- concurrent writes). The decision text intent is preserved: emit two
-- RAISE NOTICEs bookending the backfill with eligible-pair count and
-- inserted-row count. The mechanism is improved, not deviated.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. RLS POLICY UPDATE on public.po_shipment_links (mirrors schema 74)
-- ---------------------------------------------------------------------
drop policy if exists "po_shipment_links_insert" on public.po_shipment_links;

create policy "po_shipment_links_insert" on public.po_shipment_links
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
    or public.can_manage_shipments(account_id)
  );


-- ---------------------------------------------------------------------
-- 2. NORMALIZATION HELPER (mirrors schema 78)
-- ---------------------------------------------------------------------
create or replace function kit.normalize_po_number(po text)
  returns text
  language sql
  immutable
  set search_path = '' as $$
    select upper(trim(po));
$$;

grant execute on function kit.normalize_po_number(text) to authenticated, service_role;


-- ---------------------------------------------------------------------
-- 3. TRIGGER FUNCTION (mirrors schema 78)
-- ---------------------------------------------------------------------
create or replace function kit.trg_purchase_orders_auto_link_shipments()
  returns trigger
  language plpgsql
  security definer
  set search_path = '' as $$
begin
    insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
    select NEW.account_id, NEW.id, s.id
      from public.shipments s
     where s.account_id = NEW.account_id
       and kit.normalize_po_number(s.po_number) = kit.normalize_po_number(NEW.po_number)
       and not exists (
         select 1 from public.po_shipment_links l
          where l.purchase_order_id = NEW.id
            and l.shipment_id = s.id
       )
    on conflict (purchase_order_id, shipment_id) do nothing;

    return NEW;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. TRIGGER REGISTRATION (mirrors schema 78)
-- ---------------------------------------------------------------------
drop trigger if exists trg_purchase_orders_auto_link_shipments on public.purchase_orders;

create trigger trg_purchase_orders_auto_link_shipments
  after insert or update of po_number on public.purchase_orders
  for each row execute function kit.trg_purchase_orders_auto_link_shipments();


-- ---------------------------------------------------------------------
-- 5. ONE-SHOT BACKFILL (Phase 42 SHIP-08, AC-17, AC-18)
-- Bookended by two RAISE NOTICE statements (CONTEXT D-14) so pair
-- counts appear in `supabase db push` output for audit.
--
-- RAISE NOTICE wording matches D-14 verbatim (drop "(s)" parens, keep
-- "Phase 42" prefix for log clarity).
-- ---------------------------------------------------------------------
do $$
declare
    eligible_count bigint;
    inserted_count bigint;
begin
    -- Preflight: count pairs that would match but no junction row exists.
    select count(*) into eligible_count
      from public.shipments s
      join public.purchase_orders p
        on p.account_id = s.account_id
       and kit.normalize_po_number(p.po_number) = kit.normalize_po_number(s.po_number)
     where not exists (
         select 1 from public.po_shipment_links l
          where l.purchase_order_id = p.id
            and l.shipment_id = s.id
       );

    raise notice 'Phase 42 backfill preflight: % shipment-PO pairs eligible to link', eligible_count;

    -- Insert. Same join shape as preflight. ON CONFLICT DO NOTHING is
    -- belt-and-suspenders alongside the WHERE NOT EXISTS pre-filter, so
    -- re-running this DO block is a no-op (idempotent — AC-18).
    with backfill as (
        insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
        select s.account_id, p.id, s.id
          from public.shipments s
          join public.purchase_orders p
            on p.account_id = s.account_id
           and kit.normalize_po_number(p.po_number) = kit.normalize_po_number(s.po_number)
         where not exists (
             select 1 from public.po_shipment_links l
              where l.purchase_order_id = p.id
                and l.shipment_id = s.id
           )
        on conflict (purchase_order_id, shipment_id) do nothing
        returning 1
    )
    select count(*) into inserted_count from backfill;

    raise notice 'Phase 42 backfill complete: % po_shipment_links rows inserted', inserted_count;
end;
$$ language plpgsql;
