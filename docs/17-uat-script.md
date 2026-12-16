# 17 · User acceptance test script · Trizel domestic air freight

> **Re-baselined 30 October 2026 (TRZ-111)** against the merged tree at `2e53508` and the Requirements and Alignment
> Workbook v0.3 (20 October 2026), for requirements 1A-OPR-006 and 1A-DAT-010. Each Section H item now
> carries an **OPEN** or **CLOSED** status with evidence, and §5 maps every scenario to its go-live
> criterion and backlog items. The scenario text below is otherwise unchanged from 23 August.

**23 August 2026 · prepared material, not sent to anyone.** Go-live criterion 6 is "the operations
team confirms readiness". A confirmation needs something to confirm *against*. This is that
document: the scenarios an operations person executes, in order, with the result each one must
produce and the exact shape of each failure.

**Every scenario here is grounded in something that exists.** Nothing below was written from the
proposal or from a plan. Where a scenario would need a screen, a command or an account that does
not exist today, it is not in Sections A-F. It is in **Section H**, with the reason. Section H is
the more important half of this document, and it should be read first by anyone deciding when to
book the window.

**Standing footing, unchanged.** Broekman has not signed. Nagi has not said yes. Nothing here has
been sent to anyone; all external contact is the founder's, on the founder's timing.

---

## 1 · How to read a scenario

Each one carries six things:

| | |
|---|---|
| **Seat** | who performs it. A seat is a signed-in role, not a person's name |
| **Precondition** | what must already be true. If it is not, the scenario has not failed, it has not started |
| **Steps** | exactly what is clicked or typed. Button labels are quoted as they appear |
| **Pass** | the observable result. Something visible on a screen or a printed page, never "it worked" |
| **Fail** | what a failure looks like. **A scenario whose every step says "it works" cannot fail, and a UAT made of those confirms nothing** |
| **Runs under** | the demo assumptions it depends on, by ASM number (`docs/14`). A scenario that runs under an assumption is testing our implementation of a guess, not the client's rule |

**A scenario is PASS, FAIL or NOT RUN.** There is no partial. A scenario marked **Retired** in §5 is out
of Phase 1 and is not run. A FAIL is recorded with the screen it
happened on and what was on it; a screenshot is worth more than a sentence.

**Record the LR numbers, invoice numbers and reference codes you create.** They are the evidence
that the scenario was run, and the only way to reconstruct a disagreement afterwards.

---

## 2 · Before the window · what must be true

| | Owner | State today |
|---|---|---|
| A staging environment the client can log in to (1A-PLT-012) | SVaaN + founder | **Does not exist** (30 Oct). See Section H, H-01 |
| A seeded demonstration database | SVaaN | Exists. `domestic/scripts/cleanroom-verify.sh` builds it from empty in under a minute |
| Named test seats with passwords | SVaaN | Demo seats exist, listed in §3. Real sign-in seats for every role are provisioned for the system test on `develop`, which does not exist yet (H-01) |
| The system test on `develop` (V6) passed and the performance run done; no open S1 or S2, every S3 dispositioned | SVaaN | Not started. With no `develop` the gate is recorded Blocked (`domestic/docs/test-strategy.md` section 4) |
| Named testers from operations, finance and the airport team, and the authorised signatory | Broekman (Business Head, OQ-098) | Not yet named (30 Oct) |
| A booked UAT window | both | Planned for weeks 10 and 11 of the client's 12-week plan, which is not yet signed (GAP-C32) |
| Real sample data and documents (1A-DAT-010), signed off by the client as representative; the client's masters, active rates and live POs loaded, with no history (OQ-095, OQ-096) | Broekman, then SVaaN | Six sample files supplied; the numbering convention, real PO data and a representative month of shipments are still owed. Nothing is loaded, because there is nowhere to load it (H-01) |

UAT starts only when every row above is met and the result is recorded in the run record before the
first scenario (`domestic/docs/test-strategy.md` section 4, "Promote to `qa` / UAT entry").

**Every customer, shipment, invoice, driver and person in this script is invented seed data.** Not
one row came from Broekman. The names are Broekman-shaped so the screens read naturally; they are
not Broekman's customers and the numbers are not Broekman's numbers.

---

## 3 · The seats

Sign-in is **username and password on a demo sign-in table**, not the real login. It resolves the
seat server-side and every read and write below runs under that seat's own permissions, so the
refusals in Section F are real refusals. It is still demo sign-in: `T-1602` replaces it with the
platform's own authentication, and until then **do not judge the sign-in screen**: it is not the
one that ships.

| Seat | Sign-in | What it is | Screens it reaches |
|---|---|---|---|
| Operations desk | `priya` / `ops` | the person who converts bookings and runs the board | Ops desktop |
| Operations desk (2) | `ops` / `control` | a second operations seat | Ops desktop, Reports |
| Management | `deepa` / `board` | the seat the client brief §21 describes as running the business | Administration (all eight tabs), Reports |
| Accounts | `raghav` / `ledger` | finance | Reports |
| Billing | `meena` / `invoice` | the invoice seat | Finance desk (H-04 closed) |
| Driver | `ravi` / `pickup` | field, handset | Field app only. No driver seat in Phase 1; see UAT-16 in §5 and H-02 |
| Airport team | `anita` / `airport` | field, handset | Field app only |
| Delivery team | `suresh` / `deliver` | field, handset | Field app only |
| Customer | `coastal` / `portal` | Coastal Polymers, a customer of the tenant | Customer portal |
| Customer (2) | `kaveri` / `portal` | Kaveri Instruments, a different customer | Customer portal |

Five browser surfaces, each a separate address:

| Surface | Address |
|---|---|
| Operations desktop | `/ops.html` |
| Customer portal | `/portal.html` |
| Reports | `/rpt.html` |
| Administration | `/admin.html` |
| Finance desk | `/fin.html` (added after 23 August) |

Standing them up and pointing them at one server is SVaaN's job before the window, not the
tester's. **They are proving harnesses, not the product's own web application**: the screens are
real, driven against the real database with real permissions, but the shell around them is not what
ships. Judge the behaviour, not the chrome.

---

## 4 · The demonstration fixtures this script names

| | |
|---|---|
| Tenant | **Broekman Demo**, plus a second tenant **Other LSP Demo** used only to prove separation |
| Customers | `DEMO-C1` Sample Industries · `DEMO-C2` Southern Textiles · `DEMO-C3` Coastal Polymers · `DEMO-C4` Kaveri Instruments · `DEMO-C5` Bharat Forge Components · `DEMO-C6` Salem Steel Traders · `DEMO-C7` Nilgiri Precision |
| Bookings waiting | `PT-PO-2026-031` · `BRK-PO-2026-014` · `ST-PO-0092` |
| LR series | `BLIS/MAA/26/……`. Seeded fixtures occupy `001003`–`001024`, so the first LR created during the window is **`BLIS/MAA/26/001025`** |
| Invoices | `BLI/26-27/009001`–`009010`, plus `BLC/26-27/009001`, one credit note. The series is `BLI/{fy}/{seq6}` and `BLC/{fy}/{seq6}` (16 characters, the GST limit); the counters continue after the seeded numbers, so the first invoice issued during the window is **`BLI/26-27/009011`** and the first credit note **`BLC/26-27/009002`** |
| Receivables | Broekman Demo keeps its receivables **outside Trizel** (decision OQ-061): the setting *Receivables, receipts and ageing are kept in Trizel* is **off** in the seed. The other demo tenant leaves it on. With it off the reports seat sees **twelve** reports and no Outstanding report, the finance desk's register is **Invoice submission** with no receipts, ageing or balance columns, and the customer portal shows invoices, credit notes and PO balances but **no balance owed**. Every script below is written for the tenant as seeded (switch **off**); where the switch changes what you see, a separately labelled **variant** says what a tenant with it on sees. To run a variant on Broekman Demo: Management seat, Administration, Settings, group **Finance**, turn the setting on; **turn it off again afterwards** |
| Blanket POs | `PO-BF-2026-021` ₹20,000 (84.6% drawn) · `PO-SS-2026-007` ₹8,000 (45.75%) · `PO-NP-2026-031` ₹60,000 · `PO-CP-2026-021` ₹30,000 |
| Flights | `AI-505`, `6E-332` and others, some with a MAWB, some without |

---

## 5 · Re-baseline · 30 October 2026 · scenarios, go-live criteria and backlog

### Go-live criteria

The six criteria of 1A-OPR-009, as the client's 20 October answers changed them:

| # | Go-live criterion | Scenarios here |
|---|---|---|
| C1 | LR and pickup end to end on real shipments | UAT-01 to UAT-04 |
| C2 | Pre-alert correctly generated and sent by WhatsApp and email (1A-NOT-005) | UAT-05, UAT-06 |
| C3 | Accurate GST invoice (live IRN) | UAT-07 to UAT-09 |
| C4 | The minimum read-only portal (1A-PRT-001) | UAT-11, UAT-12 (UAT-10 retired) |
| C5 | The seventeen reports from live data (1A-REP-001) | UAT-13 to UAT-15 |
| C6 | Operations confirms readiness | UAT-16 to UAT-19, and the signed sheet in Section I |

C1 and C5 say real shipments and live data. Every scenario below runs on invented seed data, so a PASS
here counts toward them only once 1A-DAT-010 is met and H-01 is closed.

### What changed in scope on 20 October

- **The customer portal is read-only in Phase 1** (1A-PRT-001): no booking requests and no finance
  view. UAT-10 (a customer raises a booking request) is **retired** from Phase 1 acceptance. It stays
  below for reference and is not run. See also H-06.
- **17 reports, not 13** (1A-REP-001). Thirteen are built: the catalogue in
  `apps/web/supabase/migrations/20260823140034_dom042_report_definitions.sql` holds thirteen rows, and
  later migrations only update them. The four not built are the tonnage report (1A-REP-005), the
  accrual report (1A-FIN-021), master-level and customer-wise gross profit (1A-GP-005) and the finance
  dashboard with job-level P&L (1A-REP-007). The Gross Profit report can already roll up by master
  shipment (dom110); report 16 is still counted as not built, because 1A-GP-005 asks for gross profit
  captured at master level and apportioned to customers by chargeable weight.
- **Every report needs export to Excel or CSV and scheduled email delivery** (1A-REP-003). See H-08.
- **"Outstanding" now means issued but not yet acknowledged**, because receivables live in CargoWise
  One (1A-REP-001). UAT-09 and UAT-15 still read it as an unpaid balance with ageing brackets.
- **Place of supply is decided**: the state of the billed customer's GSTIN (1A-FIN-005). See UAT-08 in
  the map.
- **Phase 1 treats every driver as a vendor driver** (1A-OPS-001 deferred). Vendor drivers use a job
  link with no account (1A-IAM-003). See UAT-01 in the map.
- **New Phase 1 areas have no scenario here yet:** live e-invoicing (IRN, GSP), the CargoWise One push,
  two-way WhatsApp (TRZ-206, TRZ-207, TRZ-210), the vendor-driver job link (TRZ-229), accruals and P&L,
  several GSTINs, branch scoping, billing modes and PO selection. Their scenarios are the 20 October
  additions, linked from TRZ-257.

### Scenario map

Every scenario is executed under TRZ-118 (UAT execution with Broekman); its entry criteria (§2) are
prepared under TRZ-125 (UAT readiness: users, window, entry criteria; a register row with no GitHub
issue). The build item is the backlog item that puts the scenario's screens on the promoted desk
(CR-42, 28 October: the desks are promoted, not ported into `apps/web`) or, for the portal, builds it.
The QA item acceptance-tests that desk before UAT: TRZ-138 for operations, admin and import, TRZ-139
for finance, reports, portal and field.

| Scenario | Go-live criterion | Build item | QA item | Phase 1 status |
|---|---|---|---|---|
| UAT-01 · Booking → numbered LR with a driver | C1 | TRZ-034; TRZ-210, TRZ-229 for the vendor driver | TRZ-138 | **Changed.** The LR half stands. Step 6 assigns an own driver and vehicle from the fleet list, which Phase 1 defers (1A-OPS-001); the pickup goes to a vendor driver on WhatsApp and the job link instead |
| UAT-02 · A whole flight departs | C1 | TRZ-034 | TRZ-138 | Kept |
| UAT-03 · The board says what needs a decision | C1 | TRZ-034, TRZ-035 | TRZ-138 | Kept |
| UAT-04 · The audit trail | C1 | TRZ-034 | TRZ-138 | Kept |
| UAT-05 · Who gets told what | C2 | TRZ-035, TRZ-211; TRZ-060, TRZ-206 for sending | TRZ-138 | **Changed.** The pass line "WhatsApp appears as a column that is visibly disabled, with the reason stated" is superseded: migration dom108 (`20260823195002_dom108_whatsapp_dispatch_shape.sql`) makes WhatsApp an enabled channel, so the grid offers it as a real choice and only sending waits (H-05). Defect to raise against TRZ-035 and TRZ-211: the grid labels every channel other than in-app "Email" (`domestic/packages/ui-harness/src/admin/Notifications.tsx`), so the WhatsApp column header reads "Email" |
| UAT-06 · MAWB → pre-alert | C2 | TRZ-034, TRZ-190; TRZ-060, TRZ-206 for sending | TRZ-138 | **Changed** from an observed demonstration to a scenario the tester runs. The MAWB can now be typed on the ops desk's master-shipment screen (H-03 closed), so the tester can run it unaided instead of observing it. Nothing is sent yet (H-05) |
| UAT-07 · The placeholder strip | C3 | TRZ-035 | TRZ-138 | Kept |
| UAT-08 · The customer's invoice and its GST | C3 | TRZ-039, TRZ-036, TRZ-037, TRZ-070, TRZ-181, TRZ-217 | TRZ-139 | **Changed.** C3 now needs a live IRN; `ASM-08` (no provider) no longer meets it, and the live IRN scenario is a 20 October addition. The place-of-supply note in the scenario is settled by 1A-FIN-005 (billed customer's GSTIN state), while the build still decides from the LR's origin and destination states (`domestic/packages/domain/src/invoiceService.ts`); TRZ-070 changes it. No step uses a portal finance view |
| UAT-09 · A credit note reverses | C3 | TRZ-036, TRZ-037, TRZ-038, TRZ-039, TRZ-182 | TRZ-139 | **Changed.** The Fail line "an issued invoice can be cancelled" no longer holds as written: an issued invoice may be cancelled through the approved process within the 24-hour e-invoice window, and only after that is a credit note the only instrument (1A-FIN-013). The scenario also signs in as `coastal` but checks DEMO-C7 (Nilgiri); use one customer throughout. The finance half runs on Reports and the customer half on the portal's documents; no step uses a portal finance view (H-06). A credit note can now also be raised on the finance desk (H-04) |
| UAT-10 · Portal request → operations inbox | C4 | TRZ-039 (read-only, no booking request) | – | **Retired** (portal read-only, 20 October) |
| UAT-11 · A customer sees their own only | C4 | TRZ-039 | TRZ-139 | Kept |
| UAT-12 · Four documents, honest sentences | C4 | TRZ-039 | TRZ-139 | Kept. The four documents are the ones 1A-PRT-001 names |
| UAT-13 · Reports, each sourced | C5 | TRZ-038; TRZ-191 (tonnage), TRZ-218 (accrual), TRZ-221 (master-level gross profit), TRZ-226 (finance dashboard, 1A-REP-007), TRZ-225 (report specifications) | TRZ-139 | **Changed:** 17 reports, 13 built, 4 not yet built (above). The "13-versus-8" note in the scenario is superseded by 1A-REP-001 |
| UAT-14 · A filter narrows | C5 | TRZ-038 | TRZ-139 | Kept |
| UAT-15 · Gross profit rolls up | C5 | TRZ-038, TRZ-063, TRZ-221 | TRZ-139 | **Changed.** Steps 1–5 stand. Step 6 and its pass line (four ageing brackets on Outstanding) are out of Phase 1: Outstanding now lists issued but unacknowledged invoices, and receipts and ageing stay in CargoWise One (1A-REP-001, 1A-FIN-018, 1A-FIN-019) |
| UAT-16 · A field seat reaches almost nothing | C6 | TRZ-035, TRZ-247 | TRZ-138 | **Changed.** The Driver seat (`ravi`) does not exist in Phase 1: drivers are vendor drivers on a job link with no account (1A-IAM-003, 1A-OPS-001). Run the scenario as the Airport team seat instead, whose expected results differ: it holds **4** permissions, not 2 (`shipments.view`, `shipments.weigh`, `shipments.mawb`, `shipments.flight`; migration dom061), and **7 of the 8** Administration tabs are disabled for it. Administration now has **eight** tabs, not six: Customers and Fleet were added (`domestic/packages/ui-harness/src/admin/App.tsx`). Both are closed to the field seats too (`domestic/docs/evidence/2026-08-23-customers/09-driver-no-customers-tab.png`, `2026-08-23-fleet/08-driver-cannot-reach-fleet.png`) |
| UAT-17 · Operations cannot change registrations | C6 | TRZ-035 | TRZ-138 | Kept |
| UAT-18 · Management seats a person | C6 | TRZ-035 | TRZ-138 | **Changed.** Steps 2 and 4 use the driver and Delivery team seats, which are not in the client's decided role catalogue (1A-IAM-003: Airport team and the vendor driver only); use catalogue seats. The seat names follow that catalogue, which is not yet mapped to the build's roles (GAP-S01) |
| UAT-19 · Reference data is editable by its owners | C6 | TRZ-035, TRZ-045 | TRZ-138 | Kept |

### Where the text below is now out of date

The scenario bodies are left as written on 23 August. Besides the map above:

- **Section B and Section C introductions** still say the pre-alert and the invoice have no screen.
  Both now do: read H-03 and H-04.
- **§3** describes the proving harnesses and their demo sign-in. Under CR-42 the scenarios run on the
  promoted desks with real sign-in once their build items land.
- **Section G, item 6** says export and scheduling were not asked for. Workbook v0.3 asks for both
  (1A-REP-003); see H-08.
- **§4 fixtures and the scenario preconditions** name seeded demonstration records (invoice `BLI/26-27/009010`,
  PO `PO-BF-2026-021`, LR `BLIS/MAA/26/001025` and others). UAT on `qa` runs on Broekman's own masters,
  active rates and live POs with no history (`domestic/docs/test-strategy.md` section 4), so those
  records will not exist there. Each scenario's precondition is re-pointed to a record from the UAT data
  pack before the window (TRZ-125).
- **The Appendix row for `ASM-01`** still lists UAT-10, which is retired.

---

# Section A · Criterion 1 · digital LR creation and pickup

## UAT-01 · A booking becomes a numbered lorry receipt with a driver on it

**Seat** Operations desk (`priya` / `ops`) · **Surface** Ops desktop

**Precondition** `ST-PO-0092` is in the Bookings inbox with status *Waiting*.

**Steps**
1. Sign in. The board opens on **Control tower**.
2. Click **Bookings** in the header. Note the count on the badge.
3. Find the row for `ST-PO-0092` and click **Convert to LR**.
4. Read the form before typing. Consignor, consignee, route, cargo and the customer's own
   references should already be filled in from the booking.
5. In **Cargo**, add a package line: 15 pieces, 120 × 80 × 60 cm, Pallet.
6. In **Pickup · driver and vehicle**, choose driver **Murugan T** and vehicle
   **TN 09 CZ 7781 · Tempo**.
7. Watch the submit button. Its label changes when both are chosen.
8. Click **Create LR and assign the driver**.

**Pass**
- Before submitting, the form shows a read-only panel reading **"Will be `BLIS/MAA/26/……`"** under
  the label **"Numbering assumed · ASM-10"**.
- The submit button reads **"Create LR and assign the driver"** once a driver *and* a vehicle are
  chosen, and **"Create the LR"** when either is left on *Assign later*.
- On submit the screen moves to the new LR, numbered **`BLIS/MAA/26/001025`**, at status
  **Assigned**, showing the driver and vehicle you chose.
- The Bookings badge drops by one, and `ST-PO-0092` moves to **Already handled** with a button
  reading **"Became `BLIS/MAA/26/001025`"**.
- The **What has happened** panel shows four entries, all stamped **Desk** and attributed to
  Priya N: LR created · Booking converted · LR assigned · Vehicle number notification.

**Fail**
- The form opens **blank** or partly blank. The booking's own consignor, consignee, route, pieces,
  weight, pickup date and PO must all carry across. A blank field the customer already supplied is
  a failure, not a convenience.
- The number panel shows a **hard-coded number** rather than the tenant's own format, or the LR is
  numbered **`001004`** or any number in `001003`–`001024`. Those are already issued, and a second
  LR carrying an issued number is the most serious failure in this section.
- The LR is created but the **driver is not assigned**, with a banner reading
  *"…was created as a draft, but the driver was not assigned: …"*. This is a real outcome and it is
  a FAIL of this scenario, and record the reason it gives. The LR still exists; do not create a second.
- The booking stays in **Waiting** after the LR is created. Two operators would then convert it
  twice.
- The customer's invoice numbers, E-Way Bill or part numbers do not appear on the LR.

**Runs under** `ASM-01` (one LR per consignor/consignee pair within a booking; a three-customer
truck run is three LRs) · `ASM-10` (the number format itself, which is our guess until Broekman
supplies real BLIS samples).

> **The one to argue with.** `ASM-01` is the LR *grain* and it is the most expensive assumption in
> the build to change after real data exists. If your answer to "what is one LR" is different from
> the sentence above, say so during this scenario and not at the end.

---

## UAT-02 · A whole flight is moved in one action, and only the LRs that may move actually move

**Seat** Operations desk · **Surface** Ops desktop

**Precondition** Flight `AI-505` on the Control tower carries at least three LRs at status
*At airport* and at least one that is not.

**Steps**
1. Open **Control tower**.
2. Click the header of flight `AI-505` to expand it. Read the LR chips and their statuses.
3. Click **"Mark the whole flight departed (N)"**, where N is the count the button itself shows.

**Pass**
- The confirmation names both halves: how many moved, and **which LRs did not, by number and by the
  status that stopped them**, for example *"3 LRs are away on AI-505. BLIS/MAA/26/000972 is still
  picked up."*
- Every LR that moved now reads **Departed**, and the only action offered on each is
  **"Mark arrived"**.
- Opening any one of those LRs shows the departure on its own timeline.

**Fail**
- The button moves **every** LR on the flight regardless of status. An LR still sitting in a truck
  cannot have departed on an aircraft.
- The confirmation says only how many moved and stays silent about the ones that did not. Silence
  here is how an LR gets forgotten on a dock.
- The count on the button does not match the number that actually move.
- An LR that moved offers **"Mark departed"** again.

**Runs under** `ASM-02` (one LR rides exactly one master shipment; a reroute is a new master
shipment with the LR re-pointed, not a split).

---

## UAT-03 · The board tells the operator what needs a decision, and why

**Seat** Operations desk · **Surface** Ops desktop

**Precondition** none beyond a seeded database.

**Steps**
1. Open **Control tower**.
2. Read the five tiles across the top.
3. Read the **Needs a decision** rail on the right. Open one item with **"Open the LR"**.
4. Read the footer under the rail.

**Pass**
- The five tiles read: Flights today · LRs in progress · Bookings to convert · PODs overdue ·
  Needs a decision.
- Every item in the rail states **what** and **which LR**, and clicking it lands on that LR.
- The footer prints the three thresholds the board is using (weight variance percent, POD-pending
  hours, booking-waiting hours) as numbers, and those are the tenant's configured values, not
  constants in the code.

**Fail**
- An exception appears in the rail with no LR behind it, or the link opens the wrong LR.
- The thresholds are not shown, or are shown but changing them on the Administration → Settings tab
  does not change the board.
- **"PODs overdue" counts an LR that has a POD.**

**Runs under** none. The thresholds are operator preferences, not client answers.

---

## UAT-04 · The audit trail is complete, attributed, and never rewritten

**Seat** Operations desk · **Surface** Ops desktop

**Precondition** the LR created in UAT-01.

**Steps**
1. Open the LR created in UAT-01.
2. Read **What has happened**, bottom to top.
3. Note the badge on each entry: **Field app**, **Desk** or **System**.

**Pass**
- Every action taken in UAT-01 and UAT-02 appears, in order, each with a time.
- Actions taken at the desk carry **Desk** and the operator's name.
- The footer states that corrections are added as new entries and nothing is rewritten.

**Fail**
- An action you took is missing.
- An entry is attributed to the wrong seat, or to nobody.
- A later action **replaces** an earlier entry rather than being added after it. This is the
  scenario that decides whether the LR history can be used in a dispute.

> **Known limit, do not report it as a failure.** Entries created by the *field app* show what
> happened but not yet who did it: every seeded field event carries no actor name. The mechanism
> is built and unit-tested; no fixture exercises it. This is on the SVaaN list.

**Runs under** none.

---

# Section B · Criterion 2 · pre-alert from the MAWB

Read **H-03** before running these. The pre-alert is built, proven, and has **no screen**. What an
operations person can execute unaided is the recipient configuration and the trace on the LR; the
document itself is shown by SVaaN running one command while the tester watches.

## UAT-05 · Who gets told what, per customer and per event

**Seat** Management (`deepa` / `board`) · **Surface** Administration → **Notifications**

**Precondition** none.

**Steps**
1. Sign in to Administration and open the **Notifications** tab.
2. Pick a customer from the tab strip along the top.
3. Read the grid: every notifiable event down the side, every channel across.
4. Find the row for **Pre-alert generated** and read which contacts it routes to.
5. Turn one event off for one customer and read the state that replaces it.
6. Read the banner at the top of the tab.

**Pass**
- The grid distinguishes three states, and they are three different things: **on**, **explicitly
  off**, and **never configured**, which the grid shows as a dash rather than as a toggle.
- The event names are the client's own wording from the scope brief, not ours. Any event we have
  that is **not** on the client's list is flagged as such on screen.
- **Pre-alert generated** routes to two contacts: the customer's operations contact and the
  **destination agent**.
- WhatsApp appears as a column that is visibly disabled, with the reason stated, rather than being
  quietly absent.
- The banner states that notification settings are **ops-managed** (the customer cannot change
  their own) and names the single configuration key that reverses that decision.

**Fail**
- "Never configured" and "switched off" look the same. They are not: one means nobody has decided,
  the other means somebody decided no.
- An event on the client's §18.1 list is missing from the catalogue.
- The destination agent is not a possible recipient. The proposal names them and no earlier system
  modelled them.
- Turning an event off for one customer changes it for another.

**Runs under** `DEC-21` **REVERSED on 9 October 2026**: WhatsApp is in Phase 1A. The channel exists
in the enum since dom107 and the Notifications screen offers it. No message can be sent yet: that
waits on a WhatsApp Business Account and Meta template approval, neither of which is engineering.
Until then a WhatsApp dispatch is counted as held, not failed. Also runs under `DEC-26` (notification
preferences are ops-managed, reversible by one configuration key).

---

## UAT-06 · Entering a MAWB produces a pre-alert, and it is visible on the shipment

**Seat** Airport team (`anita` / `airport`) on the field app, **with SVaaN driving** ·
**Observed by** Operations desk on the Ops desktop

**Precondition** a master shipment with LRs on it and **no MAWB yet**. The tester watches; they do
not perform the MAWB entry themselves. See H-03.

**Steps**
1. The tester notes, on the Control tower, that the flight shows **"No MAWB yet"**.
2. SVaaN enters the MAWB from the field app's airport screen while the tester watches.
3. The tester refreshes nothing (the board updates itself) and opens one LR on that flight.
4. The tester reads the LR's **What has happened** panel.

**Pass**
- The flight's badge changes from **"No MAWB yet"** to the MAWB number.
- Every LR on that master shipment shows **MAWB assigned** and **Pre-alert generated** on its
  timeline. Not one LR: every LR on the master.
- Re-entering a *different* MAWB on the same master is refused, and the refusal says why.

**Fail**
- Some LRs on the master get a pre-alert and others do not.
- The MAWB appears but no pre-alert entry does. A MAWB is what *generates* the pre-alert; a master
  shipment carrying a MAWB with no pre-alert behind it is a real defect and has been found once
  already in this build.
- A second, different MAWB is accepted silently.

**Runs under** `ASM-02`.

> **What the tester must not conclude.** No email left the building. Nothing in this build sends
> anything to anyone, by design and by rule. The dispatch rows exist and are correct; the sending
> domain is an open founder action (H-05).

---

# Section C · Criterion 3 · the customer invoice and its GST

Read **H-04** first. The invoice chain is complete and proven, and **there is no finance screen**.
An operations or accounts person cannot raise an invoice on a screen today. What can be executed
here is the *tenant's own identity*, which is what makes a document legally usable, and the
customer's view of the finished invoice.

## UAT-07 · A tax invoice cannot be made to look valid by flipping a switch

**Seat** Management (`deepa` / `board`) · **Surface** Administration → **Settings**, then a rendered
tax invoice

**Precondition** SVaaN has an already-rendered tax invoice open in a second tab, e.g.
`BLI/26-27/009006`.

**Steps**
1. Read the tax invoice. Note the red strip across the top and the diagonal watermark.
2. In Administration → **Settings** → *Supplier identity*, read the GSTIN, PAN and CIN the tenant
   is currently shipping with, and read the verdict panel above them.
3. Set **"Registrations confirmed against the real filings"** to on. Save.
4. Have SVaaN re-render the same invoice. Read it again.
5. Now change the GSTIN to a different value, **any** value, and save. Re-render again.

**Pass**
- The untouched invoice carries a red strip reading **`PLACEHOLDER REGISTRATION NUMBERS · NOT A
  VALID DOCUMENT`** and, on the tax invoice specifically, the sentence that it must not be filed,
  claimed against, or treated as evidence of a supply.
- The watermark survives printing: print the page to PDF and it is still there.
- **After step 3 the strip is still there.** Setting the flag over invented numbers does not clear
  it.
- After step 5 the strip is *still* there, because nobody has confirmed the new number either.
- The verdict panel names both conditions and says which one is unmet.

**Fail**
- The strip disappears at step 4. That is the exact accident the strip exists to prevent, and it
  was a real hole in this build until 23 August.
- The watermark is on screen but not on the printed page.
- A document is produced with the supplier block blank rather than with the placeholder and the
  warning.

**Runs under** `ASM-11` (the supplier GSTIN, PAN and CIN in the demonstration are **invented**; the
founder supplies Broekman's real registrations, and then both the values and the confirmation flag
are set from this screen).

> **This is the scenario to run first if you only run one from Section C.** Everything else in the
> invoice chain is arithmetic that can be checked on paper. This one is about whether the product
> can be made to produce a document that *looks* fileable and is not.

---

## UAT-08 · The customer reads their own invoice, and the arithmetic holds

**Seat** Customer (`coastal` / `portal`), and separately Accounts (`raghav` / `ledger`) on Reports

**Precondition** an issued invoice exists for the customer signing in.

**Steps**
1. Sign in to the customer portal.
2. Open a delivered shipment that has been invoiced.
3. In **Documents**, click **Open** beside the tax invoice.
4. Check, on the printed page: supplier block · recipient GSTIN and address · place of supply ·
   one line per charge with its SAC code · the tax split · disbursements at zero tax · the total
   in words.
5. Re-do the tax split on paper from the taxable value.

**Pass**
- Intra-state supply shows **CGST + SGST**, each half the rate. Inter-state shows **IGST** at the
  full rate. Never both.
- Disbursements (the Mathadi line) appear with **no SAC and zero tax**, and are excluded from the
  taxable value but included in the grand total.
- The total in words matches the figure.
- Your paper arithmetic matches the document to the paisa.

**Fail**
- Both CGST/SGST and IGST appear on one invoice.
- A disbursement is taxed.
- The recipient GSTIN is missing and the document renders anyway. A tax invoice with no recipient
  GSTIN must be **refused**, not printed blank.
- Rounding differs from your paper figure by any amount.

**Runs under** `ASM-08` (an IRN-ready payload is produced; **no GST Suvidha Provider is integrated**,
so nothing is filed and the document says so).

> **A live disagreement for the client to settle, not a defect.** Broekman's own brief §13.1 says
> place of supply follows the destination state. The IGST Act s.12(8)(a) says that for transport
> supplied to a registered person it follows the *recipient's* state. On the seeded data these give
> different answers for at least one shipment. The product does **not** choose: it applies the
> client's rule and prints a warning naming both. If you see that warning, it is working.

---

## UAT-09 · A credit note reverses an invoice, and the document that was reversed stops being
downloadable

**Seat** Customer (`coastal` / `portal`) · Accounts on Reports

**Precondition** invoice `BLI/26-27/009010` has been reversed in full by credit note
`BLC/26-27/009001` in the seed.

**Steps**
1. As Billing, open the finance desk's **Credit notes** screen and find `BLC/26-27/009001`, raised
   against `009010` for `DEMO-C7`.
2. As Accounts, open **Customer Billing** and find `DEMO-C7`. Note that this tenant keeps its
   receivables elsewhere, so there is no **Outstanding** report and no paid or outstanding column.
3. As the customer, find the shipment `009010` covered and try to open its tax invoice.
4. Open the **PO Utilisation** report and check `PO-NP-2026-031`.

**Pass**
- `009010` is shown with its credit note `BLC/26-27/009001` for the full value. No screen on this
  tenant shows it as an amount owed, because no screen on this tenant shows amounts owed at all.
- The tax invoice for that shipment is **not** downloadable; the portal says why rather than
  serving a file.
- The blanket PO's consumed figure has gone *down* by the invoice's value: the reversal restored
  the balance.
- The credit note carries **its own number series** (`BLC/...`), not a number from the invoice
  sequence (`BLI/...`).
- The air waybill page lists the other customers' shipments on the same MAWB. It must not: it says
  they are not listed, and that is deliberate.

**Variant · receivables kept in Trizel (switch on)** Replace step 2 with: as Accounts, open the
**Outstanding** report and find `DEMO-C7`. Pass adds: `009010` reads as reversed, not as unpaid.

**Runs under** none.

---

# Section E · Criterion 5 · the thirteen reports

## UAT-13 · Every report the tenant is entitled to is there, and each says where its definition came from

**Seat** Operations desk (`ops` / `control`) or Management · **Surface** Reports

**Steps**
1. Open the Reports surface. Read the left rail.
2. Count the cards under **All reports**.
3. Open any report and click **"Where this definition comes from"**.

**Pass**
- **Twelve** reports on a tenant that keeps its receivables elsewhere (Broekman Demo as seeded), in
  three groups: **Operational** (Booking, Daily Status, Shipment, POD Pending, Invoice
  Submission), **Financial** (Customer Billing, Consolidated Invoice), **Management** (Shipment
  Profile, Gross Profit, Customer Revenue, Transporter Cost, PO Utilisation). There is **no
  Outstanding report** and its card is not on the index.
- Invoice Submission stays and shows the invoice, customer, amount, submission date, courier date
  and status; it shows no paid, outstanding, days or ageing column and never says "Paid". Customer
  Billing shows what was billed, with no paid or outstanding column.
- The reports that are not marked ASSUMPTION cite Broekman's own scope brief §19 as the source (ten of the thirteen when Outstanding is present).
- Exactly three say **ASSUMPTION** and state what was assumed: the consolidated-invoice layout,
  what "trends" means, and what "period comparison" means.
- A pill in the header states the reports read a projection and shows **0 guard violations**.

**Variant · receivables kept in Trizel (switch on)** **Thirteen** reports: the **Financial** group
is Outstanding, Customer Billing, Consolidated Invoice; Invoice Submission and Customer Billing
carry their paid, outstanding and days columns; ten of the thirteen cite the scope brief §19.

**Fail**
- A count other than twelve (switch off) or thirteen (switch on), or an Outstanding report on a tenant that keeps receivables elsewhere.
- A report whose definition note is missing or generic.
- The guard pill shows violations, or is absent. It exists to prove no report reaches into an
  operational table directly; if it is red it names the offending relation.

**Runs under** the three named assumptions, which are printed on the screen that uses them.

> **The 13-versus-8 conversation.** The proposal names all thirteen. `docs/01` names ten of them.
> Which set is the *go-live gate* is a decision for the founder and Nagi, not a defect. All
> thirteen are built, so removing some from the gate costs nothing.

---

## UAT-14 · A filter narrows a report, and the empty state says which filter did it

**Seat** Operations desk · **Surface** Reports

**Steps**
1. Open **Daily Status Report**. Note the row count.
2. Set **Customer** to `DEMO-C5`. Note the new count.
3. Set a date range that contains nothing.
4. Click **Clear filters**.

**Pass**
- The row count falls when the customer filter is applied and every remaining row is that customer's.
- The empty state **names the filters that produced zero rows**, rather than saying "no data".
- **Clear filters** restores the original count exactly.

**Fail**
- A filtered report shows another customer's row.
- The empty state is generic. An operator who cannot tell "nothing happened" from "your filter is
  wrong" will distrust the report.
- Clearing filters does not restore the original count.

**Runs under** none.

---

## UAT-15 · Gross profit rolls up, and the money is right

**Seat** Management (`deepa` / `board`) · **Surface** Reports

**Steps**
1. Open **Gross Profit Report**. Leave it per-LR.
2. Pick one LR and write down its revenue, cost and GP%.
3. Set **Roll up** to *By customer*.
4. Check that the customer's total contains your LR's figures.
5. Open **PO Utilisation** and find `PO-BF-2026-021`.
6. Open **Invoice Submission** and read its columns.

**Pass**
- GP% is revenue minus cost over revenue, with **disbursements excluded from revenue**. Check one
  by hand.
- The roll-up totals equal the sum of the rows they replace.
- `PO-BF-2026-021` shows as **over its alert threshold** (84.6% of ₹20,000 consumed), and the flag
  is visible without opening anything.
- Invoice Submission shows invoice, customer, amount, submission date, courier date and status, and no
  paid, outstanding, days or ageing column: this tenant keeps its receivables elsewhere, so there is
  no ageing to read in Trizel.
- Transporter Cost shows cost that could not be attributed to a vendor as **"Unattributed"** rather
  than dropping it.

**Variant · receivables kept in Trizel (switch on)** Step 6 is *Open **Outstanding** and read the
ageing brackets*, and the matching pass line is: Outstanding shows four brackets (0-30, 31-60, 61-90,
90+) and each invoice sits in exactly one.

**Fail**
- A roll-up total that does not equal its rows.
- A disbursement counted as revenue, inflating margin.
- An exhausted or nearly-exhausted PO that carries no flag.
- Cost silently dropped because no vendor was recorded against it.

**Runs under** `ASM-04` (a cost arriving after invoicing **restates** the gross profit on the same
LR, with an event recorded; it does not create a provision).

---

# Section F · the platform underneath · who may do what

These are not decoration. Until 23 August this build had tenant separation and **no authorisation**:
a driver seat could read vendor rate cards, cost lines and customer invoices. Run them.

## UAT-16 · A field seat can reach almost nothing

**Seat** Driver (`ravi` / `pickup`) · **Surface** Administration

**Steps**
1. Sign in to Administration as the driver seat.
2. Try every one of the six tabs.
3. Read the permission count in the header.

**Pass**
- **Roles** opens, read-only. **People**, **Reference data**, **Notifications**, **Vendors** and
  **Settings** are all disabled, and hovering each one gives the reason.
- The header shows the driver holds **2** permissions.
- The refusal is not only in the screen: if SVaaN calls the same server address directly with this
  seat, it is refused there too.

**Fail**
- Any tab beyond Roles opens.
- The screen disables a tab but the server would have allowed it. A greyed-out button is not
  security.
- The permission count is larger than the Roles tab says this seat holds.

---

## UAT-17 · The operations desk cannot change the tenant's registrations

**Seat** Operations desk (`priya` / `ops`) · **Surface** Administration → Settings

**Steps**
1. Sign in as the operations seat and open the **Settings** tab.

**Pass**
- Refused, with the reason stated. Configuration, which is the LR number format the whole tenant numbers
  off, the volumetric divisors every chargeable weight is billed on, the GSTIN at the top of every
  invoice, is a **management** act held by three seats only.
- The same seat can still *read* configuration everywhere it needs to. A driver who cannot read a
  divisor cannot compute a weight at the door; that is an outage, not security.

**Fail**
- The tab opens and Save works.
- Or the opposite: this seat can no longer read a divisor and the field app stops computing
  weights.

> **A live disagreement for the client to settle.** Whether the operations *supervisor* seat should
> hold this is a decision about the seat, reversible in one row. Say so during this scenario if
> your answer is different.

---

## UAT-18 · Management seats a new person, and cannot seat one it should be able to

**Seat** Management (`deepa` / `board`) · **Surface** Administration → People

**Steps**
1. Open **People**. Read the seat table.
2. Change one field seat to another field seat and save.
3. Read the **"What your seat may assign"** table.
4. Invite a new person by email as a Delivery Team seat.
5. Try to seat somebody as **Operations Team**.

**Pass**
- The seat change lands and appears in the history at the bottom with who made it and when.
- Roles this seat may not assign are **disabled with the database's own refusal sentence**, not
  hidden.
- The invitation produces a join link, shown once on screen.
- Attempting **Operations Team** is refused, and the reason is visible.

**Fail**
- A role this seat may not assign can be assigned anyway.
- The invitation is silently emailed. **Nothing in this build sends anything to anyone**: the link
  is shown on screen, deliberately.
- The history does not record who made the change.

> **A live disagreement for the client to settle, and the reason the last step fails on purpose.**
> In the platform's role hierarchy the operations manager seat currently out-ranks the management
> seat, so management cannot seat an operations person. The client brief §21 describes management
> as the senior seat. The screen shows the refusal and its reason rather than hiding it. **This is
> the item most likely to be argued about in the window**. It is a one-row decision, and it is the
> client's.

---

## UAT-19 · Reference data is editable by the people who own it

**Seat** Management · **Surface** Administration → Reference data

**Steps**
1. Open **Reference data**. Type `MAA` into the airport search.
2. Add an airport: a three-letter code, a name, a city and a state.
3. Check it appears in the list and in the origin/destination pick-lists on a new LR form.
4. Open the **Charge codes** section and read the SAC mapping.

**Pass**
- Search narrows as typed.
- The new airport appears in the list immediately and is selectable on the draft-LR form.
- Every charge code carries its SAC code and GST rate, and the disbursement code carries **no SAC
  and zero rate**.

**Fail**
- A new airport does not reach the LR form.
- Any seat without the reference-data permission can write here.
- A charge code has no SAC and is not marked as a disbursement.

---

# Section F2 · the scope the client added on 20 October

The client's answers of 20 October added seven flows to Phase 1 that Sections A-F do not cover. Their
acceptance tests are in
[`domestic/docs/acceptance/phase1-additions/`](../domestic/docs/acceptance/phase1-additions/README.md)
(TRZ-257), one test set per flow, each with its happy path, negative cases, the client answer it proves
and the task it accepts. They are run in the same UAT window, by the same testers, and recorded the same
way as the scenarios here.

**Where Sections A-F conflict with the 20 October decisions, these tests govern.** In particular:

- **UAT-10** (a customer raises a request on the portal) is superseded: the minimum portal has no
  booking form (07 N2, N3).
- **The tax invoice in UAT-08 and UAT-12** is offered only to the Customer billing user, not to every
  customer seat (07 N1).
- **The placeholder strip and `ASM-08` (no GSP) in UAT-07, UAT-08 and UAT-12** are superseded: an
  issued invoice carries its live IRN and signed QR (02 H2).

| # | Flow | Client answers |
|---|---|---|
| 01 | [The five WhatsApp steps](../domestic/docs/acceptance/phase1-additions/01-whatsapp-five-steps.md) | OQ-003, OQ-030 |
| 02 | [Live e-invoicing: IRN and signed QR](../domestic/docs/acceptance/phase1-additions/02-live-irn.md) | OQ-006 |
| 03 | [The CargoWise One push, or the batch file](../domestic/docs/acceptance/phase1-additions/03-cargowise-one.md) | OQ-004, OQ-060 |
| 04 | [Branches and several issuing GSTINs](../domestic/docs/acceptance/phase1-additions/04-branches-and-gstins.md) | OQ-134, OQ-159; OQ-051 supporting |
| 05 | [The vendor-driver job link](../domestic/docs/acceptance/phase1-additions/05-job-link.md) | OQ-078, OQ-003 |
| 06 | [The ops inbound queue](../domestic/docs/acceptance/phase1-additions/06-ops-inbound-queue.md) | OQ-030, OQ-003 |
| 07 | [The minimum read-only customer portal](../domestic/docs/acceptance/phase1-additions/07-minimum-portal.md) | OQ-002, OQ-071 |

---

# Section G · what a PASS in this script does not mean

Say these out loud at the start of the window. A tester who assumes any of them will sign off on
something that is not true.

1. **No message left the building.** Not one email, not one WhatsApp, not one invitation. The
   dispatch records are real and correct; the sending domain is not connected. Nothing you do in
   this script will reach a customer.
2. **The sign-in you used is not the one that ships.** It is a demonstration sign-in table.
3. **Every document you printed says it is not valid**, because the supplier's registration numbers
   are invented. That strip disappears when Broekman supplies real numbers and somebody confirms
   them. Two acts, not one.
4. **The field app was not on your phone.** It was on SVaaN's device or simulator. See H-02.
5. **Not every state change is guarded the same way.** The desktop's transitions run through a
   state machine; some of the field app's write the status directly. Do not conclude from a clean
   desktop run that an out-of-order transition is impossible.
6. **Nothing was exported.** No report exports and no report schedules; neither was built, and
   neither was asked for in the client's own brief.
7. **The data was invented.** Passing on seeded data says the product handles the shape of your
   work. It does not say it handles your volumes, your exceptions or your customers' habits.

---

# Section H · what could not be scripted, and why

**This is the section that decides when the window can be booked.** Each item is a scenario a
Broekman operations person would reasonably expect to perform and cannot today. They are listed
worst first.

### H-01 · There is no environment to run this script in
**Status (30 Oct 2026): OPEN.** Still no staging environment the client can log in to (1A-PLT-012, GAP-O01). Measured 30 October: `git ls-remote --heads origin main qa develop` returns nothing, as `domestic/docs/PROMOTION.md` records, so there is no branch the deploy workflows watch. GitHub Actions cannot run any external action (`allowed_actions: local_only`, set at organisation level, measured 13 October, `docs/infra/01-devops.md` §3). Closed by TRZ-081 (develop environment) and TRZ-084 (qa environment and promotion); UAT runs on `qa`.
**What is missing.** A staging deployment with an address a Broekman tester can open, and a login.
Everything in Sections A-F runs today only on an SVaaN machine, from a database built from empty.
**Why.** The work is landed in a repository with a remote, but only one branch is pushed and it is
not one the deployment workflow watches; there is no hosted database project; and **no automation
on that repository can execute at all**: every workflow run returns a startup failure in under a
second, including ones no file in the repository controls. Until that is resolved there is nothing
to deploy with, and nothing to deploy to.
**Consequence.** Criterion 6 cannot be *satisfied* until this exists, however many scenarios pass on
a laptop. It is the single item between a working product and a client confirmation.

### H-02 · A Broekman driver cannot install the field app
**Status (30 Oct 2026): OPEN, and changed.** No field-app source is tracked in this repository: `git ls-files` finds no Expo or React Native project, and the simulator evidence ran the app from a separate checkout (`domestic/docs/evidence/2026-08-23-mobile-w4/index.md`). Certification on Broekman's two loan handsets is TRZ-076. Since 20 October every Phase 1 driver is a vendor driver (1A-OPS-001 deferred) and uses a job link with no account (1A-IAM-003); that link is TRZ-229 and is not built (no job-link code in the tree).
**What is missing.** The app on a Broekman-owned handset.
**Why.** Distribution needs a company identifier, an Apple developer organisation, a Google Play
organisation and signing keys, four external registrations with queues measured in weeks, none of
which has been started. Certification on a physical device is written and waiting for a device.
**Consequence.** UAT-06 and every pickup, weighing, delivery and proof-of-delivery scenario can only
be *observed* on SVaaN's device. Nobody can test signal loss on a real airport floor, a real camera,
a budget Android rendering Tamil, or daylight legibility, and those are the conditions the app was
built for.

### H-03 · The pre-alert has no screen
**Status (30 Oct 2026): CLOSED.** The operations desk has a master-shipment list and detail where the MAWB is typed and each pre-alert copy is read (`domestic/packages/ui-harness/src/ops/MasterShipments.tsx`, `MasterDetail.tsx`). Evidence: `domestic/docs/evidence/2026-08-23-master-shipments/03-mawb-assigned-pre-alert-generated.png`, and the reader in `domestic/docs/evidence/2026-08-23-prealert-booking/`, screens 02 to 07. These are harness screens until TRZ-034 carries them on the promoted desk (CR-42, 28 October: the desks are promoted, not ported into `apps/web`). Sending is H-05.
**What is missing.** Any way to enter a MAWB, run the dispatch, or read the pre-alert from a web
surface. Recipient configuration has a screen; the document does not.
**Consequence.** An operations person can confirm *who would be told* and can see the words
"Pre-alert generated" on the shipment. Reading the exact document each recipient would receive needs
SVaaN to run a command. **A scenario the tester cannot perform alone is not a UAT scenario**, which
is why UAT-06 is written as an observed demonstration and marked as one.

### H-04 · There is no finance screen at all
**Status (30 Oct 2026): CLOSED.** A finance desk (`/fin.html`, `domestic/packages/ui-harness/src/fin/`) lists, raises and issues invoices, discards drafts and raises full and partial credit notes. It also records receipts in a receivables register, which Phase 1 excludes: receipts and ageing stay in CargoWise One, and Trizel tracks only the submission lifecycle (1A-FIN-018, 1A-FIN-019). Evidence: `domestic/docs/evidence/2026-08-23-finance-desk/`, screens 01 to 06. Still open, by that evidence's own notes (`index.md`): the raise form takes typed identifiers, not pickers (TRZ-037, on the finance routes of TRZ-036), and the desk does not yet show the stored invoice PDF. Harness screens until TRZ-037 promotes the desk (CR-42).
**What is missing.** Raising an invoice, issuing it, recording that it was submitted or couriered,
entering a receipt, raising a credit note, cancelling a draft. All of it exists, all of it is proven
by automated tests, **none of it is on a screen.** The accounts seat has a sign-in and a reports
view and no place to work.
**Consequence.** Criterion 3 is genuinely built and genuinely cannot be user-accepted by an accounts
person. Section C is written around the two parts that do have screens: the tenant's own identity,
and the customer's view of a finished invoice. This is the largest gap between "built" and
"assessable" in the whole product.

### H-05 · Nothing can be sent, so nothing about sending can be tested
**Status (30 Oct 2026): OPEN.** Email: the adapter throws `AdapterNotWiredError` until `RESEND_API_KEY` and a sender on a verified domain are set, and the dispatch is held (`domestic/packages/domain/src/notificationAdapters.ts`); TRZ-060. WhatsApp, which C2 now requires (1A-NOT-005): the same file's adapter carries no transport at all, and a first message needs Meta-approved templates (TRZ-206), the inbound webhook (TRZ-207) and the delivery and read-status webhook (TRZ-266). Pre-alert dispatch, delivery status and resend are TRZ-190.
**What is missing.** A verified sending domain. Until it is set, the mail adapter refuses and the
dispatch is **held**, not failed, so nothing is lost on the day it is connected.
**Consequence.** Delivery, bounce handling, what a recipient actually sees in their inbox, and the
notification preferences the whole of UAT-05 configures, are all untestable.

### H-06 · A customer cannot see money in the portal
**Status (30 Oct 2026): CLOSED, superseded by scope.** Since 20 October Phase 1's portal is the minimum read-only portal, which leaves the finance view (invoices, outstanding amounts, PO balance) to a later release (1A-PRT-001). A customer is not meant to see money in the Phase 1 portal, so this is no longer a gap. The harness portal still has an Account view (`domestic/packages/ui-harness/src/portal/Finance.tsx`), and `domestic/packages/demo-api/routes/portal.ts` still serves `GET /portal/finance` and `POST /portal/bookings`. Both are outside Phase 1 scope and are recorded as a defect in `domestic/docs/sit/sit-1-plan.md` section 10. TRZ-039 builds the Phase 1 portal on portal grants. No step of UAT-08 or UAT-09 uses a portal finance view.
**What is missing.** The portal's finance view. The data behind it (invoices, credit notes, PO
balances, ageing) is built and returns correctly; **no screen consumes it.**
**Consequence.** UAT-08 and UAT-09 use the *report* surface for the finance half, which is an
internal seat, not the customer's. A customer cannot see an outstanding balance today.

### H-07 · Three operational screens do not exist at this commit
**Status (30 Oct 2026): CLOSED.** Customer create and edit with GSTIN checks, the master-shipment list and detail with MAWB entry, and driver and vehicle management are on screens. Evidence: `domestic/docs/evidence/2026-08-23-customers/` (03 and 04 are the GSTIN checks), `2026-08-23-master-shipments/`, `2026-08-23-fleet/`. One act has no screen: editing a vehicle. The route exists (`POST /flt/vehicles/update`, `domestic/packages/demo-api/routes/flt.ts`) but `domestic/packages/ui-harness/src/admin/Fleet.tsx` has no control that calls it (`domestic/docs/acceptance/ops-admin-import/ADM-07-fleet.md`, step 10); TRZ-035 adds it. Own driver and vehicle assignment is itself deferred in Phase 1 (1A-OPS-001).
**What is missing.** Customer create-and-edit (the customer GSTIN became real, constrained and
legally load-bearing in this build, and **there is no way to type one in**); master shipment list
and detail with MAWB entry; driver and vehicle management.
**Consequence.** Every customer, driver and vehicle in this script is seeded. A tester cannot add
their own. Three parallel build lanes are working on exactly these; nothing in Sections A-F counts
them, and this document should be re-read against the merged tree before the window is booked.

### H-08 · Report export and report scheduling were not built
**Status (30 Oct 2026): OPEN, now in scope.** Workbook v0.3 asks for export to Excel or CSV and scheduled email delivery for every Phase 1 report from go-live (1A-REP-003), so the "Why" below no longer holds. Still not built: the reports surface (`domestic/packages/ui-harness/src/rpt/`) has no export and no schedule. Scheduled under TRZ-067.
**What is missing.** Any way to take a report out of the screen, and any way to have one arrive on
a schedule.
**Why.** Deliberate. The client's own scope brief §19 specifies filters and says nothing about
export or scheduling; both entered our documents without a client ask. The permission strings exist
with no feature behind them.
**Consequence.** Not a defect, but the first thing an operations person will reach for. Confirm or
drop it in the window rather than discovering it afterwards.

### H-09 · Refunds are not modelled
**Status (30 Oct 2026): CLOSED, superseded by scope.** Refunds are excluded from Phase 1: they are handled in CargoWise One, where receivables live, and Trizel pushes the credit note (1A-FIN-029, 1A-FIN-023). The build has no refund state either: the word does not appear in `domestic/packages/domain/src` or in the domestic migrations (searched 30 October).
**What is missing.** An invoice paid in full and then reversed in full leaves the customer owed
money, and the product has no word for that state.
**Consequence.** UAT-09 stops at the reversal. Do not script the refund.

### H-10 · The consolidated invoice is content, not a facsimile
**Status (30 Oct 2026): OPEN, now a build task.** The client's door-to-door sample (one invoice for a whole consolidation) and its periodic sample are described in workbook v0.3 (1A-FIN-009, 1A-FIN-010), and the invoices must print in those layouts. Not built: TRZ-068.
**What is missing.** Broekman's own prescribed consolidated-invoice format. It was never supplied.
**Consequence.** The **Consolidated Invoice Report** is correct in what it contains and is not laid
out like Broekman's existing document. Bring a sample to the window and this becomes a layout task,
not a rebuild.

### H-11 · The LR number format is still our guess
**Status (30 Oct 2026): OPEN.** Still `ASM-10`: one configuration value, `lr.number_format`, default `{branch}/{yy}/{seq6}` (`domestic/packages/domain/src/opsConfig.ts`). It waits on the client's numbering sample, still owed under 1A-DAT-010 (requirement 1A-LR-002).
**What is missing.** Real BLIS-issued LR numbers or the convention behind them. No source we hold
documents it.
**Consequence.** Every LR number in this script runs under `ASM-10`. It is one configuration value
and a formatter, the cheapest of all the open assumptions to change, but it is on every document
the tester will look at, so it will be noticed. Have the answer ready or expect the window to spend
time on it.

### H-12 · A customer onboarded as an individual cannot hold a portal at all
**Status (30 Oct 2026): OPEN, a constraint to raise before onboarding.** Still true in effect, by a different mechanism: the product's only customer-create path makes an organisation account (`trz_provision_counterparty_account`, `is_personal_account = false`, `apps/web/supabase/migrations/20260823170104_dom088_customer_write_paths.sql`), so no customer can be onboarded as an individual. The portal resolver itself would admit a personal account (`20260823140027_dom033_portal_customer_principal.sql`, rule (a)).
**What is missing.** Nothing, but it is a constraint worth stating before somebody trips over it. A
customer must be set up as an organisation account; an individual account cannot hold a portal
session by construction.
**Consequence.** If Broekman has customers it thinks of as individuals, that is a data-modelling
conversation to have before onboarding, not during a UAT.

---

# Section I · the sheet

One row per scenario. The tester fills it in during the window, not afterwards.

| # | Scenario | Seat | Result | Evidence (LR / invoice / reference) | Note |
|---|---|---|---|---|---|
| UAT-01 | Booking → numbered LR with a driver | Operations | | | |
| UAT-02 | A whole flight departs; the ineligible are named | Operations | | | |
| UAT-03 | The board says what needs a decision | Operations | | | |
| UAT-04 | The audit trail is complete and attributed | Operations | | | |
| UAT-05 | Who gets told what | Management | | | |
| UAT-06 | MAWB → pre-alert on every LR | Airport / Operations | | | |
| UAT-07 | The placeholder strip cannot be switched off | Management | | | |
| UAT-08 | The customer's invoice, and its GST | Customer / Accounts | | | |
| UAT-09 | A credit note reverses, and withdraws the document | Customer / Accounts | | | |
| UAT-10 | Portal request → operations inbox | Customer / Operations | | | Retired for Phase 1: the portal is read-only (20 Oct) |
| UAT-11 | A customer sees their own and nothing else | Customer ×2 | | | |
| UAT-12 | Four documents, honest sentences | Customer | | | |
| UAT-13 | Seventeen reports required (thirteen built; twelve shown with receivables off, thirteen with them on), each sourced | Operations | | | 17 required since 20 Oct (1A-REP-001); see §5 |
| UAT-14 | A filter narrows; the empty state explains | Operations | | | |
| UAT-15 | Gross profit rolls up; the money is right | Management | | | |
| UAT-16 | A field seat reaches almost nothing | Airport team | | | |
| UAT-17 | Operations cannot change registrations | Operations | | | |
| UAT-18 | Management seats a person, and hits the hierarchy | Management | | | |
| UAT-19 | Reference data is editable by its owners | Management | | | |

**Readiness is not a percentage of this sheet.** It is: every scenario in Sections A-F that is not retired passes, and
Broekman has read Section H and accepts what is not there yet. The second half is the one that
takes a conversation.

---

## Appendix · the assumptions this script exercises

| ID | Assumed | Scenarios | Cost of a different answer |
|---|---|---|---|
| `ASM-01` | one LR per consignor/consignee pair within a booking | UAT-01, UAT-10 | **The expensive one.** This is the LR grain; changing it after real data exists is the costliest change in the build |
| `ASM-02` | one LR rides exactly one master shipment | UAT-02, UAT-06 | a migration, not a redesign |
| `ASM-04` | a cost arriving after invoicing restates gross profit | UAT-15 | a configuration value |
| `ASM-05` | an issued invoice consumes the purchase order | UAT-09 | a configuration value |
| `ASM-08` | an IRN-ready payload, no provider integrated | UAT-08 | a real integration when a provider is chosen |
| `ASM-10` | the LR number format | UAT-01, and every document | a formatter and one configuration value |
| `ASM-11` | the supplier's registrations are invented | UAT-07, UAT-08, UAT-12 | four values typed on the Settings screen, then confirmed |

An assumption not in `docs/14` does not exist. If a scenario surprises you and no ASM number is
beside it, that is a defect, not a guess. Record it as a FAIL.
