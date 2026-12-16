/*
 * Allow Excel and Word documents in the shipment-documents storage bucket.
 *
 * The bucket previously restricted allowed_mime_types to PDF + images, so Office
 * files were rejected at the storage layer even when the upload UI accepted them.
 * Widen the allow-list to include .xlsx/.xls and .docx/.doc.
 *
 * Rollback: docs/migrations-rollback/20260624060558_shipment_documents_accept_office_files.down.sql
 */

update storage.buckets
set allowed_mime_types = array[
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/tiff',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', -- .xlsx
  'application/vnd.ms-excel',                                          -- .xls
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', -- .docx
  'application/msword'                                                 -- .doc
]
where id = 'shipment-documents';
