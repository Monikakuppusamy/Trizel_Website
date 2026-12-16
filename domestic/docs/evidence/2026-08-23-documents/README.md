# The three documents the portal had to apologise for · browser evidence · 23 August 2026

TRZ-DOC lane (wave 3). `docs/15` A.3 row **P3** — *"Document Access · LR, MAWB, tax invoice, POD as
soon as generated"* — and the document half of go-live criterion 4.

**What changed.** The customer portal shipped on 22 August with one working document (the POD) and
three sentences of apology:

> The printable lorry receipt is not produced by the platform yet.
> Air waybill 098-44556677 has been issued. The scanned copy is not held by the platform yet.
> Tax invoice … has been issued. The PDF copy is not produced by the platform yet.

All three are now produced. Everything below was driven in a real browser against the demo API on
port **8795**, on a clean-room database with `scripts/seed-demo.sql` applied. No mock anywhere: the
three HTML files in this folder were **downloaded through the customer's own door**
(`GET /portal/documents/:id/file` → `public.portal_document_bytes`, migration 035) as `coastal`, and
the PNGs are those exact files rendered in a browser at A4 width.

`rows-behind-the-screenshots.txt` is the Postgres side of the same run — every row each artefact is
showing, read from the same database with `psql`.

**Signed in as** `coastal` — Latha Narayanan of **Coastal Polymers Pvt Ltd** (`DEMO-C3`).
**The shipment** is `BLIS/MAA/26/000954`: Chennai → Mumbai, door to door, 3 pieces of polymer
granules, delivered and invoiced. It is the only fixture on which all four documents can exist.

---

## 01 · `01-lorry-receipt.png` · `01-lorry-receipt.html`

**Proves:** the proposal's first module — *"a digital Lorry Receipt replacing the handwritten form"* —
now prints. All nine field sections of `docs/01` §6.2 are on one A4 page, **in the order the paper
form already has them**, because Broekman's staff are switching from a form they know:

| §6.2 | On the page | Value in this run |
|---|---|---|
| 1 Header | Consignment | `BLIS/MAA/26/000954` · 19-08-2026 · air door-to-door · Prepaid · MAWB `098-44556677` · flight `6E-332` · Invoiced |
| 2 Parties | Parties | Coastal Polymers, Sipcot Phase II Hosur, PIN 635109 → Konkan Packaging, Taloja MIDC, PIN 410208 |
| 3 Cargo | Cargo | 1 carton, 3 pieces, 55×45×40 cm · declared 74 kg · at pickup 74 kg · airline-confirmed 75 kg · **chargeable 75 kg** |
| 4 Customer references | Customer references | invoice `CP/INV/26-27/0921` · **E-Way Bill `441122338899`** · `CP-RES-4418 × 2`, `CP-PLY-2201 × 1` |
| 5 Transport | Transport | Chennai MAA / Tamil Nadu → Mumbai BOM / Maharashtra · picked up 19-08 16:05 · delivered 20-08 18:05 · POD 20-08 22:05 |
| 6 Charges (sell) | Charges | **withheld** — "Freight prepaid · charges are settled by the account holder and are not printed on this receipt" |
| 7 Costs (buy) | *absent* | no model in the renderer has a field for a cost, a vendor or a margin (ADR-014 §4) |
| 8 Insurance | Insurance and special instructions | "Not captured · the LR carries no insurance fields yet (docs/01 §6.2 section 8)" |
| 9 Special flags | same block | SFR number — (none on this LR) |

Below them, the three signature blocks a paper LR has. Two are pre-filled from what the platform
actually witnessed: the driver's pickup, and **S Bhosale · 20-08-2026 18:05 IST** on the consignee
block, captured by the delivery module.

**The red strip and the diagonal watermark** are the invented-GSTIN gate (ADR-014 §5). See 03.

*Charges on a `to_pay` consignment DO print* — the consignee settles the freight on delivery, so the
amounts must be on the paper they are handed. Asserted in `documentRender.test.ts` and, against the
real schema, in `documentService.integration.test.ts` ("withholds the charges unless the payment term
entitles the reader to them").

**Rows:** `public.lr_documents` kind `lr`, origin `generated`, 17,691 bytes, operation_id
`ebe32cea-286f-5e3f-a658-dc3df4739348` (a UUIDv5 of `"lr:<house_record_id>"`, which is why
regenerating replaces this row instead of adding a second one).

---

## 02 · `02-air-waybill-record.png` · `02-air-waybill-record.html`

**Proves:** the MAWB details Trizel holds, presented as a reference document that **says what it is**.

The amber notice, in the document itself:

> This is Trizel's record of master air waybill `098-44556677`, **not a scan of the airline's
> original**. It reproduces the flight, route and weight details the platform holds for your
> shipment. When the airline's signed copy is uploaded it replaces this page automatically and this
> notice disappears.

That last sentence is a fact about the schema, not a promise: migration 037's binding trigger
prefers an **uploaded** document over a **generated** one of the same kind. Proven in both directions
— upload a scan and the customer gets the scan; withdraw it and Trizel's record comes back rather
than the document disappearing (`doc_generated_documents.test.sql` UP-01..UP-07).

**The one thing deliberately not on this page:** the master's other shipments. `098-44556677` also
carries `000952`, `000953`, `000976`, `000978`, `000985`, `000990` and `000991` — several of them
another customer's. A customer-facing air waybill copy that listed them would hand one customer the
shipment list of the next (REQ-SEC-04). The page says so where the table would be: *"Other shipments
on the same flight are not listed."* Asserted against the real linked records, not against a
hard-coded list.

Aggregate master weight is absent for a different reason: nothing in the platform aggregates it yet
(`docs/15` A.1 row 2), and inventing a number on a document is worse than omitting it.

**Rows:** `public.lr_documents` kind `mawb`, origin `generated`, 13,821 bytes, document_number
`098-44556677`.

---

## 03 · `03-tax-invoice.png` · `03-tax-invoice.html`

**Proves:** `invoiceService.printModel()` — which has carried every mandatory field of an Indian tax
invoice since 22 August and had no reader — now renders to A4.

`BLIS/INV/26-27/00001`, 23-08-2026, FY 2026-27, **inter-state · IGST** (Tamil Nadu → Maharashtra):

- **Supplier** legal name, address, GSTIN `33AAACB0000B1Z9` + state code 33, PAN, CIN, LUT
- **Recipient** Coastal Polymers `DEMO-C3`, billing address, GSTIN `33AAACC3333C1ZP` + state code
- **Place of supply** Maharashtra **27** · **Purchase order `PO-CP-2026-021`** (the proposal's
  "PO number on every invoice") · currency INR
- **Shipments covered** — LR, service, MAWB, flight, route, chargeable weight, E-Way Bill, the
  customer's own invoice number
- **Charges** — SAC per line (`996531`, `996532`, `996763`), quantity, unit, rate, taxable, GST rate,
  IGST, line total. Line 4 is the **Mathadi disbursement**: no SAC, 0 %, marked *"reimbursed at cost,
  no GST"*
- **Tax summary by SAC** and the totals that tie to it: taxable 6,800.00 + disbursement 150.00 +
  IGST 1,224.00 = **8,174.00**
- **Amount in words** — Rupees Eight Thousand One Hundred Seventy Four Only
- **IRN block, marked ready and NOT filed**: *"This invoice carries every field the Invoice
  Registration Portal requires and the platform holds the IRN payload for it, but no GST Suvidha
  Provider is configured (`gst.gsp = none`, demo assumption ASM-08), so no Invoice Reference Number
  or signed QR code has been obtained."*
- Bank details, the declaration, and an authorised-signatory block

### The red strip and the watermark — read this before showing anyone the invoice

**The supplier GSTIN, PAN and CIN are invented.** `33AAACB0000B1Z9`, `AAACB0000B`,
`U63090TN2026PTC000000` are demonstration values seeded by `scripts/seed-demo-fin.sql` and logged as
founder-owed in `docs/08` on 22 August. Until this lane they lived inside a JSON print model a
developer read. They now appear on a page that looks like a tax invoice — the kind of artefact that
gets forwarded, filed, or handed to an auditor by someone who was never told it was a demo.

So the document refuses to look innocent. Every generated document carries a red strip
(**PLACEHOLDER REGISTRATION NUMBERS — NOT A VALID DOCUMENT**) and a diagonal watermark that survives
printing, and the invoice adds *"It must not be filed, claimed against, or treated as evidence of a
supply."*

The gate is the tenant config key **`supplier.identifiers_verified`**, false by default and absent
from the seed. **The founder sets it when Broekman's real registrations are on file; nothing else
changes on that day.** It is a config key rather than a match on the three placeholder strings
because a string match would pass the moment anybody typed a *different* invented number.

**Rows:** `public.customer_invoices` `BLIS/INV/26-27/00001`, status `issued`, `grand_total_paise`
817,400 · `public.lr_documents` kind `tax_invoice`, origin `generated`, 19,174 bytes,
`source_invoice_id` pointing back at that invoice.

---

## 04 · `04-portal-documents-panel.png` — the panel no longer apologises

**Proves:** the customer opens `BLIS/MAA/26/000954` and the Documents panel offers **four documents,
four Open buttons, and no apology**.

**Exactly what produced this state**, because it matters that none of it is seeded fiction:
`scripts/seed-demo.sql`, then two real operator actions through the API — `POST /doc/backfill` as
`priya` (operations) renders the lorry receipt and the air waybill record for every LR in the
tenant, and `POST /fin/invoices` + `/issue` + `POST /doc/invoices/:id` as `meena` (finance) raises,
issues and renders the tax invoice for this shipment. A **plain seed with no operator action** shows
the same four rows with the lorry receipt and air waybill still saying *"has not been generated
yet"* and the tax invoice saying *"available once the shipment has been invoiced"* — which is the
accurate answer, and is what `packages/demo-api/portal.integration.test.ts` asserts.

The automated suite proves the same chain without any manual step: `docRoutes.integration.test.ts`
generates the receipt and the air waybill on this shipment and asserts three of the four rows carry
bytes, and proves the tax-invoice half on **`BLIS/MAA/26/000983`**, TRZ-DOC's own LR — because
issuing an invoice advances an LR to `invoiced`, and under the LR mutation ownership rule in
`scripts/seed-demo.sql` a lane may only advance a number from its own block.

| | | |
|---|---|---|
| Lorry receipt | A4 page · 17 KB · Aug 23 | **Open** |
| Air waybill | A4 page · 13 KB · Aug 23 | **Open** |
| Proof of delivery | Photograph · 160 bytes · Aug 20 | **Open** |
| Tax invoice | A4 page · 19 KB · Aug 23 | **Open** |

Nothing on this screen was special-cased to make that happen. `packages/ui-harness/src/portal/ShipmentDetail.tsx`
already rendered an Open button when `available` was true and the reason when it was false; what
changed is that `available` is now true, because migration 037's trigger binds a projection row to
real bytes in `public.lr_documents` on every refresh. The status badge reads **DELIVERED, INVOICED**.

**Rows:** section 2 of `rows-behind-the-screenshots.txt` — four `public.portal_documents` rows,
`available = t`, `unavailable_reason` null, each `source_document_id` pointing at the exact
`lr_documents` row that holds its bytes.

---

## 05 · `05-portal-still-accurate-when-absent.png` — and still says why, when it should

**Proves:** the apology path was not deleted, because it is still the right answer.

`BLIS/MAA/26/000950` has only been booked. Its panel:

| | |
|---|---|
| **Lorry receipt** | **Open** — the driver takes the receipt to the pickup, so it exists from the moment the LR does |
| Air waybill | *"Available once the shipment is on a flight and the airline issues an air waybill."* |
| Proof of delivery | *"Available once the shipment has been delivered and the delivery team uploads the signed copy."* |
| Tax invoice | *"Available once the shipment has been invoiced."* |

Every unavailable row **404s** rather than serving an empty file, asserted over HTTP in
`docRoutes.integration.test.ts` and at the database level in `doc_generated_documents.test.sql`
(DR-04).

**A fourth sentence exists that this screenshot cannot show**, because `/doc/backfill` had already
rendered every receipt in the tenant. When an LR has no receipt yet the panel says *"Your lorry
receipt for this shipment has not been generated yet"* — **not** 035's *"not produced by the platform
yet"*, which stopped being true the moment a generator existed. That wording is asserted three times:
`doc_generated_documents.test.sql` NX-04, `documentService.integration.test.ts` ("still says why,
accurately…"), and `docRoutes.integration.test.ts` over HTTP.

---

## How to reproduce

```bash
bash scripts/cleanroom-verify.sh                 # fresh database, all migrations, all suites
DB=$(cat /tmp/cleanroom_db)
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=$DB PORT=8795 npx tsx packages/demo-api/server.ts &

TOK=$(curl -s -X POST localhost:8795/auth/login -H 'content-type: application/json' \
      -d '{"username":"priya","password":"ops"}' | jq -r .access_token)
curl -s -XPOST localhost:8795/doc/backfill -H "authorization: Bearer $TOK" -H 'x-contract-version: 2'
# … generate + issue an invoice as meena/invoice, then POST /doc/invoices/:id

cd packages/ui-harness && TRIZEL_PORTAL_API=http://127.0.0.1:8795 \
  npx vite --config vite.portal.config.ts --port 5279       # sign in as coastal / portal
```

## What is NOT here

- **No PDF.** The documents are HTML built for A4 print; the browser is the PDF writer
  (`Print → Save as PDF`). The reasoning, the cost of that choice, and the three things that would
  reverse it are in `docs/adr/ADR-014-document-generation.md`.
- **No scanned MAWB upload route.** The schema, the preference rule and the tests for it exist; the
  route does not. When the airline's copy arrives it replaces Trizel's record with no further change.
- **No withdrawal of a document after an invoice is cancelled.** `generateTaxInvoice` refuses to
  re-render a cancelled invoice, but a copy already stored stays until something replaces it. That is
  an invoice-lifecycle decision (FIN's), and it is open.
