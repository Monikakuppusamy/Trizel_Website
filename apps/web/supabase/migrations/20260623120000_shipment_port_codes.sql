/*
 * Per-shipment Origin/Destination port CODES.
 *
 * The shipment already stores origin_location / destination_location as the
 * human-readable port NAME (e.g. "Shenzhen Port"). This adds the matching
 * location CODE columns (e.g. "CNSZX") so the edit/create forms can offer a
 * searchable port picker (from public.locations) and the UI can show
 * "Shenzhen Port (CNSZX)".
 *
 * Denormalized by design: the name columns stay populated (fast display, no
 * join, backward compatible); the code columns are added alongside and resolve
 * to public.locations.location_code. Nullable — existing shipments and
 * free-text template uploads keep working with name-only (code null).
 *
 * No RLS change: the existing shipments policies already cover these columns.
 *
 * Rollback: docs/migrations-rollback/20260623120000_shipment_port_codes.down.sql
 */

alter table public.shipments
  add column if not exists origin_location_code varchar(20),
  add column if not exists destination_location_code varchar(20);

comment on column public.shipments.origin_location_code is
  'Origin port/location code (UN/LOCODE, e.g. ''CNSZX'') referencing '
  'public.locations.location_code. Companion to origin_location (the name). '
  'Nullable: null for free-text / legacy shipments.';

comment on column public.shipments.destination_location_code is
  'Destination port/location code (UN/LOCODE, e.g. ''AUSYD'') referencing '
  'public.locations.location_code. Companion to destination_location (the name). '
  'Nullable: null for free-text / legacy shipments.';
