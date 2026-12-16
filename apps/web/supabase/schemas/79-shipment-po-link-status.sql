/*
 * -------------------------------------------------------
 * Section: Shipment ↔ PO Link Status (Phase 43, v1.12 ENH-ST-002)
 *
 * Adds the shipment-side PO link state machine introduced in v1.12:
 *   - shipment_po_link_status enum (matched / unmatched / no_po)
 *   - shipments.po_link_status column (NOT NULL DEFAULT 'matched')
 *   - shipments.raw_po_reference column (verbatim LSP-submitted reference)
 *
 * Distinct from purchase_orders.po_status (draft/active/shipped/closed) —
 * see CONTEXT D-06. po_link_status describes the SHIPMENT's resolution
 * state against a PO; po_status describes the PO lifecycle.
 *
 * raw_po_reference stores what the forwarder submitted EXACTLY (no
 * normalization, no trim) per CONTEXT D-04 / success criterion #2.
 * Normalization (kit.normalize_po_number) is applied only at query time.
 *
 * Idempotency (CONTEXT D-08): DO-block enum guard, ADD COLUMN IF NOT
 * EXISTS for both columns. Re-running this declaration on a populated
 * environment is a no-op.
 * -------------------------------------------------------
 */


-- ========================================================
-- ENUM: public.shipment_po_link_status
-- ========================================================
do $$
begin
    if not exists (
        select 1 from pg_type where typname = 'shipment_po_link_status'
    ) then
        create type public.shipment_po_link_status as enum (
            'matched',
            'unmatched',
            'no_po'
        );
    end if;
end$$;


-- ========================================================
-- COLUMNS on public.shipments
-- ========================================================
alter table public.shipments
  add column if not exists raw_po_reference text;

alter table public.shipments
  add column if not exists po_link_status public.shipment_po_link_status
    not null default 'matched';


-- ========================================================
-- COMMENTS
-- ========================================================
comment on column public.shipments.raw_po_reference is
  'Verbatim PO reference as submitted by the LSP forwarder (no normalization, no trim). Populated for unmatched rows so Lovisa can see the original value when resolving in the mapping view. NULL for matched and no_po rows.';

comment on column public.shipments.po_link_status is
  'Shipment-side PO link resolution state. matched = po_number resolves to a real purchase_orders row in the same account. unmatched = LSP submitted a PO reference that does not match any known PO (raw value preserved in raw_po_reference). no_po = LSP submitted no PO reference at all. Distinct from purchase_orders.po_status (PO lifecycle).';

comment on type public.shipment_po_link_status is
  'Phase 43 (v1.12 ENH-ST-002) — shipment-side PO link state. Distinct from purchase_orders.po_status.';
