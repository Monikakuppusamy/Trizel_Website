/*
 * Rollback for 20260623063522_shipment_origin_location.sql
 */
alter table public.shipments drop column if exists origin_location;
