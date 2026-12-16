/*
 * -------------------------------------------------------
 * Phase 2: cross-account containers
 *
 * Extends the shipment "party" access (Model 2) to shipment_containers so both
 * the shipper and the linked LSP can view + manage a shared shipment's
 * containers. Additive party-gated policies (existing account-scoped policies
 * untouched; permissive policies OR together).
 *
 * Rollback: docs/migrations-rollback/20260612121603_shipment_containers_party_access.down.sql
 * -------------------------------------------------------
 */

create policy "shipment_containers_select_party" on public.shipment_containers
  for select to authenticated using (
    exists (
      select 1 from public.shipments s
      where s.id = shipment_containers.shipment_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, 'view')
    )
  );

create policy "shipment_containers_insert_party" on public.shipment_containers
  for insert to authenticated with check (
    exists (
      select 1 from public.shipments s
      where s.id = shipment_containers.shipment_id
        and shipment_containers.account_id = s.account_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, 'manage')
    )
  );

create policy "shipment_containers_update_party" on public.shipment_containers
  for update to authenticated using (
    exists (
      select 1 from public.shipments s
      where s.id = shipment_containers.shipment_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, 'manage')
    )
  ) with check (
    exists (
      select 1 from public.shipments s
      where s.id = shipment_containers.shipment_id
        and shipment_containers.account_id = s.account_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, 'manage')
    )
  );

create policy "shipment_containers_delete_party" on public.shipment_containers
  for delete to authenticated using (
    exists (
      select 1 from public.shipments s
      where s.id = shipment_containers.shipment_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, 'manage')
    )
  );
