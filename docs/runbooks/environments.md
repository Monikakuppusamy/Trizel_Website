# Environments runbook

Where each Trizel environment runs, who holds each key, how a change moves from one environment to the next, and how
each one is recovered. Written for someone who has not seen the setup. It replaces the `TRIZEL_ENVIRONMENTS.md` the
programme referred to, which was never in this repository.

**Last reviewed:** 2026-12-02 (TRZ-341: section 2.1 points to the exposure and admin access runbook; before that 2026-12-02 TRZ-325: restore `--schema public` only, rehearsed locally; one workspace is recovered by [restore-one-workspace.md](./restore-one-workspace.md))

Before that: 2026-11-26 (TRZ-311, after Monika's second review: production exists and is pinned (#682), production runs are refused unless Sai starts them (#687), point-in-time recovery on production, and what a restore into a new project may need)

Before that: 2026-11-24 (TRZ-311, after Monika's review: where a restore goes and who approves it, the linked dry run, the app deploy the guard does not stop, how a snapshot is taken and restored, rebuilding Dev, and an owner for each step)

No secret value is written here or anywhere in the repository. This page names each key, says where it is stored and
who holds it. The values live only in the stores named below.

---

## 1. The environments

Every Svaan environment in India is one Svaan-owned Supabase project in **Mumbai (`ap-south-1`)** (ADR-018
Amendment 1, 28 Oct 2026; OQ-088), plus one Vercel deployment in the Svaan Vercel team. Which region a customer's data
lives in is decided per customer (ADR-018 Amendment 1); Lovisa's is Sydney. The deploy guard
`apps/web/scripts/check-deploy-target.mjs` pins which Supabase project each environment may ever be applied to; a
project ref is an identifier, not a secret.

| Environment | Git branch | Supabase project (ref) | Region | Vercel deployment | Status (26 Nov 2026) |
|---|---|---|---|---|---|
| Dev | `develop` | `trizel-dev` (`snzzxpbbddzjgvdpfops`) | `ap-south-1` | preview deployment (domain open, checklist A6) | Being provisioned: `domestic/docs/develop-provisioning-checklist.md` |
| Staging (QA) | `qa` | `trizel-staging` (`evtdhrwhjkcutizcppct`) | `ap-south-1` | preview deployment, with an optional stable address from `STAGING_ALIAS_HOST` | Provisioned under TRZ-081; promotion and UAT data under TRZ-084 |
| Production | `main` | `trizel-prod` (`bhdykniqalsofypkttyg`) | `ap-south-1` | `vercel deploy --prod` | Created by Sai on 24 Nov 2026 (TRZ-085): Postgres 17, point-in-time recovery 7 days. Its ref was pinned in the guard by a reviewed pull request (#682). A production run of either workflow is refused unless Sai starts it (#687, below) |
| Lovisa (Sydney) | to be decided | to be decided | Sydney | to be decided | Planned (TRZ-333, decided by Sai). It gets its own entry in the deploy guard, and in this table, when decided |

**Not a Svaan environment:** the client's original stack (the `malvin-scm` Vercel team and its own Supabase project,
the one `apps/web/.env.production` still points at). The deploy guard refuses the `malvin-scm` scope and any project
outside the pinned lists, so nothing in this repository deploys there.

**The guard does not tie the app deploy to the database push.** For the Supabase target the guard admits
`production` only for `trizel-prod`, from `main`. For the Vercel target (`deploy.yml`) it checks only that the deploy
goes to the Svaan team; nothing in either workflow checks that the database step has run, so the app could reach
production on a schema it does not match. So the app deploy (section 3, step 4) is run only after that environment's
database step (step 3) has succeeded.

**Point-in-time recovery is on production only.** `trizel-prod` was created with point-in-time recovery, 7 days
(TRZ-085). Dev and staging run without it: Dev is rebuilt (section 4), and
staging is restored only from the snapshot taken before a push (section 3.1).

`docs/infra/01-devops.md` section 1 still lists `dev.trizel.ai`, `qa.trizel.ai` and `trizel.ai`; those are the
client's original stack, and which domains the Svaan environments get is open (checklist A6).

---

## 2. Who holds each key

Two kinds of holder (as in `domestic/docs/secret-rotation-runbook.md`): the **account owner** owns the provider
account and can create, rotate and revoke its keys; the **engineering holder** may use a key for the work it exists
for. A key is stored in exactly one of the stores named in the table and is never pasted into a document, chat,
ticket or session log.

### 2.1 Accounts

Sai owns the Svaan provider accounts below (confirmed by Vishnu, 24 Nov 2026): Sai creates, rotates and revokes their
keys, and is the person to ask for access.

Who may hold admin access to each account, the second factor and network settings each one needs, and the exceptions:
[exposure-and-admin-access.md](./exposure-and-admin-access.md) (TRZ-341).

| Account | Account owner | Notes |
|---|---|---|
| GitHub organisation `svaanglobaltech` | Sai | Holds the Environments and their secrets (section 2.2) |
| Vercel team (Svaan) | Sai | Team id is the `SVAAN_VERCEL_TEAM_ID` variable |
| Supabase organisation (Svaan) | Sai | Org id is the `SVAAN_SUPABASE_ORG_ID` variable; owns the Mumbai projects |
| Google AI (Gemini) | the founder (`domestic/docs/external-services-register.md`) | |
| Resend (email) | Sai | |
| Sentry / Grafana (monitoring) | Sai | TRZ-086 |
| Azure storage (backups) | Sai | Only the disabled dev backup job uses it (section 4) |
| Notion (register sync) | Sai | `notion-sync.yml` is disabled |
| Stripe, Open Exchange Rates, the captcha provider, Clarity, Keystatic, Expo, FCM, APNs | not confirmed yet | Not yet rows in `domestic/docs/external-services-register.md`; each gets one when its owner is confirmed (open item) |

### 2.2 Keys the deploy workflows use (GitHub Environment `develop`, `qa` or `Production`)

| Name | Kind | What it is for | Holder |
|---|---|---|---|
| `VERCEL_TOKEN` | secret | Vercel CLI deploys, scoped to the Svaan team | Sai |
| `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | secret | which Vercel project a deploy targets | Sai |
| `SUPABASE_ACCESS_TOKEN` | secret | `supabase link` and `db push` for that environment's project | Sai |
| `SUPABASE_PROJECT_ID` | secret | the project ref; the guard checks it against its pinned list | Sai |
| `SUPABASE_DB_PASSWORD` | secret | the database password `db push` needs | Sai |
| `VERCEL_SCOPE`, `SVAAN_VERCEL_TEAM_ID` | variable | the Vercel team slug and id the guard checks | not secret |
| `SVAAN_SUPABASE_ORG_ID` | repository variable | the Supabase organisation the guard checks | not secret |
| `STAGING_ALIAS_HOST` | variable (`qa` only) | the stable `*.vercel.app` address staging is aliased to | not secret |

Other workflows: `SUPABASE_DB_URL_DEV` and `AZURE_STORAGE_CONNECTION_STRING_DEV` (the dev backup job, disabled),
`NOTION_API_KEY` (register sync, disabled), and `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_WEBHOOK_SECRET`,
`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in `workflow.yml` (disabled). Holder: Sai.

`deploy.yml`'s header comment still names a client account as the owner of `VERCEL_TOKEN`; the token the Svaan
environments use is Sai's, and the comment is a Sai-only path left for Sai to correct.

### 2.3 Keys the running app uses (Vercel project settings, per environment)

The full grouped list is in `domestic/docs/develop-provisioning-checklist.md` (Vercel settings): the Supabase URL and
anon key, the service-role key, `CRON_SECRET`, `SUPABASE_DB_WEBHOOK_SECRET`, `VERCEL_DRAIN_SECRET`, Resend, Gemini,
Sentry/Grafana, captcha, and the feature flags. The domestic backend API's settings, `SUPABASE_JWT_SECRET` among
them, are in `docs/infra/01-devops.md` section 5. In the Supabase dashboard: the edge-function secret `GEMINI_API_KEY`,
the auth hook, the URL configuration and the database webhooks. Holder of each environment's set: Sai.

The tracked `apps/web/.env.*` files are for non-secret settings only and are Sai-only paths
(`docs/governance/REVIEW_SPLIT.md`). A setting that is a secret goes into Vercel, never into a tracked file.

### 2.4 Rotation

How to rotate each key, and what to do when one may have been exposed: `domestic/docs/secret-rotation-runbook.md`.
The full inventory and rotation of every credential is TRZ-088.

---

## 3. How a change is promoted

```
feature branch ──PR──▶ develop ──PR──▶ qa ──PR──▶ main
                         │              │           │
                     Dev project   Staging project  Production project
```

1. **Merge.** A feature branch merges into `develop` by pull request, after the reviews in
   `docs/governance/REVIEW_SPLIT.md`, and only when Sai names it for merge. `branch-guard.yml` enforces the order: a
   pull request into `qa` must come from `develop`, and one into `main` must come from `qa`.
2. **Rehearse and snapshot.** The engineer who opens the promotion pull request runs the reverse rehearsal
   (`domestic/docs/PROMOTION.md`) and records the result on that pull request. Before any database push to `qa` or
   `main`, Sai takes a snapshot of that project and records it (section 3.1); no workflow takes it. Keep the `qa`
   snapshot until the UAT on staging is signed off, and keep the production one. On production, point-in-time
   recovery is the second line, not a replacement for the snapshot.
3. **Database.** Sai runs the **Supabase deploy** workflow (`supabase-deploy.yml`, dispatch only) from the
   environment's branch, with the input `environment` set to `develop`, `qa` or `production`. Its first job runs the
   deploy guard; then, in parallel, one job links the project (`supabase link --project-ref`) and runs
   `supabase db push --remote`, and the other deploys the edge functions.
   - The guard refuses unless: the repository is `svaanglobaltech/trizel-ai`, the dispatch runs from that
     environment's branch (never a tag), the project is on that environment's pinned list, belongs to the Svaan
     organisation and is in `ap-south-1`.
   - Domestic migrations are dated 23 Aug 2026 and sort before platform migrations already applied, so a push to a
     project that already holds later migrations needs `--include-all` (ADR-014). The workflow does not pass it
     today; until it does, Sai runs that push by hand, after the snapshot, and only after a dry run of the deploy
     guard for that environment (`domestic/docs/develop-provisioning-checklist.md` section 6) and a dry run of the push
     against that project. With the pinned CLI (3.2.0) `db push` targets the **local** database unless `--remote` is
     passed, so the dry run is, in this order:
     `supabase link --project-ref <the environment's pinned ref>`, then
     `supabase db push --remote --include-all --dry-run`, which must list exactly the migrations expected; then the
     push itself, `supabase db push --remote --include-all`. A hand push skips the Environment's branch rule, so those
     two checks are what stand in for it.
4. **App.** Only after step 3 has succeeded for that environment, Sai runs the **Deploy** workflow (`deploy.yml`,
   dispatch only) from the same branch, with the input `environment` set to `develop`, `qa` or `Production` (capital
   P, the GitHub Environment's name). It runs the guard, the type gate (`check-no-debug-routes` and `tsc`), then
   `vercel deploy` (`--prod` only for `main`). Non-production deploys drop every scheduled job (the Vercel Hobby plan
   refuses the frequent ones), and staging is aliased to `STAGING_ALIAS_HOST` when it is set.
5. **Check.** The engineer who opened the promotion pull request opens the environment, signs in with a seat of each
   kind the change touches, and records the result on the task. For the invite-only sign-up hook, use the check in
   `docs/infra/01-devops.md` and record the date in its table.
6. **Promote.** The engineer opens the `develop → qa` pull request; Sai merges it, then steps 2 to 5 repeat for `qa`.
   The UAT on staging is signed off by Broekman (`domestic/docs/PROMOTION.md`), and Sai records the sign-off on the
   `qa → main` pull request before merging it; then steps 2 to 5 repeat for production.

**Who may dispatch.** The rule: **only Sai dispatches the deploy workflows, in every environment** (Dev, staging and
production; confirmed by Vishnu, 24 Nov 2026). Everyone else hands a ready change to Sai by pull request; steps 2 to 4
above are Sai's.

**Production** is enforced since #687: `deploy.yml` and `supabase-deploy.yml` refuse a production run unless
`sairamamurthy5` both started the workflow (`github.actor`) and started this attempt (`github.triggering_actor`).
The check runs before any secret is read and is repeated in every job that deploys, because re-running one job
reuses a guard job that already passed; a production run of `deploy.yml` is never cancelled by a newer one, so a
refused run started by someone else cannot stop Sai's.

**Dev and staging** are not enforced yet. Anyone with write access to the repository can dispatch either workflow
for `develop` or `qa`, and GitHub does not allow a required reviewer on an Environment on this plan. What limits
those dispatches is the deployment-branch rule on each Environment and the deploy guard; the rulesets on `develop`,
`qa` and `main` that would also require reviewed pull requests may not exist yet (open item below). The workflows
and the guard are Sai-only paths, so the rule itself cannot be changed without Sai.

**Rolling back.** Sai decides a rollback and records it on the task.
- The app: redeploy the previous Vercel deployment.
- The database, on Dev: `domestic/migrations/reverse/REVERSE.sql` is the rollback (`domestic/docs/PROMOTION.md`).
- The database, on `qa` and `main`: `REVERSE.sql` is the fast path for the schema, not the guarantee; it gives back the
  schema, not the rows. When rows matter, the snapshot from step 2 is restored **into a separate project**, never in
  place over the shared environment, and what is needed is copied back from it (section 3.1). Sai approves that copy
  back.

### 3.1 Taking and restoring a snapshot

Sai takes it, immediately before the push, from a machine with the PostgreSQL 17 client (the projects run
Postgres 17):

```
pg_dump --format=custom --no-owner --no-acl \
  --file "trizel-<environment>-<yyyymmdd-hhmm>-<commit>.dump" "<the project's connection string>"
pg_restore --list "trizel-<environment>-<yyyymmdd-hhmm>-<commit>.dump" > /dev/null   # the file reads back
```

The connection string comes from the project's Database settings in the Supabase dashboard and is never written down.
The file is a copy of the environment's data and is kept only in Svaan-owned storage (where exactly is open: TRZ-087,
TRZ-323), never on a shared drive or in a chat. On the promotion pull request Sai records the environment, the file
name, its SHA-256, where it is kept and the commit it was taken before; nothing else.

To restore, Sai creates an empty project in the Svaan organisation (the region of the source) and restores into it,
never into the environment the snapshot came from:

```
pg_restore --no-owner --no-acl --schema public \
  --dbname "<the new project's connection string>" "trizel-<environment>-....dump"
```

A new Supabase project is not empty: it already holds the managed schemas (`auth`, `storage`, `realtime`,
extensions and their roles), so restore **`--schema public` only**. A whole-dump restore fails on hundreds of
managed objects and brings no more of `public`; this was rehearsed locally on 2 Dec 2026, with the expected errors
listed, in [restore-one-workspace.md](./restore-one-workspace.md) section 4. The hosted drill (TRZ-325) confirms it.

Rows are then compared and copied back by statement, each copy approved by Sai, and the scratch project is deleted
when done. For one workspace, [restore-one-workspace.md](./restore-one-workspace.md) is the procedure: it reads the
workspace out of the scratch project with a script and marks the rows it shares with another workspace.

---

## 4. Backups and recovery

| Environment | Point-in-time recovery | Other backups | Restore |
|---|---|---|---|
| Dev | No | `db-backup-dev.yml` (pg_dump to Azure, twice a day, 30 days) exists but is **disabled** | Rebuild, by Sai: an empty project in the Svaan organisation, its ref pinned in the guard by a reviewed pull request, the **Supabase deploy** workflow for `develop`, then the Dev seed. Never `supabase db reset` (with `--linked` it empties the shared Dev database) and never `pnpm supabase:web:reset` |
| Staging | No | Snapshot before each push (section 3.1) | Restore the last snapshot into a separate project and copy back what is needed (section 3.1), or rebuild as for Dev |
| Production | Yes, 7 days (`trizel-prod`, TRZ-085) | Snapshot before each push (section 3.1) | Restore into a **separate** project and copy back what is needed, never in place, because a restore is project-wide and every workspace shares the project (one workspace: [restore-one-workspace.md](./restore-one-workspace.md); the whole project: section 3.1; the backup and restore proof is TRZ-087) |
| Lovisa (Sydney) | to be decided with TRZ-333 | | |

Targets: recovery point 1 hour, recovery time 4 hours (1A-PLT-015). A go-live needs a restore drill passed within
the last 30 days, with the observed times recorded against those targets (`domestic/docs/test-strategy.md`).

---

## 5. Open items

Each needs a person, not a code change, and each is tracked on its task:

- Lovisa's Sydney project, Vercel project, branch and region (TRZ-333).
- Whether the rulesets on `develop`, `qa` and `main` exist today (`develop-provisioning-checklist.md` A9), and who
  holds write access to the repository, since write access is what lets someone dispatch.
- `--include-all` in `supabase-deploy.yml` (a Sai-only path).
- The domains for each environment (`develop-provisioning-checklist.md` A6).
- The backup target and region (TRZ-087, TRZ-323).
- The owners of the services not confirmed in section 2.1, their rows in `external-services-register.md`, and the
  stale owner comment in `deploy.yml`.
- The sign-up hook on production: its row in the table in `docs/infra/01-devops.md` says not yet; record the date
  when it is switched on, after dom137 and dom138 are deployed there.
- A promotion step for each environment's dashboard and Vercel settings (for example, switching the sign-up hook on
  only after dom137 and dom138 are deployed there).
- The Azure row in `external-services-register.md` still describes the backup job as running; it is disabled.
