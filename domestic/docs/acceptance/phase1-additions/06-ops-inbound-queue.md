# 06 · The ops inbound queue · acceptance tests

**Task:** prepared under TRZ-257 · checked against commit `2e53508` · run in UAT under TRZ-118 on `qa`
**Client answers it proves:** OQ-030 (Inbound booking format on WhatsApp), OQ-003 (WhatsApp: manual copy or automated), decided 20 October 2026
**Requirements (workbook v0.3):** 1A-BKG-003, 1A-NOT-016, 1A-OPS-003, 1A-BKG-005, 1A-BKG-001, 1A-AUD-001, 1A-AUD-004, 1A-NOT-010, 1A-PRT-009, 1A-IAM-003
**Accepts:** TRZ-209, TRZ-207, TRZ-208, TRZ-210, TRZ-205, TRZ-211
**Seats:** Ops user, Ops supervisor, Auditor, Customer user; test handsets stand in for the customer's booking contact and the transport vendor
**Needs live:** TRZ-206, so that every queue item arrives as a real WhatsApp message. A result on a stub is recorded as **passed on stub** and does not count for UAT.

## What the client decided

Bookings come in on WhatsApp in a fixed template from registered customer numbers (OQ-030, 1A-BKG-003). The workbook says "anything incomplete or ambiguous goes to an operations queue", and "messages from unregistered numbers are held for review". An unparseable vendor reply also "goes to an operations queue for manual entry" (1A-OPS-003). Because the five steps are automated (OQ-003), this queue is where a person steps in. Nothing creates a record until operations approves it through an authorised action (1A-NOT-016).

## Before you start

- Every seat signs in on `qa` with the tester's own account. No demo logins.
- From the UAT data pack (1A-DAT-010), record the actual records used:
  - **Customer A**, with a registered booking contact and an operations contact with consent recorded (1A-CUS-002).
  - **Vendor V1**, a transport vendor with a registered WhatsApp number.
  - An LR for customer A whose pickup has had its request sent to V1 (file [01](01-whatsapp-five-steps.md), H4). Note its job number.
- **Test handsets.** Each registered number is a test handset held by a tester, never the real party's phone (1A-NOT-018). One more handset is on no master.
- **Make the queue items** by sending these messages, and note the time of each:
  - **Item A.** From customer A's booking handset: a booking in the fixed template with no weight.
  - **Item A2.** The same again, for N1 and N3.
  - **Item B.** From customer A's booking handset: a booking whose shipper name matches no party or alias on the master (1A-CUS-006).
  - **Item C.** From V1's handset: a reply for the pickup above that does not follow the agreed format.
  - **Item D.** From the handset on no master: a well-formed booking.
  - **Item E.** From customer A's booking handset: a second booking with no pickup address.
- Before any test, check that no booking exists for items A, A2 and B to E, and the pickup's vehicle is still empty.

## Happy path

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| H1 | As Ops user, open the inbound queue. | Items A, A2 and B to E are listed. Each shows its kind: unparsed booking, unparsed vendor reply, or held. Item A shows that the weight is missing. No booking exists for any of them. | AC-1A-BKG-003-2, AC-1A-BKG-003-3, AC-1A-OPS-003-4, 1A-NOT-016 | OQ-030 | TRZ-209, TRZ-207, TRZ-208 | ☐ Pass ☐ Fail ☐ Not run |
| H2 | Open item A, enter the weight, and approve. | Exactly one booking for customer A, status Received, carrying the corrected weight. Item A closes. No LR exists until the booking is accepted. | 1A-BKG-003, AC-1A-BKG-003-4, 1A-BKG-005 | OQ-030 | TRZ-209, TRZ-208 | ☐ Pass ☐ Fail ☐ Not run |
| H3 | As Auditor, open the audit trail of H2's booking. | The creating entry is marked message-sourced and names the Ops user who approved it. The weight shows as entered by that user. | AC-1A-AUD-004-1, AC-1A-NOT-016-1, 1A-AUD-001 | OQ-030 | TRZ-209 | ☐ Pass ☐ Fail ☐ Not run |
| H4 | Open item B, pick the right shipper from the party master, and approve. | Exactly one booking, whose shipper is the party picked. Item B closes. | 1A-BKG-003, 1A-CUS-006 | OQ-030 | TRZ-209, TRZ-208 | ☐ Pass ☐ Fail ☐ Not run |
| H5 | Open item C. Pick the pickup by its job number, enter the vehicle number, driver name and driver phone, and approve. | The three fields fill on that pickup only. The audit entry is marked message-sourced and names the Ops user. Item C closes. | AC-1A-OPS-003-4, AC-1A-OPS-003-5 | OQ-003, OQ-030 | TRZ-209, TRZ-210 | ☐ Pass ☐ Fail ☐ Not run |
| H6 | After H5, check customer A's operations handset and the notification record. | One WhatsApp message with the vehicle number and the driver's first name. The driver's phone is in neither. | AC-1A-NOT-010-1, AC-1A-PRT-009-1 | OQ-003 | TRZ-209, TRZ-210, TRZ-205, TRZ-211 | ☐ Pass ☐ Fail ☐ Not run |
| H7 | Open item E and reject it with the reason "test: duplicate booking". | No booking is created. Item E shows the reason, the Ops user and the time. | 1A-BKG-005, AC-1A-BKG-005-3 | OQ-030 | TRZ-209 | ☐ Pass ☐ Fail ☐ Not run |
| H8 | Open held item D and release it. | Item D shows who released it and when, and leaves the held list. | AC-1A-BKG-003-2, 1A-NOT-016 | OQ-030 | TRZ-209, TRZ-207 | ☐ Pass ☐ Fail ☐ Not run |

## Negative cases

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| N1 | Open item A2 and try to approve it with the weight still empty. | Approve is unavailable, or refused with a message on the weight field. No booking is created. Item A2 stays open. | AC-1A-BKG-005-1, AC-1A-BKG-001-2 | OQ-030 | TRZ-209 | ☐ Pass ☐ Fail ☐ Not run |
| N2 | Try to reject item A2 with no reason. | Refused, asking for a reason. Nothing is created. Item A2 stays open. | 1A-BKG-005 | OQ-030 | TRZ-209 | ☐ Pass ☐ Fail ☐ Not run |
| N3 | Ops user and Ops supervisor open item A2 in two sessions. Each enters the weight and approves. | Exactly one booking exists. The second approval is refused or shows the item already approved. | 1A-BKG-003, 1A-NOT-016 | OQ-030 | TRZ-209 | ☐ Pass ☐ Fail ☐ Not run |
| N4 | As Customer user, open the inbound queue's address directly. | Refused by the server. No queue item and no message text is shown. | AC-1A-IAM-003-2, 1A-PRT-009 | OQ-030 | TRZ-209 | ☐ Pass ☐ Fail ☐ Not run |

## Built today (at `2e53508`)

- **No queue.** There is no inbound queue screen, no webhook receiver, no store for inbound messages and no parser.
- **Bookings.** A booking's source is `portal` or `ops` only, by a database check. Its statuses are `requested`, `converted`, `declined` and `cancelled`; there is no Received and no separate accept.
- **Decline exists, for a booking.** `DeclineBooking` (`domestic/packages/demo-api/routes/ops.ts`) refuses without a reason, and records the reason with the user's event. It acts on an existing booking, not on a queue item.
- **No vendor reply.** Vehicle and driver are set by `AssignDriver` from the tenant's own driver and vehicle lists. There is no vendor reply, by message or by hand.
- **No message source.** Audit events from the desk carry the source `web`. Nothing is marked message-sourced.

A tester will find every test in this file blocked at `2e53508`.

## Not covered, or open

- **Who may act on the queue.** The role-to-action matrix on the decided catalogue is not signed (AC-1A-IAM-003-3). N3 uses the Ops supervisor only as a second session.
- **What a release does.** The workbook says unregistered messages are "held for review" and no more. Whether release registers the number, or only lets this message be processed, is not stated.
- **Which fields are required.** The fixed template lists seven fields. Whether a booking can be approved without the invoice number or ready time is not stated.
- **Branch.** Whether a queue item belongs to a branch, and is seen only by that branch's users, is not stated (1A-PLT-025).
- **Telling the sender.** Whether the customer or vendor is told when an item is rejected is not stated.
- **Samples.** Broekman supplies real booking samples (1A-BKG-003), and the vendor reply format is agreed with key vendors (1A-OPS-003). Until then, items A, A2 and B to E use tester-made messages.
- **Held items over time.** How long a held or open item is kept, and whether it ages out, is not stated.

## Recording

Record the commit SHA, the seat, a screenshot and the record behind each step in the run record `domestic/docs/test-runs/<date>-qa.md`. Raise failures with the "Bug Report" issue form, labelled `defect` and its severity under `domestic/docs/test-strategy.md` §5. A queue item visible to a customer or another tenant is S1. A booking or pickup change made without an ops approval, or from an unregistered number, is never below S2. Triage and priority: see the [README](README.md#recording).
