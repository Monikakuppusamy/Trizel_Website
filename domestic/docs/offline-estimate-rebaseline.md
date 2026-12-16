# Offline Sync Estimate · Rebaseline

**Task:** AT-CRIT-010 (MOB-03) · **Status:** BUILD-READY · **Author:** NERV atomic task, 22 Aug 2026
**Replaces:** the 90-hour line item for offline sync in the client's original work-package
estimation frame (`01-requirement-baseline.md` §23, "offline sync architecture").
**Corroborating top-down figure:** `10-mobile-build-spec.md` §8b identifies this same item as
`MOB-03` in the module dependency graph, sized independently at **260 hours** · *"the largest
single module in the whole programme, larger than the LR and larger than invoicing... the item the
effort estimate costs at 90 hours."*
**Evidence base:** `/Users/sr/projects/trizel-mobile-spike/RUN.md`, 68 numbered verification
results across nine build phases, read in full for this task.

**Rebaselined range: 250–290 hours.**

---

## 1. Why 90 hours was wrong

The 90-hour figure was a single line item in a twenty-package person-day estimate (doc `01` §23),
produced before any code existed and before anyone had distinguished "offline sync" as a category
from the seven distinct subsystems it actually decomposes into. It treated the whole of offline
mobile capture as one undifferentiated line, the way "reports" or "notification engine" got one
line each.

The spike's own two-day scope (doc `10` §6, "the de-risking spike") asked eight narrow questions ·
capture, kill, reopen, reconnect, drain, accept-or-reject, surface-and-hold. That alone does not
justify 260-290 hours. **What justifies the rebaseline is what the spike found once it started
pulling on that thread**, documented in RUN.md as work that was built and verified, not
speculated about:

| Subsystem | Was it in the original 90h scope? | Evidence |
|---|---|---|
| Command queue + dependency-ordered drain + idempotency | Yes · this is what "offline sync" meant | RUN.md tests 1–25 |
| **Pull sync** (server→device, atomic per-page apply, resumable cursor) | **Not named anywhere in doc `01`** | RUN.md tests 32–38, `src/pull.ts` |
| **Offline-safe auth** (hold-not-fail on session expiry, server-resolved persona) | **Not named** | RUN.md tests 39–46, `src/auth.ts` |
| **Version negotiation** (client/server contract mismatch handling) | **Not named** | RUN.md tests 47–53, `src/version.ts` |
| **Background/automatic sync** with backoff | **Not named** | RUN.md tests 54–64, `src/syncEngine.ts` + `src/backgroundSync.ts` |
| **Network auto-detection** (three-state, captive-portal-aware) | **Not named** | RUN.md tests 65–68, `src/network.ts` |
| Two real, previously-unknown bugs found and fixed | **By definition, not budgeted** | See §2 |

Doc `10`'s own failure matrix (§7) lists twelve scenarios and marks three "NOT TESTABLE" at the
time of writing · 7 (pull), 10 (session expiry), 12 (version mismatch) · precisely because
**those three features did not exist yet.** The 90-hour estimate could not have priced work that
had not been identified as separate work. That is the root cause, not sloppy arithmetic: the
estimate was scoped against a feature list that was incomplete, not badly measured against the
list it had.

## 2. What the spike proved that a paper estimate could not have found

Two defects surfaced only because working code was pushed through real failure conditions. Both
are the kind of bug that ships silently in a naive first build and is expensive to find in
production instead of week one:

1. **The `SENDING` trap.** A hung connection (captive portal, dead backhaul) with no `fetch`
   timeout left a command permanently invisible to every future drain (`drain()` only selects
   `PENDING`/`FAILED`). A driver's pickup would be silently stranded · counted in the queue badge,
   appearing to sync, never reaching the server. Fixed with `AbortSignal.timeout(15_000)` and a
   `reclaimStale()` pass on cold start and before every drain. **This is exactly the failure mode
   an offline-first field app exists to prevent**, and it was not in the original twelve-scenario
   failure matrix at all · it is scenario 13, added after the fact.
2. **Backoff not reset after sign-in.** Once auth-hold worked, a 15-minute auth backoff was not
   cleared on successful re-authentication, so a driver who signed back in still waited up to 15
   more minutes for their captured work to send, despite the UI's promise that signing in would
   send it immediately. Fixed with `resetBackoff()` on successful login.

Both bugs are now fixed and reverified (RUN.md, "Verified after fix" tables). The pattern matters
more than the specific fixes: **every one of the bugs this spike found was a quiet gap between
what the product told the driver and what the code actually did**, not a crash. That class of bug
is invisible to a paper estimate and is precisely what de-risking spikes exist to surface before
the real build, not during it.

## 3. What remains · genuinely untested, budgeted as unknowns below

RUN.md is explicit about the edges of what a simulator and a mock server can prove:

- **Real camera** · the simulator has none; the photo picker stood in. Real capture, compression
  and EXIF/orientation handling on an actual device is unverified.
- **True airplane mode** · the simulator fakes connectivity states; a real RF environment (steel
  factory shed, basement CFS) may behave differently from the simulated `OFFLINE`/`LIMITED` states.
- **Background sync on a physical device** · `BGTaskScheduler` is `Restricted` on both Expo Go and
  the Simulator dev client; this can only be proven on real hardware, and iOS gives no delivery
  guarantee even then (doc `10`'s own honesty note: *"never tell a driver their work sends in the
  background"*).
- **Large photos on slow links** · the spike moved a 22 KB thumbnail; a 4 MB handset photo on a 2G
  or congested factory wifi link is a different reliability problem, untested.
- **True disk-full during photo capture** · a missing-file case was tested (graceful `FAILED`); an
  actual full-disk condition was not simulated.
- **Device-wipe policy (scenario 11)** · this is a **product decision**, not an engineering gap:
  what happens to queued photos on a wiped device needs a written stance, not code. Not counted in
  the hours below.
- **Integration against the real Supabase backend** · every test in RUN.md runs against a mock
  endpoint by design (doc `10` §1: *"Real API integration: Yes [blocked by repo access]"*). The
  mechanisms are proven; wiring them to the actual `processed_operations` table, the real
  `domain_events` cursor, and real Supabase Auth is real, currently unstarted work.

## 4. The rebaselined number · bottom-up, by proven subsystem

Each line is scoped to the **client (device) side only** of the subsystem RUN.md verified,
estimated at standard mobile-engineering production-hardening effort for that scope (spike code is
throwaway per doc `10`'s own framing · "not the start of the product" · so each line prices a
proper build, not a copy of the spike). Backend counterparts (the real `processed_operations`
table, the real monotonic `domain_events` cursor, real Supabase Auth endpoints) belong to doc `05`
Migration 5 and `PLT-01`/`PLT-05` respectively · already inside doc `10` §8b's separate 590-hour
"enabling server-side" bucket · and are deliberately **excluded** here to avoid double-counting.

| Subsystem | Hours | Basis |
|---|---:|---|
| Command queue, dependency-ordered drain, idempotency, full migration-safety hardening (§4.1's "release blocker" bar) | 45 | RUN.md tests 1–25 prove the mechanism; production hardening adds full failure-matrix coverage (scenarios 1, 2, 3, 4, 5, 6, 8, 9) and real device-storage edge cases beyond the spike's simulator run |
| Pull sync · paged transactional apply, resumable cursor, poison-record rollback | 40 | RUN.md tests 32–38; two real bugs found (poison record, `payload_json` schema gap) show the atomicity guarantee needed real adversarial testing, not just a happy path |
| Offline-safe auth · Keychain token storage, hold-not-fail semantics, server-resolved persona, role rejection | 35 | RUN.md tests 39–46; excludes the backend auth endpoints themselves (`PLT-01`) |
| Version negotiation · contract-version gate, ordering before auth, hold-not-fail | 18 | RUN.md tests 47–53; smaller surface than auth, same hold-not-fail pattern reused |
| Background/automatic sync · foreground timer, `BGTaskScheduler` best-effort path, backoff curve, single-flight guard, `blockedBy` UI wiring | 40 | RUN.md tests 54–64 plus the backoff-reset bug (§2); the honest two-tier guarantee (reliable foreground vs. best-effort background) is itself a design and messaging surface, not just code |
| Network auto-detection · three-state probe, captive-portal detection, event-driven + debounced, periodic re-probe | 22 | RUN.md tests 65–68; the captive-portal case specifically (HTTP 200 + HTML, OS says connected) needed real adversarial network testing |
| Photo queue hardening · independent drain ordering, byte-integrity verification, no-reupload-after-accept, real device storage/large-file edge cases beyond the 22 KB spike payload | 18 | RUN.md tests 19–25 prove the mechanism; real handset photos and slow links are explicitly untested (§3) |
| Migration-safety process/tooling · a reusable test harness so every future schema change is checked against "does a pending command survive" before merge, per §4.1's release-blocker requirement | 12 | RUN.md test 3 proves one v1→v2 migration is safe; this line budgets making that a repeatable gate, not a one-off proof |
| **Subtotal · proven-scope build** | **230** | |
| Integration contingency · wiring all of the above to the real backend for the first time (real Supabase Auth, real `processed_operations`, real `domain_events` cursor), plus the untested real-device conditions in §3 | 20–60 | Sized as ~10–25% of the subtotal, the standard range for "mechanism proven against a mock, not yet touched a live system" |
| **Total** | **250–290** | |

**Midpoint ≈ 265–270 hours** · within 5–15 hours of the independent top-down `MOB-03` figure of
260 hours from doc `10` §8b's Nerve module graph. Two estimates produced by different methods
(bottom-up from verified spike evidence vs. top-down from the module dependency catalogue)
landing within ~5% of each other is the strongest evidence available that this range, not 90
hours, is the real number.

## 5. What this means for sequencing, not just price

Doc `10` §8b's own accounting puts roughly 160 hours of mobile work as genuinely unblocked today
(spike, shell, SQLite, command queue, conflict classification · a subset of the 230-hour subtotal
above) and roughly 430 hours as blocked on `OPS-03` (the LR) and `OPS-08` (Assignment) landing
first. This rebaseline does not change that dependency structure. It changes what the client is
told the sync engine itself costs, and gives evidence for saying so.

---

## Boundary

This document rebaselines effort only. It encodes no answer to `Q-06` (weight authority) or any
other open client question · the conflict-classification mechanism built and verified in the spike
(RUN.md, "critical field conflict" tests 9, 14–18) is deliberately configuration, not a hard-coded
rule, exactly as doc `10` §5.1 specifies: *"Build the mechanism so either answer is a
configuration, not a rewrite."*
