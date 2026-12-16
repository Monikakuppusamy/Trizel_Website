# 04 · Branches and several issuing GSTINs · acceptance tests

**Task:** prepared under TRZ-257 · checked against commit `2e53508` · run in UAT under TRZ-118 on `qa`
**Client answers it proves:** OQ-134 (Branches and regions), OQ-159 (GST registrations: one per state?), decided 20 October 2026; supporting: OQ-051 (place of supply), decided by the client and outside the ten OQs this task lists, for H11, H12, H14 and H15
**Requirements (workbook v0.3):** 1A-PLT-025, 1A-PLT-026, 1A-FIN-003, 1A-FIN-005, 1A-FIN-007, 1A-FIN-012, 1A-PLT-006, 1A-CUS-001, 1A-REP-003, 1A-IAM-003
**Accepts:** TRZ-222, TRZ-223, TRZ-224, TRZ-070, TRZ-217
**Seats:** Admin; Ops user (one scoped to Branch A only, one assigned to Branch A and Branch B); Finance user; Finance manager; Business Head
**Needs live:** TRZ-217 (the GSP) for H7 to H15, because an invoice is not final until its IRN is
obtained (1A-FIN-040); H10 checks the per-GSTIN credentials themselves. H1 to H6 and N1 to N8 need
nothing external

## What the client decided

Branches are configurable by the client. "Each user is assigned to one or more branches; staff see their
own branch by default and management and finance see all" (1A-PLT-025, OQ-134). "Every LR, master and
invoice carries its branch, reports filter by branch." Several issuing GSTINs are supported. Each has
"its own invoice and credit-note series and its own e-invoice credentials" (1A-PLT-026, OQ-159). Each
branch is mapped to its issuing GSTIN. "The place of supply is the state of the billed customer's GSTIN";
same state as the issuing GSTIN gives CGST and SGST, otherwise IGST (1A-FIN-005, OQ-051).

## Before you start

- Run this file first: every later record carries a branch (README, Order).
- Pick two of Broekman's branches whose issuing GSTINs are in different states. They are **Branch A** and
  **Branch B** below. Record which branches and GSTINs were used.
- Broekman's finance team supplies the list of registrations and the branch-to-GSTIN mapping
  (1A-PLT-026). Record the version of the list used.
- Pick three billing parties from the UAT data pack (1A-DAT-010) and record them:
  - **Customer T**, billed on a GSTIN in the same state as Branch A's GSTIN.
  - **Customer J**, billed on a GSTIN in another state from both branches' GSTINs.
  - **Customer M**, one customer holding GSTINs in two states (1A-CUS-001), if the data pack has one.
- Have the finance team's table of worked GST examples (AC-1A-FIN-005-1) and the 84-shipment periodic
  sample to hand.
- **API steps.** Where a step says "from the API", the QA lead repeats it as a direct request. The request
  uses the tester's own signed-in session. The saved request and response are the record.

## Happy path

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| H1 | Admin creates Broekman's branches from the client's list. Admin assigns each test user to their branches. | Each branch is listed with its details. Each user shows the branches assigned. The change is in the audit trail with Admin as actor. | 1A-PLT-025, AC-1A-PLT-025-1 | OQ-134 | TRZ-223, TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| H2 | Admin records each issuing GSTIN with its invoice series, credit-note series, e-invoice credentials and supplier details. Admin maps Branch A and Branch B to their GSTINs. | Each GSTIN shows its own two series, its e-invoice credentials and its supplier details as set. Each branch shows exactly one issuing GSTIN. | 1A-PLT-026, 1A-PLT-006 | OQ-159 | TRZ-223, TRZ-224 | ☐ Pass ☐ Fail ☐ Not run |
| H3 | The Branch A Ops user takes a booking, creates the LR and puts it on a master. A Finance user later invoices it. | The LR, the master and the invoice each show Branch A, on screen and in the record. | 1A-PLT-025, AC-1A-PLT-025-2 | OQ-134 | TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| H4 | The Branch A Ops user opens the LR list, the control tower and the bookings inbox. | Only Branch A records are shown by default. No Branch B record appears. | 1A-PLT-025 | OQ-134 | TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| H5 | The Ops user assigned to both branches opens the LR list, then filters to each branch in turn. | Records of both branches are shown. Each filter shows only that branch. | 1A-PLT-025 | OQ-134 | TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| H6 | Business Head runs the Shipment report for one month unfiltered, then for each branch, and exports each to Excel. | The unfiltered report has both branches. Each branch's rows add up to the unfiltered total. Each export matches its screen. | 1A-PLT-025, AC-1A-PLT-025-4, AC-1A-REP-003-1 | OQ-134 | TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| H7 | A Finance user invoices a delivered Branch B shipment. | The invoice carries Branch B's GSTIN, a number from Branch B's invoice series, and Branch B's supplier details. | 1A-PLT-026, AC-1A-PLT-026-1, 1A-PLT-006 | OQ-159 | TRZ-224 | ☐ Pass ☐ Fail ☐ Not run |
| H8 | In one month, a Finance user issues invoices alternately from Branch A and Branch B, at least three each. Then two Finance user sessions finalise one Branch A invoice each at the same moment. | Each invoice takes the next number in its own GSTIN's series. No number repeats across the two series. The two invoices issued at the same moment get different numbers. Each number has at most 16 characters: letters, digits, "/" and "-" only. | AC-1A-PLT-026-3, AC-1A-FIN-003-1, AC-1A-FIN-003-2 | OQ-159 | TRZ-224 | ☐ Pass ☐ Fail ☐ Not run |
| H9 | A Finance user raises a credit note against a Branch B invoice. The Finance manager approves it. | The credit note takes a number from Branch B's credit-note series. It carries the invoice's GSTIN, place of supply and tax type unchanged. | 1A-PLT-026, 1A-FIN-012 | OQ-159 | TRZ-224 | ☐ Pass ☐ Fail ☐ Not run |
| H10 | A Finance user finalises a Branch B invoice. | The IRN and signed QR are returned using Branch B's e-invoice credentials. The signed QR names Branch B's GSTIN as the supplier. | 1A-PLT-026, AC-1A-PLT-026-1, 1A-FIN-007 | OQ-159 | TRZ-217, TRZ-224 | ☐ Pass ☐ Fail ☐ Not run |
| H11 | Invoice a Branch A shipment whose route leaves Branch A's state, billed to Customer T. | CGST and SGST, each half the rate. Place of supply is Customer T's GSTIN state, not the destination state. | 1A-FIN-005 | OQ-051 (place of supply), decided by the client; outside the ten OQs this task lists | TRZ-070 | ☐ Pass ☐ Fail ☐ Not run |
| H12 | Invoice a Branch A shipment billed to Customer J. | IGST at the full rate. Place of supply is Customer J's GSTIN state. | 1A-FIN-005 | OQ-051 (place of supply), decided by the client; outside the ten OQs this task lists | TRZ-070 | ☐ Pass ☐ Fail ☐ Not run |
| H13 | Invoice a Branch B shipment billed to Customer T. | IGST, because Branch B's GSTIN state differs from Customer T's. The same-state test follows the issuing GSTIN. | 1A-PLT-026, 1A-FIN-005 | OQ-159 | TRZ-070, TRZ-224 | ☐ Pass ☐ Fail ☐ Not run |
| H14 | Invoice two Branch A shipments for Customer M, one on each of its GSTINs. | Each invoice takes its place of supply from the GSTIN it is billed on. The tax type follows each one. | 1A-CUS-001, 1A-FIN-005 | OQ-051 (place of supply), decided by the client; outside the ten OQs this task lists | TRZ-070 | ☐ Pass ☐ Fail ☐ Not run |
| H15 | A Finance user works through the finance team's table of worked examples and re-creates the 84-shipment periodic sample. | Every worked example gets the tax type and place of supply in the table. The periodic sample comes out at CGST and SGST. | AC-1A-FIN-005-1, AC-1A-FIN-005-2 | OQ-051 (place of supply), decided by the client; outside the ten OQs this task lists | TRZ-070 | ☐ Pass ☐ Fail ☐ Not run |

## Negative cases

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| N1 | The Branch A Ops user searches for a Branch B LR by its LR number, MAWB and customer invoice number. | No result for any of the three. | AC-1A-PLT-025-3 | OQ-134 | TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| N2 | The Branch A Ops user opens a Branch B LR by its link, on screen and from the API. | The same answer as for an LR that does not exist. No field of the Branch B LR is returned. | AC-1A-PLT-025-3 | OQ-134 | TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| N3 | The Branch A Ops user opens a Branch B master and a Branch B LR document, by link and from the API. | Nothing is returned for either. The document cannot be downloaded. | 1A-PLT-025, AC-1A-PLT-025-3 | OQ-134 | TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| N4 | The Branch A Ops user exports the LR list and runs and exports the DSR and the POD Pending report. | No Branch B row in any screen or file. Totals count Branch A only. | 1A-PLT-025, AC-1A-REP-003-1 | OQ-134 | TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| N5 | The Branch A Ops user looks for Branch B in the branch filter, then requests Branch B's LR list from the API. | Branch B is not offered. The API returns no Branch B record. | 1A-PLT-025 | OQ-134 | TRZ-222 | ☐ Pass ☐ Fail ☐ Not run |
| N6 | The Branch A Ops user tries to add Branch B to their own branches and to edit a GSTIN's series. Try both on screen and from the API. | Both refused by the server with a reason. Nothing changes. | 1A-PLT-025, AC-1A-IAM-003-2 | OQ-134 | TRZ-223 | ☐ Pass ☐ Fail ☐ Not run |
| N7 | A Finance user tries to issue a Branch B shipment's invoice under Branch A's GSTIN, on screen and from the API. | Refused with a reason naming the mapping. No number is taken from either series. | AC-1A-PLT-026-2 | OQ-159 | TRZ-224 | ☐ Pass ☐ Fail ☐ Not run |
| N8 | Admin creates a third test branch with no GSTIN mapped. A Finance user tries to invoice a shipment of that branch. | Issue is blocked with a reason. The system does not fall back to another GSTIN. | AC-1A-FIN-005-3, AC-1A-PLT-026-2 | OQ-159 | TRZ-224, TRZ-070 | ☐ Pass ☐ Fail ☐ Not run |

## Built today (at `2e53508`)

- **No branch dimension.** No domestic migration creates a branch table. LRs, masters and invoices carry
  no branch, and users have no branch assignment. H1 to H6 and N1 to N6 have nothing to run against.
- The LR number follows `BLIS/{branch}/{yy}/{seq6}`, with the branch taken from the origin airport code.
  The counter is per account, branch and year (migration `dom032_lr_numbering`). This is a number format,
  not branch scoping.
- **One supplier GSTIN per tenant**, held as `supplier.gstin` in tenant settings with a placeholder until
  real values are entered (`dom076_supplier_identity`). There is no branch-to-GSTIN mapping.
- **One invoice series and one credit-note series per account and financial year**
  (`invoice_number_counters` in `dom013`, `credit_note_number_counters` in `dom017`).
- **No e-invoice yet.** `customer_invoices.irn` stays null "until a GSP is integrated" (`dom013`).
- **Known failure for H11, H13 and H14.** Tax type is decided by the route: `determineGst(origin,
  destination)` in `domestic/packages/domain/src/gst.ts`. The invoice's place of supply is the destination
  state (`dom013` comment). The decided rule is the billed customer's GSTIN state (TRZ-070).
- A customer holds one GST identity: `customer_tax_identities` is unique per account and customer
  (`dom070`). H14 cannot be set up until a customer can hold several GSTINs.

## Not covered, or open

- **Inter-branch movements.** Their tax treatment is for Broekman's finance team to supply (1A-PLT-026).
  No test here covers it.
- **Series per GSTIN, or per GSTIN and branch.** 1A-PLT-026 gives each GSTIN its series. 1A-FIN-003 keeps
  series "for each issuing GSTIN and branch". Two branches sharing one GSTIN would behave differently.
  Confirm with Broekman's finance team.
- **The number format.** The finance team confirms the prefix and the financial-year reset
  (AC-1A-FIN-003-3). They confirm in writing that the prefix is not used in CW1 (AC-1A-FIN-003-4). These
  are sign-offs, not tests.
- **The place-of-supply rule in writing.** The finance team confirms it before the first live invoice
  (AC-1A-FIN-005-4). Record the confirmation with H15.
- **Which branch an LR takes.** The requirement says every LR carries a branch, not how it is chosen.
  1A-LR-026 lists a "handling branch" field still to be marked. Record what the build does in H3.
- **Who else sees all branches.** 1A-PLT-025 names management and finance. The Auditor, Airport team and
  Product Manager are not stated.
- **Writes across branches.** Whether a branch-scoped user may create or edit another branch's records is
  not stated. N1 to N5 test reads only.
- **A user's branches changing.** When an assignment is removed, how soon access ends is not stated.

## Recording

Record the commit SHA, the seat, a screenshot and the record behind each step. Raise failures with the
"Bug Report" issue form, labelled `defect` and its severity under `domestic/docs/test-strategy.md` §5.
Another branch's data reaching a user is S1 if it reached a customer, otherwise never below S2. Wrong GST,
a number clash, or an invoice under the wrong GSTIN is S1 if it reached an issued document, otherwise
never below S2. Triage and priority: see the [README](README.md#recording).
