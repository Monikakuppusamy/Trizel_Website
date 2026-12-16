-- dom173 · TRZ-203 · a version-5 operation id on lr_documents belongs to the generated document it names, and to nothing else.
--
-- THE STATE BEFORE THIS FILE, in status terms. A generated document (lorry receipt, air waybill copy, tax invoice, credit note) is stored
-- at an operation id that is a function of what it is a document OF: a version-5 UUID over the fixed namespace of "kind:house record"
-- (a credit note adds its own number), computed by documentOperationId in packages/domain/src/documentService.ts. Anyone who can see a
-- lorry receipt can compute every id its documents will ever be stored at, and no policy or constraint on public.lr_documents looked at
-- the operation id. So a row of any other kind could be filed at one of those ids first, and the document that belonged there was then
-- refused by store() (HTTP 409, PR 230) on every attempt, until someone with database access gave the row another operation id. That is
-- an availability block, not a leak: PR 230 stopped store() writing the document into the row. Two ways to file such a row were measured
-- on a clean-room copy at dom130 (18 Oct 2026):
--   * the application's own photo route. POST /photos/chunk inserts a pod_photo at whatever operation id the client sends and does not
--     look at the id; shipments.deliver, which five of the 25 platform roles hold, is what it asks for. A 6-byte JPEG filed at a lorry
--     receipt's id was answered 200, and POST /doc/lr/:id then answered 409 on every attempt, the row staying.
--   * a direct INSERT. The control group of doc_pod_photo_write_gate.test.sql (LR-01 to LR-25) files a document of kind lr at an id of
--     its choosing as each of the 25 platform roles seated in one tenant, and all 25 are admitted; its OK group shows mawb, signature
--     and other admitted for three of the seats dom130 refuses a pod_photo. An UPDATE of the operation id of a row a seat can see is
--     open as well (SQ-16 of doc_generated_id_reserved.test.sql, red before this file).
--
-- THE RULE. A row of public.lr_documents may hold a version-5 operation id only if it is a generated row AND the id is exactly the one its
-- own kind, house record and number compute. Everything else is refused with 23514. A client that chooses its own operation ids (the
-- handset makes version-4 ids, trizel-mobile src/engine/queue.ts uuid()) never meets it; the generated ids are the whole version-5
-- space this table is asked to hold, so reserving it takes nothing from a client.
--
-- HOW, AND WHY A CHECK. The rule is about what a row IS (its identity), not about who may write it: it must hold for the seat that files
-- a photo, for a seat that reaches the table through the data API, for the service role and for the table owner, on INSERT and on
-- UPDATE alike (a re-key onto a document's id, a re-kind or a renumbering of a stored document). A restrictive policy binds only
-- authenticated and would have needed an INSERT and an UPDATE policy; the UPDATE of this table is an open decision (isolation-
-- convention.md section 2.2 rule 6) and a policy would have settled part of it by the back door. A CHECK settles nothing about who may
-- write: it changes no grant, no policy and no census. The existing siblings are the same kind of rule (lr_documents_generated_shape,
-- lr_documents_uploaded_shape, dom037 and dom103).
--
-- THE EXPRESSION.
--   * substr(operation_id::text, 15, 1) is the version digit of the canonical text form. Postgres reads upper case, braces and a
--     missing or moved hyphen as the same uuid and prints it back canonically, so no spelling gets around it.
--   * the id a row must hold is documentOperationId's: uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23', kind || ':' ||
--     house_record_id), and for a credit note ... || ':' || document_number. house_record_id::text is the canonical text, and
--     documentOperationId names the house record by that text too, whatever spelling its caller holds. The namespace is DOC_NAMESPACE
--     in documentService.ts, fixed forever (changing it orphans every stored document), so it is written here once. Drift between the
--     two is caught by every generation in documentService.integration.test.ts (a stored document would be refused) and by SH-01 of
--     doc_generated_id_reserved.
--   * IS NOT DISTINCT FROM and not =. A CHECK passes when its expression is NULL, and a credit note with no document_number makes the
--     computed id NULL: with = the row would be admitted at a version-5 id of its choosing. SQ-09 of the suite is that case.
--
-- WHAT THIS CHANGES. A row that is not a generated document can no longer be filed at, or moved onto, a version-5 operation id, by anyone.
-- A refused INSERT or UPDATE is an ordinary Postgres error (23514, the constraint's name). The photo route asks first and answers 400
-- before it stages anything (isGeneratedDocumentId, the same rule in code); it would otherwise have answered the CHECK as HTTP 500.
-- store() is unchanged: every id it writes is its own document's, so the CHECK admits it, and the guard PR 230 added stays as the
-- second line for a row written before this file (below).
--
-- WHAT THIS DOES NOT CHANGE.
--   * Who may file or change a document of any kind. No grant and no policy changes here. The UPDATE of lr_documents stays an open
--     decision: a seat that can see a document can still overwrite its bytes. A seat can also still file a row that CLAIMS to be
--     generated, of the right kind and house record, at the document's own id (origin is a column the writer sets); its bytes sit
--     there until the document is stored, and store() then replaces them, so nothing is blocked.
--   * What a stored generated document can no longer have done to it: it cannot be re-kinded or moved to another house record, and a
--     stored credit note cannot be renumbered, because the id would stop matching. A lorry receipt's, air waybill copy's or tax
--     invoice's document_number is not part of its id and stays editable, and a non-generated row can still be re-kinded.
--   * A non-generated row can still be filed at ANY version-4 id, so two writers can still collide on a client-chosen id exactly as
--     before; that is the idempotency key doing its job.
--   * A generated row at an id that is not version 5 is admitted (older fixtures and seeds have them). The rule reserves the space; it
--     does not demand that every generated row sits in it.
--
-- A DATABASE THAT ALREADY HOLDS A ROW WHICH BREAKS THE RULE cannot take this file until that row has another operation id. Such a row is
-- one filed ahead of its document under the old behaviour, or one the old store() wrote a document into. ADR-014 decision 3 gives the
-- read-only query that lists exactly the rows this constraint rejects, so run it before the push. The file moves and judges nothing: it
-- drops the constraint if it is there and adds it, in ONE block, and adding a CHECK constraint tests every stored row in the same
-- statement. If a stored row breaks it, the block fails, the file stops with 23514 and a message that names the remedy, and nothing is
-- left behind in ANY way of running the file that was measured: psql -1 runs it in one transaction, and psql -f runs the block as the
-- statement it is, so the constraint is either added with every row checked or not added at all. (psql -f without ON_ERROR_STOP goes
-- on to the COMMENT below, which then fails because there is no constraint; exit status 3 is what ON_ERROR_STOP gives.) The file
-- starts from no constraint of that name. One added by hand and left NOT VALID stays as it was when the block fails (the block rolls
-- back its own drop), and psql -f without ON_ERROR_STOP then replaces its comment with this file's.
-- WHY IT STOPS AND DOES NOT ADD THE CONSTRAINT NOT VALID AND WARN. While a violating row stands, EVERY UPDATE of that row is refused
-- (23514), whatever column the statement names, and one of the statements that updates it is withdraw_invoice_documents (dom017),
-- which issuing a full credit note calls: an invoice the row names could then not be credited in full, months later, in a customer-facing
-- flow. A warning in a push log is easy to miss and that failure is not. For the same reason do not leave a constraint added NOT VALID
-- by hand standing over such a row; the LG group of doc_generated_id_reserved.test.sql shows what it does to the row. For a row that
-- only holds a slot (its bytes are its own), the remedy keeps the row as evidence:
--   update public.lr_documents set operation_id = extensions.uuid_generate_v4() where id = '<the id the query lists>';
-- and then the file is run again. Measured, with these statements: the case "the migration file refuses a database that still holds a
-- row which breaks the rule" in documentService.integration.test.ts runs this file over such a row, and the cases under "the migration
-- file applied with psql" in docRoutes.integration.test.ts run it with real psql, with and without ON_ERROR_STOP, and show the table
-- as it was afterwards.
-- Two things about the remedy that are NOT measured by those tests. First, run the query as a role that bypasses row-level security
-- (the database owner or service_role; lr_documents does not force RLS): a seat sees only the kinds its role may see, so a seat's list
-- can be short, and a short list only makes this file fail again. Second, re-keying frees the slot and does nothing about the row's
-- bytes. A row the old store() wrote a document into still holds that document under the row's own kind, which a seat of a narrower
-- role may be able to read (dom102 keys money visibility on the stored kind). Withdrawing the row does not help: no read policy on
-- lr_documents looks at withdrawn_at, which only closes the customer's doors (dom017, dom037). So look at each listed row's bytes
-- before re-keying it (ADR-014 decision 3 gives the query). When a row holds the bytes of a document it is not, do not re-key it. If its
-- operation id is that document's own id for its house record, re-kind it to that document's kind instead: it then passes this rule,
-- dom102's money visibility applies to it, and nothing is moved or deleted. Otherwise keep a copy of the row outside the database and
-- delete it, then generate the document again (its document route, or POST /doc/backfill); until then the customer is told the
-- document is not prepared yet. Every one of these statements runs as the owner or service_role: authenticated may not delete.
--
-- LOCKING. ADD CONSTRAINT takes ACCESS EXCLUSIVE on lr_documents, holds it for one scan of the table to test every stored row, and
-- keeps it until the file commits when the file runs in one transaction. The check reads five narrow columns and never the bytes: a few
-- milliseconds for the ~100 rows of a clean-room database (7 ms measured), growing with the row count. The block sets lock_timeout to
-- 5s before it takes the lock and puts back the value it found once the constraint is in, so the setting reaches no later statement
-- or file in the same transaction (when the block fails, its own rollback puts the value back). Without it, an ALTER waiting behind
-- one long read of lr_documents (a report, a portal download) would make every later read and write of the table queue behind the
-- ALTER for as long as that read lasts. With it, the file gives up after 5 seconds with 55P03 and a message that says so, nothing is
-- added or dropped, and it is run again at a quieter moment.
--
-- TO TAKE THIS RULE OFF BY HAND: alter table public.lr_documents drop constraint lr_documents_generated_id_reserved;
-- Nothing else changes: the table, its grants and its policies stay. This line is the only way to take the rule off on its own. The
-- per-file reverse that scripts/generate-reverse.py writes for this file says NOTHING TO DROP, because the generator drops only objects
-- a file creates and lr_documents is dom010's; running that reverse alone leaves the constraint in place. REVERSE.sql removes it with
-- the table.
--
-- PUSHING IT. 20260823200113 sorts before migrations an environment may already hold (the platform's 2026-10 and 2026-11 files), so on
-- such an environment a plain `supabase db push` refuses it as out of order: push with --include-all, after the query in ADR-014
-- decision 3 has come back empty. --include-all pushes EVERY pending migration that sorts before the environment's latest, not this
-- file alone, so first list what it would push (`supabase migration list`, or `supabase db push --include-all --dry-run`).
--
-- RANGE ORDER (rule 9): references public.lr_documents (010) and its columns kind (036), origin and document_number (037), and
-- extensions.uuid_generate_v5 (the uuid-ossp extension). All LOWER than 173.

do $$
declare
  found_lock_timeout text := current_setting('lock_timeout');
begin
  perform set_config('lock_timeout', '5s', true);
  alter table public.lr_documents drop constraint if exists lr_documents_generated_id_reserved;
  alter table public.lr_documents add constraint lr_documents_generated_id_reserved check (
    substr(operation_id::text, 15, 1) <> '5'
    or (
      origin = 'generated'
      and operation_id is not distinct from case
        when kind = 'credit_note'
          then extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'credit_note:' || house_record_id::text || ':' || document_number)
        else extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, kind || ':' || house_record_id::text)
      end
    )
  );
  perform set_config('lock_timeout', found_lock_timeout, true);
exception when check_violation then
  raise exception 'dom173: lr_documents_generated_id_reserved cannot be added, because a stored row already holds a version-5 operation id that is not its own. Nothing was moved and nothing was added. List the rows with the read-only query headed "rows the constraint rejects" in ADR-014 decision 3, run as a role that bypasses row-level security, look at each row''s bytes first (ADR-014 says what to do with a row that holds another document''s bytes), give each one another operation id (update public.lr_documents set operation_id = extensions.uuid_generate_v4() where id = ''<the id>''), and run this migration again.'
    using errcode = '23514', hint = 'ADR-014 decision 3';
when lock_not_available then
  raise exception 'dom173: lr_documents_generated_id_reserved was not added, because the lock on public.lr_documents was not granted within 5 seconds (another session was using the table). Nothing was moved and nothing was added. Run this migration again when the table is quieter.'
    using errcode = '55P03';
end $$;

comment on constraint lr_documents_generated_id_reserved on public.lr_documents is
  'TRZ-203 (dom173). A version-5 operation id is the generated document''s own: origin generated, and exactly documentOperationId(kind, house record, credit note number). The generated ids are the whole version-5 space this table holds, so a client that chooses its own ids (version 4) never meets it. A database that holds a stored row which breaks it cannot take the migration until that row has another operation id.';
