# Contract Spec — Finance desk: view the stored tax-invoice document

Status: **PENDING** — not yet built. First pilot node for the Scarlet Delivery Line's
acceptance-criteria convention (see the Scarlet repo, `platform/AUTONOMOUS_DELIVERY_LINE.md`),
piloted here via `metadata.acceptanceGated` rather than a repo-wide flip — see that repo's
`lib/engine-builder/acceptance-spec.ts` for why Trizel isn't gated wholesale yet.

## The requirement, in the founder's own words

> "the raise form takes identifiers rather than pickers, and nothing on it renders the stored
> PDF"

— `HANDOFF.md`, 23 August 2026, "The four things a newcomer gets wrong," item 1, describing the
finance desk's remaining gaps after the wave-8 session that built it out.

This spec covers only the second half — **"nothing on it renders the stored PDF."** The first
half (raise-form identifiers vs. pickers) is a separate, unrelated screen and a separate node;
see Non-goals.

## Our interpretation

"The stored PDF" does not literally mean a PDF file — every document this system generates is
stored as rendered HTML (`content_type: 'text/html; charset=utf-8'`, confirmed live, see
Verified below), not a PDF binary. Read charitably, the founder's complaint is: **the finance
desk's Invoice Detail screen shows only a live, in-browser recomputation of the invoice
(`printModel()`), never the actual stored document a customer would receive** — the same
distinction `InvoiceDetail.tsx`'s own header comment draws between "the print model" and "the
same model the stored PDF is rendered from." An operator checking an invoice today has no way
to confirm those two are still the same thing; if the print-model template ever drifted from
what's actually stored, this screen would not show it.

## Acceptance criteria

- **AC1** — For an issued, non-consolidated ("individual") invoice, the finance API client
  (`domestic/packages/ui-harness/src/fin/api.ts`) exposes a function that, given the invoice id
  and its `printModel().shipments[].lr_id`, returns the metadata of the stored `tax_invoice`
  document whose `source_invoice_id` matches the invoice — using only the existing
  `GET /doc/lr/:lrId/documents` route (no backend change needed; see Verified below, where this
  chain is confirmed to already work end-to-end via curl).
  Test: `domestic/packages/ui-harness/tests/finance-desk-invoice-document.spec.ts` (`AC1`).

- **AC2** — The Invoice Detail screen, when viewing an issued individual invoice for which a
  stored tax-invoice document exists, renders a control (a link or button, not merely text) that
  opens or downloads the actual stored bytes at `GET /doc/documents/:id/file` — distinct from,
  and in addition to, the existing "Raise a credit note" action.
  Test: `domestic/packages/ui-harness/tests/finance-desk-invoice-document.spec.ts` (`AC2`).

- **AC3** — When no stored tax-invoice document exists yet for an issued invoice (the generate
  step has not run), the screen says so rather than silently omitting the control — matching
  this codebase's own standing rule against a disabled control that explains nothing (compare
  the Cancel/Edit refusal `InvoiceDetail.tsx` already implements for issued invoices).
  Test: `domestic/packages/ui-harness/tests/finance-desk-invoice-document.spec.ts` (`AC3`).

## Non-goals

- **Consolidated invoices** (`kind === 'consolidated'`). A consolidated invoice generates one
  stored document PER covered LR (`documentService.ts`'s own header: "A CONSOLIDATED INVOICE
  renders one document per LR it covers... the same page... but each covered LR needs its own
  row"). Presenting N identical-content documents as "the" stored PDF for one invoice is a real
  design question (pick one? show all N? merge?) that deserves its own decision, not a default
  buried inside this node. This spec's criteria apply only to `kind === 'individual'`.
- **The raise-invoice form's identifiers-vs-pickers gap.** Named in the same HANDOFF sentence,
  but a different screen, a different fix, and no dependency on this one.
- **Generating the document on demand from this screen** if none exists yet. AC3 only requires
  the screen to say so; wiring an on-demand "Generate now" action (calling the existing, already
  idempotent `POST /doc/invoices/:invoiceId`) is a reasonable fast-follow, not required here.
- **Changing `printModel()`'s response shape.** Not needed — `shipments[].lr_id` is already
  present and sufficient (confirmed below); adding a document reference directly to
  `printModel()` would be a convenience refactor, not a fix for anything broken.
- **The customer portal's own document view** (`Finance.tsx`, screen 07 in the 23-Aug evidence
  folder). Confirmed working since wave 5 per that evidence doc; this spec is about the LSP's
  own finance desk only.

## Golden journey touched

The finance desk invoice-review flow documented in
`domestic/docs/evidence/2026-08-23-finance-desk/index.md`, screens 01-02 (`Invoices`,
`Invoice detail and warnings`). This spec's screenshot below is the same screen, same demo
persona (`meena` / `invoice`), same invoice (`BLIS/INV/26-27/00001`) that evidence doc already
uses as its running example — chosen deliberately for continuity with existing evidence, not
picked at random.

## Open questions

None blocking. The one open design question (how a consolidated invoice's N documents should be
presented) is explicitly out of scope here, not silently deferred — see Non-goals.

## Verified against real code / real data — 29 August 2026

Not written from the HANDOFF prose alone. Before drafting the criteria above:

1. **Ran the real clean-room** (`bash domestic/scripts/cleanroom-verify.sh`, local Postgres, not
   the Engine's) — `CLEAN-ROOM VERDICT: PASS`, all of domestic's own suites green (platform's
   11 known-red suites are pre-existing and unrelated, same as every prior run on record).
2. **Read the real source**: `InvoiceDetail.tsx` (confirmed it calls only `printModel()`),
   `invoiceService.ts`'s `printModel()` return shape (confirmed `shipments[].lr_id` present;
   confirmed NO document reference anywhere in the shape), `documentService.ts` and
   `doc.ts`/`fin2.ts` routes (confirmed `GET /doc/lr/:lrId/documents` and
   `GET /doc/documents/:id/file` both exist and are unrelated to any invoice-specific route),
   and `api.ts` (confirmed zero references to any `/doc/*` route — the finance UI's own client
   has never called this subsystem for invoices).
3. **Drove the real, running screen live** — started the demo API (port 8792) against the
   seeded clean-room database and the finance harness (`vite.fin.config.ts`, port 5277), signed
   in as `meena`/`invoice`, opened `BLIS/INV/26-27/00001` (a real seeded, issued, individual
   invoice), and read the full rendered page text. Confirmed: the only action offered is
   "Raise a credit note"; no mention anywhere on the page of a document, PDF, download, or file.
4. **Proved the backend chain already works, empirically, not by inspection alone** — with a
   real `meena` session token:
   - `GET /doc/lr/<BLIS/MAA/26/000983's id>/documents` → 200, returns a `tax_invoice` document
     (id `923bff68-b984-4ccd-85df-695ad67e0764`) whose `source_invoice_id` matches
     `6245944c-51de-495f-95e2-2d39a687c6f9` (this invoice) exactly.
   - `GET /doc/documents/923bff68-b984-4ccd-85df-695ad67e0764/file` → 200, 19,190 bytes,
     `content-type: text/html; charset=utf-8`, body contains `TAX INVOICE` and
     `BLIS/INV/26-27/00001`.
   - **Conclusion this changes**: no backend work is needed for AC1-AC3. The entire gap is that
     the finance UI never calls a chain that already fully works today.

## What this session did NOT verify

The frozen test file (`finance-desk-invoice-document.spec.ts`) is written as a Playwright spec,
following the same tool `apps/e2e` already uses elsewhere in this monorepo — but `@playwright/
test` is not yet a `domestic/` devDependency (domestic's install is standalone; see
`nodeModulesDir` in the Scarlet Engine's `TRIZEL_PROFILE`), so **this session did not execute
it**. Adding the one new devDependency and running `pnpm install --filter` (or equivalent) inside
`domestic/` is the explicit, named prerequisite — not a silent assumption — for actually running
this test; per this repo's own hard constraint, a builder encountering it missing should print
`GATE_FAILED: missing dependency @playwright/test` rather than install it unasked. The gap the
test encodes was nonetheless independently verified live, by hand, in steps 3-4 above.

## Amendment, 22 October 2026 (series change)

The demo document series changed to `BLI/{fy}/{seq6}` (GST Rule 46(b), 16 characters), so the frozen
test's invoice-number LITERALS were renumbered and nothing else in it was touched:

- `BLIS/INV/26-27/00001` became `BLI/26-27/009009`: a seeded, issued, individual invoice whose
  customer has a GSTIN on file, which a stored tax invoice needs. The seeded rpt invoices 009001 to
  009005 belong to customers with none, and the generator refuses them with
  `RecipientGstinMissingError`. 009009 is also the invoice the Monday launch script documents.
- `BLIS/INV/26-27/09008` became `BLI/26-27/009008`: a seeded, issued invoice with no stored document,
  the AC3 precondition.

A freshly seeded database stores no documents, so the AC1/AC2 precondition is established outside the
frozen file, in `domestic/packages/ui-harness/tests/finance-desk-invoice-document.setup.ts`. It is a
Playwright setup project that ONLY this spec's project depends on (see `domestic/playwright.config.ts`),
so no other spec needs the finance harness or writes anything. It calls
`POST /doc/invoices/<id of 009009>` as `meena` / `invoice`, the call `monday-up.sh` makes.

The header comment at line 23 of the frozen file (`BLIS/INV/26-27/00001 is the same invoice ...`) was
left as it was written and predates the renumbering: it now names the old series, and the invoice the
test opens is `BLI/26-27/009009`. The "Golden journey" and "Verified" sections above keep the old
numbers on purpose: they record what was run on 29 August.
