-- 104 · TRZ-DOC10 · AT-SVC-014 · where an uploaded document's original filename goes.
--
-- FOUND BY READING THE CODE BACK, not by a test, and the test is why it needed reading back.
-- documentService.upload() accepted a `filename` and bound it to the ELEVENTH insert parameter,
-- which is `device_id`. The integration suite asserted the filename on the RESPONSE, where it is
-- echoed from the request, so all eighteen tests passed while every desk upload wrote a filename
-- into the column that answers "which handset captured this".
--
-- That column is not spare. Migration 010 created it for the POD path, packages/demo-api/server.ts
-- populates it from the `x-device-id` header the mobile engine sends with every chunk, and
-- packages/demo-api/demoApi.integration.test.ts asserts the value that arrives. A scanned air
-- waybill filed from a desk has no device, and writing 'mawb-scan.pdf' there would have made
-- "which device produced this document" answer nonsense for exactly the documents that have no
-- device - silently, because nothing reads the column back except one mobile assertion about its
-- own rows.
--
-- So: a column of its own, and device_id left null for a desk upload. The filename is worth
-- keeping - it is the only provenance a scan carries, and the operator who filed it will look for
-- the name they dragged in - but it is provenance about the FILE, not about a handset.
--
-- RANGE ORDER (rule 9): references public.lr_documents (010) only. LOWER than 104.

alter table public.lr_documents add column if not exists source_filename text;

comment on column public.lr_documents.source_filename is
  'AT-SVC-014 · the name of the file as it was uploaded, for a document that arrived through POST /doc/upload. Null for a generated document (there was no file) and null for a POD arriving from a handset (the device is the provenance, and it is in device_id). Never used for lookup: it is what the operator who filed the scan will recognise.';

comment on column public.lr_documents.device_id is
  'The handset that captured this document, from the x-device-id header on POST /photos/chunk. Null for anything filed from a desk - a scan has a filename (source_filename, 104) and no device. 104 exists because the upload path briefly wrote a filename here.';
