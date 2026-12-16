# OPS-03 · Take a booking · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-034
**Desk:** promoted operations desk → Take a booking (harness nav label "Take a booking"). Harness equivalent: `domestic/packages/ui-harness/src/ops/NewBooking.tsx`
**Server:** `POST /ops/commands` `CreateBooking` (writes `bookings`, `booking_customer_refs`, event `BOOKING_CREATED`); `GET /ops/reference` (the customer pick-list: active customers only, `customer_status='active'`; airports).
**Requirements (workbook v0.3):** 1A-BKG-001, 1A-BKG-004, 1A-LR-007, 1A-PLT-019, 1A-IAM-003, 1A-IAM-010
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-prealert-booking/README.md` (§2; `08-take-a-booking-filled.png`, `09-booking-in-the-inbox.png`, `10-server-refuses-part-without-quantity.png`) and `rows-behind-the-claims.txt` §3 and §5 rows 08–10
**Seats:**
- `priya/ops` (operations seat): takes bookings.
- `ravi/pickup` (driver seat): may not.
- `coastal/portal` (customer seat, Latha Narayanan · Coastal Polymers): may not; customers book through the portal.
- `other_ops/control` (operations seat on another tenant): may not book against this tenant's customers.
Seat mapping to the client's role catalogue is not confirmed (GAP-S01); record the real-sign-in seat used.
**Data:** from `domestic/scripts/seed-demo.sql`: customer Bharat Forge Components (active), airports from the location list. You need one customer whose `customer_status` is not `active` for N4. The seed has none (no `seed-demo*.sql` file sets `customer_status`, and the column defaults to `active`), so ask the test lead before changing one.

## Before you start
- Signed in with real sign-in as the equivalent of `priya/ops`; note the commit SHA of `develop`.
- Clean-room seed loaded; record the database name. A read-only SQL session on the same database. Note `select count(*) from public.bookings` before you start.
- The harness is not running.
- This file runs first in the suggested order (OPS-03, OPS-02, OPS-04, OPS-06, OPS-07, OPS-01, OPS-05). The bookings it creates are used by OPS-02 step 7 and OPS-04 step 9.
- Use a pickup date in the future; the evidence used `2026-08-24`.
- Some negatives must reach the server past the form's own checks. Send those through the API (or the browser's developer tools) with the seat's own token; the form refusing first is a courtesy, not the test.
- `POST /ops/commands` answers HTTP 200 with `{"result":"REJECTED","reason":"…"}` when it refuses.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Open Take a booking as `priya/ops` | One column, in the order a call goes: Who is calling (Customer, Service mode, Payment, Their PO number), What is moving (Pieces, Declared weight, Commodity, Pickup date), Route (From, To), Consignor, Consignee, Their references (invoice, E-Way Bill, part numbers, quantities), Notes. The customer list holds active customers only | 1A-BKG-001 | `2026-08-23-prealert-booking/08-take-a-booking-filled.png` | ☐ Pass ☐ Fail |
| 2 | Fill it as in the evidence: Bharat Forge Components, Door to door, To be billed, PO `PO-2026-0043`, 4 pieces, 120 kg, a pickup date, a route, consignor and consignee names; references: invoice `INV-4471`, E-Way Bill `881234567899`, part numbers `PN-441, PN-442`, quantities `12, 6` | Every field accepts the value; nothing is sent yet | 1A-BKG-001, 1A-LR-007 | `08-take-a-booking-filled.png` | ☐ Pass ☐ Fail |
| 3 | Press "Record this booking" | Banner "Booking recorded for Bharat Forge Components. It is in the inbox, waiting to become an LR." and the inbox opens with the row badged "Taken by ops". Rows: `bookings` one new row, `source='ops'`, `mode='air_d2d'`, `payment_mode='to_be_billed'`, `pieces=4`, `declared_weight_kg=120.00`, `po_number='PO-2026-0043'`, `status='requested'`; `booking_customer_refs` `INV-4471` · `881234567899` · `{PN-441,PN-442}` · `{12,6}`; `domain_events` `BOOKING_CREATED` with payload `source='ops'` and `actor_user_id` = the signed-in user | 1A-BKG-001, 1A-LR-007 | `09-booking-in-the-inbox.png`; rows-behind-the-claims.txt §5 row 09 | ☐ Pass ☐ Fail |
| 4 | Take a second booking with only the three fields the server insists on: customer, consignor name, consignee name (mode defaults to `air_a2a` when left out, `routes/ops.ts` `CreateBooking`). Leave pieces, weight and dimensions blank | Accepted: a caller rarely knows the weight, and the operator is not forced to invent one. Row: a new `bookings` row with `pieces` and `declared_weight_kg` null. Keep it: OPS-02 step 7 declines it, OPS-04 step 9 may convert another like it | 1A-BKG-001, 1A-BKG-004 | code: `NewBooking.tsx` header; `routes/ops.ts` `CreateBooking` | ☐ Pass ☐ Fail |
| 5 | Press "Record this booking" with the consignor name empty. Then send the same booking through the API with `consignor_name` blank | On screen: an inline message beside the field, "The consignor (who hands over the cargo) needs a name"; no request is sent and the typed values stay on the form. Through the API the **server** refuses with the same sentence: "The consignor (who hands over the cargo) needs a name." No `bookings` row | 1A-BKG-004, 1A-PLT-019 | code: `NewBooking.tsx` `FormSchema`; `routes/ops.ts` `CreateBooking` | ☐ Pass ☐ Fail |
| 6 | Read the hint under "Their references" | "A part number without its quantity is refused by the server, because the two are read as pairs downstream. Give both or neither." | 1A-LR-007 | `08-take-a-booking-filled.png`; `NewBooking.tsx` | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | Business rule: `priya/ops` records a booking with part numbers `PN-441, PN-442` and quantities `12` only (or none) | The **server** refuses with the route's own sentence, not the form's: "Each part number needs its quantity (they pair up, one for one)." No `bookings` row is created (count unchanged) | 1A-LR-007, 1A-BKG-004 | `10-server-refuses-part-without-quantity.png`; rows-behind-the-claims.txt §5 row 10 | ☐ Pass ☐ Fail |
| N2 | Business rule: send `CreateBooking` through the API with `pieces: 0`, then with `declared_weight_kg: 0` (the form refuses both before sending) | Refused: "Pieces must be a positive count." and "Declared weight must be a positive number of kilograms." No row | 1A-BKG-004 | code: `routes/ops.ts` `CreateBooking` | ☐ Pass ☐ Fail |
| N3 | `ravi/pickup` (driver) and `coastal/portal` (customer) each send `CreateBooking` with a valid payload. Repeat once with `"persona":"operations"` in the body | Refused: "Your role (driver) cannot perform CreateBooking. This was decided by the server, not the screen." and "Your role (customer) cannot perform CreateBooking. …" in every case, because the role is the session's. No row | 1A-IAM-003, 1A-IAM-010 | code: `routes/ops.ts` `OPS_ALLOWED` | ☐ Pass ☐ Fail |
| N4 | Business rule: `priya/ops` sends `CreateBooking` through the API with the id of a customer whose `customer_status` is not `active` | Per 1A-BKG-004 the server refuses. **Read before running:** at the time of writing the handler checks only that the customer belongs to this tenant ("Pick the customer: the one on this booking is not in your customer list."), not that it is active; only the pick-list hides inactive customers. If the booking is accepted, fail the step and raise a defect | 1A-BKG-004 | code: `routes/ops.ts` `CreateBooking` customer lookup; `referenceData` (`customer_status='active'`) | ☐ Pass ☐ Fail |
| N5 | `priya/ops` sends `CreateBooking` with the id of a customer that belongs to the other tenant | Refused: "Pick the customer: the one on this booking is not in your customer list." No row. Isolation: never below S2 | 1A-IAM-003 | code: `routes/ops.ts` `CreateBooking` (`lsp_account_id = $2`) | ☐ Pass ☐ Fail |

## Checked against TRZ-034
| TRZ-034 acceptance | How this checklist covers it |
|---|---|
| Lives in the ops desk navigation under the ops seat | Step 1: "Take a booking" is in the operations seat's navigation (TRZ-034 scope "take a booking") |
| Works against the handlers with real sign-in | Steps 3–4 and N1–N5 go through `POST /ops/commands` `CreateBooking` under the real-sign-in session |
| Browser evidence naming the rows behind it | Step 3 and N1 name the `bookings`, `booking_customer_refs` and `domain_events` rows; the Recording section asks for them |
| Harness equivalent unused | "Before you start": the harness is not running |

CR-42 (28 Oct 2026): acceptance is on the promoted desk. Where TRZ-034 says "apps/web navigation", read "the promoted ops desk". The harness evidence reproduced is unchanged.

## Not covered, or open
- **Inactive customer (N4):** the server does not check customer status; still true on `2e53508` (`CreateBooking` looks the customer up by id and tenant only). Expected to fail until fixed.
- **Payment "To pay" is offered** on this form and accepted by the server (still true on `2e53508`; `CreateBooking` does not check `payment_mode` beyond the database enum). 1A-LR-011 says To Pay must not be offered in Phase 1 (checked on the LR in OPS-04). Record the contradiction; the booking's payment mode is copied onto the LR.
- **`source` is taken from the request.** `CreateBooking` stores `source='portal'` if the body says so, so an operations seat can label a booking as coming from the portal. Not a permission breach, but provenance is client-asserted; record as an observation.
- **A lapsed session loses the typed form** (end-to-end walkthrough F2, `2026-08-24-end-to-end-walkthrough/findings.md`). The harness now says "Your session expired. Sign in again." but the typed booking is gone. Check how the promoted desk with real sign-in behaves when a session lapses mid-form; if the typed data is lost silently, raise it.
- E-Way Bill and PO formats are not validated by the server; nothing in the evidence defines a format.
- Seat mapping (GAP-S01).

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching cost or margin visibility, isolation or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
