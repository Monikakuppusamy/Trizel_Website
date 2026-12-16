# 01 · The five WhatsApp steps, automated both ways · acceptance tests

**Task:** prepared under TRZ-257 · checked against commit `2e53508` · run in UAT under TRZ-118 on `qa`
**Client answers it proves:** OQ-003 (WhatsApp: manual copy or automated), OQ-030 (Inbound booking format on WhatsApp), decided 20 October 2026
**Requirements (workbook v0.3):** 1A-NOT-005, 1A-BKG-003, 1A-BKG-005, 1A-NOT-016, 1A-OPS-002, 1A-OPS-003, 1A-LR-023, 1A-NOT-010, 1A-PRT-009, 1A-CUS-002, 1A-NOT-007, 1A-NOT-008, 1A-NOT-001, 1A-NOT-003, 1A-NOT-012, 1A-NOT-015, 1A-NOT-017, 1A-NOT-018, 1A-AUD-004
**Accepts:** TRZ-205, TRZ-206, TRZ-207, TRZ-208, TRZ-210, TRZ-211, TRZ-266, TRZ-267, TRZ-190
**Seats:** Ops user, Admin, Auditor; test handsets stand in for the customer's contacts, the transport vendor and the destination partner
**Needs live:** TRZ-206 (WhatsApp on Broekman's own account, templates approved by Meta). The pre-alert's email copy also needs email live (TRZ-060). A result on a stub is recorded as **passed on stub** and does not count for UAT.

## What the client decided

The client decided that all five WhatsApp steps are automated in Phase 1, not copied by hand (OQ-003). The workbook lists them in 1A-NOT-005: booking in, vendor pickup request, vendor reply, customer notification and pre-alert. Booking in and the vendor reply are "inbound parsing"; the other three are outbound. Customers book from registered numbers in a fixed template, and anything incomplete, ambiguous or unregistered goes to an operations queue (OQ-030, 1A-BKG-003). Messages go from the client's own number, use approved templates, honour consent and opt-out, and report delivery and read status (1A-NOT-005).

## Before you start

- Every seat signs in on `qa` with the tester's own account. No demo logins.
- From the UAT data pack (1A-DAT-010), record the actual records used:
  - **Customer A**, with a booking contact and an operations contact on the customer master (1A-CUS-002). Both have consent recorded.
  - A third contact on customer A with **no consent recorded** (N6).
  - A fourth contact on customer A whose number is **not on WhatsApp**, with consent recorded (N11).
  - Customer A's notices for vehicle assignment and pre-alert switched on for WhatsApp.
  - **Vendor V1**, a transport vendor at the origin branch with a registered WhatsApp number.
  - **Vendor V2**, a transport vendor with no registered number (N3).
  - A **destination partner** with a WhatsApp number and an email address, for the pre-alert.
  - An active sell rate for customer A on the route used, so the booking converts.
- **Test handsets.** Every registered number above is a test handset held by a tester. None is the real party's phone (1A-NOT-018).
- One more handset whose number is on **no** customer or vendor master (the unregistered sender, N1 and N5).
- One of Broekman's real booking message samples (1A-BKG-003), re-typed from customer A's booking handset.
- The vendor reply format agreed with Broekman's key vendors (1A-OPS-003), for example `JOB123 TN01AB1234 Ravi 98xxxxxxxx`.
- Two LRs for customer A on one master, each with its own pickup, for H6 and N6. A second master with no MAWB yet, for N9.
- Two spare pickups for customer A, each with its request sent to V1 as in H4 and its vehicle still empty, for N7 and N11. Each notice in N7 and N11 is triggered by V1's reply in the agreed format on its own spare pickup.
- The ops inbound queue (file [06](06-ops-inbound-queue.md)) is open in another tab, to see where refused messages land.

## Happy path

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| H1 | From customer A's booking handset, send a booking in the fixed template: shipper, pickup address, consignee, pieces, weight, invoice number, ready time. | One booking for customer A appears in the bookings queue with the status Received. Its fields match the message. No LR exists. | 1A-BKG-003, AC-1A-BKG-003-1, AC-1A-BKG-003-4, 1A-NOT-016, AC-1A-NOT-005-3 | OQ-030, OQ-003 | TRZ-207, TRZ-208 | ☐ Pass ☐ Fail ☐ Not run |
| H2 | As Auditor, open the audit trail of H1's booking. | The entry that created it is marked as created from a WhatsApp message, not by a person. | 1A-AUD-004, AC-1A-AUD-004-1, AC-1A-NOT-016-1 | OQ-030 | TRZ-207, TRZ-208 | ☐ Pass ☐ Fail ☐ Not run |
| H3 | As Ops user, accept H1's booking, then convert it to an LR. | The booking moves from Received to accepted, then to converted with a linked LR. Each change has an audit entry naming the Ops user. | 1A-BKG-005, AC-1A-BKG-005-2, AC-1A-BKG-003-4 | OQ-030 | TRZ-208 | ☐ Pass ☐ Fail ☐ Not run |
| H4 | As Ops user, on the LR's pickup, select vendor V1 and send the pickup request. | V1's handset receives one WhatsApp message carrying the job number. The pickup shows the request and its delivery status. | 1A-OPS-002, AC-1A-OPS-002-1, AC-1A-LR-023-1 | OQ-003 | TRZ-210 | ☐ Pass ☐ Fail ☐ Not run |
| H5 | From V1's handset, reply in the agreed format: job number, vehicle number, driver name, driver phone. | The vehicle number, driver name and driver phone fill on that pickup with no manual entry. The audit entry is marked message-sourced. | 1A-OPS-003, AC-1A-OPS-003-1, AC-1A-OPS-003-5 | OQ-003 | TRZ-210 | ☐ Pass ☐ Fail ☐ Not run |
| H6 | For the second pickup, once its pickup request has gone to the vendor (as in H4), the vendor enters the vehicle number, driver name and driver phone on the vendor link page. | The three fields fill on the second pickup. The audit entry is marked link-sourced. | AC-1A-OPS-003-2, AC-1A-OPS-003-5 | OQ-003 | TRZ-210 | ☐ Pass ☐ Fail ☐ Not run |
| H7 | After H5, check customer A's operations handset and the notification record. | One WhatsApp message with the vehicle number and the driver's first name. The driver's phone number is in neither the message nor the record's preview. | 1A-NOT-010, AC-1A-NOT-010-1, AC-1A-PRT-009-1, AC-1A-CUS-002-1 | OQ-003 | TRZ-205, TRZ-211 | ☐ Pass ☐ Fail ☐ Not run |
| H8 | As Ops user, enter the MAWB on H3's master. Open the pre-alert preview, then send it with one click. | Nothing reaches any handset before the click. After it, customer A's handset and the partner's handset each get the pre-alert on WhatsApp, and each mailbox gets the email copy. | 1A-NOT-007, AC-1A-NOT-007-1, 1A-NOT-008, AC-1A-NOT-008-3, AC-1A-NOT-005-4 | OQ-003 | TRZ-190, TRZ-206 | ☐ Pass ☐ Fail ☐ Not run |
| H9 | Open H8's pre-alert and its list of recipients. | Each recipient shows its own delivery status, per channel. | AC-1A-NOT-008-1 | OQ-003 | TRZ-190, TRZ-266 | ☐ Pass ☐ Fail ☐ Not run |
| H10 | After the handsets have opened them, open the notification records for H4, H7 and H8. | Each record moves from sent to delivered to read. Each shows the provider's message id. | AC-1A-NOT-005-1, AC-1A-NOT-001-2, AC-1A-NOT-017-2 | OQ-003 | TRZ-266 | ☐ Pass ☐ Fail ☐ Not run |
| H11 | As Admin, open the WhatsApp templates. Compare them with the records of H4, H7 and H8. | The pickup request, the vehicle notice and the pre-alert each name a template shown as approved by Meta. | 1A-NOT-003, 1A-NOT-005 | OQ-003 | TRZ-206 | ☐ Pass ☐ Fail ☐ Not run |
| H12 | Check every message the test handsets received in H4 to H8. | Each went only to a test handset and is labelled as a test. | 1A-NOT-018, AC-1A-NOT-018-1 | OQ-003 | TRZ-211 | ☐ Pass ☐ Fail ☐ Not run |

## Negative cases

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| N1 | From the unregistered handset, send the same well-formed booking as H1. | No booking is created. The message is held for review in the inbound queue. | AC-1A-BKG-003-2, AC-1A-NOT-016-2 | OQ-030 | TRZ-207 | ☐ Pass ☐ Fail ☐ Not run |
| N2 | From customer A's booking handset, send a booking with no weight. | No booking is created. The message appears in the inbound queue, showing that the weight is missing. | AC-1A-BKG-003-3 | OQ-030 | TRZ-208 | ☐ Pass ☐ Fail ☐ Not run |
| N3 | As Ops user, select vendor V2 for a pickup and send the pickup request. | Refused with a reason on screen. No handset receives a message, and the pickup shows no request sent. | AC-1A-OPS-002-2 | OQ-003 | TRZ-210 | ☐ Pass ☐ Fail ☐ Not run |
| N4 | From V1's handset, send a reply that does not follow the agreed format. | Nothing changes on the pickup. The reply appears in the inbound queue for manual entry. No customer message is sent. | AC-1A-OPS-003-4 | OQ-003, OQ-030 | TRZ-210 | ☐ Pass ☐ Fail ☐ Not run |
| N5 | From the unregistered handset, send a well-formed reply carrying H4's job number. | Nothing changes on the pickup. No customer message is sent. | AC-1A-OPS-003-3, AC-1A-NOT-016-2 | OQ-003 | TRZ-207, TRZ-210 | ☐ Pass ☐ Fail ☐ Not run |
| N6 | Fill the vehicle on another of customer A's pickups, so a vehicle notice is due to the contact without consent. | That contact's handset receives nothing. The notification record for that contact does not show sent. | AC-1A-NOT-005-2, AC-1A-CUS-002-2 | OQ-003 | TRZ-267 | ☐ Pass ☐ Fail ☐ Not run |
| N7 | Customer A's operations contact opts out of operational messages. Then trigger another vehicle notice. | The contact shows as opted out. Nothing more of that category reaches that handset. | 1A-NOT-015, AC-1A-NOT-015-1 | OQ-003 | TRZ-267 | ☐ Pass ☐ Fail ☐ Not run |
| N8 | As Admin, try to choose a WhatsApp template that Meta has not approved for a notice. | It cannot be selected for sending. No message goes out with it. | AC-1A-NOT-003-2 | OQ-003 | TRZ-206 | ☐ Pass ☐ Fail ☐ Not run |
| N9 | On the second master, enter the MAWB, then close the preview without sending. | No handset or mailbox receives a pre-alert. The pre-alert shows as not sent. | AC-1A-NOT-008-3 | OQ-003 | TRZ-190 | ☐ Pass ☐ Fail ☐ Not run |
| N10 | Enter H8's MAWB again on H3's master. | No second pre-alert is generated. No handset receives another copy. | AC-1A-NOT-007-3 | OQ-003 | TRZ-190 | ☐ Pass ☐ Fail ☐ Not run |
| N11 | Trigger a vehicle notice to customer A's contact whose number is not on WhatsApp. | The notification record shows failed, visible to operations. It never shows sent. | AC-1A-NOT-012-1, AC-1A-NOT-001-3 | OQ-003 | TRZ-266 | ☐ Pass ☐ Fail ☐ Not run |

## Built today (at `2e53508`)

- **WhatsApp is a channel in the database.** Migration dom107 adds `whatsapp` to the channel list. Migration dom108 adds the template name, language and ordered variables to each notification record. The Notifications settings screen offers WhatsApp.
- **Nothing is sent on WhatsApp.** `WhatsAppCloudAdapter` (`domestic/packages/domain/src/notificationAdapters.ts`) builds and checks the Meta request, then stops. It has no transport, so every WhatsApp notification is held.
- **One template exists.** `whatsappTemplates.ts` holds only `pre_alert_summary`, marked `not_submitted`. A vehicle notice or milestone set to WhatsApp records a visible `skipped` row saying no template exists. There is no template for the pickup request.
- **Email is not live.** The default email adapter is a demo sink. `ResendAdapter` throws `AdapterNotWiredError` without its key and sender.
- **No inbound path.** There is no webhook receiver, no store for inbound messages and no parser. A booking's source is `portal` or `ops` only. Its statuses are `requested`, `converted`, `declined` and `cancelled`; there is no Received and no separate accept.
- **No vendor pickup request.** There is no vendor assignment or reply. `AssignDriver` (`domestic/packages/demo-api/routes/ops.ts`) picks from the tenant's own driver and vehicle lists. The vendor write path takes no phone number.
- **No receipts.** A notification record's status is `queued`, `sent`, `failed` or `skipped`. There is no delivered or read.
- **No consent.** A customer contact holds an email and a phone, with no consent or opt-out field. There is no test label on messages.
- **Pre-alert.** Entering the MAWB queues the pre-alert at once, with no one-click confirmation (a gap, also recorded in the SIT plan).
- **The defect for H7 is fixed (#450).** `renderVehicleAssignment` (`domestic/packages/domain/src/notificationRender.ts`) printed the driver's phone after the driver's full name, and that notice is routed to the customer's contacts, which 1A-NOT-010 and AC-1A-PRT-009-1 forbid. It now prints the driver's first name only, through `driverFirstNameVariable`, and `notifications.test.ts` fails if a phone number appears in the notice. H7 itself still has to be run.

A tester will find every test in this file blocked at `2e53508`.

## Not covered, or open

- **Booking acknowledgement.** 1A-NOT-002 lists "booking received or accepted" as a WhatsApp event to the customer. Which of the two sends it is not stated, so no test checks it.
- **The test label.** A template's text is fixed by Meta. How a test label is carried in an approved template is not decided (1A-NOT-018).
- **AC-1A-NOT-018-2 is not run in UAT.** If it failed, a message would reach a real recipient. It belongs in SIT on the stub.
- **No task names 1A-NOT-018.** H12 puts it under TRZ-211, which routes each message to its recipient. Confirm when TRZ-211 is planned.
- **How a contact opts out** is not stated: a reply keyword, or ops recording it. Quiet hours apply "where agreed", and none are agreed (1A-NOT-015).
- **Pre-alert content on WhatsApp.** The drafted template is a summary, with counts and no weights or LR blocks. AC-1A-NOT-007-2 asks for a field-for-field match to the manual pre-alert. Whether that binds the WhatsApp copy or only the email is open.
- **The vendor reply format** is to be agreed with two or three key vendors before the build (1A-OPS-003). How the vendor reaches the link page is not stated. How the vendor's driver gets the job link has the same gap ([05](05-job-link.md), "Not covered, or open").
- **De-duplication** of a message the provider delivers twice (1A-NOT-016) cannot be provoked on the live service. It belongs in SIT.
- **One number.** Phase 1 uses one central number; per-branch numbers are later, "if needed" (1A-NOT-005).

## Recording

Record the commit SHA, the seat, a screenshot and the record behind each step in the run record `domestic/docs/test-runs/<date>-qa.md`. Raise failures with the "Bug Report" issue form, labelled `defect` and its severity under `domestic/docs/test-strategy.md` §5. A message to the wrong customer, or a driver's phone number in a customer message, is S1: data visible to the wrong party. A test message reaching a real customer or vendor, or any message to a contact without consent or after opt-out, is never below S2. Triage and priority: see the [README](README.md#recording).
