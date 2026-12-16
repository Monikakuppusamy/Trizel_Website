# CargoWise One push and pull · design note

**Version 0.1 · DRAFT FOR THE SESSION · 7 November 2026 · checked against commit `b671a82` (`domestic/phase-1a`)**
**Task TRZ-347, issue #390 · accountable: Monika · reviewed by: Senthil (L3) · working session with Broekman Finance held by Sai on 11 November 2026**

| | |
|---|---|
| **Status** | Questions prepared. Nothing in this note is agreed yet. Every column headed *Agreed* is blank until the session. |
| **Requirements** | 1A-FIN-023, 1A-FIN-024, 1A-FIN-025, 1A-FIN-026, 1A-FIN-027, 1A-FIN-037, 1A-FIN-040, 1A-FIN-041, 1A-FIN-012, 1A-FIN-019, 1A-FIN-029, 1A-VEN-007, 1A-VEN-009 (workbook v0.3) |
| **Client answers** | OQ-004, OQ-060 (the interface and its design), OQ-005, OQ-046, OQ-061, OQ-074, OQ-155, all decided 20 October 2026 |
| **Decisions since** | CR-59 (6 Nov): the CargoWise route, interface or files, push and pull, is settled **at** the 11 Nov session, not before. Prepare the questions and a sketch of the messages; do not build the feed ahead of it. |
| **Built from it** | TRZ-212 (the push and anything pulled), TRZ-183 (the batch-file fallback), TRZ-349 (PAN, TDS section, reverse-charge flag in the pushed vendor invoice), TRZ-351 (job number and customer reference on every document), TRZ-214 (monthly reconciliation) |
| **Companion sheet** | `domestic/docs/cw1-mapping-template.md` (TRZ-251): the charge-code, tax and ledger mapping. Take **both** to the session. This note says *what moves, which way, when and how*; the template says *how each line is coded in CW1*. |
| **Licence** | TRZ-348 (Sai): what Broekman's CW1 licence allows in each direction. Asked at the same session (CR-59) and recorded in section 4. |

---

## 1 · What this note must record (TRZ-347 "Done when")

For **each item exchanged with CW1**: what is pushed or pulled, the **direction**, the **frequency**,
the **mechanism**, and **Broekman Finance's agreement**. Items the licence does not allow are listed
with their **fallback**. After the session TRZ-212 is re-read against the note (section 9).

The note is finished when sections 3, 4 and 8 are filled in from the session and signed. Until then it
is the question pack Sai takes into the room.

---

## 2 · Already decided (20 October 2026) · confirm, do not reopen

| # | Decision | Source |
|---|---|---|
| D1 | The CW1 interface is **in Phase 1**. CW1 stays Broekman's financial system of record; operations and billing move to Trizel. Strategic intent: Trizel replaces CW1 later. | OQ-004 · 1A-FIN-041 |
| D2 | Trizel **pushes three document types**, and only these: issued customer invoices; customer credit notes, treated like invoices; approved and finalised vendor invoices. | OQ-004 · 1A-FIN-023, 1A-FIN-025 |
| D3 | **Stay in Trizel, never pushed:** vendor cost lines, tariffs, provisions, the approval workflow, month-end accruals (finance posts the accrual journal in CW1 from Trizel's accrual report). | OQ-004, OQ-005, OQ-059 · 1A-FIN-025, 1A-FIN-041 |
| D4 | **Nothing returns from CW1 in Phase 1:** no payment, receipt, outstanding or refund status for invoices or vendor invoices. AR, receipts and ageing live in CW1. | OQ-004, OQ-061 · 1A-FIN-019, 1A-FIN-024, 1A-FIN-029, 1A-VEN-009 |
| D5 | **Mechanism:** preferred is a near-real-time push on each finalise event through CW1's standard integration (eAdaptor / XML), if the licence allows. Fallback: a scheduled batch file (for example hourly or daily) in CW1's import format, numbered, per period, with control totals. | OQ-060 · 1A-FIN-023, 1A-FIN-037 |
| D6 | **Trigger:** finalising is the single trigger. For a customer invoice the IRN is obtained first; only then is it pushed. | 1A-FIN-040 |
| D7 | **Vendor invoices go gross**, with the vendor PAN and TDS section as reference fields and a reverse-charge yes/no flag. CW1 applies TDS and accounts for reverse charge; Trizel computes no deduction. | OQ-046, OQ-155 · 1A-VEN-007 |
| D8 | **Reliability:** a resend never duplicates; failures are retried, then listed on an exceptions report finance works daily; each cost line carries a "posted to CW1" flag. | 1A-FIN-027, 1A-FIN-041 |
| D9 | **Posting is by invoice (transaction), not by shipment.** | 1A-FIN-023 |
| D10 | **Monthly reconciliation** (Trizel vs CW1) is in scope, its content to be scoped with Broekman Finance. | OQ-005 · 1A-FIN-028, TRZ-214 |

**One wording point to clear up at the start of the session.** The task is titled "push **and pull**",
and the 14 October minutes asked for payment status back. D4 excludes every pull of business data in
Phase 1. The only things that might still come *from* CW1 are technical: the acknowledgement of a
pushed document (its CW1 reference) and, possibly, reference data such as organisation codes
(section 3, rows R3 and R4). Q-A2 asks Broekman Finance to confirm that reading.

---

## 3 · The exchange table · one row per item

*Proposed* is what the 20 October decisions imply. *Agreed* is filled in at the session. A blank
*Agreed* cell means "not yet decided", never "same as proposed".

### Pushed to CW1 (Trizel → CW1)

| # | Item | Trizel source | Trigger | Proposed frequency | Proposed mechanism | Goes to CW1 as | Agreed: frequency | Agreed: mechanism | Agreed: content |
|---|---|---|---|---|---|---|---|---|---|
| P1 | Customer invoice | `customer_invoices` (`status = issued`) and its `customer_invoice_lines` | Finalise, **after** the IRN is obtained | Each event, near real time | eAdaptor push; batch file if the licence does not allow it | AR invoice (receivable) | | | |
| P2 | Customer credit note | `credit_notes` (`status = issued`) and `credit_note_lines` | Issue (after its IRN, if credit notes get IRNs: Q-D4) | Each event | As P1 | AR credit, referencing the original invoice number | | | |
| P3 | Vendor invoice | Not built yet: the vendor invoice record arrives with TRZ-187 (today vendor costs exist only as `lr_cost_lines`) | Approval **and** finalisation (an above-tariff invoice is held until released: TRZ-219) | Each event | As P1 | AP invoice (payable), gross | | | |

### Not pushed (stay in Trizel) · confirm each

| # | Item | Why it stays | Agreed |
|---|---|---|---|
| N1 | Vendor cost lines, tariffs, buy rates | D3 | |
| N2 | Provisions, the approval workflow and its steps | D3 | |
| N3 | Month-end accruals | D3; finance posts the accrual journal in CW1 from Trizel's accrual report | |
| N4 | Draft, discarded or IRN-rejected invoices | Not final (D6) | |
| N5 | Debit notes | Not built and not requested: corrections are a credit note and, if needed, a re-invoice (1A-FIN-014, OQ-057) | |
| N6 | Cancellation of an issued invoice | An issued invoice is sealed in Trizel and, after the 24-hour IRN cancellation window, is corrected by a credit note (P2). Within 24 hours of the IRN it can be cancelled (1A-FIN-013), after P1 has already been pushed: what CW1 does with that invoice is open, Q-A4 | |

### Pulled from CW1 (CW1 → Trizel) · Phase 1

| # | Item | Proposed | Why | Agreed |
|---|---|---|---|---|
| R1 | Customer payment, receipt, outstanding or refund status | **Not pulled** | D4 | |
| R2 | Vendor payment status | **Not pulled** | D4 (1A-VEN-009) | |
| R3 | Acknowledgement of each pushed document: accepted or rejected, the CW1 transaction reference, the rejection reason | **Received with each push**, not a separate feed | Needed for the "posted to CW1" flag, the exceptions report and replay (D8). With a batch file it would come from CW1's import log instead: Q-G2 | |
| R4 | Reference data: CW1 organisation codes for customers and vendors, CW1 charge codes, ledgers and tax codes | **Not pulled**; captured once in the mapping (TRZ-213) and kept in step by hand | Unless Broekman wants new customers and vendors created in CW1 by Trizel or read from CW1: Q-F1 to Q-F3 | |

---

## 4 · What the licence allows (TRZ-348), and the fallback per item

Broekman IT asks WiseTech; the answer is recorded here. Each cell: *allowed*, *not allowed* or
*unknown*, with the source (who said it, date).

| Direction and channel | Allowed? | Source | If not allowed |
|---|---|---|---|
| Trizel → CW1 through eAdaptor (inbound to CW1) | | | Batch file in CW1's import format (TRZ-183), on the schedule agreed in Q-C2 |
| CW1 → Trizel through eAdaptor (acknowledgements, outbound from CW1) | | | Acknowledgement taken from CW1's import result or a log Broekman Finance shares (Q-G2) |
| File import into CW1 (the batch file) | | | No automated path: finance re-keys. Must be raised as a go-live risk |
| A CW1 **test company** for acceptance | | | Acceptance on production CW1 is not acceptable: raise as a blocker for TRZ-212 |

**Per item.** P1, P2 and P3 all follow the inbound row. If eAdaptor is allowed for some document types
and not others, list the exceptions here: **(blank)**

---

## 5 · Sketch of the messages · indicative, not a schema

This is the **logical content** of each message, taken from what Trizel holds today. It is the same
whether the channel is eAdaptor or a batch file. The real envelope and field names are WiseTech's
(for eAdaptor, CW1's own transaction message format; for the file, CW1's import format), which Broekman
IT obtains from WiseTech. Field names below are Trizel's, so the session can point at each one and say
"CW1 needs this" or "CW1 does not need this".

Amounts are stored in paise and sent in rupees with two decimals. Currency is always INR (the tables
refuse anything else).

### 5.1 · Customer invoice (P1)

| Part | Field | Trizel source | Note |
|---|---|---|---|
| Header | Document type | constant: AR invoice | |
| | Invoice number | `customer_invoices.invoice_number` | The CW1 transaction number? Q-D1 |
| | Invoice date | `invoice_date` | |
| | IRN and ack | `irn` | Does CW1 want the IRN? Q-D3 |
| | Customer | `billing_customer_id` → `customer_relationships.customer_code` | Mapped to the CW1 organisation code (Q-F1) |
| | Issuing GSTIN and branch | the tenant's supplier GSTIN today; several issuing GSTINs, each with its own series, arrive with TRZ-224 (1A-PLT-025) | Which CW1 company, branch and department: Q-D2 |
| | Place of supply, GST type | `place_of_supply`, `gst_type` (intra or inter state) | |
| | Totals | `taxable_paise`, `disbursement_paise`, `cgst_paise`, `sgst_paise`, `igst_paise`, `total_tax_paise`, `grand_total_paise` | Control totals for the file and for reconciliation |
| | PO reference | `po_reference` | |
| | Kind | `kind` (`individual` or `consolidated`) | A consolidated invoice spans several LRs and jobs: Q-E2 |
| | **Job number(s)** | per line: `house_records.master_shipment_id` → `master_shipments.job_number` (the column exists since TRZ-271, pull request #455, merged 8 Nov 2026) | TRZ-351. Header or line? Q-E1 |
| | **Customer reference(s)** | per line: `lr_customer_refs.customer_invoice_number` of the LR | TRZ-351. Sent only when the job has one |
| | Idempotency key | `customer_invoices.id` | Unique per document; a resend carries the same key (D8). Can CW1 refuse a duplicate on it, or only on the invoice number? Q-G1 |
| Line | Line number, charge code, description | `line_no`, `charge_code`, `description` | Charge code mapped per `cw1-mapping-template.md` §3 |
| | SAC, GST rate | `sac_code`, `gst_rate_pct` | |
| | Quantity, unit, rate | `quantity`, `unit`, `rate_paise` | Does CW1 need quantity and rate, or only the amount? Q-D5 |
| | Taxable, CGST, SGST, IGST, line total | `taxable_paise`, `cgst_paise`, `sgst_paise`, `igst_paise`, `line_total_paise` | |
| | Disbursement | `is_disbursement` | Ledger treatment: mapping template Q2 |
| | LR number | `house_records.lr_number` | |

### 5.2 · Customer credit note (P2)

As 5.1, from `credit_notes` and `credit_note_lines`, plus:

| Field | Trizel source | Note |
|---|---|---|
| Original invoice number | `customer_invoice_id` → `customer_invoices.invoice_number` | CW1 needs this to apply the credit to the right receivable |
| Scope | `scope` (`full` or per line) | |
| Reason | `reason_code`, `reason` | Does CW1 want the reason? Q-D6 |
| Original line | `credit_note_lines.customer_invoice_line_id` | For a per-line credit, which invoice line it reverses |

### 5.3 · Vendor invoice (P3) · not built yet

The record arrives with TRZ-187; the three reference fields with TRZ-349. Proposed content:

| Field | Source (planned) | Note |
|---|---|---|
| Vendor | `partner_vendors.vendor_code`, `gstin` | Mapped to the CW1 organisation code (Q-F1) |
| Vendor invoice number and date | the vendor's own document | As printed by the vendor |
| Gross amount, taxable, GST split | the vendor invoice | **Gross**: CW1 applies TDS (D7) |
| PAN | vendor master | TRZ-349 |
| TDS section | vendor master or vendor invoice | TRZ-349 |
| Reverse-charge flag | vendor master and vendor invoice | TRZ-349 |
| Job number(s) | the cost lines' LRs → master → `job_number` | TRZ-351 |
| Lines | invoice level, or one per cost code? | Q-D7 (D9 says posting is by invoice) |

### 5.4 · The batch file, if it is the route

One file per period. File number, period start and end, generated at, and **control totals per
document type**: count, taxable, tax and gross (1A-FIN-037). Each document appears in exactly one
file; a correction is a later document in a later file; regenerating a file needs a recorded reason
(TRZ-183). Format, delivery (SFTP, shared folder, emailed to finance) and schedule: Q-C2, Q-C3.

---

## 6 · Reliability · how each push is made safe (from 1A-FIN-027, to confirm against CW1's behaviour)

1. Finalising writes the document and an outbox event in one transaction (`INVOICE_ISSUED` and
   `CREDIT_NOTE_ISSUED` already exist; the vendor invoice event arrives with TRZ-187).
2. A sender reads the outbox and pushes. A document is marked **posted** only when CW1 accepts it (R3).
3. A timeout or a 5xx is retried with back-off, carrying the **same idempotency key**. CW1 must not
   create a second transaction for it (Q-G1).
4. A rejection (bad mapping, unknown organisation, closed period) is not retried blindly. It goes to
   the **exceptions report** with CW1's reason, and finance replays it after fixing the cause.
5. Nothing outside P1 to P3 is ever sent (the N rows), unless CW1's answer to Q-A4 says a cancelled invoice must
   be reversed there, in which case this line and its test change. A test asserts it (TRZ-257 flow 03, N3).

---

## 7 · Questions for the session (11 November)

Grouped by what each answer unblocks. The charge-code, tax and ledger questions are in
`cw1-mapping-template.md` §7 and are not repeated here.

**A · Scope (confirm the 20 October decisions)**
- **Q-A1.** Are P1, P2 and P3 still the only documents pushed, and do N1 to N6 still stay in Trizel?
  *Unblocks TRZ-212.*
- **Q-A2.** "Push and pull": is it right that **nothing business-level is pulled** in Phase 1 (R1, R2),
  and that the only data from CW1 is the acknowledgement of each push (R3)? *Unblocks TRZ-212.*
- **Q-A3.** Invoices issued in CW1 **before** go-live, and still open: do they stay in CW1 only, or does
  Trizel need to know about them (credit notes against them raised in Trizel)? *Unblocks TRZ-122, TRZ-212.*
- **Q-A4.** An invoice cancelled within 24 hours of its IRN (1A-FIN-013), after P1 has already been pushed:
  what does CW1 do with it? Is it reversed or voided in CW1 (and by what message from Trizel, or by
  finance by hand), or does CW1 keep it and take a credit note? *Unblocks TRZ-212.*

**B · Mechanism and licence (TRZ-348)**
- **Q-B1.** Does Broekman's CW1 licence include eAdaptor for **inbound** transactions (Trizel → CW1)?
  For **outbound** acknowledgements (CW1 → Trizel)? Who at Broekman IT has asked WiseTech, and when is
  the answer due? *Unblocks the mechanism of every P row.*
- **Q-B2.** If eAdaptor is allowed: will WiseTech provide the message specification, credentials and
  the endpoint for a **test company**? Who holds them? *Unblocks TRZ-212.*
- **Q-B3.** If it is not allowed, or not in time for go-live: does CW1 accept a **file import** of AR and
  AP transactions, and in which format? *Unblocks TRZ-183.*

**C · Frequency and timing**
- **Q-C1.** Is near real time (each finalise) wanted, or does finance prefer a fixed cut, for example
  hourly or end of day, even with eAdaptor? *Sets the P frequency.*
- **Q-C2.** For the batch file: how often, covering which period, and is a period closed by date or
  by file? *Unblocks TRZ-183.*
- **Q-C3.** How does the file reach CW1 (SFTP, shared folder, emailed to finance) and who imports it?
- **Q-C4.** CW1 period close: what happens to a document finalised in Trizel after the CW1 period is
  closed? Posted to the next open period, or held?

**D · Content of each message**
- **Q-D1.** Is the Trizel invoice and credit-note number used as the CW1 transaction number? (The
  prefix question is mapping template Q10.)
- **Q-D2.** Which CW1 company, branch and department does each issuing GSTIN and branch post to?
- **Q-D3.** Does CW1 need the IRN and the e-invoice acknowledgement on the transaction?
- **Q-D4.** Do credit notes get an IRN before they are pushed (D6 applies to invoices)?
- **Q-D5.** Line detail: does CW1 need quantity, unit and rate per line, or only the amount and tax?
- **Q-D6.** Credit notes: is the reason needed in CW1? Is a per-line credit posted against the
  original invoice's lines, or as a lump credit against the invoice?
- **Q-D7.** Vendor invoices: one line per vendor invoice, or one per cost code? Does CW1 need the
  vendor's GSTIN and GST split, given CW1 applies TDS and reverse charge? *Unblocks TRZ-349.*

**E · References (TRZ-351)**
- **Q-E1.** Where should the **job number** go in CW1: a header reference, a line reference, or CW1's own
  job or consolidation link? Operations move off CW1, so CW1 may no longer hold a shipment or consol to
  attach to (D9). *Unblocks TRZ-351.*
- **Q-E2.** A consolidated invoice covers several LRs on several masters: send every job number, or
  post one line per job?
- **Q-E3.** Where should the **customer reference** go, and is the LR number wanted too?

**F · Organisations and reference data**
- **Q-F1.** Who creates customer and vendor organisations in CW1, and how is the CW1 organisation code
  linked to the Trizel customer code and vendor code? (Mapping template Q8.)
- **Q-F2.** When Trizel gains a new customer or vendor, how does CW1 learn about it before the first
  push? By hand, or should Trizel send it?
- **Q-F3.** A customer with several GSTINs: one CW1 organisation, or one per GSTIN?

**G · Errors, duplicates and reconciliation**
- **Q-G1.** Does CW1 refuse a second transaction with the same number for the same organisation? Or is
  Trizel's idempotency key the only protection? *Decides how TRZ-212 proves "no duplicate".*
- **Q-G2.** With a batch file, how does Trizel learn that a document was accepted or rejected (an
  import log, a report finance sends back)? Without it the "posted" flag cannot be set.
- **Q-G3.** Who in Broekman Finance works the exceptions report daily, and how should they be alerted?
- **Q-G4.** Monthly reconciliation (TRZ-214): per month and document type, count and value sent by
  Trizel against what CW1 holds. Is that the right comparison, and from which CW1 report? *Unblocks TRZ-214.*

**H · Test and go-live**
- **Q-H1.** Is there a CW1 test company, and can SVaaN's Finance manager seat read it during UAT?
  (Needed by TRZ-257 flow 03.)
- **Q-H2.** Go-live order: does the push go live on day one, or does finance run on the batch file
  first?

**J · Sign-off**
- **Q-J1.** Who signs this note for Broekman Finance, and by when?

---

## 8 · Record of the session · to be filled in after 11 November

| | |
|---|---|
| Date and time | **(blank)** |
| Held by | Sai |
| Broekman Finance | **(blank: names and roles)** |
| SVaaN | **(blank)** |
| Licence answer (TRZ-348) | **(blank: fill in section 4)** |

**Answers.** For each question in section 7: the answer, who gave it, and the task it changes.
**(blank)**

**Signed for Broekman Finance:** **(blank: name, role, date)**

---

## 9 · After the session · re-read TRZ-212 against this note

- [ ] The pushed content in TRZ-212 is exactly P1 to P3 as agreed, and nothing from N1 to N6.
- [ ] Anything pulled is exactly what R1 to R4 agree (Phase 1: the acknowledgement only, unless agreed otherwise).
- [ ] TRZ-212's mechanism matches section 4; if the licence refuses eAdaptor, TRZ-183 becomes the main path and TRZ-212 is re-scoped.
- [ ] TRZ-212's "no duplicate" proof uses the protection Q-G1 names.
- [ ] TRZ-349, TRZ-351, TRZ-183 and TRZ-214 are updated with the answers to Q-D7, Q-E1 to Q-E3, Q-B3 / Q-C2 / Q-C3 and Q-G4.
- [ ] The register rows that change are listed in the pull request that completes TRZ-347.

---

## 10 · What this note does not decide

- The charge-code, tax and ledger mapping: TRZ-213, from `cw1-mapping-template.md`.
- The e-invoice (IRN) provider and flow: BRIEF 2, TRZ-217.
- Any build. CR-59: nothing is built for the feed before the session.
