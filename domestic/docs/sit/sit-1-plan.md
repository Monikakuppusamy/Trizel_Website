# SIT cycle 1 plan · Phase 1 · domestic air freight

**Version 1.0 · 30 October 2026 · checked against commit `2e53508` (`domestic/phase-1a`) · task TRZ-255 (prepares TRZ-115) · owner: QA lead · accountable: Monika**
**Requirements:** 1A-OPR-006 (UAT entry depends on it), 1A-OPR-009 (go-live criteria)
**Rules this plan follows:** `domestic/docs/test-strategy.md`. SIT is layer **V6, system test on
`develop`**: its gates, severity scheme (S1–S4) and defect register are the strategy's, not this file's.

SIT 1 runs every Phase 1 journey end to end, through the **promoted desks and the backend API**
(CR-42, 28 October: the desks are promoted, not ported into `apps/web`), with real sign-in per role,
before the client sees anything. This plan is written now so SIT starts the day `develop` carries the
promoted desks. TRZ-115 executes it.

---

## 1 · Scope

**In scope.** Every step of the 12-step Phase 1 flow agreed in the 14 October minutes (section 2) and
every scope addition from the client's 20 October answers (section 3). Every scenario has data, an
expected result and the workbook v0.3 requirement IDs it proves.

**Out of scope.** Phase 1B modes (surface, train, coastal); items the 20 October answers excluded
(To Pay collection, credit hold, receipts and ageing, SMS, payment status from CargoWise One); UAT
itself (TRZ-118); the field app on physical handsets (TRZ-076, TRZ-246; the job link's low-end-phone
test is TRZ-246).

**Where the flow came from.** The 14 October minutes are not in the repository. The 12 steps below
are rebuilt from the workbook's "Minutes 14 Oct, step N" source references; confirm against the
minutes (section 10, item 1).

## 2 · The 12-step flow

| Step | What happens | Requirements | Scenarios |
|---|---|---|---|
| 1 | Booking arrives (WhatsApp in a fixed format, or by phone) and operations accepts it | 1A-BKG-001, 1A-BKG-003, 1A-BKG-005, 1A-NOT-016 | SIT-01, SIT-02 |
| 2 | Operations converts it to an LR and sends the pickup request to a transport vendor | 1A-BKG-006, 1A-LR-001, 1A-OPS-002, 1A-OPS-020, 1A-LR-023 | SIT-03 |
| 3 | The vendor replies with vehicle, driver and phone | 1A-OPS-003 | SIT-04 |
| 4 | The customer is told the vehicle number | 1A-NOT-010, 1A-CUS-002 | SIT-05 |
| 5 | Pickup is captured and the digital LR is generated and shared | 1A-OPS-004, 1A-OPS-005, 1A-LR-015, 1A-MOB-025 | SIT-06 |
| 6 | Milestones are updated and the customer told | 1A-LR-005, 1A-NOT-019, 1A-NOT-002 | SIT-07 |
| 7 | The truck leaves for the airport, the airport team is alerted, the airline space is booked by hand | 1A-OPS-007, 1A-OPS-008, 1A-OPS-010, 1A-MOB-015 | SIT-08 |
| 8 | Arrival and weights at the airport, consolidation onto a master | 1A-OPS-009, 1A-MST-001, 1A-MST-006, 1A-LR-008, 1A-LR-010 | SIT-09 |
| 9 | The MAWB is entered and the pre-alert goes out | 1A-MST-002, 1A-NOT-007, 1A-NOT-008, 1A-NOT-009 | SIT-10 |
| 10 | The flight departs and arrives; the destination delivery is assigned | 1A-MST-004, 1A-OPS-011, 1A-CUS-008 | SIT-11 |
| 11 | Delivery and POD | 1A-OPS-012, 1A-OPS-013 | SIT-12 |
| 12 | The invoice is raised at master or customer level | 1A-FIN-001, 1A-FIN-010, 1A-FIN-040 | SIT-13, SIT-20 |

## 3 · The 20 October scope additions

The register has no single list of "20 October additions"; this is the list of areas the test
strategy names as changed on 20 October with no test catalogue yet (section 10), plus the
airport-to-airport flow, the ops inbound queue, master-level gross profit and sign-in with MFA, each
traced to its workbook row.

| Addition | Requirements | Scenarios |
|---|---|---|
| Five WhatsApp steps, automated both ways | 1A-NOT-005, 1A-NOT-015, 1A-NOT-003 | SIT-01, 03, 04, 05, 10, SIT-14 |
| Ops inbound queue | 1A-BKG-003, 1A-NOT-016, 1A-OPS-003 | SIT-15 |
| Live IRN and e-invoice failures | 1A-FIN-007, 1A-FIN-008, 1A-FIN-040 | SIT-13, SIT-16 |
| CargoWise One push, or batch file | 1A-FIN-023, 1A-FIN-025, 1A-FIN-027, 1A-FIN-037, 1A-FIN-041 | SIT-17 |
| Branches and branch-scoped access | 1A-PLT-025 | SIT-18 |
| Several issuing GSTINs | 1A-PLT-026, 1A-FIN-003, 1A-FIN-005 | SIT-19 |
| Vendor-driver job link | 1A-MOB-025, 1A-IAM-012 | SIT-06, SIT-08, SIT-12 |
| Billing mode per customer, consolidated and periodic invoices, airport to airport | 1A-FIN-042, 1A-FIN-010, 1A-LR-025 | SIT-20 |
| Several live POs, best-fit selection, PO mode per customer | 1A-FIN-043, 1A-FIN-044, 1A-FIN-017 | SIT-21 |
| Accruals and P&L | 1A-FIN-021, 1A-VEN-006, 1A-REP-007 | SIT-22 |
| Master-level gross profit by chargeable weight | 1A-GP-005, 1A-GP-003 | SIT-23 |
| Minimum read-only customer portal | 1A-PRT-001, 1A-PRT-002, 1A-PRT-005, 1A-PRT-007, 1A-PRT-009 | SIT-24 |
| 17 reports | 1A-REP-001, 1A-REP-003, 1A-REP-009 | SIT-25 |
| Performance at 100 concurrent users | 1A-PLT-023 | SIT-26 |
| One sign-in, real roles, MFA for admin and finance | 1A-IAM-001, 1A-IAM-006, 1A-PLT-002 | SIT-27 |

## 4 · Stubs: what runs on a stand-in until three services are live

Three external services are not live yet. Scenarios that need them run against a **stub** that
records exactly what would have been sent and answers the way the real service is documented to. A
pass on a stub is recorded as **"passed on stub"** and is re-run live when the service is live; it does
not count toward UAT entry until then.

| Service | Live when | Stub until then | Scenarios on the stub | Re-run live |
|---|---|---|---|---|
| WhatsApp (Meta, Broekman's account, delegated access) | **TRZ-206** templates approved by Meta | Outbound: the WhatsApp adapter writes the rendered template, recipient and variables to a captured-messages log and returns a provider id; delivery and read receipts are injected as status-webhook payloads. Inbound: messages are injected as signed webhook payloads into the TRZ-207 receiver | SIT-01, 01N, 03, 03N, 04, 04N, 05, 07, 08, 10, 14, 15; the customer copies in SIT-13 and SIT-21 | All of them, on a test handset, once TRZ-206 is live |
| GST e-invoice provider (GSP) | **TRZ-217** live on the GSP sandbox | Returns a schema-valid IRN, acknowledgement number and signed QR for a valid payload; returns the provider's documented error for a planted fault (wrong GSTIN, duplicate document number); can be switched to "unavailable" | SIT-13, 13N, 16, 17, 19, 20, 21 | SIT-13, 13N, 16, 17, 19, 20, 21 on the GSP sandbox |
| CargoWise One (eAdaptor, Broekman's test company) | **TRZ-212** accepted in Broekman's test company | Accepts and stores the message for an invoice, credit note or approved vendor invoice; can be set to time out, or to reject with a reason | SIT-13, 17, 22 | SIT-13, 17, 22 in Broekman's test company |

Email (pre-alert copy, invoice to the billing contact, scheduled reports) is **live** if TRZ-060
(email actually sent) is merged by SIT entry, otherwise it runs on the email adapter's held state and
is recorded the same way.

The job link itself (SIT-06, SIT-08, SIT-12) runs **live**; until TRZ-206 is live the link is taken from
the stub's captured message, and SIT-08's airport alert is on the WhatsApp stub. When TRZ-206 goes live,
SIT-06, SIT-08 and SIT-12 are re-run once from a link that arrived in a real message. Live or stub,
no test message reaches a real recipient: WhatsApp and email go to test recipients only, labelled as
tests (strategy section 9, 1A-NOT-018).

## 5 · Environment, seats and data

**Environment.** `develop`, carrying the promoted desks and the backend API, migrations applied by the
promotion run (`domestic/docs/PROMOTION.md`). Build frozen for the cycle (one commit SHA, recorded).

**Seats.** Real accounts with real sign-in, one per role in the decided catalogue (OQ-126): Ops user,
Ops supervisor, Airport team, Finance user, Finance manager, Product Manager, Business Head, Admin,
Auditor; Customer user and Customer billing user for two customers; one person who holds seats in two
workspaces (SIT-27); a vendor driver reached only through a job link. No demo logins: V6 runs with real sign-in per role (strategy sections 2 and 4),
and demo logins are never used for acceptance (section 9).

**Data set `SIT-1`.** Synthetic, loaded only through the product's own paths, never by hand-written
SQL, so SIT also exercises the load. The "Loaded through" column names the path for each row. A row
whose path is not built when SIT starts is not loaded by other means: the scenarios that need it are
recorded **Blocked** (E7). Every scenario names the record it used.

| Id | What | Why it is shaped this way | Loaded through |
|---|---|---|---|
| Branches `MAA`, `DEL` | Chennai and Delhi; MAA mapped to a Tamil Nadu issuing GSTIN (state 33), DEL to a Delhi GSTIN (state 07). Synthetic, checksum-valid values | Branch scoping, two series, CGST+SGST vs IGST | Branch and GSTIN administration (TRZ-223) |
| `SIT-C1` | Customer in Tamil Nadu; per-shipment billing; blanket POs of ₹50,000, ₹30,000 and ₹80,000; two contacts with registered WhatsApp numbers | Intra-state GST; best-fit PO; inbound bookings | Customer import (TRZ-045); contacts and their WhatsApp numbers on the customer master; POs through the PO screens (TRZ-220) |
| `SIT-C2` | Customer in Jharkhand; periodic billing, fortnightly cut-off; reference-only PO; an operations and a billing contact | IGST; periodic invoice across several routes; PO never blocks | Customer import (TRZ-045); billing mode on the customer (TRZ-216); PO through TRZ-220 |
| `SIT-C3` | Customer in Tamil Nadu; per-shipment billing; no PO; an operations and a billing contact | The third customer on `6E-SIT1`; portal isolation | Customer import (TRZ-045) |
| `SIT-C4` | An inactive customer (Tamil Nadu), deactivated after import | SIT-02N: a booking for an inactive customer | Customer import (TRZ-045), then deactivated on the Customers screen (TRZ-035) |
| `SIT-C5` | Customer in Tamil Nadu used only by SIT-21; per-shipment billing; POs of ₹20,000 (oldest), ₹20,000 and ₹60,000, issued in that order | Best fit, oldest on a tie, block above every balance, 80% alert, on balances no other scenario moves | Customer import (TRZ-045); POs through TRZ-220 |
| Tenant `SIT-T2` | A second tenant with one customer, one LR and one invoice | Cross-tenant checks in SIT-26 and SIT-27 | Tenant onboarding (TRZ-044); its customer by the customer import (TRZ-045); its LR and invoice through the desks |
| `SIT-V1` | Pickup transporter at MAA, registered WhatsApp number, per-shipment tariff | Vendor request and reply; cost line | Vendor import (TRZ-045). The vendor write path on `2e53508` takes no phone number, so the WhatsApp number needs TRZ-045 or TRZ-210 to accept it |
| `SIT-V2` | Delivery transporter at DEL | Destination assignment | Vendor import (TRZ-045) |
| `SIT-V3` | A vendor with no registered number | Refusal | Vendor import (TRZ-045) |
| `SIT-A1` | Airline, per-kg tariff with slabs and a minimum | Master cost; GP by chargeable weight | Vendor and buy-rate import (TRZ-045) |
| `SIT-P1` | Destination partner, DEL branch | Pre-alert recipient | Partner import (TRZ-045) |
| Rates | One sell card per customer for MAA→DEL door to door with freight, docket, pickup, delivery and handling codes and their SAC. SIT-C1 also MAA→DEL airport to airport (SIT-20) and DEL→MAA door to door (SIT-19's DEL-branch shipment); SIT-C2 also MAA→BOM and MAA→BLR airport to airport (SIT-20's three destinations). Buy tariffs: SIT-A1 on every lane; SIT-V1 and SIT-V2 only on the door-to-door lanes that start or end at their own branch | Auto-rating and GP | Sell and buy rate import (TRZ-045) |
| Thresholds | Weight tolerance 5% (placeholder until Broekman gives the value, 1A-LR-010); PO alert 80%; POD pending 48 h | Exceptions and alerts | Tenant settings (TRZ-035); PO alert on the PO screens (TRZ-220) |

## 6 · Scenarios

"Runs on" says **live** or **stub** (section 4). "Accepts" names the task whose merge the scenario
accepts. Each row is one scenario; a row ending "N" is its negative.

### A · The 12-step flow, door to door, `SIT-C1`, MAA → DEL

| Id | Step | Data and actions | Expected result | Requirements | Runs on | Accepts |
|---|---|---|---|---|---|---|
| SIT-01 | 1 | Inject a booking message from SIT-C1's registered booking number in the fixed template (shipper, pickup address, consignee, 12 pcs, 184 kg, invoice `INV-SIT-001`, ready 11:00). Ops user opens the bookings inbox and accepts it | One booking, status Received, then Accepted; its audit entry is marked message-sourced; **no LR exists until acceptance** | 1A-BKG-003, 1A-NOT-016, 1A-BKG-005, 1A-AUD-004 | stub | TRZ-207, TRZ-208 |
| SIT-01N | 1 | (a) Same message from an unregistered number. (b) A message missing the weight | (a) No booking; held for review in the inbound queue. (b) No booking; appears in the inbound queue with what is missing | 1A-BKG-003 (AC-2, AC-3), 1A-NOT-016 | stub | TRZ-207, TRZ-208, TRZ-209 |
| SIT-02 | 1 | Ops user takes a phone-in booking for SIT-C2 on "Take a booking" with two customer invoices, part numbers and quantities, PO and e-way bill | Booking in the inbox as taken by operations with every reference intact | 1A-BKG-001, 1A-LR-007 | live | TRZ-034 |
| SIT-02N | 1 | Zero packages; a part number with no quantity; a booking for `SIT-C4` (inactive) | Each refused by the server with a field-level reason; nothing saved | 1A-BKG-004 | live | TRZ-034 |
| SIT-03 | 2 | Convert SIT-01's booking (SIT-C1); also convert SIT-02's booking (SIT-C2) and a booking for SIT-C3 taken the same way, both MAA→DEL door to door for the `6E-SIT1` date; select SIT-V1 for each pickup; send | Three draft LRs, each pre-populated with no re-keying, numbered in the tenant format with branch `MAA`; booking shows converted; job number on the master-level reference; payment mode offers Paid and To be billed only (no To pay); one WhatsApp pickup request to SIT-V1 carrying the job number, with a delivery status | 1A-BKG-006, 1A-LR-001, 1A-LR-002, 1A-LR-011, 1A-OPS-002, 1A-OPS-020, 1A-LR-023, 1A-PLT-025 | stub | TRZ-034, TRZ-210, TRZ-228, TRZ-271, TRZ-222 |
| SIT-03N | 2 | Select SIT-V3 (no registered number) | Refused with a reason; no message | 1A-OPS-002 (AC-2) | stub | TRZ-210 |
| SIT-04 | 3 | Inject SIT-V1's reply `JOB<n> TN01AB1234 Ravi 98xxxxxxxx`; separately, a second pickup answered through the vendor link page's three fields | Vehicle, driver name and phone filled on the right pickup; audit marks message-sourced or link-sourced | 1A-OPS-003 | stub | TRZ-210, TRZ-209 |
| SIT-04N | 3 | (a) An unparseable reply. (b) A well-formed reply from an unregistered number | (a) Lands in the inbound queue for manual entry; nothing changes on the job. (b) Nothing changes | 1A-OPS-003 (AC-3, AC-4) | stub | TRZ-210, TRZ-209 |
| SIT-05 | 4 | After SIT-04 | SIT-C1's operations contact gets one message with the vehicle number and the driver's **first name**; the driver's phone is in no customer message, export or portal view | 1A-NOT-010, 1A-PRT-009, 1A-CUS-002 | stub | TRZ-205, TRZ-211 |
| SIT-06 | 5 | Open the job link from SIT-V1's message on a phone with nothing installed; record 12 pcs, 186 kg, two invoice numbers with e-way bills; then repeat on a second job with the radio off and restore it | LR moves to Picked up with actor (vendor link) and time; the LR PDF is generated and stored on the job; the offline capture syncs **once** and shows pending sync to operations until it does | 1A-MOB-025, 1A-IAM-012, 1A-OPS-004, 1A-OPS-005, 1A-LR-015, 1A-LR-007 | live | TRZ-229, TRZ-053 |
| SIT-06N | 5 | (a) Submit without an e-way bill number. (b) Edit the link's id to another job. (c) Open the link after pickup completes | (a) Refused on the phone and on the server. (b) Nothing about the other job, the master or another shipper. (c) A plain expired message, no data | 1A-OPS-005, 1A-MOB-025 (AC-3), 1A-IAM-012 (AC-2, AC-3) | live | TRZ-229 |
| SIT-07 | 6 | Switch "Picked up" on and "Arrived at origin airport" off for SIT-C1; Ops user updates both milestones for the master in one action | All LRs on the master updated, one audit entry per LR; SIT-C1 told about the switched-on milestone only; the switched-off one is not on its timeline | 1A-LR-005, 1A-NOT-019, 1A-NOT-002, 1A-LR-024 | stub | TRZ-227, TRZ-211, TRZ-205 |
| SIT-08 | 7 | Driver taps "Departed for airport" on the job link; on a second LR, Ops user marks it on the desktop; record the airline booking reference on the master | Both LRs In transit to airport with the actor recorded; Airport team gets a WhatsApp alert and an in-app task for each; the reference shows on the master and the pre-alert | 1A-OPS-007, 1A-OPS-008, 1A-MOB-015, 1A-OPS-010 | stub | TRZ-229, TRZ-034, TRZ-211 |
| SIT-09 | 8 | Airport team confirms arrival and the airline weight 196 kg (pickup 186 kg); Ops user books flight `6E-SIT1` and links the open LRs it suggests | Weight difference above 5% flagged for approval and not billed until approved; chargeable weight recalculated on the server; only LRs with the same origin, destination and flight date suggested; `6E-SIT1` carries the LRs of SIT-C1, SIT-C2 and SIT-C3; master totals equal the sum of its LRs | 1A-OPS-009, 1A-LR-008, 1A-LR-010, 1A-MST-001, 1A-MST-003, 1A-MST-006 | live | TRZ-034, TRZ-042, TRZ-055 |
| SIT-09N | 8 | Airport team tries to create a flight; enters weight `abc`; links an LR from a different lane | Flight creation refused by the server; non-numeric weight refused; the other lane's LR is not suggested | 1A-IAM-003, 1A-OPS-009 (AC-1), 1A-MST-006 | live | TRZ-034 |
| SIT-10 | 9 | Enter MAWB `SIT-0000001` on `6E-SIT1`; preview; send with one click; enter the same MAWB again; enter it on another master; move one LR to another flight after sending | Exactly one pre-alert: a master copy to SIT-P1 and one customer copy per customer, canonical names, header weight = sum of LRs; nothing sent before the click; per-recipient delivery status; the repeat produces no second pre-alert; the other master is refused; the flight change produces a pre-alert marked REVISED | 1A-MST-002, 1A-NOT-007, 1A-NOT-008, 1A-NOT-009, 1A-OPS-017 | stub | TRZ-034, TRZ-190, TRZ-231 |
| SIT-11 | 10 | Mark the whole flight departed with one LR still at pickup; mark arrival; assign SIT-V2 to the delivery pickup; record arrival on SIT-P1's behalf | The ready LRs move and the one that cannot is named; ATD and ATA on the master; delivery cost line from SIT-V2's tariff; the audit names the operations user, not the partner | 1A-MST-004, 1A-OPS-011, 1A-CUS-008 | live | TRZ-034 |
| SIT-12 | 11 | SIT-V2's driver records recipient, date and time and a photo of the signed LR on the job link; Ops user marks Delivered; later marks the physical POD received. Second LR: delivered short by one carton | LR Delivered only after the operations action; POD linked and retrievable; POD-pending shows age until the physical POD is received; the short delivery is Delivered with exceptions with remarks and a photo, and operations is alerted | 1A-OPS-012, 1A-OPS-013, 1A-LR-020, 1A-MOB-025 | live | TRZ-188, TRZ-229 |
| SIT-12N | 11 | The driver tries to mark Delivered; a user edits the POD photo after delivery | Both refused by the server | 1A-OPS-012 (AC-4), 1A-LR-013 (AC-4) | live | TRZ-188 |
| SIT-13 | 12 | SIT-C1 and SIT-C3 are per shipment: Delivered creates their drafts; SIT-C2's LR waits for its periodic run (SIT-20). SIT-09's weight difference is approved first. Finance user reviews SIT-C1's draft, adds a handling charge, finalises; SIT-C1's rates are set so this invoice totals ₹25,000. SIT-C3's draft is finalised the same way, with no PO | One draft per billing party per master (SIT-C1 and SIT-C3; none for SIT-C2); totals and GST recalculate; CGST + SGST (MAA issuing GSTIN, Tamil Nadu customer); number in the MAA series, ≤ 16 characters, letters, digits, `/` and `-` only; IRN and signed QR printed; PO ₹30,000 drawn (best fit for a ₹25,000 invoice), which takes it to 83% and sends the 80% follow-up; one message to CargoWise One; invoice emailed to the billing contact | 1A-FIN-001, 1A-FIN-002, 1A-FIN-003, 1A-FIN-004, 1A-FIN-005, 1A-FIN-007, 1A-FIN-040, 1A-FIN-043, 1A-FIN-017, 1A-FIN-023, 1A-NOT-013 | stub | TRZ-036, TRZ-037, TRZ-181, TRZ-070, TRZ-217, TRZ-220, TRZ-212, TRZ-216, TRZ-060 |
| SIT-13N | 12 | Ops user tries to finalise; generation run twice; edit or cancel the issued invoice | Ops refused; one invoice only; an issued invoice cannot be edited or cancelled, the refusal points to a credit note | 1A-FIN-040 (AC-2), 1A-FIN-001 (AC-2), 1A-FIN-011 | stub (the issued invoice needs an IRN) | TRZ-037, TRZ-182 |

### B · The 20 October additions

| Id | Addition | Data and actions | Expected result | Requirements | Runs on | Accepts |
|---|---|---|---|---|---|---|
| SIT-14 | Five WhatsApp steps | Re-run steps 1–4 and 9 and check the message records; inject delivered and read receipts; SIT-C1's contact opts out; try to send with an unapproved template | Each of the five steps produces its message with the approved template; receipts update each dispatch; nothing more goes to the opted-out contact in that category; the unapproved template cannot be selected | 1A-NOT-005, 1A-NOT-015, 1A-NOT-003 | stub | TRZ-206, TRZ-207, TRZ-266, TRZ-267 |
| SIT-15 | Ops inbound queue | From SIT-01N and SIT-04N: correct the missing weight and approve; reject a second item with a reason; enter a vendor reply by hand; release the held unregistered-number message | Approve creates exactly one booking (or fills the pickup), message-sourced and attributed to the Ops user; reject records the reason and creates nothing; held items show who and when | 1A-BKG-003, 1A-NOT-016, 1A-OPS-003 | stub | TRZ-209 |
| SIT-16 | E-invoice failures | Set the GSP stub to reject one invoice, then to unavailable; retry; cancel a fresh IRN within 24 h; try after 24 h | Rejected invoice stays not final with the provider's error and a retry; an outage queues the invoice and alerts finance, never shown as final; **no unexplained gap** in the series; cancellation inside the window recorded; after 24 h only a credit note | 1A-FIN-008, 1A-FIN-040 (AC-3, AC-4), 1A-FIN-013 | stub | TRZ-217, TRZ-182 |
| SIT-17 | CargoWise One push or batch | Finalise an invoice, a credit note and an approved vendor invoice; set the stub to time out and resend; set it to reject; switch to the batch fallback for one period | Each document sent once; resend after a timeout creates no duplicate; a rejection lands on the exceptions report with the reason and can be replayed; no cost line, tariff, provision or accrual is ever sent; the batch file holds each document of the period exactly once with control totals equal to Trizel's; posted flag set only after acceptance | 1A-FIN-023, 1A-FIN-025, 1A-FIN-027, 1A-FIN-037, 1A-FIN-041 | stub | TRZ-212, TRZ-183, TRZ-213 |
| SIT-18 | Branches | An Ops user scoped to `MAA` searches for, opens and exports a `DEL` LR; Business Head filters reports by branch | The MAA user gets nothing from `DEL` by any path; LR, master and invoice each carry their branch; management sees both and filters | 1A-PLT-025 | live | TRZ-222, TRZ-223 |
| SIT-19 | Several GSTINs | Invoice a DEL-branch shipment; issue invoices from MAA and DEL in the same month; try to issue a DEL shipment from the MAA GSTIN; read SIT-C2's (Jharkhand) consolidated invoice from SIT-20, issued from MAA | DEL invoice carries the DEL GSTIN, series and e-invoice credentials; no number clash; issuing from an unmapped GSTIN is refused; SIT-C2's invoice is IGST | 1A-PLT-026, 1A-FIN-005, 1A-FIN-003 | stub | TRZ-224, TRZ-070 |
| SIT-20 | Billing modes | SIT-C2 periodic: its `6E-SIT1` LR (MAA→DEL door to door) plus one MAA→BOM and one MAA→BLR shipment, both airport to airport, across the fortnight, then the bulk run at the cut-off; an airport-to-airport MAA→DEL shipment for SIT-C1. Every airport-to-airport handover is recorded by the Ops user at the destination airport | One consolidated draft for SIT-C2 covering every shipment up to the cut-off, across routes; no LR on two live invoices; the A2A shipment gets a system LR number, no pickup or POD, and its per-shipment draft on the handover | 1A-FIN-042, 1A-FIN-010, 1A-LR-025 | stub | TRZ-216, TRZ-068, TRZ-057 |
| SIT-21 | PO selection and modes | `SIT-C5` (POs ₹20,000 oldest, ₹20,000, ₹60,000; record the balances first): an invoice of ₹15,000, which both ₹20,000 POs cover; then one of ₹50,000; then one of ₹70,000, larger than every balance; SIT-C2 (reference only) | For the ₹15,000 invoice the system proposes the **oldest** ₹20,000 PO (tie on the smallest that covers); finance changes the pick to the other ₹20,000 PO before issue, the change is logged, and that PO goes to 75% with **no** follow-up; the ₹50,000 invoice draws the ₹60,000 PO (best fit: no ₹20,000 balance covers it) and takes it to 83%, which sends the customer, operations and finance a follow-up; the ₹70,000 invoice is larger than every balance (₹20,000, ₹5,000, ₹10,000) and is blocked with no override while bookings continue with a warning; SIT-C2's PO number printed, nothing drawn, never blocked | 1A-FIN-043, 1A-FIN-044, 1A-FIN-017 | stub | TRZ-220 |
| SIT-22 | Accruals | Month-end cut-off with two delivered jobs lacking an approved vendor invoice; enter SIT-A1's invoice above tariff | Accrual report lists both at the tariff by job, vendor and customer; nothing sent to CargoWise One; the above-tariff invoice is held, cannot be released by its maker, released only by the Product Manager; the accrual stays at the tariff while held; the job-level P&L on the finance dashboard shows each accrued job's cost at the tariff | 1A-FIN-021, 1A-VEN-006, 1A-REP-007 | stub ("nothing sent" is checked on the CargoWise One stub) | TRZ-218, TRZ-219, TRZ-226 |
| SIT-23 | Master gross profit | `6E-SIT1` carries LRs of three customers (SIT-C1, SIT-C2 and SIT-C3, linked at SIT-09); then a late cost arrives for one pickup | One master GP and three customer GPs that add up to it, split by chargeable weight; the late cost changes the original job's GP and not the closed month | 1A-GP-005, 1A-GP-003, 1A-GP-001 | live | TRZ-221 |
| SIT-24 | Minimum portal | SIT-C1's Customer user and Customer billing user, SIT-C3's Customer user | Find the shipment by SIT-C1's own invoice number, see its milestone, download LR, MAWB record (no charges) and POD; only the billing user downloads the tax invoice; no booking form, finance view or user administration, on screen or from the API; SIT-C3 asking for SIT-C1's shipment id gets nothing, from the API as well as the screen; SIT-C3's MAWB record for the shared `6E-SIT1` lists none of SIT-C1's or SIT-C2's LRs | 1A-PRT-001, 1A-PRT-002, 1A-PRT-005, 1A-PRT-007, 1A-PRT-009 | live | TRZ-039 |
| SIT-25 | 17 reports | Run each report on the SIT-1 data as an authorised role and as a refused role; export one; schedule the DSR | Each total equals an independent calculation from the source records; "Outstanding" lists issued but unacknowledged invoices, no unpaid balances; export obeys the role and tenant filter; the scheduled report arrives | 1A-REP-001, 1A-REP-003, 1A-REP-009 | live | TRZ-038, TRZ-191, TRZ-067, TRZ-225 |
| SIT-26 | Performance | Load run at 20 client users, then 100 concurrent users across the tenant and `SIT-T2`, on the SIT-1 data scaled to about 1,000 LRs a month | Common screens under 2 s, on-screen reports under 10 s; the 100-user run completes without errors; result recorded | 1A-PLT-023 | live | TRZ-117 |
| SIT-27 | Sign-in and roles | Each seat signs in; Admin and Finance users without the second factor; one seat with two workspaces switches; a SIT-C1 user requests a record id from `SIT-T2` | Each lands on its own home and sees only what its role allows; Admin and Finance cannot finish sign-in without MFA; switching shows only that workspace; the cross-tenant request returns nothing | 1A-IAM-001, 1A-IAM-006, 1A-IAM-016, 1A-PLT-002 | live | TRZ-247, TRZ-235 |

### Go-live criteria covered (1A-OPR-009)

SIT proves each criterion on the synthetic SIT-1 data; the criteria themselves are accepted on real
shipments by the client at UAT (TRZ-118).

| Criterion | Scenarios |
|---|---|
| C1 Digital LR and pickup end to end on real shipments | SIT-01 to SIT-09, SIT-12 |
| C2 Pre-alert generated and sent by WhatsApp and email | SIT-10, SIT-14 |
| C3 Accurate GST invoice (live IRN) | SIT-13, SIT-16, SIT-19, SIT-20, SIT-21 |
| C4 Minimum read-only portal | SIT-24 |
| C5 The 17 reports from live data | SIT-25 |
| C6 Operations confirms readiness | Not provable in SIT: the client's operations team confirms it. SIT's exit (section 8) feeds UAT entry |

## 7 · Entry criteria

SIT 1 starts only when every line is checked and recorded in the run record. E1 and E4 are the
strategy's V6 entry (release deployed, real users provisioned per role, test data recorded; section 4).
E2 and E3 are this task's own; E3 is stricter than V6, which asks only for no open S1 at exit.

| # | Criterion | How it is checked |
|---|---|---|
| E1 | **Test environment up**: `develop` carries the promoted desks and the backend API, migrations applied, smoke check of sign-in and each desk's landing screen passed | Promotion done by the steps in `domestic/docs/PROMOTION.md`; smoke check result in the run record (strategy section 4, "Promote to `develop`") |
| E2 | **TRZ-048 green**: all six go-live journey specs of TRZ-048 pass on `develop` against real sign-in, run in CI, each proven able to fail | Link to the green run and to the red-on-purpose run |
| E3 | **No open S1 or S2 defect** | Register query: `label:defect label:S1,S2 is:open` returns nothing |
| E4 | Real-sign-in seats provisioned for every role in section 5; SIT-1 data loaded through the paths named in section 5, ids recorded. TRZ-045 (master data import) is merged; without it the data set cannot be loaded | Seat list and import records |
| E5 | Stubs deployed for each service in section 4 that is not live, each labelled as a stub in the run record | Stub register filled |
| E6 | Build frozen: one commit SHA for the cycle; only defect fixes go in, each re-verified | SHA in the run record |
| E7 | A scenario whose "Accepts" task has not merged is marked **Blocked** with that reason, not run and not skipped. Three exceptions: TRZ-206, TRZ-217 and TRZ-212 do not block, because a scenario that accepts them runs on its stub (section 4) and is proved by the live re-run (X6). For a task that is not code, such as a Meta approval or a signed-off specification (TRZ-225), "merged" means its "Done when" is met on the register. TRZ-034 counts as merged when the promoted desk carries its screens (CR-42) | Scenario list in the run record |

## 8 · Exit criteria

SIT 1 passes when the strategy's V6 exit and thresholds are met (section 4: every check run with
evidence; 100% of in-scope acceptance criteria executed; 100% of failed checks linked to a defect;
regression pack green; no open S1; every open S2 assigned, with its fix planned before UAT entry) and:

| # | Criterion |
|---|---|
| X1 | 100% of scenarios executed, each with a recorded result and evidence: pass, passed on stub, or fail with its defect. A scenario recorded **Blocked** (E7) has not been executed, so the cycle does not pass while any scenario is blocked; a scenario passed on stub has been executed, and X6 governs its live re-run |
| X2 | 0 open S1; every open S2 assigned, with its fix planned before UAT entry (strategy section 4) |
| X3 | 100% of failures linked to a defect with severity (strategy sections 5 and 6) |
| X4 | Regression pack green, or red only on lines already named red on the base (strategy sections 4 and 7) |
| X5 | Money reconciles: every invoice, GST split, PO balance, GP figure and report total matches an independent calculation from the source records; any unexplained difference is at least S2, and S1 if it reached an issued document, a customer, another tenant or a filing (strategy section 5; test documents count as real) |
| X6 | Scenarios that passed on a stub are listed for live re-run; they do not count toward UAT entry until re-run live |
| X7 | Run record written at `domestic/docs/test-runs/<date>-develop.md` (strategy section 8) and the gate decision recorded by the QA lead |

**Suspension.** SIT stops when an S1 breaks the core journey (steps 1–12), when `develop` is down for
more than half a working day, or when the SIT-1 data is corrupted. It resumes after the fix is verified
and, if needed, the data is reloaded; scenarios run before the suspension are re-run if the fix touched
their area.

## 9 · Order of execution

1. SIT-27 (sign-in and roles) first: nothing else is meaningful without it.
2. Section A in step order on one shipment, then the negatives.
3. Section B, with SIT-20 before SIT-19 (SIT-19 reads SIT-20's consolidated invoice), money last
   (SIT-21, 22, 23), after the invoices of section A, SIT-19 and SIT-20 exist.
   SIT-21 then raises its own invoices on `SIT-C5`.
4. SIT-25 (reports) and SIT-26 (performance) on the completed data set.
5. Live re-runs of stub scenarios as each of TRZ-206, TRZ-217 and TRZ-212 goes live.

## 10 · Open items

1. **14 October minutes.** The 12 steps are rebuilt from the workbook's source references; confirm
   against the minutes.
2. **No build task found** on the register for: the airport pre-arrival alert and truck-departed alert
   as a feature (only templates under TRZ-206 and routing under TRZ-211), the destination transporter
   assignment (1A-OPS-011), and same-lane consolidation suggestions (1A-MST-006). SIT-08, SIT-09 and
   SIT-11 name TRZ-034 meanwhile.
3. **Weight tolerance, PO threshold and billing calendar** values are placeholders until Broekman
   supplies them (1A-LR-010, 1A-FIN-017, 1A-FIN-042).
4. **The role catalogue mapping** from the build's roles to the decided catalogue is not signed
   (GAP-S01); SIT-27 uses the decided names.
5. **Known failures and gaps** at commit `2e53508`, recorded by the rule in
   `domestic/docs/acceptance/ops-admin-import/README.md` (a defect when the system does what a
   requirement forbids; a gap when the requirement is not built yet).
   - Defects: "To pay" still offered on the draft LR and accepted by the server
     (`domestic/packages/ui-harness/src/ops/DraftLrForm.tsx`, `domestic/packages/demo-api/routes/ops.ts`),
     and listed in the portal's booking pick-list (`routes/portal.ts`) (SIT-03; 1A-LR-011); a booking
     for an inactive customer accepted by the server, which checks only that the customer is on the
     tenant's list (`CreateBooking` in `routes/ops.ts`) (SIT-02N; 1A-BKG-004); the bookings inbox
     says "Oldest first" but the server lists newest first (1A-BKG-009; no SIT scenario tests the order,
     checklist OPS-02 step 1 does); the portal server
     still accepts a booking (`POST /portal/bookings`) and serves a finance view with paid,
     outstanding and ageing figures (`GET /portal/finance`), which the minimum read-only portal
     excludes (SIT-24; 1A-PRT-001); overlapping rate slabs or validity windows are accepted at entry
     and refused only when an LR is rated (409), so the SIT-1 rates are checked for overlaps before
     SIT-13 (1A-RAT-001, 1A-RAT-002); costing does not check a vendor's `valid_to`, so the SIT-1
     vendors are kept valid for the whole cycle (1A-VEN-001; the checklists record it as a defect if
     it fails as expected).
   - Gaps: no one-click confirmation before the pre-alert is sent, because entering the MAWB queues
     it at once (SIT-10; 1A-NOT-008); four vendor categories instead of six (1A-VEN-001; settled
     since by migration dom187, TRZ-072, so a destination agent or a terminal/CFS vendor can be
     recorded).
   - Security findings the README lists as still open on `2e53508`, not to be passed: `public.locations`
     writable by any signed-in user (LOC-01, touches SIT-27); a driver can read customer names
     through `customer_relationships` (RD-04); the platform `customer` role holds `vendors.view`
     (VEN-09, touches SIT-24).
6. **Workbook conflicts** the scenarios avoid rather than settle: an optional GPS stamp versus "no GPS
   capture" (GAP-C31), and environments the client says exist versus none running the domestic module
   (GAP-C29).
7. **The strategy's other non-functional checks.** The strategy runs its non-functional checks at V6
   (section 2). This plan covers performance (SIT-26) and security (SIT-18, SIT-24, SIT-27); the
   restore drill, accessibility spot checks, the data review (8-year retention, hosting in Mumbai) and
   field-device certification have no SIT scenario. Decide whether they join cycle 1 or are recorded
   separately against V6.

## 11 · Changes to this plan

| Version | Date | Change |
|---|---|---|
| 1.0 | 30 October 2026 | First version (TRZ-255) |
