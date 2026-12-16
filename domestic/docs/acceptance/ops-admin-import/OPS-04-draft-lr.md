# OPS-04 · Draft LR form (Convert to LR, New LR) · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-034
**Desk:** promoted operations desk → Bookings → "Convert to LR" on a booking, or → New LR for a walk-in (harness nav label "New LR"). Harness equivalent: `domestic/packages/ui-harness/src/ops/DraftLrForm.tsx`
**Server:** `POST /ops/commands` `CreateDraftLR` (numbers the LR through `public.next_lr_number` with the tenant's `lr.number_format`, copies the booking's references, marks the booking converted, auto-rates), then `AssignDriver` when a driver and vehicle are chosen (one submit, two commands, each idempotent on `operation_id`). `GET /ops/reference` supplies customers, drivers, vehicles, airports and the number format.
**Requirements (workbook v0.3):** 1A-BKG-006, 1A-LR-001, 1A-LR-002, 1A-LR-003, 1A-LR-007, 1A-LR-009, 1A-LR-011, 1A-NOT-010, 1A-PLT-019, 1A-IAM-003, 1A-IAM-010
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-22-ops-desktop/index.md` (§03 `ops-03-draft-lr-prepopulated.png`, §04 `ops-04-draft-lr-filled.png`, §05 `ops-05-lr-detail-timeline.png`); `domestic/docs/evidence/2026-08-24-end-to-end-walkthrough/findings.md` (F3, F5)
**Seats:**
- `priya/ops` (operations seat): creates draft LRs and assigns drivers.
- `anita/airport` (airport seat): may not create an LR.
- `ravi/pickup` (driver seat): may not create an LR or assign a driver.
Seat mapping to the client's role catalogue is not confirmed (GAP-S01); record the real-sign-in seat used.
**Data:** from `domestic/scripts/seed-demo.sql` (with `seed-demo-ops.sql`): booking `ST-PO-0092` (Southern Textiles), driver Murugan T, vehicle TN 09 CZ 7781 (Tempo), tenant `lr.number_format` = `BLIS/{branch}/{yy}/{seq6}`. The MAA counter is set to 1003 by `seed-demo-ops.sql` and then advanced to 1024 by `seed-demo-rpt.sql` (which `seed-demo.sql` includes), so on the full seed the first LR from the desk is `BLIS/MAA/26/001025`, as in the money evidence. The phone booking from OPS-03 step 4.

## Before you start
- Signed in with real sign-in as the equivalent of `priya/ops`; note the commit SHA of `develop`.
- Clean-room seed loaded; record the database name. A read-only SQL session on the same database. Note `select last_seq from public.lr_number_sequences where account_id = <tenant account id> and branch_code='MAA'` before you start.
- The harness is not running.
- Suggested order: OPS-03, OPS-02, OPS-04, OPS-06, OPS-07, OPS-01, OPS-05. Steps 1–5 here are the same act as OPS-02 step 6; tick both.
- LR numbers are allocated at run time. The 22 August evidence produced `BLIS/MAA/26/001004` from a counter at 1003, before the reporting seed existed; on the full seed today the counter starts at 1024. On your run expect the next number after the `last_seq` you noted, not either evidence number.
- `POST /ops/commands` answers HTTP 200 with `{"result":"REJECTED","reason":"…"}` when it refuses.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | In Bookings press "Convert to LR" on `ST-PO-0092`. Type nothing | Title "Convert to LR", "Everything Southern Textiles told us is already filled in." Already filled: billing customer Southern Textiles; Door to door; To be billed; `MAA · Chennai` → `BOM · Mumbai`; pickup date; consignor Southern Textiles, Tiruppur, 641604; consignee Western Garments Hub, Bhiwandi Thane, 421302; 15 pieces; 380 kg; Knitted garments; invoice `ST/26/1188`; E-Way Bill `831234567002`; part numbers `KG-TEE-M, KG-TEE-L` with quantities `600, 400`. Each equals the `bookings` and `booking_customer_refs` rows for that PO | 1A-BKG-006, 1A-LR-001, 1A-LR-007 | `ops-03-draft-lr-prepopulated.png`; index.md §03 | ☐ Pass ☐ Fail |
| 2 | Read the LR number field | "Will be `BLIS/MAA/26/……`" with the label "Numbering assumed · ASM-10". The pattern is `tenant_config.lr.number_format` for this tenant, with the branch taken from the origin airport | 1A-LR-002 | `ops-03-draft-lr-prepopulated.png`; index.md §03 | ☐ Pass ☐ Fail |
| 3 | Open the Payment list | Per 1A-LR-011 only modes allowed in Phase 1 are offered; **To Pay must not be offered.** At the time of writing the harness offers "To pay" (see N5 and "Not covered") | 1A-LR-011 | code: `DraftLrForm.tsx` payment select | ☐ Pass ☐ Fail |
| 4 | Add a package line 15 pcs / 120 × 80 × 60 cm / Pallet; choose driver Murugan T and vehicle TN 09 CZ 7781 · Tempo | The submit button changes from "Create the LR" to "Create LR and assign the driver" once both driver and vehicle are chosen | 1A-LR-003, 1A-LR-009 | `ops-04-draft-lr-filled.png`; index.md §04 | ☐ Pass ☐ Fail |
| 5 | Press "Create LR and assign the driver" | One click gives the next MAA number (`BLIS/MAA/26/001004` in the evidence), status **Assigned**; banner "… created and assigned. The customer has been told the vehicle number." and the LR detail opens. Rows: `house_records` `lr_number`, `status='assigned'`, `mode='air_d2d'`, `payment_mode='to_be_billed'`, `billing_customer` Southern Textiles, driver Murugan T, vehicle TN 09 CZ 7781, `booking_id` set. `lr_number_sequences (MAA, 26)` moved by exactly one from the value noted before you started (1003 → 1004 in the evidence) | 1A-LR-001, 1A-LR-002, 1A-LR-003 | `ops-05-lr-detail-timeline.png`; index.md §05 | ☐ Pass ☐ Fail |
| 6 | Check the booking | `bookings` `ST-PO-0092` → `status='converted'`, `converted_at` set; the Bookings nav count dropped by one. Nothing was re-keyed | 1A-BKG-006 | index.md §05 ("The booking closed out") | ☐ Pass ☐ Fail |
| 7 | Check references and packages on the new LR | `lr_customer_refs` = `ST/26/1188` · `831234567002` · `{KG-TEE-M,KG-TEE-L}` · `{600,400}` (copied 1:1). `lr_packages` = 15 · 120.00 · 80.00 · 60.00 · Pallet, the dimensions the volumetric weight is computed from | 1A-LR-007, 1A-LR-009, 1A-BKG-006 | index.md §05 | ☐ Pass ☐ Fail |
| 8 | Check the events | Four `domain_events` rows, each with an `outbox` row: `LR_CREATED` and `BOOKING_CONVERTED` carry the `operation_id` of the `CreateDraftLR` command as `correlation_id`; `LR_ASSIGNED` and `VEHICLE_NUMBER_NOTIFICATION` carry the `operation_id` of the `AssignDriver` command. Two commands, so two correlation ids (the screen mints one `operation_id` per command in `ui-harness/src/ops/api.ts`; `routes/ops.ts` `emit` uses it). index.md §05 says "one correlation_id"; the code does not produce that, so check for two. `LR_ASSIGNED.payload` holds `driver_id`, `driver_name`, `driver_phone`, `vehicle_id`, `vehicle_number`, `vehicle_type`, `planned_pickup_at`, `customer_name`; `VEHICLE_NUMBER_NOTIFICATION.payload.reason = "assignment"` | 1A-BKG-006, 1A-LR-003, 1A-NOT-010 | index.md §05; code: `routes/ops.ts` `AssignDriver` | ☐ Pass ☐ Fail |
| 9 | Take another minimal phone booking as in OPS-03 step 4 (no weight, no dimensions) and convert it. Pick the origin airport (the LR number needs its branch), leave the package dimensions blank and press "Create the LR" | Accepted: the LR is created as a draft and no `lr_packages` row is written. The form's own default state does not block submission | 1A-BKG-006, 1A-LR-009 | `2026-08-24-end-to-end-walkthrough/findings.md` F3 (fixed `bdd3043`) | ☐ Pass ☐ Fail |
| 10 | Open New LR from the navigation, fill a walk-in LR (billing customer, origin airport, consignor, consignee) and create it | Title "New LR", "A shipment that was not booked through the portal." The LR is created with `booking_id` null and next MAA number; its detail reads "Walk-in, no booking" | 1A-LR-001, 1A-LR-002 | findings.md F5; `routes/ops.ts` `CreateDraftLR` | ☐ Pass ☐ Fail |
| 11 | Press create with a required field empty (for example origin airport). Then send `CreateDraftLR` through the API without `origin_location_id` | On screen a message appears beside the field ("Pick the origin airport"); nothing is sent and nothing typed is lost. Through the API the **server** refuses: "Pick the origin airport: the LR number takes its branch code from it (ASM-10)." No LR, no number consumed | 1A-LR-001, 1A-PLT-019 | code: `DraftLrForm.tsx` `FormSchema`; `routes/ops.ts` `CreateDraftLR`; findings.md F3 (open half) | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `anita/airport` (airport) converts `BRK-PO-2026-014` and submits | The **server** refuses: "Your role (airport) cannot perform CreateDraftLR. This was decided by the server, not the screen." Booking still `requested`; `lr_number_sequences` unchanged; no number consumed (numbering: never below S2) | 1A-IAM-003 | code: `routes/ops.ts` `OPS_ALLOWED` | ☐ Pass ☐ Fail |
| N2 | `ravi/pickup` (driver) sends `AssignDriver` for the draft LR from step 9, once plain and once with `"persona":"operations"` in the body | Refused both times: "Your role (driver) cannot perform AssignDriver. This was decided by the server, not the screen." LR still `draft` | 1A-IAM-003, 1A-IAM-010 | code: `routes/ops.ts` `OPS_ALLOWED` | ☐ Pass ☐ Fail |
| N3 | Business rule: `priya/ops` converts `ST-PO-0092` again (second tab still open, or the API with a new `operation_id`) | Refused: "This booking was already converted into BLIS/MAA/26/……" (the number from step 5). No second LR; counter unchanged | 1A-BKG-006, 1A-LR-002 | code: `routes/ops.ts` `CreateDraftLR` | ☐ Pass ☐ Fail |
| N4 | Business rule: replay the step-5 `CreateDraftLR` request with the **same** `operation_id` | The original result comes back marked `replayed: true`; no new LR, no new number, no new event | 1A-LR-002 | code: `routes/ops.ts` mount (`processed_operations`) | ☐ Pass ☐ Fail |
| N5 | Business rule: send `CreateDraftLR` through the API with `payment_mode: "to_pay"` | Per 1A-LR-011 the server refuses To Pay in Phase 1. **Read before running:** at the time of writing the handler accepts `to_pay` ("Payment mode must be prepaid, to be billed, or to pay."). If the LR is created, fail the step and raise a defect | 1A-LR-011 | code: `routes/ops.ts` `CreateDraftLR` payment check | ☐ Pass ☐ Fail |
| N6 | Business rule: send `CreateDraftLR` with a package line carrying pieces and only two dimensions (the form drops such rows before sending) | Refused: "Each package line needs pieces and all three dimensions, all positive." No LR, no number consumed | 1A-LR-009 | code: `routes/ops.ts` `CreateDraftLR` package check | ☐ Pass ☐ Fail |

## Checked against TRZ-034
| TRZ-034 acceptance | How this checklist covers it |
|---|---|
| Lives in the ops desk navigation under the ops seat | Steps 1 and 10: reached from Bookings ("Convert to LR") and from New LR in the operations seat's navigation |
| Works against the handlers with real sign-in | Steps 5, 9, 10 and N1–N6 go through `CreateDraftLR` and `AssignDriver` under the real-sign-in session |
| Browser evidence naming the rows behind it | Steps 5–8 name `house_records`, `lr_number_sequences`, `bookings`, `lr_customer_refs`, `lr_packages`, `domain_events` and `outbox` |
| Harness equivalent unused | "Before you start": the harness is not running |

CR-42 (28 Oct 2026): acceptance is on the promoted desk. Where TRZ-034 says "apps/web navigation", read "the promoted ops desk". The harness evidence reproduced is unchanged.

## Not covered, or open
- **To Pay (1A-LR-011):** still true on `2e53508`: the harness form offers "To pay", the server accepts it (`CreateDraftLR` allows `prepaid`, `to_be_billed`, `to_pay`), and the seed itself carries LRs with `payment_mode='to_pay'` (`seed-demo-ops.sql`, for example `BLIS/MAA/26/000974`). This contradicts the workbook. Steps 3 and N5 are expected to fail until it is resolved; record the outcome either way.
- **The volumetric weight is not shown on this form.** The form stores the dimensions (step 7); the volumetric and chargeable weights are computed when a weight is captured, from the tenant's divisor (`domestic/docs/evidence/2026-08-22-divisor-config-and-pickup-timestamp.md`). Showing a volumetric figure at draft time is not built.
- **ASM-10 numbering is assumed.** The format stays assumed until Broekman supplies real BLIS samples (AT-OPS-016). Per-tenant convention is seeded (the other tenant has `OTH/{branch}/{yy}/{seq6}`) but no evidence shows an LR raised on it.
- **The vehicle-number notice is emitted, not sent.** Delivery to the customer is the notification engine's. The `VEHICLE_NUMBER_NOTIFICATION` payload carries `driver_phone` as well as the driver's name; 1A-NOT-010 (and 1A-PRT-009) say the driver's phone never reaches the customer. Whether the rendered customer message leaves it out is not checked here; check it where the notification engine is accepted. Since #450 the renderer (`renderVehicleAssignment`) prints the driver's first name only and no phone, and `notifications.test.ts` fails if a phone number reaches the notice.
- **The evidence's "one correlation_id" (index.md §05) does not match the code.** One submit sends two commands with two `operation_id`s; step 8 expects two correlation ids. Not a defect in the screen; the evidence sentence is inaccurate.
- **A lapsed session loses the typed form** (findings.md F2). Check the promoted desk with real sign-in.
- The findings say the F3 fix made the package list start empty; the code at the time of writing still starts with one row whose dimensions are optional and is dropped if incomplete. Behaviour for the tester is the same (step 9).
- Seat mapping (GAP-S01).

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching cost or margin visibility, isolation or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
