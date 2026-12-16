/*
 * Rollback for 20260623120000_shipment_port_codes.sql
 * Drops the per-shipment origin/destination port CODE columns.
 * The name columns (origin_location / destination_location) are untouched.
 */

alter table public.shipments
  drop column if exists origin_location_code,
  drop column if exists destination_location_code;
