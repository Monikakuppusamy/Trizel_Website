# OPS-02 · Bookings inbox · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-034
**Desk:** promoted operations desk → Bookings (harness nav label "Bookings", with the waiting count). Harness equivalent: `domestic/packages/ui-harness/src/ops/BookingInbox.tsx`
**Server:** `GET /ops/bookings`, `GET /ops/bookings/:id` (booking plus `booking_customer_refs`, and the LR it became), `POST /ops/commands` `DeclineBooking`. "Convert to LR" opens the draft LR form, which sends `CreateDraftLR` (OPS-04). The nav count is `kpis.bookings_waiting` from `GET /ops/board`.
**Requirements (workbook v0.3):** 1A-BKG-009, 1A-BKG-005, 1A-BKG-001, 1A-PLT-019, 1A-IAM-003, 1A-IAM-010
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-22-ops-desktop/index.md` (§02 `ops-02-booking-inbox.png`, §03 `ops-03-draft-lr-prepopulated.png`, §05 inbox count 3 → 2); `domestic/docs/evidence/2026-08-23-prealert-booking/README.md` (§2, `09-booking-in-the-inbox.png`)
**Seats:**
- `priya/ops` (operations seat): reads the inbox, converts and declines.
- `ravi/pickup` (driver seat): no booking command.
- `anita/airport` (airport seat): no booking command.
- `other_ops/control` (operations seat on another tenant): sees none of this tenant's bookings.
Seat mapping to the client's role catalogue is not confirmed (GAP-S01); record the real-sign-in seat used.
**Data:** from `domestic/scripts/seed-demo.sql`: requested bookings `PT-PO-2026-031` (portal, MAA→CCU, 3 pcs / 96 kg, E-Way Bill `841234567003`), `BRK-PO-2026-014` (portal, MAA→DEL, 8 pcs / 210 kg), `ST-PO-0092` (Southern Textiles, taken by ops, MAA→BOM, 15 pcs / 380 kg). Plus the phone booking taken in OPS-03 (Bharat Forge Components, `PO-2026-0043`).

## Before you start
- Signed in with real sign-in as the equivalent of `priya/ops`; note the commit SHA of `develop`.
- Clean-room seed loaded; record the database name. A read-only SQL session on the same database.
- The harness is not running.
- Run OPS-03 first, so the phone booking exists. Step 7 declines that booking, never a seeded one, so other files keep their fixtures. Step 6 is the same act as OPS-04 steps 1–5; run it once and tick both.
- Later seeds may add requested bookings. Compare the list with `select po_number, status, source from public.bookings where status = 'requested'` at run time; the three named above must be among them.
- `POST /ops/commands` answers HTTP 200 with `{"result":"REJECTED","reason":"…"}` when it refuses.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Open Bookings as `priya/ops` | Heading "N requests are waiting to become an LR. Oldest first." The "Waiting" table lists every requested booking in the order the heading promises, oldest `requested_at` first: by the seed's times `PT-PO-2026-031` (6 h), `BRK-PO-2026-014` (3 h), `ST-PO-0092` (30 min). Rows: `bookings` for those PO numbers, all `status='requested'`. **Read before running:** on `2e53508` the server sorts `order by b.requested_at desc` (`routes/ops.ts` `bookingList`) and the inbox does not re-sort, so the list comes out newest first. The evidence screenshot shows exactly that (`ST-PO-0092` at the top, `PT-PO-2026-031` last), although index.md §02 describes it as oldest first. If the list is newest first, fail the step and raise a defect: the screen states an order it does not apply | 1A-BKG-009 | `2026-08-22-ops-desktop/ops-02-booking-inbox.png`; index.md §02 | ☐ Pass ☐ Fail |
| 2 | Read one row end to end (`ST-PO-0092`) | Customer "Southern Textiles", consignor to consignee, a text badge "Taken by ops" (portal rows read "From the portal"), route `MAA → BOM`, mode in words ("Door to door"), 15 pcs · 380 kg, commodity, pickup date, PO `ST-PO-0092`, how long it has waited. No status is shown by colour alone | 1A-BKG-009, 1A-BKG-001 | `ops-02-booking-inbox.png` | ☐ Pass ☐ Fail |
| 3 | Read the references on `PT-PO-2026-031` | "E-Way Bill 841234567003" in the cargo cell; rows with part numbers show "· N part numbers". Rows: `booking_customer_refs` for that booking | 1A-BKG-001 | `ops-02-booking-inbox.png`; index.md §02 ("references come from `booking_customer_refs`") | ☐ Pass ☐ Fail |
| 4 | Compare the Bookings nav count with the inbox and the Control tower KPI "Bookings to convert" | All three equal the number of `requested` bookings | 1A-BKG-009 | index.md §05 (nav count) | ☐ Pass ☐ Fail |
| 5 | Find the booking taken by phone in OPS-03 | It is in the inbox with the badge "Taken by ops", Bharat Forge Components, `PO-2026-0043`, 4 pcs · 120 kg. Row: `bookings.source='ops'`, `status='requested'` | 1A-BKG-009, 1A-BKG-001 | `2026-08-23-prealert-booking/09-booking-in-the-inbox.png`; rows-behind-the-claims.txt §5 row 09 | ☐ Pass ☐ Fail |
| 6 | Press "Convert to LR" on `ST-PO-0092` and create the LR (OPS-04 steps 1–4) | The form opens pre-filled (OPS-04). After the LR is created, the waiting count drops by one (3 → 2 in the evidence) and `ST-PO-0092` moves to "Already handled" reading "Became BLIS/MAA/26/……" (the number allocated at run time), which opens the LR. Rows: `bookings.status='converted'`, `converted_at` set; `BOOKING_CONVERTED` event | 1A-BKG-005, 1A-BKG-009 | `ops-03-draft-lr-prepopulated.png`; index.md §05 | ☐ Pass ☐ Fail |
| 7 | Press "Decline" on the OPS-03 phone booking. Try the confirm button with the reason empty, then type "No capacity on tomorrow's flight" and press "Decline this booking" | With the reason empty the button is disabled (courtesy only; see N3 for the server rule). After confirming, the row moves to "Already handled" with a "Declined" badge and the reason beside it. Rows: `bookings.status='declined'`, `decline_reason` = the typed text; one `domain_events` row `BOOKING_DECLINED`, payload `reason`, `actor_user_id` = the signed-in user | 1A-BKG-005 | code: `BookingInbox.tsx` decline block; `routes/ops.ts` `DeclineBooking` (no screenshot in the evidence) | ☐ Pass ☐ Fail |
| 8 | Watch the inbox while it loads, and after any refusal (N3) | "Loading…" while fetching; when nothing waits, "The inbox is clear." and "Nothing is waiting to be turned into an LR."; a refusal appears as a red alert carrying the server's own sentence | 1A-PLT-019 | code: `BookingInbox.tsx` | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup` (driver) sends `DeclineBooking` for a requested booking (screen or API) | The **server** refuses: "Your role (driver) cannot perform DeclineBooking. This was decided by the server, not the screen." Booking still `requested`; no event | 1A-IAM-003, 1A-IAM-010 | code: `routes/ops.ts` `OPS_ALLOWED` | ☐ Pass ☐ Fail |
| N2 | `anita/airport` (airport) presses "Convert to LR" on `BRK-PO-2026-014` and submits | Refused: "Your role (airport) cannot perform CreateDraftLR. This was decided by the server, not the screen." Booking still `requested`; `lr_number_sequences` unchanged (numbering: never below S2) | 1A-IAM-003 | code: `routes/ops.ts` `OPS_ALLOWED` | ☐ Pass ☐ Fail |
| N3 | Business rule: `priya/ops` sends `DeclineBooking` with `reason: ""` through the API (the screen will not send it) | Refused: "Give the reason for declining — the customer will be told." Booking unchanged | 1A-BKG-005 | code: `routes/ops.ts` `DeclineBooking` | ☐ Pass ☐ Fail |
| N4 | Business rule: `priya/ops` sends `DeclineBooking` for `ST-PO-0092` after step 6 | Refused: "Only a requested booking can be declined; this one is converted." | 1A-BKG-005 | code: `routes/ops.ts` `DeclineBooking` | ☐ Pass ☐ Fail |
| N5 | `other_ops/control` (another tenant) opens Bookings, then calls `GET /ops/bookings/<id of ST-PO-0092>` | The inbox shows none of this tenant's bookings; the direct read answers 404 `not_found`. Isolation: never below S2 | 1A-IAM-003 | code: `routes/ops.ts` `bookingList` (`b.account_id = $1`, RLS) | ☐ Pass ☐ Fail |

## Checked against TRZ-034
| TRZ-034 acceptance | How this checklist covers it |
|---|---|
| Lives in the ops desk navigation under the ops seat | Steps 1 and 4: Bookings sits in the operations seat's navigation with its waiting count |
| Works against the handlers with real sign-in | Steps 6–7 and N1–N5 go through `GET /ops/bookings` and `POST /ops/commands` under the real-sign-in session |
| Browser evidence naming the rows behind it | Each step names its `bookings`, `booking_customer_refs` and `domain_events` rows; the Recording section asks for them |
| Harness equivalent unused | "Before you start": the harness is not running |

CR-42 (28 Oct 2026): acceptance is on the promoted desk. Where TRZ-034 says "apps/web navigation", read "the promoted ops desk". The harness evidence reproduced is unchanged.

## Not covered, or open
- **The inbox order contradicts its heading (step 1).** "Oldest first" is printed, newest first is served. Expected to fail until the sort or the wording changes; record as a defect against 1A-BKG-009.
- **1A-BKG-009 is only partly built.** The workbook asks for a queue with filters by number, customer, status, dates and route, and a booking detail screen (header, status, customer, route, shipment summary, actions, documents, timeline, link to the LR). On `2e53508` the inbox is one list split into "Waiting" and "Already handled", with no filter or search, and no screen opens a single booking (`GET /ops/bookings/:id` exists but nothing in `ui-harness/src` calls it). Record the filters and the detail screen as a gap.
- **Accepting a booking is converting it.** There is no separate "accepted" state; 1A-BKG-005's accept half is met by step 6.
- **The decline actor is recorded but not shown.** The "Already handled" row shows the reason, not who declined. The actor is only in `domain_events.actor_user_id`. If 1A-BKG-005 needs it on screen, record as a gap.
- Decline is not in any harness screenshot; step 7 is traced to code only.
- The customer being told of a decline (`BOOKING_DECLINED` outbox row) is not checked here; delivery is the notification engine's.
- Reads have no persona gate; RLS alone decides whether a driver or airport seat can open the inbox. Which seats may open it at all is not decided.
- Seat mapping (GAP-S01); no supervisor demo seat.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching cost or margin visibility, isolation or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
