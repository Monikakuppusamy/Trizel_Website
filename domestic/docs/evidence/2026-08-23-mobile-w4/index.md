# Simulator evidence · TRZ-MOBILE wave 4 · 23 Aug 2026

What each screenshot proves, and one thing it deliberately does not.

**The rig.** iPhone 17, iOS 26.5 (`A18ECE70-06A4-4D45-A827-A11F78DCEF59`). Metro from
`/Users/sr/projects/trizel-mobile-w4` on `lane/mobile-w4`, starting at `a0a74c6` and ending at `a1c3fe3`. The app is the debug build
already in DerivedData; **no Xcode rebuild was run** (8 GB Mac, three other lanes live), so the JS is
served fresh by Metro while the native shell is the 22 Aug one.

**The server.** A demo API on **port 8796** against `trizel_mobile_w4`, a template clone of
`trizel_cleanroom_010003` (45 LRs across all ten states, all eleven personas, real schema, RLS in
force). Every list and timeline below is real server data, not a mock.

> **Why a clone and not a fresh clean-room, and how that resolved.** At 09:23
> `scripts/cleanroom-verify.sh` died at step 1: the Mac had rebooted at 09:15, cleared `/tmp`, and
> taken `/tmp/trizmig/shim4.sql` with it — the Supabase shim lived only there and was in no
> repository, so the artifact that exists to prove a fresh clone reproduces green could not itself
> be reproduced from the clone. TRZ-RPT hit the same wall at 09:22
> (`/tmp/rpt_cleanroom_final3.log`). This lane worked around it by cloning the newest complete
> database rather than taking the shared lock and burning four minutes on a rebuild.
>
> **Another lane then fixed it properly**: the shim was rebuilt at 09:31 and is now committed at
> `migrations/shim/supabase-shim.sql`, with `/tmp` demoted to a cache, and the clean-room went PASS
> at 09:49 (`5b11d29`). **Not a live blocker.** Recorded because the near-miss is the lesson: the
> reproducibility harness was itself unreproducible for about fifteen minutes.
>
> One consequence for anyone re-reading this evidence: **all 44 `trizel_cleanroom_*` databases have
> since been dropped.** `trizel_mobile_w4` survives because this lane cloned it, which is the only
> reason the walkthrough below did not die halfway through.
>
> **Reclaimed 23 Aug, after the lanes merged.** `trizel_mobile_w4` no longer exists; its 31 MB went
> back with eleven other lane databases. What it held is recorded here so a rebuild can be checked
> against it: `tables=205 policies=595 house_records=45 field_personas=11 lsp_roles=5 lsp_grants=62`.
> `scripts/cleanroom-verify.sh` reproduces the schema from empty; `scripts/seed-demo.sql` reproduces
> the rows. The screenshots below and the row identifiers beside them are the evidence, and both are
> in this repository.

---

## Read these two side by side

The point of the event-history work is that the recorded and derived timelines are the same eight
steps in the same order, and only the words inside a step change. Same LR, same screen, minutes
apart:

| | |
|---|---|
| `w4-17-airport-detail-RECORDED-history-en-online.png` | API up. **Picked up · 11 pcs · 320 kg gross · 16:16** · **At airport · Waiting for the airline weight · 18:16** · **MAWB assigned · MAWB 098-44556677 · 6E-332 · 03:16** |
| `w4-22-airport-detail-DERIVED-fallback-en-api-stopped.png` | API stopped, screen re-entered. Identical eight steps, identical order, identical done/live/next. **Every timestamp gone.** No spinner, no error, no layout shift. |

The timestamps come from `domain_events` rows this LR actually has (`PICKUP_COMPLETED`,
`AIRPORT_RECEIVED`, `PRE_ALERT_GENERATED`). The `by {who}` half never renders because **every seeded
event has `actor_name` null** (the demo API resolves it by joining `field_personas`/`drivers` on
`actor_user_id`, and the seed leaves that unset). So the "who did it" half of AT-MOB history is
**unproven**, in either language: it is coded and unit-tested, and no fixture exercises it.

---

## Sign-in and language

| File | Proves |
|---|---|
| `w4-01-signin-en-light.png` | English sign-in, light. Language toggle reachable **before** there is an account. |
| `w4-02-signin-ta-light.png` | Tamil. Whole screen switches, including the night-mode control (`தானாக`). Digits stay Latin against Latin-printed paper. |
| `w4-03-signin-hi-light.png` | Hindi. Same. |
| `w4-08/09/10-driver-list-{en,ta,hi}.png` | Driver module, 6 real LRs pulled over the wire, in all three. |
| `w4-14/15/16-airport-list-{ta,en,hi}.png` | Airport module, 1 inbound + 6 at airport, in all three. |
| `w4-23/24/25-delivery-list-{en,ta,hi}.png` | Delivery module, 3 to deliver + 4 awaiting POD, in all three. |
| `w4-12/13-driver-detail-journey-{en,ta}.png`, `w4-11-driver-detail-journey-hi.png` | Detail screen and the eight-step journey in all three. This LR (`000982`) has only `LR_CREATED` on the server, so these show the **derived** journey. The filename originally said "server-history"; it was renamed, because it was not. |
| `w4-18/19-airport-detail-RECORDED-history-{ta,hi}.png` | The recorded timeline with its timestamps, in Tamil and Hindi. |
| `w4-21-airport-capture-form-en.png` | The airport capture surface: system-computed chargeable weight (display only, Q-06), airline confirmed weight with its critical-field warning, MAWB assignment with the pre-alert note. |

**Layout defect, visible in `w4-09`, `w4-14`, `w4-18`, `w4-24`.** The honesty bar **truncates in
Tamil** once a sync time is appended: `இணைப்பு உள்ளது · வரிசையில் எதுவும் இல்…` and the timestamp is
lost entirely. Tamil is the longest of the three and the only one affected. English and Hindi fit
(`w4-08`, `w4-10`). The bar is the app's honesty about what has and has not been sent, so losing
"synced 09:34" off the end of it is a real loss, not cosmetic.

---

## Night mode

Read `w4-04` and `w4-06` together: same screen, same toggle position, one native flag apart.

| File | Proves |
|---|---|
| `w4-04-signin-hi-auto-follows-system-dark.png` | **The defect.** Phone set to Dark (`xcrun simctl ui … appearance dark`), toggle on `अपने आप` (Auto), cold start: the app **stays light**. |
| `w4-05-signin-hi-manual-override-night.png` | The **manual** Night override works: brand-navy canvas `#0B1628`, accent lifted to `#3B9BE8`, and dark text on the blue button (`onAccent`), exactly as the Calm Control board specifies. |
| `w4-06-signin-hi-auto-follows-system-dark-FIXED.png` | Same screen after patching **one key** in the built bundle's `Info.plist`, `UIUserInterfaceStyle` Light to Automatic, and reinstalling. Auto now follows the system into dark. |
| `w4-07-signin-hi-auto-live-flip-to-light.png` | System flipped Dark to Light **while running**: the app repaints, no restart. `Appearance.addChangeListener` fires and the mutable-palette + root re-render argument in `theme.ts` holds. |

**Root cause.** The JS is correct. `ios/TrizelField/Info.plist` was generated while `app.json` said
`userInterfaceStyle: "light"`, so iOS forces the app to light and
`Appearance.getColorScheme()` can only ever return light. `app.json` on `lane/mobile-w4` already
says `"automatic"`; `ios/` is `.gitignored`, so **no commit can fix this**. The fix is
`npx expo prebuild -p ios --clean` before any build, and it is step 1 of
`trizel-mobile/docs/DEVICE-CERTIFICATION.md` with a PlistBuddy check that it took.

---

## Offline and the sync bar

| File | Proves |
|---|---|
| `w4-20-limited-signal-history-retained.png` | API killed with the detail screen open: the bar goes amber, **Limited signal**, and the recorded timestamps **stay on screen**. Deliberate (`useHistory.ts`): a driver walking into a lift should not watch names disappear from a screen he is reading. |
| `w4-22-…-DERIVED-fallback-en-api-stopped.png` | The same screen **re-entered** while still offline: history resets to null, the derived journey renders, no error. |

The lists keep rendering from local SQLite throughout. The API dying mid-session also put a real
`fetch failed: UnexpectedException: Could not connect to the server. (at
ExpoModulesCore/Promise.swift:56)` on the sign-in screen, raw English inside an otherwise fully
translated screen. That was fixed the same session; see below.

---

## Two defects the walkthrough found, fixed and re-verified

Neither was findable by reading the code; both came from looking at the running app, which is the
argument for the pass.

| File | Proves |
|---|---|
| `w4-26-payment-mode-via-catalogue-hi.png` | The payment mode now comes from the catalogue. A Hindi delivery screen reads `Chennai → Mumbai · TO PAY`. Until today `PREPAID` / `TO PAY` / `TO BE BILLED` were in **no catalogue at all** · both detail screens rendered the server enum with underscores swapped for spaces, so they read correctly in Tamil and Hindi **by accident**, with no test holding them there. Every other billing term (Chargeable, MAWB, GSTIN, E-Way Bill) has an entry and a byte-identical test. This is the one that decides whether a driver asks for money at the door. |
| `w4-27-network-error-translated-hi.png` · `w4-28-network-error-translated-ta.png` | With the API killed, sign-in now fails in the driver's own language. It previously showed `fetch failed: UnexpectedException: Could not connect to the server. (at ExpoModulesCore/Promise.swift:56)` in the middle of an otherwise fully Tamil screen: a Swift file and line number, about a thing he cannot fix. |

Both are committed on `lane/mobile-w4`. `tsc --noEmit` clean, 104 tests in 7 files (was 102).

---

## What the previous session captured (`01-` … `10-`)

Taken 00:47 to 01:00 on 23 Aug by the session that wrote `efc4599`, against a different database and
before the `apiBase` finding was written down. Kept because they are the only night-mode captures of
the sign-in **code** step and of the detail sections under a limited connection. Their filenames
claim "server-history"; that claim was **not re-verified today** and, given every seeded event has a
null actor, should be read as "the timeline rendered", not "the actor rendered".

---

## Not proven here, and needing a handset

No radio genuinely absent · no OS memory kill · no reboot power-cycling flash · no background window
from the real scheduler (`expo-background-task` reports Restricted on the simulator) · no camera, so
**no POD photo anywhere in this evidence** · no daylight legibility · and above all **no proof that a
budget Android renders Tamil conjuncts**, since the app bundles no Indic font and is trusting the OS.
The script for all of that is `trizel-mobile/docs/DEVICE-CERTIFICATION.md`.
