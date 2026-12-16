# Evidence · driver and vehicle management · 23 August 2026

TRZ-FLT (wave 8), `AT-OPS-015`. Broekman cannot run a UAT if adding a driver requires an engineer.
This folder is the screen that closes that, and the place where the thing nobody had written down
becomes visible: **a driver who carries the app is three rows in three tables, and nothing joined
the first to the other two.**

Each screenshot is paired with the Postgres rows behind it.

**How these were produced.** Working database `trizel_cleanroom_163606`, built from empty by
`domestic/scripts/cleanroom-verify.sh` (Supabase shim → 493 platform migrations → 60 domestic
migrations → grant bridge → makerkit helpers → `scripts/seed-demo.sql`). Demo API on port 8804
(`packages/demo-api/routes/flt.ts`), administration harness on 5286
(`packages/ui-harness/vite.admin.config.ts`, one added proxy line). Every screen ran as an
authenticated session with RLS in force — never service-role.

**Reproduce:**

```bash
bash domestic/scripts/cleanroom-verify.sh                        # verdict + a seeded database
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8804 npx tsx packages/demo-api/server.ts
TRIZEL_PLT_API=http://127.0.0.1:8804 npx vite --config packages/ui-harness/vite.admin.config.ts --port 5286
# http://localhost:5286/admin.html  →  Fleet
```

**Seats:** `deepa/board` (management, holds `reference_data.manage`) · `priya/ops` (the operations
desk, holds `reference_data.view` only) · `ravi/pickup` (a driver handset) · `selvam/haul` (the
driver this lane owns).

> Two rendering notes, so neither reads as a defect. The full-page captures show the sticky header a
> second time part-way down — that is Playwright's `fullPage` screenshot interacting with
> `position: sticky`, the same artefact TRZ-ROL's folder records. And these were taken from a
> **dedicated headless chromium**, not the shared Playwright MCP browser: another wave-8 lane was
> driving that browser at the same time and the active tab flipped mid-sequence. Rule 13 one level
> up — lanes share a browser as well as a scratchpad.

---

## What the schema already had, and what it did not

| Measured on `trizel_cleanroom_155704` before this lane | |
|---|---|
| `public.drivers` policies | dom007's four-policy template, predicate `has_role_on_account(account_id)` — **"is this caller a MEMBER"**, not "may this caller do that" |
| probe as `ravi`, the DRIVER seat (`makerkit.authenticate_as`, so `auth.uid()` is real) | `insert into vehicles` → **INSERT 0 1** · `insert into drivers` → **INSERT 0 1** · `update drivers set full_name='PROBE OVERWRITE' where full_name='Murugan T'` → **UPDATE 1** · `delete` a driver with no LR → **DELETE 1** |
| the only thing that refused | `23503 house_records_driver_id_fkey`, on the one driver that happened to be referenced |
| `drivers (account_id, user_id)` | a **non-unique** index. One login could hold two driver rows |
| `drivers.user_id` | a bare `auth.users` reference with no check on what that user is on this account |
| `public.field_personas` ↔ `public.drivers` | **no relationship at all** in either direction |

---

## 01 · Four rows, three tables, and two disagreements nobody planted · `01-fleet-as-management.png`

The Fleet screen as `deepa/board`. Each driver row carries **all three answers about the same
human**: `public.drivers` (name, phone, licence — what the lorry receipt prints), the platform seat
from `accounts_memberships`, and the handset identity from `field_personas`. The banner at the top
is `public.trz_fleet_identity_drift()`.

| Behind it | Value |
|---|---|
| `select count(*) from public.drivers where account_id=<broekman>` | 3 at this point (`Murugan T`, `Ravi K`, `Selvam R`) |
| `select count(*) from public.vehicles where account_id=<broekman>` | 4 |
| `select count(*) from public.trz_fleet_identity_drift(<broekman>)` | **3** |
| `trz_driver_history(<Ravi K>)` | `lorry_receipts=13 · transport_legs=0 · documents_signed=0 · events_recorded=6` |

**The two the census found on the real demo tenant, neither of them planted by this lane:**

- **`Bala Subramanian`** holds the platform role `lsp_driver`, has a `field_personas` row with
  persona `driver` and handset number `+919840012354`, and has **no row in `public.drivers`**. He
  can sign in on the app; he can never be assigned a pickup, because `/ops/pickers` reads
  `public.drivers`. TRZ-ROL seated a driver the operations desk cannot see.
- **`Ravi K`** has `drivers.phone = '+91-90000-00001'` and `field_personas.phone =
  '+919840012345'`. `documentService.ts` joins `public.drivers`, so the lorry receipt prints the
  first; the demo OTP sign-in (DEC-19) resolves the second. **Two numbers for one human**, and the
  row says so under his name.

The third is `Selvam Rajendran`, which `scripts/seed-demo-flt.sql` plants **deliberately**, on a
fixture this lane owns, so the screen can be shown repairing the shape without touching ROL's row.

**There is no delete button anywhere on this page.** Each row instead ends in `has history · cannot
be erased` or `never worked · deletable`, which is `trz_driver_history()` answered per row.

---

## 02 · Adding a driver, which is the whole point · `02-driver-added.png`

`Karthik V`, `+919840012359`, licence `TN-38-2021-0071204`, added by a management seat with no
engineer involved. **Without a login** — the normal case, and the reason dom007 made
`drivers.user_id` nullable: most of Broekman's drivers are subcontracted and will never hold an app
account.

| Behind it | Value |
|---|---|
| the write | `public.trz_create_driver(account, name, phone, licence)`, `security invoker` |
| what refused nothing | `drivers_fleet_write_gate`, because `deepa` holds `reference_data.manage` |
| the row | `Karthik V \| +919840012359 \| active=true \| user_id=null` |

---

## 03 · Who may be given a handset, derived rather than typed · `03-link-candidates.png`

The candidate picker. It lists **exactly the seats on this account whose platform role projects to
the `driver` persona**, through dom062's `trz_personas_for_role` — nobody typed the list, and a role
added by a later migration appears here the day it exists.

Three candidates: `Bala Subramanian`, `Ravi K` and `Selvam Rajendran`, all `lsp_driver`. **`Ravi K`'s
Link button is disabled** and the row reads `yes · Ravi K`: one login is one driver record, and
dom093's `drivers_account_user_uq` enforces it whether or not this screen remembered to grey the
button.

| Behind it | Value |
|---|---|
| `select count(*) from public.trz_fleet_candidate_logins(<broekman>)` | 3 |
| `select count(*) from public.accounts_memberships where account_role='lsp_driver'` | 3 |
| the constraint behind the disabled button | `drivers_account_user_uq`, partial unique on `(account_id, user_id) where user_id is not null` |

---

## 04 · One transaction · `04-linked-one-transaction.png`

`Selvam Rajendran` linked to the `Selvam R` driver record. **One act, not three.** In a single
statement it wrote `drivers.user_id`, set `field_personas.persona` to `driver`, and moved the
handset number to the one on the driver record — or would have written none of them.

Read the row afterwards: seat `lsp_driver`, handset `APP ENABLED`, and **the "signs in on …" line is
gone**, because the two phone columns now agree. Compare `Ravi K` directly above, where it is still
there.

| Behind it | Value |
|---|---|
| the write | `public.trz_link_driver_login(account, driver, user)` |
| gates, both required | `reference_data.manage` **and** `trz_require_membership_admin` (dom080), which also refuses an outside party holding the permission — `shipper_account_manager` holds `members.manage` and `roles.manage` on this platform |
| `field_personas` for `selvam` after | `persona=driver · phone=+919840012358 · active=true` |
| `drivers` for `Selvam R` after | `user_id=f1a70dcc… · phone=+919840012358` |
| census entries | **3 → 2** · `Selvam Rajendran` is gone from the banner |

What it deliberately does **not** do: create the `auth.users` row or the membership. Seating a
person is TRZ-ROL's surface, gated on `invites.manage`; duplicating it here would be a second answer
to "who is on this account".

---

## 05 · Deactivation, and what stays · `05-out-of-service.png`

`Selvam R` taken out of service. The row reads **`OUT OF SERVICE`** and **`APP RETIRED`** together —
both surfaces moved in the same act, because a driver whose operational row is retired while their
app still signs in is the half-deleted person from the other direction.

| Behind it | Value |
|---|---|
| `public.drivers` | `Selvam R \| active=false` |
| `public.field_personas` | `selvam \| active=false` |
| `public.accounts_memberships` | **untouched** — still `lsp_driver`. Removing a seat is TRZ-ROL's surface |
| `select count(*) from public.drivers where account_id=<broekman> and is_active` | **3** — exactly the query `/ops/pickers` runs, so the assignment picker no longer offers him |
| the button now offered | `Return to service` — reversible, which a delete is not |

**And what a delete would have done instead**, from the pgTAP suite on its own fixtures:

```
ERROR:  A driver who has worked cannot be erased. 'Ravi K' is on 13 lorry receipt(s),
        0 transport leg(s), signed 0 document(s) and is the actor on 6 recorded event(s).
        Deactivate instead: an inactive driver stops appearing in the assignment picker and
        every one of those records keeps their name.
HINT:   update public.drivers set is_active = false — or use the Fleet screen, which has no delete.
```

The case the foreign keys do **not** cover is asserted separately (`ERA-02..05`): a driver with a
signed POD, **zero** lorry receipts and **zero** transport legs. Both foreign keys would have allowed
that delete; `public.lr_documents.uploaded_by` and `public.domain_events.actor_user_id` are
`auth.users` ids with no foreign key to `public.drivers` at all.

---

## 06 · Vehicles · `06-vehicles.png`

The same rules on the other table: history per row, `On the road` / `Off the road` instead of
deletion, registrations upper-cased on the way in because `(account_id, vehicle_number)` is unique
and `tn 09 bx 4412` and `TN 09 BX 4412` are one lorry.

| Behind it | Value |
|---|---|
| `TN 09 BX 4412` | 12 lorry receipts · cannot be erased |
| `TN 09 CF 7781` | 1 lorry receipt · cannot be erased |
| `TN 09 CZ 7781`, `TN 11 AK 2290` | 0 · deletable |

---

## 07 · The operations desk reads it and cannot write it · `07-ops-desk-read-only.png`

Signed in as `priya/ops`, `lsp_operations_manager`, 26 permissions. The Fleet tab **opens** — the
desk needs the list — and the page carries `READ ONLY · YOUR ROLE DOES NOT HOLD
REFERENCE_DATA.MANAGE`. There is no Edit, no Take out of service, no Give app login, and no add form.

**This is a founder decision the build states rather than makes.** dom061 gave
`lsp_operations_manager` `reference_data.view` and not `.manage`, so the desk that assigns drivers
all day cannot create one; management and the account manager can, which is what Broekman needs to
run their UAT. One row in `public.role_permissions` changes it, and `PERM-07` in
`migrations/tests/flt_fleet_management.test.sql` fails the day somebody adds it.

**Why `reference_data.manage` and not something that sounds more natural** — measured, not inferred
from the name, because wave 7 found three permissions whose names implied a boundary their grants
did not enforce:

| candidate | roles | held by a party OUTSIDE the operator |
|---|---|---|
| **`reference_data.manage`** | **4** | **0** — `lsp_account_manager · lsp_management · lsp_owner · owner` |
| `settings.manage` | 10 | **3** — `vendor`, `subcontractor`, `shipper_account_manager` |
| `shipments.manage` | 6 | **2** — `shipper_account_manager`, `shipper_operations_coordinator` |
| `members.manage` | 6 | **1** — `shipper_account_manager` |

---

## 08 · A driver handset cannot reach the screen at all · `08-driver-cannot-reach-fleet.png`

Signed in as `ravi/pickup`, `lsp_driver`, **2 permissions**. Fleet is greyed out alongside People,
Reference data, Notifications, Vendors and Settings; only Roles is reachable.

The greying is decoration. What actually refuses, proved in both suites and both layers:

| layer | what a driver seat gets |
|---|---|
| the route | `403 · You need one of reference_data.view, reference_data.manage on this account to read the fleet.` |
| the function | the same sentence, raised by `trz_require_any` inside `trz_fleet_drivers` |
| RLS, with the route bypassed entirely | `42501 · new row violates row-level security policy "drivers_fleet_write_gate" for table "drivers"` on INSERT; **UPDATE 0 / DELETE 0** on the others, because a restrictive `using` makes the row invisible rather than raising |

A driver **can** still `select` from `public.drivers` — the handset shows the lorry it is assigned to
and `/ops/pickers` reads the same table — so only the three write verbs are narrowed.

---

## Verification

| | |
|---|---|
| `migrations/tests/flt_fleet_management.test.sql` | **76/76** |
| `packages/domain/tests/fltFleet.integration.test.ts` | **24/24** |
| clean-room (`trizel_cleanroom_163606`) | **PASS** · 1012 pgTAP across 25 suites · 445 vitest · 553 migrations applied (493 platform + 60 domestic) |
| apply-and-reverse rehearsal | **PASS** · the 60 apply, reverse to the platform baseline and re-apply identically |
| `deliberate-breaks.txt` | nine database breaks, control 76/76 |
| `deliberate-breaks-api.txt` | four API breaks, control 24/24 |

**Read `deliberate-breaks-api.txt` before trusting any of the refusals above.** The obvious break —
weaken the route check and watch the API assertions go red — produced **24/24 green**, because three
layers refuse a fleet write and each produces the same 403 with the same sentence. It took removing
*both* database layers to see the route refusing on its own (19/24, the five API refusal tests still
green), and removing the route as well to watch five forged driver rows land in `public.drivers`
(14/24). A break that leaves two of three standing proves nothing.
