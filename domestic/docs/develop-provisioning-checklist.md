# Standing up `develop` · the provisioning checklist (Mumbai)

**TRZ-249**, preparation for TRZ-081. **Written 13 Nov 2026.** Nothing in this document has been created yet:
no account, no project, no secret, no deploy. It is the list to work through the hour the accounts are
approved (TRZ-155), so provisioning is an afternoon of following steps rather than a design exercise.

**Secret names only, never values.** Write a value into the provider or into GitHub, never into this file,
a pull request, a ticket or a chat.

**Region.** Database and storage live in **India, Mumbai** (Supabase region `ap-south-1`), per OQ-088 (client
answer, 20 Oct). The deploy guard refuses any other region for `develop`, `qa` and `production`. Lovisa's
deployment in Sydney is a separate row (TRZ-333) and gets its own entry in the guard when it is decided.

---

## 1 · Accounts and projects

| # | What | Owner | Setting that matters | State |
|---|---|---|---|---|
| A1 | Supabase **organisation** | Svaan | Billing on a Svaan account. Its id becomes the GitHub variable `SVAAN_SUPABASE_ORG_ID`: copy the `id` that `GET https://api.supabase.com/v1/organizations` returns for it (the value a project's `organization_id` carries), not its display name | not created |
| A2 | Supabase **project** for develop | Svaan | **Region `ap-south-1` (Mumbai)**; inside A1; Postgres 17 (the local `config.toml` major version) | not created |
| A3 | Vercel **team** | Svaan | **Not** the client's team `malvin-scm`. Its slug becomes the GitHub variable `VERCEL_SCOPE` and its id (`team_…`) the GitHub variable `SVAAN_VERCEL_TEAM_ID` | not created |
| A4 | Vercel **project** for the web app | Svaan | Inside A3; root `apps/web`; **Git auto-deploy off** (`deploy.yml` is the only deploy path) | not created |
| A5 | GitHub **Environment** `develop` | Svaan, in `svaanglobaltech/trizel-ai` | **Create it by hand, before any dispatch** (and `qa` and `Production` the same way when their turn comes): a dispatch that names an environment that does not exist creates it, with no branch rule. **Deployment branches: selected, `develop` only** (`qa` only for `qa`, `main` only for `Production`). Every secret in section 2 is set on the environment, never on the repository, so only a job that names the environment and runs on its branch can read it. The guard runs from the dispatched ref, so this rule is what stops a branch whose copy of the workflow leaves the guard out. **No required reviewer:** GitHub offers required reviewers on environments only for public repositories on the Free, Pro and Team plans. This organisation is on Team and this repository is private, so the setting does not exist here. What takes its place is the environment's own secrets, its branch rule, and the ruleset on the branch itself (A9) | not created |
| A6 | Domain for develop | open | `dev.trizel.ai` is bound to the client's Vercel project today (`deploy.yml` header). Decide a domain for the Svaan project, or the move of that one, with Sai | **open question** |
| A7 | Email sender (Resend) | open | Sending domain verified for the develop site; inbound ingest domain if shipment email ingestion is turned on | not created |
| A8 | Error tracking (Sentry) | open | A project for develop, if monitoring is on in develop (TRZ-086) | optional |
| A9 | GitHub **ruleset** on `develop`, `qa` and `main` | Svaan, in `svaanglobaltech/trizel-ai` | **Before any secret is set and before `develop` is created** (section 5, step 2). Blocks force-push and deletion, requires a pull request, restricts who may create and push to the branches to the owner (the bypass list), and, once a `.github/CODEOWNERS` lands, requires the owner's review on `.github/workflows/**` and `apps/web/scripts/check-deploy-target.mjs`. A code-owner review needs a second person besides the pull request's author, since GitHub does not count an author's approval of their own pull request. The repository's only ruleset today, `BP1`, is disabled (`docs/infra/01-devops.md`) | not created |

## 2 · GitHub variables and secrets the two deploy workflows read

Set on the `develop` Environment (A5) unless the row says repository.

| Name | Kind | Read by | What it is |
|---|---|---|---|
| `VERCEL_SCOPE` | variable | `deploy.yml` | Slug of the Svaan Vercel team (A3). Unset, the guard refuses |
| `SVAAN_VERCEL_TEAM_ID` | variable | `deploy.yml` | Id (`team_…`) of A3. The guard refuses any team whose id differs, so a renamed team does not pass. Unset, the guard refuses |
| `VERCEL_TOKEN` | secret | `deploy.yml` | A Vercel token for A3, owned by a Svaan account |
| `VERCEL_ORG_ID` | secret | `deploy.yml` | The team id of A3. The guard asks Vercel which team it is and refuses `malvin-scm` |
| `VERCEL_PROJECT_ID` | secret | `deploy.yml` | The project id of A4 |
| `SVAAN_SUPABASE_ORG_ID` | variable (repository) | `supabase-deploy.yml` | The id of A1. Unset, the guard refuses |
| `SUPABASE_ACCESS_TOKEN` | secret | `supabase-deploy.yml` | A Supabase personal access token of a Svaan account in A1 |
| `SUPABASE_PROJECT_ID` | secret | `supabase-deploy.yml` | The project ref of A2. The guard asks Supabase for its organisation and region |
| `SUPABASE_DB_PASSWORD` | secret | `supabase-deploy.yml` | The database password of A2 |

`db-backup-dev.yml` also reads `AZURE_STORAGE_CONNECTION_STRING_DEV`. Its target (where the dev backups go,
and whether that is in India) is not decided here; see TRZ-087 and TRZ-323.

## 3 · Application settings in the Vercel project (A4)

Names the web app reads, grouped by what they are for. Values come from A2, A7 and A8. `NEXT_PUBLIC_*` values
are inlined into the browser bundle, so nothing secret may carry that prefix. Feature flags default as
`apps/web/config/feature-flags.config.ts` says when unset; set them explicitly per environment anyway, so a
default change in code cannot change an environment silently.

| Group | Names |
|---|---|
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLIC_KEY`), `SUPABASE_SERVICE_ROLE_KEY` (also read as `NEXT_SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_SECRET_KEY`), `SUPABASE_URL` |
| Shared secrets | `CRON_SECRET`, `SUPABASE_DB_WEBHOOK_SECRET` (every database webhook in A2 sends the same value), `VERCEL_DRAIN_SECRET` |
| Site | `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PRODUCT_NAME`, `NEXT_PUBLIC_SITE_TITLE`, `NEXT_PUBLIC_SITE_DESCRIPTION`, `NEXT_PUBLIC_DEFAULT_LOCALE`, `NEXT_PUBLIC_DEFAULT_THEME_MODE`, `NEXT_PUBLIC_THEME_COLOR`, `NEXT_PUBLIC_THEME_COLOR_DARK` |
| Sign-in methods | `NEXT_PUBLIC_AUTH_PASSWORD`, `NEXT_PUBLIC_AUTH_MAGIC_LINK`, `NEXT_PUBLIC_AUTH_OTP`, `NEXT_PUBLIC_PASSWORD_REQUIRE_UPPERCASE`, `NEXT_PUBLIC_PASSWORD_REQUIRE_NUMBERS`, `NEXT_PUBLIC_PASSWORD_REQUIRE_SPECIAL_CHARS` |
| Billing and webhooks | `NEXT_PUBLIC_BILLING_PROVIDER` (manual billing in develop, but the app reads it), `WEBHOOK_SENDER_PROVIDER` |
| Email | `MAILER_PROVIDER`, `RESEND_API_KEY`, `EMAIL_SENDER`, `EMAIL_FROM`, `SUPPORT_EMAIL`, `CONTACT_EMAIL`, `ADMIN_NOTIFICATION_EMAILS`, `NEXT_RESEND_WEBHOOK_SECRET`, `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`; if `MAILER_PROVIDER` is SMTP rather than Resend, also `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_TLS` |
| Invoice extraction | `GEMINI_API_KEY` (also read as `NEXT_GEMINI_API_KEY`) |
| Exchange rates | `OPEN_EXCHANGE_RATES_APP_ID` |
| Sign-up protection | `NEXT_PUBLIC_CAPTCHA_SITE_KEY`, `CAPTCHA_SECRET_TOKEN` |
| Monitoring | `NEXT_PUBLIC_MONITORING_PROVIDER`, `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, `GRAFANA_OTLP_URL`, `GRAFANA_AUTH`; `NEXT_PUBLIC_CLARITY_PROJECT_ID` if `NEXT_PUBLIC_ENABLE_CLARITY` is on |
| Feature flags | every `NEXT_PUBLIC_ENABLE_*` in `feature-flags.config.ts`, `NEXT_PUBLIC_HIDE_UNMATCHED_PO_SHIPMENTS`, `NEXT_PUBLIC_REALTIME_NOTIFICATIONS`, `NEXT_PUBLIC_LANGUAGE_PRIORITY` |
| Not for develop unless asked | Stripe and Lemon Squeezy (billing is manual), Keystatic, WordPress, GitHub feedback (`GITHUB_TOKEN`, `GITHUB_REPO_*`), PostHog, Plausible, Google Analytics |

**Edge-function secrets in A2** (`supabase secrets set`): `GEMINI_API_KEY` (also read as `NEXT_GEMINI_API_KEY` and
`SUPABASE_GEMINI_API_KEY`). `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase itself.

## 4 · Settings in the Supabase project (A2)

- Authentication URL configuration: site URL and redirect URLs for the develop domain (A6), the same paths
  `apps/web/supabase/config.toml` lists for local (`/auth/callback`, `/update-password`).
- Authentication: **Allow new users to sign up: on**, and the **Before User Created** hook on
  `public.trz_before_user_created`, **only after** the migrations are applied. The order and the check are in
  `docs/infra/01-devops.md`, Supabase Auth settings.
- Database webhooks: as `apps/web/supabase/scripts/setup-webhooks.sql`, each sending `SUPABASE_DB_WEBHOOK_SECRET`.
- Storage: private buckets, signed links only (TRZ-234).

## 5 · The steps, in order

1. Accounts approved (TRZ-155). Create A1 to A4. Record who holds each token in the environments runbook (TRZ-311): done, `docs/runbooks/environments.md` section 2 (Sai holds every token).
2. **Protect the environment branches (A9)**, before any secret exists and before `develop` exists: a ruleset on
   `develop`, `qa` and `main` that blocks force-push and deletion, requires a pull request, and lets only the owner
   create or push to them. Add the code-owner review on `.github/workflows/**` and
   `apps/web/scripts/check-deploy-target.mjs` as soon as there is a second person to give it. Why first: the guard
   lives in the branch it guards, so without this any write collaborator could push a copy of the workflow without
   the guard to `develop` and dispatch it.
3. **Create the `develop` environment by hand (A5)**, with its deployment-branch rule, before any dispatch. A
   dispatch that names a missing environment creates it with no branch rule. Create `qa` and `Production` the same
   way, each with its own rule, before their first dispatch.
4. Set the GitHub variables and secrets in section 2, on the environment, never on the repository (except the one
   repository variable the table names).
5. **Dry-run the guard** for both targets from a terminal, with the real ids and `GUARD_FACTS` left out so it asks
   the APIs (section 6). Both must print `may go ahead`.
6. Run the apply-and-reverse rehearsal locally on the commit about to be deployed
   (`bash domestic/scripts/apply-reverse-rehearsal.sh`). It must say `REHEARSAL VERDICT: PASS`.
7. Create the `develop` branch from that commit and push it, as the owner (the ruleset from step 2 already covers
   the name, so the branch is protected from its first push). Nothing deploys on push (TRZ-093).
8. Dispatch **Deploy Supabase Migrations & Edge Functions**, environment `develop`. Watch the guard pass, then
   the migrations apply. Confirm the domestic tables exist in A2.
9. Turn on the Auth hook (section 4) and run its check.
10. Set the application settings in section 3.
11. Dispatch **Deploy to Vercel**, environment `develop`. Watch the guard and the type gate pass.
12. Sign in on the develop domain. Record the result, and the Auth hook row, in `docs/infra/01-devops.md`.
13. **Project refs hard-coded (TRZ-081, 18 Nov 2026).** The guard now pins, in `ENVIRONMENTS`, the Supabase project refs
    each environment may apply to: `develop` to the development sandbox `trizel-dev`, `qa` to the hosted staging project
    `trizel-staging` (both in Svaan's organisation, Mumbai), and, until TRZ-085, `production` to **none**, so a dispatch of
    `production` was refused for every project until a reviewed pull request named one. Since TRZ-085 (24 Nov 2026)
    `production` is pinned to `trizel-prod` (`bhdykniqalsofypkttyg`, Mumbai, Postgres 17, point-in-time recovery 7
    days). Nothing is pushed to it until the `main` ruleset and the `Production` environment exist, and not before a
    dry run, which must also show that the `pgsodium` extension can be created there: `20250712001000` and
    `20251124204140` stop at `create extension if not exists pgsodium` without it. No migration sets a pgsodium
    security label, so none depends on the pgsodium event trigger staging has and new projects do not. The same two
    migrations read the database setting `vault.app_key` (`current_setting('vault.app_key')`): the view
    `lsp_profiles_decrypted` and the functions `encrypt_banking_details`, `update_lsp_banking_details`,
    `encrypt_ai_provider_api_key` and `decrypt_ai_provider_api_key` fail on first use without it, though the
    migrations themselves apply. So the dry run also proves that `vault.app_key` on `trizel-prod` is a usable key,
    not only that it is set: an empty or placeholder value is set too, and fails the same way on first use. Run, as
    `postgres` in the project's SQL editor:

    ```sql
    begin;
    create extension if not exists pgsodium;
    select convert_from(
             pgsodium.crypto_aead_det_decrypt(
               pgsodium.crypto_aead_det_encrypt(convert_to('vault.app_key check', 'UTF8'), convert_to('check', 'UTF8'), k.key, n.nonce),
               convert_to('check', 'UTF8'), k.key, n.nonce),
             'UTF8') = 'vault.app_key check' as vault_app_key_works
      from (select current_setting('vault.app_key')::text::bytea as key) k,
           (select pgsodium.crypto_aead_det_noncegen() as nonce) n;
    rollback;
    ```

    It must return `vault_app_key_works = t`. It encrypts and decrypts a fixed string with the key and writes nothing;
    the `rollback` also undoes the `create extension` when pgsodium was not installed yet. It stops with
    `unrecognized configuration parameter "vault.app_key"` when the key is not set, and with
    `pgsodium_crypto_aead_det_encrypt: invalid key` when it is empty, a placeholder, or the wrong length.
    **The key's form:** 32 random bytes, written as `\x` followed by 64 hex characters, because the code reads it with
    `current_setting('vault.app_key')::text::bytea`. **How it is set:** Sai generates it (for example
    `openssl rand -hex 32`, or `select pgsodium.crypto_aead_det_keygen()`), sets it as `postgres` with
    `alter database postgres set vault.app_key = '\x…'`, opens a new connection (the setting applies to new
    sessions only) and runs the check again. Set it once, before any banking details or AI provider keys are
    stored: a different key later cannot read what the first one encrypted. It is a key: its value goes in the
    project only, never in this file, a pull request or a chat. Refs are
    identifiers, not secrets. The organisation id and the Vercel team id are still read from the variables `SVAAN_SUPABASE_ORG_ID`
    and `SVAAN_VERCEL_TEAM_ID`; hard-coding those is still open and is the same kind of change.
    **Staging is the `qa` environment:** GitHub Environment `qa`, branch `qa`, project `trizel-staging`.

---

## 6 · The deploy guard

`apps/web/scripts/check-deploy-target.mjs` runs first in both deploy workflows and refuses unless the run is in
`svaanglobaltech/trizel-ai`, `GITHUB_REF` is the chosen environment's branch (`refs/heads/develop`, `qa`, `main`;
a tag of the same name is refused), and the target is Svaan's own: the Vercel team that `VERCEL_ORG_ID` resolves to
has the id in `SVAAN_VERCEL_TEAM_ID`, and its slug equals `VERCEL_SCOPE`, which is not `malvin-scm`; the Supabase
project belongs to `SVAAN_SUPABASE_ORG_ID` and runs in `ap-south-1`. A fact it cannot establish refuses. Inside
GitHub Actions it ignores `GUARD_FACTS` and always asks the APIs. Its unit tests are
`apps/web/scripts/__tests__/check-deploy-target.test.ts`.

To run it by hand (step 5), read the token without echoing it, so it stays out of the terminal and shell history:

```bash
read -rs SUPABASE_ACCESS_TOKEN && export SUPABASE_ACCESS_TOKEN
```

```bash
DEPLOY_TARGET=supabase DEPLOY_ENVIRONMENT=develop GITHUB_REPOSITORY=svaanglobaltech/trizel-ai GITHUB_REF=refs/heads/develop \
  SUPABASE_PROJECT_ID=<ref> SVAAN_SUPABASE_ORG_ID=<org id> node apps/web/scripts/check-deploy-target.mjs
```

The Vercel run is the same with `read -rs VERCEL_TOKEN`, `DEPLOY_TARGET=vercel`, `VERCEL_ORG_ID`, `VERCEL_SCOPE` and
`SVAAN_VERCEL_TEAM_ID`.

**No approval step.** The guard job names the environment, so that it reads the same secrets the deploy will,
and the guard run therefore appears in the environment's deployment history beside the deploy. There is no
required reviewer to ask: the plan does not offer one on a private repository (A5). Anyone with write access to
the repository can dispatch either workflow. What they can dispatch is the workflow as it stands on the
environment's own branch, which changes only through a reviewed pull request (A9), against secrets only that
branch can read (A5). Who holds write access is therefore part of the control: keep it to the people the
environments runbook names (TRZ-311).

**Dry run, 13 Nov 2026**, with `GUARD_FACTS` in place of the API lookups (no account, no network):

| Case | Result |
|---|---|
| Vercel, develop, Svaan team | may go ahead |
| Vercel, the workflow as inherited (scope `malvin-scm`) | refused, twice: the scope and the resolved team |
| Vercel, scope changed but `VERCEL_ORG_ID` still the client's team | refused: the resolved team |
| Vercel, a team renamed to match the scope, with another id | refused: the team id |
| Vercel, dispatched on a tag named `develop` | refused: the ref is not a branch |
| Vercel, run in a fork | refused: the repository |
| Vercel, `Production` dispatched from `develop` | refused: the branch is not `main` |
| Vercel, no variables set (today) | refused: scope and org id unset |
| Supabase, develop, Svaan organisation in Mumbai | may go ahead |
| Supabase, a project in another organisation | refused: the organisation |
| Supabase, a Svaan project outside Mumbai | refused: the region |
| Supabase, no secrets set (today) | refused: project, organisation and region unknown |

## 7 · The rehearsal on the tip, 13 Nov 2026

`bash domestic/scripts/apply-reverse-rehearsal.sh` on `domestic/phase-1a` at `3d529574` (local
`supabase/postgres:15.8.1.060`): **`REHEARSAL VERDICT: FAIL`**, on one step only.

This ran on Postgres 15, the image the rehearsal script uses, while A2 is created on Postgres 17. It is not a
rehearsal on the target major version; step 6 of section 5 must be re-run on a 17 image before the first apply.

- Passed: 502 platform migrations applied; the 105 domestic migrations applied with none failed; the reverse ran
  clean; the platform reference rows came back to the baseline; the GRANT-BRIDGE remedy restored exactly the 10
  declared privileges; the re-apply was identical to the first apply.
- Red: step 6, **19 schema differences the reverse did not explain**. Every one shown is on
  `public.invitations` or `public.vendor_invitations`: the platform's `invitations_update` and
  `vendor_invitations_shipper_all` policies and the table-level SELECT and UPDATE on `invitations`, which
  `dom135` (TRZ-032) and `dom138` (TRZ-316) replaced with narrower policies and per-column grants. Their reverses
  deliberately do not put the broader originals back (the `dom138` header says why), and the rehearsal has no
  declaration for that yet.

This is not caused by TRZ-249, which changes no migration. Before step 6 of section 5 it must say PASS: either the
two reverses declare what they leave, or the rehearsal's tolerance learns that kind of change. That is a separate
change to the rehearsal, owned with the clean room.
