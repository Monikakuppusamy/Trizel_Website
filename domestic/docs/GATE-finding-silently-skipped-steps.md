# Gate finding · the clean room could not run a third of its steps and said so only by accident

**9 Oct 2026 · opened by the last section of
[SEC-finding-env-tolerated-security-gap.md](SEC-finding-env-tolerated-security-gap.md), which
recorded that steps 7 to 8o had not run and flagged it as "the same shape of defect as this
finding" · closed by this change**

## The short version

`domestic/scripts/cleanroom-verify.sh` had no preconditions. Twenty of its steps are vitest or the
demo API, and in a checkout without `node_modules` every one of them printed its header, produced
no output at all, and the run carried on. Nothing named them, nothing counted them, and the verdict
had two words available to it, PASS and FAIL, neither of which can say "the steps that ran, passed".

A fresh `git worktree` has no `node_modules`, and working in a dedicated worktree is what the house
rules require, so this is the normal condition for a new lane rather than an exotic one.

## What was measured, and on what

Three runs on this host, `domestic/phase-1a` at `0108cf0`, against the local Postgres.

**The unmodified script, in a worktree with no `node_modules`.** Steps 1 to 6b ran properly: 569 of
574 migrations applied (493 platform, 76 of 76 domestic), the five pinned env-tolerated failures and
nothing else, the apply-order assertion green, the grant bridge granting CRUD on 69 tables, step 4b
clean, 32 of 32 domestic pgTAP suites and 15 of 26 platform suites with 11 known red: 47 of 58, 1474
assertions. Then **eighteen consecutive steps printed a header and not one further line**, and step
5b printed its header, its trailing count, and nothing in between.

**The exit code was 1, not 0.** The headline in the brief for this work said 0, and on this host
today it does not reproduce. That correction makes the defect worse rather than better, and the
reason is the next section.

## Why a FAIL here was not a verdict

Nothing in the script decided to fail. The run reached FAIL because `npx vitest` happened to exit
non-zero, and that exit status is not a property of this repository.

1. **The binary came from outside the tree.** `npx vitest` with no local install resolves vitest
   from npm's `_npx` cache, downloading it when the network allows. It ran **4.1.11**, against the
   `^2.1.8` that `domestic/package.json` pins. Measured both ways on 9 Oct: with nothing cached the
   first invocation fetched 4.1.11 from the registry; with 4.1.11 cached it started, failed to load
   `vitest.config.ts` (`Cannot find package 'vitest' imported from .../vitest.config.ts`) and exited
   1. A gate whose verdict is decided by a cache in `~/.npm` and the state of the network is the
   defect rule 12 exists to forbid, one level up: a verification script may only read inputs that
   are in the repository.
2. **One of the two guards could never fire, and the other was a duplicate.** Step 7 piped vitest
   into `grep | sed`, so its `|| fail=1` tested **sed's** exit status. A pipeline reports its last
   command's status and `sed` always succeeds, so that guard was dead. The step was survivable only
   because it then ran the same two suites a **second** time with the output discarded, purely to
   recover an honest status: it paid for every assertion twice to work around a pipeline. Anyone
   deleting that duplicate as the redundancy it looks like would have made step 7 pass in silence.
3. **The surviving signal was unreadable.** Eighteen headers with nothing under them, and not one
   line anywhere saying `node_modules`. The diagnosis sat in `/tmp/*_suite_cleanroom_*.txt`, which
   nothing in the output points at.

So the gate was one deleted line, one npm cache state, or one `passWithNoTests` away from printing
PASS over a run that tested a third of nothing. That is the finding. "It happened to exit 1" is not
a control.

## Step 4 is the one that genuinely could not fail

The same pipeline mistake as step 7, with no second run behind it:

```bash
psql -q -d "$DB" -f migrations/grants/GRANT-BRIDGE.sql 2>&1 | grep -i "GRANT BRIDGE" | sed 's/^/  /'
```

Measured, not reasoned: point that line at a database that does not exist and **the pipeline still
returns 0** and prints nothing. The grant bridge supplies table grants to `authenticated` on 69
tables and the script never looked at whether it had run. The one downstream check that reads its
work, step 4b's `MISSING_GRANT`, was reported by the audit and **asserted by nothing**.

## The other silent no-ops, all of them found by reading the script against this one

| Where | What could fail unseen | Now |
|---|---|---|
| step 4, grant bridge | pipeline status is `sed`'s; a bridge that aborted printed nothing and passed | psql's own status under `ON_ERROR_STOP`, **and** its `GRANT BRIDGE` notice asserted present |
| step 4b, `MISSING_GRANT` | reported by the audit, pinned by nothing | pinned as a ceiling at its measured value |
| step 4b, a check that stops being reported | printed `? <check> not reported by the audit` and continued | fails: a pinned check the audit no longer emits is coverage that has gone away |
| `alter database ... set search_path` | no `ON_ERROR_STOP`, no status test, and the script's own header records that the first clean-room failure was this statement not applying | checked, and fatal |
| step 5, the blanket function grant | status and output both discarded, and by the note's own measurement 27 of 28 domestic suites fail without it | checked; a failure here is named here instead of surfacing forty suites later as `permission denied for function has_role_on_account` |
| step 5, `basejump-supabase_test_helpers` | created in a line that verified only `pgtap` | presence asserted |
| step 8, demo API readiness | the loop waited 30s for `/version` and never asked whether it answered | reported; if it never came up the HTTP suites are skipped by name instead of failing twelve times over for one cause |
| the final `kill "$DEMO_PID"` | unguarded under `set -u` | guarded, because in degraded mode the API is never launched and an unbound variable there loses the verdict **after** every step has finished |
| step 5b, suite discovery | the regex could not match a dotted basename, so 20 integration suites were swept in and silently skipped themselves while the step reported all 31 | the dot is added; the set is the 11 genuinely ungated pure suites. Its own section below |

## Step 5b was running twenty suites that skipped themselves, and claiming all thirty-one

The largest of the lot, and it was found by running the fix rather than by reading the script.

Step 5b discovers the pure unit suites nobody else names, by DIFFERENCE: everything in
`packages/*/tests/*.test.ts` minus every path named elsewhere in this script. The second list was
built with

```
grep -oE 'packages/[a-z0-9-]+/tests/[A-Za-z0-9]+\.test\.ts'
```

and that character class **has no dot**, so it cannot match `cusCustomers.integration.test.ts`. Every
integration suite therefore fell through the "named elsewhere" filter into the "nobody gates this"
bucket. Step 5b has been running **31** files while reporting them as pure ones, of which 11 execute
and **20 skip themselves** for want of `TRIZEL_TEST_DB`, which this step deliberately does not set.
Measured, from this host's own step 5b logs: `Test Files 11 passed | 20 skipped (31)`, identically at
15:00, 18:36, 18:41 and 19:36 on 9 Oct. The step's printed count overstated its work threefold, and
a step reporting twenty suites it did not run is this finding in miniature.

It was latent rather than harmless, and the first version of this fix proved it: `run_suite` set
`TRIZEL_TEST_DB` for every caller, step 5b's twenty integration suites consequently tried to open the
database **before step 8's seed**, and ten of them failed. One environment variable was the whole
distance between "silently skips twenty suites" and "fails ten". Both halves are closed: the regex
gains its dot, so step 5b runs the 11 genuinely ungated pure suites it has always meant; and
`TRIZEL_TEST_DB` is set by `run_suite_db` rather than by `run_suite`, so the "no database" in step
5b's own header is a property of the code and not of an omission.

## `MISSING_GRANT`, where the obvious fix was wrong

`MISSING_GRANT` deserves its own line, because the obvious fix for it was wrong and the gate caught
it. Pinning it the way the other three ceilings are pinned printed `? MISSING_GRANT not reported by
the audit` and sailed on: check e is a **separate statement** in `rls-coverage-audit.sql`, after the
big CTE query, and the summary union covers only the four checks inside that query, so it has no
`SUMMARY` row to read. The gate was running a detector and was structurally unable to see its
answer. That is this finding's own defect, reappearing inside the fix for it, and it was found by
running the thing rather than by reading it.

## Decision: refuse by default, and a degraded mode that cannot reach PASS

1. **A `step 0` that checks preconditions once, before `createdb`**, so a refusal leaks no database.
   Commands, the seven repository files later steps read, and the node toolchain. The toolchain test
   is that the pinned binary **runs and reports a version**, not that a directory exists: a stale or
   half-written `node_modules` has the directory and still cannot load a config, which is exactly
   how 9 Oct looked from the inside.
2. **The default is refusal**, with the fix printed in full: `npm ci`, from `domestic/`. npm and not
   pnpm, and the distinction is real: `domestic/` is its own package with its own
   `package-lock.json` and is **not** a member of the root pnpm workspace, which covers `apps/*`,
   `packages/**` and `tooling/*`. The root is `pnpm install`, for the other half of the repository.
3. **`CLEANROOM_ALLOW_SKIP=1` is the one honest partial run** (a human iterating on steps 1 to 6b).
   It names and counts every skipped step and ends `CLEAN-ROOM VERDICT: INCOMPLETE`, exit **2**,
   distinct from both PASS (0) and FAIL (1) so that no caller can read it as either.
4. **vitest and tsx are addressed inside `node_modules`**, never through `npx`, so the version that
   runs is the version this package pins and no cache or network can change the answer.
5. **Every suite step asserts vitest printed a `Tests` summary.** Absence of error is not evidence
   of work. A run with no summary line ran no tests whatever it exited with, and that is the check
   that makes the verdict independent of one external tool's exit code. It is the rule step 6
   already states in its own words: a count of passing assertions is not a pass.
6. **A skip census, and a verdict with three outcomes.** PASS says, in as many words, that every
   step ran and nothing was skipped.

Nothing is stubbed and no suite is quarantined. This is the same shape of answer the migration half
of the defect took: name what was skipped, pin what is expected, fail when the set changes.

## What the verification runs covered

Five runs on this host, in this order, each one measured rather than inferred.

**1 · refusal.** In the worktree with `node_modules` moved aside: step 0 names the three missing
pieces, prints `npm ci` and the npm-not-pnpm reason, and exits **1**. It exits before `createdb`, so
no database is created and none leaks. Confirmed against `pg_database`.

**2 · degraded, full.** Same worktree, `CLEANROOM_ALLOW_SKIP=1`. Steps 1 to 6b ran exactly as the
unmodified script ran them, then every suite step printed `⊘ SKIPPED (no node toolchain ...)`, and
the run ended:

```
── steps that DID NOT RUN (20)
  ⊘ step 5b (pure unit suites) · no node toolchain in .../domestic; see step 0
  ⊘ step 7 (service integration) · ...
  ... all twenty, by name ...

CLEAN-ROOM VERDICT: INCOMPLETE · the steps that ran, passed. 20 did not run.
```

exit status **2**. The demo API is not launched at all in this mode, so the one cause is reported
once instead of becoming twelve refused-connection failures.

**3 · green, and it caught the regression this fix introduced.** With `npm ci` done, the first green
attempt came back FAIL with ten integration suites failing inside step 5b. The cause was mine:
`run_suite` set `TRIZEL_TEST_DB` for every caller, which woke the twenty suites step 5b had been
silently skipping and ran them before the seed. Worth recording as such, because the gate's new
`Tests`-summary assertion is what made a step that had always "passed" legible enough to debug.

**4 · green, after the split into `run_suite` and `run_suite_db`:**

```
── step 0 · preconditions
  ✓ commands and repository inputs present
  ✓ node toolchain: vitest/2.1.9 darwin-arm64 node-v25.9.0, tsx v4.23.12
```

the pinned 2.1.9 rather than the 4.1.11 `npx` was reaching for. Then 569 of 574 migrations applied
(493 platform, 76 of 76 domestic), zero unexpected failures, the env-tolerated set still exactly the
five pinned files, 498 platform files then 76 domestic with no interleaving, the grant bridge
granting CRUD on 69 tables with its notice asserted, step 4b green on all five checks
(`MISSING_POLICY` 83, `POLICY_PATTERN_MISMATCH` 249, `MISSING_ACCOUNT_ID_INDEX` 12, `MISSING_GRANT`
1, `RLS_DISABLED` 0), pgTAP at 47 of 58 suites with 1474 assertions and the same 11 known red, the
demo API answering `/version` in 2s, step 5b down to its **11** real suites at 281 tests, and 827
vitest tests passed across all twenty suite steps. Verdict:

```
CLEAN-ROOM VERDICT: PASS · the whole stack reproduces green from an empty database,
  and every step ran: nothing was skipped.
```

exit status **0**. No pgTAP suite moved red-to-green or green-to-red, which the gate checks itself:
`PLAT_KNOWN_RED` fails the run if a quarantined suite starts passing, and it did not fire.

**5 · green again, on the tree that is being committed.** One more thing changed after run 4 and it
is worth saying why. Having `MISSING_GRANT` print its table name was right; having every check print
its names was not. The first version printed 344 table rows under the three inherited ceilings and
buried the verdict, which is the readability failure this finding is about, arriving from the other
direction. Naming is now scoped by the **ceiling**, not the count: a ceiling of 5 or fewer
enumerates, because that is exactly when a reader can hold the expected set in their head and spot a
new member; the inherited ceilings in the dozens and hundreds stay bare counts and point at
`scripts/rls-coverage-audit.sql`. A breach always enumerates, de-duplicated, because that is the one
moment a human has to read the list. Measured on this run: `MISSING_GRANT 1 (ceiling 1)` followed by
`· ai_provider_api_keys`, which is the table `dom106` deliberately made readable column by column.
Verdict PASS, exit 0, twenty suite steps, nothing skipped.

The step 4b ceiling branch was additionally exercised on its own, with a synthetic audit result, in
three directions: a large ceiling stays a bare count, a small pin names its table, a breach
enumerates distinct tables and fails, and a pinned check the audit no longer reports fails as lost
coverage.

## Re-verified after merging the base branch

Runs 1 to 5 above were measured on `0108cf0`. While this change was in review, `#39` and `#41`
merged, and `#41` touched **this same script**: it added `step 3b`, the reverse-coverage check, and
rewrote `step 6b`'s `schema-conditions` register entry. Git reported the merge as clean, and a clean
merge of two changes to one file is not a tested tree. Three numbers moved, so all three modes were
run again on the merged result rather than carried over:

| | `0108cf0` | merged with `#39`, `#41` |
|---|---|---|
| domestic pgTAP assertions | 1331 | **1332** (`#41`'s MOD-13) |
| pgTAP altogether | 1474 | **1475** |
| steps before step 4 | 3 | **4** (`step 3b`) |

Everything else is unchanged: 569 of 574 migrations applied, the five pinned env-tolerated files, 47
of 58 suites with the same 11 known red, `MISSING_GRANT` 1 on `ai_provider_api_keys`, step 5b at its
11 suites and 281 tests, 827 vitest tests across all twenty suite steps. Refusal **exit 1** with no
database created, degraded **exit 2** with all 20 steps named, green **exit 0**. `step 3b` reports
`76 domestic migrations, 76 per-file reverses, REVERSE.sql current at 76` in both the green and the
degraded run, since it reads the filesystem and needs no toolchain.

`step 3b` was also checked against this finding's own defect class and is clean: it counts both
directions from disk, compares for equality rather than against a floor, and sets `fail=1` on every
branch. Its two new inputs, `migrations/reverse/REVERSE.sql` and `migrations/reverse/per-file/`, are
now named in `step 0`: a missing `REVERSE.sql` would otherwise have been reported as "the header
format moved and this check went blind", which is the right message for the wrong cause.

## Standing rule this produces

**A gate may not report a verdict about steps it did not run, and absence of error is not evidence
of work.** Check the preconditions once, up front, and refuse. Where a partial run is legitimate,
give it its own verdict and its own exit status, and name every step it skipped. And assert that
each step produced the output that proves it did something: a count, a summary line, a notice. The
exit status of a tool resolved from outside the repository is not a control, and a pipeline's exit
status is its last command's.
