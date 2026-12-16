/*
 * -------------------------------------------------------
 * Phase 3: cross-account documents
 *
 * Extends shipment "party" access (Model 2) to documents — both the shipper and
 * the linked LSP can view/download/upload documents on a shared shipment, and
 * only those two accounts.
 *
 * Two layers, both additive (existing policies untouched):
 *   1) the shipment_documents TABLE rows
 *   2) the shipment-documents STORAGE objects
 *
 * Document paths are `<account>/<entity_type>/<entity_id>/<file>`, so the
 * storage policy resolves the owning shipment from the path (hbl -> shipment id;
 * container -> container id -> shipment) and authorizes via is_shipment_party.
 * This works even at upload time (the path carries the shipment reference).
 *
 * Rollback: docs/migrations-rollback/20260612122930_shipment_documents_party_access.down.sql
 * -------------------------------------------------------
 */

-- Helpers: extract entity_type (segment 2) and entity_id (segment 3) from a path.
create or replace function kit.get_storage_path_entity_type(path text)
returns text language sql immutable set search_path = '' as $$
  select split_part(path, '/', 2);
$$;

create or replace function kit.get_storage_path_entity_id(path text)
returns uuid language plpgsql set search_path = '' as $$
begin
  return split_part(path, '/', 3)::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

grant execute on function kit.get_storage_path_entity_type(text) to authenticated, service_role;
grant execute on function kit.get_storage_path_entity_id(text) to authenticated, service_role;


-- Shared predicate: is the current user a party to the shipment that owns the
-- document identified by (entity_type, entity_id)?  p_level = 'view' | 'manage'.
create or replace function public.is_shipment_document_party(
  p_entity_type text,
  p_entity_id uuid,
  p_level text
) returns boolean
language plpgsql
security definer
set search_path = '' as $$
begin
  if p_entity_id is null then
    return false;
  end if;

  if p_entity_type = 'hbl' then
    return exists (
      select 1 from public.shipments s
      where s.id = p_entity_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, p_level)
    );
  elsif p_entity_type = 'container' then
    return exists (
      select 1
      from public.shipment_containers c
      join public.shipments s on s.id = c.shipment_id
      where c.id = p_entity_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, p_level)
    );
  end if;

  return false;
end;
$$;

grant execute on function public.is_shipment_document_party(text, uuid, text) to authenticated, service_role;


-- ========================================================
-- TABLE: shipment_documents (additive party policies)
-- ========================================================
create policy "shipment_documents_select_party" on public.shipment_documents
  for select to authenticated using (
    deleted_at is null
    and public.is_shipment_document_party(entity_type::text, entity_id, 'view')
  );

create policy "shipment_documents_insert_party" on public.shipment_documents
  for insert to authenticated with check (
    public.is_shipment_document_party(entity_type::text, entity_id, 'manage')
  );

create policy "shipment_documents_update_party" on public.shipment_documents
  for update to authenticated using (
    public.is_shipment_document_party(entity_type::text, entity_id, 'manage')
  ) with check (
    public.is_shipment_document_party(entity_type::text, entity_id, 'manage')
  );


-- ========================================================
-- STORAGE: shipment-documents bucket (additive party policies)
-- ========================================================
create policy "shipment_documents_storage_select_party" on storage.objects
  for select to authenticated using (
    bucket_id = 'shipment-documents'
    and public.is_shipment_document_party(
      kit.get_storage_path_entity_type(name),
      kit.get_storage_path_entity_id(name),
      'view'
    )
  );

create policy "shipment_documents_storage_insert_party" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'shipment-documents'
    and public.is_shipment_document_party(
      kit.get_storage_path_entity_type(name),
      kit.get_storage_path_entity_id(name),
      'manage'
    )
  );

create policy "shipment_documents_storage_update_party" on storage.objects
  for update to authenticated using (
    bucket_id = 'shipment-documents'
    and public.is_shipment_document_party(
      kit.get_storage_path_entity_type(name),
      kit.get_storage_path_entity_id(name),
      'manage'
    )
  ) with check (
    bucket_id = 'shipment-documents'
    and public.is_shipment_document_party(
      kit.get_storage_path_entity_type(name),
      kit.get_storage_path_entity_id(name),
      'manage'
    )
  );
