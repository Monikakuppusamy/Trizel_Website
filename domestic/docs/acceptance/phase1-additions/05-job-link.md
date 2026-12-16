# 05 · The vendor-driver job link · acceptance tests

**Task:** prepared under TRZ-257 · checked against commit `2e53508` · run in UAT under TRZ-118 on `qa`
**Client answers it proves:** OQ-078 (Offline requirement per workflow); OQ-003 (WhatsApp: manual copy or automated) for the airport team's alert in H4; decided 20 October 2026
**Requirements (workbook v0.3):** 1A-MOB-025, 1A-IAM-012, 1A-IAM-006, 1A-OPS-004, 1A-OPS-005, 1A-OPS-007, 1A-OPS-008, 1A-OPS-012, 1A-OPS-013, 1A-LR-007, 1A-LR-013, 1A-LR-015, 1A-LR-020, 1A-MOB-014, 1A-MOB-022, 1A-VEN-010
**Accepts:** TRZ-229, TRZ-053, TRZ-188, TRZ-246, TRZ-211
**Seats:** the vendor driver, through a job link only; Ops user; Ops supervisor; Airport team
**Needs live:** TRZ-206, so the airport team's alert in H4, and the job link if the build sends it on WhatsApp, arrive as real WhatsApp messages. A result on a stub is recorded as **passed on stub** and does not count for UAT.

## What the client decided

"Vendor drivers (all drivers in Phase 1) do not install an app and do not sign in" (1A-MOB-025, OQ-078).
The WhatsApp link opens a web app that "caches the job and queues pickup and delivery updates while the
phone is offline". It syncs when signal returns. The link "is bound to the job, shows only the
pickups assigned to that driver" and "expires when the pickup is completed". "Only operations users mark
the shipment Delivered or POD received" (1A-OPS-012). The workbook words the expiry two ways; these tests
follow 1A-MOB-025, as set out under "Not covered, or open".

## Before you start

- **The job link.** Run 01 first. The vendor pickup request goes to the vendor on WhatsApp (01, H4,
  TRZ-210), and 01 expects it to carry the job number. The workbook does not state how the vendor's
  driver gets the job link. The tester obtains the job link through the route the build provides (open
  item, see "Not covered, or open"), and records that route. A link copied from the database, a
  log or anywhere outside that route is recorded **passed on stub** (README, Live services).
- **The phone.** A vendor driver of one of Broekman's vendors, on their own phone, registered as a test
  recipient for this run. Every message is labelled as a test (1A-NOT-018). See "Not covered, or open".
- **The airport team.** An Airport team user assigned to Job 1's origin airport, with a test handset
  registered for WhatsApp (1A-NOT-018).
- **The low-end phone.** A low-end Android phone with weak signal, for H8 (TRZ-246, OQ-082). Record the
  make, model, Android version and browser.
- **Jobs.** Real shipments from the UAT data pack (1A-DAT-010), each recorded:
  - **Job 1**: a pickup with three customer invoices, each with an e-way bill and several part numbers.
  - **Job 2**: a second pickup for the same driver, to be captured offline.
  - **Job 3**: a delivery at destination, delivered in full.
  - **Job 4**: a delivery that arrives short by one carton.
  - **Job 5**: another shipper's pickup, assigned to another vendor. It is the target for N3.
- **API steps.** Where a step says "from the API", the QA lead repeats it as a direct request with the
  same link. The saved request and response are the record.

## Happy path

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| H1 | The driver opens Job 1's link, obtained as above, on their own phone. | The job opens in the phone's browser. Nothing is installed and no sign-in is asked for. The screen is in English. It shows Job 1's pickup only. | AC-1A-MOB-025-1, AC-1A-IAM-006-3 (for "no sign-in"; its expiry wording is an open item), AC-1A-IAM-012-1 | OQ-078 | TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| H2 | The driver records Job 1's pickup: pieces, weight, and each of the three invoices with its e-way bill, part numbers and quantities. No photo. | The pickup completes without a photo. The LR moves to Picked Up. The LR shows the vendor link as actor and the pickup time. | AC-1A-OPS-004-2, AC-1A-OPS-004-3, AC-1A-OPS-005-2, AC-1A-MOB-025-1 | OQ-078 | TRZ-229, TRZ-053 | ☐ Pass ☐ Fail ☐ Not run |
| H3 | The Ops user opens Job 1's LR. | All three invoices are on the LR, each with its own e-way bill, part numbers and quantities. The LR document is generated and stored on the job. The references print on it. | AC-1A-LR-007-1, AC-1A-LR-007-2, AC-1A-LR-015-1 | OQ-078 | TRZ-053, TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| H4 | After H2, the Ops user marks Job 1 "Departed for airport" on the desktop. Job 1's link expired when H2 completed the pickup (N4), so the driver cannot tap it there. | The LR moves to In Transit to Airport, with the Ops user as actor and the time. The Airport team user's handset receives one WhatsApp alert for Job 1's LR, labelled as a test, before the truck reaches the airport. The LR appears on that user's in-app task list. | 1A-OPS-007, AC-1A-OPS-007-1, AC-1A-OPS-007-2, 1A-OPS-008, AC-1A-OPS-008-1 | OQ-003 | TRZ-211 | ☐ Pass ☐ Fail ☐ Not run |
| H5 | The driver opens Job 2's link with signal, then switches on flight mode. The driver reloads the page and records the pickup. | The job still shows with no signal. The phone shows the pickup as waiting to send. The Ops user's view shows it as pending sync. | AC-1A-MOB-025-2 | OQ-078 | TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| H6 | After at least five minutes, the driver switches flight mode off. | The pickup reaches the server once. The LR has one Picked Up entry and one set of references. The pending-sync flag clears. | AC-1A-MOB-025-2 | OQ-078 | TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| H7 | The Ops user opens Job 2's LR history. | The pickup time is the time captured on the phone, not the sync time. The server receipt time is also stored. | 1A-MOB-025, AC-1A-MOB-022-2 | OQ-078 | TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| H8 | Repeat H1, H2, H5 and H6 on the low-end Android phone in an area of weak signal. | Each step completes as above. Record each step's result on the offline script sheet. | AC-1A-MOB-025-4, AC-1A-MOB-014-4 | OQ-078 | TRZ-246 | ☐ Pass ☐ Fail ☐ Not run |
| H9 | The delivery driver opens Job 3's link and records recipient name, date and time, and a photo of the signed LR. | The delivery evidence is stored on the job with an explicit upload status. The LR does **not** move to Delivered yet. | AC-1A-OPS-012-1, AC-1A-OPS-012-2, 1A-MOB-025 | OQ-078 | TRZ-188, TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| H10 | The Ops user reviews Job 3's evidence and marks it Delivered. | The LR moves to Delivered with the Ops user as actor. The POD photo opens from the LR. Job 3 appears on POD Pending with its age since delivery. | 1A-OPS-012, AC-1A-OPS-013-2 | OQ-078 | TRZ-188 | ☐ Pass ☐ Fail ☐ Not run |
| H11 | The Ops user marks Job 3's physical POD received. | The LR moves to POD received. Job 3 leaves the POD Pending report. | AC-1A-OPS-013-1 | OQ-078 | TRZ-188 | ☐ Pass ☐ Fail ☐ Not run |
| H12 | The delivery driver records Job 4 as delivered short by one carton, with remarks and a photo. | After the Ops user's action, the LR is Delivered with exceptions. The remarks and photo are on the LR. Operations is alerted. | AC-1A-LR-020-1 | OQ-078 | TRZ-188, TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |

## Negative cases

| # | Action | Expected result | Requirement | Client answer | Accepts | Result |
|---|---|---|---|---|---|---|
| N1 | On a fresh pickup, the driver tries to complete it with no e-way bill number on one invoice. Repeat from the API. | Refused on the phone, naming the missing field. Refused by the server too. The LR does not move. | AC-1A-OPS-005-1, AC-1A-OPS-005-3, AC-1A-OPS-004-1 | OQ-078 | TRZ-229, TRZ-053 | ☐ Pass ☐ Fail ☐ Not run |
| N2 | The driver tries to complete a pickup with no weight, then with no pieces. Repeat from the API. | Both refused on the phone and by the server. The LR does not move. | AC-1A-OPS-005-1, AC-1A-OPS-005-3 | OQ-078 | TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| N3 | The QA lead edits the job id in Job 1's link to Job 5's id, in the browser and from the API. | Nothing about Job 5, its shipper, the master or any other pickup is returned. The answer is the same as for a made-up id. | AC-1A-MOB-025-3, AC-1A-IAM-012-2 | OQ-078 | TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| N4 | After H2 has completed Job 1's pickup, the driver opens Job 1's link again and looks for "Departed for airport". Repeat from the API, including a "departed" update. | A plain message that the link has expired. No job data is shown or returned, and no update is accepted. The LR is unchanged. | AC-1A-IAM-012-3, AC-1A-MOB-025-3 | OQ-078 | TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| N5 | The QA lead reads every response the link returns for Job 1. | No buy rate, vendor cost, margin, master air waybill or other shipper appears in any response. | AC-1A-VEN-010-1, AC-1A-IAM-012-2 | OQ-078 | TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| N6 | The delivery driver tries to finish Job 3's delivery without the photo of the signed LR. | Refused with a reason. The delivery is not recorded. | AC-1A-OPS-012-1 | OQ-078 | TRZ-188, TRZ-229 | ☐ Pass ☐ Fail ☐ Not run |
| N7 | The driver looks for a way to mark Job 3 Delivered on the link. The QA lead sends a "mark Delivered" request with the link. | No such control on the link. The server refuses the request. The LR stays as it was. | AC-1A-OPS-012-4 | OQ-078 | TRZ-188 | ☐ Pass ☐ Fail ☐ Not run |
| N8 | After H10, the Ops user and then the Ops supervisor try to replace Job 3's POD photo or change its time. Try on screen and from the API. | Both refused with a reason. The original photo and timestamps are unchanged. | AC-1A-LR-013-4 | OQ-078 | TRZ-188 | ☐ Pass ☐ Fail ☐ Not run |

## Built today (at `2e53508`)

- **No job link.** No route, page, link token or service worker for a vendor-driver link exists in
  `domestic/` or `apps/web/`. H1 to H3, H5 to H9, H12 and N1 to N7 have nothing to run against.
- **No airport alert.** Nothing is sent on WhatsApp at `2e53508` (01, "Built today"), so H4's alert has
  nothing to run against.
- The field API in `domestic/packages/demo-api/server.ts` serves a signed-in staff field app. Sign-in is a
  demonstration login against `field_personas`, with personas driver, airport, delivery, supervisor and
  operations.
- Its commands include `ConfirmPickup`, `ConfirmDelivery`, `CapturePOD` and `MarkPODReceived`. Each is
  idempotent by operation id. The pickup time is the phone's capture time, not the drain time.
- **Known failure for N1 and N2 (server half).** Before moving the LR, the `ConfirmPickup` handler checks
  no invoice number, e-way bill number, pieces or weight. Each command stores one invoice and one
  e-way bill only, so the per-invoice block of TRZ-053 is not there.
- **Known failure for N7.** The `delivery` field persona may send `ConfirmDelivery`, which moves the LR to
  Delivered. 1A-OPS-012 keeps that step for operations users. The job link must not inherit this.
- `ConfirmDelivery` records the recipient name and time without a photo. The POD photo is a separate
  `CapturePOD` command after Delivered, so N6 fails on this path.

## Not covered, or open

- **A real vendor driver's phone.** The README says no test reaches a real vendor. Confirm with Broekman
  that a vendor driver may register their own phone as a test recipient. If not, run H1 to H12 on a
  Broekman-owned phone and record it.
- **When the link expires: a conflict for the client.** 1A-MOB-025 and AC-1A-MOB-025-3 say the link
  expires "when the pickup is completed". AC-1A-IAM-006-3 says it "stops working when the job completes".
  1A-MOB-025 and 1A-OPS-007 also put the "Departed for airport" tap on the link, which comes after the
  pickup is completed. **These tests follow 1A-MOB-025: the pickup link expires when the pickup is
  completed** (N4). So H4 marks "Departed for airport" on the desktop, as 1A-OPS-007 allows. The driver's
  tap, and the driver half of AC-1A-OPS-007-2, are not tested until the client decides. A delivery is
  treated as its own job with its own link (H9, H12). Confirm the expiry, the driver's tap and the delivery link with the
  client; if the client chooses the job-completed wording, N4 and H4 change.
- **How the job link reaches the driver.** The vendor pickup request goes to the vendor (1A-OPS-002;
  01, H4, where it carries the job number). 1A-MOB-025 calls the link "the job-specific WhatsApp link",
  but the workbook does not state how the vendor's driver gets it: in the pickup request, in a separate
  message to the driver, or passed on by the vendor. 01 records the same gap. The tester records the
  route the build provides.
- **The pending-sync flag.** AC-1A-MOB-025-2 asks operations to see pending sync before the capture
  reaches the server. How that is known is not stated. Record what the Ops user's screen shows in H5.
- **Who sends the delivery link.** The destination transporter assignment (1A-OPS-011) has no build task
  on the register (SIT-1 plan, section 10). H9 and H12 depend on it.
- **The pickup photo.** It is optional "subject to the client's operations team confirming" (1A-OPS-005).
- **The optional location stamp.** 1A-MOB-025 lists it, and the SIT-1 plan records a conflict with
  "no GPS capture" (GAP-C31). Not tested here.
- **AC-1A-MOB-025-5** is cut short in the workbook extract ("Tapping"). It is not cited here.
- **The picture guide for drivers** (1A-OPR-007) is a training item, not a test.

## Recording

Record the commit SHA, the seat, a screenshot and the record behind each step. Raise failures with the
"Bug Report" issue form, labelled `defect` and its severity under `domestic/docs/test-strategy.md` §5.
A link that shows another job, the master, another shipper or any cost is never below S2. A pickup or
delivery update lost or applied twice is data loss or corruption, S1. Triage and priority: see the
[README](README.md#recording).
