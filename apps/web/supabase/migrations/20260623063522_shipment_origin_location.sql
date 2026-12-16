/*
 * Add a per-shipment Origin Port/location field.
 *
 * Mirrors shipments.destination_location. Until now there was no per-shipment
 * origin column — the detail page's "Origin Port" field read a `lane_origin`
 * extra that was never populated, so it always rendered blank. This adds a real
 * column, editable from the shipment create/edit forms and shown on the detail
 * page.
 *
 * Rollback: docs/migrations-rollback/20260623063522_shipment_origin_location.down.sql
 */

alter table public.shipments
  add column if not exists origin_location varchar(255);

comment on column public.shipments.origin_location is
  'Origin port/location for the shipment (e.g. ''Shanghai, CN''). Per-shipment, '
  'set on create/edit. Mirrors destination_location.';
