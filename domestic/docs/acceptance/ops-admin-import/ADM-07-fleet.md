# ADM-07 · Fleet (drivers and vehicles) · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-035
**Desk:** promoted administration desk → Fleet. Harness equivalent: `domestic/packages/ui-harness/src/admin/Fleet.tsx`
**Server:** `domestic/packages/demo-api/routes/flt.ts` · `GET /flt/fleet` needs `reference_data.view` or `reference_data.manage` · `POST /flt/drivers`, `/flt/drivers/update`, `/flt/drivers/active`, `/flt/vehicles`, `/flt/vehicles/update`, `/flt/vehicles/active` need `reference_data.manage` · `POST /flt/drivers/login` and `/flt/drivers/login/remove` need `reference_data.manage` **and** `members.manage` or `roles.manage`. Underneath: the gate inside the dom094 functions and dom093's restrictive policies on `drivers` and `vehicles` (three layers).
**Requirements (workbook v0.3):** 1A-OPS-001 (deferred P2 in Phase 1), 1A-IAM-002, 1A-IAM-003
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-fleet/README.md` · `01-fleet-as-management.png` … `08-driver-cannot-reach-fleet.png` · `deliberate-breaks.txt` · `deliberate-breaks-api.txt`; `domestic/migrations/tests/flt_fleet_management.test.sql`; `packages/domain/tests/fltFleet.integration.test.ts`
**Seats:** (demo seat → equivalent real-sign-in seat; role mapping unconfirmed, GAP-S01)
- `deepa/board` (`lsp_management`): `reference_data.manage` and `members.manage`; reads, writes, links logins.
- `priya/ops` (`lsp_operations_manager`): `reference_data.view` only; reads.
- `raghav/ledger` (`lsp_accounts`): refused every fleet write.
- `ravi/pickup` (`lsp_driver`): refused the screen.
- `selvam/haul` (`lsp_driver`): the driver whose record and handset start unlinked; the fixture this checklist owns.
**Data:** from `domestic/scripts/seed-demo.sql` and `scripts/seed-demo-flt.sql`: drivers `Murugan T`, `Ravi K` (13 lorry receipts), `Selvam R`; seat `Bala Subramanian` (`lsp_driver`, no driver row); vehicles `TN 09 BX 4412` (12 LRs), `TN 09 CF 7781` (1 LR), `TN 09 CZ 7781`, `TN 11 AK 2290` (0 each in the evidence; OPS-04 assigns `TN 09 CZ 7781` to an LR, so after the OPS checklists it reads 1). New driver: `Karthik V`, `+919840012359`, licence `TN-38-2021-0071204`.

## Before you start
- Record the `develop` commit SHA as deployed (prepared against `2e53508`).
- Record driver and vehicle counts and `select count(*) from public.trz_fleet_identity_drift(<account>)` (evidence: 3 drivers, 4 vehicles, drift 3).
- Phase 1 note: own-fleet assignment (1A-OPS-001) is deferred to P2, and **all drivers are treated as vendor drivers**. These steps accept that the fleet master can be maintained without an engineer; they do not accept own-fleet operation.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Sign in as `deepa/board`; open Fleet → Drivers | Each driver row carries its `drivers` row, its platform seat and its handset identity. Banner from `trz_fleet_identity_drift` lists **Bala Subramanian** (seated driver, no driver record), **Ravi K** (two phone numbers: `+91-90000-00001` vs `+919840012345`) and **Selvam Rajendran**. No delete button; rows end *"has history · cannot be erased"* or *"never worked · deletable"* | 1A-OPS-001, 1A-IAM-002 | `2026-08-23-fleet/01-fleet-as-management.png` | ☐ Pass ☐ Fail |
| 2 | Add driver `Karthik V`, `+919840012359`, licence `TN-38-2021-0071204`, no login | Row added. Behind it: `Karthik V \| +919840012359 \| active=true \| user_id=null` | 1A-OPS-001 | `2026-08-23-fleet/02-driver-added.png` | ☐ Pass ☐ Fail |
| 3 | **Edit** Karthik V (change the licence number); Save | *"Karthik V updated."*; the row and `public.drivers` show the new value | 1A-OPS-001 | `POST /flt/drivers/update` (no screenshot) | ☐ Pass ☐ Fail |
| 4 | Open **Give app login** | Candidates are exactly the seats whose role projects to the driver persona: `Bala Subramanian`, `Ravi K`, `Selvam Rajendran`. Ravi K's **Link** is disabled and reads *"yes · Ravi K"*. Behind it: `trz_fleet_candidate_logins` count = count of `lsp_driver` memberships (3) | 1A-IAM-002 | `2026-08-23-fleet/03-link-candidates.png` | ☐ Pass ☐ Fail |
| 5 | Link `Selvam Rajendran` to the `Selvam R` record | One act: `drivers.user_id` set; `field_personas` for `selvam` = `persona=driver · phone=+919840012358 · active=true`; drift **3 → 2**; the *"signs in on …"* line is gone for Selvam (still present for Ravi K) | 1A-IAM-002 | `2026-08-23-fleet/04-linked-one-transaction.png` | ☐ Pass ☐ Fail |
| 6 | Take `Selvam R` out of service | Row reads **OUT OF SERVICE** and **APP RETIRED**. Rows: `drivers.is_active=false`, `field_personas.active=false`, membership **untouched** (`lsp_driver`). Active-driver count drops by one (the query the assignment picker runs), so he is no longer offered; button now *Return to service* | 1A-OPS-001, 1A-IAM-002 | `2026-08-23-fleet/05-out-of-service.png` | ☐ Pass ☐ Fail |
| 7 | Return `Selvam R` to service | Both surfaces active again; he is offered in the picker | 1A-OPS-001 | `2026-08-23-fleet/05-out-of-service.png` (reverse) | ☐ Pass ☐ Fail |
| 8 | Open Fleet → Vehicles | `TN 09 BX 4412` 12 lorry receipts · cannot be erased; `TN 09 CF 7781` 1 · cannot be erased; `TN 09 CZ 7781` 1 · cannot be erased after OPS-04 (0 · deletable in the evidence); `TN 11 AK 2290` 0 · deletable; compare each count at run time with `select v.vehicle_number, (select count(*) from public.house_records h where h.vehicle_id = v.id) + (select count(*) from public.transport_legs t where t.vehicle_id = v.id) from public.vehicles v where v.account_id = <tenant account id>`, the same count the screen reads through `trz_fleet_vehicles` (dom094); each *On the road* / *Off the road* | 1A-OPS-001 | `2026-08-23-fleet/06-vehicles.png` | ☐ Pass ☐ Fail |
| 9 | Add vehicle typed `tn 10 ab 1234` | Stored and shown as `TN 10 AB 1234` (registrations upper-cased) | 1A-OPS-001 | `2026-08-23-fleet/06-vehicles.png` (rule) | ☐ Pass ☐ Fail |
| 10 | **Edit a vehicle** (TRZ-035): change the type of `TN 11 AK 2290`, then its registration to a new unused number | Each save succeeds; list and `public.vehicles` show the new values; the registration is stored upper-case | 1A-OPS-001 | **No harness evidence** — `POST /flt/vehicles/update` exists, but the harness screen has no vehicle edit control | ☐ Pass ☐ Fail |
| 11 | Take `TN 11 AK 2290` off the road, then back on | *Off the road* then *On the road*; `vehicles.is_active` follows. (Whether the assignment picker then hides the vehicle is not shown in the evidence; see open items) | 1A-OPS-001 | `2026-08-23-fleet/06-vehicles.png` | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup`: hover Fleet, then call `GET /flt/fleet` and `POST /flt/drivers` | Tab greyed; the **server** answers 403: *"You need one of reference_data.view, reference_data.manage on this account to read the fleet."* A direct table insert as this seat fails with `42501 … policy "drivers_fleet_write_gate"` | 1A-IAM-003 | `2026-08-23-fleet/08-driver-cannot-reach-fleet.png` | ☐ Pass ☐ Fail |
| N2 | `priya/ops`: open Fleet, then call `POST /flt/drivers` and `POST /flt/vehicles/update` | Page reads *"READ ONLY · YOUR ROLE DOES NOT HOLD REFERENCE_DATA.MANAGE"*, with no Edit, no Take out of service, no Give app login, no add form. Server: 403 *"You need one of reference_data.manage on this account to add a driver."* / *"…to change a vehicle's details."* | 1A-IAM-003 | `2026-08-23-fleet/07-ops-desk-read-only.png`; pgTAP `OPS-01` in `domestic/migrations/tests/flt_fleet_management.test.sql` | ☐ Pass ☐ Fail |
| N3 | `raghav/ledger` calls `POST /flt/drivers` | 403 with the same sentence: invoicing is not fleet administration | 1A-IAM-003 | ACC-01 in `flt_fleet_management.test.sql` | ☐ Pass ☐ Fail |
| N4 | `deepa/board` links Ravi K's login to a second driver record (for example Karthik V) | Refused, 409: one login is one driver record (`drivers_account_user_uq`) | 1A-IAM-002 | `2026-08-23-fleet/03-link-candidates.png`; IDN-05 | ☐ Pass ☐ Fail |
| N5 | Erase `Ravi K` (there is no delete on the screen; a direct delete as a manage seat) | Refused with the sentence *"A driver who has worked cannot be erased. 'Ravi K' is on 13 lorry receipt(s) …"* and the hint to deactivate | 1A-OPS-001 | `2026-08-23-fleet/05-out-of-service.png` (README); ERA-01 | ☐ Pass ☐ Fail |
| N6 | `deepa/board` adds a vehicle `TN 09 BX 4412` (already present) | Refused, 409: `(account_id, vehicle_number)` is unique; no second lorry | 1A-OPS-001 | `2026-08-23-fleet/06-vehicles.png` (rule) | ☐ Pass ☐ Fail |

## Checked against TRZ-035
| TRZ-035 acceptance | How this checklist covers it |
|---|---|
| Available to management and ops seats per the permission matrix | Steps 1–11 as management; the ops desk reads the fleet and is refused writes (N2), which is what dom061 gives it (`reference_data.view` only) |
| Served by the backend API | Every read and write goes through `/flt/*`; N1–N3 are made against the API |
| Vehicle edit works | Step 10. **No harness evidence exists for it**: the route and the client helper `updateVehicle` exist, but `Fleet.tsx` never calls it. The promoted desk must add the control |

CR-42: these steps run on the promoted desk with real sign-in, served by the backend API; the harness evidence they reproduce is unchanged.

## Not covered, or open
- **Vehicle edit has no harness evidence** (step 10). TRZ-035 must build the control and its evidence; until then step 10 is expected to fail on a desk that only ports the harness. Still true on `2e53508`: `Fleet.tsx` still never imports `updateVehicle`.
- **1A-OPS-001 is deferred to P2**: in Phase 1 all drivers are treated as vendor drivers; own driver and vehicle assignment is not accepted here.
- **The ops desk cannot create a driver** (dom061 gives it `reference_data.view` only). A founder decision the build states; `PERM-07` fails the day it changes. Confirm against the client catalogue (GAP-S01).
- **Bala Subramanian** remains a seated driver with no driver record and **Ravi K** keeps two phone numbers; this checklist does not repair them (other lanes own those rows).
- **Seating a person** (creating the login or membership) is on People (ADM-02), not here.
- **An off-road vehicle cannot be assigned** (1A-OPS-001): the evidence proves this for drivers (the `/ops/pickers` active count) but not for vehicles. Check in the operations checklist.
- A driver can still read `public.drivers` (the handset needs it); only the write verbs are narrowed.
- **Checked on `2e53508`:** `routes/flt.ts`, `Fleet.tsx`, dom093/dom094 and `flt_fleet_management.test.sql` are unchanged since the draft; dom129 only revokes TRUNCATE on `drivers` and `vehicles`. dom119 now grants `trz_personas_for_role`, which the candidate list (step 4) depends on, in a migration rather than through the grant bridge.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching isolation, cost visibility, tax identity or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
