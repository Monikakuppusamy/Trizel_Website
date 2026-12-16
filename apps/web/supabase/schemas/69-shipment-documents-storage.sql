/*
 * -------------------------------------------------------
 * Section: Shipment Documents Storage
 * Private storage bucket for shipment document files with
 * RLS policies that validate account_id from the path structure.
 * Path format: {account_id}/{entity_type}/{entity_id}/{timestamp}_{filename}
 * -------------------------------------------------------
 */

-- Bucket creation: private, 20MB limit, PDF/JPG/PNG/TIFF only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'shipment-documents',
  'shipment-documents',
  false,
  20971520,
  array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/tiff',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', -- .xlsx
    'application/vnd.ms-excel',                                          -- .xls
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', -- .docx
    'application/msword'                                                 -- .doc
  ]
);

-- Function: extract the account_id (first path segment) from a storage object path.
-- Used in RLS policies to enforce multi-tenant isolation.
-- Path format: {account_id}/{entity_type}/{entity_id}/{timestamp}_{filename}
create or replace function kit.get_storage_path_account_id(path text)
returns uuid
set search_path = '' as $$
begin
  -- Extract the first path segment as UUID
  return split_part(path, '/', 1)::uuid;
exception
  when invalid_text_representation then
    return null;
end;
$$ language plpgsql;

grant execute on function kit.get_storage_path_account_id(text)
  to authenticated, service_role;

-- RLS policies for shipment-documents bucket
-- Separate policies per operation: read and write require different permissions.

-- SELECT policy: users with shipments.view (or manage/admin/owner) can download
create policy "shipment_documents_storage_select"
  on storage.objects for select using (
    bucket_id = 'shipment-documents'
    and public.can_view_shipments(kit.get_storage_path_account_id(name))
  );

-- INSERT policy: users with shipments.manage (or admin/owner) can upload
create policy "shipment_documents_storage_insert"
  on storage.objects for insert with check (
    bucket_id = 'shipment-documents'
    and public.can_manage_shipments(kit.get_storage_path_account_id(name))
  );

-- UPDATE policy: users with shipments.manage (or admin/owner) can update metadata
create policy "shipment_documents_storage_update"
  on storage.objects for update using (
    bucket_id = 'shipment-documents'
    and public.can_manage_shipments(kit.get_storage_path_account_id(name))
  ) with check (
    bucket_id = 'shipment-documents'
    and public.can_manage_shipments(kit.get_storage_path_account_id(name))
  );

-- DELETE policy: super admin only (matches shipment_documents table-level delete policy)
create policy "shipment_documents_storage_delete"
  on storage.objects for delete using (
    bucket_id = 'shipment-documents'
    and public.is_super_admin()
  );
