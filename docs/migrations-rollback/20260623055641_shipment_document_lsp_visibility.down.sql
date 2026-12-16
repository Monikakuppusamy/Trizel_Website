/*
 * Rollback for 20260623055641_shipment_document_lsp_visibility.sql
 * Restores the pre-visibility cross-account SELECT policies (grant both parties
 * unconditional view) and drops the visibility flag + side-scoped helpers.
 */

-- Restore the original table SELECT party policy (no visibility gate).
drop policy if exists "shipment_documents_select_party" on public.shipment_documents;
create policy "shipment_documents_select_party" on public.shipment_documents
  for select to authenticated using (
    deleted_at is null
    and public.is_shipment_document_party(entity_type::text, entity_id, 'view')
  );

-- Restore the original storage SELECT party policy (path-based, no visibility gate).
drop policy if exists "shipment_documents_storage_select_party" on storage.objects;
create policy "shipment_documents_storage_select_party" on storage.objects
  for select to authenticated using (
    bucket_id = 'shipment-documents'
    and public.is_shipment_document_party(
      kit.get_storage_path_entity_type(name),
      kit.get_storage_path_entity_id(name),
      'view'
    )
  );

drop function if exists public.is_shipment_document_owner_party(text, uuid);
drop function if exists public.is_shipment_document_vendor_party(text, uuid);

alter table public.shipment_documents drop column if exists visible_to_lsp;
