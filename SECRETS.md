# Secrets in this repository

**AT-WEBQ-003 · TRZ-HYG lane · 23 August 2026.**

Every credential, key, token and connection string in the repository: what it
is, whether it is live or a placeholder, where it should live instead, and
whether it has ever been committed. Produced by reading every tracked file
with `scripts/scan-secrets.sh`, not by sampling.

## How to reproduce this, and why you may believe it

```bash
scripts/scan-secrets.sh --self-test    # prove the scan can find something
scripts/scan-secrets.sh                # then, and only then, trust a clean run
scripts/scan-secrets.sh --history      # every blob in every commit
```

`gitleaks` is not installed on the build machines, and a verification script
may only read inputs that are in the repository, so the scanner is in the
repository. It carries 19 detectors and an allowlist
(`scripts/secret-scan-allowlist.txt`) in which every entry states its reason
and its date.

**Rule 12: the check was made to fail on purpose before it was believed.**

| Check | Made red how | What it said |
|---|---|---|
| `--self-test` | plants one canary credential per detector | **first run FAILED: 6 of 17 detectors did not fire.** The field delimiter in the detector table was `\|`, which is also regex alternation, so every pattern containing `(live\|test)` had been silently truncated. Fixed; second run: all 17 red on purpose |
| `--scan` end to end | canary file left in the tree | 62 findings, versus 0 on the clean tree |
| `--history` | a credential committed on a scratch branch, then deleted from the tip | `--scan` on the tip reported **0 findings, clean**, while `--history` found `AIzaSyD-HISTORYCANARY...` one commit back. This is exactly the shape of BLK-06 and it is why deleting a key is not rotating it |

Current state of the tracked tree: **0 findings, 45 allowlisted, 4,468 files,
19 detectors.** Current state of history: **0 findings across 11 commits.**

---

## A · Values that are in the repository today

| # | Value | Where | Live? | Committed? | Where it should live |
|---|---|---|---|---|---|
| A1 | `NEXT_GEMINI_API_KEY` (Google Gemini) | `apps/web/start-supabase-with-env.sh` | **LIVE until rotated** | **Not in this repo's history** (all 11 commits scanned, no `AIza` value; the first commit already carried SVaaN's redaction). **Yes in Malvin's upstream history** | Not in any file. Now read from `apps/web/supabase/.env.local` (gitignored) or the shell |
| A2 | `SUPABASE_SECRET_KEY` = `sb_secret_N7UN…vz` | `apps/web/.env.development`, `apps/web/.env.test`, 5 specs in `apps/e2e/tests/`, 1 planning doc | Local stack only | Yes, deliberately | Stays. Local Supabase, loopback only. See "open verifications" |
| A3 | `NEXT_PUBLIC_SUPABASE_PUBLIC_KEY` = `sb_publishable_ACJW…aH` | `.env.development`, `.env.test` | Local stack only | Yes | Stays. Publishable by design |
| A4 | `SUPABASE_DB_WEBHOOK_SECRET` = `WEBHOOKSECRET` | `.env.development`, `.env.test` | Dev/test only | Yes | Stays for local. **In production it must come from the platform store**, and the CI workflow already reads `secrets.SUPABASE_DB_WEBHOOK_SECRET`. The word itself is guessable and must never be promoted |
| A5 | `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` = `pk_test_51K9cWK…sf` | `.env.test` | Live Stripe **test** mode | Yes | Stays. Publishable keys are public; this one is test mode |
| A6 | `NEXT_PUBLIC_SENTRY_DSN` = `https://043c…@o45108…ingest.de.sentry.io/…` | `.env.production` | **Live** | Yes | Stays. A DSN is public by design (it ships to the browser). It is an ingest endpoint, so junk events can be posted to it; that is the accepted Sentry model |
| A7 | `NEXT_PUBLIC_SUPABASE_URL` = `https://fdzlhlgcytfcmgyelgme.supabase.co` | `.env.production` | **Live project** | Yes | Stays. Public, but it names the production project: any leaked service key is immediately usable against it |
| A8 | `NEXT_PUBLIC_CLARITY_PROJECT_ID` = `ugyq0v5qy0` | `.env.example` | Live | Yes | Stays. Public analytics id |
| A9 | `postgres:postgres@127.0.0.1:54322` | 4 docs, 1 sample SQL, `packages/mcp-server/src/tools/database.ts` | Local only | Yes | Stays. Supabase CLI's fixed local superuser on a loopback port |
| A10 | dbdev anon JWT for `api.database.dev` | `apps/web/supabase/tests/database/00000-dbdev.sql` | Live, third party | Yes | Stays. Vendored verbatim from Supabase's own dbdev installer; published publicly by Supabase, not Trizel's credential |
| A11 | `your-webhook-secret`, `re_xxxxxxxxxxxxx`, `sk_live_...` and 14 similar | 8 docs, `apps/dev-tool` env-editor hints, `.env*.example` | Placeholders | Yes | Stays. Not values |

**Nothing else.** No AWS key, no GitHub token, no Slack token, no Anthropic or
OpenAI key, no PEM private key, no Azure connection string, no live Stripe
secret key, no Resend key, no SendGrid key anywhere in the tracked tree or in
any of the 11 commits.

**No untracked `.env` file exists on disk either** (`apps/web/.env.local`,
`apps/web/supabase/.env` and `apps/web/supabase/.env.local` are all absent),
so there is no local-only live credential in this checkout to move.

## B · Secrets the code needs at runtime and which are correctly absent

Referenced by name, never carried as a value. Each needs a home before the
service that uses it goes live.

| Variable | Used by | Belongs in |
|---|---|---|
| `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` / `NEXT_SUPABASE_SERVICE_ROLE_KEY` | `packages/supabase/src/get-secret-key.ts`, `supabase/functions/process-invoice`, `scripts/import-keystatic-posts.mjs` | Vercel env (Production/Preview) + Supabase Edge Function secrets |
| `SUPABASE_DB_WEBHOOK_SECRET` | `app/api/db/webhook/route.ts`, `app/api/invoices/trigger-validation/route.ts` | Vercel env + every Supabase DB webhook definition (`supabase/scripts/setup-webhooks.sql`). Both routes refuse to run without it; there is no default (TRZ-100, 3 Nov 2026). `SUPABASE_WEBHOOK_SECRET` is no longer read anywhere |
| `NEXT_GEMINI_API_KEY` / `GEMINI_API_KEY` | `supabase/functions/process-invoice` | Supabase Edge Function secrets. **A1 must be rotated first** |
| `RESEND_API_KEY`, `NEXT_RESEND_WEBHOOK_SECRET` | mailer, `app/api/email/ingest/route.ts` | Vercel env |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | `packages/billing/stripe` | Vercel env; already wired as GitHub Actions secrets for CI |
| `LEMON_SQUEEZY_SECRET_KEY`, `LEMON_SQUEEZY_SIGNING_SECRET` | `packages/billing/lemon-squeezy` | Only if that provider is chosen. Currently unused |
| `CRON_SECRET` | 5 `app/api/cron/*` routes, all 5 Vercel crons in `vercel.json` | Vercel env. Without it every cron route is open |
| `CAPTCHA_SECRET_TOKEN` | `packages/features/auth/.../verify-captcha.tsx` | Vercel env |
| `KEYSTATIC_GITHUB_TOKEN`, `KEYSTATIC_GITHUB_CLIENT_ID`, `KEYSTATIC_GITHUB_CLIENT_SECRET`, `KEYSTATIC_SECRET` | CMS, only under GitHub storage mode | Vercel env. Storage is `local` today, so unused |
| `GRAFANA_AUTH`, `GRAFANA_OTLP_URL`, `VERCEL_DRAIN_SECRET` | `app/api/log-drain/route.ts` | Vercel env |
| `EMAIL_USER`, `EMAIL_PASSWORD` | nodemailer | Vercel env. Empty in dev; nodemailer is mocked by `lib/dev-mock-modules.ts` |
| `TOTP_SECRET`, `MFA_SECRET` | `apps/e2e` MFA helpers | e2e runner env |
| `OPEN_EXCHANGE_RATES_APP_ID` | exchange-rate cron | Vercel env |
| `SENDGRID_API_KEY`, `EXCHANGE_RATE_API_KEY`, `OPENAI_API_KEY`, `S3_*`, `SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN`, `SUPABASE_AUTH_EXTERNAL_APPLE_SECRET` | documentation and the stock `supabase/config.toml` template only | Nowhere. Not wired to anything in this app |

## C · CI secrets (GitHub Actions)

All seven workflows reference secrets by `${{ secrets.NAME }}`. **No workflow
carries an inline value.** This part of the estate is already correct.

`SUPABASE_DB_URL_DEV`, `AZURE_STORAGE_CONNECTION_STRING_DEV`,
`SUPABASE_PROJECT_ID`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`,
`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_WEBHOOK_SECRET`,
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VERCEL_ORG_ID`,
`VERCEL_PROJECT_ID`, `VERCEL_TOKEN`, `NOTION_API_KEY`, `GITHUB_TOKEN`.

Two carry a database and a blob store outright (`SUPABASE_DB_URL_DEV`,
`AZURE_STORAGE_CONNECTION_STRING_DEV`) and are the highest-value items in the
estate. Their rotation cadence is unset.

## D · What was moved, without a founder action

| Change | File |
|---|---|
| `start-supabase-with-env.sh` no longer holds a value of any kind. It reads `NEXT_GEMINI_API_KEY` from the environment or from `supabase/.env.local` (gitignored) and **fails closed** with instructions if it is absent. It also stopped echoing the first 20 characters of the key, which for an `AIza` key is most of the identifying prefix; it now prints only the length | `apps/web/start-supabase-with-env.sh` |
| `.gitignore` said "`.env.development`, `.env.production`, `.env.test` are tracked (non-secret config only)". That was **false**: two of them carry `SUPABASE_SECRET_KEY`. A false guarantee is how the next real key gets committed under it. Corrected, with the reason | `.gitignore` |
| The `SUPABASE_SECRET_KEY` line in both env files now states what it is, why it is committed, and that a hosted key must never join it | `apps/web/.env.development`, `apps/web/.env.test` |
| A repeatable scan with a self-test, plus a reasoned allowlist | `scripts/scan-secrets.sh`, `scripts/secret-scan-allowlist.txt` |

## E · What needs the founder, and stops here

1. **Rotate the Gemini API key at Google (BLK-06).** Google AI Studio or the
   GCP console for the project that issued it: delete the key beginning
   `AIza`, issue a replacement, put the replacement in Supabase Edge Function
   secrets and in each developer's `apps/web/supabase/.env.local`. The key is
   in Malvin's upstream git history, so it stays live until this is done, and
   nothing an engineer can do in this repository changes that. Removing the
   line reduced exposure; it did not remediate.
2. **A managed secret store account.** The task asks for secrets to move "to
   the vault". There is no vault. In practice the store this app already
   implies is Vercel environment variables plus Supabase Edge Function
   secrets plus GitHub Actions secrets, and all three need the founder's
   accounts. Until then, table B has nowhere to point that is not a person's
   laptop.
3. **A rotation cadence for the 14 CI secrets in table C**, in particular
   `SUPABASE_DB_URL_DEV` and `AZURE_STORAGE_CONNECTION_STRING_DEV`.
4. **Was Malvin's repository ever public, or shared beyond the team?** That
   decides whether A1 is "rotate at leisure" or "rotate today", and only the
   founder can ask.

## F · Open verifications, stated rather than assumed

- **A2 is classified as a local-stack key on in-repo evidence, not on a
  measurement.** It only ever appears beside `127.0.0.1:54321` / `:64321`,
  the e2e suite names it `LOCAL_KEY` / `LOCAL_SERVICE_KEY`, and the repo's own
  2026-03-15 security scan reached the same conclusion. The decisive check is
  `supabase status` against a fresh local stack, and **neither the Supabase
  CLI nor Docker is installed on the build machines**, so it was not run.
- **The five `apps/e2e` specs still hard-code A2.** They were left alone
  deliberately: `apps/e2e/playwright.config.ts` calls `dotenvConfig()` with no
  path, so it loads `apps/e2e/.env`, which does not exist. Moving the value to
  `process.env` would therefore break the suite unless the config is changed
  too, and the suite cannot be run on this machine to prove it still passes.
  The fix is small and should be done by whoever can run it: add
  `dotenvConfig({ path: '../web/.env.test' })` to the config, then read
  `process.env.SUPABASE_SECRET_KEY` in the five specs.
- **`AT-WEBQ-004` (the pre-commit hook and the CI gate) is not done.** The
  scanner is the half that has to exist first; wiring it into a hook and a
  workflow is the next task and belongs with whoever owns CI.
