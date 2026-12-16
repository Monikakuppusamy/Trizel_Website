/*
 * -------------------------------------------------------
 * Section: PO Documents Storage
 * Private storage bucket for PO Excel files with
 * RLS policies that validate account_id from the path.
 * Path format: {account_id}/purchase-orders/{po_id}/{timestamp}_{filename}
 * -------------------------------------------------------
 */

-- Bucket creation: private, 10MB limit (D-14), Excel only (D-13)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'po-documents',
  'po-documents',
  false,
  10485760,
  array[
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel'
  ]
)
on conflict (id) do nothing;

-- Reuse kit.get_storage_path_account_id from 69-shipment-documents-storage.sql
-- (already exists — extracts first path segment as UUID)

-- SELECT policy: users with purchase_orders.view can download
-- Drop existing storage policies if they exist (idempotent)
drop policy if exists "po_documents_storage_select" on storage.objects;
drop policy if exists "po_documents_storage_insert" on storage.objects;
drop policy if exists "po_documents_storage_update" on storage.objects;
drop policy if exists "po_documents_storage_delete" on storage.objects;

create policy "po_documents_storage_select"
  on storage.objects for select using (
    bucket_id = 'po-documents'
    and public.can_view_purchase_orders(kit.get_storage_path_account_id(name))
  );

-- INSERT policy: users with purchase_orders.manage can upload
create policy "po_documents_storage_insert"
  on storage.objects for insert with check (
    bucket_id = 'po-documents'
    and public.can_manage_purchase_orders(kit.get_storage_path_account_id(name))
  );

-- UPDATE policy: users with purchase_orders.manage can update metadata
create policy "po_documents_storage_update"
  on storage.objects for update using (
    bucket_id = 'po-documents'
    and public.can_manage_purchase_orders(kit.get_storage_path_account_id(name))
  ) with check (
    bucket_id = 'po-documents'
    and public.can_manage_purchase_orders(kit.get_storage_path_account_id(name))
  );

-- DELETE policy: account owner only
create policy "po_documents_storage_delete"
  on storage.objects for delete using (
    bucket_id = 'po-documents'
    and public.is_account_owner(kit.get_storage_path_account_id(name))
  );
