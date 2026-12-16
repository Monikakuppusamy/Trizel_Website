/*
 * -------------------------------------------------------
 * Section: Re-assignment & cancel-after-accept guards (Model 2 — Section 6)
 *
 * Three additive pieces, all dependent on the 'cancelled' shipment_status value
 * added in the preceding migration:
 *
 *   1. po_lsp_assignments.shipment_id — a one-to-one pointer from an assignment
 *      to THE shipment created when it was accepted. cancel/void & re-accept act
 *      on exactly this shipment, never on manually-created split shipments.
 *
 *   2. public.is_shipment_manageable(shipment_id) — SECURITY DEFINER helper that
 *      returns is_shipment_party(owner, rel, 'manage') AND status <> 'cancelled'.
 *      Write server actions call this as defence-in-depth so a voided (cancelled)
 *      shipment is read-only for everyone, both parties included.
 *
 *   3. public.prevent_cancelled_shipment_update() — a BEFORE UPDATE trigger on
 *      public.shipments that hard-blocks any update to an already-cancelled
 *      shipment (belt-and-braces DB guard; cannot be bypassed by any client).
 *      The transition INTO 'cancelled' is still allowed (OLD.status <> cancelled).
 *
 * SAFETY: PURELY ADDITIVE. New nullable column, new function, new trigger. No
 * existing column, type, policy, or trigger is modified.
 *
 * Rollback: docs/migrations-rollback/20260612154814_po_assignment_shipment_pointer_and_cancel_guard.down.sql
 * -------------------------------------------------------
 */


-- ========================================================
-- 1. Assignment -> shipment pointer
-- ========================================================
alter table public.po_lsp_assignments
  add column if not exists shipment_id uuid
    references public.shipments(id) on delete set null;

comment on column public.po_lsp_assignments.shipment_id is
  'The shipment created when this assignment was accepted (one shipment per assignment). cancel/void & re-accept act on exactly this shipment.';

create index if not exists ix_po_lsp_assignments_shipment_id
  on public.po_lsp_assignments(shipment_id);


-- ========================================================
-- 2. Manageability helper (party AND not cancelled)
-- ========================================================
create or replace function public.is_shipment_manageable (p_shipment_id uuid)
returns boolean
language plpgsql
security definer
set search_path = '' as $$
declare
  v_account uuid;
  v_rel uuid;
  v_status public.shipment_status;
begin
  select account_id, vendor_relationship_id, status
    into v_account, v_rel, v_status
    from public.shipments
    where id = p_shipment_id;

  -- Unknown shipment, or a voided one, is never manageable.
  if v_account is null or v_status = 'cancelled' then
    return false;
  end if;

  return public.is_shipment_party(v_account, v_rel, 'manage');
end;
$$;

grant execute on function public.is_shipment_manageable (uuid) to authenticated, service_role;


-- ========================================================
-- 3. Hard DB guard: a cancelled shipment is read-only
-- ========================================================
create or replace function public.prevent_cancelled_shipment_update ()
returns trigger
language plpgsql
set search_path = '' as $$
begin
  -- Block every update to a shipment that is already cancelled. The transition
  -- INTO 'cancelled' is permitted because OLD.status is not yet 'cancelled'.
  if old.status = 'cancelled' then
    raise exception 'This shipment has been cancelled and is read-only.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger prevent_cancelled_shipment_update
  before update on public.shipments
  for each row execute function public.prevent_cancelled_shipment_update ();
