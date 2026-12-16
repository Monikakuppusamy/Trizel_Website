-- Bulk Target Delivery Date upload (HBL + date) needs to write
-- shipments.target_delivery_date directly, but that column is normally
-- system-calculated by BR-03 (risk-engine.ts: order_placement_date +
-- lead time config) every time a milestone changes or the lead time config
-- is saved. Without a marker, any manual/bulk-uploaded date would be
-- silently overwritten by the next recalculation.
--
-- This column tracks the origin of the current target_delivery_date value.
-- The risk engine skips recalculating target_delivery_date for any shipment
-- whose source is not 'system' (see risk-engine.ts).
alter table public.shipments
  add column target_delivery_date_source public.shipment_change_source not null default 'system';

comment on column public.shipments.target_delivery_date_source is
  'Origin of the current target_delivery_date value. ''system'' (default) means BR-03 (risk-engine.ts) keeps recalculating it from order_placement_date + lead time config. ''manual'' or ''template'' means a user set it directly (milestone edit or bulk upload) and the risk engine leaves it alone.';
