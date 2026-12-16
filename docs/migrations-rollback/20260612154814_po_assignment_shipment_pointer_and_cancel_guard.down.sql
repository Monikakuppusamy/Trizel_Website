/*
 * ROLLBACK for 20260612154814_po_assignment_shipment_pointer_and_cancel_guard.sql
 * Drops only what that migration added (trigger, helper functions, column/index).
 */
drop trigger if exists prevent_cancelled_shipment_update on public.shipments;
drop function if exists public.prevent_cancelled_shipment_update ();
drop function if exists public.is_shipment_manageable (uuid);

drop index if exists public.ix_po_lsp_assignments_shipment_id;
alter table public.po_lsp_assignments drop column if exists shipment_id;
