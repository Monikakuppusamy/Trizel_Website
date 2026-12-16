-- Rollback of 20261127220000: the three vendor sync triggers run as the caller again, with no
-- pinned search_path, as 20250716000006, 20250716000007 and 20250717000003 left them.
--
-- Rolling back brings back the failure 20261127220000 fixed: a shipper's write to vendor_relationships
-- that makes a trigger write the LSP's lsp_vendors mirror fails with
--   new row violates row-level security policy for table "lsp_vendors" (42501)
-- and the shipper's own update is rolled back with it, so Edit Vendor and reactivating a vendor
-- can fail again on those rows.

alter function public.sync_vendor_to_lsp_vendors () security invoker;
alter function public.sync_vendor_to_lsp_vendors () reset search_path;

alter function public.sync_lsp_vendor_relationships () security invoker;
alter function public.sync_lsp_vendor_relationships () reset search_path;

alter function public.handle_vendor_relationship_deactivation () security invoker;
alter function public.handle_vendor_relationship_deactivation () reset search_path;

comment on function public.sync_vendor_to_lsp_vendors () is
  'Automatically syncs vendor_relationships to lsp_vendors when the vendor account is an LSP';

comment on function public.sync_lsp_vendor_relationships () is null;

comment on function public.handle_vendor_relationship_deactivation () is null;
