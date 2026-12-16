# Field-app walkthroughs on the real schema · 22 Aug 2026

Three field modules driven end-to-end from the iOS app (iPhone 17 Pro simulator, Expo dev client,
bundle `in.svaan.trizel.field`) against `packages/demo-api` on the clean-room database
(`trizel_cleanroom_184835` · 493 platform migrations + 010 domestic migrations + `scripts/seed-demo.sql`).
Every write went through the authenticated session and RLS; nothing was inserted by hand after sign-in.
Times are UTC in the server log and IST (+05:30) in Postgres.

Assumptions in force: ASM-01..10 (`docs/14-demo-assumptions.md`). This is a demo build; the
Broekman answers to Q-04..Q-12 can change any of the rules below by configuration.

## 1 · Driver pickup · persona `ravi` (pickup)

| step | device | server log | Postgres |
|---|---|---|---|
| Confirm pickup, 12 pieces / 340 kg | queued → drained on Sync | `ACCEPT ConfirmPickup … -> seq=20` | `house_records.status = picked_up`, `gross_weight_actual = 340` |
| Pull after drain | card shows server state | `GET /changes` cursor advance | `domain_events` row 20 `PICKUP_COMPLETED`, `source = mobile` |

## 2 · Airport · persona `anita` (airport)

| step | server log | server-side effect |
|---|---|---|
| ConfirmAirportArrival | `ACCEPT ConfirmAirportArrival … -> seq=22` | status `at_airport`, `airport_weight` stored |
| ConfirmAirlineWeight | `ACCEPT ConfirmAirlineWeight … -> seq=23` | `chargeable_weight = 97` recomputed server-side (ASM-03: airline > airport > driver, vs volumetric / 6000); the app only displays the value it pulls back |
| AssignMAWB | `ACCEPT AssignMAWB … -> seq=24` | MAWB written at `master_shipments`; **4 × `PRE_ALERT_GENERATED`** emitted by the server for the houses under that master (`docs/pre-alert-template.md`) |

## 3 · Delivery · persona `suresh` (delivery) · `BLIS/MAA/26/000991` (TO PAY, MAWB 098-44556677)

| step | server log | Postgres after pull |
|---|---|---|
| Confirm delivery, recipient "Dr Meera Iyer" | `2026-08-22T13:44:47Z ACCEPT ConfirmDelivery cd5ff0f9 0df648d0 -> seq=29` | `status = delivered`, `recipient_name = DR MEERA IYER`, `delivered_at 19:14:35 IST`; event 29 `DELIVERY_COMPLETED` actor = suresh's user id (`dcb73c4f…`, resolved server-side from `field_personas`) |
| Add POD photo (library image) | `CHUNK …` ×N then `PHOTO-DONE e45df2fc lr=cd5ff0f9 214309 bytes jpegIntact=true orig=470909B final=214309B dims=2200x1650 q=0.8` | `lr_documents` row `7f69711c` · `kind = pod_photo` · `image/jpeg` · `byte_size = 214309 = length(bytes)` · `operation_id = e45df2fc` · `uploaded_by = dcb73c4f` · `photo_upload_staging` left with 0 rows; event 30 `POD_CAPTURED` |
| Mark POD received | `2026-08-22T13:51:20Z ACCEPT MarkPODReceived cd5ff0f9 a8934252 -> seq=31` | `status = pod_received`, `pod_received_at 19:21:20 IST`; event 31 `POD_RECEIVED` |

Device screen at the end of the chain: `2026-08-22-delivery-000991-pod-received.png`
("Delivery confirmed on this device · On file document e45df2fc · POD marked received").

Event ledger for 000991 after the run (one row per step, none duplicated):

```
21 | LR_CREATED         | system
29 | DELIVERY_COMPLETED | mobile
30 | POD_CAPTURED       | mobile
31 | POD_RECEIVED       | mobile
```

## What this proves · and what it does not

Proves: the offline engine, the typed command catalogue (`docs/10 §3`), idempotent command
processing (`processed_operations`), the cursor pull from `domain_events`, the chunked photo
pipeline into `lr_documents`, persona resolution from `field_personas`, and RLS under the
`authenticated` role all work together on the real schema with no mock in the loop.

Does not prove: behaviour on a physical device (BGTaskScheduler, real camera, 2G), airplane-mode
capture with app-kill and reboot mid-queue, or Supabase Auth (the demo API issues its own tokens).
Those are AT-MOBF-016 (physical-device certification) and T-1602 (auth swap).

## Findings logged during the run

- **Device attribution was null on both paths.** `lr_documents.device_id` was never stamped, and
  `processed_operations.device_id` was null on all 16 rows: the engine's v2 schema created
  `device_meta` but nothing ever wrote to it, and commands never carried `device_id`. Fixed both
  sides the same day (mobile `b21fd49`: `getDeviceId()` mints one UUID per install, sent in every
  command body and as `x-device-id` on photo chunks; demo-api `8b3c21a`: the photo commit stores the
  header). Re-proven on the device after the fix: `ConfirmPickup` seq 52 on `BLIS/MAA/26/001003` and
  POD upload `e0c6e604` on `BLIS/MAA/26/000985` both stored with the same id
  `ee4a27ad-8759-4dea-bbce-944289dbe60f`. Suite test 13 covers the server half.
- The demo-API suite advances the seeded LRs, so it only passes on pristine fixtures. A second run
  on the same database fails three tests on LR state (not a defect). `scripts/cleanroom-verify.sh`
  step 8 now seeds, starts the API on a throwaway port and runs the suite ONCE, with the verdict
  computed after it (run 4 from empty: exit 0, 13/13).
- The delivery card shows "POD photos: none yet" for documents uploaded by another client (the four
  54-byte suite uploads on 000985 were invisible on the device). The pull payload carries no
  document count; cosmetic for the demo, listed for the web ops screens.
- Recipient-name field forces uppercase (`autoCapitalize="characters"`) · cosmetic, kept for now.
- The seed lacked a TO PAY LR with a MAWB in `out_for_delivery`; `BLIS/MAA/26/000991` was added to
  `scripts/seed-demo.sql` so the walkthrough reproduces from a clean database.
