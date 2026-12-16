# Handoff · 23 August 2026, after wave 8

Written at a milestone boundary so the next session starts from the record rather than from
someone's memory. If you are that session: read this, then `ONBOARDING.md`, then get the
clean-room green before you believe anything else on this page.

## Where things stand, measured

```
CLEAN-ROOM VERDICT: PASS      1324 pgTAP across our 32 suites · 143 across the platform's own 26
                              (step 6b, 15 green, 11 known red) = 1467 across 58 · 811 vitest
                              applied=568 (platform 495 + domestic 73/73) env-only-fail=3
                              unexpected-fail=0 · apply-order shape PD
tsc:                PASS      0 errors, exit 0, tsconfig.json unchanged (was 32)
                              SCOPED: tsconfig include is packages/**/*.ts — no .tsx is checked
REHEARSAL VERDICT:  PASS      the 73 apply, reverse to the baseline, and re-apply
                              (verified 25-Aug on a877deb, over Tailscale — office network that day)
```

Both from a fresh `git clone` plus `npm ci`. The repository is SVaaN's own, git-initialised, on a
private remote (`sairamamurthy5/trizel-ai`), branch `domestic/phase-1a`.

**Measured on `a877deb`, from a fresh clone against the Engine's `trizel-pg`, not the Mac's
Postgres.** Every figure above is computed where it prints; none is typed. This tree carries the
24-25 Aug end-to-end walkthrough's three fixes (a login 500 no longer reading as a wrong password,
the LR form no longer shipping an unfillable default row, a real booking no longer displaying as a
walk-in) plus six independently-produced PRs merged the same session: the session-refresh fix,
a better independent fix for the same LR-form bug (which won over the walkthrough's own, since it
also wires validation errors to visible messages), and four atomics from `data_atomic.py` --
AT-COM-019, AT-DECA-013, AT-DECC-019, AT-PLTX-004, AT-DECC-020 -- built and pushed by an autonomous
process (`Scarlet Engine (autonomous) <scarlet+autonomous@notoxic.in>`) that was not previously
documented as running against this repository. First time all nine changes were verified together,
not just individually.

Five clean-room attempts were needed to separate a real, reproducible finding from noise: three
FAILs traced to network conditions (a dropped connection, then a slow Tailscale relay), one genuine
timing sensitivity found and fixed (`documentService.integration.test.ts`'s `backfill` test, whose
sequential per-LR round trips make its wall-clock a function of latency to the database, not of any
code in this tree) — see that test's own comment for the measured numbers. Worth re-timing from a
direct LAN connection when one is next available.

## The four things a newcomer gets wrong

1. **`docs/16` said five of six go-live criteria were "built". "Built" meant the backend is built
   and proven by tests, not that an operator can do it.** Wave 8 corrected three of the five, and
   the session after it built **the finance desk** (`5277`) and **the portal's account view**, so
   raising an invoice, issuing it, recording a receipt and raising a credit note are no longer
   HTTP-only. The accounts seat now has somewhere to work. `docs/17-uat-script.md` §H is still the
   honest list of what an operator cannot yet do — and the finance desk's own gaps are named at the
   bottom of `domestic/docs/evidence/2026-08-23-finance-desk/index.md`: the raise form takes
   identifiers rather than pickers, and nothing on it renders the stored PDF.

2. **Criterion 6, "operations team confirms readiness", is the one that decides Broekman.**
   19 scenarios are scriptable. Twelve categories are not, and that list is worth more than the
   nineteen.

3. **Check a permission's grant list, never its name.** **Six** instances in three waves, found by
   six lanes none of which were looking for it. `settings.manage` is held by ten roles including
   `vendor` and `subcontractor`. `vendors.view` gated cost and is held by customers. `drivers`
   had no gate at all. And the sixth, 23 Aug: **`customer` holds `invoices.create`**, so
   `GET /fin/invoices` answered a customer principal with `200 {"invoices":[]}` while
   `/fin/provision`, `/fin/credit-notes` and `/rpt/reports` all answered 403 — the gate had gone
   into `routes/fin2.ts` alone, because that was the file that lane owned, and `routes/fin.ts` is
   the same surface. Nothing leaked; RLS held. The wrong thing was the answer. See rule 16 in
   `nerv/SESSIONS.md`; TRZ-FLT's `dom093` is the model - it put the census table in the migration.
   **The corollary the sixth instance adds: a gate belongs to a SURFACE, not to a lane's file.**
   The assertion for it now loops over every staff finance door rather than over one route module.

4. **Before trusting any green, make it go red on purpose.** Rule 12. It has found a defect in the
   verification itself, not the code, roughly once per wave: a `/tmp`-only shim, a harness that
   counted `ok` lines, `tsc` exiting 194 with empty output, a fallback path that had never once
   run, a 5-second timeout that made the verdict depend on the load average, three assertions that
   were true of an empty table, and a whole read suite passing with `auth.uid()` null.

## Read these, in this order

| | |
|---|---|
| `ONBOARDING.md` | what is here, what is NOT product, what is assumed |
| `domestic/docs/CLEANROOM.md` | the verification and what it has caught |
| `domestic/docs/PROMOTION.md` | develop → qa → main, and what is armed |
| `nerv/SESSIONS.md` | the sixteen lane rules · read 12 through 16 twice |
| `docs/08-decision-register.md` | every decision with its date and reason |
| `docs/16-go-live-state.md` | the six criteria, refreshed 23 Aug |
| `docs/17-uat-script.md` | 19 scenarios, and §H for what cannot be scripted |
| `domestic/docs/evidence/2026-08-23-finance-desk/` | the finance desk and the customer's account view, with the rows behind each screen |

`docs/17-uat-script.md` is now committed, at that path in this repository. The remaining `docs/*`
above (`08`, `14`, `15`, `16`) are founder-held and outside this repository — ask the founder for
them. Rules 11-16 of `nerv/SESSIONS.md` are committed at `nerv/BUILD-RULES.md`; the full session log
stays founder-held because it also carries environment credentials.

**The iCloud path this file used to name is no longer correct** (the material moved on 30-Aug-2026).
Deliberately not replaced with another absolute path: the last one silently broke every reference
here, and in several NERV milestones, for a week.

## Owed by the founder, and by nobody else

- **The GitHub Actions block.** Every run on the account returns `startup_failure` in under a
  second across four repositories, including Dependabot's own generated runs. Repo Actions show
  `enabled: true`, so the cause is above the repository. **Proven by test that a self-hosted
  runner does not bypass it**: a dispatched job with `runs-on: [self-hosted, engine]` and no
  actions at all produced zero jobs. It is a billing setting. Consequence: the typecheck gate and
  the secret-scan CI gate both exist in the files and **neither has ever executed**.
- **A Supabase project, and the `develop` GitHub Environment with its three secrets.** Zero
  environments exist. Five tasks chain behind it, including the auth swap.
- **Three decisions**, all recorded in `docs/08`: which document is the contract on the vendor
  categories (the register says "exactly four", `docs/01 §10` says four "and other service
  providers"); the GST place-of-supply conflict between `docs/01 §13.1` and IGST Act s.12(8)(a),
  which disagree on live seeded data; and the hierarchy that stops `lsp_management` seating an
  operations person.
- **Broekman's real GSTIN, PAN and CIN.** Every generated document carries a placeholder banner
  until they arrive. The swap point is `ASM-11` in `docs/14`.

## What is genuinely next

Not from the ready queue - it is down to six items, four of them behind the two blockers above.
From the gaps:

1. ~~**The finance screen.**~~ **Built 23 Aug**, on `5277`, over the routes the tests already used:
   invoices (list, raise, issue), the AR register (submissions, receipts, ageing), credit notes
   (creditable lines, raise, issue). Evidence and its own list of what it still cannot do:
   `domestic/docs/evidence/2026-08-23-finance-desk/`.
2. ~~**The portal's finance view.**~~ **Built 23 Aug** — the portal's Account tab now calls
   `GET /portal/finance`. Same folder, screen 07.
3. ~~**The pre-alert screen.**~~ **Built 23 Aug** (wave 10, TRZ-OPS10). The master shipment detail
   now renders the stored `pre_alert.rendered_body` — the master copy, the destination agent's, and
   each customer's. Proven genuinely different text two independent ways rather than one: measured
   in SQL over the stored rows, and recomputed by the reader from the strings it holds, agreeing.
   Three **disjoint** customer copies on a nine-LR master; four distinct md5s. The qualification is
   in the evidence rather than hidden: on a single-LR master the copies differ only in a 14-character
   audience line.

Found in the course of the above, and not yet done:

4. ~~**The `domestic/` tree has 32 `tsc` errors.**~~ **Zero, 23 Aug** (wave 10, TRZ-GATE10), with
   `tsconfig.json` unchanged — the standard `ONBOARDING.md §6` sets is now true here. It was proven
   to be *doing work* rather than passing vacuously (459 files, 24,903 lines, `--listFiles` showing
   all 94 `.ts` in the tree) and proven to still fail, three deliberate ways.
   **One of the 32 was not a type nit.** At `routes/cus.ts:219` TypeScript does not follow an
   assignment made inside a nested callback, so it had concluded the whole constraint-translation
   branch was **unreachable** — the branch that turns `customer_tax_identities_gstin_embeds_pan_chk`
   into a sentence an operator can read. A cast would have silenced exactly the warning worth having.
   The latent trap it named is real and remains: a route added later that throws without calling
   `loadRules` loses the translation silently.
5. **The finance desk's raise form takes identifiers, not pickers**, and nothing on it renders the
   stored PDF (`/doc/...`). Both are named at the bottom of that evidence index rather than left
   for someone to discover.
6. **`.tsx` is not type-checked at all** — `tsconfig.json` includes `packages/**/*.ts` only, so all
   40 files in `packages/ui-harness/src` go unchecked. AT-DECA-011's acceptance ("a deliberately
   reintroduced duplicate type makes tsc fail") cannot be met until this closes, since the checker
   cannot see the file class the duplicate would live in. A background task was set running against
   this on 24-Aug; unresolved as of `9b215ff`.

## The unglamorous warning

This is an 8 GB Mac and four parallel lanes is its ceiling. One wave-8 clean-room FAIL was the
demo API being killed mid-suite with swap at 4.8 GB of 6 GB. Take the `mkdir` lock around every
clean-room run, give each lane its own browser instance and its own harness port, and prefix
anything you leave in the scratchpad with the lane name. All three of those are rules because all
three cost a wave something.
