# OPS-06 · Master shipment list · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-034
**Desk:** promoted operations desk → Master shipments (harness nav label "Master shipments"). Harness equivalent: `domestic/packages/ui-harness/src/ops/MasterShipments.tsx`
**Server:** `GET /ops/masters` (one row per flight with LR count, pieces, weight, pre-alert reference and dispatch count, and a server-computed `mawb_state`: `none`, `assigned`, `sent`, `orphaned`); `POST /ops/commands` `CreateMasterShipment` ("Book a flight"; takes no MAWB, and migration 090 refuses a master created with one). `public.trz_mawb_without_event` lists any MAWB that no `MAWB_ASSIGNED` event explains.
**Requirements (workbook v0.3):** 1A-MST-001, 1A-MST-008, 1A-MST-002, 1A-IAM-003, 1A-IAM-010
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-master-shipments/README.md` (`01-master-shipment-list.png`, `06-book-a-flight-no-mawb-field.png`, §07 for the airport seat's split, "Measured before the change"); `domestic/docs/evidence/2026-08-23-prealert-booking/README.md` (outbox run behind `02-mawb-assigned-prealert-triggered.png`)
**Seats:**
- `priya/ops` (operations seat, `lsp_operations_manager`): reads the list and books flights.
- `anita/airport` (airport seat, `lsp_airport_staff`): assigns a MAWB (OPS-07) but may not book a flight.
- `ravi/pickup` (driver seat): may not book a flight.
- `other_ops/control` (operations seat on another tenant): sees none of this tenant's flights.
Seat mapping to the client's role catalogue is not confirmed (GAP-S01); record the real-sign-in seat used.
**Data:** from `domestic/scripts/seed-demo.sql` (seeded MAWBs go through `public.trz_seed_assign_mawb`, so each has its `MAWB_ASSIGNED` event): `6E-332` `098-44556677`, `6E-336` `098-44556600`, `AI-717` `098-30011122`, `AI-406` `098-77001122`, `6E-7234` `312-55667788`; no MAWB on `AI-101`, `AI-505`; `AI-202` (state varies between evidence runs, see "Not covered"). `6E-901`, the empty flight in the evidence, is **not** in any seed file; it was booked during the evidence run. Step 7 books this run's equivalent, and OPS-07 uses it.

## Before you start
- Signed in with real sign-in as the equivalent of `priya/ops`; note the commit SHA of `develop`.
- Clean-room seed loaded; record the database name. A read-only SQL session on the same database.
- The harness is not running.
- Suggested order: OPS-03, OPS-02, OPS-04, OPS-06, OPS-07, OPS-01, OPS-05. Run every step except 5 before OPS-07 assigns MAWBs (step 5 runs inside OPS-07), or expect `AI-505` and the flight booked in step 7 under "MAWB assigned".
- Pre-alert references (`PA/26/……`) are allocated at run time; compare with `pre_alerts` on your database, using the evidence table as the pattern.
- `POST /ops/commands` answers HTTP 200 with `{"result":"REJECTED","reason":"…"}` when it refuses.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Open Master shipments as `priya/ops` | Heading "N flights. M are still waiting for a MAWB, and no pre-alert goes out until it arrives." Two tables, "Waiting for a MAWB" first (the flights with an act outstanding), then "MAWB assigned". A "Book a flight" button | 1A-MST-008 | `2026-08-23-master-shipments/01-master-shipment-list.png`; README §01 | ☐ Pass ☐ Fail |
| 2 | Read every row's MAWB, LR count, pieces, weight and pre-alert | Each row equals the SQL behind it. In the evidence: `6E-332` · `098-44556677` · 9 LRs · `PA/26/000001` · 4 recipients; `6E-336` · `098-44556600` · 4 · `PA/26/000002` · 3; `AI-717` · `098-30011122` · 1 · `PA/26/000003` · 1; `AI-406` · `098-77001122` · 2 · `PA/26/000004` · 1; `6E-7234` · `312-55667788` · 1 · `PA/26/000005` · 2; `AI-101` · no MAWB · 9; `AI-505` · no MAWB · 4; `6E-901` · no MAWB · 0 (booked during that run, not seeded; absent until step 7 books its equivalent). Rows: `master_shipments`, `count(house_records)` per master, `pre_alerts.reference`, `count(notification_dispatches)` | 1A-MST-001, 1A-MST-008 | `01-master-shipment-list.png`; README §01 table | ☐ Pass ☐ Fail |
| 3 | Read the state badge and pre-alert cell on a flight without a MAWB and on one with | Without: "No MAWB yet" and "Waiting on the MAWB". With: "MAWB on" (generated, not yet dispatched) or "Pre-alert sent" (`pre_alerts.status='sent'`), plus the reference and the recipient count. Every badge carries its meaning in words, not colour alone | 1A-MST-008 | `01-master-shipment-list.png`; code: `MasterShipments.tsx` `MAWB_STATE` | ☐ Pass ☐ Fail |
| 4 | Check that every MAWB on the list is explained | No row reads "MAWB with no record" and no red banner about such flights appears. `select * from public.trz_mawb_without_event` returns no rows; for each flight with a MAWB, `count(*) from domain_events where entity_type='master_shipment' and event_type='MAWB_ASSIGNED'` = 1 | 1A-MST-008, 1A-MST-002 | README "Measured before the change" (4 orphans before, 0 after) and §01 | ☐ Pass ☐ Fail |
| 5 | **Run inside OPS-07** (README run order): return to this list after OPS-07 step 2 (MAWB assigned, dispatcher not yet run) and again after OPS-07 step 3 (dispatcher run) | After step 2: `AI-505` sits under "MAWB assigned" with the badge "MAWB on" and no pre-alert reference yet (the `pre_alerts` row is written by the dispatcher). After step 3: the badge reads "Pre-alert sent" (`pre_alerts.status='sent'`), with its new `PA/26/……` reference, and the recipient count equals its `notification_dispatches` rows | 1A-MST-008 | `2026-08-23-prealert-booking/02-mawb-assigned-prealert-triggered.png` and rows-behind-the-claims.txt §5 row 04 (outbox run) | ☐ Pass ☐ Fail |
| 6 | Press "Book a flight" and read the form | Fields: "Flight number", "Airline" (from the carrier list), "Service", "From", "To", "Scheduled departure", "Scheduled arrival". **No MAWB field**, and the form says why: "There is deliberately no MAWB field on this form: assigning one is what generates the pre-alert, so it is its own act with its own record, on the flight's own page." | 1A-MST-002 | `06-book-a-flight-no-mawb-field.png`; README §06 | ☐ Pass ☐ Fail |
| 7 | Book a new flight with an unused flight number (for example `6E-9101`), a carrier, `MAA` → `BOM`, an ETD and a later ETA | The flight appears under "Waiting for a MAWB" with 0 LRs and "No MAWB yet". Rows: one `master_shipments` row with `mawb_number` null; one `MASTER_SHIPMENT_CREATED` event with the flight number, carrier and times; actor = the signed-in user | 1A-MST-001, 1A-MST-002 | `06-book-a-flight-no-mawb-field.png`; code: `routes/ops.ts` `CreateMasterShipment` | ☐ Pass ☐ Fail |
| 8 | Press "Open" on any row | The master shipment detail opens (OPS-07) | 1A-MST-008 | `01-master-shipment-list.png` | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `anita/airport` (airport) opens Master shipments and books a flight | The **server** refuses: "Your role (airport) cannot perform CreateMasterShipment. This was decided by the server, not the screen." The airport hand reaches `AssignMAWB`, not `CreateMasterShipment`. No row | 1A-IAM-003 | README §07 (the split, recorded in `public.trz_write_paths`); code: `routes/ops.ts` `OPS_ALLOWED` | ☐ Pass ☐ Fail |
| N2 | `ravi/pickup` (driver) sends `CreateMasterShipment`, once plain and once with `"persona":"operations"` in the body | Refused both times: "Your role (driver) cannot perform CreateMasterShipment. …" No row | 1A-IAM-003, 1A-IAM-010 | code: `routes/ops.ts` `OPS_ALLOWED` | ☐ Pass ☐ Fail |
| N3 | Business rule: `priya/ops` sends `CreateMasterShipment` through the API with `mawb_number: "098-99999998"` in the payload | The flight is created **without** a MAWB (`mawb_number` null, no `MAWB_ASSIGNED`). A master cannot be created carrying a MAWB (migration 090 refuses the insert) | 1A-MST-002 | README §06 (the integration suite sends exactly this payload) | ☐ Pass ☐ Fail |
| N4 | Business rule: book `AI-505` again; book a flight whose ETA is before its ETD | Refused: "AI-505 is already on the board. Open it rather than creating a second one." and "The arrival is before the departure. Check the two times." No row | 1A-MST-001 | code: `routes/ops.ts` `CreateMasterShipment` | ☐ Pass ☐ Fail |
| N5 | `other_ops/control` (another tenant) opens Master shipments, then calls `GET /ops/masters/<6E-332 id>` | The list shows none of this tenant's flights; the direct read answers 404. Isolation: never below S2 | 1A-IAM-003 | code: `routes/ops.ts` `masterList` (`ms.account_id = $1`, RLS); README "What is closed" (ISO assertions) | ☐ Pass ☐ Fail |

## Checked against TRZ-034
| TRZ-034 acceptance | How this checklist covers it |
|---|---|
| Lives in the ops desk navigation under the ops seat | Step 1: "Master shipments" is in the operations seat's navigation |
| Works against the handlers with real sign-in | Steps 2–7 and N1–N5 go through `GET /ops/masters` and `POST /ops/commands` under the real-sign-in session |
| Browser evidence naming the rows behind it | Steps 2, 4 and 7 name `master_shipments`, `house_records`, `pre_alerts`, `notification_dispatches` and `domain_events`; the Recording section asks for them |
| Harness equivalent unused | "Before you start": the harness is not running |

CR-42 (28 Oct 2026): acceptance is on the promoted desk. Where TRZ-034 says "apps/web navigation", read "the promoted ops desk". The harness evidence reproduced is unchanged.

## Not covered, or open
- **Finding a flight by MAWB is not built in the harness** (still true on `2e53508`). The requirement is 1A-MST-008 ("a list by MAWB, airline, route and status"), with 1A-LR-019 for finding an LR by its MAWB; 1A-MST-001 does not ask for search. The list has no search or filter box; it is split only by MAWB state. If the promoted desk adds search, check that typing `098-44556677` finds `6E-332` and nothing else; otherwise record a gap against 1A-MST-008.
- **The "orphaned" state cannot be produced** since migrations 089–090, so the red "MAWB with no record" badge cannot be shown without breaking the database on purpose. It is rendered by design; step 4 checks its absence.
- **`6E-901` is not seeded.** The 23 Aug list and OPS-07's evidence use an empty flight `6E-901` that was booked during that run; no `seed-demo*.sql` file creates it. Step 7's flight stands in for it.
- **Fixture drift between evidence folders.** `AI-202` has 2 LRs in the 22 Aug board evidence, 3 LRs with MAWB `098-10020001` in the 23 Aug list, and 4 LRs with no MAWB in the pre-alert evidence (later assigned `098-90010001`, `PA/26/000008`). `AI-101` carries `098-12345678` (`PA/26/000006`) in the pre-alert evidence, assigned at run time by the mobile suite (`packages/demo-api/demoApi.integration.test.ts`, per the MAWB register in `seed-demo.sql`); the seed itself leaves `AI-101` without a MAWB. Use the SQL at run time; do not fail a step on `AI-202` or `AI-101` counts alone.
- A failed or partly failed dispatch has no distinct state on the list; only `none`, `assigned`, `sent`, `orphaned`.
- Reads have no persona gate; RLS alone decides whether a driver can open the list.
- Seat mapping (GAP-S01); no supervisor demo seat.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching cost or margin visibility, isolation or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
