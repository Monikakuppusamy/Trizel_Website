/*
 * ROLLBACK for 20260612121603_shipment_containers_party_access.sql
 * Drops only the additive party policies; account-scoped policies remain.
 */
drop policy if exists "shipment_containers_select_party" on public.shipment_containers;
drop policy if exists "shipment_containers_insert_party" on public.shipment_containers;
drop policy if exists "shipment_containers_update_party" on public.shipment_containers;
drop policy if exists "shipment_containers_delete_party" on public.shipment_containers;
