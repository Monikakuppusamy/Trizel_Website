# Evidence · the pre-alert reader, the phone-in booking, and the draft invoice's exit

TRZ-OPS10 (wave 10) · `AT-DECA-003`, `AT-DECA-002`, `AT-FIN-017`, `AT-FIN-018`.

Three surfaces where the platform had built the server half years-of-waves ago and never the
operator half. In each case the code was not missing — the way in was.

**The headline, because it is the whole point of the reader: the customer copy and the
destination-agent copy of a pre-alert are genuinely different text, not one body under two
labels.** On MAWB 098-44556677 the destination agent's copy is 5,156 characters carrying all
nine LRs; the three customer copies are 2,528 / 2,245 / 2,220 characters carrying three LRs
each, in three disjoint sets. Four distinct md5s. Measured on the stored
`notification_dispatches.rendered_body`, not read off the renderer — the arithmetic and the
per-copy LR lists are in `rows-behind-the-claims.txt`.

## How these were produced

Working database `trizel_cleanroom_203433`, built from empty by `domestic/scripts/cleanroom-verify.sh`
against the **Engine's** `trizel-pg` (`192.168.1.5:55432`, a real `supabase/postgres` 15.8 image,
isolated from NOTOXIC production on 5432) — wave 10's first move off the Mac's homebrew Postgres.
Verdict **PASS**: 567 migrations (498 platform + 69 domestic), **1,184 pgTAP assertions across 28
suites**, **757 vitest tests**. Demo API on port 8807; ops harness on 5288 and finance harness on
5289 (`--strictPort`, both pointed at 8807 by env, neither default changed). Every screen ran as
an authenticated session with RLS in force — never service-role.

**Reproduce:**

```bash
export PGHOST=192.168.1.5 PGPORT=55432 PGUSER=supabase_admin PGPASSWORD="$TRIZEL_PG_PASSWORD"   # ask the founder; never commit the value
bash domestic/scripts/cleanroom-verify.sh                              # verdict + a seeded database
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8807 npx tsx packages/demo-api/server.ts
TRIZEL_OPS_API=http://127.0.0.1:8807 npx vite --config packages/ui-harness/vite.ops.config.ts --port 5288
TRIZEL_FIN_API=http://127.0.0.1:8807 npx vite --config packages/ui-harness/vite.fin.config.ts --port 5289
# http://localhost:5288/ops.html  →  Master shipments · Take a booking
# http://localhost:5289/fin.html  →  Invoices
```

**Seats:** `priya/ops` (operations) · `meena/invoice` (the invoice desk) · `nilgiri/nilgiri` (a
customer principal) · `ravi/pickup` (a driver handset) · `other_ops/control` (another tenant's
operations desk).

---

## 1 · `AT-DECA-003` · the pre-alert had a body and no reader

The platform has generated a pre-alert document since wave 1 and stored it in
`pre_alerts.rendered_body`, plus **one separately rendered copy per recipient** in
`notification_dispatches.rendered_body`. An operator could see the subject line and a list of who
it went to. The document itself — the thing the customer actually reads — was unreachable from
any screen, and unreachable even by hand: `vite.ops.config.ts` proxied `^/ops/`, `^/auth/`,
`^/changes` and `^/version`, so a typed fetch to `/svc/` would have been answered by the harness's
own HTML.

Four facts, each measured (details in `rows-behind-the-claims.txt`):

| | |
|---|---|
| `/ops/masters/:id` on the dispatches | selected `d.rendered_subject`, **not** `d.rendered_body` |
| `pre_alert.rendered_body` | was on the wire and referenced in **zero JSX** |
| `GET /svc/pre-alerts`, `GET /svc/dispatches` | **zero callers** |
| the ops harness proxy | had no `^/svc/` rule |

**What was added.** One line to the proxy (`'^/svc/': API`), two typed client calls, and a reader
on the master shipment detail that shows the master document and every copy sent from it, each
selectable, with the recipient's own text — plus a measured comparison line: how many shipment
blocks this copy carries out of the master's total, and whether its body differs from the master
document at all. That comparison is computed on the two strings on screen. If a future change made
every audience render the same text, the badge would say so rather than the screen quietly
implying a difference that had stopped existing.

**MAWB entry was not missing and was not rebuilt.** `MasterDetail.tsx:101-137` (wave 8, TRZ-MAS)
already carries the input, the assign action and the re-entry copy. Verified before touching it.

## 2 · `AT-DECA-002` · `CreateBooking` had a handler and no screen

`routes/ops.ts:176` has handled `CreateBooking` since wave 1, in `OPS_ALLOWED` for operations and
supervisor, validating the customer, the consignor, the consignee, the mode, the pieces, the
weight, the pickup date and the paired part-number/quantity references. Nothing in the harness
posted it. Every booking in the demo therefore arrived from a seed script or from the customer
portal — while most of Broekman's arrive by telephone.

`NewBooking.tsx` is written for someone holding a phone: one column, fields in the order the call
goes, and only the four the server insists on are required. It creates a **booking**, not an LR —
converting it is a separate act with its own screen and its own event, which is what the inbox is
for. `source` is `'ops'`, so a phone booking is distinguishable from a portal one on sight.

## 3 · `AT-FIN-017` / `AT-FIN-018` · a draft invoice had no exit

`invoiceService.cancelDraft()` was written in wave 1 and had **zero callers**: no route, no screen,
no test. The measurement that settles it — `select distinct event_type from domain_events where
event_type like 'INVOICE%'` returns `INVOICE_DRAFTED` and `INVOICE_ISSUED` and nothing else. The
event that function emits had never been written by anything, ever.

Its twin has had both since wave 5: `POST /fin/credit-notes/:id/cancel` at `routes/fin2.ts:273`.
So the pattern to copy was already in the tree.

`InvoiceDetail.tsx` previously *explained* that `issued → cancelled` is refused by a trigger and
offered nothing — conflating two different acts under one word. Discarding a **draft** is not
cancelling an issued invoice: a draft has no number, no tax has been charged on it, and discarding
it **releases the LRs it was holding** so the next consolidated run can bill them again. A draft
that cannot be discarded is a shipment quietly held out of billing. The control now appears while
`status === 'draft'`, and asks for a reason before it acts — required at the route, never
defaulted, because "no reason given" written by a server is indistinguishable from a reason nobody
typed.

### The refusal is at the trigger, not at the route

Two suites, split by what each can honestly claim.

**`migrations/tests/ops10_invoice_draft_lifecycle.test.sql`** — 14 assertions. `dom017`'s
`customer_invoices_lifecycle_guard` has three branches and **one was tested**:

| branch | | covered before |
|---|---|---|
| `issued → cancelled` | REFUSED (FN006) | yes — `fin2_ar_and_credit_notes` LC-01 |
| `cancelled → anything` | REFUSED (FN006) | **no** |
| `draft → cancelled` | PERMITTED | **no** |

The permitted branch is the one `cancelDraft()` depends on, and since that function had no caller
the transition had never been executed anywhere in the build. A branch nobody exercises is not
obviously fine: it could have been written `if new.status = 'cancelled' then raise` and every
suite in the repository would still have passed.

**`packages/domain/tests/ops10InvoiceCancel.integration.test.ts`** — 10 tests over HTTP. The issued
case is asserted **twice, separately**: the route declines with 409, *and* the raw `UPDATE` that
`cancelDraft` would have run — executed as the same authenticated session with the service removed
from the picture — is refused by Postgres with FN006. The second carries its own control, because
a policy matching no row would also "refuse" and would do it by returning zero rows rather than
raising: the same session runs the same statement shape against a draft and it succeeds. Refusal
by trigger and refusal by invisibility are different things, and a test that cannot tell them
apart proves neither.

`deliberate-breaks.txt` BREAK 2 is the proof that the split is real: with the service's own
refusal deleted, the route returns **500 instead of 409** and the server log carries Postgres's
own sentence — *"Invoice OPS10/INV/26-27/00001 has been issued and cannot be cancelled. Raise a
credit note against it (CGST Act s.34)."* The database-refusal test stayed green throughout.

---

## What the work corrected in me rather than confirmed

Both are recorded because the shape is more useful than the fix.

**A suite that passed while doing nothing.** The first draft of the pgTAP file picked its target
with `select customer_invoice_id from public.invoice_lr_links limit 1`. On the clean-room database
that table already holds the demo seed's links, so the "draft" it discarded was another fixture's
issued invoice, and `lives_ok` was true of an update that matched **zero rows**. It passed. Only
the assertion immediately after it — "and it is actually cancelled afterwards" — caught it, which
is exactly why that assertion exists. Every query is now scoped to the suite's own account and its
own amounts (rule 11).

**An assertion I wrote before I measured.** I wrote "another tenant's operator is stopped by RLS"
and the run said 403, not 404. `invoices.create` is held by `customer`, `lsp_account_manager`,
`lsp_accounts`, `lsp_billing_specialist` and `lsp_owner` — an **operations manager holds it on no
tenant, its own included**. So the permission fires first and the tenant boundary is never reached
on that path. Rule 16 is usually about a gate being too wide; here it was about a gate firing
somewhere other than where the sentence said. The suite now states what is true and proves RLS
separately as the second gate underneath it.

## The screens

| | |
|---|---|
| `01` – `04` | AI-202: four LRs and no MAWB, the MAWB typed, and the document that appeared. **A real assignment, not an empty state** — the outbox run reported `preAlertsCreated=1 dispatchesCreated=2 sent=2` and produced `PA/26/000008` |
| `05` – `07` | **the headline.** 6E-332's master document (9 of 9, 5162 chars), the destination agent's copy (9 of 9, 5156), and one customer's copy (3 of 9, 2528) |
| `08` – `10` | the phone-in booking filled, recorded into the inbox as *Taken by ops*, and the server refusing a part number with no quantity |
| `11` – `14` | a draft raised through the real finance path, the reason it insists on, the discard, and an issued invoice offering no Cancel at all |
| `15` | BREAK 5 — the reader with the `^/svc/` proxy line removed |

`rows-behind-the-claims.txt` §5 names the Postgres row behind every one of them.

The reader's on-screen figures and the SQL in §1 are two independent readings of the same thing —
the screen computes them from the two strings it is holding, the SQL reads them off the stored
rows — and they agree. That is what makes the screenshot evidence rather than illustration.

> **A rendering note, so it does not read as a defect.** The full-page captures show the sticky
> header a second time part-way down. That is Playwright's `fullPage` screenshot interacting with
> `position: sticky`, the same artefact TRZ-FLT's and TRZ-ROL's folders record. These were taken
> from a **dedicated headless chromium** (cached `chromium_headless_shell-1228`), never the shared
> Playwright MCP browser — rule 15.

## Nothing was consumed to produce this

The finance sequence raises a draft from `BLIS/MAA/26/000942` and then discards it. Drafting links
the LR; discarding releases it. Afterwards the LR is still `pod_received` with zero invoice links —
**net zero**, no LR advanced, no invoice number taken from any series, no registry entry claimed
(`DEMO-C9` is still free). The booking is additive and the MAWB assignment is the act the screen
exists to perform.

## One row I had to explain before trusting the rest

A second cancelled invoice sits in the database — `Superseded by a corrected booking`, Salem Steel
Traders. It is **not** another lane's and not contamination: `scripts/seed-demo-rpt.sql:344` inserts
it *already cancelled*, so `created_at == cancelled_at` and no transition ever happened. That turned
out to be the sharper version of the finding rather than a complication: the demo has always **had**
a cancelled invoice as a static fixture, which is precisely what made the absence of any way to
*perform* a cancellation easy to miss for nine waves.

## Provenance

The Engine's `trizel-pg` went offline for ~16 minutes mid-session (`ETIMEDOUT` on
`192.168.1.5:55432`; the tailnet reported the node itself down, and the Mac had simultaneously
moved onto a hotspot). It came back and everything here was completed against it. No measurement in
this folder came from the Mac's homebrew Postgres — which is the whole reason wave 10 moved.
