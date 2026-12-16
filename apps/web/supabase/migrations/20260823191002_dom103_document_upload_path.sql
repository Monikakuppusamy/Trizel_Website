-- 103 · TRZ-DOC10 · AT-SVC-014 · the upload path: a ceiling, a shape, and the route registered.
--
-- Migration 010 put document bytes in a `bytea` column and said in its own comment that production
-- moves them to object storage. AT-SVC-012 (domestic/docs/AT-SVC-012-document-store-comparison.md,
-- 23 Aug) measured what that comment has cost so far and recommended converging byte custody onto
-- the platform's existing private bucket - a 3-5 day piece of work with a migration window, not
-- this lane's. It also recorded, in §6.3, the trigger that would make the two stores genuinely
-- duplicated rather than apparently so: "an upload route landing in the domestic module ... that is
-- the moment to re-read this document." THIS IS THAT MOMENT, and re-reading it changes nothing
-- about the recommendation. What it changes is the urgency of the ONE defect that document named
-- and could not fix from where it stood:
--
--     "No size or type ceiling. The platform enforces 20 MiB and 8 MIME types at the bucket. The
--      domestic table enforces neither."
--
-- Measured before this file existed: zero CHECK constraints on public.lr_documents mentioning
-- octet_length or content_type; zero length guards in packages/domain/src/documentService.ts; and
-- the chunked POD path in packages/demo-api/server.ts writes `parts = parts || $2` in a loop with
-- no ceiling on the accumulation and no ceiling on the DECLARED total either. An unbounded bytea
-- insert into the primary is an availability problem before it is anything else: the whole document
-- is materialised in the Postgres backend, then in Node, then in the response, and it sits in the
-- WAL and in every dump. Generating documents is safe by construction - a rendered A4 page is a few
-- kilobytes - so the exposure arrives with the upload route, which is why the ceiling arrives with it.
--
-- THE NUMBER IS NOT INVENTED. 20 MiB and this MIME list are the platform's own, from
-- storage.buckets id='shipment-documents' (20260310223740, widened by 20260624060558). Using the
-- same two values is what makes the eventual move to that bucket a change of custody rather than a
-- change of contract: nothing that is accepted here would be rejected there.
--
-- RANGE ORDER (rule 9): references public.lr_documents (010), public.photo_upload_staging (010) and
-- public.trz_write_paths (063). All LOWER than 103.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE CEILING · 20 MiB, at the row and at the staging buffer
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Both, and the second is the one that matters. A guard only on lr_documents refuses the finished
-- document AFTER public.photo_upload_staging.parts has already accumulated every byte of it, which
-- is the resource the guard exists to protect. So: refuse the DECLARED total before a single chunk
-- is stored, refuse the accumulation whatever was declared, and refuse the finished row.
alter table public.lr_documents drop constraint if exists lr_documents_byte_ceiling;
alter table public.lr_documents add constraint lr_documents_byte_ceiling
  check (octet_length(bytes) <= 20971520);

alter table public.photo_upload_staging drop constraint if exists photo_upload_staging_declared_ceiling;
alter table public.photo_upload_staging add constraint photo_upload_staging_declared_ceiling
  check (total_bytes > 0 and total_bytes <= 20971520);

alter table public.photo_upload_staging drop constraint if exists photo_upload_staging_buffer_ceiling;
alter table public.photo_upload_staging add constraint photo_upload_staging_buffer_ceiling
  check (octet_length(parts) <= 20971520);

comment on constraint lr_documents_byte_ceiling on public.lr_documents is
  'AT-SVC-014 · 20971520 bytes (20 MiB), the same limit storage.buckets carries for the platform''s own shipment-documents bucket. Chosen so that moving these bytes into that bucket later is a change of custody and not a change of what the product accepts.';
comment on constraint photo_upload_staging_declared_ceiling on public.photo_upload_staging is
  'AT-SVC-014 · the cheapest possible refusal: an upload that DECLARES more than the ceiling is refused before its first chunk is stored.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · THE TYPE · the platform's eight, plus the one this module generates
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Normalised before comparison because a content type legitimately carries parameters: the document
-- generator stores 'text/html; charset=utf-8' and a browser will send 'IMAGE/JPEG' if it feels like
-- it. split_part/lower/btrim are all IMMUTABLE, so this is a valid CHECK rather than a trigger.
--
-- text/html is ours and not the bucket's: packages/domain/src/documentRender.ts renders an A4 print
-- page, which is the domestic module's document format today (ADR-014 names the archived PDF as a
-- later change with a named trigger). Everything else is the bucket's list verbatim.
alter table public.lr_documents drop constraint if exists lr_documents_content_type_allowed;
alter table public.lr_documents add constraint lr_documents_content_type_allowed
  check (lower(btrim(split_part(content_type, ';', 1))) in (
    'text/html',                                                                  -- generated (documentRender.ts)
    'application/pdf', 'image/jpeg', 'image/png', 'image/tiff',                   -- storage.buckets shipment-documents
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',          -- .xlsx
    'application/vnd.ms-excel',                                                   -- .xls
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',    -- .docx
    'application/msword'                                                          -- .doc
  ));

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · THE SHAPE OF AN UPLOADED DOCUMENT
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 037 constrained a GENERATED document to say when and from which template it was rendered. The
-- other half was never stated: an UPLOADED document must NOT claim either, because a scan of a
-- master air waybill has no render version and a `generated_at` on it is a fact about nothing. The
-- portal's binding trigger orders candidates by `coalesce(generated_at, captured_at)`, so an
-- uploaded row carrying a generated_at would sort by a timestamp that describes no render.
alter table public.lr_documents drop constraint if exists lr_documents_uploaded_shape;
alter table public.lr_documents add constraint lr_documents_uploaded_shape
  check (origin <> 'uploaded' or (generated_at is null and render_version is null));

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 4 · THE ROUTE, REGISTERED BEFORE IT SHIPS  (migration 063's census, rule 16 on the permission)
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- packages/domain/tests/pltNegativePaths.integration.test.ts derives every HTTP path from source and
-- fails in BOTH directions, so this row is not documentation - the route does not ship without it.
--
-- WHY documents.generate AND NOT A NEW PERMISSION. public.app_permissions is an enum, and migration
-- 036 recorded the standing reason to avoid widening one: "widening a check is reversible where
-- dropping an enum value is not". Uploading a document and rendering one are the same act from the
-- authorisation model's point of view - a document appears that did not exist - so the existing
-- value carries it.
--
-- THE GRANT LIST, checked rather than the name (rule 16). `documents.generate` is held by exactly
-- six roles, and all six are inside the carrier:
--     lsp_accounts · lsp_account_manager · lsp_billing_specialist · lsp_operations_manager
--     · lsp_owner · owner
-- No customer, partner, subcontractor, vendor or shipper_* role holds it, and neither does any of
-- the three FIELD roles. `owner` is on the list because a Makerkit account owner must be able to
-- operate their own tenant; a customer holds `owner` on their OWN account, and trz_may_see /
-- has_permission are asked against the CARRIER's account, where they hold nothing.
--
-- WHAT THIS MEANS FOR THE DELIVERY TEAM, said plainly rather than discovered later: lsp_delivery_staff
-- does NOT hold documents.generate and therefore cannot use this route. They do not need it - the
-- POD arrives from the handset through POST /photos/chunk, gated on shipments.deliver, which is the
-- leg that produces it. This route is the DESK's upload: a scanned master air waybill from the
-- airline, a signed lorry receipt come back from the customer, a countersigned POD arriving by
-- email. Two doors because they are two different acts by two different people.
do $$
begin
  if not exists (select 1 from public.role_permissions
                  where role = 'lsp_operations_manager' and permission::text = 'documents.generate') then
    raise exception 'AT-SVC-014: documents.generate is not held by the operations desk, so POST /doc/upload would be registered against a permission nobody who needs it has';
  end if;
  if exists (select 1 from public.role_permissions
              where permission::text = 'documents.generate'
                and (role in ('customer','partner','subcontractor','vendor','member',
                              'lsp_driver','lsp_airport_staff','lsp_delivery_staff')
                     or role like 'shipper\_%')) then
    raise exception 'AT-SVC-014: documents.generate has been granted to a role outside the carrier''s desk; POST /doc/upload must be re-gated before it ships';
  end if;
end $$;

insert into public.trz_write_paths (path_key, method, command, surface, audience, is_write, required_permissions, personas_today, note) values
('/doc/upload', 'POST', '', 'documents', 'staff', true, '{documents.generate}', '{}',
  'AT-SVC-014 · upload a document against a parent LR: lr, mawb, tax_invoice or pod_photo. Bytes are base64 in the body, the parent is named in it, and the caller must hold documents.generate AND be able to see the LR (migration 102). Bounded at 20 MiB and to nine content types. The delivery team''s own POD path is POST /photos/chunk, gated on shipments.deliver.')
on conflict (path_key, method, command) do update
  set required_permissions = excluded.required_permissions, note = excluded.note;
