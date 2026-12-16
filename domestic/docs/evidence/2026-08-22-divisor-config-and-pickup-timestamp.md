# Divisor from tenant_config · pickup timestamp from the device · 22 Aug 2026

Two defects from `docs/15-proposal-alignment.md` (rows 1, M1, M3), fixed and proven device-independently on a
clean-room database (`trizel_cleanroom_201612` · 493 platform migrations + 000-010 + **050** + `scripts/seed-demo.sql`),
driven entirely through `packages/demo-api` as authenticated RLS sessions by the black-box suite
(`packages/demo-api/demoApi.integration.test.ts`, 17/17). Nothing below was inserted by hand. Times: UTC in the
server log, IST (+05:30) in Postgres.

## 1 · Row M3 · the volumetric divisor is the tenant's configuration, not `const 6000`

`server.ts` carried `VOLUMETRIC_DIVISOR_AIR = 6000` and used it for every LR. Migration 004 had seeded per-mode divisors
into `tenant_config` via `seed_default_tenant_config()`, and `packages/domain/src/configService.ts` read them - but the
demo API never called either, and `seed-demo.sql` never seeded the demo tenant, so the demo tenant had **no divisor rows
at all**; the hard-code was masking that.

Now: `recomputeChargeable()` builds a `ConfigService` over the caller's own `asUser` session and reads
`volumetric_divisor.<MODE>` for the LR's `house_records.mode` (plus `volumetric_multiplier.RAIL` for rail) with the new
`ConfigService.getRequired()`, which **never** returns the registry default: a missing row throws
`MissingConfigValueError`, the transaction rolls back, the command is not recorded. `WEIGHT_UPDATED` now carries the
divisor that was applied.

Fixture `BLIS/MAA/26/000998` (air_a2a, 20 pieces × 60×40×40 cm = 1,920,000 cm³, airline weight 420 kg). The suite
changed the tenant's row and re-ran `ConfirmAirlineWeight` (420 kg each time):

| `tenant_config` `volumetric_divisor.AIR_A2A` | volumetric | stored `chargeable_weight` | event payload |
|---|---|---|---|
| 6000 (seeded by 004 through `seed-demo.sql`) | 320 | **420.00** | `16 · {"kg":420,"source":"airline","divisor":6000,"chargeable":420}` |
| 3000 (set by the test, the tenant-admin seat) | 640 | **640.00** | `17 · {"kg":420,"source":"airline","divisor":3000,"chargeable":640}` |
| 6000 (restored) | 320 | **420.00** | `18 · {"kg":420,"source":"airline","divisor":6000,"chargeable":420}` |

Missing key, same fixture: the row deleted, then `ConfirmAirlineWeight` with a fresh `operation_id`:

```
2026-08-22T14:46:36.754Z  ERROR    /commands No stored value for config key "volumetric_divisor.AIR_A2A" on account c2175590-….
                                   This caller refuses the registry default: seed the account (public.seed_default_tenant_config) or set the key in tenant_config.
```

HTTP 500 `{"error":"internal"}`, `processed_operations` has no row for that `operation_id`; the row restored, the **same**
`operation_id` is `ACCEPTED` (seq=19, not a replay). Final state of the tenant's configuration after the run:

```
volumetric_divisor.AIR_A2A · 6000   volumetric_divisor.AIR_D2D · 6000   volumetric_divisor.ROAD_FTL · 5000
volumetric_divisor.ROAD_PTL · 4000  volumetric_divisor.RAIL · 28000     volumetric_divisor.SEA · 1000000
volumetric_multiplier.RAIL · 4
```

## 2 · Row M1 · "pickup confirmed with timestamp" is the driver's capture instant, not the sync time

`009_house_records.sql` had no `picked_up_at`; the drained command carried no capture time; so the only clock on a pickup
was `PICKUP_COMPLETED.occurred_at` = the server's drain time, which for an offline driver is hours late (docs/10 §3 had
promised `captured_at` on every command).

Now: migration `050_house_records_picked_up_at.sql` (first of the mobile/devices range 050-059, `nerv/SESSIONS.md`
rule 5; column add, RLS and grants unchanged); the mobile queue sends `captured_at = command_queue.created_at` on every
command (`trizel-mobile` branch `fix/command-captured-at`, `src/engine/commandBody.ts`); `ConfirmPickup` stores
`picked_up_at = coalesce(payload.picked_up_at, captured_at)`, emits it in the event payload, and the LR card exposes
`pickedUpAt`. A malformed timestamp is `REJECTED` with the reason (held for the operator, not retried forever); with neither
value the column stays null - never `now()`.

`house_records` after the suite (the three `assigned` fixtures; `last_modified` is when the server wrote the row):

| LR | `picked_up_at` (IST) | `last_modified` (IST) | lag | what the command carried |
|---|---|---|---|---|
| BLIS/MAA/26/001001 | **null** | 20:16:36 | - | neither `captured_at` nor `picked_up_at` (the original test): nothing invented |
| BLIS/MAA/26/001002 | **08:40:00** | 20:16:36 | **11 h 36 m** | `captured_at = 2026-08-22T03:10:00.000Z` |
| BLIS/MAA/26/001003 | **08:15:00** | 20:16:36 | 12 h 01 m | `payload.picked_up_at = 02:45:00Z` (wins) with `captured_at = 03:20:00Z`; a prior attempt with `captured_at: "yesterday-ish"` was `REJECTED · captured_at "yesterday-ish" is not a valid timestamp.` |

Event ledger (the event's own `occurred_at` stays the drain time; the capture rides in the payload):

```
13 · PICKUP_COMPLETED · 2026-08-22 20:16:36+05:30 · mobile · {"lr_id":"877e50d1-…","picked_up_at":"2026-08-22T03:10:00.000Z","actual_pieces":12,…}
15 · PICKUP_COMPLETED · 2026-08-22 20:16:36+05:30 · mobile · {"lr_id":"dd82f169-…","picked_up_at":"2026-08-22T02:45:00.000Z","actual_pieces":4,…}
```

pgTAP (`migrations/tests/lr_and_events.test.sql`, 12 → 15): `M050-01` column exists · `M050-02` `timestamp with time
zone` · `M050-03` a client-supplied `2026-08-21T06:30:00+05:30` reads back as the same instant (`01:00Z`), not `now()`.

## Clean-room verdict

`bash scripts/cleanroom-verify.sh` from an empty database: `applied=493 env-only-fail=5 unexpected-fail=0`, 12 SVaaN
migrations, pgTAP **46** (lr_and_events 15, operational_2 14, rls_helpers 9, spend_auth 8), vitest **10 + 17**, exit 0.
Before this change: 43 pgTAP, 10 + 13. Domain unit tests: `configService.test.ts` 17 → 22. Mobile: `tsc` clean, vitest
38 → 42 (`commandBody.test.ts`).

## Post-merge verification on `main`

Merged with `main` (d9c3709 lane mount registry, 7cadfe5 DEC-19 phone sign-in) at 8c8f66b, no conflicts; DEC-19's
migration is `051_field_persona_phone.sql`, so 050/051 sit in order inside the mobile/devices range. Clean-room on the
merged tree: `trizel_cleanroom_202714` (`/tmp/cleanroom_db_fixes_m1_m3_merged`) - `applied=493 env-only-fail=5
unexpected-fail=0`, 13 SVaaN migrations, pgTAP 46, vitest 10 + 18 (the 17 above + DEC-19), exit 0; `tsc` clean;
domain unit tests 205/205.

## What this proves · and what it does not

Proves: the chargeable weight is computed from the tenant's stored configuration through the domain config service on the
authenticated session, changes when the configuration changes, and refuses to run without it; the pickup instant the
client reports is what the LR stores, emits and serves, with the drain time kept separately on the event.

Does not prove: the device sending `captured_at` on a real drain (the mobile half is unit-tested, not walked through on
the simulator here - the next mobile-lane walkthrough should show `picked_up_at` populated on a device-originated
pickup); anything about Q-06 (which weight is authoritative for billing stays ASM-03).

## Follow-ups noticed, not done

- `ConfirmDelivery` still falls back to `new Date()` when `payload.delivered_at` is absent - the same class of defect;
  the mobile always sends `delivered_at`, so it is latent. `captured_at` is now available to close it the same way.
- docs/10 §3 also promises `user_id` and `app_version` on every command; `user_id` is server-resolved by design
  (REQ-SEC-03), `app_version` is not yet sent.
- Existing demo databases built before this change have no `tenant_config` rows for the demo tenant: re-run
  `psql -f scripts/seed-demo.sql` (idempotent) before `ConfirmPickup` / `ConfirmAirlineWeight` will succeed on them. That
  failure is the intended behaviour.
- `docs/CLEANROOM.md` still quotes the 8-migration / 31-pgTAP counts from its first run.
