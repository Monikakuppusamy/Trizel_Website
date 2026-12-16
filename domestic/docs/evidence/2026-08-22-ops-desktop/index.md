# Ops desktop walkthrough · 22 Aug 2026

The four WEB-01 screens driven in a real browser (Playwright, 1440×1000) against
`packages/demo-api` on port 8790, over a clean-room database (`ops_browser`: 493 platform
migrations + SVaaN 000-010, 020-022, 030-032, 050-051 + `scripts/seed-demo.sql`, which includes
`seed-demo-ops.sql` and `seed-demo-svc.sql`). Everything below went through the desktop as
**Priya N**, an `operations` persona resolved server-side from `field_personas`, on an
authenticated session with RLS in force. Nothing was inserted by hand after sign-in. Times are
IST in Postgres, UTC in the server log.

Assumptions in force: ASM-01 (one LR per consignor/consignee pair), ASM-02 (one LR rides one
master shipment), ASM-10 (`BLIS/{branch}/{yy}/{seq6}`, read from `tenant_config`). Events are
published through `packages/domain/src/events.ts` against `docs/event-contracts.md`.

---

## 01 · `ops-01-control-tower.png` · the board on arrival

**Proves:** the control tower renders today's flights with the LRs riding each one, the KPI strip,
and a "Needs a decision" rail computed from tenant configuration rather than numbers in the screen.

| On screen | In Postgres |
|---|---|
| 5 flight rows, `AI-505` 4 LRs / 25 pcs / 448 kg | `select ms.flight_number, count(h.id), sum(h.declared_pieces) …` → `6E-332 5/36`, `6E-336 4/14`, `AI-101 5/45`, `AI-202 2/16`, `AI-505 4/25` |
| KPI "Flights today 3" | 3 masters with `coalesce(atd, etd)::date = current_date` |
| Exception "000970 · airline weight differs from CFS weight · Airline 120 kg vs CFS 100 kg (20.0% apart, threshold 5%)" | `house_records` 000970: `airport_weight=100.00`, `airline_confirmed_weight=120.00`, `chargeable_weight=120.00` |
| Exception "000973 … 150 kg vs 120 kg (25.0% apart)" | 000973: `airport_weight=120.00`, `airline_confirmed_weight=150.00` |
| Exception "000977 · POD still not in hand · Delivered 72 h ago … threshold 48 h" (critical) | 000977: `status=delivered`, `delivered_at=2026-08-19 22:18:40`, `pod_received_at` **null** |
| Footer "Thresholds: weight difference over 5% · POD over 48 h · booking waiting over 4 h" | `tenant_config`: `ops.exceptions.weight_variance_pct=5`, `pod_pending_hours=48`, `booking_waiting_hours=4` |
| "Up to date · checked HH:MM", no refresh button anywhere | the shell polls `/changes`; `GET /ops/board` returns `head_seq` as the cursor |

The three exception rules are `GET /ops/board`, and each threshold is read per tenant through
`ConfigService`. The suite proves they move: setting `weight_variance_pct` to 50 removes both
weight exceptions and restores them at 5 (`opsDesktop.integration.test.ts`, "the exception
thresholds are the tenant's configuration").

## 02 · `ops-02-booking-inbox.png` · requests waiting to become LRs

**Proves:** the booking payload of proposal row P1 survives the round trip and is legible to an
operator: service mode, route, pieces, weight, pickup date, PO number, E-Way Bill, and how long
the customer has waited.

Three requested bookings, oldest first: `PT-PO-2026-031` (portal, MAA→CCU, 3 pcs / 96 kg, E-Way
Bill `841234567003`), `BRK-PO-2026-014` (portal, MAA→DEL, 8 pcs / 210 kg), `ST-PO-0092` (taken by
ops, MAA→BOM, 15 pcs / 380 kg). `select po_number, status, source from public.bookings` returns the
same three, all `requested`. Columns come from migration 030; the references come from
`booking_customer_refs`.

## 03 · `ops-03-draft-lr-prepopulated.png` · Convert to LR, before anything is typed

**Proves:** booking → LR pre-population, the half of go-live criterion 1 `docs/15` row 1 records as
"NOT built". Clicking **Convert to LR** on `ST-PO-0092` opens the desktop LR form already carrying
what the customer told us — nothing here was typed.

Billing customer *Southern Textiles*, mode *Door to door*, payment *To be billed*, route
`MAA · Chennai` → `BOM · Mumbai`, pickup date `2026-08-23`, consignor *Southern Textiles, Tiruppur,
641604*, consignee *Western Garments Hub, Bhiwandi Thane, 421302*, 15 pieces, 380 kg, *Knitted
garments*, customer invoice `ST/26/1188`, E-Way Bill `831234567002`, part numbers `KG-TEE-M,
KG-TEE-L` with quantities `600, 400`. Every one matches the `bookings` and `booking_customer_refs`
rows for that PO.

The LR number field shows **"Will be `BLIS/MAA/26/……`"** with the label **"Numbering assumed ·
ASM-10"**: the format is `tenant_config` key `lr.number_format`, not a constant, and the screen says
so out loud (docs/14's rule).

## 04 · `ops-04-draft-lr-filled.png` · what the operator actually adds

**Proves:** the sections the booking cannot supply. Package line 15 pcs / 120 × 80 × 60 cm /
*Pallet* (the dimensions the volumetric weight is computed from), driver **Murugan T**, vehicle
**TN 09 CZ 7781 · Tempo**. The submit button changes to "Create LR and assign the driver" once both
are chosen; left blank it reads "Create the LR" and the LR stays a draft.

## 05 · `ops-05-lr-detail-timeline.png` · the LR that came out, and its timeline

**Proves:** `CreateDraftLR` + `AssignDriver` from one submit, ASM-10 numbering, and the audit spine.

One click produced **`BLIS/MAA/26/001004`**, status **Assigned**:

```
lr_number        | BLIS/MAA/26/001004      driver   | Murugan T
status           | assigned                vehicle  | TN 09 CZ 7781
lr_date          | 2026-08-22              mode     | air_d2d
pickup_date      | 2026-08-23              payment  | to_be_billed
billing_customer | Southern Textiles       from_booking | t
```

- **The number** continued the per-branch counter: `lr_number_sequences (MAA, 26)` moved 1003 → 1004,
  formatted by `public.next_lr_number` with the tenant's `BLIS/{branch}/{yy}/{seq6}`.
- **The booking closed out**: `bookings` `ST-PO-0092` → `status=converted`, `converted_at` set. The
  inbox count in the nav dropped from 3 to 2.
- **References copied 1:1**, not retyped: `lr_customer_refs` = `ST/26/1188` · `831234567002` ·
  `{KG-TEE-M,KG-TEE-L}` · `{600,400}`.
- **Packages stored**: `lr_packages` = `15 | 120.00 | 80.00 | 60.00 | Pallet`.
- **Four events, one correlation_id** (the command's `operation_id`), each with an unprocessed
  `outbox` row for SVC's processor to pick up:
  `81 lr LR_CREATED` · `82 booking BOOKING_CONVERTED` · `83 lr LR_ASSIGNED` ·
  `84 lr VEHICLE_NUMBER_NOTIFICATION`.
- **The vehicle-number notification carries what SVC renders from** (`docs/event-contracts.md`):
  `LR_ASSIGNED.payload` holds `driver_id`, `driver_name`, `driver_phone`, `vehicle_id`,
  `vehicle_number`, `vehicle_type`, `planned_pickup_at`, `customer_name`;
  `VEHICLE_NUMBER_NOTIFICATION.payload.reason = "assignment"`.
- **The timeline reads back in the operator's language**: "LR created · from a booking", "Driver
  assigned · Murugan T, vehicle TN 09 CZ 7781", "Vehicle number sent to the customer · TN 09 CZ 7781
  to Southern Textiles", each stamped `Desk` and attributed to *Priya N* (resolved from
  `domain_events.actor_user_id`, which is `auth.uid()` — the screen never asserts who it is).

## 06 · `ops-06-flight-departed.png` · one click moves a flight

**Proves:** `DepartAirport` at flight level, and that LRs which are not ready are named rather than
silently skipped.

**"Mark the whole flight departed (3)"** on `AI-505` returned:
*"3 LRs are away on AI-505. BLIS/MAA/26/000972 is still picked up."*

Server-side afterwards:

```
BLIS/MAA/26/000970 | departed      master_shipments AI-505 atd = 2026-08-22 22:24:51
BLIS/MAA/26/000972 | picked_up     (untouched: it never reached the airport)
BLIS/MAA/26/000973 | departed
BLIS/MAA/26/000980 | departed
```

**One** event, at the flight grain the contract requires:

```
85 | master_shipment | FLIGHT_DEPARTED
   payload: flight_number AI-505 · atd 2026-08-22T16:54:51.246Z
            lrs [000970, 000973, 000980] · house_record_ids (3)
            skipped [{lr_number: BLIS/MAA/26/000972, status: "picked up"}]
```

`select count(*) from domain_events where event_type='FLIGHT_DEPARTED' and entity_type='lr'` → **0**.
Departure is a fact about the flight, recorded once, naming the houses that went.

## 07 · `ops-07-lr-detail-flight-events.png` · the flight's event on the LR's timeline

**Proves:** the grain change costs the operator nothing. `BLIS/MAA/26/000970` is **Departed**, its
timeline shows **"Departed · AI-505 · Desk · Priya N"**, and the only next action offered is
"Mark arrived".

That entry is `domain_events` row **85**, stored against the *master shipment*, not the LR. The
detail query returns an LR's own events plus the master events for the flight it rides, filtered by
`house_record_ids`, so an LR only shows the flight movements it was actually part of:

```
85 | master_shipment | FLIGHT_DEPARTED | web
95 | lr              | LR_CREATED      | system
```

The cargo panel shows the four weights this LR carries — declared 118, at pickup 119, at the airport
100, airline confirmed 120, chargeable **120** — which is the 20% variance that put it in the
decisions rail in screenshot 01.

---

## What this proves · and what it does not

**Proves:** the ops half of go-live criterion 1 exists and works on the real schema — a booking
becomes a numbered, pre-populated LR; a driver and vehicle are assigned and the customer's
vehicle-number notice is emitted with everything the notification engine needs; LRs are linked to
flights and moved through departed → arrived → out for delivery → closed; and the board surfaces the
exceptions an operator must act on, from thresholds that live in tenant configuration. Every write
went through a command with `operation_id` idempotency, every transition through
`lrStateMachine.ts`, every event through the shared publisher.

**Does not prove:** anything about charges, costs, GST or invoices (no tables yet — go-live
criterion 3, the FIN lane); notifications actually being *sent* (SVC's adapters are not wired to a
provider in this build — the outbox rows are unprocessed here); Supabase Auth (the demo API issues
its own tokens, T-1602); or the numbering format itself, which stays ASM-10 until Broekman supplies
real BLIS samples (`AT-OPS-016`).

**Noticed, not fixed:** "today" on the board is `coalesce(atd, etd)::date = current_date` in the
server's own calendar. A flight whose ETD is a few hours after midnight drops off "today" while the
shift is still working it. It needs an operational-day rule (and a timezone) from Broekman, not a
code change guessed here.
