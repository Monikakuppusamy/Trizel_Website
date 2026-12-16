# 03 · The CargoWise One push, or the batch file · acceptance tests

**Task:** prepared under TRZ-257 · checked against commit `2e53508` · run in UAT under TRZ-118 on `qa`
**Client answers it proves:** OQ-004 (CargoWise One interface: Phase 1 or later), OQ-060 (CW1 interface design), decided 20 October 2026
**Requirements (workbook v0.3):** 1A-FIN-023, 1A-FIN-024, 1A-FIN-025, 1A-FIN-026, 1A-FIN-027, 1A-FIN-037, 1A-FIN-041, 1A-FIN-040, 1A-FIN-021, 1A-FIN-029, 1A-FIN-012, 1A-VEN-006, 1A-VEN-007, 1A-VEN-012
**Accepts:** TRZ-212, TRZ-213, TRZ-183, TRZ-349, TRZ-219
**Seats:** Finance user, Finance manager, Product Manager
**Needs live:** TRZ-212 (Broekman's CargoWise One test company)

## What the client decided

OQ-004 puts the CargoWise One (CW1) interface in Phase 1. OQ-060 sets its design: Trizel pushes
"issued customer invoices and customer credit notes" one way, "with charge code, GST and ledger
mapping agreed in a joint session" (1A-FIN-023). Approved vendor invoices go too, "and only those";
"vendor cost lines, tariffs, provisions and the approval workflow stay in Trizel" (1A-FIN-025).
The preferred mechanism is "a near-real-time push on each finalise event; the fallback is a scheduled
batch file" (1A-FIN-023, 1A-FIN-037).

## Before you start

- TRZ-212 is live on `qa` and reaches Broekman's CW1 test company. Record the mechanism (the SIT plan
  names eAdaptor) and whether this run uses the push or the batch file.
- The mapping table of charge codes, tax and ledgers is signed by the client's finance team
  (TRZ-213, AC-1A-FIN-026-1). Keep a copy beside the run record.
- The CW1 test company holds the customer and vendor organisations the mapping uses.
- A Finance manager has read access to the CW1 test company, to check each posting there.
- Flow 02 has been run, so issued invoices with IRNs exist. Use H1's invoice and H5's credit note
  from flow 02, or issue new ones the same way.
- A vendor with PAN, TDS section and reverse-charge flag on its master, and two of its cost lines on
  a delivered job: one invoice within tariff, one above tariff.
- Record every CW1 transaction reference next to its Trizel document number.

## Happy path

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| H1 | Finance user finalises a customer invoice. Finance manager then looks for it in the CW1 test company. | Trizel's transmission log shows the CW1 push queued only after the IRN was obtained: its queued time is later than the IRN's time on the invoice. The invoice appears in CW1 once, as a receivable, with the same number, customer, amounts and GST. | 1A-FIN-040, AC-1A-FIN-040-1; 1A-FIN-023, AC-1A-FIN-023-1; 1A-FIN-041, AC-1A-FIN-041-1 | OQ-004, OQ-060 | TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| H2 | Finance user issues a credit note against H1's invoice. Finance manager looks for it in CW1. | The credit note appears in CW1 once and references H1's invoice number. | 1A-FIN-023, AC-1A-FIN-023-2; 1A-FIN-041, AC-1A-FIN-041-1; 1A-FIN-012 | OQ-004, OQ-060 | TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| H3 | Finance user records the within-tariff vendor invoice against its cost line; it is approved and finalised. Finance manager looks for it in CW1. | The vendor invoice appears in CW1 once, as a payable at invoice level, with the same vendor, number and amount. | 1A-FIN-025, AC-1A-FIN-025-1; 1A-FIN-041, AC-1A-FIN-041-1 | OQ-004, OQ-060 | TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| H4 | Finance manager opens H3's vendor invoice in CW1 and compares it with the vendor master in Trizel. | It is pushed gross. The PAN, the TDS section and the reverse-charge flag match the vendor master. Trizel shows no TDS deduction of its own. | 1A-FIN-041, AC-1A-FIN-041-3; 1A-VEN-007, AC-1A-VEN-007-1, AC-1A-VEN-007-2, AC-1A-VEN-007-3 | OQ-060 | TRZ-349, TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| H5 | Finance user watches H3's cost line from approval until CW1 accepts the vendor invoice. | The "posted to CW1" flag is off until CW1 accepts. It is then on, with the time of acceptance. | 1A-FIN-041, AC-1A-FIN-041-4; 1A-VEN-012, AC-1A-VEN-012-2 | OQ-060 | TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| H6 | Finance manager compares each line of H1, H2 and H3 in CW1 with the signed mapping table. | Every charge code, tax code and ledger in CW1 is the one the mapping table gives for that Trizel line. | 1A-FIN-026, AC-1A-FIN-026-1; 1A-FIN-041, AC-1A-FIN-041-5 | OQ-060 | TRZ-213 | ☐ Pass ☐ Fail ☐ Not run |
| H7 | Switch the interface to the batch file for one period. Issue an invoice, a credit note and an approved vendor invoice in it. Generate the file and import it into the CW1 test company. | The file is numbered and states its period. It holds each document of the period exactly once, in the CW1 import format with the mapping. Its control totals equal Trizel's totals. CW1 imports it. | 1A-FIN-037, AC-1A-FIN-037-1, AC-1A-FIN-037-2 | OQ-004, OQ-060 | TRZ-183, TRZ-213 | ☐ Pass ☐ Fail ☐ Not run |

## Negative cases

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| N1 | With the delivery team, make CW1 time out on one invoice's push. Record how. Let the retry run, then resend it from Trizel. | The invoice exists in CW1 exactly once. Trizel shows one accepted transmission for it, and its posted flag is set once. | 1A-FIN-027, AC-1A-FIN-027-2 | OQ-060 | TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| N2 | Finalise an invoice CW1 will reject, such as one for a customer missing from the CW1 test company. Record the fault. Then fix it in CW1 and replay. | After the retries, the invoice is on the exceptions report with CW1's reason and the time. It is not marked posted. After the replay it is in CW1 once and leaves the report. | 1A-FIN-027, AC-1A-FIN-027-1; 1A-FIN-041, AC-1A-FIN-041-4 | OQ-060 | TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| N3 | On a job with vendor cost lines, tariffs and a cost provision, run the month-end accrual. Finance manager checks CW1 and Trizel's transmission log. | No message is sent for a cost line, a tariff, a provision or an accrual. CW1 holds none of them. | 1A-FIN-041, AC-1A-FIN-041-2; 1A-FIN-025; 1A-FIN-021, AC-1A-FIN-021-3 | OQ-060 | TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| N4 | Finance user records the above-tariff vendor invoice. Check CW1 while it is held. Then the Product Manager releases it. | Nothing is sent while it is held, and no approval step is sent at any time. After the release the vendor invoice reaches CW1 once. | 1A-FIN-025; 1A-VEN-006, AC-1A-VEN-006-2; 1A-FIN-041, AC-1A-FIN-041-2 | OQ-060 | TRZ-219, TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| N5 | Check CW1 for a draft invoice, a discarded draft, and an invoice the GSP rejected (flow 02, N2) while it was not final. | None of them reached CW1. Only issued documents with an IRN are sent. | 1A-FIN-040, AC-1A-FIN-040-1; 1A-FIN-023 | OQ-004, OQ-060 | TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |
| N6 | In batch mode, generate the next period's file. Then regenerate H7's file, first without a reason, then with one. | The next file holds no document from H7's period. Without a reason no document is exported again. With a reason the regenerated file holds the same documents and totals, and the reason is recorded. | 1A-FIN-037, AC-1A-FIN-037-3 | OQ-060 | TRZ-183 | ☐ Pass ☐ Fail ☐ Not run |
| N7 | Finance manager records a payment against H1's invoice in the CW1 test company. Finance user then opens H1's invoice and the Outstanding report in Trizel. | Nothing changes in Trizel. No payment, balance or refund state comes back from CW1. | 1A-FIN-023, AC-1A-FIN-023-3; 1A-FIN-024, AC-1A-FIN-024-1; 1A-FIN-029, AC-1A-FIN-029-1 | OQ-004, OQ-060 | TRZ-212 | ☐ Pass ☐ Fail ☐ Not run |

## Built today (at `2e53508`)

- No code in the repository mentions CargoWise One, CW1 or eAdaptor. There is no push, batch file,
  exceptions report or mapping table.
- Issuing an invoice emits `INVOICE_ISSUED`, and issuing a credit note emits `CREDIT_NOTE_ISSUED`, to
  the event outbox. Nothing sends them to CW1.
- There is no vendor invoice record in the domestic schema. Cost lines (`lr_cost_lines`), vendors
  (`partner_vendors`) and buy rates (`vendor_rates`) exist.
- No column holds a vendor's TDS section, a reverse-charge flag, or a "posted to CW1" flag.
- Issued invoices carry no IRN yet (see flow 02), so the "IRN first, then push" order cannot be
  observed today.

## Not covered, or open

- **"Push and pull".** TRZ-212's title says "push and pull as agreed with Broekman Finance". The
  workbook says nothing returns from CW1 (AC-1A-FIN-023-3, AC-1A-FIN-024-1). N7 tests the workbook.
  The task's scope should be confirmed against it.
- **Push or batch.** Which mechanism Broekman's CW1 licence allows is not recorded. H7 and N6 test the
  batch file in either case, because 1A-FIN-037 makes it the fallback.
- **1A-FIN-041** ("Scope boundary and mechanism of the CW1 push") is missing from the requirements
  index used here; only its acceptance criteria were read.
- **Vendor invoice capture and approval** (1A-VEN-005) has no named build task in the list read.
  Who approves a within-tariff vendor invoice is not stated either. H3 records the seat used.
- **Where a tester sees "queued only after the IRN".** H1 and N3 read Trizel's transmission log. The
  workbook names the exceptions report (1A-FIN-027) but no screen or report that shows when a push was
  queued. TRZ-212 must provide one. Without it, H1's first check is recorded **Not run** with that reason
  and the order is checked in SIT.
- **How to make CW1 time out or reject** for N1 and N2 is not agreed. It needs a method from TRZ-212.
- **The cost provision** in N3 is the provision shown beside billing (1A-FIN-002). The client's
  "provision" also names the invoice submission tracker (1A-REP-001); that is not sent either.
- The monthly reconciliation of Trizel against CW1 (1A-FIN-028) is not tested here.

## Recording

Record the commit SHA, the seat, a screenshot and the record behind each step. Raise failures with the "Bug Report" issue form, labelled `defect` and its severity under `domestic/docs/test-strategy.md` §5 (S1 for wrong tax or amount on an issued document; otherwise never below S2 for money, tax or numbering, a CW1 duplicate included). Triage and priority: see the [README](README.md#recording).
