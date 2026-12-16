# End-to-end walkthrough · 24-25 August 2026

Run against `trizel_cleanroom_011204` — freshly seeded, clean-room PASS immediately before this
walkthrough (1397 pgTAP, every vitest suite green, 0 unexpected failures) — so anything found here
is new, not inherited. Demo API on 8790, ops harness (`vite.ops.config.ts`) on 5273. Logged in as
priya/ops (`lsp_operations_manager`) throughout.

**Why this exists.** Every screen in Trizel has been built and verified by a separate lane, each
proving its own slice in isolation — clean-room, pgTAP, vitest. Nobody had walked the full booking
→ LR → MAWB → pre-alert story in one continuous sitting on the live harness. That is exactly the
kind of seam unit and integration tests do not catch, because they are not watching the screen.

## What actually worked, end to end

Taking a booking, converting it to a draft LR, assigning a MAWB, and reading the resulting
pre-alert all worked correctly once the two blocking defects below were understood and worked
around. The pre-alert reader in particular — last night's headline feature — is genuinely solid:
`PA/26/000008` generated correctly for a freshly-created flight, with real recipients (Priya
Natarajan, Karthik Raman), a correctly-formatted master document body covering all 4 LRs with real
consignor/consignee addresses and the weight progression (declared → actual → airport → airline →
chargeable), matching the shape of every other pre-seeded flight on the board exactly. The LR
detail screen's money panel (charges, costs, GP, provenance per line) rendered correctly and
matched what wave 10's AT-FIN-023 work proved in isolation. `POST /svc/outbox/run` — the manual
drain route — worked exactly as documented.

## Findings

### F1 · a 500 at /auth/login renders as "That username and password did not match" · FIXED 9af5546
Reproduced: my own demo-api process had no PGHOST/PGPORT/PGUSER/PGPASSWORD set, so it silently
connected to a *different* Postgres than intended and the login route's DB query threw. The server
correctly returned 500 with the real cause in its own log. The **frontend's catch-all maps any
non-200 from /auth/login to the same "did not match" copy**, so an operator watching a genuine
server-side outage during a demo would be told their password is wrong — exactly the wrong
diagnosis to hand someone in the room. Not a data-safety issue; a UX/observability one.

**Fixed 25-Aug.** All five harnesses (`ops`/`fin`/`portal`/`rpt`/`admin`) carried the identical
hardcoded line; `signIn()` now branches on `r.status` — 401/403 keeps the original message, anything
else says "Something went wrong on our end. Try again in a moment." Verified three ways against a
clean-room-PASS tree: the original repro (wrong PG env vars) now shows the new message; a genuine
wrong password against a healthy connection still shows the original message, unchanged; clean-room
itself stayed green.

### F2 · a lapsed session silently discards a whole form, no warning [HEADLINE FINDING]
Reproduced live. `ACCESS_TTL_MS` defaults to 5 minutes (`demo-api/server.ts:69`). A working
`refresh_token` is issued at login and consumable server-side, but **zero files in
`ui-harness/src` reference it** — confirmed by grep, not assumed. Filled the full "Convert to LR"
form (customer, route, consignor/consignee, cargo) as priya/ops, took several minutes on an
unrelated detour, then submitted. Token had lapsed in the background. No LR-creation request was
ever sent. The screen silently re-rendered a **completely blank** Convert-to-LR form — no error
banner, no "session expired" message, all typed input gone with zero explanation.

Real risk to the founder's stated milestone: any screen where someone spends 5+ minutes — fielding
a question mid-demo, explaining a screen — silently discards their work. Reads as broken software,
not a timeout edge case. Spawned as `task_03250d0e` rather than fixed inline, so the walkthrough
could keep moving through the rest of the story. Two fix options given: wire the existing refresh
endpoint (preferred, no new backend work needed), or at minimum show a visible "session expired"
message instead of silent data loss.

### F3 · the LR form ships with a phantom required row that blocks submission with zero error shown [HEADLINE FINDING] · FIXED bdd3043
Reproduced live, then confirmed against source. `DraftLrForm.tsx:91`, the form's default values:
`packages: [{ pieces: booking.pieces ?? 1, length_cm: '', breadth_cm: '', height_cm: '', packaging: '' }]`
— **every Convert-to-LR form starts with one package-dimension row already present**, and
`PackageSchema` (line 28-33) requires `length_cm`/`breadth_cm`/`height_cm` as positive numbers,
with no `.optional()`. A booking taken by phone with only pieces/weight (the realistic case — a
caller does not know box dimensions) produces a form that **cannot be submitted from its own
default state**, and clicking "Create the LR" does exactly nothing visible: no error text anywhere
on the page, confirmed by `get_page_text`; the button does not disable; no network request fires,
confirmed by monkey-patching `window.fetch` before the click. The only way to discover the cause
is to open the browser console (not available to an operator) or, as I did, read the component
source. Fixed for my own walkthrough by filling plausible dimensions (40/30/25cm) into the
pre-seeded row; submission then worked immediately, confirming the diagnosis exactly.

This is not an edge case — it is the form's OWN DEFAULT STATE for the realistic booking path.

**Fixed 25-Aug, `bdd3043`.** Took the smaller of the two options named above: `packages` now
defaults to an empty array rather than one unfillable row. Nothing downstream assumed a row was
present — the row renderer maps over however many fields exist, and the submit payload already
filtered incomplete rows before this fix, so the change is additive only. Verified two ways:
clean-room PASS on the changed tree (1397 pgTAP, every vitest suite, 0 unexpected failures), and
live — signed in fresh, opened "New LR", confirmed zero package rows in the DOM, filled a booking
with only pieces/weight/commodity exactly as F3 describes, and watched `POST /ops/commands` fire
and the server accept it (`ACCEPT CreateDraftLR -> seq=290`, confirmed in the demo-api's own log).
`formState.errors` was never wired to visible inline messages — that half of the original two-fix
list is still open, and would still matter for any OTHER field that fails validation silently.

### F4 · F2 reproduced a second time, 3 minutes into normal use
While diagnosing F3 (reading source, filling fields carefully), the 5-minute token lapsed again
— `401 /ops/commands -> token_expired` on the actual submit attempt. Not a new finding, but a
second live data point that 5 minutes is genuinely tight for a person working through one form,
not a theoretical concern. Raised `ACCESS_TTL_MS` to 30 minutes for the remainder of this
walkthrough session only, to stop re-tripping F2 while covering the rest of the story — the
running system is otherwise untouched.

### F5 · LR detail shows "Walk-in, no booking" for an LR that has a real booking · FIXED 501a7df
`BLIS/MAA/26/001032` was created via "Convert to LR" from a real phone booking (Coastal Polymers,
taken through "Take a booking"). The database is correct: `house_records.booking_id` points to a
real row in `bookings` with `status='converted'`. The LR detail screen's "Booking" field reads
"Walk-in, no booking" regardless — a display-path bug, not a data bug. Minor relative to F2/F3, but
visible on the first screen anyone opens after creating an LR, and it states something false about
where the shipment came from.

**Fixed 25-Aug.** `LrDetail.tsx` keyed the whole field off `booking_po_number` instead of
`booking_id` — a real booking with no PO number yet (the realistic phone-booking case) read as no
booking at all. Now branches on `booking_id` first, with `booking_po_number` deciding only whether
to show a PO or "No PO number yet" inside that branch. Verified against three real rows on the same
database: a genuinely walk-in LR (`booking_id` null) still says "Walk-in, no booking"; a booking
with a PO number renders exactly as before; a booking with no PO number now reads "No PO number yet
(taken by ops)", confirmed live on screen.
