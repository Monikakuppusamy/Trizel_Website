-- =====================================================================
-- Phase 47 (v1.12) — Path A Auto-Link + Shared Helper Refactor
--
-- Mirrors three schema source-of-truth files:
--   schemas/81-apply-po-mapping.sql           — NEW kit.apply_po_mapping helper
--   schemas/80-resolve-po-mapping.sql         — REFACTORED to delegate to helper
--   schemas/78-shipment-po-auto-link-trigger.sql — EXTENDED with Path A FOR loop
--
-- Idempotency: all three function definitions use CREATE OR REPLACE; the
-- trigger registration on purchase_orders is unchanged (already established
-- in Phase 42's migration, references the same trigger function name).
-- Re-running this migration on a database where it has already applied
-- is a no-op (CREATE OR REPLACE is structurally idempotent; GRANT EXECUTE
-- is idempotent by nature).
--
-- D-19: rollback is to re-deploy the prior schema file bodies via a follow-up
-- migration. No reverse-migration artifact is shipped here.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. NEW HELPER: kit.apply_po_mapping (mirrors schemas/81-apply-po-mapping.sql)
-- ---------------------------------------------------------------------
do $$ begin raise notice '[phase47] Creating kit.apply_po_mapping helper...'; end $$;

drop function if exists kit.apply_po_mapping(uuid, uuid, uuid);

create or replace function kit.apply_po_mapping(
  p_account_id uuid,
  p_shipment_id uuid,
  p_purchase_order_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_po_number text;
begin
  select po_number
    into v_po_number
    from public.purchase_orders
   where id = p_purchase_order_id
     and account_id = p_account_id;

  if v_po_number is null then
    raise exception 'apply_po_mapping: purchase order % not found in account % (or has NULL po_number)',
      p_purchase_order_id, p_account_id;
  end if;

  update public.shipments
     set po_number = v_po_number,
         po_link_status = 'matched'::public.shipment_po_link_status,
         raw_po_reference = null
   where id = p_shipment_id
     and account_id = p_account_id;

  insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
  values (p_account_id, p_purchase_order_id, p_shipment_id)
  on conflict (purchase_order_id, shipment_id) do nothing;
end;
$$;

grant execute on function kit.apply_po_mapping(uuid, uuid, uuid) to authenticated, service_role;

do $$ begin raise notice '[phase47] kit.apply_po_mapping created'; end $$;


-- ---------------------------------------------------------------------
-- 2. REFACTORED: public.resolve_po_mapping (mirrors schemas/80-resolve-po-mapping.sql)
-- ---------------------------------------------------------------------
do $$ begin raise notice '[phase47] Refactoring public.resolve_po_mapping to delegate to kit.apply_po_mapping...'; end $$;

create or replace function public.resolve_po_mapping(
  p_account_id uuid,
  p_shipment_id uuid,
  p_purchase_order_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status public.shipment_po_link_status;
  v_shipment_account uuid;
  v_po_account uuid;
  v_po_status text;
begin
  if not public.has_permission(auth.uid(), p_account_id, 'shipments.manage'::public.app_permissions) then
    raise exception 'Access denied: shipments.manage required';
  end if;

  select account_id, po_link_status
    into v_shipment_account, v_current_status
  from public.shipments
  where id = p_shipment_id;

  if v_shipment_account is null then
    raise exception 'Shipment % not found', p_shipment_id;
  end if;

  if v_shipment_account <> p_account_id then
    raise exception 'Shipment does not belong to account %', p_account_id;
  end if;

  if v_current_status not in ('unmatched'::public.shipment_po_link_status,
                              'no_po'::public.shipment_po_link_status) then
    raise exception 'Shipment is not in a resolvable state (current: %)', v_current_status;
  end if;

  select account_id, status::text
    into v_po_account, v_po_status
  from public.purchase_orders
  where id = p_purchase_order_id;

  if v_po_account is null then
    raise exception 'Purchase order % not found', p_purchase_order_id;
  end if;

  if v_po_account <> p_account_id then
    raise exception 'Purchase order does not belong to account %', p_account_id;
  end if;

  if v_po_status = 'closed' then
    raise exception 'Cannot map shipment to a closed purchase order';
  end if;

  update public.shipments
     set updated_by = auth.uid()
   where id = p_shipment_id
     and account_id = p_account_id;

  perform kit.apply_po_mapping(p_account_id, p_shipment_id, p_purchase_order_id);
end;
$$;

grant execute on function public.resolve_po_mapping(uuid, uuid, uuid) to authenticated;

do $$ begin raise notice '[phase47] public.resolve_po_mapping refactored'; end $$;


-- ---------------------------------------------------------------------
-- 3. EXTENDED: kit.trg_purchase_orders_auto_link_shipments
--    (mirrors schemas/78-shipment-po-auto-link-trigger.sql)
-- ---------------------------------------------------------------------
do $$ begin raise notice '[phase47] Extending kit.trg_purchase_orders_auto_link_shipments() with Path A block...'; end $$;

create or replace function kit.trg_purchase_orders_auto_link_shipments()
  returns trigger
  language plpgsql
  security definer
  set search_path = '' as $$
declare
    v_shipment record;
begin
    if NEW.po_number is null then
        return NEW;
    end if;

    -- Block 1 — Phase 42 eager-link path (preserved verbatim).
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

    -- Block 2 — Phase 47 Path A auto-link with ambiguity guard.
    for v_shipment in
      select s.id
        from public.shipments s
       where s.account_id = NEW.account_id
         and s.po_link_status = 'unmatched'::public.shipment_po_link_status
         and kit.normalize_po_number(s.raw_po_reference) = kit.normalize_po_number(NEW.po_number)
         and not exists (
           select 1
             from public.purchase_orders po
            where po.account_id = NEW.account_id
              and po.id <> NEW.id
              and kit.normalize_po_number(po.po_number) = kit.normalize_po_number(s.raw_po_reference)
         )
    loop
        perform kit.apply_po_mapping(NEW.account_id, v_shipment.id, NEW.id);
    end loop;

    return NEW;
end;
$$;

do $$ begin raise notice '[phase47] kit.trg_purchase_orders_auto_link_shipments() extended with Path A'; end $$;


-- ---------------------------------------------------------------------
-- 4. DONE.
-- ---------------------------------------------------------------------
-- Trigger registration on public.purchase_orders is UNCHANGED — the
-- Phase 42 migration already created it (`AFTER INSERT OR UPDATE OF
-- po_number ... FOR EACH ROW`). No DROP/CREATE TRIGGER needed; the
-- function-name-bound trigger automatically picks up the new function
-- body via CREATE OR REPLACE FUNCTION above.
-- ---------------------------------------------------------------------
do $$ begin raise notice '[phase47] Migration complete — trigger registration unchanged, function bodies updated.'; end $$;
