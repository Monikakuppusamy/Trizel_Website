# Trizel · joining the build

**For the SVaaN engineers starting 25 August 2026.** You wrote the platform in this repository's
root. This document is about the `domestic/` module built on top of it between 18 and 23 August, and
about how to work on it without repeating mistakes that were already paid for.

Read this once, then `domestic/README.md`. Everything else is reference.

---

## 1 · Get it green before you read another line

```bash
cd domestic && npm ci
bash scripts/cleanroom-verify.sh
```

A few minutes on an idle machine, longer if something else is competing for the CPU. It creates a
fresh PostgreSQL database, applies all **567** migration files in one ordered pass (**562 apply —
493 platform + the domestic 69** — and 5 fail on `pg_cron`/`pgsodium` alone), runs **1,184 pgTAP
assertions across 28 suites** and **757 vitest tests** (step 5b added the 268 that no step had ever named), and prints one line:

```
CLEAN-ROOM VERDICT: PASS · the whole stack reproduces green from an empty database
```

**If that line does not appear, stop and fix it before writing code.** It is the only claim in this
programme that is worth anything, and it is the one thing every change must keep true.

The counts above are the ones measured on the merged tree on 23 August; the script computes them
per run and is the authority. If yours differ, the script is right and this page is stale.

Then look at something real: `domestic/docs/evidence/`. Thirteen sets of browser and device
walkthroughs, each naming the Postgres rows behind what is on screen.

---

## 2 · What is here

| Layer | Where | What it is |
|---|---|---|
| Schema | `apps/web/supabase/migrations/*_dom*.sql` | 69 migrations · LR spine, master shipment and MAWB, rate catalogue, invoicing, credit notes, provision and AR, notifications, reporting projection, documents, roles, the authorisation model, fleet, customers, tenant provisioning |
| Proof | `domestic/migrations/tests/` | 28 pgTAP suites, 1,184 assertions, every one cross-tenant |
| Domain | `domestic/packages/domain/src/` | 30 services · pure where the logic allows, integration-tested where it does not |
| API | `domestic/packages/demo-api/routes/` | 13 route modules, one per build lane |
| Screens | `domestic/packages/ui-harness/src/` | ops `5273` · portal `5274` · reports `5275` · admin `5276` · finance `5277` |
| Mobile | `/Users/sr/projects/trizel-mobile` | the field app · offline engine, three field modules, English, Tamil and Hindi |

Nine ADRs in `domestic/docs/adr/` carry the decisions that are hard to reverse. Read **ADR-013**
(what a customer principal is) and **ADR-015** (invoice lifecycle) before touching the portal or
anything financial.

---

## 3 · What is NOT product, and must never be mistaken for it

This is the single most important section for a new joiner.

- **`packages/demo-api/`** · the mobile and web clients' server half. It exercises the real schema
  through real authenticated sessions with RLS in force, which is why the evidence is trustworthy.
  It is not a product API and never becomes one; it becomes route handlers in `apps/web`.
- **`packages/ui-harness/`** · screens built to prove behaviour in a browser, not the production app.
- **`scripts/seed-demo*.sql`** · every customer, LR, invoice and person in a screenshot is seeded.
- **`field_personas`** · a demo sign-in table. As of 23 August it is no longer an authorisation
  table anywhere; authorisation is real platform roles and permissions. It still backs demo sign-in
  until Supabase Auth replaces it.
- **The supplier GSTIN, PAN and CIN are invented.** Every generated document carries a red
  placeholder banner. Do not remove that banner. Do not "fix" it by typing a different invented
  number. Since 23 Aug (AT-PLTX-008) they are no longer literals in `scripts/seed-demo-fin.sql`:
  `public.seed_default_supplier_identity()` (migration 076) writes them for a new tenant, called by the
  tenant-creation path (`trz_provision_tenant`, 096). It is `SECURITY INVOKER` since dom097, so it writes
  only into an account where the caller holds `tenant_settings.manage`; another tenant's caller is
  refused (`migrations/tests/cfg_supplier_identity_cross_tenant.test.sql`, TRZ-099). It records what it shipped with in
  `supplier.identity_placeholder`. The banner takes **two** conditions to clear —
  `show_placeholder_banner = (not supplier.identifiers_verified) OR is_placeholder` — so setting the
  flag over the invented numbers does not remove it, which it used to. Both are set from the
  **Settings** screen (`tenant_settings.manage`, management only). Swap point: `docs/14` ASM-11.

---

## 4 · What is assumed rather than known

Nine client questions are unanswered. Rather than guess silently, each has a labelled assumption
with a swap point recorded in the programme's `docs/14`. The important ones:

| | Assumed | If Broekman answers differently |
|---|---|---|
| **ASM-01** | one LR per consignor/consignee pair within a booking | this is the LR **grain**, the most expensive one to change after data exists |
| **ASM-02** | one LR rides exactly one master shipment (FK, not join table) | a migration, not a redesign |
| **ASM-03** | airline weight wins, then airport, then driver | a config change; the client never computes it |
| **ASM-05/06** | invoice ISSUED consumes the PO · POD received triggers eligibility | config keys |
| **ASM-08** | IRN-ready payload, no GSP integrated | a real integration when a GSP is chosen |

If you find yourself about to encode one of these more deeply, stop and check the swap point still
holds. **They are labelled so they can be changed, not so they can be forgotten.**

---

## 5 · Twelve rules, and what each one cost

These came out of nine parallel build lanes. Several were learned expensively; the number in brackets
is what the lesson cost.

**Working in parallel**
1. One git worktree and branch per lane.
2. One database per person. `cleanroom-verify.sh` builds it; pin the name, because the next run overwrites the shared pointer. It keeps that database when you run it from a terminal and removes it when nothing is watching · under `nohup` or any wrapper, pass `CLEANROOM_KEEP_DB=1` or you lose it.
3. One owner for the simulator. Everyone else proves server behaviour instead.
4. One port per lane. **Kill servers by port, never `pkill -f "server.ts"`**  · every lane shares that command line, and one lane killed another's API that way.
5. **Reserved migration number ranges.** Two lanes both creating `011_` is a silent collision.
6. One editor for the plan's truth layer; everyone else appends evidence.
7. Nothing leaves the building. No email, no message, no external call. External contact is the founder's alone.

**Learned the hard way**
8. **Commit as you go.** A session died mid-flight with 33 files uncommitted. Never hold a session's work in a dirty tree.
9. **A migration may only reference columns from a LOWER range.** It works on your database, where every range already exists, and fails from empty. One clean-room run lost.
10. **A lane is not done until the MERGED tree is green.** Three lanes each green alone failed together four separate times. Four of the five causes were `ON CONFLICT DO NOTHING` turning a collision into a silent wrong state.
11. **A suite owns its fixtures, and the runner must not decide the result.** Three suites passed only because the test runner interleaved them; run them in another order and they failed deterministically.
12. **Check that the check works.** Three findings in two days shared one shape: the verification was not verifying. The shim lived in `/tmp` so "reproduces from empty" held only on one machine; the pgTAP step counted passing assertions so a suite that died after two of nine reported green; `tsc` exited 194 with empty output because `node_modules` symlinked to itself. **Before trusting any green, make it go red on purpose.**

Rule 12 is the one to internalise. A verification you have never seen fail is a decoration.

---

## 6 · How to prove a change

Not "it works". The standard here is:

- **Schema** · a migration with RLS (4 policies), grants, tenant-leading indexes, and a pgTAP suite proving the second account sees zero rows
- **Logic** · vitest, computing the expected answer **independently in the test** rather than by running the same query twice
- **Screens** · driven in a real browser against the real schema, screenshots into `docs/evidence/` with an index naming the Postgres rows behind each
- **Always** · `cleanroom-verify.sh` still ends in PASS, and `npx tsc --noEmit` exits 0 having actually run
- **A migration** · also `apply-reverse-rehearsal.sh`, which proves your migration has a way back. Run `python3 scripts/generate-reverse.py` first so the down path knows about it

The rehearsal found three defects in its own down path the first time it ran, one of which
would have taken a platform column and its data. Read `docs/PROMOTION.md` before touching an
environment: it carries the promotion order (develop, then qa, then main), what actually arms
`supabase-deploy.yml`, and the one thing no down path can give back.

Shared namespaces have registries in `scripts/seed-demo.sql`: LR numbers, phone numbers,
demo usernames, customer codes, PO numbers, invoice numbers, credit-note numbers, role assignments.
**Claim what you take in the same commit that uses it.** Two lanes read the same "next free" line and
claimed the same block; that cost two merged clean-room runs.

---

## 7 · Where to start

Ten tasks are workable immediately. A sensible first week for three or four people:

| Lane | First tasks | Why it matters |
|---|---|---|
| **Integration** | ~~rename the 44 migrations~~ **done 23 Aug (ADR-016)**; next is `domestic/packages/demo-api/` becoming route handlers in `apps/web`, then Supabase Auth for `field_personas` | `domestic/` becomes part of the app rather than beside it. Read rule 9 first, and `scripts/schema-snapshot.sh` before moving any migration |
| **Platform hygiene** | `AT-CRIT-014` remove the dashboard's mock-data-on-error fallback · `AT-WEBQ-003` inventory every secret and move it to the vault | The fallback silently fabricates data on any query error. It has been a known defect since the first audit |
| **Tenant foundation** | `AT-PLT-006` server-side tenant-context utility · `AT-PLT-005` reusable cross-tenant RLS harness · `AT-PLT-007` migration apply-and-reverse rehearsal | A product must be able to roll back. A pilot can pretend otherwise |
| **Commercial** | usage metering: count LRs per tenant per month against the included volume, and the overflow beyond it | **Nothing counts LRs today.** The subscription model has no implementation |

Five more tasks (staging, CI, making RLS tests merge-blocking) chain behind a production Supabase
project, which the founder is provisioning.

**The direction, in one sentence:** Broekman live is the milestone, and anything that varies by
tenant becomes configuration, so that tenant two is onboarded through the same path Broekman was.

---

## 8 · Where the reasoning lives

Founder-held, outside this repository: the decision register (`docs/08`, every decision with its
date and reason), the assumptions (`docs/14`), the proposal alignment (`docs/15`, what the client was
promised against what exists), the go-live state (`docs/16`), and the full `nerv/SESSIONS.md` log.
Ask the founder for these; they are not on any path this repository can name.

In this repository: the UAT script (`docs/17-uat-script.md`) and `nerv/BUILD-RULES.md`, which carries
rules 11-16 — the lane-discipline lessons the parallel build waves paid for.

Ask about anything that looks arbitrary. Most of it is not, and the ones that are should be found.
