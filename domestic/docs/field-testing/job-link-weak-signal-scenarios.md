# Job link on a low-end Android phone · weak-signal test script

**Task:** TRZ-248 (preparation for TRZ-246) · **Feature under test:** vendor-driver job link (TRZ-229)
**Designs:** TRZ-244 · **Handset:** `job-link-test-handset-proposal.md` (approved by Sai; purchase TRZ-261)
**Acceptance tests it serves:** [`05-job-link.md`](../acceptance/phase1-additions/05-job-link.md), step H8. This file
is the "offline script sheet" H8 records on
**Requirements (workbook v0.3, 20 Oct 2026):** 1A-MOB-025 (the job link itself), 1A-MOB-014, 1A-MOB-020, plus
the rules in section 2.2 · **Client answer:** OQ-082 (Decided)
**Change requests:** held under CR-48 (3 Nov 2026), resumed under CR-54 (6 Nov 2026)
**Author:** Dhinesh · **Reviewers:** Sai, Monika · **Last reviewed:** 19 Nov 2026

## 1 · What this script is for

A vendor driver gets a **job link on WhatsApp** and opens it in Chrome on their own phone. They do
not install an app and do not sign in. A pickup link opens **one pickup**: the driver records pieces,
weight, each invoice with its e-way bill, and an optional photo. A delivery is its own job with its
own link: the driver records the recipient, the date and time, and a photo of the signed LR or POD
(1A-MOB-025, BRIEF 4). Every driver is a vendor driver in Phase 1 (OQ-016), and the link is in
English (1A-PLT-018).

The client decided on 20 Oct 2026 (OQ-082) that SVaaN tests this web app *"on a low-end Android
phone with weak signal, representative of vendor drivers"*. The acceptance criteria that this
test closes are **AC-1A-MOB-025-4** and **AC-1A-MOB-014-4**: *the web app passes the offline script
on a low-end Android phone with weak signal.* This file is that script.

TRZ-246 runs it to show that:

1. nothing the driver captures is lost,
2. nothing is recorded twice,
3. the driver and operations can always tell what has and has not reached the server,
4. the times operations sees are trustworthy, and
5. how fast the link is and how much data and battery it uses on a cheap phone, so the targets that
   1A-MOB-020 still lacks can be set from real measurements.

**How it fits with `05-job-link.md`.** `05-job-link.md` holds the acceptance tests for the job link,
run in UAT under TRZ-118. Its step **H8** repeats H1, H2, H5 and H6 on the low-end phone with weak
signal and records each step here. This script uses the **same jobs** (section 3.2) and the **same
reading of when the link expires** (section 2.3). It goes further than H8: it measures timings, data
and battery, adds slow, 2G and flapping networks, puts the 3 GB phone under camera memory pressure,
and covers the BRIEF 4 cases H8 does not. It also covers what goes wrong on real phones: a network
handover, a connection with no internet behind it, signal coming back while the phone is locked, a
reply lost on the way back, two tabs, the browser losing its stored data, and WhatsApp opening the
link in a browser other than Chrome (S11 to S17).

**Nothing here can run yet.** At commit `2e53508` there is no job link: no route, page, link token or
service worker (`05-job-link.md`, "Built today"). This script is ready for when TRZ-229 lands.

Rules the workbook settles are written in as expected results, with their requirement ID. Rules only
TRZ-229 or the TRZ-244 designs can settle are marked **`CONFIRM`**. Section 8 lists those, and they
must be closed before TRZ-246 starts.

## 2 · Sources

### 2.1 Inputs

| Input | Where | State |
|---|---|---|
| Requirements workbook v0.3 (20 Oct 2026) | 02 · Specifications | **Read.** Rules written in below. Wins where a source differs |
| OQ-082 client answer | Workbook sheet 11 | **Read.** Decided: two Broekman devices for the staff app by UAT prep; low-end Android weak-signal test for the vendor web app |
| BRIEF 4 · Vendor-driver job link (20 Oct 2026) | 02 · Specifications | **Read.** Its TRZ-229 and TRZ-246 done-when are mapped in section 7. Differences from the workbook in section 2.3 |
| `05-job-link.md` (job-link acceptance tests) | This repo, `domestic/docs/acceptance/phase1-additions/` | **Read.** Jobs, expiry reading and recording rules followed here |
| Integrated QA/UAT test plan v0.8 | 02 · Specifications | **Read.** Test IDs mapped in section 7; evidence fields (§24) in section 9. Its defect grades (§23) are retired, see section 10 |
| `domestic/docs/test-strategy.md` §5 | This repo | **Read.** Defect severity S1 to S4 (section 10) |
| TRZ-229 acceptance criteria | GitHub issue | `CONFIRM`: issue text not yet read. BRIEF 4's TRZ-229 done-when is used in the meantime (section 7) |
| TRZ-244 designs | GitHub issue / design files | `CONFIRM`: not yet available (screen names, on-screen wording) |
| The "offline script" named in AC-1A-MOB-014-4 / AC-1A-MOB-025-4 | Mobile app repo, `docs/DEVICE-CERTIFICATION.md` | `CONFIRM`: check this script covers every line of it |

### 2.2 Rules from the workbook that this script tests

| ID | Rule (short form) |
|---|---|
| **1A-MOB-025** | No install, no sign-in. The WhatsApp link opens a light web app that **caches the job and queues pickup and delivery updates while offline**, syncing when signal returns. Pickup: pieces, weight, invoice and e-way bill numbers, optional photo, optional location stamp. "Departed for airport". Delivery: recipient name, date and time, photo of the signed LR or POD. Bound to the job, shows only that driver's pickups, **expires when the pickup is completed**, English. Queued updates show a pending-sync flag to operations |
| 1A-MOB-003 | Written for the staff app, but sets the offline bar: queue survives kill and restart, is visible, drains in dependency order, **no duplicates**, **no offline time limit**, server decides, client-generated operation id |
| 1A-MOB-014 | Certification on real handsets; failures logged as defects with handset model and OS version |
| 1A-MOB-020 | First usable screen, a pickup capture and a sync within agreed times; mobile data per shift within a ceiling; battery over a shift. **Targets not yet agreed** |
| 1A-IAM-012 | Link shows only that driver's pickups; cannot read another job, the master or another shipper; **an expired link shows a plain message and exposes no data** |
| 1A-OPS-005 | Pickup cannot complete without pieces, weight, invoice number(s), e-way bill number(s) and a timestamp; photo optional; enforced **on the phone and on the server** |
| 1A-OPS-007 | "Departed for airport" moves the LR to In Transit to Airport and sends the airport team a WhatsApp alert; ops can also mark it on the desktop; both record who did it |
| 1A-OPS-012 | Driver captures recipient, date and time, POD photo; **only operations marks Delivered or POD received**; delivery cannot complete without POD evidence; POD upload status is explicit |
| 1A-LR-020 | Short or damaged → **Delivered with exceptions** with remarks and a photo, ops alerted. Refused or wrong address → **Delivery failed** with a reason |
| 1A-MOB-017 | One optional GPS stamp at pickup and at delivery; **never blocks completion**; absence is recorded; no continuous tracking |
| 1A-MOB-022 | Phone time and server receipt time both stored. Phone time is used **unless the offset at sync exceeds 15 minutes**, then the entry is **flagged and corrected** by the offset |
| 1A-MOB-004 | On a rejected or conflicting update the server value wins; the driver is told the field, old and new values and why, in English, and must acknowledge; critical values never overwritten silently |
| TRZ-053 (BRIEF 4) | The driver can record **two or more invoices**, each with e-way bills and line items, **offline** |

### 2.3 Where the sources differ, and what this script follows

The workbook wins over BRIEF 4. Where the workbook is unclear, this script follows `05-job-link.md`
so the two never test the same thing two different ways. Each difference is raised on issue #251.

| Point | Workbook | BRIEF 4 | `05-job-link.md` | This script |
|---|---|---|---|---|
| **When the pickup link expires, and who taps "Departed for airport"** | 1A-MOB-025: the link "expires when the pickup is completed", yet the driver taps Departed for airport on it, which comes after the pickup | The driver taps it on the link (OQ-144); ops on the desktop as a fallback. The link "stops working when the pickup is completed" | Follows the expiry: the pickup link expires at pickup completion, so **ops marks Departed for airport on the desktop** (H4, N4). The driver's tap is not tested until the client decides | Same as `05-job-link.md`. S05 tests the desktop path. The driver's tap is S05 case 3, run only if the client decides the link stays live after pickup |
| **Delivery** | Recorded "on the link" | Recorded at delivery, same flow | A delivery is **its own job with its own link** (H9, H12) | Same as `05-job-link.md` (S02, S03, S04) |
| **What one link shows** | "Shows only the pickups assigned to that driver" (plural) | **One pickup** per link; a driver with several pickups gets several links (open point) | H1: the link shows Job 1's pickup only | One pickup per link. S01 checks a second pickup for the same driver does not appear |
| **Pickup reassigned** | Not stated | Open point: token lifetime, and what happens to a link when the pickup is reassigned | Not covered | S06 case 5, `CONFIRM` the expected result |
| **Signature at delivery** | Not stated | **No signature capture** (OQ-085) | Not stated | S03 checks none is asked for |
| **GPS stamp** | 1A-MOB-017: optional stamp. OQ-024 says "no GPS capture" (GAP-C31, open) | Optional, never blocks completion; in the TRZ-229 done-when | Not tested | S07 tests 1A-MOB-017, because BRIEF 4's TRZ-229 done-when needs it. Any difference is logged |
| **Defect grades** | Not stated | "Defects are logged with severity" (TRZ-246 done-when) | S1 to S4 under `test-strategy.md` §5 | S1 to S4 (section 10). The test plan v0.8 P0 to P4 grades are retired |

## 3 · Test set-up

### 3.1 Device

- The Xiaomi Redmi A7 4G approved in `job-link-test-handset-proposal.md`, reset to factory settings
  before the first run, with WhatsApp installed and signed in on the test SIM. After the reset, change
  **only** the settings below, and list them in the results log:
  - **Developer options** on, with **USB debugging** (needed for N1 and the DevTools checks) and
    **Show taps** (for the screen recordings). Leave every other developer option at its default. In
    particular, **Don't keep activities** stays off and **Background process limit** stays at
    *Standard limit*, because either would change when Android kills Chrome, which is what S02 and
    S16 measure.
  - Chrome auto-update off (see below).
  - The changes a scenario asks for (battery saver, clock, location, default browser, preferred
    network type, Wi-Fi), each put back when the scenario ends.
- Record in the results log (section 9) before the first run: model, RAM, Android version, security
  patch level, **Chrome version** (`chrome://version`), SIM operator. Defects must carry the model and
  OS version (AC-1A-MOB-014-2).
- Turn **Chrome auto-update off** in the Play Store for the test window, so every run uses the same build.
- Battery saver: run each scenario with battery saver **off** first; repeat S02 and S10 with it **on**.
- Keep 4 to 6 other apps open in the background (WhatsApp, YouTube, Maps, a dialler) so RAM is under the
  same pressure as a driver's phone. Do not clear recent apps between runs unless a step says so.
- The phone is registered as a test recipient, and every message is labelled as a test (1A-NOT-018,
  as in `05-job-link.md`, "Before you start").

### 3.2 Test data

The jobs are the ones `05-job-link.md` defines, from the UAT data pack (1A-DAT-010), so an H8 run and a
run of this script can share them:

| Job | What it is | Used in |
|---|---|---|
| **Job 1** | A pickup with **three customer invoices**, each with an e-way bill and several part numbers | S01, S02, S06 |
| **Job 2** | A second pickup for the same driver, to be captured offline | S01 (must not show on Job 1's link), S10 |
| **Job 3** | A delivery at destination, delivered in full | S02, S03 |
| **Job 4** | A delivery that arrives short by one carton | S04 |
| **Job 5** | Another shipper's pickup, assigned to another vendor | S06 |

This script also needs **extra jobs**. Write each job number in the results log:

- **A fresh pickup for every repeat run.** A pickup link expires when the pickup completes, so each
  network condition (N0, N1, N2 …) needs its own pickup, set up like Job 1.
- A damaged delivery, a refused delivery and a wrong-address delivery (S04).
- A pickup that ops will reassign mid-test (S06 case 5).

**How the link reaches the phone.** The tester gets each link through the route the build provides,
and records that route. A link copied from the database, a log or anywhere else is recorded **passed
on stub** and does not count (`05-job-link.md`, "Before you start"). `CONFIRM` the route (TRZ-229).

### 3.3 Network conditions

| Code | Condition | How to produce it |
|---|---|---|
| **N0** | Good 4G | Outdoors or by a window, ≥3 bars, mobile data only (Wi-Fi off) |
| **N1** | Weak / slow | Laptop attached over USB, `chrome://inspect` → DevTools → Network → custom profile **400 kbps down / 150 kbps up / 800 ms latency**. Repeat once in a real weak spot (cargo shed, basement, loading bay). Two limits: the USB cable charges the phone, so battery is not read on N1 (section 3.4); and the throttle lives in DevTools, so if Android kills Chrome, DevTools disconnects and the throttle is gone (S02) |
| **N2** | 2G (EDGE) | Airtel or Vi SIM, Settings → SIM → Preferred network type → **2G only** (a Jio SIM cannot do this) |
| **N3** | No signal | Airplane mode **on** (Wi-Fi off). For a real-world repeat: a lift or basement car park |
| **N4** | Flapping | Toggle airplane mode on for 20 s / off for 10 s, three cycles, **during** the step named in the scenario |
| **N5** | Connected, no internet | The phone shows bars or Wi-Fi, but nothing gets through: a hotspot from a second phone whose own mobile data is off, a captive-portal Wi-Fi left signed out, or a SIM with no data balance (S12). For the two Wi-Fi set-ups, turn the phone's **mobile data off** first: while a Wi-Fi network fails Android's internet check, Android keeps sending traffic over mobile data, so the run would never be on N5 |
| **N6** | Handover | Wi-Fi to mobile data, mobile data to Wi-Fi, or 4G forced down to 2G, **during** the step named in the scenario (S11) |

### 3.4 How to time and record

- **Screen-record** every run (Android's built-in recorder, with touches shown in Developer options).
  Read timings from the recording: start = the frame the driver's tap lands, end = the frame the named
  screen state appears. **One exception:** the recorder itself uses memory and processor on a 3 GB
  phone, so it can change whether Chrome is killed. Run S02 once on N0 **without** the recorder, and
  time that run with a stopwatch or by filming the screen with a second phone. Write in the results
  log whether the recorder was on.
- **Mobile data:** note Chrome's mobile-data figure (Settings → Network → Data usage → Chrome) before
  and after each run. 1A-MOB-020 needs a per-shift ceiling, so record MB **per job**.
- **Battery:** note the battery % at the start and end of each full-job run (S09) and of the battery
  saver repeats, on **untethered runs only**. On N1 the USB cable to the laptop charges the phone, so
  write "tethered" instead of a figure, and take the weak-signal battery figure from the real
  weak-spot repeat.
- **Server side:** after the run, record the LR status, each event's **phone time and server receipt
  time** (1A-MOB-022), who it was recorded against, and the photo count. `CONFIRM`: which ops screen
  or query shows these (TRZ-229).
- Compare the phone's clock to a reference clock (time.is on the laptop) at the start of every run
  and write down the difference.
- Fill the results log (section 9) for every run, **one log per case**. It carries the evidence fields
  of test plan v0.8 §24 and the recording rules of `05-job-link.md`.

## 4 · Rules that apply to every scenario

A run **fails** if any of these is broken, whatever the scenario's own expected result says.

| # | Rule | Source |
|---|---|---|
| G1 | **No silent loss.** Every action the driver completed on screen reaches the server once the signal is back, or the driver is clearly told it did not. | 1A-MOB-003 |
| G2 | **No duplicates.** Retrying, double-tapping or reconnecting never creates a second pickup, delivery, photo, POD or alert. | 1A-MOB-003, AC-1A-MOB-003-3, QA-NEG-004 |
| G3 | **Pending is visible.** Until an update reaches the server, the phone says so, and the Ops user's view shows it as pending sync; when it lands, both say so. | 1A-MOB-025, AC-1A-MOB-025-2, AC-1A-OPS-012-2 |
| G4 | **No dead ends.** No blank screen, browser error page, or spinner that never ends. Every error is in plain English and gives the driver a next step. | 1A-MOB-004, AC-1A-IAM-012-3, QA-MOB-011 |
| G5 | **Times are trustworthy.** Phone time and server receipt time are both stored; an offset over 15 minutes is flagged and corrected. | 1A-MOB-022 |
| G6 | **Survives Chrome being closed or the phone restarting.** Pending work is still there when the link is reopened, and it is sent. | AC-1A-MOB-003-2; `CONFIRM` the web app is held to it (TRZ-229) |
| G7 | **No offline time limit.** Queued work is never dropped because it waited too long. | AC-1A-MOB-003-6, BRIEF 4 |
| G8 | **Only this job.** The link never shows another pickup (even the same driver's), the master, another shipper, or any buy rate, vendor cost or margin. | 1A-IAM-012, AC-1A-VEN-010-1 |

## 5 · Scenarios

Each scenario lists: purpose, jobs, conditions, steps, expected result, what to time, and the test
IDs it serves. Run every scenario first on **N0** for a baseline, then on the conditions it names,
with a fresh job for each repeat (section 3.2).

### S01 · Pickup

**Purpose:** the driver records the pickup with every invoice and its e-way bill.
**Jobs:** Job 1 (and Job 2 present but not shown). **Conditions:** N0, N1, N2.

Steps
1. Open Job 1's link from the **WhatsApp** message.
2. Check that nothing is installed, no sign-in is asked for, and the screen is in English. Check the
   link shows **Job 1's pickup only**: not Job 2 (the same driver's second pickup), not Job 5 (G8).
3. Enter pieces and weight, then the three invoices, each with its e-way bill, part numbers and
   quantities. Leave the **e-way bill empty on one invoice** and try to confirm.
4. Fill the missing e-way bill in. Leave the photo out.
5. Tap **Confirm pickup**, then tap it a second time straight away, on purpose.
6. Reopen the link from WhatsApp.

Expected
- The page loads and is usable on N1 and N2, with no layout breakage on a 720p screen.
- Step 3 is refused **on the phone**, naming the missing field (AC-1A-OPS-005-1, -3). The server
  half of the refusal is tested from the API in `05-job-link.md` N1.
- Step 5 completes **without a photo** (AC-1A-OPS-005-2) and with no sign-in (AC-1A-MOB-025-1). The LR
  moves to Picked Up, showing the vendor link as actor and the pickup time (`05-job-link.md` H2).
- The server holds **one** pickup with all three invoices, each with its own e-way bill and line
  items (G2, `05-job-link.md` H3).
- The phone shows the pickup as sent, or as pending until sent (G3).
- Step 6: the link has expired. It shows a plain message and no job data (AC-1A-IAM-012-3, S06).

Time
- **T-open:** link tap in WhatsApp → pickup details readable (the "first usable screen" of 1A-MOB-020).
- **T-entry:** first field tapped → all three invoices entered (typing effort on a small screen).
- **T-ack:** Confirm tap → on-screen confirmation (sent or pending).
- **T-server:** Confirm tap → pickup visible on the ops side.

Serves: `05-job-link.md` H1, H2, H3, N1 · QA-MOB-003, QA-NEG-001, QA-NEG-004, UAT-004.

### S02 · Photo and POD

**Purpose:** the driver takes the optional pickup photo and, at delivery, the photo of the signed LR
or POD. This is the riskiest step on a 3 GB phone, because opening the camera can push Chrome out of
memory.
**Jobs:** a fresh pickup like Job 1 (pickup photo); Job 3 and fresh deliveries like it (POD).
**Conditions:** N0, N1, N2, N4 (flapping during upload), and once in a real weak spot. Repeat on N0
with battery saver on, and once on N0 without the screen recorder (section 3.4).
**Observational.** The main output of S02 is what happened when the camera opened, so its result is
recorded as **OBSERVED** with the details (section 9). It still **fails** if it breaks a G rule or
the POD rules in its expected results.

**The N1 throttle does not survive a Chrome kill.** The throttle lives in DevTools on the laptop. If
the camera pushes Chrome out of memory, DevTools disconnects, and when Chrome comes back the page runs
on the phone's real network, unthrottled. For every N1 run, write in the results log whether DevTools
**stayed attached** through the camera step. If it did not, the part of the run after the camera
does not count as N1. That is why S02 also runs on N2 and in a real weak spot, where the weak network
does not depend on the laptop.

Steps
1. On the pickup link, add the optional photo. `CONFIRM` whether the link opens the camera directly or
   offers camera and gallery (TRZ-244).
2. Take the photo with the **rear camera at full resolution**. Stay in the camera app for 30 s before
   accepting the shot, so Android has time to reclaim memory.
3. Return to Chrome. Note whether the page **reloaded** (lost scroll position or typed values).
4. On Job 3's delivery link, enter the recipient name and the delivery date and time, then take the
   photo of the **signed LR or POD** the same way.
5. Submit.

Expected
- If Chrome reloaded after the camera, the photo and everything typed before it are **still there**,
  or the driver is told plainly to retake it (G1, G4). Write down which happened, because this is the
  main finding the test exists to produce.
- The delivery cannot be submitted **without** the POD photo (AC-1A-OPS-012-1, `05-job-link.md` N6).
- The phone shows the POD upload state explicitly: waiting, uploading, sent (AC-1A-OPS-012-2).
- The LR does **not** move to Delivered when the driver submits (`05-job-link.md` H9).
- On N4, the upload resumes or retries without the driver starting again, and the server ends up with
  exactly the photos taken, each once, with no silent overwrite (G1, G2; QA-DOC-004; GAP-E10
  "duplicate photo upload").
- Photos are reduced in size on the phone before upload. A photo over the size or type limit is
  reduced, or refused with a clear message (QA-DOC-002, -003). `CONFIRM` the target size and limits
  (TRZ-229). Write down the original and uploaded size of every photo.

Time
- **T-camera-return:** shutter → back on the job page with the photo shown.
- **T-upload-per-photo:** submit → photo marked as sent, per photo, on each condition.
- **T-server:** submit → POD visible on the ops side.

Serves: `05-job-link.md` H9, N6 · QA-MOB-008, QA-DOC-002, QA-DOC-003, QA-DOC-004, QA-DOC-006, UAT-008.

### S03 · Delivery

**Purpose:** the driver records a clean delivery on its own link; operations then marks it Delivered.
**Jobs:** Job 3 (and fresh deliveries like it for repeats). **Conditions:** N0, N1, N2.

Steps
1. Open Job 3's delivery link from WhatsApp.
2. Enter the recipient name and the delivery date and time, and take the POD photo (as S02, step 4).
3. Look for a signature box and for a way to mark the shipment Delivered.
4. Submit, then tap submit again straight away.
5. On the ops side, mark the shipment **Delivered**, then **POD received**.

Expected
- **No signature** is asked for (BRIEF 4, OQ-085).
- The link has **no control to mark Delivered or POD received**; only the ops user in step 5 can
  (AC-1A-OPS-012-4, `05-job-link.md` N7).
- One delivery capture on the server, with the POD attached to the same LR (G2).
- If a location was available, one GPS stamp is stored with the delivery event (AC-1A-MOB-017-2).
- After step 5, the LR is Delivered with the Ops user as actor, then POD received, and Job 3 leaves
  POD Pending (`05-job-link.md` H10, H11). The job is read-only to ordinary users (AC-1A-OPS-012-3).
- The delivery link no longer allows changes. `CONFIRM` when a delivery link expires and what the
  driver sees then (TRZ-229, open point 2).

Time
- **T-ack**, **T-server** as in S01.

Serves: `05-job-link.md` H9, H10, H11, N6, N7 · QA-MOB-007, QA-MOB-008, QA-DOC-006, UAT-008.

### S04 · Delivered with exceptions, and Delivery failed

**Purpose:** the delivery went wrong. A short or damaged delivery is **Delivered with exceptions**; a
refused delivery or wrong address is **Delivery failed** (1A-LR-020).
**Jobs:** Job 4 (case 1); the extra delivery jobs of section 3.2 (cases 2 to 4). **Conditions:** N0, N1.

Cases
1. **Short:** Job 4, delivered short by one carton.
2. **Damaged:** pieces delivered damaged.
3. **Refused:** the consignee refuses delivery.
4. **Wrong address.**

Steps (each case)
1. Open the job's delivery link. `CONFIRM` whether the driver records the exception on the link, or
   tells ops who records it on the desktop (1A-LR-020 does not say; TRZ-229 / TRZ-244).
2. Cases 1 and 2: enter remarks and take a photo of the shortage or damage. Cases 3 and 4: choose or enter
   the reason.
3. Submit.

Expected
- Cases 1 and 2: after the Ops user's action, the LR is **Delivered with exceptions** with the remarks and
  photo on it, and operations is alerted (AC-1A-LR-020-1, `05-job-link.md` H12).
- Cases 3 and 4: the LR records **Delivery failed** with the reason and allows a re-attempt or a return
  (AC-1A-LR-020-2).
- Remarks, reason and photo all reach the server against the right LR (G1), once (G2).
- `CONFIRM` the delivered piece count validation: a count above the booked pieces, or a negative
  count, is refused with a plain message (TRZ-229).

Time
- **T-ack**, **T-server**, **T-upload-per-photo** for the exception photo, and **T-alert:** submit →
  ops alert raised.

Serves: `05-job-link.md` H12 · QA-MOB-011.

### S05 · Departed for airport

**Purpose:** "Departed for airport" moves the LR to *In Transit to Airport* and sends the airport team
one WhatsApp alert (1A-OPS-007). This script follows `05-job-link.md`: the pickup link expires when the
pickup completes, so **ops marks the departure on the desktop** (section 2.3).
**Jobs:** Job 1 after S01, and fresh pickups for cases 2 and 3. **Conditions:** N0, N3.
**Needs live WhatsApp (TRZ-206).** An alert seen only on a stub is recorded **passed on stub**.

Cases
1. **Ops marks it after the pickup has synced.** After S01, the Ops user marks Job 1 Departed for
   airport on the desktop. The driver reopens Job 1's link and looks for the button.
2. **Ops marks it while the pickup is still queued on the phone.** The driver records a fresh pickup
   on N3. While the phone is still offline, the Ops user tries to mark it Departed for airport. After
   5 minutes, restore N0.
3. **The driver taps it on the link.** `CONFIRM`: run only if the client decides the link stays live
   after the pickup (open point 1). On N3, tap **Departed for airport**; wait 5 minutes; restore N0.
   On a second job, let ops mark the departure on the desktop **while** the driver taps it on N3;
   then restore N0.

Expected
- Case 1: the LR moves to In Transit to Airport with the Ops user as actor and the time. The airport
  team's handset gets **one** WhatsApp alert, labelled as a test, and the LR appears on the airport
  user's task list (AC-1A-OPS-007-1, -2; `05-job-link.md` H4). The driver's link shows the plain
  expired message, with no departure button (`05-job-link.md` N4).
- Case 2: `CONFIRM` whether the desktop refuses a departure before the pickup has reached the server
  (QA-NEG-003). Either way, once the signal is back the pickup lands once, with its phone capture
  time, and the LR history is in the right order (pickup before departure). Nothing is silently
  dropped (G1), and the airport team gets one alert only (G2, QA-NOT-003). If the phone's queued
  pickup is rejected, the driver sees why in plain English (1A-MOB-004).
- Case 3: the tap is accepted with no signal and shown as pending (G3); it is sent once when the
  signal returns (G1, G2); the stored time is the **phone time of the tap**, with the server receipt
  time alongside (1A-MOB-022). With ops marking it at the same time, the LR is in that state once,
  with who did it recorded (AC-1A-OPS-007-2); a rejected tap is explained to the driver, and the
  airport team does not get a second alert.

Time
- **T-alert:** ops mark (case 1) or signal restored (cases 2, 3) → WhatsApp alert received by the
  airport team's test number.
- **T-drain:** signal restored → LR shows the right state on the ops side (cases 2, 3).

Serves: `05-job-link.md` H4, N4 · QA-NOT-003, QA-NEG-003, QA-NEG-009, QA-MOB-012.

### S06 · Link expired, wrong job, reassigned

**Purpose:** the link is no longer valid, or points at a job the driver should not see. The pickup
link expires when the pickup is completed (1A-MOB-025, 1A-IAM-012).
**Jobs:** Job 1, Job 5, a fresh pickup, and the pickup to be reassigned. **Conditions:** N0, plus
cases 3 and 5 on N3.

Cases
1. **After completion.** Open Job 1's link after S01 completed its pickup.
2. **Another job.** Change the job reference or token in Job 1's link to Job 5's, and open it. Then
   change it to a made-up value.
3. **Completed offline.** On N3, confirm a fresh pickup, then keep using the link (add a photo, look
   for Departed for airport), then restore N0.
4. **Link forwarded.** Forward the WhatsApp link to a second phone and open it there while the first
   phone is mid-job. Then submit the pickup on both phones, the second one with a different weight.
   `CONFIRM` whether a link is tied to one device (TRZ-229).
5. **Pickup reassigned.** Open the pickup's link on N0 (so the job is cached), switch to N3, and record
   the pickup. While the phone is offline, the Ops user reassigns the pickup to another vendor or
   driver. Restore N0. Repeat once with the phone online throughout, reloading the link after the
   reassignment.

Expected
- Cases 1 and 2: a **plain message that exposes no data** (AC-1A-IAM-012-3). No raw error, no blank
  page (G4), nothing from Job 5, its shipper, the master or any other pickup (AC-1A-IAM-012-2, G8).
  Job 5's id gives the same answer as the made-up value (`05-job-link.md` N3).
- On every screen the link shows: no buy rate, vendor cost, margin, master air waybill or other
  shipper (G8; `05-job-link.md` N5 checks the API responses).
- Case 3: the phone does not know the pickup is "completed" until it syncs. Whatever the driver queued
  after the pickup is **not silently thrown away**: it is accepted, or the driver and ops are both told
  it was rejected (G1, 1A-MOB-004). `CONFIRM` which (open point 1).
- Case 4 **passes** whichever device rule TRZ-229 chooses, if all of these hold:
  - the second phone is either refused with a plain message that exposes no job data, or opens the
    same job (G4, G8);
  - if both phones submit, the server ends with **one** pickup. The second submission is refused or
    recognised as the same update, and that phone's driver is told in plain English (1A-MOB-004);
  - nothing either phone entered is overwritten silently.

  It **fails** on two pickup records (G2), a silent overwrite (1A-MOB-004), a raw error or blank page
  (G4), or data from any other job (G8). Write down which behaviour you saw.
- Case 5: `CONFIRM` the rule (BRIEF 4 open point; open point 4). Whatever it is: once the server knows
  of the reassignment, the old link stops showing the job (G8); the old driver's queued pickup is
  **neither silently applied nor silently dropped**, and the driver and ops are both told what
  happened (G1, 1A-MOB-004); the LR never ends up with two pickups (G2).

Time
- **T-open** to the expiry message on N0 (it should not be slower than a normal job page).

Serves: `05-job-link.md` N3, N4, N5 · QA-MOB-002, QA-NEG-002, QA-NEG-009.

### S07 · GPS denied

**Purpose:** location is refused or unavailable. The GPS stamp is **optional and never blocks
completion** (1A-MOB-017; BRIEF 4's TRZ-229 done-when). `05-job-link.md` does not test this
(GAP-C31); this script does.
**Jobs:** fresh pickups and deliveries. **Conditions:** N0.

Cases
1. Tap **Block** on Chrome's location prompt.
2. Allow in Chrome, but switch device Location **off** in quick settings.
3. Allow, then revoke it mid-job (Chrome → site settings → Location → Block) and continue.
4. Location on but no fix yet (indoors, first use after a restart).

Expected
- In every case the driver **can still complete the pickup and the delivery** (AC-1A-MOB-017-1).
- The server records that location was **not captured**, not a blank or a stale position
  (AC-1A-MOB-017-1).
- There is no endless "getting location" wait: completion is never held up by GPS (G4).
  `CONFIRM` how long the link waits for a fix before carrying on (TRZ-229).
- When location is allowed, exactly **one** stamp is stored with the pickup event and one with the
  delivery event, and nothing is tracked in between (AC-1A-MOB-017-2). Location requests do **not**
  appear in DevTools' Network panel, so check this in two other ways:
  - **Android's location indicator.** Android shows an indicator in the status bar while an app reads
    location. On the screen recording, watch it from opening the link to the end of the delivery: it
    should appear only around the pickup and delivery confirmations, and never in case 1. `CONFIRM`
    where HyperOS shows it on the A7 before the first run.
  - **A location override, with the requests logged.** With the laptop attached, set a known position
    in DevTools → **Sensors → Location**. After the page loads, paste the snippet below into the
    Console. It logs every location request with its time. Pass: no `watchPosition` call at all, and
    no `getCurrentPosition` call outside the two confirmations. The snippet is lost when the page
    reloads, so paste it again after any reload. Also check that the stamps stored on the server
    are the override position.

    ```js
    ['getCurrentPosition', 'watchPosition'].forEach((name) => {
      const original = navigator.geolocation[name].bind(navigator.geolocation);
      navigator.geolocation[name] = (...args) => {
        console.log('[geo]', name, new Date().toISOString());
        return original(...args);
      };
    });
    ```
- Note: OQ-024 said "no GPS capture" at pickup and conflicts with this rule (GAP-C31, open). Test
  against 1A-MOB-017 and log any difference.

Time
- **T-gps:** step start → location stamped, or the step continues without it (cases 1, 2 and 4).

Serves: BRIEF 4 D4 (no `05-job-link.md` step; not tested there).

### S08 · Clock offset

**Purpose:** the phone's clock is wrong. Rule (1A-MOB-022): both times are stored; the phone time is
used unless the offset at sync is **over 15 minutes**, in which case the entry is **flagged** and the
capture time is **corrected** by the offset.
**Jobs:** fresh pickups and deliveries. **Conditions:** N0, and N3 → N0 for case 4.

Set-up: Settings → Date & time → turn **automatic time off**, then set the clock as each case says.
Keep offsets within ±1 day, because a much larger offset breaks HTTPS certificate checks and tests
the browser instead of the job link.

Cases
1. Phone **10 minutes behind** (under the threshold). Confirm a pickup on N0.
2. Phone **20 minutes ahead** (just over). Confirm a pickup on N0.
3. Phone **1 day ahead**. Confirm a pickup on N0.
4. Phone **2 hours behind**. Record a delivery on N3, restore N0 after 10 minutes.
5. **Phone clock against link expiry.** (a) On a fresh pickup link that has not been used, set the
   phone **1 day ahead** and open the link. (b) After a pickup has completed (so its link has
   expired), set the phone **1 day behind** and open that link again.

Expected
- Every event stores **both** the phone time and the server receipt time (AC-1A-MOB-022-2).
- Case 1: not flagged; the reported time is the phone time.
- Cases 2, 3 and 4: **flagged**, and the reported time is corrected by the offset, so it matches the
  reference clock to within a minute (AC-1A-MOB-022-1).
- Case 4: the queued delivery keeps its phone capture time, corrected at sync, and is **not** shown
  with the sync time as the delivery time (`05-job-link.md` H7).
- Case 5: the phone's clock never decides whether the link works. (a) **passes** if the job opens
  and the pickup can be completed, with its time flagged and corrected as in case 3. (b) **passes**
  if the link still shows the plain expired message with no job data (AC-1A-IAM-012-3). A link
  refused in (a), or reopened in (b), **fails**.
- Event order on the LR is still correct in every case (GAP-E10).

Time
- Write down the phone time, the reference time and the time ops shows for every tap.

Serves: `05-job-link.md` H7.

### S09 · Weak signal

**Purpose:** a whole pickup and a whole delivery done on a slow, lossy connection, measured for
1A-MOB-020. BRIEF 4's TRZ-246 done-when asks for "weak and then no signal": this is the weak half,
S10 the no-signal half.
**Jobs:** a fresh pickup like Job 1 and a fresh delivery like Job 3 per condition.
**Conditions:** N0 (baseline), N1 and N2. Repeat once in a real weak spot.

Steps
1. Note mobile data used by Chrome and the battery %.
2. Open the pickup link and record the pickup with a photo. Ops marks Departed for airport on the
   desktop (S05 case 1).
3. Open the delivery link and record the delivery with the POD photo.
4. While a photo is uploading, tap Submit again, and press the back button once.
5. In the middle of a job, switch to WhatsApp for 2 minutes, then come back to Chrome.
6. Note mobile data and battery again.

Expected
- Every screen becomes usable, even if slowly, and anything slow shows progress (G4).
- Double taps and the back press create no duplicates (G2).
- Coming back from WhatsApp keeps the driver's place and any pending work (G6).
- The server ends up with exactly one of each step and every photo (G1, G2).
- Targets for 1A-MOB-020 are **not yet agreed**. This run produces the numbers to agree them from, so
  record them in full. As a reference only: OQ-130 sets under 2 seconds for common screens, for
  office users on a normal connection.

Time and measure
- **T-open**, **T-ack** for each step, **T-upload-per-photo**, and **T-job-total** for the pickup
  (open → pickup visible on ops) and for the delivery (open → delivery visible on ops), each on N0,
  N1 and N2.
- **Data per job (MB)** on each condition, and **battery used per job (%)** on N0, N2 and the real
  weak spot. N1 is tethered to the laptop, which charges the phone, so N1 has no battery figure
  (section 3.4).

Serves: `05-job-link.md` H8 (weak-signal half) · QA-MOB-011; test plan §19 Performance and Mobile
(intermittent connectivity).

### S10 · No signal

**Purpose:** the driver works with no connection, then gets signal back. There is **no offline time
limit** (AC-1A-MOB-003-6, BRIEF 4).
**Jobs:** Job 2, plus fresh pickups and deliveries. **Conditions:** N3, then N0. Repeat with battery
saver on.

Cases
1. **Opened with no signal.** Airplane mode on **before** opening a link for the first time.
2. **Lost mid-pickup (Job 2).** Open Job 2's link on N0 (so the job is cached), switch to N3,
   **reload the page**, then record the pickup with a photo. Check what the Ops user's view shows.
   Restore N0 after 10 minutes.
3. **Chrome closed while work is pending.** As case 2, but swipe Chrome away from recent apps before
   restoring signal. Restore signal, then reopen the link from WhatsApp.
4. **Phone restarted while work is pending.** As case 2, but restart the phone before restoring signal.
5. **Long wait.** As case 2, but leave the phone on N3 **overnight, at least 12 hours**, before
   restoring signal. Leave the screen off and the phone on its charger so it does not run flat (no
   battery figure for this case).
6. **Conflict.** As case 2, but while the phone is offline, ops changes the pickup's weight on the
   desktop. Then restore signal.
7. **Several invoices offline (TRZ-053).** On a fresh pickup set up like Job 1, open the link on N0,
   switch to N3, and enter all three invoices with their e-way bills, part numbers and quantities.
   Try once to confirm with one e-way bill missing, then complete it. Restore N0.
8. **Delivery offline.** Open a fresh delivery link on N0, switch to N3, record the recipient, the
   date and time and the POD photo. Restore N0 after 10 minutes.

Expected
- Case 1: the link cannot have cached the job yet, so it shows a plain "no connection" message with a
  retry, never Chrome's offline dinosaur page (G4). `CONFIRM` the wording (TRZ-244).
- Case 2: the job still shows after the reload with no signal. The phone shows the pickup as waiting
  to send, and the Ops user's view shows it as pending sync (G3, `05-job-link.md` H5). Once the signal
  is back, the pickup and photo reach the server once, the LR has one Picked Up entry and one set of
  references, and the pending-sync flag clears (G1, G2; AC-1A-MOB-025-2; `05-job-link.md` H6). The
  pickup time is the phone capture time, with the server receipt time stored too (`05-job-link.md` H7).
- Cases 3 and 4: pending work is still there when the link is reopened, and is sent (G6).
- Case 5: nothing is dropped after the long wait (G7).
- Case 6: the server value wins. The driver is told which field changed, the old and new values and
  why, in English, and must acknowledge. The weight is never overwritten silently (AC-1A-MOB-004-1, -2).
- Case 7: the missing e-way bill is refused **on the phone, with no signal**. After sync, all three
  invoices reach the server once, each with its own e-way bill and line items; none is merged,
  dropped or doubled (G1, G2; TRZ-053).
- Case 8: the delivery and POD are queued and shown as pending, then reach the server once, with the
  phone capture time (G1, G2, G3, G5). The LR does not move to Delivered until ops marks it.
- `CONFIRM` what operations sees **while** the phone is still offline. AC-1A-MOB-025-2 says pending
  sync shows to operations "until then", but the server cannot know about updates it has not
  received (open point 7).

Time
- **T-drain:** signal restored → everything visible on ops, for cases 2 to 5, 7 and 8.
- How long until the phone shows "all sent" after the signal is back.

Serves: `05-job-link.md` H5, H6, H7, H8 (no-signal half) · QA-MOB-009, QA-NEG-004, QA-NEG-009.

### S11 · Network handover

**Purpose:** the phone changes network in the middle of a step. Each change drops the connections
that are open, so an upload in flight has to resume or retry.
**Jobs:** fresh pickups and deliveries. **Conditions:** N6.

Cases
1. **Wi-Fi to mobile data.** Start on Wi-Fi with mobile data also on. Start the pickup photo upload,
   then turn Wi-Fi off (or walk out of range) while it uploads.
2. **Mobile data to Wi-Fi.** Start on mobile data, then join a known Wi-Fi network while the POD photo
   uploads.
3. **4G down to 2G.** On the Airtel or Vi SIM, set Preferred network type to **2G only** while the
   pickup is being confirmed.

Expected
- The step completes without the driver starting again. An upload that was cut off resumes or is
  retried (G1).
- The server ends with exactly one pickup or delivery, and each photo once (G2).
- The phone shows the true state throughout: pending while the network changes, sent once it lands
  (G3). No browser error page (G4).

Time
- **T-upload-per-photo**, and how long after the change the upload carries on.

Serves: `05-job-link.md` H8 · QA-MOB-011, QA-NEG-004.

### S12 · Connected, but no internet

**Purpose:** the phone shows bars or Wi-Fi, but nothing gets through. The browser still reports
"online" in this state, so the link cannot rely on that alone.
**Jobs:** fresh pickups. **Conditions:** N5, then N0.

Cases
1. **Wi-Fi with no internet.** Turn mobile data off, then join a hotspot from a second phone whose
   own mobile data is off.
2. **Captive portal.** Turn mobile data off, then join a Wi-Fi that needs a sign-in page (airport,
   hotel or guest Wi-Fi) and do not sign in. `CONFIRM` a network like this is available for the test.
3. **Data pack ended.** Wi-Fi off, on a SIM with no data balance left.

In cases 1 and 2, mobile data must stay **off** until step 3. If it is on, Android keeps using it
while the Wi-Fi fails its internet check, the pickup goes out over mobile data, and the run does not
test N5. Write in the results log that mobile data was off.

Steps (each case)
1. Open the link on N0 so the job is cached, then switch to the case's network.
2. Record the pickup with a photo and confirm.
3. Wait 2 minutes, then restore N0.

Expected
- The phone does **not** show the pickup as sent. It shows it as waiting to send, as it would with no
  signal (G3).
- A captive portal's sign-in page never appears inside the job link and is never taken as a reply
  from the server. Nothing the driver entered is lost (G1, G4).
- No endless spinner: a request that hangs gives up and the update waits in the queue (G4).
- Once N0 is back, everything is sent once (G1, G2).

Time
- Confirm tap → the phone shows "waiting to send". Write it down: a long wait here is what a driver
  on a dead Wi-Fi sees.

Serves: QA-MOB-011, QA-NEG-004.

### S13 · Signal back while Chrome is in the background or the phone is locked

**Purpose:** the driver queues work with no signal, then puts the phone in a pocket. The signal comes
back while Chrome is in the background or the screen is locked. Does the queue send then, or only
when the driver next opens the link?
**Jobs:** fresh pickups and deliveries. **Conditions:** N3, then N0. Case 3 with battery saver on.

Cases
1. **Chrome in the background.** Queue a pickup on N3. Switch to WhatsApp. Restore N0, wait 10
   minutes, and check the ops side **before** going back to Chrome.
2. **Phone locked.** Queue a delivery with its POD photo on N3. Lock the screen. Restore N0 from the
   lock-screen quick settings, wait 10 minutes, check the ops side, then unlock.
3. **Locked, battery saver on.** As case 2.

Expected
- Nothing is lost and nothing is doubled, whichever way it is sent (G1, G2).
- At the latest, the queue sends as soon as the driver is back on the link, without them submitting
  again (G1).
- The ops side shows pending sync until the work lands, and the phone shows the true state as soon as
  it is unlocked (G3).
- **OBSERVED:** whether the work was sent while Chrome was in the background or the phone was
  locked, and when it landed. `CONFIRM` whether TRZ-229 promises sending in the background (section 8,
  open point 15).

Time
- **T-drain** from signal restored, and from the driver going back to the link.

Serves: `05-job-link.md` H5, H6 · QA-MOB-009.

### S14 · Lost acknowledgement

**Purpose:** the update reaches the server, but the reply never reaches the phone. The phone thinks
it failed and sends it again. This is where duplicates come from.
**Jobs:** fresh pickups, and one fresh delivery. **Conditions:** N1 with a DevTools profile of **3000 ms
latency**, then N3, then N0.

Steps
1. Fill in a pickup on the throttled link.
2. Tap **Confirm pickup**, and turn airplane mode on about **1 second** later, after the request has
   left but before the reply comes back.
3. Wait 2 minutes, then restore N0.
4. Do this **5 times**, with a fresh pickup each time, because the timing is luck. For each try,
   record from the server whether the pickup had already arrived before airplane mode went on (its
   server receipt time against the time you cut the signal).
5. Do it once more for a delivery, cutting the signal when the POD upload shows complete.

**Which tries count.** The DevTools latency may be added inside Chrome after the server has already
answered, so cutting the signal does not always stop the reply reaching the page. A try **counts**
only if both hold: the server receipt time is **before** the moment the signal was cut, **and** the
phone did **not** show the update as sent before the signal came back. Write in the results log, for
every try, whether it counted. A try that does not count is not a pass and not a fail. If no try
counts (for the pickup or for the delivery), record S14 as **NOT REPRODUCED**, not PASS. Then add
tries, or drop the reply at a proxy or with a server-side test delay until one counts (`CONFIRM`
whether TRZ-229 offers such a delay).
Run IDs name the try: `S14-try3-N1`, `S14-delivery-N1`.

Expected (for every try that counts)
- The server holds **exactly one** pickup, delivery or photo, including when the first request
  landed and the phone sent it again (G2, AC-1A-MOB-003-3).
- The phone ends showing the update as sent, not as failed and not as two entries (G3).
- A retry never raises a second alert or WhatsApp message to anyone (G2, QA-NOT-003).

Serves: QA-NEG-004, QA-NOT-003.

### S15 · The same link open in two tabs

**Purpose:** the driver opens the link twice. Tapping it again in WhatsApp can open a second tab.
**Jobs:** fresh pickups. **Conditions:** N0, and N3 then N0 for case 2.

Cases
1. **Both online.** Open the link in tab A and tab B. Confirm the pickup in tab A, then confirm it in
   tab B with a different weight.
2. **Both offline.** On N3, queue the pickup in tab A, and again in tab B with a different weight.
   Restore N0.
3. **A stale tab.** Open tab B, then confirm the pickup in tab A. Go back to tab B and try to confirm
   there.

Expected
- The server ends with **one** pickup (G2). The second confirmation is refused or recognised as the
  same update, and the driver is told in plain English. Nothing is overwritten silently (1A-MOB-004).
- Each tab shows the true state when it is next looked at. Tab B does not keep showing "not done"
  or "waiting to send" for work the server already has (G3).
- After the pickup completes, both tabs show the plain expired message (S06).

Serves: QA-NEG-004.

### S16 · Chrome killed for memory, or site data cleared

**Purpose:** the queue lives in the browser. S02 covers Chrome being pushed out by the camera; this
covers the other ways the browser loses it.
**Jobs:** fresh pickups. **Conditions:** N3, then N0.

Cases
1. **Killed by other apps.** Queue a pickup on N3. Then open YouTube, Maps and the camera in turn,
   using each for a minute, until going back to Chrome reloads the page. Restore N0.
2. **Site data cleared.** Queue a pickup on N3. In Chrome → Settings → Site settings → All sites →
   the job link's site, tap **Clear data**. Reopen the link from WhatsApp, then restore N0.
3. **Storage check.** With the laptop attached, run `await navigator.storage.persisted()` in the
   DevTools Console on the job link, and write down the answer.

Expected
- Case 1: the pending pickup is still there after the reload and is sent once N0 is back (G1, G6).
- Case 2: clearing site data deletes what was queued, and no web page can prevent that. The pass
  condition is honesty: the reopened link never says the work was sent. It shows the job as not yet
  done (or the expired message, if the server says so), and the ops side never showed it as
  received. Record the loss as a finding against section 8 open point 8, not as a G1 failure.
- Case 3, **OBSERVED:** `false` means Chrome may clear the queue by itself when the phone runs short
  of space. Raise it against open point 8.

Serves: `05-job-link.md` H5 · QA-MOB-009.

### S17 · Which browser WhatsApp opens the link in

**Purpose:** a link tapped in WhatsApp does not always open in Chrome. It can open in WhatsApp's own
in-app browser, a Chrome Custom Tab, or the phone's default browser, which on a Redmi can be
Xiaomi's own. Each can keep its own storage, so work queued in one may not be visible in another.
**Jobs:** fresh pickups. **Conditions:** N0, and N3 then N0 for case 3.

Cases
1. **Chrome as default browser.** Tap the link in WhatsApp. Write down what opened: WhatsApp's in-app
   browser, a Chrome Custom Tab, or Chrome itself (look at the top bar and the menu).
2. **Phone's own browser as default.** Set the default browser to the phone's own browser (Settings →
   Apps → Default apps → Browser; the path may differ on HyperOS). Tap the link again and write down
   what opened. Set Chrome back as default afterwards.
3. **Work queued, then opened elsewhere.** In whatever case 1 opened, queue a pickup on N3. Close it,
   open the same link in full Chrome (menu → Open in Chrome, or paste the link), and look for the
   queued pickup. Restore N0.

Expected
- The link works fully in whatever WhatsApp opens: nothing missing, no layout breakage (G4).
- Case 3: queued work is never stranded where the driver cannot find it. It passes if the work is
  visible and sent from the browser the driver ends up in, **or** the link tells the driver plainly
  to go back to the browser where it was queued, **or** the link moves the driver into Chrome before
  anything is captured. Showing a fresh, empty job in the second browser while the first holds unsent
  work **fails** G1.
- Write down every browser the link opened in, with its version. `CONFIRM` which browsers TRZ-229
  supports (section 8, open point 16).

Serves: `05-job-link.md` H1.

## 6 · Run order

1. Device set-up (3.1) and the S01 baseline on N0, to check the environment works.
2. S02 next, because it is the highest risk and its result may change other scenarios.
3. S10, S09, then S01, S03, S04, S05 on their named conditions.
4. S11, S12, S13 and S14, which use the same network set-ups.
5. S15, S16, S17, S06, S07 and S08 last, because they change the phone's settings or clear its data.
   Afterwards put the clock back to automatic, location back on, and Chrome back as the default
   browser.

**For `05-job-link.md` H8:** run S01 (H1, H2) and S10 case 2 (H5, H6) in the real weak spot, then tick
H8 in `05-job-link.md` with the run IDs from section 9.

## 7 · Traceability

**BRIEF 4 done-when, used as the TRZ-229 and TRZ-246 criteria until the TRZ-229 issue text is read:**

| Ref | BRIEF 4 done-when (short form) |
|---|---|
| D1 | On a low-end Android browser with no install and no login, the link opens only that pickup (TRZ-229) |
| D2 | With signal off the driver records pickup, photo and delivery; the updates sync later with a pending-sync flag visible to ops (TRZ-229) |
| D3 | Departed for airport triggers the airport alert (TRZ-229) |
| D4 | GPS is captured when permitted and never blocks completion (TRZ-229) |
| D5 | An offset over 15 minutes is flagged (TRZ-229) |
| D6 | The link stops working when the pickup completes (TRZ-229) |
| E1 | On a named low-end handset with weak and then no signal, each driver flow completes offline and syncs, with the pending-sync flag visible to ops (TRZ-246) |
| E2 | Results are recorded per scenario with timings (TRZ-246) |
| E3 | Defects are logged with severity before UAT (TRZ-246) |

| Scenario | Workbook acceptance criteria | BRIEF 4 | `05-job-link.md` | Test plan v0.8 | TRZ-244 screen |
|---|---|---|---|---|---|
| S01 Pickup | AC-1A-MOB-025-1, AC-1A-OPS-005-1/-2/-3, AC-1A-IAM-012-1/-2 | D1, D6 | H1, H2, H3, N1 | QA-MOB-003, QA-NEG-001, QA-NEG-004, UAT-004 | |
| S02 Photo and POD | AC-1A-OPS-012-1/-2, AC-1A-MOB-003-3, GAP-E10 | D2 | H9, N6 | QA-MOB-008, QA-DOC-002/-003/-004/-006, UAT-008 | |
| S03 Delivery | AC-1A-OPS-012-1/-3/-4, AC-1A-MOB-017-2 | None | H9, H10, H11, N6, N7 | QA-MOB-007, QA-MOB-008, QA-DOC-006, UAT-008 | |
| S04 Exceptions / failed | AC-1A-LR-020-1/-2 | None | H12 | QA-MOB-011 | |
| S05 Departed for airport | AC-1A-OPS-007-1/-2, AC-1A-MOB-004-1 | D3 | H4, N4 | QA-NOT-003, QA-NEG-003, QA-NEG-009, QA-MOB-012 | |
| S06 Expired / wrong job / reassigned | AC-1A-IAM-012-1/-2/-3, AC-1A-MOB-025-3, AC-1A-VEN-010-1 | D1, D6 | N3, N4, N5 | QA-MOB-002, QA-NEG-002, QA-NEG-009 | |
| S07 GPS denied | AC-1A-MOB-017-1/-2 | D4 | not tested there | None | |
| S08 Clock offset | AC-1A-MOB-022-1/-2, GAP-E10 | D5 | H7 | None | |
| S09 Weak signal | AC-1A-MOB-020-1/-2, AC-1A-MOB-003-3 | E1, E2 | H8 | QA-MOB-011, §19 Performance, §19 Mobile | |
| S10 No signal | AC-1A-MOB-025-2, AC-1A-MOB-003-1/-2/-6, AC-1A-MOB-004-1/-2 | D2, E1 | H5, H6, H7, H8 | QA-MOB-009, QA-NEG-004, QA-NEG-009 | |
| S11 Network handover | AC-1A-MOB-025-2, AC-1A-MOB-003-3 | D2, E1 | H8 | QA-MOB-011, QA-NEG-004 | |
| S12 Connected, no internet | AC-1A-MOB-025-2, AC-1A-MOB-003-3 | D2, E1 | None | QA-MOB-011, QA-NEG-004 | |
| S13 Signal back while backgrounded or locked | AC-1A-MOB-025-2, AC-1A-MOB-003-3 | D2, E1 | H5, H6 | QA-MOB-009 | |
| S14 Lost acknowledgement | AC-1A-MOB-003-3 | D2 | None | QA-NEG-004, QA-NOT-003 | |
| S15 Two tabs | AC-1A-MOB-003-3, AC-1A-MOB-004-1/-2 | D1 | None | QA-NEG-004 | |
| S16 Chrome killed, or site data cleared | AC-1A-MOB-003-2 (if the web app is held to it, open point 8) | D2 | H5 | QA-MOB-009 | |
| S17 Which browser opens the link | AC-1A-MOB-025-1 | D1 | H1 | None | |
| All | **AC-1A-MOB-025-4, AC-1A-MOB-014-4** (passes the offline script on a low-end Android phone with weak signal); AC-1A-MOB-014-2 (defects carry model and OS) | E2, E3 | H8 | §24 evidence | |

AC-1A-MOB-025-5 is cut short in the workbook extract ("Tapping"), so, as in `05-job-link.md`, it is
not cited.

Every BRIEF 4 done-when item for TRZ-229 (D1 to D6) and TRZ-246 (E1 to E3) is covered by at least one
scenario. BRIEF 4's TRZ-228 done-when (three pickups and three cost lines on one master, the
at-airport gate) is not something the phone does, so it is not tested here, except "a driver sees
only their own pickups" (S01, S06). When the TRZ-229 issue text is read, check it against this table
and add a scenario for any criterion no scenario covers. Fill the last column from TRZ-244.

## 8 · Open points to close before TRZ-246

1. **Link expiry vs Departed for airport.** 1A-MOB-025 says the link expires when the pickup is
   completed, yet has the driver tap "Departed for airport" on it, which comes after. BRIEF 4 also has
   the driver tap it (OQ-144). This script follows `05-job-link.md`: ops marks it on the desktop.
   If the client decides the link stays live, S05 case 3 and S06 case 3 become required, and S01
   step 6 changes. (Affects S01, S05, S06.)
2. **When a delivery link expires**, and what the driver sees after ops marks Delivered. (S03.)
3. **One link per pickup.** BRIEF 4 assumes one link per pickup and asks ops to confirm; the workbook
   says the link "shows only the pickups assigned to that driver", in the plural. (S01.)
4. **Pickup reassigned.** Token lifetime, and what happens to the old link and to a pickup the old
   driver queued offline (BRIEF 4 open point). (S06 case 5.)
5. **Desktop departure before the queued pickup lands.** Does the desktop refuse it? (S05 case 2.)
6. **Who records a delivery exception or failure:** the driver on the link, or ops on the desktop?
   (1A-LR-020 is silent; affects S04.)
7. **What operations sees while the phone is offline.** AC-1A-MOB-025-2 says pending sync shows to
   ops until the signal returns; confirm what that means in practice. (Affects S05, S10.)
8. **Does the web app have to survive Chrome being closed and a phone restart** (G6)? AC-1A-MOB-003-2
   requires it of the staff app; AC-1A-MOB-025-4 points at "the offline script" without saying
   whether that covers it. Browser storage on a low-RAM phone can be cleared, so confirm the promise.
   (Affects S09, S10.)
9. **GPS at pickup:** 1A-MOB-017 (optional stamp) and OQ-024 ("no GPS capture") disagree (GAP-C31).
   This script tests 1A-MOB-017. Also: how long to wait for a fix before carrying on.
10. **Photo rules:** the pickup photo is optional pending Broekman's confirmation (1A-OPS-005, BRIEF 4);
    camera only or gallery too; target upload size; size and type limits (QA-DOC-002, -003).
11. **Delivered piece count validation** (S04).
12. **Test environment:** the job link is not built yet (`05-job-link.md`, "Built today"); how a
    tester gets a link through the build's own route; and where the server-side record (both times,
    the "flagged" mark, who did it) is checked.
13. **1A-MOB-020 targets:** first usable screen, pickup capture, sync time, MB per shift, battery per
    shift. Not yet agreed; S09 produces the measurements to set them.
14. **Requirement IDs on the issue:** TRZ-248 names 1A-MOB-003 and 1A-MOB-020, but 1A-MOB-003 is the
    staff app. The job link is **1A-MOB-025**, and the criterion this test closes is AC-1A-MOB-025-4 /
    AC-1A-MOB-014-4. Raised on #251; the issue is not edited (the register is the source).
15. **Sending in the background.** Does the link promise to send queued work when signal returns
    while Chrome is in the background or the phone is locked, or only when the driver next opens it?
    (S13.)
16. **Which browsers the link supports**, including WhatsApp's in-app browser and the phone's own
    browser, and what happens to work queued in one when the driver ends up in another. (S17.)

## 9 · Results log (one table per case, per run)

The fields cover the evidence list of test plan v0.8 §24 (test ID, build and environment, timestamp,
actor and role, business identifier, expected and actual result, device and build) and the
recording rules of `05-job-link.md` (commit SHA, seat, screenshot, the record behind each step).

**One result per case.** A scenario with cases (S04, S05, S06, S07, S08, S10 and S11 to S17) gets
one table per case, so a failing case never hides behind a passing scenario. The Run ID names the
case.

**S02 is observational.** Its result is **OBSERVED**, with what happened written in "Expected ·
actual": did Chrome reload after the camera, were the photo and typed values kept, the photo sizes
and the timings. An S02 run is **FAIL** only if it breaks a G rule or the POD rules in S02's expected
results. Findings marked OBSERVED in other scenarios (S13, S16) are recorded the same way.

| Field | Value |
|---|---|
| Run ID | Scenario, case, condition, run: e.g. `S06-c4-N0-run1`, `S02-N4-run1` |
| Test IDs | Scenario and case · `05-job-link.md` step · test plan v0.8 ID(s) |
| Date and time · tester | |
| Environment · build · commit SHA | |
| Device · Android · Chrome version | |
| SIM operator · network condition | |
| Battery saver | on / off |
| Settings changed from factory | Developer options, USB debugging, Show taps, Chrome auto-update off, plus this scenario's changes |
| Screen recorder | on / off |
| DevTools stayed attached (N1 runs) | yes / no, and when it detached |
| Phone clock offset vs reference | |
| Seats used | vendor driver (link) / Ops user / Ops supervisor / Airport team |
| Job number · LR reference · link received at | |
| How the link was obtained | route the build provides / **passed on stub** |
| Expected · actual | |
| Result | PASS / FAIL (which G-rule or expected result) / OBSERVED (S02, and findings marked OBSERVED) / NOT REPRODUCED (S14, no try counted) / passed on stub |
| Timings | T-open … T-server, as listed for the scenario |
| Photo sizes | original → uploaded |
| Mobile data used (MB) · battery used (%) | battery on untethered runs only; write "tethered" on N1 |
| Server-side record | LR status, phone time and server time per event, flagged?, recorded by, photo count |
| Evidence | screen recording file name, screenshots |
| Defects raised | TRZ-… with severity (section 10) |

## 10 · Defects

- Raise each failure with the **"Bug Report"** issue form, labelled `defect`, with its severity under
  [`test-strategy.md`](../test-strategy.md) §5: **S1 Blocker, S2 Critical, S3 Major, S4 Minor**. The
  test plan v0.8 P0 to P4 grades are retired; its P4 (enhancement) is a change request, not a defect.
- Every defect carries the handset model, Android version and Chrome version (AC-1A-MOB-014-2), the run
  ID, the scenario and test IDs, the requirement, and the screen recording.
- Floors, from `05-job-link.md`, "Recording":
  - A pickup or delivery update **lost or applied twice** is data loss or corruption: **S1**. This
    covers any break of G1 or G2.
  - A link that shows **another job, the master, another shipper or any cost** is never below **S2**.
    This covers any break of G8.
- Raise, never lower, on doubt. The QA lead decides disputed severities.
- TRZ-246 is done only when every defect is logged with its severity before UAT (BRIEF 4, E3).
