# Infrastructure & DevOps

How Trizel is deployed and operated: environments, the branch→deploy flow, CI/CD, scheduled jobs,
integrations, feature flags, backups, and local setup.

**Last reviewed:** 2026-11-30 (TRZ-314: cron routes fail closed without CRON_SECRET, and process-incoming-emails checks its caller, section 4; before that 2026-11-30 TRZ-533: a build on Vercel or in CI fails when a setting the tracked `.env.production` would fill is missing, and the push path carries no seed or demo migration beyond eleven named ones, section 5; before that 2026-11-30 TRZ-360: the proxy's webhook list is exact and admits `/api/invoices/trigger-validation`, and how `SUPABASE_DB_WEBHOOK_SECRET` is rotated; before that 2026-11-26 TRZ-311 review: production `trizel-prod` has point-in-time recovery, 7 days, section 7; before that 2026-11-24 TRZ-311: section 1 points to the environments runbook `docs/runbooks/environments.md`; TRZ-086: the domestic API reports errors to Sentry when SENTRY_DSN is set, section 5; before that 2026-11-19 TRZ-335 review: a production desk build fails without its Supabase values or with a secret key, and writes `_headers` and `security-headers.json` for its host, §5; 2026-11-15 TRZ-335: the operations desk's build variables and the security headers its host must serve, §5; 2026-11-13 TRZ-249: both deploy workflows run the deploy guard `check-deploy-target.mjs` and take the environment chosen at dispatch; the develop provisioning checklist; TRZ-334: the domestic backend API's token and demo sign-in variables, §5; before that 2026-11-03 TRZ-100: `/api/invoices/trigger-validation` shares `SUPABASE_DB_WEBHOOK_SECRET` and refuses to run without it; TRZ-316: Supabase Auth settings per environment, the invite-only sign-up hook)

> **There is no application Docker.** The app runs serverless on **Vercel**; the database/auth/storage
> run on **Supabase**. (Docker appears only as Supabase's *local-dev* containers and an unused
> WordPress CMS compose file.)

---

## 1. Environments

> **The environments runbook is [`docs/runbooks/environments.md`](../runbooks/environments.md)** (TRZ-311): the
> Svaan projects per environment, who holds each key, the promotion steps and recovery. This section keeps the
> deployment detail.

The table below is the client's original stack, whose branch-bound domains this section was written for. The Svaan
environments (Dev, staging and production in Mumbai) run as preview and production deployments of the Svaan Vercel
team, and which domains they get is open (`domestic/docs/develop-provisioning-checklist.md` A6); see the runbook.

Three environments, each a branch bound to a Vercel domain and a separate Supabase project:

| Env | Branch | Domain | Purpose |
|-----|--------|--------|---------|
| **Dev** | `develop` | `dev.trizel.ai` | Integration of merged feature work |
| **QA** | `qa` | `qa.trizel.ai` | Pre-production validation |
| **Production** | `main` | `trizel.ai` / `www.trizel.ai` | Live |

Vercel assigns these branch-bound domains automatically (no `vercel alias` step).

### Supabase Auth settings (per environment)

Sign-up is by invitation only (TRZ-316). Two Auth settings carry that, and both live in the Supabase dashboard of
each project, not in the repository, so they are recorded here. Local development takes them from
`apps/web/supabase/config.toml`.

| Setting (dashboard path) | Required value | Why |
|---|---|---|
| Authentication → Sign In / Providers → **Allow new users to sign up** | **On** | Partner and vendor invitees create their account through the public sign-up. Turning this off breaks both invitations. |
| Authentication → Hooks → **Before User Created** | **Enabled**, type *Postgres*, schema `public`, function `trz_before_user_created` | Refuses any new user whose address has no open invitation. This is the setting that makes sign-up invite-only. |

**Order matters.** Apply migrations `dom137` and `dom138` before enabling the hook: while the hook points at a function that
does not exist, Auth refuses every new user, invited or not. To roll back, disable the hook first, then run
the reverse. The super-admin "create user" action uses the admin `createUser` call, which the hook may not
run for (not proven against a live Auth). The repo does not depend on it: the action, and the e2e
`bootstrapUser`, record an invitation for the address first (`allowSignUpFor` in
`packages/supabase/src/sign-up-allowance.ts`), so it works whether or not the hook fires.

**Check after enabling it:** open `/auth/sign-up` with no invitation link (expect the "invitation only"
notice), then try to sign up through the Auth API with an address that has no invitation (expect 403
"Sign-up is by invitation only"). Then send a team invitation and complete it as the invitee.

| Environment | Hook enabled | Recorded by / date |
|---|---|---|
| Local | Yes (`config.toml`) | TRZ-316, 2026-11-02 |
| Dev (`develop`) | **Not yet**: enable after `dom137` and `dom138` are deployed | |
| QA (`qa`) | **Not yet** | |
| Production (`main`) | **Not yet** | |

---

## 2. Branch & promotion flow

```
 feature/*  ──PR──▶  develop  ──PR──▶  qa  ──PR──▶  main
   (dev work)      (dev.trizel)   (qa.trizel)   (prod)
```

Enforced by the **`branch-guard.yml`** workflow:
- PRs targeting `qa` **must** come from `develop`.
- PRs targeting `main` **must** come from `qa`.

So changes always flow `feature → develop → qa → main`. Never merge a feature branch straight to
`qa`/`main`.

---

## 3. CI/CD (GitHub Actions — `.github/workflows/`)

| Workflow | Trigger | What it does |
|----------|---------|--------------|
| **`deploy.yml`** | manual dispatch only (no push trigger since 14 Oct 2026, TRZ-093) | **Type gate, then deploy. A dispatch starts the workflow, and its `guard` job stops it.** Every action it uses is allowed (measured 3 Nov 2026, see the box below), so it is not blocked at startup. The `guard` job runs `apps/web/scripts/check-deploy-target.mjs` (TRZ-249) on the dispatched environment and refuses unless the run is in `svaanglobaltech/trizel-ai`, `GITHUB_REF` is the environment's branch (a tag of the same name is refused), the team `VERCEL_ORG_ID` resolves to through the Vercel API has the id in the GitHub variable `SVAAN_VERCEL_TEAM_ID`, and `VERCEL_SCOPE` (a GitHub variable, no longer a value in the file) is set, is not `malvin-scm` and equals that team's slug; anything it cannot establish refuses, and in Actions it ignores `GUARD_FACTS`. With no variables or secrets set, as today, it refuses. The environment's deployment-branch rule is what stops a branch whose copy of the workflow drops the guard (`domestic/docs/develop-provisioning-checklist.md`, A5), and it holds only while the environment's branch is itself protected by a ruleset (A9), because the guard lives in the branch it guards. There is no required reviewer on the environment: GitHub does not offer one for a private repository on the Team plan. `typecheck` and `deploy` both `needs:` it, so nothing behind the guard runs. The environment is the one chosen at dispatch, not one inferred from the branch. If the guard were lifted, the `typecheck` job would run `apps/web/scripts/check-no-debug-routes.mjs` (TRZ-315), then `pnpm --filter web typecheck` (`tsc --noEmit`, `NODE_OPTIONS=--max-old-space-size=4096`), and `deploy` would follow. So the debug-route step in this file gates nothing today; the check built to run on pull requests is `no-debug-routes.yml`, which has not run yet. Deploys to Vercel via a **service-account `VERCEL_TOKEN`**. **Build runs on Vercel's infra** (not `--prebuilt`) so `NEXT_PUBLIC_*` vars are inlined into the client bundle. |
| **`supabase-deploy.yml`** | manual dispatch only (no push trigger since 14 Oct 2026, TRZ-093) | Deploys DB migrations + edge functions to the chosen environment's Supabase project. A `guard` job runs `check-deploy-target.mjs` first (TRZ-249): the project must belong to the Svaan organisation (`SVAAN_SUPABASE_ORG_ID`) and run in Mumbai (`ap-south-1`), asked of the Supabase Management API, and the branch must be the environment's; `migrations` and `edge-functions` both `needs:` it. Every variable and secret it reads is in `domestic/docs/develop-provisioning-checklist.md`. |
| **`workflow.yml`** | push/PR to `main`/`develop`/`qa`/`domestic/**` | Secret scan (`scripts/scan-secrets.sh --self-test`, then a full-tree scan), security audit (`pnpm audit`), TypeScript typecheck (with secrets injected), lint/format. **Disabled manually in GitHub** (`gh workflow list --all` shows `disabled_manually`, measured 3 Nov 2026), so none of it runs on any push or pull request. The no-debug-routes step (TRZ-315) in its TypeScript job therefore runs nowhere from here; the check built to run on pull requests is `no-debug-routes.yml`, which has not run yet. **Advisory for deploys** even when enabled - being a separate workflow it cannot block `deploy.yml`. |
| **`evidence-counts.yml`** | **every PR, any base**, plus push to `main`/`develop`/`qa`/`domestic/**`, manual | Runs `domestic/scripts/check-evidence-assertion-counts.sh --selftest` (24 synthetic cases, 12 of them RED) and then the real check: every assertion count an evidence README states must be the `select plan(N)` of the suite it names. **Deliberately unfiltered by branch.** Every other PR workflow here is scoped to `main`/`develop`/`qa`, so a job added to `workflow.yml` would not run on a `domestic/*` PR at all - which is how this detector came to sit in the repository from 24 Aug being run by nothing (`domestic/docs/CLEANROOM.md`, "Itself, a fourth time"). No `paths` filter either: the two halves of the comparison live in different trees, and a filtered job that does not run is a required check that never arrives. Uses **no `uses:` step**, a choice made when the repository was `local_only` and kept because it needs no action allow-list and no SHA pinning. Runs on every pull request today (last runs `success`, measured 3 Nov 2026). **Not a required check**: see the box below. |
| **`no-debug-routes.yml`** | **every PR, any base**, plus push to `main`/`develop`/`qa`/`domestic/**`, manual | One step: `node apps/web/scripts/check-no-debug-routes.mjs --self-test` (rejects every known spelling of a debug or test route, accepts the legitimate look-alikes, finds a route, a symlink and a Pages Router directory planted in a scratch tree), then the check itself over `apps/web/app`. Fails when a routable segment is named for debugging, testing, seeding or sample data (joined words, digits, camelCase, separators, dots and percent-escapes included), has a non-ASCII or ASCII control character or a malformed percent-escape, is a symlink, is a `preview`/`previews` folder anywhere outside the one allow-listed feature (`api/admin/documents/[id]/preview`), or when `apps/web/pages`, `apps/web/src/pages` or `apps/web/src/app` exists (TRZ-315). Built like `evidence-counts.yml`: **no `uses:`, no branch filter, no `paths` filter**, Node built-ins only, no install. **A red status does not block a merge today**, because `domestic/phase-1a` has no branch protection (see the box below); making it required is the owner's decision (TRZ-168). It does not scan static files under `apps/web/public/`. The same check also runs in front of every `next build` (`apps/web/package.json`), which Vercel's own build command may bypass. This workflow had not yet run on GitHub when this was written: it is built the same way as `evidence-counts.yml`, which runs on every pull request, and its first run is recorded after it lands. GitHub does not run `pull_request` workflows on a pull request that has merge conflicts. |
| **`branch-guard.yml`** | PR to `qa`/`main` | Enforces the promotion flow (§2). **Deliberately NOT widened to `domestic/**`**: its rules only describe the `develop→qa→main` chain, so on any other base it would pass vacuously. Carries no `uses:`, as do `evidence-counts.yml` and `no-debug-routes.yml`. It is in the default branch's tree but is not listed by `gh workflow list --all` (measured 3 Nov 2026), and its only trigger, a PR into `qa` or `main`, cannot occur while those branches do not exist on the remote. |
| **`release.yml`** | push to `main`, manual (dry-run option) | Tags the commit (CalVer `v2026.08.1`) with the categorised release notes embedded in the annotated tag, and publishes a matching GitHub Release. Writes to no branch — see [Release automation](./02-release-automation.md). |
| **`db-backup-dev.yml`** | schedule (6am & 6pm AEST), manual | `pg_dump` of the Dev DB → **Azure Blob Storage**, 30-day retention. |
| **`notion-sync.yml`** | issue opened with `uat-feedback` label | Creates a Notion task from in-app UAT feedback (the feedback → GitHub Issue → Notion pipeline). |
| **`codeql.yml`** | PR to `main`/`develop`/`qa`/`domestic/**` + weekly | CodeQL security analysis. **Its job is `if: false`**, so each run on a pull request ends `skipped` (the last four runs, 3 Nov 2026) and analyses nothing; re-enable when ready. |

> **Measured 3 Nov 2026** (read-only `gh api repos/svaanglobaltech/trizel-ai/...` and `gh workflow list --all`).
> This supersedes points 1 and 4 of the 13 Oct note below, which are kept as history.
>
> - **Actions permissions:** `allowed_actions=selected`, `sha_pinning_required=false`. Selected actions:
>   `github_owned_allowed=true`, `verified_allowed=false`, `patterns_allowed` = `azure/cli@*`,
>   `dorny/paths-filter@*`, `pnpm/action-setup@*`, `supabase/setup-cli@*`. So the GitHub-owned actions
>   (`actions/checkout`, `actions/setup-node`, `actions/cache`, ...) and those four are allowed, and a workflow
>   that uses them is not `startup_failure` for that reason. The `local_only` description below no longer
>   matches the repository.
> - **Workflows:** `workflow.yml` ("Workflow"), `db-backup-dev.yml` and `notion-sync.yml` are
>   `disabled_manually`. CodeQL, Deploy to Vercel, Evidence Assertion Counts, Release and Deploy Supabase
>   Migrations & Edge Functions are `active`. Recent runs: Evidence Assertion Counts `success`; CodeQL on every
>   pull request `skipped` (its job is `if: false`); no run of `deploy.yml`. `deploy.yml` would start on a
>   dispatch and only its `guard` job stops it.
> - **Branch protection:** `domestic/phase-1a` has none (`GET .../branches/domestic%2Fphase-1a/protection`
>   answers 404 "Branch not protected"). The repository's only ruleset, `BP1` (rules `deletion` and
>   `non_fast_forward`), has `enforcement: disabled`. **So no check is required, and a red status does not block a
>   merge today.** Making `no-debug-routes` (or any other check) a required status is the owner's decision under
>   TRZ-168.
> - `main`, `qa` and `develop` still do not exist on the remote.

> **⚠ CI DOES NOT GATE ANYTHING YET.** Measured 13 Oct 2026 (history). Two real faults, one of them now
> fixed — and a third reported fault that turned out not to exist.
>
> **1. `allowed_actions` is `local_only` — STILL OPEN, and deliberately so.** The API answers
> "Only local actions and workflows are allowed on this repository", so every workflow above that
> carries a `uses:` of an externally-defined action — `actions/checkout@v4`, `pnpm/action-setup`,
> `actions/setup-node`, `actions/cache`, `supabase/setup-cli`, `actions/upload-artifact`,
> `github/codeql-action`, `azure/cli`, `dorny/paths-filter`, `actions/github-script` — fails the
> run at **startup**, before one step executes. Every run created from one of those workflows is
> `startup_failure` at 0s, that morning's scheduled `Dev Database Backup` included. Only
> `branch-guard.yml`, `evidence-counts.yml` and `no-debug-routes.yml` carry no `uses:` at all and can therefore run.
> Treat `local_only` as a **deliberate supply-chain setting: do not widen it without the
> repository owner's explicit decision.** The two ways out are to widen it to permit GitHub-owned
> actions (Settings → Actions → General), which is the owner's call and should be recorded here
> when taken, or to rewrite each workflow without external actions as `evidence-counts.yml` does.
> Note that two things cannot be converted at all and need the widening: **CodeQL** (distributed
> only as an action) and **`actions/upload-artifact`** (no action-free equivalent exists).
>
> **`local_only` is set at the ORGANISATION level, not on this repository** — measured 13 Oct 2026
> and this is the operative fact. `PUT /repos/svaanglobaltech/trizel-ai/actions/permissions` with
> `allowed_actions=selected` is refused **409 Conflict: "Only 'local_only' actions and workflows
> are allowed in this organization."** The repository-level setting merely reflects the org policy,
> so **no change in this repo's Settings → Actions → General can widen it**, whatever that page
> appears to offer. It has to be changed for the whole org at
> `https://github.com/organizations/svaanglobaltech/settings/actions`, which also means **widening
> it affects every repository in `svaanglobaltech`, not just this one** — a wider decision than it
> first looks. `sairamamurthy5` holds org `admin`, so the role to do it exists in-house; a
> `gh` token needs the `admin:org` scope even to read the policy
> (`gh auth refresh -h github.com -s admin:org`).
>
> **Decision taken 13 Oct 2026 (repository owner):** widen to GitHub-owned actions plus the four
> verified publishers actually in use here — `pnpm/action-setup`, `supabase/setup-cli`, `azure/cli`,
> `dorny/paths-filter` — **and** turn on `sha_pinning_required` (today `false`). Pinning must be
> sequenced AFTER every `uses:` is rewritten to a full 40-character commit SHA, because enabling it
> against the current `@v4`/`@v3`/`@v1` tags would fail every workflow. **Blocked pending the
> org-level change above.**
>
> **The allow-list patterns are the load-bearing half of that decision, not the GitHub-owned tick.**
> Ticking "Allow actions created by GitHub" ALONE would unblock only the three workflows whose every
> `uses:` is under `actions/*` or `github/*`: `notion-sync.yml` (`actions/github-script` — and this
> is the one that would genuinely start working, since `issues.opened` can actually fire),
> `release.yml` (`actions/checkout`, though it cannot fire while `main` is absent) and `codeql.yml`
> (`actions/checkout` + `github/codeql-action`, which would still analyse nothing while the job is
> `if: false`). **It would NOT unblock `workflow.yml`** — the actual PR gate — because that needs
> `pnpm/action-setup` and `supabase/setup-cli`, both third-party; nor `deploy.yml`
> (`pnpm/action-setup`), `supabase-deploy.yml` (`dorny/paths-filter`, `supabase/setup-cli`) or
> `db-backup-dev.yml` (`azure/cli`). So the four `patterns_allowed` entries are what make CI gate;
> GitHub-owned alone is close to cosmetic here.
>
> **2. The trigger gap — FIXED 13 Oct 2026.** `workflow.yml` and `codeql.yml` were scoped to
> `branches: [main, develop, qa]` while this repository's **default branch is
> `domestic/phase-1a`**, so PRs into it matched no trigger, and PRs #59 to #67 produced no runs
> for that reason alone. Both now also match `'domestic/**'`. `branch-guard.yml` was **left
> scoped to `qa`/`main` on purpose** — its rules only describe the `develop→qa→main` promotion
> chain, so widening it would add a check that passes vacuously. If PRs into `domestic/phase-1a`
> should be restricted by source branch, that is a new rule to write, not a trigger to widen.
>
> **3. "Push/PR events create no runs" — NOT A FAULT; this was a misdiagnosis.** Investigated and
> ruled out on 13 Oct 2026, so **no escalation to the org owner is needed.** The Actions service
> is live for this repository: scheduled runs are still created daily (most recently 01:53Z on
> 13 Oct) and the Dependabot `dynamic` runs **complete successfully** — neither an org Actions
> policy block nor an exhausted Actions spending limit would allow either. The evidence that
> looked alarming was innocent. PR #67's frozen `head.sha` and null `mergeable` are just what a
> **merged, closed** PR looks like: it merged at 06:09Z and does not track later pushes to its
> head branch. 69 `refs/pull/*/head` against only 17 `refs/pull/*/merge` matches the **18 open
> PRs**, because GitHub keeps a `/merge` ref only while a PR is open. And all 8 workflow files
> *are* present on the default branch — the 4 listed by `/actions/workflows` are exactly the 4
> that have ever had a run, registration being lazy and irrelevant to triggering. The real reason
> those PRs showed zero checks is fault 2 above.
>
> **4. Nothing is *enforced*, even once it is green.** `GET /branches/.../protection` answers
> 403 "Upgrade to GitHub Pro or make this repository public", so this private repository has **no
> branch protection and no required status checks** on `domestic/phase-1a`. Every check here is
> advisory: a red CI run does not block a merge. Making CI a real gate needs a plan that supports
> branch protection on private repos — a billing decision for the owner.
>
> **5. `main`, `qa` and `develop` DO NOT EXIST on the remote** (`git ls-remote --heads origin`,
> 13 Oct 2026 — only `domestic/phase-1a` and feature branches are there). So `deploy.yml`,
> `supabase-deploy.yml` and `release.yml`, all of which trigger only on pushes to those three
> names, **can never fire as the repository stands**, and neither can `branch-guard.yml`, whose
> PR bases are `qa` and `main`. The whole `feature → develop → qa → main` flow in §2 and most of
> the table above describe a pipeline that is currently dormant. **This is load-bearing and must
> not be "fixed" casually:** `domestic/docs/PROMOTION.md` records the absence of those branches as
> one of the protections standing between this repository and an unintended deploy. Re-pointing
> `deploy.yml` or `supabase-deploy.yml` at `domestic/**` would arm production Vercel deploys and
> DB-migration pushes from the default branch. Only the two **check-only** workflows were widened
> on 13 Oct (`workflow.yml`, `codeql.yml`); nothing that deploys was touched, deliberately.
>
> **6. WHY NOBODY NOTICED — a `startup_failure` is INVISIBLE on the pull request.** This is the
> finding to keep, because it is the mechanism that let the rest of this hide since September.
> Measured TWICE, at two different heads of PR #71 (`665d4eb` and `b32b6b3`, the second reproduced
> independently by a separate session), so this is a mechanism and not one bad run batch. Both
> times `actions/runs?head_sha=` reports **three** runs, two of them
> `startup_failure` (`workflow.yml`, `codeql.yml`), while `commits/<sha>/check-runs` reports
> **one** — only the job that actually started. A run that dies before any job begins creates no
> check run, so it contributes **no red X, no warning, no entry of any kind** to the PR's checks
> list. The PR reads "1 passing, 0 failing" and looks entirely green while two of its three
> workflows are dead. **A broken workflow here does not look broken; it looks absent** — and an
> absent check is indistinguishable from a workflow that was never meant to run on this branch,
> which is exactly the reading that let `[main, develop, qa]` sit unquestioned. Do not trust a
> green PR as evidence that CI ran: check the Actions tab, or
> `gh api "repos/svaanglobaltech/trizel-ai/actions/runs?head_sha=$(git rev-parse HEAD)"` and
> compare its `total_count` against `commits/<sha>/check-runs`. If the two disagree, the
> difference is workflows that could not start. **And note the trap for later:** if branch
> protection is ever bought and these are added as required checks, a `startup_failure` reports
> no status at all, so the merge button waits forever on a status that will never arrive - the
> hazard `evidence-counts.yml` already names in its own comments. Fix `local_only` before making
> anything required.
>
> That trap is **latent rather than live today, and it arms itself at the worst moment**: required
> checks cannot be added at all right now, because branch protection needs a paid plan and the org
> is on **free** (fault 4). So the hazard activates precisely when someone upgrades the plan —
> the same moment they will feel they have just improved the repository's safety. Upgrading is
> therefore not the end of this: `local_only` must be fixed FIRST, or the upgrade converts a silent
> non-gate into a permanently blocked merge button. Do not relax about this after upgrading.
>
> **7. ALL 33 `uses:` ARE NOW PINNED TO FULL COMMIT SHAs — done 13 Oct 2026.** This is the half of
> the owner's decision that did not need the org, and it is the prerequisite for the half that
> does. Convention is `uses: owner/repo@<40-hex sha> # vX.Y.Z` — the trailing version comment is
> not decoration, it is what keeps the pin readable and what Dependabot reads and rewrites. Pinned
> to the commit each major tag resolved to **today**, so behaviour is unchanged; this was a
> supply-chain change, not an upgrade. `branch-guard.yml` and `evidence-counts.yml` have no `uses:`
> and needed nothing.
>
> | action | pinned commit | version |
> |---|---|---|
> | `actions/checkout` | `11d5960a326750d5838078e36cf38b85af677262` | v4.4.0 |
> | `actions/setup-node` | `49933ea5288caeca8642d1e84afbd3f7d6820020` | v4.4.0 |
> | `actions/cache` | `0057852bfaa89a56745cba8c7296529d2fc39830` | v4.3.0 |
> | `actions/upload-artifact` | `ea165f8d65b6e75b540449e92b4886f43607fa02` | v4.6.2 |
> | `actions/github-script` | `f28e40c7f34bde8b3046d885e986cb6290c5673b` | v7.1.0 |
> | `pnpm/action-setup` | `b906affcce14559ad1aafd4ab0e942779e9f58b1` | v4.3.0 |
> | `supabase/setup-cli` | `1dedf2c611547ede7232d26866dd3c56ab903bbb` | v1.7.3 |
> | `azure/cli` | `9f7ce6f37c31b777ec6c6b6d1dfe7db79f497956` | v2.2.0 |
> | `dorny/paths-filter` | `0e4a8c6effa4802afeda77dc8d303f8176d7dfad` | v3.0.4 |
> | `github/codeql-action` | `9f759ee644a3e7c15c1390abf49868036c00067b` | v3.38.3 |
>
> **`supabase/setup-cli@v1` was not a tag — it was a mutable BRANCH**, and this is the single
> best argument in this document for pinning. That repository publishes no `v1` tag at all:
> `refs/heads/v1` is a branch, so `uses: supabase/setup-cli@v1` re-resolved on every run and
> anyone able to push that branch could change what this repository executes, silently, with no
> commit here. It is now pinned to `1dedf2c…`, the commit the branch pointed at, which is also
> tag `v1.7.3`. **Note separately that it is two majors behind** — upstream is at `v3.0.1` — which
> is a real upgrade decision and deliberately NOT bundled into this change.
>
> **Five Dependabot PRs want major bumps:** #32 `pnpm/action-setup` 4→6, #33 `upload-artifact`
> 4→6, #34 `setup-node` 4→6, #35 `checkout` 4→7, #36 `github-script` 7→9. They are **NOT stale
> yet** — they edit `@v4`, and `@v4` is still what the base branch contains, because the pinning
> above lives on an unmerged branch. They go stale the moment it merges, and not before.
>
> **When it merges, recreate them — do NOT close them.** `@dependabot recreate` on each rebuilds
> it against the pinned base, so the diff becomes a SHA-pin bump with a refreshed version comment
> instead of a tag edit. **Closing a Dependabot PR does the opposite of regenerating it:**
> Dependabot reads a manual close as declining that version and will not re-propose it until a
> newer one ships, so closing these five would silently drop five pending major-upgrade proposals
> and rebuild nothing. (`@dependabot reopen` undoes a close, but the clean path is recreate.)
> Pinning itself does not block Dependabot — it understands SHA pins and rewrites the trailing
> comment. That the repo is one to three majors behind on five actions is its own decision,
> separate from pinning, and those recreated PRs are where to take it.
>
> **WHAT IS LEFT, in order — the order matters.** (1) Widen the **org** policy (fault 1); nothing
> else can proceed first. (2) Confirm `workflow.yml` actually starts and passes — its `typecheck`,
> `lint` and Playwright `test` jobs have NEVER executed, so treat a first green as unproven until
> seen. (3) Only then set `sha_pinning_required` — safe now that every `uses:` is a SHA, and
> pointless before step 1. Do not reorder: enabling pinning while the tags were live would have
> failed every workflow, which is why it was sequenced this way. And before any of it: **(0) merge
> the pinning PR.** Steps 1-3 and the Dependabot recreate above all assume the base carries SHA
> pins, and today it does not. **(4) After that merge, `@dependabot recreate` on #32-#36** — never
> close them.

> **Important:** Vercel's Git auto-deploy must stay **disabled** for this project, or every push
> deploys twice (once via `deploy.yml`, once via the Git integration). PR preview deploys can stay on.

> **Why the typecheck is duplicated inside `deploy.yml`:** `apps/web/next.config.mjs` sets
> `typescript: { ignoreBuildErrors: true }`, so `next build` can never fail on a type error.
> `workflow.yml`'s typecheck runs on the same push but is a separate workflow and cannot block the
> deploy (GitHub's `needs:` only works between jobs in one file), and `apps/web/vercel.json` disables
> Git auto-deploy for `main`/`qa`/`develop` — which makes `deploy.yml` the only deploy path and
> therefore the only place a gate can live. Background:
> [`apps/web/docs/build-workaround-and-the-type-gate.md`](../../apps/web/docs/build-workaround-and-the-type-gate.md).

---

## 4. Scheduled jobs (crons)

Registered in **`apps/web/vercel.json`** (`crons[]`), authenticated with `Authorization: Bearer
${CRON_SECRET}`. Every route checks it through `apps/web/lib/server/cron-auth.ts`, which **fails closed** (TRZ-314,
30 Nov 2026): without `CRON_SECRET` set, every cron route answers 401, so **every environment that runs crons must set
it**. Until then a route ran for anyone when the secret was unset, and `/api/cron/billing` accepted the literal
`Bearer undefined`. `process-emails` calls the `process-incoming-emails` edge function with the service role key, which
that function now requires (or a user token holding `invoices.process` on the account it names, which processes only that
account's mail: the "process pending emails" button):

| Path | Schedule | Purpose |
|------|----------|---------|
| `/api/cron/process-emails` | `0 */2 * * *` (every 2 h) | Run Gemini extraction on inbound **invoice** email attachments. |
| `/api/cron/process-shipment-emails` | `0 */2 * * *` | Import **shipment** CSV/XLSX from inbound email (gated by `enableShipmentEmailIngestion`). |
| `/api/cron/validate-invoices` | `0 16 * * *` (daily 16:00) | Batch invoice validation vs rate cards (batch 50, retry w/ backoff). |
| `/api/cron/auto-reject-expired-rate-cards` | `0 0 * * *` (daily) | Reject rate cards still awaiting approval past `effective_to`. |
| `/api/cron/rate-card-expiry-notifications` | `0 */4 * * *` (every 4 h) | Email managers 2 days before / on rate-card expiry (gated by `enableRateCardExpiryEmails`). |

**Cron handlers that exist but are NOT registered** in `vercel.json` (must be triggered externally or
added): `/api/cron/refresh-exchange-rates` (the FX cache refresh — most consequential),
`/api/cron/billing`, `/api/cron/billing-cycle`, and `/api/process-email-queue`. Flagged as a gap — see
[Billing gotchas](../business/05-billing-subscriptions.md#7-rules--gotchas) and the
[API reference](../application/02-api-reference.md#3-crons--registered-vs-unregistered).

---

## 5. Integrations & their environment variables

| Service | Use | Key env vars |
|---------|-----|--------------|
| **Supabase** | DB, Auth, Storage, Edge Functions | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (`NEXT_SUPABASE_SERVICE_ROLE_KEY`), `SUPABASE_DB_WEBHOOK_SECRET` |
| **Google Gemini** | Invoice extraction (2.5 Flash, raw REST) | `NEXT_GEMINI_API_KEY` → `GEMINI_API_KEY` → `SUPABASE_GEMINI_API_KEY` (+ per-account keys) |
| **Resend** | Outbound email + **inbound ingestion** | `RESEND_API_KEY`, `EMAIL_SENDER`, `NEXT_RESEND_WEBHOOK_SECRET` (Svix), `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` |
| **Open Exchange Rates** | FX for rate cards / audit (cached) | `OPEN_EXCHANGE_RATES_APP_ID` |
| **Sentry** | Error monitoring / instrumentation | `NEXT_PUBLIC_MONITORING_PROVIDER`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT` |
| **Grafana** (via Vercel log drain) | Logs → OTLP | `GRAFANA_OTLP_URL`, `GRAFANA_AUTH`, `VERCEL_DRAIN_SECRET` |
| **Microsoft Clarity** | Product analytics (consent-gated) | `NEXT_PUBLIC_ENABLE_CLARITY`, `NEXT_PUBLIC_CLARITY_PROJECT_ID` |
| **GitHub** | In-app UAT feedback → Issues | `GITHUB_TOKEN`, `GITHUB_REPO_OWNER`, `GITHUB_REPO_NAME` |
| **Notion** | UAT issue → task sync | `NOTION_API_KEY` (in `notion-sync.yml`) |
| **Keystatic** | GitHub-backed CMS | `KEYSTATIC_GITHUB_TOKEN`/`_CLIENT_ID`/`_CLIENT_SECRET`, `KEYSTATIC_SECRET` |
| **Stripe** | Billing gateway (**dormant** — manual billing used) | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_BILLING_PROVIDER` |
| **Azure Blob** | Dev DB backups | (configured in `db-backup-dev.yml`) |
| **Cron auth** | Protects cron routes | `CRON_SECRET` |
| **Domestic backend API** (`domestic/packages/demo-api`, TRZ-334) | Verifies Supabase Auth access tokens; switches the demo sign-in | `SUPABASE_JWT_SECRET` (HS256 projects and the local CLI) and/or `SUPABASE_URL` (asymmetric keys from the project's JWKS, plus the issuer check). With neither, real tokens are refused. Demo sign-in is on only for `TRIZEL_DEMO_MODE=1` outside `NODE_ENV=production` (TRZ-322); anything else is off. See [API reference §6](../application/02-api-reference.md). Checked on 15 Nov 2026: the local CLI signs ES256, so `SUPABASE_URL=http://127.0.0.1:64321` is enough there. Errors go to Sentry project `trizel-api` when `SENTRY_DSN` is set, with `SENTRY_ENVIRONMENT` exactly `staging` or `production` on those environments (unset: `development`); errors only, and only stack traces and error messages leave (TRZ-086, `packages/demo-api/monitoring.ts`). Any other `SENTRY_ENVIRONMENT` value (say `prod`) puts a warning on the startup line, because no alert matches it. A request body that is not JSON is answered 400 and not reported, and a `SyntaxError` that does reach Sentry carries its type only, because `JSON.parse`'s message quotes the body |
| **Operations desk** (`domestic/packages/ui-harness`, `ops.html`, TRZ-335) | Platform sign-in through Supabase Auth; the API behind it | Build time (public values, baked into the bundle): `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Both set gives the platform sign-in. A production `vite build` with either missing **fails**; a demo bundle (demo sign-in, only for an API in demo mode) is built on purpose with `--mode demo`. The build and the dev server also refuse a secret key in `VITE_SUPABASE_ANON_KEY` (a `service_role` JWT or an `sb_secret_` key), because that value ships to every browser. Locally they go in `domestic/packages/ui-harness/.env.local` (git-ignored). Dev and preview time: `TRIZEL_OPS_API` is the API the Vite proxy forwards `/auth`, `/ops`, `/svc`, `/com`, `/changes` and `/version` to (default `http://127.0.0.1:8790`). `vite build --config packages/ui-harness/vite.ops.config.ts` writes `dist-ops/` |

**Desk security headers (TRZ-335).** One definition, `domestic/packages/ui-harness/src/shell/securityHeaders.ts`,
serves the operations desk from `vite` (port 5273) and from `vite preview` (port 5274, the built `dist-ops/`). Whoever
hosts the built desk must send the same set:
- a Content-Security-Policy of `default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com;
  font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' <supabase origin>;
  object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
- `X-Frame-Options: DENY`;
- `X-Content-Type-Options: nosniff`;
- `Referrer-Policy: strict-origin-when-cross-origin`;
- a `Permissions-Policy` that denies camera, microphone, geolocation, payment and usb;
- `Cross-Origin-Opener-Policy: same-origin`;
- over HTTPS, `Strict-Transport-Security: max-age=31536000; includeSubDomains`.

The API must also be served from the desk's own origin (as a reverse proxy, as Vite does), because `connect-src`
allows only `'self'` and Supabase. Only the dev server adds `'unsafe-inline'` and `ws:`/`wss:`, which hot reload needs.

**The build writes these headers for its host.** `vite build` puts two files next to the bundle in `dist-ops/`, both
made from the Supabase URL the bundle was built with (so `connect-src` always matches the bundle): `_headers`, which
Netlify and Cloudflare Pages read as they are, and `security-headers.json`, the same set as JSON for any other host
(nginx, a CDN rule, a reverse proxy) to copy. `vite preview` serves `security-headers.json`, so what preview shows is
what was built. **No host is configured in this repository yet:** whoever deploys the desk must make the host send
this set, and that is part of the desk's deploy ticket, not something the build can do alone.

**Webhook endpoints:** `/api/email/ingest` (Resend/Svix), `/api/db/webhook` (Supabase DB webhooks,
`SUPABASE_DB_WEBHOOK_SECRET`), `/api/invoices/trigger-validation` (the rate-card-approved DB webhook,
same `SUPABASE_DB_WEBHOOK_SECRET`; it answers 500 and runs nothing when the variable is unset, TRZ-100),
`/api/billing/webhook` (Stripe — idle), `/api/log-drain` (Vercel → Grafana). Every Supabase DB webhook
in an environment, including trigger 15 in `supabase/scripts/setup-webhooks.sql`, must send that
environment's `SUPABASE_DB_WEBHOOK_SECRET` value. `proxy.ts` lets exactly these paths past its session handling and
request-forgery check (`apps/web/lib/webhook-paths.ts`, matched exactly since TRZ-360); each route authenticates the
caller itself. **Rotating `SUPABASE_DB_WEBHOOK_SECRET`** (TRZ-360, Sai's step): set the new value in the
environment's Vercel project and in every database webhook that sends it, in the same change window, since a mismatch
refuses every webhook call until both sides agree.

> `NEXT_PUBLIC_*` vars are inlined into the client bundle at build time — which is why the deploy
> builds on Vercel's infra (§3). Everything else is server-only and must never reach the client.

---

### Settings come from the environment, not from a tracked env file (TRZ-533)

`next build` fills every key the environment leaves unset from `apps/web/.env.production` (and `.env`), and
`.env.production` is tracked in git: it carries 16 keys, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SITE_URL` among
them, and every `NEXT_PUBLIC_` value is inlined into the bundle at build time. So `build` and `build:prod` run
`apps/web/scripts/check-required-env.mjs` first. On Vercel (`VERCEL=1`), in CI (`CI=true`) or with `TRZ_REQUIRE_ENV=1`
it fails the build, naming the keys (never a value), when any key that file would fill is missing or empty in the real
environment. **Every Vercel project (dev, QA, staging, production) must therefore set all 16 keys in its own settings.**
On a developer's machine it only reports, so a local build still uses the files. The env files themselves are not
changed (Sai's path).

### Nothing seed or demo in the push path (TRZ-533)

The production push is `supabase db push --remote` (`supabase-deploy.yml`), which applies
`apps/web/supabase/migrations/` and no seed (`--include-seed` is not passed). `apps/web/scripts/check-push-path.mjs`,
also run before `next build`, lists that folder and fails on any file whose name says seed, demo, sample, fixture, test,
mock, dummy or fake. Eleven migrations applied everywhere before the check existed are named in its `HISTORIC` list
with what each writes. Two of them (`20250617120010`, `20250619120001`) add sample rate cards to the first team
account they found, if one existed when they ran: in such an environment those rows are demo data to clean there.
Seed and demo SQL belongs in `apps/web/supabase/seeds/`. The check reads file names only: demo rows inside a
normally named migration are not caught, which is what review is for. It runs before `next build`; running it as a step
before `supabase db push` in `supabase-deploy.yml`, where the push happens, is a workflow change for Sai (his path).
Whether the env check runs on Vercel depends on Vercel building with the `package.json` `build` script and not a
dashboard command (`deploy.yml` line 150): a Vercel build log shows the line `check-required-env: all 16 settings`
when it does.

## 6. Feature flags

Feature flags are **Zod-validated** from `NEXT_PUBLIC_*` env vars in
`apps/web/config/feature-flags.config.ts`. Notable flags and their defaults:

| Flag | Env var | Default | Effect |
|------|---------|:-------:|--------|
| `enableSignup` | `NEXT_PUBLIC_ENABLE_SIGNUP` | false | Shows the sign-up links. It does not open sign-up: that is invite-only regardless (§1, "Supabase Auth settings") |
| `enableShipmentEmailIngestion` | `NEXT_PUBLIC_ENABLE_SHIPMENT_EMAIL_INGESTION` | false | Shipment email import cron |
| `hideUnmatchedPoShipments` | `NEXT_PUBLIC_HIDE_UNMATCHED_PO_SHIPMENTS` | true | Hide unmatched shipments from the main list |
| `enableRateCardExpiryEmails` | `NEXT_PUBLIC_ENABLE_RATE_CARD_EXPIRY_EMAILS` | false | Rate-card expiry notification cron |
| `enableEnhancedInvoiceExtraction` | `NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION` | true | Enhanced invoice data sections |
| `enableSelfLspCreation` | `NEXT_PUBLIC_ENABLE_SELF_LSP_CREATION` | false | Vendor self-creates LSP (disabled pending a merge fix) |
| `enableCookieConsent` / `enableClarity` | … | false | GDPR consent / analytics |
| `enableTeamAccounts` / `enableTeamCreation` | … | true | Team account features |

Flags are validated at build time (misconfiguration fails the build, not runtime).

---

## 7. Backups

The policy per environment is in [`docs/runbooks/environments.md`](../runbooks/environments.md) section 4:
point-in-time recovery on production only, a snapshot before every push to staging or production, and a restore
into a separate project, never in place.

- **Dev:** `db-backup-dev.yml` (`pg_dump` to Azure Blob Storage twice daily, 30-day retention) exists but is
  **disabled** (section 3). Dev is rebuilt from migrations and seed data.
- **QA / Prod:** no point-in-time recovery on staging; production (`trizel-prod`, created 24 Nov 2026, TRZ-085) has
  point-in-time recovery, 7 days. The backup target and region are open under TRZ-087 and TRZ-323.

---

## 8. Local development

```bash
pnpm install
pnpm supabase:web:start      # start local Supabase (Docker under the hood)
pnpm dev                     # all apps  (web on :3000, dev-tool on :3010)
pnpm --filter web dev        # web only

# quality gates (run before committing)
pnpm typecheck
pnpm lint
pnpm format

# database
pnpm --filter web supabase migration new <name>
pnpm --filter web supabase db push
pnpm supabase:web:typegen
```

> ⚠️ **Never run `pnpm supabase:web:reset` or any DB reset** — it destroys all local data.

Edge functions can be served locally via `apps/web/serve-functions-local.sh` /
`start-supabase-with-env.sh`.

**Pre-commit secret scan:** `pnpm install` runs the root `prepare` script, which points git at the
tracked `.githooks/` directory (`git config core.hooksPath .githooks`). Every commit then runs
`scripts/scan-secrets.sh --staged` against just the staged files (fast — the full-tree scan CI runs
takes ~30s on this repo, too slow for every commit). If it blocks a commit:
- **False positive** — add the exact matched value to `scripts/secret-scan-allowlist.txt` with a
  reason and date.
- **Genuine secret** — remove it from the file before committing.
- **Must commit anyway** (rare) — `git commit --no-verify`.

---

## 9. Operational gotchas

- **Vercel Git auto-deploy must stay off** (double-deploy risk) — deploys go through `deploy.yml`.
- **Four cron handlers are unregistered** in `vercel.json` (§4) — `refresh-exchange-rates` (FX cache),
  `billing`, `billing-cycle`, `process-email-queue`.
- **CodeQL is currently disabled** (`if: false` in `codeql.yml`).
- **Per-environment email isolation:** Resend inbound webhooks fan out to all environments; each
  deploy drops mail not addressed to its own `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` — so dev/qa/prod must
  each set the correct domain or ingestion silently skips.
- **Debug endpoints (`/api/debug-*`) and loose `debug_*.sql` files** should not ship to production —
  tech debt.
- **Back-dated domestic migrations need `supabase db push --include-all`.** The domestic migrations
  (`*_domNNN_*`) keep their own `20260823...` slots, which sort *before* the platform's October and
  November files, so an environment that already holds those refuses a plain `supabase db push` with
  "out of order". Run `supabase db push --include-all --dry-run` first and read the list: `--include-all`
  pushes every pending out-of-order migration, not just the one you meant. This applies to dom142
  (`20260823200034`, the read gates on `notification_dispatches` and `pre_alerts`, TRZ-297), which goes to
  staging in the one-off dry-run-then-`--include-all` run planned together with dom182 and dom187. The
  redaction migration that closes TRZ-297 (`20260823200129_dom189_redact_pre_alert_event_recipients.sql`)
  is a back-dated domestic slot too and goes in the same `--include-all` run, after dom142; it only rewrites
  old `PRE_ALERT_SENT` event payloads and restores nothing on reverse. Deploy the new outbox processor
  (the one that no longer writes `recipient` into the event) before or with that push, or run dom189's check
  query (in its header) after it: a processor still on the old build writes new addresses into events after the
  redaction has run.

---

## Key files & references

- CI/CD: `.github/workflows/` (`deploy`, `supabase-deploy`, `workflow`, `branch-guard`,
  `db-backup-dev`, `notion-sync`, `codeql`, `release`, `evidence-counts`).
- Secret scanning: `scripts/scan-secrets.sh` (detectors + `--staged`/`--history`/`--self-test`/`--list`
  modes), `scripts/secret-scan-allowlist.txt`, `.githooks/pre-commit`.
- Release tooling: `.github/scripts/release-notes.sh`. Release history: `git tag -n99` or the
  GitHub Releases page.
- Crons: `apps/web/vercel.json`; handlers `apps/web/app/api/cron/`.
- Feature flags: `apps/web/config/feature-flags.config.ts`.
- Middleware: `apps/web/proxy.ts`. Monitoring: `apps/web/instrumentation.ts`.
- Supabase config: `apps/web/supabase/config.toml`.

**Related:** [Application architecture](../application/01-architecture.md) ·
[Data model](../database/01-data-model.md) ·
[Billing](../business/05-billing-subscriptions.md)
