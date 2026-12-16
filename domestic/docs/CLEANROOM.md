# Clean-room verification

`scripts/cleanroom-verify.sh` stands up the ENTIRE SVaaN stack from an empty
PostgreSQL database and returns one verdict. It is the reproducibility proof for
D-GIT day: a fresh clone either goes green or it does not.

**Counts below are refreshed per run — last updated 23 Aug 2026 (merged wave 7, from a fresh clone,
db `trizel_cleanroom_161148`). They grow as lanes land migrations and tests; the
script itself is the authority, this page is its transcript.**

## What it chains

1. Supabase compatibility shim (roles, auth/storage/extensions, per-DB search_path)
2. **All 567 migrations from `apps/web/supabase/migrations/`, in filename order, in ONE pass** —
   **539 apply (493 platform + 46 domestic), 5 fail on `pg_cron`/`pgsodium` only** (absent from
   Homebrew Postgres; present on real Supabase). Since 23 Aug there is one migration directory and
   one history: the domestic 44 were renamed out of `domestic/migrations/sql/` into the platform's
   timestamp scheme, `20260823140001_dom000_…` to `20260823140044_dom066_…`, preserving the apply
   order exactly (ADR-016); wave 7 adds `20260823150708_dom078_…` and `20260823150709_dom079_…`,
   the vendor category enum and the partner validity window. The `domNNN` in each slug is the lane range the file was written under
   (`nerv/SESSIONS.md` rule 5): 000-010 the foundation, 011-014 the invoice chain, 015-016 the rate
   catalogue and line provenance, 017-019 credit notes, provision/AR and the portal finance
   projection, 020-022 notifications, pre-alerts and the DSR view, 030-032 the booking payload, the
   LR's ops columns and ASM-10 numbering, 033-037 the customer-safe projection and the generated
   documents, 040-043 the reporting projection and the thirteen reports, 050-051 `picked_up_at` and
   `field_personas.phone`, and **060-066 the authorisation model** (the permission values, the five
   domestic roles and their matrix, the persona-role binding, the write-path registry, the
   permission-gated visibility policies, the admin surfaces and the notifiable-event catalogue).
   A migration may only reference columns created by a file that applies BEFORE it, which is why
   the order is checked in step 3 and not merely remembered. Each of the 46 is reported per file,
   and none of them is covered by the `pg_cron`/`pgsodium` tolerance.
3. **The apply-order assertion.** Sort every migration filename, mark each platform or domestic,
   collapse runs: the shape must be exactly one run of platform files then one run of domestic
   files. A migration timestamped into the middle of the block fails here rather than applying
   before the table it needs. `scripts/schema-snapshot.sh` is the tool that proves a move did not
   change the schema: it fingerprints the whole database (columns with ordinal position, enum
   labels with sort order, policies, indexes, grants) from empty, so a before/after diff is a fact.
3d. **Evidence assertion counts** (`scripts/check-evidence-assertion-counts.sh`) - every assertion
   count an evidence README under `docs/evidence/` states must be the `select plan(N)` of the suite
   it names. No database, no node, one awk pass; it runs beside step 3c because both are detectors
   that read the tree rather than a built database. It reports how many counts it compared and
   fails BELOW A FLOOR, pinned at the measured four, because each of the four is one reworded
   sentence away from silently stopping being checked and a zero-check would print PASS over three
   of them. The floor is the mirror of step 4b's ceilings: a ceiling may only ever be lowered, so
   a floor may only ever be raised. Added 13 Oct, and the step is itself the finding: see "Itself,
   a fourth time" below.
3e. **Migration numbering** (`scripts/check-migration-numbering.py`) - no two migrations share a
   `dom###` and no two share a timestamp. No database, one pass over the filenames. Added 13 Oct
   after a near-miss of this gate: PR #69 sat open carrying `20260823200008_dom116_revoke_...` while
   PR #73 merged `20260823200008_dom116_name_...` - same timestamp, same number, different slug, and
   **git reports no conflict** because the filenames differ, so both would have landed cleanly.
   Step 3 asserts the SHAPE of the sequence and says nothing about a number used twice inside the
   domestic run; step 2 applies both; the reverse generator writes one reverse per file and produces
   two. It was found by a human reading `ls`. Uniqueness is asserted and monotonicity is NOT: a
   later timestamp carrying a lower `dom###` is correct, because the number is a lane range rather
   than a sequence, and the real set has three such places. Failure is scoped to domestic, as
   everywhere else: two platform files sharing a timestamp are Malvin's and are reported.
   **Second catch, 3 Nov 2026 (TRZ-312).** #234 (TRZ-203) and the demo line (TRZ-283 onwards) each
   added `20260823200023_dom131`, with different slugs. The gate reads one tree, so it stays green on
   each branch and fails only on a tree that carries both. To check the open lines before either one
   merges, give it every migration they carry:
   `--migrations DIR`, where DIR holds an empty file for each name across the branches. The
   document-id reservation moved to `20260823200113_dom173`, one step above the demo line's highest
   (dom172, `20260823200112`). The demo line kept its numbers, because it is stacked across four
   branches and #234 is one file applied nowhere.
3f. **Gate census** (`apps/web/scripts/check-gate-census.mjs`, TRZ-357) - every exported route method
   and every export of a `'use server'` file in `apps/web` and `packages/` is declared in
   `apps/web/scripts/gate-census.json` with a gate its code bears out, or listed as a gap with the
   task that owns it. Source text only, node built-ins, no database; it also runs before every push
   (`.githooks/pre-push`) and before every `next build`. See `docs/application/03-testing.md` §6.
4. **GRANT BRIDGE** (`migrations/grants/GRANT-BRIDGE.sql`) — the out-of-band grants a fresh build cannot supply (finding SEC-finding-missing-grants.md); self-deriving, granted CRUD on 69 tables.
   **Its FUNCTION half was removed 13 Oct.** It granted `authenticated` EXECUTE on thirty
   functions whose ACL named no grantee but the owner, on the premise that production holds that
   grant out of band - a premise it could not distinguish from "nobody was ever meant to call
   this", as its own header said. Measured by recording what it would grant instead of granting it
   and then running the harness: three were needed, all ours, all INVOKER, now granted by dom119.
   Two of the twenty-seven it granted needlessly were cron jobs whose entire bodies mutate every
   tenant's rows. The table half is unchanged.
4b. **The RLS coverage audit** (`scripts/rls-coverage-audit.sql`), seven checks, each pinned to a
   CEILING in the shell script that may only ever be LOWERED. `RLS_DISABLED` is asserted at zero;
   the rest are ratchets over inherited debt, because pinning them at zero would make this gate red
   on arrival and a gate that is red on arrival gets switched off. It runs HERE, between the grant
   bridge and the test harness, and the position is load-bearing in both directions: check e reads
   the grants step 4 supplies, and checks e and f would both be meaningless after step 5's
   `grant execute on all functions in schema public to authenticated, anon, service_role`.
   **Current: MISSING_POLICY 83, POLICY_PATTERN_MISMATCH 191, MISSING_ACCOUNT_ID_INDEX 12,
   MISSING_GRANT 0, UNGATED_DEFINER 0, UNGATED_DEFINER_PLATFORM 80, RLS_DISABLED 0.**

   This step was added 9 Oct, when the audit had been in the repository since 22 Aug and was run by
   NOTHING. `UNGATED_DEFINER` is check f, added 13 Oct: a `SECURITY DEFINER` function that
   `authenticated` may execute and that never consults the caller, which answers for every tenant
   *with RLS fully enabled on every table it reads*. Four live holes of that shape had been found by
   hand before it existed - dom113 found one by accident while closing a different hole, dom114
   found three more by reading all 125 domestic function bodies one at a time - and dom114's header
   asks for this census by name. **It reproduces all four and found four more on its first run**
   (`promote_customer_gst_identity`, which is VOLATILE and overwrote every tenant's stored GSTIN,
   PAN and billing address, `trz_driver_history`, `trz_vehicle_history`,
   `trz_notification_settings_owner`). **dom114 and dom115 close all seven, and the ceiling went
   7 -> 3 -> 0 over three merges**, every step measured on the tree in front of it rather than
   computed by subtraction. So this is now an ASSERTION AT ZERO and not a ratchet over debt, the
   second of these seven checks to get there after RLS_DISABLED, and it may never be raised.
   **The PLATFORM half is pinned too, from 13 Oct, at 80** - not as a target but as a ratchet: the
   fix is not ours to make, a gate that went red on Malvin's immutable migrations would be noise
   nobody can act on, but the platform layer is not frozen and an 85th arriving should not be a
   silent increment. It read 91 until the census stopped reporting `returns trigger` functions,
   which cannot be called at all (`ERROR: trigger functions can only be called as triggers`), so
   counting them was inventing findings. What the 84 it then counted are - 2 pure computation, 3
   argument-free, a dozen global reference-data lookups unscoped BY DESIGN, and 23 that WRITE
   (19 of them still in the 80) - is triaged in
   `docs/SEC-finding-platform-definer-functions.md`. **95 -> 92 -> 91 is dom117 and dom118**, closing all four zero-authorisation writes, and
   **91 -> 80 is the grant bridge**: eleven of the functions this check counted were in it only
   because GRANT-BRIDGE.sql's function half granted them, which it did for thirty functions to
   serve three (dom119 now grants those three). Measured by recording what the loop would grant
   and running the harness instead. Two of the twenty-seven it granted needlessly were cron jobs
   whose bodies mutate every tenant's rows.
   three of those writes asked nothing and nothing in the repository called them, so they lost
   EXECUTE from `authenticated` without a body being touched. The number ROSE from the 84 an
   earlier draft recorded, and that is the harness getting honest rather than new holes: until
   PR #73, step 5's blanket `grant execute on all functions in schema public` ran AFTER this
   census, so functions production grants out of band did not count. #73 moved those grants into
   GRANT-BRIDGE.sql at step 4, ahead of the measurement. The same change is why dom117 grants
   `service_role`: the bridge repairs any ACL naming no grantee but the owner, which is what a bare
   revoke leaves, so it would have undone the migration at step 4 - measured, and caught by
   `migrations/tests/plt_platform_revokes_dom117.test.sql`, which the removal of the blanket grant
   also made possible. The
   finding, the ruling and the one thing gating the fourth cost - dom065's write path read it
   before checking any permission, to decide WHICH permission applied, so it had to be re-defined
   too - are in `docs/SEC-finding-ungated-definer-functions.md`. Failure is scoped to domestic objects and the platform's 91 of the same shape are
   reported as context, the rule and the reason `scripts/check-stale-redefinition.py` already
   follows. Provenance for that split cannot come from the database - `pg_proc` has no such column -
   so it is derived from the migration directory by `scripts/domestic-function-names.py` and handed
   in as a psql variable; absent it, the check raises `DEFINER_CENSUS_UNMEASURABLE` rather than
   scoping to the empty set and passing for ever.
5. Test-harness parity: pgTAP + basejump helpers + makerkit fixtures + execute grants
6. All pgTAP suites — **1585/1585** across 39 suites, every suite matching its declared plan
   The four "has 4 policies" style assertions count PERMISSIVE policies: migration 064 adds
   RESTRICTIVE ones, which AND onto the four-verb isolation template rather than joining it.
6b. **The PLATFORM's own pgTAP suites** — **18/26 green, 180 assertions, 8 known red** (AT-CRIT-015/016).
   It was 15/26 with 11 known red until 14 Oct, when `invitations`, `personal-billing-subscriptions`
   and `transfer-ownership` recovered on their own: all three assert that `authenticated` may NOT
   execute functions the product restricts to `service_role`, and the harness had been handing it
   those grants. The register is not a mute list, so it named all three and they left it.
   Added 23 Aug. Step 6 discovers suites from `migrations/tests/`, which is OURS; the 26 `.test.sql`
   files in `apps/web/supabase/tests/database/` had never run once, on any machine, in any wave —
   this script read exactly one file from that directory, the makerkit helpers. That mattered more
   after the migration rename, because dom060-dom066 add sixteen permission values and six roles to
   the authorisation model those suites assert about. Discovery and every count derive from the
   directory (rule 14).

   Each file gets two changes before it runs, both fixture plumbing, neither an assertion:
   `create extension "basejump-supabase_test_helpers"` becomes `create extension IF NOT EXISTS`
   (step 5 already created it, so **24 of the 26 aborted on their second line** and reported
   nothing), and `migrations/harness/platform-suite-fixtures.sql` is spliced in after that line.
   That fixture reconstructs the `@makerkit.dev` users twelve suites are written against and which
   **exist nowhere in this repository** — Makerkit's stock `seed.sql` created them and this project
   replaced it. It is injected into each suite's own `BEGIN..ROLLBACK`, so the database leaving this
   step is the one that entered it and no count anywhere else can move because of it.

   **The register is not a mute list.** A suite not in it that fails fails the run; a suite in it
   that fails is reported red; a suite in it that PASSES fails the run, naming itself, so the
   register cannot rot. `super-admin-delete-user-fk` is in it and **stays red on purpose**: it wants
   0 `public.*` FKs to `auth.users` with implicit NO ACTION and finds 16, 15 of them ours. The
   obvious repair erases who issued a statutory tax document under a six-year retention rule — the
   founder's accountant's decision, in `docs/08`. The check now RUNS.

7. Service integration — **10/10**
8. Demo seed + the demo-API black-box suites on a throwaway port — **44/44** (mobile contract 18,
   ops desktop 26). The seed is `scripts/seed-demo.sql`, which `\ir`-includes one file per lane
   (`seed-demo-ops.sql`, `seed-demo-svc.sql`, `seed-demo-fin.sql`, `seed-demo-com.sql`). These suites advance the seeded LRs, so they run
   ONCE per database: a second pass on the same db fails on fixture state, which is not a defect.
8b. SVC notification pipeline (pre-alert dispatch, DSR) on the seeded db — **10/10**.
8c. COM rate cards on the seeded db — **79/79** (rate resolver 34 pure, rate card service 24,
   buy-side confidentiality 10, /com routes over HTTP 11). Own vitest invocation with
   `--no-file-parallelism`: `comRoutes` creates a deliberately ambiguous rate card for the same
   customer the service suite prices against, so run in parallel one suite's fixture would decide
   the other's outcome.
   The verdict is computed after it.

8h. TRZ-GST the customer GST identity — **11/11**. LAST, its own invocation, and it ROLLS BACK:
   one transaction, rolled back in afterAll, so it advances no LR, issues no invoice number and
   stores no document past its own rollback. It owns no LR block because every claim it makes is
   about WHICH ROW the generator read, not about a shipment moving. It picks an ISSUED invoice by
   query rather than by literal, which is why it runs after 8d committed one.

8f. TRZ-PLT the authorisation model — **14/14**. LAST, its own invocation. It MUTATES NOTHING:
   every command it posts carries a UUID that is not an LR, because the lane owns no LR block and
   the claim is which REASON comes back, not whether a shipment moved. It does write
   `processed_operations` rows (the idempotency record is written for a rejection too), which is
   append-only on fresh operation_ids.

### What it has caught since · the counts in step 2's header stopped being typed (23 Aug, VEN lane)

`cleanroom-verify.sh` printed `── step 2 · 542 migrations … (expect 493 platform + 44 domestic)`
and `apply-reverse-rehearsal.sh` ended `REHEARSAL VERDICT: PASS · the 44 apply`, both from string
literals, while 544 and 46 were the real numbers. The measured lines beside them were right; the
headline was a number somebody typed once. Both now derive from the directory, because a verdict
line that names a stale count is how a wrong figure gets copied into a report as if it had been
measured.

## Current verdict: PASS

**Re-measured 14 Oct 2026** on the tree that removes `GRANT-BRIDGE.sql`'s function half and adds
dom119, from an empty database:

`applied=582 (platform 493 + domestic 89/89) env-only-fail=5 unexpected-fail=0`, apply-order
`498 platform files, then 89 domestic, no interleaving`, **1585 pgTAP across our 39 suites + 180
across 18 of the platform's own 26 (step 6b, 8 known red) = 1765 across 57 of 65 + 976 vitest**
green, and every step ran: nothing skipped.

Three of those platform suites recovered because of this change rather than despite it, and one of
ours had to be corrected by it: `mas_master_shipments` MOD-09 recorded `authenticated` HOLDING
execute on dom089's seed entry point, with "the grant bridge hands it back" as the reason, so the
fact inverted when the loop went. Its WR-08 beside it kept passing for a DIFFERENT reason, because
`permission denied for function` is also SQLSTATE 42501, and would have gone on passing with
dom089's own gate deleted; it is now two assertions, each pinning the message that tells the two
refusals apart. Proved both ways on a copy: granting EXECUTE back reddens MOD-09 and WR-08 and
leaves WR-08b green, and deleting the gate reddens WR-08b and leaves WR-08 green.

**Re-measured 13 Oct 2026** on the tree that adds `rls-coverage-audit.sql` check f (the
`UNGATED_DEFINER` census, step 4b above), from an empty database:

`applied=576 (platform 493 + domestic 83/83) env-only-fail=5 unexpected-fail=0`, apply-order
`498 platform files, then 83 domestic, no interleaving`, **1511 pgTAP across our 35 suites + 143
across 15 of the platform's own 26 (step 6b, 11 known red) = 1654 across 50 of 61 + 973 vitest**
green, and every step ran: nothing skipped.

The three figures before this line were `applied=568 … domestic 73/73 … env-only-fail=3` and 1324
pgTAP across 32 suites, measured 25 Aug. Nothing in that gap is this change's: eight more platform
migrations and ten more domestic ones landed, bringing three suites and two more env-only
failures with them. The counts are restated rather than left stale because this page is the
script's transcript and a transcript that disagrees with the script is how a wrong figure gets
copied into a report as if it had been measured - the defect recorded two sections below, in the
lane that stopped typing step 2's header.

`apply-reverse-rehearsal.sh` ends `REHEARSAL VERDICT: PASS` on the same tree: the 83 apply / 0
failed, reverse to the baseline, then the 83 re-apply identically to the first.

Measured 25-Aug on `a877deb` from a fresh `git clone` plus `npm ci`, **against the Engine's isolated
`trizel-pg`, over Tailscale rather than LAN** (office network that day). Every figure here is
computed where it prints; none is typed.

**Five attempts were needed to tell a real finding from noise.** Three FAILs traced to the network
path itself — a dropped connection mid-run (`EADDRNOTAVAIL`, my Mac's own interface changing), then
a Tailscale relay whose `ping` to the Engine measured 22-81ms and was measurably getting worse
across the session (33ms avg, then 47ms avg twenty minutes later) while the Engine itself stayed
idle throughout. One genuine, reproducible finding survived: `documentService.integration.test.ts`'s
`backfill` test does one sequential `await` per LR/MAWB with no batching, so its wall-clock is a
function of round-trip latency rather than row count — measured standalone at 61.9s combined,
already past its old 60s ceiling, and it needed 300s of margin to survive the same relay inside the
full run. Not a regression: nothing that touches `documentService.ts` or the seed changed, every
other suite in every attempt passed, and the test's own comment carries the numbers and says
plainly this should be re-timed from a direct LAN connection when one is next available.

This tree also carries six PRs produced independently of this session's own work: the session-
refresh fix, a better fix for the same LR-form defect this session had already fixed once (the
independent version won — it also wires validation errors to visible messages, closing a gap the
first fix had left open), and four atomics from `data_atomic.py` — AT-COM-019, AT-DECA-013,
AT-DECC-019, AT-PLTX-004, AT-DECC-020 — authored by `Scarlet Engine (autonomous)
<scarlet+autonomous@notoxic.in>`, an identity not previously documented as active against this
repository. This is the first clean-room run to verify all of it together.

Alongside it, `tsc --noEmit` in `domestic/` exits **0** with `tsconfig.json` unchanged, down from 32.
That closes the gap `ONBOARDING.md §6` had been describing as the standard while it was not yet true.

## What it has caught since

- **Itself, twice (23 Aug).** Both defects were in the verification, not the code.

  *The repo-copy shim fallback had never once been taken.* The shim was committed on 23-Aug
  precisely because it had lived only in `/tmp`. But the fallback resolved
  `$(dirname "$0")/../migrations/...` **after** the script had already `cd`-ed into `domestic/`,
  so in a fresh clone it addressed `domestic/domestic/` and psql failed on step 1. Every machine
  that ran it still held the `/tmp` cache, so the fallback was never taken and the breakage was
  invisible. Found by parking `/tmp/trizmig/shim4.sql` on purpose before a fresh-clone run. The
  two copies are byte-identical, so the committed artefact was right and only the path to it was
  wrong.

  *The verdict depended on the load average.* The same merged tree gave **FAIL** then **PASS** on
  two consecutive runs. All five "failures" read `Test timed out in 5000ms`, and two of the three
  SVC ones were cascades from the first timeout leaving the seeded state half-built — producing a
  dispatch count of **33** where 2 were expected, which reads exactly like a logic bug. Load
  average was 13.3 on an 8GB Mac. 5s was vitest's default, never a decision, for suites that make
  hundreds of DB round trips and drive an HTTP API. Now 30s, and **proved not to be a rubber
  stamp**: a deliberately inverted assertion in the PLT negative-path sweep failed on the
  assertion, not on a clock.

- **Itself, a third time (6 Sep).** In the verification again, not the code, and this one stood
  for a week. `DEC-19: phone + one-time code signs a field user in` failed on `expected
  undefined to be true` on every unattended run from 30 Aug to 6 Sep, while the test, the seed
  and `packages/demo-api/server.ts` went untouched and `domestic/phase-1a` took exactly one
  commit in the whole window. The demo API derives `DEMO_MODE = process.env.NODE_ENV !==
  'production'`, and step 8 launched it **without pinning NODE_ENV**, so it took the caller's.
  The two runners of this gate therefore disagreed permanently: `trizel-ci/watch.sh` runs as
  `sai` with NODE_ENV unset and returned PASS every time, including on the very commit the
  fleet called broken, while `engine-nerve-builder-trizel.service` declares
  `Environment=NODE_ENV=production` - correct, it is production infrastructure - and every
  process it spawns inherited it, so its demo API withheld `demo`/`demo_code` and the assertion
  that the code comes back could not hold. Six milestones were abandoned in a row. Each one did
  the right thing: `git stash` back to the base commit, rerun, same failure, therefore
  pre-existing. Each one drew the wrong conclusion, and the family is worth naming: **`git
  stash` isolates the tree, so it can only ever exonerate the tree. A variable that is not in
  the tree survives the stash and reproduces on the base commit deterministically, which is
  exactly what a real base-commit defect looks like.** The tell was available the whole time
  and nobody held the two side by side: one runner of this gate was green and another was red
  on the same SHA. Step 8 now pins `NODE_ENV=test` and unsets the demo API's other two knobs,
  so the verdict no longer depends on who ran it. The production guard in `server.ts` is
  deliberately unchanged.

- **Itself, a fourth time (13 Oct), and this time by not running at all.** The defect was a
  detector with no caller. `scripts/check-evidence-assertion-counts.sh` compares every assertion
  count an evidence README states against the `plan(N)` of the suite it names, and it had been in
  this repository since 24 Aug being run by NOTHING. Measured rather than assumed: on 13 Oct
  `grep -rn check-evidence-assertion-counts` over the whole tree matched exactly one line, its own
  usage comment. Not this gate, not CI, not a hook.

  What makes it worth recording is the commit that created it. `fd4076e` corrected the portal
  evidence README from 76 to its suite's `plan(105)`, added the script in the same change, and
  said of it: *"so this can't drift silently again."* It then drifted silently again. `#41` raised
  `mas_master_shipments.test.sql` from `plan(61)` to `plan(62)` on 9 Oct and left the README that
  names the number reading 61, and for four days the detector written for precisely that sat unrun
  with the answer already in it. The number was corrected in the same change that wired the
  detector in, because fixing a stale number without a caller for the detector leaves the next
  stale number exactly as invisible as this one was.

  **The family has now bitten this file three times: `scripts/rls-coverage-audit.sql` in the tree
  from 22 Aug and run by nothing until 9 Oct, `MISSING_GRANT` reported by that audit and asserted
  by nothing until the same day, and this. A detector nobody runs is not a control, and a detector
  written as the fix for a drift is not the fix until something runs it.** The question to ask of
  any checker committed here is not whether it works, but which step calls it.

  It is step 3d now, and it carries a `--selftest` of 24 synthetic cases, 12 of them red, for the
  reason step 3c already states: a detector whose RED branch is never exercised is a detector that
  has quietly stopped detecting. The step's own red branch was proved the same way, with a control
  either side (rule 12): a deliberately stale README added under `docs/evidence/` takes the step to
  `fail=1`, and removing it returns the step to green.

  **It is also in CI, which this gate is not.** `.github/workflows/evidence-counts.yml` runs the
  same two invocations on every pull request, whatever its base, because this script needs a
  Postgres and therefore never runs on a runner: a detector whose only automated caller is a gate
  a human runs by hand is most of the way back to having none. The workflow is deliberately NOT a
  job inside `.github/workflows/workflow.yml`: that one was scoped to `main`/`develop`/`qa`, none of
  which even exist on the remote, so a job added there would not have run on one domestic pull
  request. Checking that was worth the minute it took: PR #67, which carries this change, reported
  **zero checks** on `domestic/phase-1a`, and so had every domestic PR before it. `workflow.yml` now
  also matches `'domestic/**'` (13 Oct 2026), but this stays a workflow of its own, because it
  carries no `uses:` and `workflow.yml` cannot start at all while `allowed_actions` is `local_only`.
  See `docs/infra/01-devops.md` section 3.

  **And it bought a second thing nobody asked it for: the first non-BSD run of the detector's
  awk.** The authoring machine is macOS, so `awk` there is BSD awk, and there is no mawk, gawk,
  busybox or docker on it - the `ubuntu-24.04` runner's awk is mawk, and until 13 Oct 2026 the
  program had never executed under it. That was not a tested-and-cleared risk, it was an
  untestable one, and two of the constructs sit precisely where the two awks have historically
  diverged: `RS = ""` paragraph mode and an escaped slash inside a bracket expression. Run
  38360602272 took all 24 selftest cases green, twelve of them the RED ones - so the paragraph
  reader was exercised in both directions rather than merely not crashing. Worth naming because
  it is the shape of residual this gate keeps finding: not a defect anyone could see, but a claim
  nobody had ever been in a position to check. The evidence is a CI log, which GitHub expires, so
  it is written into the script beside the awk rather than linked.

  **The same defect, one level up: a `startup_failure` is a detector whose failure to run reports
  nothing.** This section exists because `check-evidence-assertion-counts.sh` sat in the repository
  from 24 Aug wired to nothing, and nothing said so. Wiring it into CI then exposed the identical
  shape in the CI itself. Measured at two heads of PR #71, `665d4eb` and `b32b6b3`, the second
  reproduced independently by a separate session: `actions/runs?head_sha=` returns three runs, two
  of them `startup_failure`, while `commits/<sha>/check-runs` returns one. A run that dies before
  any job starts creates **no check run at all** - no red X, no entry - so the pull request reads
  "1 passing, 0 failing" and looks green while two thirds of its CI is dead. **A broken workflow
  does not look broken, it looks out of scope.**

  Both failures are invisible for one reason, and it is the reason worth carrying out of this
  document: **the absence of a signal reads as the absence of a problem.** A detector nobody calls
  and a workflow that cannot start both report exactly what a clean tree reports - nothing - so no
  one is prompted to ask the question. That is why every checker here is required to print the
  NUMBER of things it compared and to fail below a floor: a count is a signal that goes missing
  loudly, and silence is the one output a gate must never be able to produce.

- **Two migrations claiming one dom number, and git reporting no conflict (13 Oct).** PR #69 sat
  open carrying `20260823200008_dom116_revoke_unreferenced_platform_writes.sql` while PR #73 merged
  `20260823200008_dom116_name_the_ticket_reader_grantee.sql`. Same timestamp, same number,
  different slug - so **the filenames differ, and the merge treats them as unrelated additions.**
  Both would have landed cleanly. Nothing here objected: step 3 asserts the SHAPE of the sequence
  (one run of platform, then one run of domestic) and says nothing about a number used twice inside
  the domestic run, step 2 applies both, and `generate-reverse.py` writes one reverse per FILE and
  produces two. It was found by a human reading `ls`, which is the detector step 3e now replaces.
  The hazard the number carries is that it is the handle every log line, migration header and
  finding doc uses, and a migration cannot be renamed once applied anywhere.

  **The correction this left behind, recorded here because no check looks at commit subjects.**
  The file was renumbered to dom117 before merging, but the PR title had been set while it was
  still dom116 and GitHub copied that title into the squash subject. So commit **`237fc4f` on
  `domestic/phase-1a` reads `(dom116)` and the migration it adds is dom117.** Everything else is
  right: the filename, its per-file reverse, `plt_platform_revokes_dom117.test.sql`, the
  migration's own header and `docs/SEC-finding-platform-definer-functions.md`. The practical cost
  is that `git log --grep dom117` does not find that commit and `--grep dom116` returns two. The
  PR title has since been corrected; a squash subject cannot be, without rewriting that commit and
  the two on top of it, which is not worth doing to a branch several sessions had already fetched.
  There is also a `git notes` annotation on `237fc4f` saying the same thing, which needs
  `git fetch origin 'refs/notes/*:refs/notes/*'` to show up - this paragraph is the copy that does
  not.

- **Four pgTAP assertions that were decorations (23 Aug, GST lane).** Not caught by the verdict —
  the suite was 48/48 green — but by dropping each constraint on purpose before trusting it (rule
  12). `CHK-01`/`CHK-02` claimed to prove the GSTIN FORMAT check and `CHK-07`/`CHK-08` the PAN
  format check; with those checks dropped all four stayed green, because the value they offered
  also violated the GSTIN-embeds-PAN cross-check, which was quietly taking the credit. `CHK-13`
  had the same shape against the registered-has-GSTIN check. The family is worth naming: **a
  negative assertion on a table with several overlapping constraints proves nothing unless the
  value it offers can only be refused by the ONE constraint under test.** Two more were weak
  rather than wrong: an unscoped subquery that aborted psql instead of failing an assertion when
  RLS was disabled, and a `lives_ok` on an UPDATE — a policy set to `USING(false)` does not raise,
  it matches zero rows, so the update "lives" and the assertion passes.

- **A platform migration whose index definition changes between builds (23 Aug, INT lane).** Not
  caught by the verdict but by `schema-snapshot.sh` underneath it:
  `20260410235014_fix_rate_card_charge_unique_constraint_include_currency.sql` looks up the
  `charge_codes` row for code 9999 and literalises its uuid into the predicate of
  `unique_lane_pair_charge_standard`. That uuid is generated per build, so two builds of the SAME
  tree produce two different index definitions. Harmless today; it means the constraint's shape
  depends on data, and would change silently if 9999 were ever seeded differently.

- **A MAWB with no pre-alert (22 Aug, WEB-OPS lane).** A seeded master carried `mawb_number` set
  directly on the row, but a MAWB assignment is what *generates* a pre-alert (docs/01 §7), so four
  LRs appeared on the DSR with a MAWB and no pre-alert reference. No lane's own suite covered the
  seam; the clean-room did, because it runs every lane's tests against one seeded database.

- **Itself, a fifth time (14 Oct), by reporting FAIL for five weeks on code that was not broken.**
  The clean room's last PASS was 6 Sep. From 9 Oct it returned FAIL on 17 consecutive runs with
  `tsc --noEmit` at **0 errors** every single time, and the log never grew past 819 bytes because
  it died at `createdb` before the first migration. Nothing in this repository had regressed.

  Three of the gate's own prerequisites lived nowhere. `trizel-pg` was migrated from a hand-run
  `docker run` to compose on **17 Sep**, and the replacement container silently reset all three:
  the role password, `basejump-supabase_test_helpers`, and a pgTAP new enough for the shim. Each
  had been established by hand on the old container and was in no repository and no compose file.
  The poller carried the password as a **pasted copy** rather than reading
  `trizel-pg.env`, so it was the only end that went stale; settled by hashing the three candidates
  and attempting a live connection with each, not by rotating anything. Nothing ran between 6 Sep
  and 9 Oct, so a break introduced on 17 Sep stayed invisible for three weeks, and the first run
  after it was read as a fresh outage five weeks later.

  **The lesson is the one this file keeps relearning, pointed at the environment instead of the
  code: a harness is only as reproducible as its least reproducible input.** Step 1's shim was
  committed on 23 Aug for exactly this reason, after `/tmp` took the only copy. The extensions it
  needs from the *server* were left in the same condition the shim had been in, and a `CREATE
  EXTENSION` reads a control file off the server's filesystem, so no migration could ever have
  supplied them. They are vendored now at `migrations/testlib/ext/`, installed by
  `scripts/provision-cleanroom-extensions.sh`, which asserts the extensions **create** rather than
  that the files copied.

  Two defects in the verification were hiding behind the first one, and both only became visible
  once it ran. Step 1 pipes psql through `head -3`, so the real `ERROR` line sat past the cut and
  the operator saw an opaque `set_config` table above `shim FAILED`: twice in a row the message
  naming the cause was printed and discarded. And step 2b's `mktemp -t cleanroom_envfail` has no
  `X`s in its template, which this host's uutils coreutils rejects where GNU and BSD accept it, so
  `ENVLOG` was the empty string, the measured env-tolerated set came back **empty**, and the set
  assertion reported CHANGED against a blank side while printing shell errors instead of a diff.
  **A detector that cannot report is indistinguishable from a detector that found something**, and
  this one was committed on 9 Oct, the same day the outage began, so it had never once produced a
  true answer. Its pinned list named five files; three fail. The two that apply were dropped, which
  is what the step's own instruction says to do when a line leaves the diff.

  Step 4b's ceilings are in the same position and are deliberately **not** touched here: the 6 Sep
  PASS log contains no `POLICY_PATTERN_MISMATCH`, `UNGATED_DEFINER_PLATFORM` or `MISSING_POLICY`
  line at all, so that audit postdates the last PASS and has never executed either. When this
  was written it was recorded as reading 197 against a ceiling of 191 (`POLICY_PATTERN_MISMATCH`)
  and 85 against 80 (`UNGATED_DEFINER_PLATFORM`). Raising a security ceiling to make a gate green is
  the one edit that must never be folded into an unrelated change, so the instruction then was that
  those two stay red until somebody rules on the numbers with the objects in front of them.

  **That ruling is not what is blocking a green gate on a developer Mac, and this paragraph should
  not be read as saying it is.** Two live runs on 15 and 16 October, one inside the evidence for PR
  #177 and one on `5af5782`, both report those two detectors **at** their ceiling and **passing**:

  ```
  POLICY_PATTERN_MISMATCH 191 (ceiling 191)
  UNGATED_DEFINER_PLATFORM 80 (ceiling 80)
  MISSING_ACCOUNT_ID_INDEX 11 (ceiling 12)
  ```

  `cleanroom-verify.sh` pins exactly those values, `RLS_CEIL_POLICY_PATTERN_MISMATCH=191` and
  `RLS_CEIL_UNGATED_DEFINER_PLATFORM=80`. The 197 and 85 figures could **not** be reproduced here,
  and the discrepancy is recorded rather than resolved: note that the sentence above also says step
  4b "has never executed either" at the time of writing, so those two numbers were never a verified
  step-4b output. The likeliest explanation is that this host has no `pgsodium`, so two platform
  migrations tolerate-fail and the measured set differs from the host the figures came from. Not
  established.

  **What does keep the gate red on a developer Mac**, all pre-existing and none of it caused by the
  change under test: the env-tolerated set differs because of the missing `pgsodium`; step 3's shape
  reads `PDP` where `PD` is expected, because the sixteen `20260823*` domestic migrations sort before
  the one genuine `20261014*` migration; and eight platform pgTAP suites this script itself labels
  known red. Record which lines were already red before your change rather than reading the whole
  run as your problem.

## What building this caught

The first two runs FAILED, and both failures were in the harness, not the stack:

1. **The shim hard-coded a database name in `ALTER DATABASE ... SET search_path`.**
   Every prior "green" run leaned on that setting applied to ONE original clone;
   a fresh database never received it, so bare `uuid_generate_v4()` could not
   resolve and 7 migrations cascaded. The scripts were not actually reproducible.
   Fixed: the harness sets search_path on whatever database it creates.
2. **pgTAP execute grants ran before the extension existed.** `set role
   authenticated` (what `tests.authenticate_as` does) means assertions execute as
   that role, which needs EXECUTE on the test functions — granted only after
   pgtap/basejump/makerkit all exist. Order matters: grant-all-functions covers
   only functions that already exist.

Neither is a defect in the Trizel repo or the SVaaN code. Both were latent risks
in *how I had been proving things* — exactly what a clean-room exists to surface.

## Run it

Twenty of the steps are vitest or the demo API, so `node_modules` has to be here first. A fresh
`git worktree` has none, and the gate now refuses up front rather than skipping them in silence
(docs/GATE-finding-silently-skipped-steps.md):

```bash
# From domestic/. npm, not pnpm: this directory is its own package with its own package-lock.json
# and is not a member of the root pnpm workspace.
npm ci
```

The server also needs two extensions that no migration can install, because `CREATE EXTENSION`
reads a control file off the server's filesystem. Once per container, and again after any recreate
(see `migrations/testlib/ext/README.md`):

```bash
# From domestic/. Vendored, so this works from a fresh clone; asserts both extensions CREATE,
# not merely that the files copied. Set TRIZEL_PG_CONTAINER if yours is not named trizel-pg.
bash scripts/provision-cleanroom-extensions.sh
```

```bash
# From domestic/. TRIZEL_TEST_DB is unused; the script creates its own throwaway database,
# and reads migrations from the repository it lives in (TRIZEL_REPO overrides).
bash scripts/cleanroom-verify.sh

# Before and after moving or renaming ANY migration, and diff the two:
bash scripts/schema-snapshot.sh /tmp/snap-before
bash scripts/schema-snapshot.sh /tmp/snap-after
diff /tmp/snap-before/schema.txt /tmp/snap-after/schema.txt
diff <(cut -c1-32 /tmp/snap-before/apply-order.txt) <(cut -c1-32 /tmp/snap-after/apply-order.txt)
```

Take the shared lock first if another lane may be running: `until mkdir /tmp/trizel-cleanroom.lock
2>/dev/null; do sleep 15; done`, `rmdir` after.

Three exit statuses, and they are not interchangeable: **0** every step ran and passed, **1** a step
failed, **2** INCOMPLETE, meaning the steps that ran passed but some did not run at all. Only 0 is a
pass. 2 is reachable only under `CLEANROOM_ALLOW_SKIP=1`, which is for a human iterating on steps 1
to 6b and prints every skipped step by name.

## The reverse rehearsal

`scripts/apply-reverse-rehearsal.sh` is not a clean-room step and has a verdict of its own. It
answers a different question: if the domestic migrations are pushed to an environment that already
has the platform schema, is there a way back. It builds a platform-only database, fingerprints it
(`scripts/lib/schema-dump.sh`, the one definition of "the schema" that `schema-snapshot.sh` shares),
applies the domestic set, reverses it with `migrations/reverse/REVERSE.sql`, and demands the two
fingerprints match; then it re-applies and demands the first apply back.

**What the combined rehearsal may leave behind.** Three classes, each read out of the header of
`REVERSE.sql` and nowhere else, so the script cannot tolerate more than the generator declared:

| Header line | Means | Accepted when |
|---|---|---|
| `<type> += '<label>'` | an enum label postgres cannot drop | the label is on the type afterwards |
| `public.<t> RLS stays enabled` | a platform table left RLS-on by decision | RLS went from off at the baseline to on after the reverse, never the other way |
| `public.<t> <grantee> <PRIV> over-revoked` | a table privilege that 2d of the reverse removes even where the baseline already held it | the line is on the baseline-only side and names exactly that table, grantee and privilege |

The third class (TRZ-198) exists because 2d removes the table privileges the domestic set granted on
platform-owned tables even where the baseline already held the same ones through
`GRANT-BRIDGE.sql`, and the catalogue cannot tell the two apart. On a host where the platform
migration completed (it needs pgsodium) that is ten privileges, and before the class existed the
rehearsal reported them as ten unexplained differences. Tolerating them is only honest if the remedy
2d names works, so **step 6b** runs it, on a copy of the database made with `createdb -T` and only
when the reverse really removed a declared privilege: it re-runs `GRANT-BRIDGE.sql` and demands that
the bridge runs clean, that every privilege the reverse removed is back, and that nothing else the
fingerprint records changed. The copy is not optional: step 8 has to re-apply onto what the reverse
really leaves, and the bridge would put back the grants the reverse removed. Before `dom128` that
mattered concretely, because the restored table-level SELECT on `ai_provider_api_keys` let step 8 pass
by reproducing the state in which `dom106`'s column narrowing withholds nothing; with `dom128` in the
set a re-apply removes that grant again, so the copy now protects the principle and not that case.
The comparison is exact. A column-level line, the added side, another privilege, table or grantee,
the tail or the start of a declared line, and a call with no declaration are all refused. Section 16
of `declared-tolerance.test.sh` tests each, and proves by mutating the real function that the
privilege, table and grantee refusals, the added-side refusal and the tail and start refusals can fail.

Step 4b (TRZ-199) checks the other half of the same table: right after the apply, `authenticated`
must hold no table-level SELECT on `ai_provider_api_keys`, because a column grant cannot narrow one
and `dom128` is what removes it.

**The clean room itself cannot see `dom128` go, so a source census does.** `cleanroom-verify.sh`
builds a database that holds no table-level grant on that table, so it reaches the same final state
with or without the revoke, and `migrations/tests/ai_provider_keys_column_grants.test.sql` passes
either way. `packages/domain/tests/aiProviderKeysColumnOnly.test.ts` reads the domestic migrations in
filename order, as `scanTruncateRevokes` in `writeGates.integration.test.ts` does for `dom129`, and
fails unless a plain top-level `revoke select on table public.ai_provider_api_keys from
authenticated` (or `revoke all`) is on record and no later plain statement grants a table-level
SELECT back (`grant select` or `grant all` to `authenticated` or `public`, or on all tables in schema
`public`). Refused: a column-level revoke, `revoke grant option for` (it leaves the privilege), a
revoke from another role or on another table, and a revoke that sits in a comment, a string, a `DO`
block or a function body. Not seen, and the file says so: a grant made by dynamic SQL, inside a `DO`
block, or to a role `authenticated` is a member of. A migration with a plain `'...'` literal that
holds a backslash before a quote turns it red instead: whether that quote ends the literal depends on
`standard_conforming_strings`, which a migration can change in ways text cannot reliably tell apart
(`SET`, `set_config()`, an `UPDATE` of `pg_settings`, dynamic SQL), so the reader does not follow the
setting and refuses the one input where it could matter. A grant that comes back by any path
`has_table_privilege` counts is caught from the other side by `GR-01` in the pgTAP file, which
asserts the clean room's end state holds none; the missing revoke is the case only this census can
see. It needs no database and no Engine, and step 5b finds it on its own (pure suites are discovered
by difference), so nothing is listed anywhere for it to run, and its file name must stay out of
`cleanroom-verify.sh`, because a name written there takes it out of that discovery. It carries its own
proof that it can fail: a table of synthetic migration sets, one for each way the revoke goes
missing, is broken or is granted back, and others that must not trip it, then the real tree.

**Proved by removal, 3 Nov 2026 (TRZ-199).** The synthetic cases show the census reads text
correctly; this shows the three guards turn red on the real tree when the revoke goes. Four full
clean-room runs on `2e53508`, this Mac (no pgsodium), each restoring both files from git afterwards.
"Grant" means the Engine's baseline simulated by appending `grant select on table
public.ai_provider_api_keys to authenticated;` to the end of `dom127`, the file applied just before
`dom128`; it is the privilege `GRANT-BRIDGE.sql` gives `authenticated` on a host with pgsodium.

| Case | `aiProviderKeysColumnOnly.test.ts` | `dom128` apply | `ai_provider_keys_column_grants.test.sql` |
|---|---|---|---|
| C0 · grant, `dom128` as written | 48/48 | applies | 6/6 |
| C1 · grant, revoke line deleted, `DO` guard kept | **red** (the real-tree case) | **stops**: the guard raises `42501` naming the leftover grant | **3/6**: GR-01, GR-02, BH-01 |
| C2 · grant, revoke and guard deleted | **red** | applies | **3/6**: GR-01, GR-02, BH-01 |
| C3 · no grant, revoke and guard deleted | **red** | applies | 6/6 |

- **Each guard fails on its own.** Where the privilege exists to be leaked (C1, C2), the pgTAP file
  fails on the end state, and in C1 the migration's own guard stops the apply first. Where the database
  never held it (C3, every Mac), only the source census sees the revoke gone, which is the reason it
  exists.
- **Nothing else moved.** C0's failures are exactly the base's known reds (migration order `PDP`,
  `POLICY_PATTERN_MISMATCH` 197/191, `UNGATED_DEFINER_PLATFORM` 85/80, `vendor-invitations-rls`
  RLS-06, the four `invoiceService` cases), and C3's are those plus the census and nothing more. The
  simulated grant changes no other check.
- **Still Engine-only:** the rehearsal's step 4b on a real pgsodium baseline, and the hosted project,
  which nobody has read (the founder-owed audit in `dom128`'s header).

**A host without pgsodium proves less.** There the platform migration stops before it enables RLS,
`GRANT-BRIDGE.sql` grants nothing on those two tables, the baseline holds none of the ten, step 6b
prints that there is no remedy to run, and step 4b passes whether or not `dom128` is in. A pass on
such a host proves the reverse path and not 6b or 4b. Only a host with pgsodium (the Engine)
exercises them.

**`scripts/plt05-reference-rehearsal.sh` runs the same reverse against three migrations** (dom002 to
dom004, the apply and reverse half of AT-PLTX-004) and judges it with the same library:
`reverse_vs_baseline` reads the header and compares the reverse with the baseline, and
`reapply_vs_first` compares the second apply with the first. It tolerates the enum labels and the
over-revoked privileges, and not the declared RLS flags, because none of the three migrations enables
row level security on a platform table. It used to keep a copy of the tolerance that knew the enum
labels only. Measured on 18 Oct 2026 on a Mac, with the ten privileges granted after the platform
migrations to stand in for a completed platform migration (once as the ten named in the header, once by
enabling RLS on both tables so that the real bridge grants them), the old script failed twice: step 6
reported ten differences nothing explained, and step 8 reported a second apply that differed from the
first by the same ten, because re-applying these three migrations does not grant them (the bridge
does). Step 8 now accepts a declared privilege missing from the second apply only if the reverse really
removed it, and nothing else. The script does not run the remedy: step 6b above proves, on a copy, that
the bridge restores them, for the same two files, and the PASS line says the remedy was not run here
whenever it excused any. On a host without pgsodium it exercises none of this and passes as it did
before. Nothing in this repository calls it, neither `cleanroom-verify.sh` nor a workflow, so it runs
when someone runs it. Sections 18 and 19 of `declared-tolerance.test.sh` run both functions on crafted
fingerprints and mutate each of them to show that its refusals can fail. Section 19 then runs the script
itself, from a scratch tree with `createdb`, `dropdb` and `psql` replaced by stand-ins and four canned
fingerprints per scenario, so that no database is needed. The stand-in `psql` writes down every
command line it receives and each scenario demands the exact sequence, so a line that runs the
bridge on the real database is seen even though no canned fingerprint could show it. The test shows
that every one of a list of damaged copies of the script and the library (a failure cleared after the
lines a grep would find, a lost set widened, a condition bypassed) breaks at least one scenario.

**Per-file mode** asks the narrower question a promotion needs: does THIS migration roll back
cleanly. `--from N --to M` are 1-based positions in the sorted list of domestic migrations. Files
`1..N-1` are applied first and left in place, because the state before file N is files `1..N-1`
applied; then each file in the range is applied, reversed by its OWN
`migrations/reverse/per-file/<migration>.reverse.sql`, compared with the fingerprint that existed
immediately before it, and applied again.

```bash
# From domestic/. A migration's position, then the rehearsal of that one file. A fingerprint is
# about a minute on a full schema and a single file costs five of them, so run it in the background;
# the prefix prints progress every ten files. Every file in one walk is hours.
find ../apps/web/supabase/migrations -name '*_dom[0-9][0-9][0-9]_*.sql' | sort | grep -n dom112
bash scripts/apply-reverse-rehearsal.sh --from 82 --to 82
bash scripts/apply-reverse-rehearsal.sh --self-test --from 82 --to 82
```

**What a per-file reverse may leave behind.** Three declarations, each read out of that file's OWN
reverse header and never from `REVERSE.sql`, so one migration cannot be excused by another's:

| Header line | Means | Accepted when |
|---|---|---|
| `<type> += '<label>'` | an enum label postgres cannot drop | the label is on the type afterwards |
| `public.<t> RLS stays enabled` | a platform table left RLS-on by decision | RLS went from off to on, never the other way |
| `leaves public.<o> [verbs] <- <migration>` | an object this file alters and an earlier migration owns | the difference hangs off `<o>`, and `<o>` really differs |

The third row is what an alter-only migration needs. It owns nothing, so its reverse is an honest
no-op and the fingerprint cannot come back; before the declarations were wired in, the walk was red
by construction for every such file (measured 15 Oct 2026: `--from 82 --to 82`, dom112, reported 8
unexplained differences). Everything else fails, and the failures are the point:

- a difference no declaration covers (UNDECLARED)
- a declaration nothing in the fingerprint backs (UNWITNESSED): an over-broad list is how a real
  leftover hides
- a fingerprint whose own COUNTS moved by something other than the accepted lines. A table or view
  that appears or vanishes is never residue, so this is where a `drop type ... cascade` that takes a
  view the file did not own is caught, and the failure names the relation
- a reverse whose header says `NOTHING TO DROP` and which changed something
- a reverse that does something the file never did: it removes a line that stood both before the file
  and after it, adds one that stood in neither, or deletes an object the file kept, even one the file
  only altered (dom078's reverse takes the column its `drop type ... cascade` reaches, and the data).
  A declaration says what the FILE leaves behind and cannot excuse the reverse's own acts, which
  matters because a declared table's lines are otherwise forgiven whoever removed them (`_dt_conduct`)
- row level security that was enabled or forced and no longer is, on ANY table, declared or not. The
  generator declares the target of `alter table t disable row level security` as an alteration of
  `t`, and the comparison forgives any change to a declared object's TABLES line, so this has a rule
  of its own (`rls_lost` in `scripts/lib/declared-tolerance.sh`) rather than relying on the others

Passing the comparison is not passing the rehearsal. Each file is then applied a SECOND time, on top
of whatever its reverse left, and has to leave the schema exactly as the first apply did. A file whose
declared leftovers survive its reverse (a policy, a column, a key) therefore has to be re-runnable:
`drop policy if exists` before `create policy`, `add column if not exists` that also restores the
key. That is a property of the migration, not of the tolerance, and a file that lacks it fails here,
after its comparison has passed, for a reason the declarations cannot and should not excuse.

`--self-test` proves the comparison can go red, on the live fingerprint. With a table in range it
withholds that table from one file's own reverse and demands that file's diff go red and name the
table. On files that pass and declare objects it withholds one declaration, and invents another, and
demands both turn the diff red. A range with nothing to withhold is a failed self-test, not a pass.

**Files whose reverse puts nothing back.** Some migrations change an object they do not create in a way the
generator's reverse has no rule to undo, and the per-file walk cannot tell. The reverse is an honest no-op for
that part, and the file's header says so under `WHAT THIS REVERSE DOES NOT PUT BACK` and points here. Until
18 Oct 2026 the generator wrote "puts the schema back exactly as it was beforehand" into the header of every
per-file reverse whose `ALTERED` list was empty, which was false for eight of the nine files below (`dom064` has a
`leaves` list and never carried it). Four kinds of change (the fourth added for `dom141`), and for each a reason no reverse could be right:

| The migration | The reverse | Why it does nothing | Files |
|---|---|---|---|
| `REVOKE`s a privilege on an object it does not create | nothing | a migration does not record who held the privilege before it ran, and granting one that nobody held leaves more access than the baseline had, the one direction a rollback must not be wrong in | `dom117`, `dom118` (EXECUTE on platform functions), `dom128` (table SELECT), `dom129` (TRUNCATE on 62 domestic tables), `dom135` (table SELECT and UPDATE on `invitations`, and every privilege on it from `anon`), `dom143` (TRUNCATE on `locations`), `dom188` (every table privilege on `discrepancy_resolutions` and `invoice_comments` from `anon`), `dom191` (TRUNCATE, REFERENCES and TRIGGER on five platform tables from `authenticated`, and REFERENCES and TRIGGER on the 66 domestic tables from both roles) |
| `GRANT`s a privilege on a function it does not create | nothing: the grant stays | the same ignorance the other way round: revoking a privilege the role held before takes away access the baseline had, and leaving it gives a role that did not hold it more access than the baseline | `dom116`, `dom119`, and `dom117`, `dom118` as well (EXECUTE to `service_role`) |
| runs `COMMENT ON` an object it does not create | nothing: the comment stays as the file wrote it | the text it replaced is in an earlier migration, and the generator does not replay comments (it replays a config cell's `UPDATE`s, section 5b) | `dom090` (`master_shipments`), `dom100` (`customer_invoices.cancel_reason`), `dom116` and `dom119` (a function each), `dom117` and `dom118` (their platform functions), `dom064` (`trz_write_paths`), `dom187` (the type `vendor_category` and the column `partner_vendors.category`), `dom135` (`trz_invite_member`, which `dom082` creates and `dom135` re-creates without the token; `dom082`'s reverse is the one that drops it) |
| redefines a PLATFORM function (`create or replace`) | drops only the helpers the file creates; the redefined functions stay | the previous body lives in a platform migration the generator does not read, so its `leaves` lines say `NOBODY - unattributed`. A plpgsql body records no dependency on the helper it calls, so after the reverse those functions raise `function does not exist` and fail closed. The rollback is: re-run the previous definitions the migration's header names, then the reverse | `dom141` (`has_more_elevated_role`, `has_same_role_hierarchy_level`, `can_action_account_member`, `get_account_members`, `team_account_workspace`); `dom175` (`accept_partner_invitation`, which calls no helper of the file's own, so after the reverse it keeps working with `dom175`'s checks); `dom176` (`is_super_admin`, the same: no helper of its own, so after the reverse it keeps `dom176`'s session check) |

**Where the history proves it, the reverse does put it back** (TRZ-197, 30 Nov 2026). A revoke or a dropped policy is
"nothing" in the table above because the migration does not record what was there before it ran. The migrations before
it sometimes do. `generate-reverse.py` walks every migration in apply order (`provable_restores`) and, in section 7 of a
per-file reverse, puts back a policy the file drops or a table privilege it revokes only when that walk proves an earlier
domestic migration created or granted it and nothing in between changed it, on a table a domestic migration owns. A
policy comes back from the statement that last created it, a privilege to the role it was granted to. Anything the walk
cannot read (a statement built as a string that can drop a policy or revoke, a `DROP ... CASCADE`, `ALTER POLICY`, a
revoke on every table in a schema) makes what it held unproven, so a gap costs a restore and never adds a privilege the
baseline did not hold. Three files qualify today:

| File | Section 7 puts back | Proven by |
|---|---|---|
| `dom113` | SELECT, INSERT, UPDATE, DELETE on `field_personas` to `authenticated` (the file narrows them to columns) | `dom010`'s grant |
| `dom144` | INSERT on `spend_drawdown_ledger` to `authenticated`; policies `spend_drawdown_ledger_insert_policy` and `spend_drawdown_ledger_write_gate_insert` | `dom014`'s grant and policy, `dom122`'s policy |
| `dom186` | INSERT on `spend_drawdown_ledger` to `service_role` | `dom014`'s grant |

A file whose every revoked table privilege comes back this way no longer carries the revokes paragraph for that table,
and a file with something to put back is no longer titled `NOTHING TO DROP` (the walk fails a reverse that says so and
changes a line). Rehearsed 30 Nov 2026 with `--from N --to N` for files 83 (`dom113`), 113 (`dom144`) and 130 (`dom186`):
each reverses to the fingerprint immediately preceding it, apart from the differences its header declares, and
re-applies identically. Those runs left out `20261127090000` and `20261127110000` (#466), which do not apply to a
platform-only baseline because they cast `notifications.*` permissions that only `dom060` adds, and which touch neither
table.
A function privilege is not covered: PUBLIC holds EXECUTE on a new function by default, which no migration states, so
`dom144`'s revoke of EXECUTE from `public` and `anon` is still not put back (its `leaves` lines already declare both
functions as redefined).

A file that also alters something an earlier migration owns keeps its `leaves` lines and gets the block after
them for whatever those lines do not name. That is `dom064`, whose comment on `trz_write_paths` replaces
`dom063`'s. A grant or a comment on an object a `leaves` line already names is part of what that line declares.

**Not `leaves` lines, on purpose.** The rehearsal demands that every declared object show up altered in the
fingerprint, and the fingerprint cannot witness these: it holds table and column privileges, and no function,
sequence or type privilege and no comment. Probed 18 Oct 2026 on a scratch database, `dump_schema` printed
byte-identical output before and after `grant execute on function`, after `revoke execute`, after `comment on`
a function, a table and a column, and after taking those comments off, and one line more after a `grant select
on table`, so the probe could have seen a change. A declaration would therefore fail as `UNWITNESSED` for exactly
the files nothing else can check, or force the tolerance to widen. `lib/declared-tolerance.sh` is not touched,
and `generate-reverse.py --selftest` checks that no line of the block, in any combination of its paragraphs, has
the shape of a declaration the readers there look for.

**What the audit looked at.** All 62 per-file reverses that carried the sentence, statement by statement
(comments stripped, function bodies blanked, `DO` blocks read), each target set against what its own migration
creates. Of the 58 that still carried it after the first four were fixed: 94 `GRANT EXECUTE` statements, 4 on a
function the file does not create (`dom116`, `dom119`); 164 `COMMENT ON` statements, 4 on an object the file does
not create (`dom090`, `dom100`, and a function each in `dom116` and `dom119`); 83 table grants and 48 revokes, all on
objects the file creates. Found not to be a change:

- two grants on sequences (`dom008`, `dom081`): the sequences their own `bigserial` and identity columns bring,
  which go with their tables
- `drop trigger` and `drop policy` ahead of the `create` of the same object (nine files)
- `drop function if exists public.rpt_submission_status(text)` in `dom041`: no migration in the set creates it and none
  ever did in this repository's history, so it drops nothing in an environment built from the set (an environment
  that held the function from outside the set would lose it, and no reverse brings it back)
- twelve `DO` blocks: five create enum types, six only assert, and `dom071`'s calls its own backfill function
- rows, which the header's ROWS and backfill blocks declare, except the ones `dom071` writes by calling its own backfill
  function: no block names those, and they are data, which the sentence does not speak of

Six files (`dom000`, `dom011`, `dom033`, `dom060`, `dom074`, `dom107`) add enum labels to a type they do not drop.
Those were already declared in the header and the rehearsal already tolerates them, but the sentence above the
declaration said the schema comes back exactly, which their own labels contradict, so it now says they stay.
`dom187` (TRZ-072, 17 Nov) is a later seventh: its two `vendor_category` labels are declared the same way. The
other 48 keep the sentence, because nothing in them stays that the generator can see. That is a statement about the
shapes above and not a proof. `COMMENT ON`, `GRANT` and `REVOKE` are read as plain statements; a statement built as
a string is not seen; ownership is by name, so a grant on `f(text)` is read as the file's own when it creates
`f(uuid)`; and the 48 headers that keep the sentence state it without a qualifier, resting on this audit. What the
generator cannot read it says when it runs and leaves the header as it was: a kind it cannot attribute to the file or
to an earlier one (a schema, a domain, a materialized view, a quoted name with a capital or a space, `alter default
privileges`), an index the file does not create by name (or by a constraint of that name), a sequence named after the
file's own objects that no column of the file explains, and a statement in a shape it does not parse (no space before
`to`, `from` or `is`, or a comment text in dollar quotes).

What the walk reports for them depends on whether the baseline held the privilege and on whether the fingerprint
records it at all. **Known reds** of the files that revoke, measured 18 Oct 2026 on this Mac (PostgreSQL 15, no
pgsodium):

| File | `--from N --to N` | Not put back | The fingerprint records it | Baseline that never held the privilege | Baseline that held it |
|---|---|---|---|---|---|
| `dom128` | 98 | `SELECT` on `ai_provider_api_keys` | yes: a TABLE GRANTS line, and the COLUMN GRANTS lines it was masking | PASS, vacuously (this Mac as it builds the baseline) | **FAIL**, 8 differences (simulated) |
| `dom129` | 99 | `TRUNCATE` on 62 tables | yes: TABLE GRANTS | PASS, vacuously (this Mac as it builds the baseline) | **FAIL**, 124 differences (simulated) |
| `dom191` | 134 | `TRUNCATE`, `REFERENCES` and `TRIGGER` on five platform tables from `authenticated`; `REFERENCES` and `TRIGGER` on the 66 domestic tables from both roles | yes: TABLE GRANTS | not applicable for the platform tables: their own migrations grant the three in the baseline; PASS, vacuously, for the domestic tables | **FAIL**, 15 differences (measured 30 Nov 2026, this Mac, the walk run without `20261127090000` and `20261127110000`, which do not apply to a platform-only baseline) |
| `dom117` | 87 | `EXECUTE` revoked on three platform functions, granted to `service_role`, their comments | no: function privileges and comments are not in the fingerprint | not applicable: the platform grants it, so a baseline built from its migrations holds it | **PASS, and proves nothing** (this Mac's baseline holds it) |
| `dom118` | 88 | the same, one function | no | not applicable (same) | **PASS, and proves nothing** (same) |

The files whose change the fingerprint cannot see at all, with what the walk said for the reverse as generated and for
two reverses made to differ from it (one statement appended before `commit;` in a throwaway export of the file's own
reverse; nothing in the repository changes). Measured 18 Oct 2026 on this Mac:

| File | `--from N --to N` | Not put back | The fingerprint records it | Reverse as generated | Reverse that undoes it | Reverse that makes it worse |
|---|---|---|---|---|---|---|
| `dom116` | 86 | `EXECUTE` on `trz_mawb_ticket_is_open` to `service_role`, its comment | no | PASS | PASS (`revoke execute ... from service_role`) | PASS (`grant execute ... to anon`) |
| `dom119` | 89 | `EXECUTE` on three functions to `authenticated` and `service_role`, a comment | no | PASS | not run | not run |
| `dom090` | 62 | a comment on `master_shipments` | no | PASS | PASS (`dom006`'s comment put back) | not run |
| `dom100` | 70 | a comment on `customer_invoices.cancel_reason` | no | PASS | not run | not run |

How to read it.

- **The red is the file's own revoke and nothing else.** `dom128`'s 8 are the table-level SELECT it removed
  (`< authenticated|public.ai_provider_api_keys|SELECT`) and the seven column grants that SELECT had been
  hiding, because the fingerprint lists a column grant only where no table-level grant implies it.
  `dom129`'s 124 are `< anon|<table>|TRUNCATE` and `< authenticated|<table>|TRUNCATE` on exactly the 62
  tables it revokes (the script prints only the first twelve; a re-run that kept the whole list shows the
  other 112 have the same shape).
  `dom191`'s 15 are `< authenticated|public.<table>|TRUNCATE`, `REFERENCES` and `TRIGGER` on exactly its five
  platform tables (`customer_email_preferences`, `discrepancy_resolutions`, `invoice_comments`,
  `user_dashboard_widgets`, `user_preferences`); the domestic half adds none here, since this baseline holds neither
  privilege on a domestic table.
- **It appears wherever the baseline held the privilege.** For `dom128` that is the Engine: the platform
  migration completes there (it needs pgsodium), RLS is on, and the bridge grants `authenticated`
  table-level CRUD, which is what `dom128`'s header measured on 18 Oct 2026. For `dom129` it is any project
  whose default privileges hand TRUNCATE to `anon` and `authenticated`. This Mac as it builds the baseline
  holds neither, so there both walks PASS vacuously, which is the same limit as for steps 4b and 6b above.
- **A grant on a function or a comment is invisible to the walk, and the second table is the proof.** The verdict
  did not move when the reverse was made to undo the change, and did not move when it was made worse: `dom116` passed
  with a reverse that grants `EXECUTE` to `anon`, the direction a rollback must not be wrong in. So a PASS in that
  table is not evidence about the reverse, and the walk can still fail such a file for other reasons (a second apply
  that does not repeat the first, an undeclared difference, an unwitnessed `leaves` line).
- **It is not a defect of the reverse.** No reverse could be right, for the reasons in the first table. It is
  a reason to read the red, and to read a PASS for what it is not: a PASS for `dom117` or `dom118`, and for the
  four files below them, says only that the walk cannot see a function privilege or a comment, not that either
  was restored.
- **The Engine and the hosted project were not run.** The FAIL rows are a simulation, made in a throwaway
  export of the tree by changing only the export's `migrations/grants/GRANT-BRIDGE.sql`; nothing in the
  repository changes. For `dom128`, two ways gave the same 8 lines: a bare `grant select on table
  public.ai_provider_api_keys to authenticated;` appended, and the Engine's own path, `alter table
  public.ai_provider_api_keys enable row level security;` (and `public.ai_token_usage`) put before the
  bridge so that the unmodified bridge grants CRUD as it does there. For `dom129`: `alter default privileges
  in schema public grant truncate on tables to anon, authenticated;` appended. Then, from the export's
  `domestic/`, `bash scripts/apply-reverse-rehearsal.sh --from 98 --to 98` (or 99).

**Why these are known reds and not a declared tolerance.** The over-revoked class above is tolerable
because it has a remedy that is run and checked: step 6b re-runs `GRANT-BRIDGE.sql` on a copy and fails
unless the bridge puts back exactly what the reverse removed. These files have none. Re-running the bridge
after `dom128` grants nothing (measured on a scratch table: "granted CRUD on 0 table(s)"), because the
bridge skips a table that holds column-level SELECT by design, and the bridge never grants TRUNCATE. A
declaration without a remedy would turn a real rollback gap into a green by changing what the per-file
gate accepts. That is the founder's decision, with the evidence above, and until it is made the reds stay
visible and named here. The same holds for a reverse that would take a function grant back or put a comment
back: either is writable, at the price of revoking a privilege the role may have held (the way 2d already
over-revokes a table privilege) or of replaying the comment chain, and neither could be checked by the walk
until the fingerprint learns function privileges and comments, which would move every fingerprint taken
before it.

Three checks need no database and run in seconds. None is run by `cleanroom-verify.sh`:

```bash
bash scripts/lib/declared-residue.test.sh      # the object-level comparison, on crafted fingerprints
bash scripts/lib/declared-tolerance.test.sh    # the wiring: header reader, RLS rule, the reverse's conduct, over-revoked privileges, self-test mutations
python3 scripts/generate-reverse.py --selftest # the REVOKE, GRANT and COMMENT ON readers that decide what a per-file header says the reverse does NOT put back, that header's wording rules, and that every generated file in the repository is what the generator writes (--no-freshness skips that last part); writes nothing
```

## What happens to the database afterwards

The run builds `trizel_cleanroom_<YYYYMMDDHHMMSS>` and, by default, **keeps it when a human is
watching and removes it otherwise.** "Watching" means a terminal on stdin or stdout, so piping to
`tee` or redirecting to a file still counts; a run under `nohup`, systemd or CI does not.

| How it runs | Database afterwards |
|---|---|
| You, in a terminal | kept · the path is echoed, and the name is left in `/tmp/cleanroom_db` |
| `engine-nerve-builder-trizel`, the PR gate, cron | removed |
| `CLEANROOM_KEEP_DB=1` | kept, whatever the caller |
| `CLEANROOM_KEEP_DB=0` | removed, whatever the caller |

Any other value of `CLEANROOM_KEEP_DB` is refused before the database is created, rather than
guessed at: the two sides of the flag are "keep the evidence" and "destroy it".

This was unconditional leave-behind until 31 Aug 2026. It is the right default for one human
debugging one run, and it was wrong for the builder, which runs this gate on every milestone and
removed nothing — **173 abandoned databases, about 6.9 GB, had collected in `trizel-pg`.** If you
are debugging under `nohup`, pass `CLEANROOM_KEEP_DB=1` or you will lose the database you wanted.

The name gained its date stamp in the same change. It was `trizel_cleanroom_$(date +%H%M%S)`, time
only, so two runs starting at the same second on different days collided and the second died at
`createdb`. It stays digits-only on purpose: NOTOXIC-Universe's `pr-gate-runner-trizel.ts` only
removes a database matching `/^trizel_cleanroom_\d+$/`, and a separator would make that guard
refuse the databases it exists to clean up.
