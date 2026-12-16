# Promoting the domestic module · develop, then qa, then main

Founder decision, 23 August 2026: **develop first, then qa, then main.**

This document is the runbook for that order.

**Update, 13 November 2026 (TRZ-249). Read this first; parts of what follows are history.**

- The remote is `github.com/svaanglobaltech/trizel-ai`. `main`, `qa` and `develop` still do not exist on it.
- **Neither deploy workflow runs on a push.** Both have been dispatch-only since 14 Oct (TRZ-093), so section 1's
  "fires on any push" and section 2's first-push hazard describe the state before that.
- **Both refuse any target that is not Svaan's own** before anything is built or applied:
  `apps/web/scripts/check-deploy-target.mjs` checks the repository, that the dispatched branch is the chosen
  environment's branch, that the Vercel team is Svaan's and not `malvin-scm`, and that the Supabase project is in
  the Svaan organisation and in Mumbai (`ap-south-1`, OQ-088). The environment is the one chosen at dispatch, never
  one inferred from the branch.
- The domestic set is 105 migrations, not 44.
- **Standing up develop, step by step, with every account, variable and secret name:
  `develop-provisioning-checklist.md`.** Section 4's develop steps below now point there.

**Update, 23 August 2026:** the repository now has a git remote · `origin` →
`github.com/sairamamurthy5/trizel-ai` (private). Only `domestic/phase-1a` has been pushed to it.
`main`, `qa` and `develop` do not exist on the remote, and zero GitHub Environments are configured
(verified live via `gh api repos/.../environments`), so the three Supabase secrets are not set for
any of them either. Nothing below has actually happened yet · the runbook is still the plan, not a
record, and the irreversible-looking moment is still ahead: not the remote existing, but the first
push of `main`, `qa` or `develop` to it. See the table below, corrected for what "protection"
actually means now.

---

## 1 · What is armed

`.github/workflows/supabase-deploy.yml` fires on any push to `main`, `qa` or `develop` that
touches `apps/web/supabase/migrations/**`, and runs `supabase db push`. The 44 domestic
migrations now live in that directory, so **the first push of this branch to any of those three
names applies 44 migrations to a real Supabase project.**

The git remote used to be the first row here; it no longer does anything, which is the whole
point of this update. Two things actually stand between the repository and that today, and only
one of them is a decision:

| | State | Is it protection? |
|---|---|---|
| git remote | exists · `origin` → `github.com/sairamamurthy5/trizel-ai` (private) | No, not anymore |
| `main`/`qa`/`develop` pushed to that remote | not pushed · only `domestic/phase-1a` is there | Yes · the workflow triggers on those three branch names only |
| `SUPABASE_PROJECT_ID`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | not set for any environment (verified 23 Aug: zero GitHub Environments exist) | Yes · `supabase link` fails and nothing is applied |

A separate change on 23 August made `deploy.yml` (the **app** deploy) depend on a typecheck
job, so a type error now blocks that one. `supabase-deploy.yml` is a different workflow and its
`migrations` job depends only on `changes`, which detects paths. **Nothing type-checks, tests or
reviews a migration before it is pushed to a database.** The rehearsal is the only gate that
exists, and it is one you run, not one CI runs for you.

The workflow resolves those secrets per **GitHub Environment** (`develop`, `qa`, `Production`),
so each branch targets a different Supabase project. Creating the `develop` environment and its
three secrets is what actually arms the pipeline. Do that deliberately, not as a side effect of
setting up a remote.

## 2 · The first push is a special case

The `changes` job passes `base: ${{ github.event.before }}` to `dorny/paths-filter`. The comment
above it records a real postmortem from the platform's own history: without that argument the
filter compared against the default branch, produced an empty diff on every promotion merge, and
left qa and production days behind their deployed code · PRs #290 to #293, four migrations
applied by hand afterwards.

On the **first** push to a branch that did not previously exist, `github.event.before` is the
null SHA. What paths-filter does with that is not something this repository can tell you, and it
has not been observed. Both outcomes are bad in different ways: it skips, and the database
silently stays empty while the app deploys against it; or it matches everything, and 44
migrations land on a push nobody was treating as a deployment.

**So do not let the first application happen by push.** Use `workflow_dispatch` with the
environment picker, watch it, and confirm the result. After that first deliberate run, the
push-triggered path is diffing a real range and behaves as designed.

## 3 · The rollback, and its honest limit

Run the rehearsal before each promotion:

```bash
bash scripts/apply-reverse-rehearsal.sh
```

It builds a database shaped like the target (platform migrations only), fingerprints it, applies
the 44, reverses them with `migrations/reverse/REVERSE.sql`, fingerprints again, demands the two
match, and then re-applies · because a reverse that leaves the database un-re-appliable is a
hole, not a rollback.

`REVERSE.sql` is generated from the migrations themselves (`scripts/generate-reverse.py`), so a
migration added next week appears in the down path without anyone remembering to add it. The
generator is not trusted: the rehearsal's schema diff is what proves it complete.

**What it cannot give back.** Postgres has no `DROP VALUE`. The domestic set adds **20 labels to
three enum types the platform already owned** · 17 to `app_permissions`, 1 to `notification_channel`
and 2 to `transport_mode` · and those labels stay. They are inert once nothing references them, an unused label costs nothing
and breaks nothing. They are one of three differences the rehearsal tolerates. The other two are
row level security the domestic set switched on for a platform table, which is left on and never
turned off, and table privileges the reverse removes even where the baseline already held them,
which are declared one by one and proved restorable by re-running the grant bridge (see
`CLEANROOM.md`, The reverse rehearsal). Each is listed in the header of `REVERSE.sql`, which is
where the rehearsal reads them from.

That limit is exactly why the order matters:

- **develop** · `REVERSE.sql` is the rollback. The residual enum labels are acceptable, and the
  rows are not real.
- **qa and main** · take a snapshot immediately before the push and treat `REVERSE.sql` as the
  fast path, not the guarantee. It gives back the schema. It does not give back the rows.

## 4 · The order, step by step

**develop** · follow `develop-provisioning-checklist.md`, section 5. In short:

1. Protect `develop`, `qa` and `main` with a ruleset before anything else (checklist A9). Then create the
   `develop` GitHub Environment by hand with its branch rule (A5), set its variables and its secrets (checklist
   section 2), and dry-run the deploy guard against them.
2. Run the rehearsal locally · it must say `REHEARSAL VERDICT: PASS`.
3. Push the branch. Nothing deploys on a push.
4. Trigger `supabase-deploy.yml` by `workflow_dispatch`, environment `develop`. Watch the guard, then the migrations.
5. Confirm the domestic tables exist in the develop project, then run the app against it.

**qa**

6. Snapshot the qa database first.
7. Promote develop to qa. The push-triggered path is now diffing a real range.
8. Confirm, and keep the snapshot until Broekman's UAT on that environment is signed off.

**main**

9. Snapshot production first, and keep it.
10. Promote qa to main only after the UAT that qa exists for has passed.

## 5 · Before any of this is real

The rehearsal proves the migrations reverse. It does not prove they are right for a database
with real rows in it, because there is no such database yet. Two things are still owed and
neither is engineering:

- a Supabase project · five tasks chain behind it
- Broekman's real GSTIN, PAN and CIN, which the demo currently assumes (see
  `docs/14-demo-assumptions.md`, ASM-01 onward, each with its named swap point)
