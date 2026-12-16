-- TRZ-DOC · 037 · generated documents: provenance, in-place regeneration, and the projection binding
--
-- Migration 036 (PORTAL) widened `lr_documents.kind` to name the three documents the proposal
-- promises the customer — lr, mawb, tax_invoice — and said plainly that naming them created no
-- generator. This migration is the other half: the columns a GENERATED document needs, the ability
-- to regenerate one in place, and the one rule that makes the portal and the ops screens serve it
-- with no special case.
--
-- THREE THINGS HAPPEN HERE.
--
-- 1 · PROVENANCE ON lr_documents. A POD photo and a rendered lorry receipt are both documents, but
--     only one of them was witnessed by a human with a phone. `origin` separates them:
--       'uploaded'  · someone put a file in (the delivery module's POD; a scanned MAWB, when one
--                     is ever uploaded). Existing rows are all of this kind, hence the default.
--       'generated' · the platform rendered it from its own data at a known version.
--     A generated row must say WHEN it was rendered and by WHICH template version, so a document
--     that predates a template fix is detectable rather than merely old.
--
-- 2 · REGENERATION IS AN UPDATE, NOT AN INSERT. `operation_id` is already `not null unique`, so the
--     document service derives a DETERMINISTIC id per (house record, kind) — a UUIDv5 in a fixed
--     namespace — and upserts on it. Regenerating an LR after its weight is corrected therefore
--     REPLACES the bytes behind the same document, and the customer's link keeps working. Inserting
--     a second row instead would leave the first row's bytes in the table with nothing pointing at
--     them, and would make `portal_documents_shipment_kind_uq` show a customer two lorry receipts.
--     That needs an UPDATE policy and grant: 010 gave `authenticated` select + insert only, and the
--     self-deriving GRANT-BRIDGE skips this table precisely because it already had a SELECT grant.
--
-- 3 · THE PROJECTION BINDS TO REAL BYTES, WHOEVER REFRESHES IT. `public.refresh_portal_projection`
--     (035) writes one `portal_documents` row per kind per shipment and, for the three it had no
--     generator for, wrote `available = false` with the reason a customer would want to read. It is
--     called on EVERY portal read (`packages/demo-api/routes/portal.ts`), so a document service that
--     "published" a row by updating it would be overwritten seconds later by the next page load.
--     The binding therefore lives in a BEFORE INSERT trigger on the projection table rather than in
--     the projector, which means:
--       · migration 035 is not rewritten here, so wave 2's 330-line projector keeps exactly one
--         definition and cannot silently diverge from a copy of itself living in this file;
--       · the projector's promise ("available = true requires real bytes behind it") becomes true
--         BY CONSTRUCTION instead of by convention — this trigger is the only thing in the system
--         that may flip it, and it flips it only from a row it has just read out of lr_documents;
--       · the apology text for these three kinds is rewritten HERE when there are still no bytes,
--         because 035's wording ("not produced by the platform yet") stopped being true the moment
--         a generator existed. One owner for "does this document exist", and therefore one owner
--         for what the customer is told when it does not.
--     Proven in migrations/tests/doc_generated_documents.test.sql, both directions.
--
-- RANGE ORDER (rule 9): references public.lr_documents (010), public.portal_documents +
-- public.portal_shipments (034) and public.customer_invoices (013) — all LOWER than 037.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1 · provenance
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.lr_documents add column if not exists origin            text not null default 'uploaded';
alter table public.lr_documents add column if not exists generated_at      timestamptz;
alter table public.lr_documents add column if not exists document_number   text;
alter table public.lr_documents add column if not exists render_version    text;
alter table public.lr_documents add column if not exists source_invoice_id uuid references public.customer_invoices(id) on delete set null;

alter table public.lr_documents drop constraint if exists lr_documents_origin_check;
alter table public.lr_documents add constraint lr_documents_origin_check
  check (origin in ('uploaded', 'generated'));

-- A generated document that cannot say when and from which template it was rendered is not
-- reproducible, and a document nobody can reproduce is not evidence.
alter table public.lr_documents drop constraint if exists lr_documents_generated_shape;
alter table public.lr_documents add constraint lr_documents_generated_shape
  check (origin <> 'generated' or (generated_at is not null and render_version is not null));

comment on column public.lr_documents.origin is
  'uploaded = a human put this file in (POD photo, a scanned MAWB) · generated = the platform rendered it from its own data (037). An uploaded document of a given kind always outranks a generated one.';
comment on column public.lr_documents.generated_at is 'When the render ran. Null for uploaded documents; captured_at is the capture moment of those.';
comment on column public.lr_documents.document_number is 'The identifier printed on the document: the LR number, the MAWB number, or the invoice number. Denormalised so a document can be found by what it says it is.';
comment on column public.lr_documents.render_version is 'Template version (packages/domain/src/documentRender.ts DOCUMENT_RENDER_VERSION). Lets a document rendered before a template fix be found and regenerated.';
comment on column public.lr_documents.source_invoice_id is 'tax_invoice only · the customer_invoices row this was rendered from. A consolidated invoice renders one document per LR it covers, each pointing back here.';

create index if not exists lr_documents_kind_lookup_idx
  on public.lr_documents (account_id, house_record_id, kind, generated_at desc);
create index if not exists lr_documents_invoice_idx
  on public.lr_documents (account_id, source_invoice_id) where source_invoice_id is not null;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2 · regeneration in place
--
-- Same shape as every other policy in this schema: the row's account, or a role on it. A customer
-- account holds no role on the LSP's account and so cannot reach this table at all — that is the
-- property the portal rests on, and it is unchanged; the customer's read path stays
-- public.portal_document_bytes (035).
-- ─────────────────────────────────────────────────────────────────────────────
drop policy if exists "lr_documents_update_policy" on public.lr_documents;
create policy "lr_documents_update_policy" on public.lr_documents
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id))
  with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant update on table public.lr_documents to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3 · the projection binds to real bytes
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.portal_document_bind_bytes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ps record; v_doc record; v_mawb text; v_inv text; v_wd text;
begin
  -- The POD arrives already resolved by the projector (it had bytes all along). Only the three
  -- kinds 036 named and 037 can now produce are looked up here.
  if new.available or new.kind not in ('lr', 'mawb', 'tax_invoice') then return new; end if;

  select ps.lsp_account_id, ps.source_house_record_id into v_ps
    from public.portal_shipments ps where ps.id = new.portal_shipment_id;
  if not found or v_ps.source_house_record_id is null then return new; end if;

  -- An UPLOADED document beats a GENERATED one of the same kind, always. A scanned master air
  -- waybill from the airline is the carrier's original; Trizel's rendered record is a stand-in for
  -- it. The moment the real one exists, the customer gets the real one.
  select d.id, d.content_type, d.byte_size,
         coalesce(d.generated_at, d.captured_at) as issued_at
    into v_doc
    from public.lr_documents d
   where d.account_id      = v_ps.lsp_account_id
     and d.house_record_id = v_ps.source_house_record_id
     and d.kind            = new.kind
     -- WITHDRAWN (017): the invoice behind this copy no longer stands, so it is not a candidate.
     -- Without this clause the projection would go on advertising a tax invoice that was reversed
     -- in full, and a customer would download an amount nobody owes.
     and d.withdrawn_at is null
   order by (d.origin = 'uploaded') desc, coalesce(d.generated_at, d.captured_at) desc, d.id desc
   limit 1;

  if found then
    new.available          := true;
    new.source_document_id := v_doc.id;
    new.content_type       := v_doc.content_type;
    new.byte_size          := v_doc.byte_size;
    new.issued_at          := coalesce(new.issued_at, v_doc.issued_at);
    new.unavailable_reason := null;                -- there is nothing left to apologise for
    return new;
  end if;

  /* ── still nothing. Say why, ACCURATELY ────────────────────────────────────────────────────
     035 wrote "not produced by the platform yet" and "the scanned copy is not held by the platform",
     which were true when no generator existed and are not true now: the generator exists and simply
     has not been run for this shipment. The sentence is rewritten here rather than in 035 for the
     same reason the binding is here — one owner for "does this document exist", and no second copy
     of a 330-line projector. Anything genuinely not yet possible (no flight, no invoice) keeps
     saying exactly that. */
  if new.kind = 'lr' then
    new.unavailable_reason :=
      'Your lorry receipt for this shipment has not been generated yet. Every field that would print on it is on this page.';

  elsif new.kind = 'mawb' then
    select ms.mawb_number into v_mawb
      from public.house_records hr
      join public.master_shipments ms on ms.id = hr.master_shipment_id
     where hr.id = v_ps.source_house_record_id and hr.account_id = v_ps.lsp_account_id;
    new.unavailable_reason := case
      when v_mawb is not null then
        'Air waybill ' || v_mawb || ' has been issued. Our copy of it has not been prepared for this shipment yet.'
      else
        'Available once the shipment is on a flight and the airline issues an air waybill.' end;

  elsif new.kind = 'tax_invoice' then
    select ci.invoice_number into v_inv
      from public.customer_invoice_lines cil
      join public.customer_invoices ci on ci.id = cil.customer_invoice_id
     where cil.account_id = v_ps.lsp_account_id
       and cil.house_record_id = v_ps.source_house_record_id
       and ci.issued_at is not null and ci.cancelled_at is null
     order by ci.issued_at desc limit 1;
    -- A withdrawn copy is a different sentence from one that was never prepared: the customer is
    -- being told the document is gone, not late. v_wd is the invoice whose copies were withdrawn.
    select d.withdrawn_reason into v_wd
      from public.lr_documents d
     where d.account_id = v_ps.lsp_account_id and d.house_record_id = v_ps.source_house_record_id
       and d.kind = 'tax_invoice' and d.withdrawn_at is not null
     order by d.withdrawn_at desc limit 1;
    new.unavailable_reason := case
      when v_wd is not null then v_wd || ' A corrected invoice will be issued.'
      when v_inv is not null then
        'Tax invoice ' || v_inv || ' has been issued. Its printable copy has not been prepared yet.'
      else
        'Available once the shipment has been invoiced.' end;
  end if;

  return new;
end $$;

comment on function public.portal_document_bind_bytes() is
  'TRZ-DOC 037 · the ONLY thing that may set public.portal_documents.available for kinds lr/mawb/tax_invoice, and it does so only from a public.lr_documents row it has just read. Runs on every projector refresh, so a generated document survives the refresh that every portal page load performs.';

drop trigger if exists portal_documents_bind_bytes on public.portal_documents;
create trigger portal_documents_bind_bytes
  before insert on public.portal_documents
  for each row execute function public.portal_document_bind_bytes();

-- The customer's door (035) already refuses a document that is not theirs and 404s one that is not
-- available. Nothing about that changes: this migration only makes `available` true more often.
