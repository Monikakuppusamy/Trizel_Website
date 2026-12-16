# Evidence · master shipments, and the MAWB as a command · 23 August 2026

TRZ-MAS (wave 8), `AT-OPS-014` and `AT-OPS-011`.

A master shipment is the flight, and it is what a MAWB attaches to. Assigning that MAWB is what
generates the pre-alert, which is go-live criterion 2. Two things were true of it before this lane,
and each one is on its own worse than it sounds:

1. **The entity had no list and no detail screen.** It could only be seen sideways, as a flight row
   on the control tower, and the MAWB could only be typed from a handset. An operations team is
   being asked to confirm readiness on a chain whose first link has no operator surface.
2. **The MAWB was a column.** `update public.master_shipments set mawb_number = …` worked, from any
   seat with a membership and from any seed script, and setting it that way produced nothing: no
   event, no outbox row, no pre-alert. That is not hypothetical. It is what four seeded fixtures did
   across three lane files, which is why `scripts/seed-demo.sql` ended with a repair block called
   "A MAWB IMPLIES A PRE-ALERT" that went round afterwards writing the events those inserts had not.

Each screenshot is paired with the Postgres rows behind it.

**How these were produced.** Working database `mas_seed_try`, built from empty by applying every
migration in `apps/web/supabase/migrations` in filename order plus the grant bridge and the makerkit
helpers, then `scripts/seed-demo.sql`. Demo API on port 8803 (`packages/demo-api/server.ts`),
operations harness on 5283 (`packages/ui-harness/vite.ops.config.ts`, `--port 5283`). Every screen
ran as an authenticated session with RLS in force, never service-role.

**Reproduce:**

```bash
bash domestic/scripts/cleanroom-verify.sh                        # verdict + a seeded database
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8803 npx tsx packages/demo-api/server.ts
TRIZEL_OPS_API=http://127.0.0.1:8803 npx vite --config packages/ui-harness/vite.ops.config.ts --port 5283
# http://localhost:5283/ops.html  →  Master shipments
```

**Seats:** `priya/ops` (operations manager, `lsp_operations_manager`), `anita/airport` (airport hand,
`lsp_airport_staff`), `ravi/pickup` (driver, `lsp_driver`).

> A harness note, so nobody reads it as a defect. Two of these captures were retaken. The demo API
> process was being terminated a few minutes after the shell that started it returned, which the
> screen surfaced as "The server could not complete that" — a proxy 500, not a refusal. The same
> request over `curl` answered `REJECTED` with the proper sentence throughout. Capture 05 below is
> the retake, taken against a server started so that it survived.

---

## Measured before the change

On the clean-room database `trizel_cleanroom_160105`, before migrations 089-091 existed:

| Question | Answer |
|---|---|
| `select count(*) from pg_proc where proname like '%mawb%'` | **0** — no command existed |
| non-internal triggers on `public.master_shipments` | **0** — nothing guarded the column |
| as `priya`, RLS in force: `update public.master_shipments set mawb_number='098-00000000' where id=…` | **`UPDATE 1`** |
| master shipments carrying a MAWB that no `MAWB_ASSIGNED` event explains | **4** — `6E-336`, `AI-717`, `AI-406`, `6E-7234`, covering 8 LRs |

The last row is the wave-1 defect `nerv/SESSIONS.md` rule 10 records, still present on `main` at the
start of this lane. It is now zero, and `public.trz_mawb_without_event` is the query that says so.

---

## 01 · The list · `01-master-shipment-list.png`

Nine flights, split by the decision in them: **waiting for a MAWB** first, because those are the ones
with an act outstanding, then the ones that carry one. `mawb_state` is computed server-side and has
four values — `none`, `assigned`, `sent`, and `orphaned`, which after migrations 089-090 cannot be
produced and is rendered anyway. A screen that cannot show the bad state is a screen that would not
have caught it.

Behind it, at the moment of capture:

| Flight | MAWB | LRs | `MAWB_ASSIGNED` | `PRE_ALERT_GENERATED` | pre-alert | dispatches |
|---|---|---|---|---|---|---|
| `6E-332` | `098-44556677` | 9 | 1 | 9 | `PA/26/000001` | 4 |
| `6E-336` | `098-44556600` | 4 | 1 | 4 | `PA/26/000002` | 3 |
| `AI-717` | `098-30011122` | 1 | 1 | 1 | `PA/26/000003` | 1 |
| `AI-406` | `098-77001122` | 2 | 1 | 2 | `PA/26/000004` | 1 |
| `6E-7234` | `312-55667788` | 1 | 1 | 1 | `PA/26/000005` | 2 |
| `AI-202` | `098-10020001` | 3 | 1 | 6 | `PA/26/000006` | 2 |
| `AI-101` | — | 9 | 0 | 0 | — | 0 |
| `AI-505` | — | 4 | 0 | 0 | — | 0 |
| `6E-901` | — | 0 | 0 | 0 | — | 0 |

The first five are the **seeded** MAWBs, and every one of them now carries its own
`MAWB_ASSIGNED` event because `scripts/seed-demo.sql` and the three lane seed files call
`public.trz_seed_assign_mawb` instead of putting the number in the INSERT. Before this lane those
five rows had `MAWB_ASSIGNED = 0`; the pre-alert events existed only because the repair block wrote
them afterwards, and `pre_alerts` had five documents built from a state the running system could not
produce.

`AI-202` shows six pre-alert events against three LRs: that flight was assigned once and re-entered
once during this session, which appends the trigger again and — as row `AI-202` shows — still
produces exactly one document and two dispatches.

## 02 · A flight with no MAWB · `02-detail-no-mawb.png`

`AI-505`, four LRs at the airport, no MAWB. The pre-alert panel says what is true rather than
showing an empty table: *"A pre-alert is generated from the MAWB. There is nothing to show until one
is assigned."* Every LR row reads **waiting on the MAWB**. The timeline is empty, which for a
seeded flight is honest — `MASTER_SHIPMENT_CREATED` only exists for flights booked through the new
command.

## 03 · Assigning it · `03-mawb-assigned-pre-alert-generated.png`

`098-10020010` typed into `AI-505`. One command, and the page after it shows the whole of what
happened:

- the banner: *"MAWB 098-10020010 assigned to AI-505. Pre-alert generated for 4 LRs."*
- all four LR rows flip from **waiting on the MAWB** to **generated**
- the timeline has five entries — `MAWB_ASSIGNED` at the master grain, then one
  `PRE_ALERT_GENERATED` per LR, each naming its LR number, all stamped *Desk* and *Priya N*

Rows behind it: `master_shipments.mawb_number = '098-10020010'`, `mawb_assigned_at` stamped, one
`domain_events` row with `event_type='MAWB_ASSIGNED'`, four with `PRE_ALERT_GENERATED`, and five
`public.outbox` rows — one per event, all sharing the command's `operation_id` as `correlation_id`.

## 04 · The same MAWB again · `04-same-mawb-again.png`

*"AI-505 already carries 098-10020010. Nothing changed; the pre-alert was generated again for 4
LRs."* Not an error, and not a lie: no column is written and no second `MAWB_ASSIGNED` is appended,
because `domain_events` is append-only history and an event for something that did not happen is a
lie every projection downstream then has to interpret. The pre-alert trigger IS re-appended, because
re-typing the number is an operator asking for the pre-alert again, and the dispatcher folds it into
the document that already exists.

Measured on `AI-202`, which went through exactly this: **1** `MAWB_ASSIGNED`, **6**
`PRE_ALERT_GENERATED`, **1** `pre_alerts` row, **2** `notification_dispatches` rows. A third drain of
the outbox reported `claimed: 0, preAlertsCreated: 0, dispatchesCreated: 0`.

## 05 · A different MAWB · `05-different-mawb-refused.png`

*"MAWB 098-10020010 is already assigned to this master shipment. Ops must change it, not the app."*
The sentence comes from the database (migration 089), not from the handler, so the ops desktop and
the field app cannot drift apart on what they tell a person. Correcting a wrong MAWB is a decision
nobody has specified; inventing one here would put a second, quieter write path back.

## 06 · Booking a flight · `06-book-a-flight-no-mawb-field.png`

`CreateMasterShipment`. **There is deliberately no MAWB field on this form**, and the form says so:
*"assigning one is what generates the pre-alert, so it is its own act with its own record, on the
flight's own page."* This is enforced, not asked for — migration 090 refuses an INSERT carrying a
MAWB, so a handler that read `payload.mawb_number` would fail rather than quietly succeed. The
integration suite sends `mawb_number: '098-99999998'` in this payload on purpose and asserts the
created row has none.

## 07 · The airport hand, and a flight with nothing on it · `07-airport-seat-assigns-no-lrs.png`

Signed in as **Anita S · airport** (`lsp_airport_staff`). The airport hand reaches `AssignMAWB` and
not `CreateMasterShipment`: the airline hands them the waybill, the desk decides which flights
exist. That split is `shipments.mawb` being its own permission (migration 060) and is recorded as
data in `public.trz_write_paths` (migration 091), where `pltNegativePaths.integration.test.ts`
compares it against the personas the running code actually allows.

`6E-901` has no LR on it, and the answer says so rather than claiming a pre-alert: *"MAWB
098-10020012 assigned to 6E-901. No LR is on it yet, so no pre-alert was generated."* Row behind it:
`mawb_ev = 1`, `pa_ev = 0`, `pre_alerts` empty for that master.

---

## What is closed, and how it was proved

`public.assign_mawb` is the command. Migration 090 puts a `BEFORE INSERT OR UPDATE` trigger on
`master_shipments` that refuses any write to `mawb_number` or `mawb_assigned_at` which has not first
opened a permit in `public.trz_mawb_write_ticket` — a table with **no grant to any role**, so a
session cannot forge one; Postgres refuses before the trigger is reached.

A trigger rather than column privileges, for two reasons. Column privileges would need the grant list
re-typed every time a lane adds a column to this table, and a lane that added one would find its own
writes failing for a reason with nothing to do with MAWBs. More decisively, column privileges do not
stop a **superuser**, and a superuser seed script is precisely the writer that produced the defect.

| Path | Before | After |
|---|---|---|
| `update … set mawb_number` as `priya` (RLS on) | `UPDATE 1` | `42501`, with the command named in the HINT |
| the same as the **superuser** | `UPDATE 1` | `42501` |
| `insert into master_shipments (…, mawb_number)` | accepted | `42501` |
| forging a permit row | n/a | `permission denied for table trz_mawb_write_ticket` |
| `trz_seed_assign_mawb` from a session | n/a | `42501` twice over: the catalogue grants the caller no EXECUTE, and reached past that through a definer caller the function refuses on `auth.uid()` being non-null |
| `assign_mawb` as a driver | n/a | `42501` — `lsp_driver` does not hold `shipments.mawb` |
| `assign_mawb` against another tenant's flight | n/a | `P0002`, *"not visible to your account"* |
| a different MAWB on a flight that has one | silently overwritten | `23505`, the ASM-09 sentence |

`domestic/migrations/tests/mas_master_shipments.test.sql` asserts all of it in **63 pgTAP
assertions** on its own fixtures, before the seed, with `makerkit.authenticate_as`. Every "reads 0"
has a positive control beside it, because "reads 0" is also true of an empty table. Sixty-one of
those are this lane's and are what the table above covers; the other two arrived later and each has
its own reason.

`MOD-13` arrived with PR #41 on 9 October 2026 and belongs to the clean room rather than to the
table. It pins the set of `public` tables with RLS switched off to exactly
`{trz_mawb_write_ticket}`, this lane's one-transaction MAWB write permit, read the way the
platform's quarantined `schema-conditions` suite reads it, so a second such table fails this suite
and so does enabling RLS on this one. The decision is recorded in
`docs/SEC-finding-env-tolerated-security-gap.md`.

`WR-08b` arrived on 14 October 2026, when the grant bridge stopped granting `authenticated` EXECUTE
on every function whose ACL named no grantee but the owner. Migration 089's revoke-from-PUBLIC
leaves exactly that shape, so until then the harness handed the grant back and `MOD-09` recorded it
as a known fact. With the grant gone, the direct call in `WR-08` is refused one step earlier, by the
catalogue, and `permission denied for function` is **also SQLSTATE 42501**: the single assertion
would have gone on passing while proving something else, and would still have passed if migration
089's own `auth.uid()` gate were deleted. So the claim is split. `WR-08` pins the catalogue's
message, and `WR-08b` reaches the body through a `SECURITY DEFINER` caller owned by the same role
(the nested call is checked against the owner, and `SECURITY DEFINER` does not clear
`request.jwt.claims`) and pins the function's own refusal message. `WR-08b` is the one that goes red
if that gate is ever removed.
`domestic/packages/domain/tests/masMasterShipments.integration.test.ts` runs the chain end to end in
**14 tests** — a booking becomes an LR, the LR goes onto a flight, the MAWB produces the document
and its dispatches, and re-entry from both surfaces produces no second one.

Both suites were made to go **red on purpose** before they were trusted (`nerv/SESSIONS.md` rule 12):
eight deliberate breaks against the pgTAP suite and three against the integration suite, each with
its red output and a control run either side. The record is in `nerv/sessions/MAS.log.md`.
