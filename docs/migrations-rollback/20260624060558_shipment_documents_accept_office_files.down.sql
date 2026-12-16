/*
 * Rollback for 20260624060558_shipment_documents_accept_office_files.sql
 * Restores the original PDF + images allow-list on the shipment-documents bucket.
 */
update storage.buckets
set allowed_mime_types = array[
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/tiff'
]
where id = 'shipment-documents';
