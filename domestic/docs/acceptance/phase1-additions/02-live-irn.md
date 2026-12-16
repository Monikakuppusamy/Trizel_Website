# 02 · Live e-invoicing: IRN and signed QR · acceptance tests

**Task:** prepared under TRZ-257 · checked against commit `2e53508` · run in UAT under TRZ-118 on `qa`
**Client answers it proves:** OQ-006 (E-invoicing: IRN and QR live in 1A?), answered 20 October 2026
**Requirements (workbook v0.3):** 1A-FIN-007, 1A-FIN-008, 1A-FIN-040, 1A-FIN-011, 1A-FIN-013, 1A-FIN-003, 1A-FIN-004, 1A-FIN-012, 1A-FIN-027, 1A-PLT-026
**Accepts:** TRZ-217, TRZ-182, TRZ-181, TRZ-224, TRZ-036, TRZ-037
**Seats:** Finance user, Finance manager, Ops user
**Needs live:** TRZ-217 (the GSP)

## What the client decided

OQ-006: invoices are live GST e-invoices in Phase 1. On finalise, the invoice goes to the e-invoice
provider, and "the invoice reference number (IRN) and signed QR code are returned and printed on the
invoice" (1A-FIN-007). The IRN uses "the credentials of the issuing GSTIN", and "if the IRN is not
obtained the invoice does not become final, and the failure is shown with a retry" (1A-FIN-040).
"The IRN can be cancelled only within the GST portal's 24-hour window; after that a credit note is the
only correction" (1A-FIN-008).

## Before you start

- TRZ-217 is live on `qa`, and the GSP environment it connects to is recorded in the run record.
- Flow 04 has been run. These tests use the two branches and GSTINs set up in 04, called **Branch A**
  and **Branch B** here as there: each branch mapped to its issuing GSTIN, each GSTIN with its own series
  and e-invoice credentials (TRZ-224). Record which branches and GSTINs were used.
- The client's finance team has confirmed the GST rule (AC-1A-FIN-005-4) and the number format
  (AC-1A-FIN-003-3) in writing. Without both, do not finalise anything.
- Drafts ready for review: two per-shipment Branch A drafts billed to Customer T from 04 (a GSTIN in
  Branch A's GSTIN state), and one Branch B draft. Record each draft's id.
- For N6, one invoice issued more than 24 hours before the test. Issue it the day before.
- The billing contact of every test customer is a test recipient (1A-NOT-018).
- Write down the last number issued in each series before you start. N3 needs it.

## Happy path

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| H1 | Finance user opens the first Branch A draft, reviews it and finalises it. | The invoice becomes Issued only after the GSP answers. The record holds the IRN, the acknowledgement number and date, and the signed QR. The number is in the Branch A series, at most 16 characters, using letters, digits, `/` and `-` only. | 1A-FIN-040, AC-1A-FIN-040-1; 1A-FIN-007, AC-1A-FIN-007-1; 1A-FIN-003, AC-1A-FIN-003-2 | OQ-006 | TRZ-217, TRZ-037 | ☐ Pass ☐ Fail ☐ Not run |
| H2 | Finance user opens the printed invoice of H1. | The IRN, the acknowledgement number and the signed QR are printed. No "IRN pending" text or placeholder banner appears. Scanning the QR shows this invoice's IRN, GSTINs, number, date and value. | 1A-FIN-004, AC-1A-FIN-004-1; 1A-FIN-007 | OQ-006 | TRZ-217, TRZ-181 | ☐ Pass ☐ Fail ☐ Not run |
| H3 | Finance manager looks up H1's IRN in the GSP's own portal. | The GSP shows the IRN as active, with the same number, date, seller GSTIN, buyer GSTIN and value as the invoice. | 1A-FIN-007, AC-1A-FIN-007-1 | OQ-006 | TRZ-217 | ☐ Pass ☐ Fail ☐ Not run |
| H4 | Finance user finalises the Branch B draft in the same month as H1. | The invoice carries the Branch B GSTIN as supplier and a number in the Branch B series. The GSP record shows the Branch B GSTIN as seller. No number clashes with the Branch A series. | 1A-PLT-026, AC-1A-PLT-026-1, AC-1A-PLT-026-3 | OQ-006 | TRZ-224, TRZ-217 | ☐ Pass ☐ Fail ☐ Not run |
| H5 | Finance user issues a partial credit note against H1's invoice. | The credit note gets a number in the Branch A credit-note series and its own IRN and signed QR, both printed. It references H1's invoice. H1's invoice and IRN are unchanged. | 1A-FIN-012; 1A-FIN-007 | OQ-006 | TRZ-217, TRZ-224 | ☐ Pass ☐ Fail ☐ Not run |
| H6 | Finance user opens the invoice list on the finance desk. | Each invoice shows its e-invoice status: success with the IRN, or failure with the reason. H1, H4 and H5 show success. | 1A-FIN-007 | OQ-006 | TRZ-217, TRZ-037 | ☐ Pass ☐ Fail ☐ Not run |
| H7 | Finance user finalises the second Branch A draft. Within 24 hours, cancel it through the approved cancellation process, with a reason. | The GSP confirms the IRN cancelled. The invoice shows Cancelled, with the reason, who and when. Its number stays used and shows as cancelled; it is never issued again. | 1A-FIN-008, AC-1A-FIN-008-2; 1A-FIN-013 | OQ-006 | TRZ-182, TRZ-217 | ☐ Pass ☐ Fail ☐ Not run |

## Negative cases

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| N1 | Ops user opens a reviewed draft and tries to finalise it. | No finalise control is offered. A direct request is refused by the server. The draft is unchanged and no request reaches the GSP. | 1A-FIN-040, AC-1A-FIN-040-2 | OQ-006 | TRZ-036, TRZ-037 | ☐ Pass ☐ Fail ☐ Not run |
| N2 | Finance user finalises a draft with a fault the GSP rejects, such as a buyer GSTIN the GSP does not recognise. Record the fault. Then correct it and press Retry. | The invoice stays not final, with the GSP's error code and message on screen and a Retry. It is not emailed, not shown in the portal and not sent to CargoWise One. After the retry it is issued with one IRN. | 1A-FIN-040, AC-1A-FIN-040-3; 1A-FIN-007, AC-1A-FIN-007-2 | OQ-006 | TRZ-182, TRZ-217 | ☐ Pass ☐ Fail ☐ Not run |
| N3 | Finance manager lists the Branch A invoice series after N2, from the number written down before the start. | No unexplained gap. Every number is on an issued or cancelled invoice, or on a record that says why it was not used. | 1A-FIN-008, AC-1A-FIN-008-3; 1A-FIN-040, AC-1A-FIN-040-4 | OQ-006 | TRZ-182, TRZ-181 | ☐ Pass ☐ Fail ☐ Not run |
| N4 | With the delivery team, make the GSP unreachable from `qa` for the test window. Record how. Finance user finalises a draft. Then restore the GSP. | The invoice is queued and Finance seats are alerted. It is never shown as final: not on screen, the print, the portal or an email. Once the GSP is back it gets one IRN and becomes Issued. | 1A-FIN-008, AC-1A-FIN-008-1 | OQ-006 | TRZ-182, TRZ-217 | ☐ Pass ☐ Fail ☐ Not run |
| N5 | Finance user clicks Finalise on one draft twice quickly, or from two browser tabs at once. | One invoice, one number and one IRN. The GSP portal shows one IRN for that document. | 1A-FIN-027; 1A-FIN-003, AC-1A-FIN-003-1 | OQ-006 | TRZ-217, TRZ-182 | ☐ Pass ☐ Fail ☐ Not run |
| N6 | Finance manager tries to cancel the invoice issued more than 24 hours ago. | Refused, with a message pointing to a credit note. No cancellation reaches the GSP. The invoice stays Issued with its IRN. | 1A-FIN-008; 1A-FIN-013; 1A-FIN-011, AC-1A-FIN-011-3 | OQ-006 | TRZ-182 | ☐ Pass ☐ Fail ☐ Not run |
| N7 | Finance manager tries to change a line amount, the customer or the date of H1's invoice, to add a line, and to delete it. | No control allows any of these. Every attempt is refused and points to a credit note. The amounts, lines and IRN are unchanged. | 1A-FIN-011, AC-1A-FIN-011-1, AC-1A-FIN-011-2 | OQ-006 | TRZ-182 | ☐ Pass ☐ Fail ☐ Not run |

## Built today (at `2e53508`)

- `invoiceService.issue()` numbers an invoice and sets it Issued without calling a GSP. The `irn`
  column stays empty and the issue event says `pending_gsp`. Tenant setting `gst.gsp` is `"none"`
  (ASM-08).
- `printModel()` builds an IRN-ready payload in the NIC e-invoice v1.1 shape. It prints
  "IRN pending GSP" while the IRN is empty. No column holds an acknowledgement number or a signed QR.
- Credit notes (`creditNoteService.ts`) have their own series and an `irn` column, also empty. Their
  print carries "Credit note IRN pending GSP (ASM-08)".
- Invoice and credit-note numbers run per account and financial year (`next_invoice_seq`,
  `next_credit_note_seq`), not per issuing GSTIN.
- An issued invoice is sealed in the database (dom121): any change is refused (FN013), deletion too
  (FN014). The only change let through is writing the IRN once, from empty. Issued to cancelled is
  refused (FN006). `cancelDraft()` refuses an issued invoice and points to a credit note.
- `gst.ts` splits tax by the LR's origin and destination state, not by the billed customer's GSTIN
  state that 1A-FIN-005 decides. Flow 04 tests that rule.
- No retry, queue, outage alert or 24-hour cancellation exists. The external services register marks
  the GSP row BLOCKED, with no provider selected.

## Not covered, or open

- **Final before or after the IRN.** Today an invoice is issued, numbered and sealed before any IRN,
  and the seal lets the IRN arrive later. 1A-FIN-040 says no IRN means not final. TRZ-217 and TRZ-182
  must settle the order.
- **The number a rejected request used.** If the number is given before the GSP call, a rejection
  uses one. How the series stays without an unexplained gap is for TRZ-182 to define; N3 tests the
  outcome only.
- **Cancellation within 24 hours versus AC-1A-FIN-011-3.** AC-1A-FIN-011-3 refuses any cancel of an
  issued invoice; AC-1A-FIN-008-2 allows one inside the window. These tests read 011-3 as applying
  after the window. The client's finance team should confirm.
- **The approved cancellation process** (1A-FIN-013) is not defined in the rows read: who may cancel,
  and whether a second approval is needed. H7 records the seat used.
- **Which GSP environment `qa` uses** is set by TRZ-217. A production IRN is a real e-invoice reported
  to the GST portal, so the test invoices would need cancelling or crediting.
- **How to make the GSP unreachable** for N4 is not agreed. It needs a switch or method from TRZ-217.
- **QR verification.** H2 needs a QR reader that decodes the signed QR. The client's finance team
  names the tool they use.
- The invoice and credit-note register export with IRNs (AC-1A-FIN-033-1) has no test here and no
  named build task.

## Recording

Record the commit SHA, the seat, a screenshot and the record behind each step. Raise failures with the "Bug Report" issue form, labelled `defect` and its severity under `domestic/docs/test-strategy.md` §5 (S1 for an issued document with a wrong or missing IRN, wrong tax or a reused number; otherwise never below S2 for tax or numbering). Triage and priority: see the [README](README.md#recording).
