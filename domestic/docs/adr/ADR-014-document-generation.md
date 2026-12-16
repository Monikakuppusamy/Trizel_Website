# ADR-014 · How Trizel produces the lorry receipt, the air waybill copy and the tax invoice

**Status** accepted (TRZ-DOC lane, 23 Aug 2026) · **Supersedes nothing** · **Follows** ADR-007 (customer-safe projection), ADR-011 (charge tax attributes), ADR-013 (customer principal and the portal surface)

---

## Context

The proposal promises a customer four documents "as soon as they exist": the **lorry receipt**, the **master air waybill**, the **tax invoice** and the **POD**. Its first module is "a digital Lorry Receipt replacing the handwritten form".

Before this lane, exactly one of the four existed. The delivery module uploads a POD photograph; nothing in the platform produced the other three. Migration 036 named them in `lr_documents.kind` and said so plainly, and the customer portal shipped on 22 Aug telling the customer, per shipment:

> The printable lorry receipt is not produced by the platform yet.
> Air waybill 098-44556677 has been issued. The scanned copy is not held by the platform yet.
> Tax invoice BLIS/INV/26-27/00001 has been issued. The PDF copy is not produced by the platform yet.

That was the honest state and the right thing to ship. It is not a state a demo can go to Broekman in: **a digital lorry receipt that cannot be printed has not replaced a handwritten form**, and the tax invoice is a statutory document that `invoiceService.printModel()` already assembles field-for-field and nothing renders.

Four decisions had to be made.

---

## Decision 1 · HTML built for A4 print, not a PDF toolchain

**Documents are HTML pages with a print stylesheet: `@page { size: A4 portrait }`, `print-color-adjust: exact`, repeating table headers, `page-break-inside: avoid` on rows. The browser is the PDF writer.**

### Why

| | HTML + `@page` | Headless Chromium (Puppeteer/Playwright) | A PDF library (pdfkit, PDFMake) | LaTeX / wkhtmltopdf |
|---|---|---|---|---|
| New system dependency in the clean-room | none | a ~150 MB browser download, and a second browser in a lane that already owns one | none | a system binary the clean-room would have to install |
| Package weight for a demo | none | large | moderate | n/a |
| Layout language | CSS, the same one the ops desktop and portal already use | CSS | hand-positioned boxes, a second layout language to maintain | a third |
| Fidelity of the brand system | exact — the same tokens as `packages/ui-harness/src/ops/theme.css` | exact | re-implemented by hand and free to drift | re-implemented |
| Bytes the platform holds | the document's source | a PDF | a PDF | a PDF |
| What the customer gets | a page that prints to A4, or Print → Save as PDF | a PDF | a PDF | a PDF |

The clean-room runs on an 8 GB machine shared between lanes and must reproduce green from an empty database with no new system dependency (`docs/CLEANROOM.md`). Adding a headless browser to render a demo document fails that test twice over — once on weight, once on the rule that a demo must not acquire a heavyweight dependency it does not need.

The decisive argument is not weight, though. It is that **every machine that can open the customer portal can already paginate A4 and produce a PDF**, because that is what a browser's print pipeline is. Rendering server-side to PDF buys byte-identical output; it costs a whole toolchain and a second implementation of the brand system.

### What this costs, stated

- **The platform does not hold a byte-identical PDF.** Two people printing the same lorry receipt on different browsers get pages that are the same document and not the same bytes. For an operational receipt this is how paper already works. For an **archival tax invoice under a GST audit** it may not be enough.
- **Fonts are loaded from Google Fonts** (as the ops desktop and portal already do). Offline, the document falls back to the system stack and stays legible; the tabular-numeral behaviour survives via `font-variant-numeric`. A truly archival document would embed its faces.
- **Page numbers and "page 1 of N"** are not printed. CSS `@page` counters are unevenly supported and the documents are short.

### What would change the decision

Any of these, and this ADR gets superseded rather than argued with:

1. Broekman's auditors, or a GSP integration (Q-11 / ASM-08), require an **archived immutable PDF** per invoice.
2. The platform starts **e-mailing** documents rather than linking to them — an attachment should be a PDF, not an HTML file.
3. **Digital signatures** on the invoice become a requirement.

In all three cases the change is *additive*: the same templates render, and a PDF step is added behind them. That is why the renderer is a pure function from a model to a string, and why the model, not the markup, is what the tests assert on.

---

## Decision 2 · The projection binds to bytes in a trigger, not in the projector

`public.refresh_portal_projection` (migration 035) is called on **every portal read** (`packages/demo-api/routes/portal.ts`). Anything that "published" a document by updating a `portal_documents` row would be overwritten by the next page load.

Three options:

1. **Rewrite the projector** in migration 037 with the document block replaced. Explicit, but it copies a 330-line function into a second file, and the two copies can then disagree silently — the exact failure mode that made `ON CONFLICT DO NOTHING` cost wave 1 four defects.
2. **Publish from the service**, and accept that a refresh reverts it. Rejected: it is broken by design, and broken on a timer.
3. **A `BEFORE INSERT` trigger on `public.portal_documents`** that, for the three kinds, looks up whether real bytes exist and rewrites the row it is about to insert. **Chosen.**

The trigger has a property the other two do not: it makes 035's own promise — *"`available = true` requires real bytes behind it: nothing here is generated"* — **true by construction**. It is the only thing in the system that may set `available` for `lr`, `mawb` or `tax_invoice`, and it does so only from a `lr_documents` row it has just read. `public.portal_documents` has no INSERT/UPDATE policy and no write grant to `authenticated`, so there is no other path.

The trigger also owns the sentence shown when there are still no bytes, because 035's wording stopped being true the moment a generator existed. It now distinguishes *"has not been generated yet"* (the receipt, which can be produced today) from *"available once the shipment is on a flight"* (an air waybill that cannot exist yet). One owner for "does this document exist" is one owner for what the customer is told when it does not.

**An uploaded document outranks a generated one of the same kind.** Trizel's air waybill record is a stand-in for the airline's original; the moment a scan is uploaded, the customer gets the scan and the "this is our record, not a scan" notice disappears. Proven in both directions, including that withdrawing the scan restores the record rather than taking the document away.

---

## Decision 3 · A document's identity is a function of what it is a document of

`lr_documents.operation_id` is `not null` and unique per account (`lr_documents_account_operation_uq`, `(account_id, operation_id)`, since dom120). A generated document takes a **deterministic UUIDv5** over a fixed namespace of `"{kind}:{house_record_id}"` (a credit note adds its own number), and the write is an upsert on it.

Consequences:

- Regenerating a lorry receipt after a weight correction **replaces the bytes behind the customer's existing link**. The link does not change and nothing is orphaned.
- Inserting a second row instead would leave the first row's bytes in the table with nothing pointing at them, and `portal_documents_shipment_kind_uq` would show a customer two lorry receipts.
- This needs an UPDATE policy and grant on `lr_documents`, which migration 010 did not give and the self-deriving `GRANT-BRIDGE` skips (it only fills tables that lack a SELECT grant). There is still **no DELETE** grant: a document is replaced, never quietly removed.
- `origin` ('uploaded' | 'generated'), `generated_at` and `render_version` make a generated document reproducible. A document rendered before a template fix can be *found* — `render_version` is the query — rather than merely being old.
- **The upsert replaces only the row that is that document** (part of TRZ-203, 18 Oct 2026). The operation id can be computed by anyone who can see the lorry receipt, and a row filed at it first by another seat used to receive the document: the conflict branch did not set `kind`, so the bytes of an invoice ended up in a row of the kind the filer chose, which a driver can read (a driver cannot read a `tax_invoice` row). `store()` now updates the row at that id only where its `kind` and `house_record_id` are the document's (`where lr_documents.kind = excluded.kind and lr_documents.house_record_id = excluded.house_record_id`), and otherwise writes nothing and raises `DocumentCollisionError`: HTTP 409 from the document routes and the credit-note document route, and named in the result of `POST /doc/backfill`. The row in the way stays, and every attempt meets the same refusal until it is cleared; no route in the application clears it (`authenticated` has no DELETE, and no route changes an operation id). Since `dom173` (next bullet) only a row written before that migration can be in the way. Giving it a fresh operation id keeps it as evidence (`update public.lr_documents set operation_id = extensions.uuid_generate_v4() where id = '<the id the error names>'`, which a seat that can see the row can run by a direct call, and the table owner can run too); deleting it also works. The next generation then stores the document as a new row. A generated document stored before this change into a row it should not be in is found by this read-only query, which returns nothing on a healthy database (it reads the namespace and the id format of `documentOperationId`, which are fixed forever):

  ```sql
  select d.id, d.kind, d.origin, d.house_record_id, d.document_number, d.generated_at, d.operation_id
    from public.lr_documents d
   where d.origin = 'generated'
     and d.operation_id is distinct from
         case when d.kind = 'credit_note'
              then extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'credit_note:' || d.house_record_id::text || ':' || d.document_number)
              else extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, d.kind || ':' || d.house_record_id::text)
         end
   order by d.generated_at;
  ```

- **A version-5 operation id is the generated document's own** (`dom173`, part of TRZ-203, 18 Oct 2026). The id can be computed by anyone who can see the lorry receipt, and until `dom173` nothing looked at it on the way in: the photo route (`POST /photos/chunk`) filed a `pod_photo` at any operation id a seat holding `shipments.deliver` sent it, and a direct INSERT could file a row of any other kind the seat's role may file, so a seat could hold the slot of a lorry receipt, an air waybill copy, a tax invoice or a credit note, and `store()` refused that document on every attempt (the guard above turns a leak into a refusal to store, and a refusal that routine delivery staff could place and no route could lift). `lr_documents_generated_id_reserved` is a CHECK that lets a row hold a version-5 operation id only if it is a generated row and the id is exactly the one its kind, house record and (for a credit note) number compute: `substr(operation_id::text, 15, 1) <> '5' or (origin = 'generated' and operation_id is not distinct from <the id documentOperationId makes>)`. It binds every writer, on INSERT and on UPDATE, takes nothing from a client that chooses its own ids (the handset makes version 4), changes no grant and no policy, and leaves `store()` as it is, because every id `store()` writes is its own document's. The photo route asks first (`isGeneratedDocumentId`) and answers 400 `reserved_operation_id`, because the CHECK alone would be HTTP 500. The alternatives, as weighed: refusing the id at the photo route alone leaves the data API open (25 of 25 platform roles could file a kind `lr` row at an id of their choosing); letting `store()` move a row that is not the document off the id writes to another seat's row on a statutory path and relies on an UPDATE of `lr_documents` that is an open decision; a separate key for generated documents (a new column, a different conflict target, a backfill) reaches no more than a constraint on the id that already exists. The namespace is written in the constraint once, and drift between it and `DOC_NAMESPACE` is caught by every generation in the integration suite, because a document stored under a drifted namespace is refused by the constraint. The one case left is a database that already holds a row filed ahead of its document, or one the old `store()` wrote a document into: it cannot take `dom173` until that row has another operation id. The file adds the constraint in one block that tests every stored row; when one breaks it the block fails, the file stops with 23514 and a message that names the remedy, and nothing is left behind in any way of running it that was measured (`psql -f` with or without `ON_ERROR_STOP`, `psql -1`). It stops and does not add the constraint NOT VALID with a warning because every UPDATE of such a row is refused until it is re-keyed, `withdraw_invoice_documents` is one of the statements that updates it, and issuing a full credit note calls that function, so a warning would have become a failure in a customer-facing flow later (for the same reason a constraint added NOT VALID by hand should not be left standing over such a row). The remedy is the one above (`update public.lr_documents set operation_id = extensions.uuid_generate_v4() where id = '<id>'`, which keeps the row as evidence), and the file is then run again. The query above lists only a row the old `store()` wrote into (`origin = 'generated'`); a row that merely holds a slot is still `uploaded` and is not on it. **Rows the constraint rejects:** this read-only query lists both kinds, returns nothing on a healthy database, and is the one to run before the push:

  ```sql
  select d.id, d.kind, d.origin, d.house_record_id, d.operation_id
    from public.lr_documents d
   where substr(d.operation_id::text, 15, 1) = '5'
     and not (d.origin = 'generated'
          and d.operation_id is not distinct from
              case when d.kind = 'credit_note'
                   then extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'credit_note:' || d.house_record_id::text || ':' || d.document_number)
                   else extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, d.kind || ':' || d.house_record_id::text)
              end)
   order by d.captured_at;
  ```

  Five things about running it and the file, none of them measured by the tests that run the file:

  - **Run the query as a role that bypasses row-level security** (the database owner or `service_role`; `lr_documents` does not force RLS). A seat sees only the kinds its role may see, so its list can be short, and a short list only makes `dom173` fail again.
  - **Look at each listed row's bytes before re-keying it.** Re-keying frees the slot and does nothing about the bytes: a row the old `store()` wrote a document into still holds that document under the row's own kind, which a seat of a narrower role may be able to read (`dom102` keys money visibility on the stored kind). Withdrawing the row does not help, because no read policy on `lr_documents` looks at `withdrawn_at`; it only closes the customer's doors (`dom017`, `dom037`). When a row holds the bytes of a document it is not, do not re-key it. If its operation id is that document's own id for its house record, re-kind it to that document's kind: it then passes the rule, `dom102`'s money visibility applies to it, and nothing is moved or deleted. Otherwise keep a copy of the row outside the database, delete it, and generate the document again (its document route, or `POST /doc/backfill`); until then the customer is told the document is not prepared yet. All of these run as the owner or `service_role`, because `authenticated` may not delete. A row that only holds a slot (its bytes are its own) is re-keyed and kept as evidence. To look: `select id, kind, origin, content_type, byte_size, encode(substring(bytes from 1 for 200), 'escape') as first_bytes from public.lr_documents where id = '<id>';`
  - **Push with `--include-all`** on an environment that already holds later migrations: `20260823200113` sorts before the platform's 2026-10 and 2026-11 files, and a plain `supabase db push` refuses it as out of order. `--include-all` pushes every pending out-of-order migration, not this file alone, so list them first (`supabase migration list`, or `supabase db push --include-all --dry-run`).
  - **The file sets `lock_timeout` to 5 seconds** before it takes its lock and puts the value it found back once the constraint is in. When another session holds `lr_documents` it stops with 55P03 and adds nothing, and it is run again later.
  - **To take the rule off on its own**, use the `drop constraint` line in the file's header. The generated per-file reverse says NOTHING TO DROP, because `lr_documents` is `dom010`'s, so running it alone leaves the constraint in place; `REVERSE.sql` removes it with the table.

**A consolidated invoice renders one document per LR it covers.** A customer reaches a document through a *shipment* (`portal_documents` is keyed on `portal_shipment_id`), so each covered LR needs its own row. The alternative — one row plus a lookup — would put a special case in the portal door for exactly one kind of document.

**A draft invoice is never stored.** `previewTaxInvoice` renders one, with a DRAFT strip and no invoice number, so finance can read it before issuing. `generateTaxInvoice` refuses, because a stored document is a document a customer can download and a customer must not download an invoice nobody has issued.

---

## Decision 4 · What a printed document may say about money

Two rules, both structural rather than filtered.

**Buy-side is absent from the type.** No model in `packages/domain/src/documentRender.ts` has a field for a cost line, a vendor, a buy rate, a margin or a gross profit — the same discipline `public.portal_shipments` applies (ADR-007, CONF-07, REQ-SEC-04). A document cannot leak a cost it was never handed. The negative tests assert against the vendor names that really are in the database, so the scan is proven able to find something before it is trusted to find nothing.

**Sell-side prints only when the payment term entitles the reader to it.**

| Payment mode | Charges on the lorry receipt | Why |
|---|---|---|
| `to_pay` | printed in full, with SAC and total | the consignee settles the freight on delivery; the amount must be on the paper they are handed |
| `prepaid` | withheld, term stated | the money is between the carrier and the account holder; the receipt travels to a consignee who is not a party to it |
| `to_be_billed` | withheld, term stated | the charges are raised on the tax invoice against the consignment |

This is a judgement about a paper document, not a security boundary, and the founder may reverse it. Recorded here because a receipt that prints a price to the wrong reader is a commercial leak of the same family as CONF-07, and the failure is silent.

---

## Decision 5 · An invented GSTIN must be impossible to miss

The supplier GSTIN, PAN and CIN in the demo tenant are **invented** (`33AAACB0000B1Z9`, `AAACB0000B`, `U63090TN2026PTC000000`, seeded by `scripts/seed-demo-fin.sql`, logged in `docs/08` on 22 Aug as owed by the founder). Until this lane they appeared only inside a JSON print model a developer read. They now appear on **a rendered page that looks like a tax invoice** — the kind of artifact that gets forwarded, filed, or handed to an auditor by someone who was never told it was a demo.

So the rendered document refuses to look innocent. While `tenant_config` key **`supplier.identifiers_verified`** is false — its default, and its demo value — every generated document carries:

- a red strip at the head of the page: **PLACEHOLDER REGISTRATION NUMBERS — NOT A VALID DOCUMENT**, naming the affected fields and what clears them;
- a diagonal watermark across the sheet, with `print-color-adjust: exact` so it survives printing;
- on the tax invoice specifically: *"It must not be filed, claimed against, or treated as evidence of a supply."*

**It is a config key, not a string match on the three placeholder values.** A string match would pass the moment anybody typed a *different* invented number, which is the failure it exists to prevent. The founder sets the key when Broekman's real registrations arrive; no template changes on that day, and the tests assert both states.

---

## Consequences

- The customer portal's Documents panel offers four working documents instead of one, and still says why — accurately — for anything that does not exist yet.
- `docs/15` A.3 row P3 ("presumes three generators that have no atomic task") is closed at the generator level. Go-live criterion 4's document half now has bytes behind it.
- Invoices became **showable**: `invoiceService.printModel()` had every mandatory field of an Indian tax invoice and no reader.
- The ops screens get the same documents through `/doc/lr/:id/documents` and `/doc/documents/:id/file` with no special case, because storage is `lr_documents` and nothing else.
- **Not built, and named rather than left implicit:** a cancelled invoice does not withdraw a document already downloaded — `generateTaxInvoice` refuses to re-render a cancelled invoice, but the previously stored copy stays until something regenerates or replaces it. That is an invoice-lifecycle decision (FIN's), not a rendering one, and it is open.
- **Not built:** an upload path for a scanned MAWB. The schema, the preference rule and the tests for it exist; the route does not. When the airline's copy arrives it will replace Trizel's record with no further change to the projection or the portal.
