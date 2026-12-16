# 16 · Go-live state · what exists, what a UAT could exercise, and who is holding what

**23 August 2026, refreshed after wave 8 opened.** Written after sixteen parallel build lanes
landed and the whole stack reproduced green from an empty database. Every claim below carries a
file path, a test count or a measured number. Where something is not verified, it says so.

**What this refresh changed.** §7 named "Nagi · repository access · 15 tasks, the largest single
blocker in the programme". That is **void**: the founder corrected the premise on 23 August. The
team that built the Trizel platform is SVaaN's, the code is ours, the repository is git-initialised
and pushed, and the work is landed. §7 is rewritten against what is blocking now, measured rather
than assumed. §6 changed too: the UAT scenarios criterion 6 needs now exist (`docs/17`), which
moves that criterion from "nothing exists" to "one thing is missing, and it is not engineering".

**Standing footing, unchanged.** Broekman has not signed · verbal agreement, seven days requested,
official confirmation expected end of August. Nagi has not said yes; SVaaN is preparing the product
and will show the full demo when he does. **Nothing in this document has been sent to anyone.** All
external contact is the founder's, on the founder's timing.

---

## 0 · What was verified, and how

`bash scripts/cleanroom-verify.sh` from an empty PostgreSQL, **measured 23 Aug on branch
`lane/rdy` at the tenant-provisioning commit, before wave 8's other three lanes merged**
(db `trizel_cleanroom_161805`): Supabase shim → **556 migrations in one ordered pass, 551 applied
(493 platform + 58 SVaaN), 5 failing on `pg_cron`/`pgsodium` only, 0 repo defects** → apply-order
shape `PD`, no interleaving → grant bridge → **976 pgTAP assertions, 0 failing, across 25 suites,
every suite matching its declared plan** → **421 vitest** → `CLEAN-ROOM VERDICT: PASS`.
`bash scripts/apply-reverse-rehearsal.sh`: the 58 apply, reverse to the platform baseline exactly,
and re-apply identically. **REHEARSAL VERDICT: PASS.**

Those counts are a measurement with a date and a database name on it, not a headline. They go up
every time a lane lands. The script is the authority; this paragraph is its transcript.

Three things about that sentence are newly true and were not true on 22 August:

1. The Supabase shim it reads **is in the repository**. Until 23 Aug the script read it from `/tmp`,
   so every earlier "reproduces from an empty database" held only on this Mac.
2. The pgTAP step **checks that a suite ran**, not that some assertions passed. It previously passed
   a suite that died after 2 of 9 assertions. Proved by making it fail on purpose.
3. `tsc` exits 0 having actually run. It had been exiting 194 with empty output, which is not a pass.

This matters more than any feature below: for two days the verification was not verifying.

---

## 1 · Digital LR creation and pickup, end to end · **substantially built, under named assumptions**

**Exists.** The LR spine (`migrations/sql/009`), a 12-state machine (`lrStateMachine.ts`, 166 tests),
the ops desktop (booking inbox, draft-LR form, control tower, LR detail · `packages/ui-harness/src/ops`,
browser-verified in `docs/evidence/2026-08-22-ops-desktop/`), ten ops commands, and the three field
modules proven on a device against the real schema (`docs/evidence/2026-08-22-device-walkthroughs.md`):
pickup → airport weight → MAWB → delivery → POD, each writing real rows and emitting real events.
The field app now speaks **Tamil and Hindi** and has a night mode for the airport floor
(`docs/evidence/2026-08-23-mobile-w4/`, 104 unit tests).

**A UAT today could** create a booking, convert it to a draft LR, assign a driver, and have that
driver complete the pickup on a phone with no signal, watch it sync, and follow the shipment to POD.

**Still needed.** Supabase Auth in place of the demo sign-in (**T-1602** · needs the founder's
Supabase project; PLT reduced this to one resolution change). Certification on a **physical handset**
(**AT-MOBF-016**, pack prepared, needs a device). And `npx expo prebuild -p ios --clean` before any
device build, or night mode ships dead: the app stays light on a dark phone because
`ios/TrizelField/Info.plist` carries `UIUserInterfaceStyle: Light`, and `ios/` is git-ignored, so no
commit can fix it.

**Assumed, not answered.** ASM-01 the LR grain, ASM-02 one LR to one master, ASM-10 the numbering
format. Each is a config key with a named swap point (`docs/14`), not a rebuild.

**Newly true, and newly false.** Since wave 8 opened, `BLIS/{branch}/{yy}/{seq6}` is **that
tenant's row** rather than the product's default (migration 096). And three operational screens
that this criterion assumes are **absent at this commit**: customer create-and-edit, master
shipment list and detail with MAWB entry, and driver and vehicle management. Three wave-8 lanes are
building exactly those in parallel; nothing above counts them. Until they land, every customer,
driver and vehicle a UAT touches is seeded and cannot be added by the tester.

---

## 2 · Pre-alert generated from MAWB and dispatched · **built; waiting on one founder action**

**Exists.** MAWB entry emits `PRE_ALERT_GENERATED`; the outbox processor groups per-LR events into
one document per master, resolves recipients from `notification_configs`, renders per
`docs/pre-alert-template.md`, and writes dispatch rows. The **destination agent** — a recipient the
proposal names and nothing modelled — now exists as a contact kind. Proven from empty: two masters,
one document each, four customer dispatches plus one destination-agent dispatch, the agent copy
carrying every LR and each customer copy only its own.

**A UAT today could NOT do this unaided.** MAWB entry, the outbox run and the pre-alert document
have **no screen**: the field app enters the MAWB, and the rest is reachable only over HTTP. What an
operations person can do on a screen is configure who is told what (Administration, Notifications)
and see `Pre-alert generated` on the shipment's own timeline. `docs/17` UAT-05 and UAT-06 are
written to that limit, and UAT-06 is marked as an observed demonstration rather than a scenario the
tester performs.

**Still needed.** **A verified sending domain** (**AT-DEV-003**, founder). Until it is set, the Resend
adapter refuses and the dispatch is **held**, not failed — so nothing is lost on the day it is wired.

---

## 3 · Customer invoice, accurate, with correct GST · **built end to end**

**Exists.** Charges and costs auto-populate from rate cards at LR creation (COM: 93 auto-rated lines,
every one carrying its `rate_source`; an override requires a reason, enforced by database CHECK).
GST determination is rate-agnostic with the 18% slab in exactly one config key. Invoices carry every
mandatory Indian field, SAC per line, disbursements at zero, total in words, IRN-ready payload.
Provision and AR tracking, receipts, ageing, and **credit notes** all exist. The invoice renders to
**A4** and a customer can download it.

**Measured:** `BLIS/INV/26-27/00001`, intra-state, taxable ₹2,966 + CGST ₹266.94 + SGST ₹266.94 +
a ₹150 zero-GST disbursement = **₹3,649.88**. Gross profit computes from both resolved halves:
revenue ₹12,726 − cost ₹7,944 = **₹4,782 at 37.58%**.

**A UAT today could** price a shipment automatically, issue an invoice, print it, take a part
payment, age it, and correct it with a credit note that reverses the GST and restores the PO
balance, **over HTTP**. Not on a screen: see the finance-screen gap below.

**What wave 7 changed.** The customer's GSTIN is now a **real, constrained column** with a format
CHECK rather than a JSONB blob a seed script wrote (migration 070), and a tax invoice with no
recipient GSTIN is **refused** rather than rendered blank. The supplier's own identity moved out of
a demo seed into `public.seed_default_supplier_identity()` (076), which the tenant-creation path calls, and
the placeholder banner now takes **two** conditions to clear: `show_placeholder_banner = (not
identifiers_verified) OR is_placeholder`. Before that, flipping one flag removed the strip from a
document still carrying an invented GSTIN. Migration 096 did the same for the document series:
`BLIS/INV/…` was the shipped default and a second tenant inherited it onto its own tax invoices.

**Still needed.** **Real supplier GSTIN, PAN and CIN** (founder). Until they are typed on the
Settings screen **and** `supplier.identifiers_verified` is set, every generated document carries a
red **PLACEHOLDER REGISTRATION NUMBERS · NOT A VALID DOCUMENT** strip and a print-surviving
watermark. A GSP for actual IRN filing is ASM-08, unchosen. Refunds are not modelled. No customer is
notified of a credit note.

**And the honest gap this section did not previously state: there is no finance screen.** Raising
an invoice, issuing it, recording submission or courier, entering a receipt, raising a credit note
and cancelling a draft all exist, are proven by 66 vitest and 70 pgTAP, and are reachable **only
over HTTP**. The accounts seat has a sign-in and a reports view and no place to work. This is the
largest distance in the product between "built" and "assessable".

---

## 4 · Customer portal live · **built, and one screen short of complete**

**Exists.** Booking request wired to the same path ops uses, live tracking, and document access.
The customer-safe projection is a **separate read model**: no monetary column of the buy side
anywhere, no foreign key into an operational table, read grant only. Its pgTAP sweep covers **all
223 relations** as a customer session and, the part that matters, **first proved it could find the
cost rows as an operator** before being trusted to report finding none.

**Corrected 23 Aug.** This section previously said the finance view exists. The *data* does: the
server answers with invoices, credit notes, PO balances, totals and ageing buckets. **No screen
consumes it** and none is wired. A customer cannot see an invoice amount, an outstanding balance or
a PO balance anywhere in the portal today.

**A UAT today could** have a Broekman customer sign in, request a booking, track it, download the
lorry receipt, air waybill record, tax invoice and POD, and see their outstanding balance and PO.

**Still needed.** Notification preferences are **ops-managed** (DEC-26, reversible by one config key).
Refunds. A customer onboarded as a *personal* account cannot hold a portal at all — customers must
be team accounts.

---

## 5 · All 13 reports from live data · **built**

All thirteen the proposal names, on a reporting projection that never reads an operational table,
with a guard that runs on every request and answers 500 naming the offending relation. **10 of 13 are
defined from Broekman's own brief** (`docs/trizel_lsp_domestic_scope.md` §19.1-19.3) rather than
inferred. Three assumptions are recorded in the catalogue **and shown on the screen that uses them**.

**Still needed.** **A sample consolidated invoice from Broekman** — their prescribed format was never
supplied, so the content is built and the layout is not a facsimile. Export and scheduling are
deliberately unbuilt: no client source (`docs/15` §B).

---

## 6 · Operations team confirms readiness · **one of the three parts now exists**

A UAT needs three things: **scenarios**, a **staging environment Broekman can log into**, and a
**booked window**.

**Exists.** The scenarios. `docs/17-uat-script.md`, 19 scenarios across the five built criteria,
each with the seat that performs it, the precondition, the steps with the exact button labels, the
observable result, **and what a failure looks like**. Every one is grounded in a screen or an
endpoint that exists; nothing was written from the proposal. Its **Section H** is the more useful
half: twelve things a Broekman operations person would reasonably expect to do and cannot today,
worst first, each with the reason.

**Does not exist.** A deployed environment with an address and a login (**AT-DEV-006**, now `READY`
rather than blocked, and gated in practice on **D-HOST**, §7). And a booked window with a named
Broekman tester.

**What the scenarios found, which is why writing them was worth more than the writing.** Four
capabilities are built, proven and **have no screen at all**, so no operations person can accept
them unaided: the whole finance chain (§3), MAWB entry, the pre-alert document, and the outbox run.
A fifth, the portal finance view, has a server answer and no consumer (§4). Criterion 6 cannot be
satisfied for those by any amount of environment work: they need a surface, not a deployment.

---

## 7 · What is holding the rest · **16 blocked tasks, and not one of them is Nagi**

**Measured 23 August from `nerv/data_atomic.py`, not carried forward from the last version of this
document.** 160 atomic tasks: **102 DONE · 36 BACKLOG · 16 BLOCKED · 6 READY.**

### What this section used to say, and why it was wrong

It said **"Nagi · repository access · 15 tasks, the largest single blocker in the programme"**, and
that **31** tasks were blocked across four owners. Both are void.

The founder corrected the premise on 23 August (`docs/08`, decision log): **the team that built the
Trizel platform is SVaaN's and the code is SVaaN's**, so there was never a third party to ask. The
`trizel-ai-develop` export was complete code missing only its `.git`, stripped by the iCloud copy.
The repository now exists, the domestic module is landed on it, and the clean-room was re-run from
inside it. `D-GIT` was retired and replaced by **`D-HOST`**. The drafted access email is void and
marked so.

> **Still stale elsewhere, and worth closing.** `docs/08` §1's blocker table continues to carry the
> row `D-GIT | Repo hosting for the build | OPEN, gates 52 atomic tasks`, while that same document's
> own decision log records the retirement twice. The table is the part people read first.

### `D-HOST` · what is actually in the way, verified rather than assumed

Verified directly against the repository and its remote on 23 August:

| Checked | Found |
|---|---|
| Is there a git remote? | **Yes.** `https://github.com/sairamamurthy5/trizel-ai.git`, private |
| What is pushed to it? | **One branch: `domestic/phase-1a`.** That is all |
| Where is the domestic work? | On that branch. `main` locally is **one commit**, the platform as it was handed over, carrying **none** of it |
| Do `qa` and `develop` exist? | **No.** Neither locally nor on the remote |
| What does `supabase-deploy.yml` watch? | Pushes to `main`, `qa` or `develop` touching `apps/web/supabase/migrations/**`. **Those branches are absent from the remote, so it cannot fire** |
| Does any CI run? | **No.** Every workflow run on the remote returns `startup_failure` in under a second, including Dependabot's own dynamically generated runs, which no file in the repository controls. Repository-level Actions are enabled (`enabled: true, allowed_actions: all`), so **the cause is above the repository** |
| Is there a Supabase project? | **No.** The workflow resolves `SUPABASE_PROJECT_ID` / `SUPABASE_ACCESS_TOKEN` / `SUPABASE_DB_PASSWORD` per GitHub Environment; until those exist, `supabase link` fails and nothing applies |

Two consequences follow, and they are different from each other:

1. **The deployment hazard is double-held.** 58 domestic migrations sit under a workflow that runs
   `supabase db push`. Nothing can fire, because the branches it watches do not exist **and** no run
   can start. That is safety by accident, not by design. Promotion order is decided (develop, then
   qa, then main) and the runbook is `domestic/docs/PROMOTION.md`; the first application on each
   environment goes through a watched manual dispatch, not a push.
2. **Three of the six `READY` tasks cannot be satisfied even once a branch is pushed.** "Make the
   RLS suite a merge-blocking check" needs a check that executes. Today none does.

### The six `READY` tasks, and what each is really waiting for

| Task | What it is | Really waiting on |
|---|---|---|
| `AT-DEV-006` | **The staging environment Broekman logs into for the UAT** | a pushed branch + a Supabase project. **This is criterion 6's blocker** |
| `AT-DEV-007` | CI/CD: build, test, migrate, deploy, with a rehearsed rollback | a runner that starts |
| `AT-DEV-008` | RLS tests as a merge-blocking check | a runner that starts |
| `AT-WEBQ-008` | the full RLS suite wired in as a required gate | a runner that starts |
| `AT-PLTX-012` | land PLT-05/06/07 in the hosted repository with checks green | a pushed branch |
| `AT-SVC-012` | add the domestic document types to the versioned store | nothing external. **Workable now** |

> **Their recorded text is stale.** Four of these six still read "gated on D-GIT" or "the working
> copy is an iCloud export with no `.git`" in their own action and evidence fields. The status is
> right; the sentence beside it is three days old.

### The 16 blocked, by who is actually holding them

**Founder · external accounts and clocks · 11.** `AT-DEV-011` D-U-N-S · `AT-DEV-012` Apple Developer
organisation · `AT-DEV-013` Google Play organisation · `AT-DEV-015` signing keystore and iOS
certificates · `AT-DEV-003` **a verified sending domain** · `AT-DEV-004` Sentry and Grafana ·
`AT-DEV-005` the production Supabase project · `AT-CRIT-011` a privacy policy at a public URL with
counsel review · `AT-WEBQ-002` rotating the committed Gemini key · `AT-PLT-002` real authentication
in the mobile app, which needs Supabase credentials · `AT-PLT-008` verifying the invite flow, which
needs Docker or the Engine.

The first four are one chain, and it is the longest clock in the programme: **D-U-N-S, then the
Apple and Google organisations, then signing keys, then a device build.** Each queue is measured in
days to weeks and none has started. **Nothing else in this document has a lead time SVaaN does not
control.** Starting them costs nothing; starting them late costs the date.

**Founder · one decision · 1.** `AT-DEV-016`, the distribution channel (`DEC-17`), which the four
above feed into.

**Needs a physical device · 1.** `AT-MOBF-016`, certification of the three field modules on a real
handset: airplane mode end to end, app kill mid-queue, reboot mid-queue, a real camera, a real
background scheduler. The pack is written. No device, no signature, no store account.

**Broekman · 1.** `AT-OPS-016`, the BLIS LR-numbering convention. No source we hold documents it, so
`ASM-10` stands and appears on every document a tester will look at.

**An open client question · 1.** `AT-WEBQ-006`, the cross-tenant pgTAP pack, recorded as blocked on
`Q-04`. **Its evidence is stale**: it says 14 of its 15 target tables do not exist yet. They do, and
most now carry cross-tenant suites. This one should be re-measured rather than left blocked.

**SVaaN · 1.** `AT-SVC-008`, the email dispatch adapter. Recorded `BLOCKED` with no blocker named;
it is in fact waiting on `AT-DEV-003`, the sending domain, and should say so.

### What that leaves

**Nothing on the critical path to a working demonstration is blocked by anyone outside SVaaN.** What
is blocked is everything that turns a working demonstration into something a client can log into,
be notified by, or install: hosting, a runner, a mail domain, and four external registrations.

## 8 · What is demo scaffolding and must never be mistaken for product

- `packages/demo-api/` — the mobile and web client's server half. Replaced by Next.js route handlers
  in the real app. It is not a product API.
- `field_personas` — a demo sign-in table. **As of wave 5 it is no longer an authorisation table
  anywhere**; authorisation is real platform roles and permissions. It still backs demo sign-in.
  *Since 13 Nov 2026 (TRZ-322): a production build of the demo API (`NODE_ENV=production`) refuses every
  demo sign-in route with 404; the one-time code is drawn fresh per request (no fixed code); and a production
  build of the desks starts with empty sign-in fields, so no demo seat or secret is in its bundle.*
- `scripts/seed-demo*.sql` · fixtures. Every customer, LR, invoice and person in a screenshot is
  seeded. Since migration 096 the seed **provisions both demo tenants through the product's own
  tenant-creation path** (`public.trz_provision_tenant`) rather than seeding configuration beside
  it, so tenant one is created the way tenant two would be.
- The supplier registration numbers are **invented** and gated behind a config key.
- `packages/ui-harness/` — screens built to prove behaviour, not the production web app.

---

## 9 · The three security findings that belong in the disclosure

1. **`public.locations` is world-writable, platform-wide.** Insert, update and delete permitted for
   any authenticated user against any tenant's rows · verified directly in `pg_policies`. Not closed:
   the blast radius is the platform, not our module. An assertion now fails **the day someone fixes
   it**, so it cannot be closed silently.
   *Closed 12 Nov 2026 by `dom143` (TRZ-098): a direct write needs `is_super_admin()`, the admin
   actions require a super admin, and LOC-01 now asserts the gate.*
2. **The committed Gemini API key**, still live in the platform's history (BLK-06).

3. **`public.seed_default_supplier_identity()` is a cross-account write primitive.** It is
   `SECURITY DEFINER` and granted to `authenticated`, and it takes any account id, so **any
   signed-in session can write the twelve `supplier.*` rows into any account that has none**. It is
   bounded: it writes only the marked placeholder and never overwrites, so it cannot change a
   tenant's real registrations. It is still a write into another tenant's configuration. Found
   while building the tenant-creation path; `trz_provision_tenant` carries its own gate so it is
   not reachable *through* provisioning, and the underlying function is unchanged.
   `migrations/tests/cfg_tenant_settings.test.sql:281` records migrations 004 and 011 as
   `SECURITY DEFINER` and therefore exempt from the 075 write gate. **They are `SECURITY INVOKER`;
   only 076 is definer.** Its `SEED-01` passes because every key already existed, so
   `on conflict do nothing` offered no row to the policy. `rdy_tenant_provisioning.test.sql`
   `GATE-01` asserts the real behaviour on an account that is still empty.

   > **Closed, recorded 3 Nov 2026 (TRZ-099).** dom097 (23 Aug) made the function `SECURITY INVOKER`,
   > so migration 075's `tenant_settings.manage` policies decide what it writes, as they do for the
   > other seeders and the provisioner. `migrations/tests/cfg_supplier_identity_cross_tenant.test.sql`
   > is the cross-account test: the owner of one tenant seeding a fresh second tenant is refused with
   > `42501` and nothing is written, and with dom097 undone the same test goes red. `authenticated`
   > keeps EXECUTE on purpose: the provisioner is INVOKER and calls the function as its caller, so a
   > direct call can write only where provisioning could. The paragraph above is kept as written.

And one finding that was ours, now closed, worth stating because it shows what the audit missed:
until 23 August **no SVaaN policy referenced `has_permission`** — we had built tenant isolation and no
authorisation. A driver seat could read 4 vendor rate cards, 122 cost lines and 8 customer invoices.
The confidentiality census did not catch it because it asked whether a *customer-facing path* leaked
cost, and a driver is not a customer. **An exhaustive proof is only exhaustive along the axis chosen.**
