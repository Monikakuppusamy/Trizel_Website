/*
 * ROLLBACK for 20260612122930_shipment_documents_party_access.sql
 * Drops only the additive party policies + the helpers this migration added.
 */
drop policy if exists "shipment_documents_storage_select_party" on storage.objects;
drop policy if exists "shipment_documents_storage_insert_party" on storage.objects;
drop policy if exists "shipment_documents_storage_update_party" on storage.objects;

drop policy if exists "shipment_documents_select_party" on public.shipment_documents;
drop policy if exists "shipment_documents_insert_party" on public.shipment_documents;
drop policy if exists "shipment_documents_update_party" on public.shipment_documents;

drop function if exists public.is_shipment_document_party(text, uuid, text);
drop function if exists kit.get_storage_path_entity_type(text);
drop function if exists kit.get_storage_path_entity_id(text);
