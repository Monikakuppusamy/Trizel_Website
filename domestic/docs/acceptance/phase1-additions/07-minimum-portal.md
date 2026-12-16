# 07 · The minimum read-only customer portal · acceptance tests

**Task:** prepared under TRZ-257 · checked against commit `2e53508` · run in UAT under TRZ-118 on `qa`
**Client answers it proves:** OQ-002 (Customer portal: which phase), OQ-071 (Portal finance visibility and customer roles), decided 20 October 2026
**Requirements (workbook v0.3):** 1A-PRT-001, 1A-PRT-002, 1A-PRT-005, 1A-PRT-007, 1A-PRT-009, 1A-VEN-010, 1A-DOC-003, 1A-DOC-006, 1A-IAM-006, 1A-NOT-019, 1A-PLT-002
**Accepts:** TRZ-039, TRZ-235, TRZ-227
**Seats:** Customer user and Customer billing user of Customer A; Customer user of Customer B; Ops user
**Needs live:** nothing external

## What the client decided

"A minimum, read-only customer portal is in Phase 1" (1A-PRT-001, OQ-002). Sign-in is restricted to the
customer's own organisation. Tracking shows the current milestone and is searchable by the customer's own
references. The customer downloads "the LR, the MAWB record, the tax invoice and the POD", read only. Booking
requests, the finance view and customer user administration "follow in a later release". There are two
customer roles: the Customer billing user is "the same plus tax invoice download" (1A-PRT-002, OQ-071).

## Before you start

- Run this file last: it reads the finished shipments of 04, 05 and 02 (README, Order).
- Pick two of Broekman's customers from the UAT data pack (1A-DAT-010), **Customer A** and **Customer B**.
  Record them.
- The Ops user creates the three customer users (1A-PRT-002). Each signs in with email and password at
  the one Trizel address (1A-PRT-012).
- Customer A needs these shipments. Record each one used.
  - **Shipment A1**: delivered, POD received and invoiced, with Customer A's own invoice number, a part
    number and a PO on the LR.
  - **Shipment A2**: picked up but not yet flown, so it has no MAWB record or invoice yet.
- Customer B needs **Shipment B1** on the same master as Shipment A1.
- Ask the Ops user to switch one milestone off for Customer A (1A-NOT-019). Record which one.
- **API steps.** Where a step says "from the API", the QA lead repeats it as a direct request. The request
  uses the tester's own signed-in session. The saved request and response are the record.

## Happy path

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| H1 | Customer A's Customer user signs in with email and password. | Sign-in succeeds without a second factor. The shipment list shows Customer A's shipments only, active and past. | AC-1A-IAM-006-2, 1A-PRT-002, 1A-PRT-005 | OQ-002, OQ-071 | TRZ-235, TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| H2 | The Customer user searches for Shipment A1 by Customer A's own invoice number. | Shipment A1 is found. | AC-1A-PRT-005-1, AC-1A-PRT-001-1 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| H3 | The Customer user searches for Shipment A1 by its LR number, MAWB, part number and Customer A's PO, one at a time. | Each search finds Shipment A1. | 1A-PRT-005 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| H4 | The Customer user opens Shipment A1 and Shipment A2. | Each shows the milestone reached and the next one, in plain words. The milestone switched off for Customer A does not appear. | AC-1A-PRT-005-2, AC-1A-NOT-019-1 | OQ-002 | TRZ-039, TRZ-227 | ☐ Pass ☐ Fail ☐ Not run |
| H5 | The Customer user downloads Shipment A1's LR, MAWB record and POD. | Each file opens and belongs to Shipment A1. The MAWB record shows flight, route, pieces and weight, and no charges. | AC-1A-PRT-001-1, AC-1A-DOC-006-3 | OQ-002, OQ-071 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| H6 | The Customer user opens Shipment A2's documents. | The LR can be downloaded. The MAWB record shows a plain explanation of why it does not exist yet. No tax invoice is offered, for this or any shipment (N1). | 1A-PRT-007, AC-1A-PRT-002-4 | OQ-002, OQ-071 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| H7 | The Ops user records the POD on another Customer A shipment. The Customer user refreshes that shipment. | The POD can be downloaded as soon as it is received. | AC-1A-PRT-007-1 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| H8 | The Customer user looks at Shipment A1's pickup and delivery details. | The vehicle number and the driver's first name are shown. | AC-1A-PRT-009-1 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| H9 | Customer A's Customer billing user signs in and downloads Shipment A1's tax invoice. Then the billing user opens Shipment A2's documents. | Shipment A1's tax invoice opens and is the issued invoice for Shipment A1. For Shipment A2, the tax invoice shows a plain explanation that it has not been issued yet. | AC-1A-PRT-002-4, AC-1A-PRT-001-1, 1A-PRT-007 | OQ-071 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |

## Negative cases

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| N1 | Customer A's Customer user looks for Shipment A1's tax invoice. The QA lead requests it from the API with that user's session. | No tax invoice is offered on screen. The API refuses it. | AC-1A-PRT-002-4 | OQ-071 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| N2 | Both Customer A users look through every screen of the portal. | No booking form, no finance view (invoices, outstanding amounts, PO balance) and no user administration anywhere. The billing user's per-shipment tax invoice download (H9) is not the excluded finance view and is expected. | AC-1A-PRT-001-2 | OQ-002, OQ-071 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| N3 | The QA lead tries, with both Customer A sessions, to submit a booking, read the finance view and manage users from the API. | Each request is refused. No booking reaches the Ops user's inbox. | AC-1A-PRT-001-2 | OQ-002, OQ-071 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| N4 | Customer A's Customer user tries to make themselves a Customer billing user, on screen and from the API. | Refused. The user's role is unchanged. | AC-1A-PRT-002-1 | OQ-071 | TRZ-039, TRZ-235 | ☐ Pass ☐ Fail ☐ Not run |
| N5 | Customer B's Customer user opens Shipment A1 by its id, on screen and from the API. Then a made-up id. | Both give the same answer. No field of Shipment A1 is shown or returned, and nothing hints that it exists. | AC-1A-PRT-002-3, AC-1A-PLT-002-1 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| N6 | Customer B's Customer user searches for Customer A's invoice number and Shipment A1's LR number. | No result. | AC-1A-PRT-002-3 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| N7 | Customer B's Customer user requests Shipment A1's LR and POD document links, from the API. | Nothing is returned. No file can be downloaded. | AC-1A-PRT-007-2 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| N8 | Customer B's Customer user downloads Shipment B1's MAWB record. | It lists none of Customer A's LRs, consignees or contacts. | AC-1A-PRT-009-2, AC-1A-PRT-002-3 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| N9 | The QA lead reads every screen, document and API response of H1 to H9. | No cost, vendor name, buy rate, rate card or margin anywhere. The airline's own MAWB copy is not reachable. | AC-1A-VEN-010-1, AC-1A-DOC-006-2 | OQ-002, OQ-071 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| N10 | The QA lead searches the same screens, documents and responses for the driver's phone number. | It appears nowhere. | AC-1A-PRT-009-1 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |
| N11 | The QA lead opens a document link from H5 after signing out, then after it has expired. | Both refused. No file is returned. | AC-1A-DOC-003-2 | OQ-002 | TRZ-039 | ☐ Pass ☐ Fail ☐ Not run |

## Built today (at `2e53508`)

- The portal's server half is `domestic/packages/demo-api/routes/portal.ts`. Its screens are in
  `domestic/packages/ui-harness/src/portal/`.
- Every read runs as the customer's own session over a separate customer-safe projection, the `portal_*`
  tables (`dom034`, `dom035`). Those tables have no cost, buy-rate, vendor or margin column, and no
  driver name, vehicle or phone column.
- Documents come through `portal_document_bytes()`, which checks the customer relationship. The MAWB
  record is rendered as Trizel's carrier record, with no charges (`domestic/packages/domain/src/documentRender.ts`).
- Another customer's shipment id and a made-up id both get a 404, "That shipment is not on your account".
  This is deliberate, so N5 is expected to pass on this path.
- **Known failure for N2 and N3.** The server still serves `POST /portal/bookings` and `GET /portal/finance`.
  The screens still offer "Requests", "New request" and "Account", the finance view.
- **Known failure for H2 and H3.** Search matches the LR number, consignee, MAWB and PO only. It does not
  match the customer's invoice number or a part number.
- **Known failure for N1.** There is no Customer billing user role. `portal_document_bytes()` checks the
  relationship only, so every customer user can download the tax invoice.
- **Known failure for H8.** The projection carries no vehicle number or driver name. The phone number is
  absent too, so N10 is expected to pass.
- **Sign-in** is a demonstration login against `field_personas` (`src/portal/api.ts`, "DEMO ONLY"), not email
  and password. H1 needs TRZ-235.
- **Open security finding.** The platform `customer` role holds `vendors.view`
  (`20250708232001_add_customer_role_permissions.sql`), recorded as VEN-09 in the TRZ-254 checklists. It
  touches N9.

## Not covered, or open

- **The go-live criterion.** The proposal's portal criterion is amended in writing to the minimum portal
  (AC-1A-PRT-001-3). That is a sign-off, not a test.
- **Credit notes.** The projection has a credit-note document. 1A-PRT-001 lists only the LR, MAWB record,
  tax invoice and POD. Whether a Customer billing user sees credit notes in Phase 1 is not stated.
- **What the MAWB record shows when a master is shared.** It shows "flight, route, pieces, weight"
  (1A-DOC-006). Whether pieces and weight are the customer's own or the whole master's is not stated. N8
  tests only that no other customer's LR appears.
- **Exports and WhatsApp.** 1A-PRT-009 applies the same rules there. The portal has no export. WhatsApp
  messages are tested in 01.
- **Customer user set-up.** How the Ops user invites a customer user, and how a billing user is chosen,
  is not specified beyond 1A-PRT-002. Record what the build does.
- **Which milestones are on.** Broekman switches milestones per customer (1A-NOT-019). H4 uses whatever is
  set for Customer A.

## Recording

Record the commit SHA, the seat, a screenshot and the record behind each step. Raise failures with the
"Bug Report" issue form, labelled `defect` and its severity under `domestic/docs/test-strategy.md` §5.
Another customer's data, any cost, vendor, rate or margin, or the driver's phone number reaching a customer
user is S1. A tax invoice reaching a Customer user is never below S2. Triage and priority: see the
[README](README.md#recording).
