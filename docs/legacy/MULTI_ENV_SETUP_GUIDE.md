# Multi-Environment Setup Guide

This document covers the manual configuration steps for setting up Dev, QA, and Production environments for Trizel across Vercel, Supabase, and Cloudflare.

## Environment Overview

| Environment | Branch    | Domain           | Supabase Project | Vercel Environment          |
|-------------|-----------|------------------|------------------|-----------------------------|
| Development | `develop` | dev.trizel.ai    | trizel-dev       | Preview (branch-linked)     |
| QA          | `qa`      | qa.trizel.ai     | trizel-qa        | QA (custom environment)     |
| Production  | `main`    | trizel.ai        | trizel-prod      | Production                  |

## 1. Supabase Setup

### 1.1 Create Projects

Create **3 separate Supabase projects** (all in Sydney / ap-southeast-2 region):

1. **trizel-dev** — repurpose the existing project (`fdzlhlgcytfcmgyelgme`)
2. **trizel-qa** — create new project at [database.new](https://database.new)
3. **trizel-prod** — create new project at [database.new](https://database.new)

For each new project:
- Organization: Malvin SCM
- Region: Southeast Asia (Sydney) `ap-southeast-2`
- Plan: Free tier for QA, Pro for Production
- Save the database password securely

### 1.2 Apply Migrations to Each Project

After creating QA and Prod projects, apply the existing migrations:

```bash
# Link and push to QA
cd apps/web
supabase link --project-ref <QA_PROJECT_REF>
supabase db push

# Link and push to Prod
supabase link --project-ref <PROD_PROJECT_REF>
supabase db push
```

### 1.3 Deploy Edge Functions

For each project:

```bash
supabase link --project-ref <PROJECT_REF>
supabase functions deploy process-incoming-emails --no-verify-jwt
supabase functions deploy process-invoice --no-verify-jwt
supabase functions deploy process-pending-invoices --no-verify-jwt
```

### 1.4 Configure Edge Function Secrets

Set environment-specific secrets on each project via Dashboard → Edge Functions → Secrets. Each project gets its own keys — nothing shared.

| Secret                         | Dev               | QA                | Prod              |
|--------------------------------|-------------------|-------------------|--------------------|
| `GEMINI_API_KEY`               | Dev Gemini key    | QA Gemini key     | Prod Gemini key    |
| `SUPABASE_SERVICE_ROLE_KEY`    | auto-set          | auto-set          | auto-set           |

### 1.5 Configure Auth Settings

For each project, go to Dashboard → Authentication → URL Configuration:

| Setting              | Dev                        | QA                       | Prod               |
|----------------------|----------------------------|--------------------------|---------------------|
| Site URL             | `https://dev.trizel.ai`    | `https://qa.trizel.ai`   | `https://trizel.ai` |
| Redirect URLs        | `https://dev.trizel.ai/**` | `https://qa.trizel.ai/**`| `https://trizel.ai/**` |

### 1.6 Configure Supabase Auth SMTP (Resend)

Supabase sends auth emails (confirmation, password reset, magic links, invitations) via its built-in email service by default, which has strict rate limits. Configure custom SMTP via Resend for each project.

**Prerequisites**: Verify `dev.trizel.ai`, `qa.trizel.ai`, and `trizel.ai` domains in Resend first (DNS records in Cloudflare must be green).

For each project, go to **Dashboard → Project Settings → Authentication → SMTP Settings → Enable Custom SMTP**:

| Setting              | Dev                              | QA                             | Prod                         |
|----------------------|----------------------------------|--------------------------------|------------------------------|
| Sender email         | `noreply@dev.trizel.ai`          | `noreply@qa.trizel.ai`        | `noreply@trizel.ai`          |
| Sender name          | `Trizel (Dev)`                   | `Trizel (QA)`                  | `Trizel`                     |
| Host                 | `smtp.resend.com`                | `smtp.resend.com`              | `smtp.resend.com`            |
| Port                 | `465`                            | `465`                          | `465`                        |
| Username             | `resend`                         | `resend`                       | `resend`                     |
| Password             | Dev Resend API key               | QA Resend API key              | Prod Resend API key          |
| Minimum interval     | `30`                             | `30`                           | `30`                         |

> **Note**: Resend SMTP uses your API key as the password. The username is always `resend`. This ensures all auth emails (confirmations, password resets, magic links, invitations) are sent from your verified domain with proper SPF/DKIM.

### 1.7 Configure Email Templates

Upload custom email templates (from `apps/web/supabase/templates/`) to each project:
- Dashboard → Authentication → Email Templates
- Update URLs in templates to match the environment's domain (e.g. `https://dev.trizel.ai/auth/callback` for Dev)

### 1.8 Note Project References

Record these for GitHub Secrets:

| Secret Name                  | Value                          |
|------------------------------|--------------------------------|
| `SUPABASE_PROJECT_ID_DEV`   | `fdzlhlgcytfcmgyelgme`        |
| `SUPABASE_PROJECT_ID_QA`    | `<new QA project ref>`         |
| `SUPABASE_PROJECT_ID_PROD`  | `<new Prod project ref>`       |

---

## 2. Vercel Setup

### 2.1 Project Configuration

Use a **single Vercel project** with branch-based environments.

Go to Project → Settings → General:
- Root Directory: `apps/web`
- Framework Preset: Next.js
- Build Command: `cd ../.. && pnpm build --filter web`
- Install Command: `pnpm install --frozen-lockfile`

### 2.2 Create Environments

Vercel Pro allows 1 custom environment. We use it for QA, and leverage Preview for Dev.

**Production** (built-in):
- Branch: `main`
- Domain: `trizel.ai`, `www.trizel.ai`
- Auto-deploy: Yes

**QA** (custom environment):
- Go to Settings → Environments → Create Environment
- Name: `QA`
- Branch: `qa`
- Domain: `qa.trizel.ai`
- Auto-deploy: Yes

**Dev** (Preview, branch-linked):
- Go to Settings → Domains → Add `dev.trizel.ai`
- Set **Git Branch** to `develop`
- Preview env vars apply to `develop` and all `feature/*` branches
- Auto-deploy: Yes (all non-production branches get preview deployments)

> **Note**: Preview environment variables are shared across `develop` and feature branches. This is the correct behavior since feature branches target `develop` and should use the same Dev Supabase/Resend/Gemini credentials.

### 2.3 Environment Variables

Set these per environment in Vercel → Settings → Environment Variables.

**For each environment**, set:

Every environment must have its own set of credentials — nothing shared.

| Variable                            | Dev (develop)              | QA (qa)                    | Prod (main)                |
|-------------------------------------|----------------------------|----------------------------|----------------------------|
| **Supabase**                        |                            |                            |                            |
| `NEXT_PUBLIC_SUPABASE_URL`          | Dev project URL            | QA project URL             | Prod project URL           |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`     | Dev anon key               | QA anon key                | Prod anon key              |
| `SUPABASE_SERVICE_ROLE_KEY`         | Dev service role key       | QA service role key        | Prod service role key      |
| `SUPABASE_DB_WEBHOOK_SECRET`        | Dev webhook secret         | QA webhook secret          | Prod webhook secret        |
| **App Config**                      |                            |                            |                            |
| `NEXT_PUBLIC_SITE_URL`              | `https://dev.trizel.ai`    | `https://qa.trizel.ai`    | `https://trizel.ai`        |
| `NEXT_PUBLIC_ENABLE_SIGNUP`         | `true`                     | `true`                     | `false`                    |
| **AI / Gemini**                     |                            |                            |                            |
| `NEXT_GEMINI_API_KEY`               | Dev Gemini key             | QA Gemini key              | Prod Gemini key            |
| `GEMINI_API_KEY`                    | Dev Gemini key             | QA Gemini key              | Prod Gemini key            |
| **Email (Resend)**                  |                            |                            |                            |
| `MAILER_PROVIDER`                   | `resend`                   | `resend`                   | `resend`                   |
| `RESEND_API_KEY`                    | Dev Resend key             | QA Resend key              | Prod Resend key            |
| `NEXT_RESEND_WEBHOOK_SECRET`        | Dev webhook secret         | QA webhook secret          | Prod webhook secret        |
| `EMAIL_SENDER`                      | `Trizel Dev <noreply@dev.trizel.ai>` | `Trizel QA <noreply@qa.trizel.ai>` | `Trizel <noreply@trizel.ai>` |
| `CONTACT_EMAIL`                     | `dev@malvinscm.com`        | `qa@malvinscm.com`        | `support@trizel.ai`        |
| **Observability**                   |                            |                            |                            |
| `SENTRY_AUTH_TOKEN`                 | Dev Sentry token           | QA Sentry token            | Prod Sentry token          |
| `NEXT_PUBLIC_SENTRY_DSN`            | Dev Sentry DSN             | QA Sentry DSN              | Prod Sentry DSN            |
| `NEXT_PUBLIC_ENABLE_CLARITY`        | `false`                    | `false`                    | `true`                     |
| `NEXT_PUBLIC_CLARITY_PROJECT_ID`    | —                          | —                          | Prod Clarity ID            |
| **Other**                           |                            |                            |                            |
| `OPEN_EXCHANGE_RATES_APP_ID`        | Dev OXR app ID             | QA OXR app ID              | Prod OXR app ID            |

### 2.4 Domain Configuration

Go to Project → Settings → Domains and add:

- `trizel.ai` → Production
- `www.trizel.ai` → Production (redirect to `trizel.ai`)
- `qa.trizel.ai` → QA environment
- `dev.trizel.ai` → Development/Preview

---

## 3. Resend Email Setup

Resend handles transactional emails (invitations, vendor/customer notifications, etc.).

Each environment gets its own Resend domain, API key, and webhook — no sharing.

### 3.1 Register Domains in Resend

Sign up at [resend.com](https://resend.com), then add **3 separate domains**:

| Environment | Domain            | Sender Address                |
|-------------|-------------------|-------------------------------|
| Dev         | `dev.trizel.ai`   | `noreply@dev.trizel.ai`      |
| QA          | `qa.trizel.ai`    | `noreply@qa.trizel.ai`       |
| Prod        | `trizel.ai`       | `noreply@trizel.ai`          |

For each domain: **Domains** → **Add Domain** → enter the domain above.

### 3.2 Add DNS Records in Cloudflare

Each domain produces its own set of DNS records. Add all of them in Cloudflare:

**For `trizel.ai` (Production):**

| Type  | Name                        | Value              | Purpose              |
|-------|-----------------------------|--------------------|----------------------|
| TXT   | `_resend`                   | (from Resend)      | Domain verification  |
| TXT   | (SPF)                       | (from Resend)      | SPF                  |
| CNAME | `resend._domainkey`         | (from Resend)      | DKIM                 |
| TXT   | `_dmarc`                    | `v=DMARC1; p=none;`| DMARC                |

**For `dev.trizel.ai` (Dev):**
- Same record types, different values — copy from Resend dashboard for the `dev.trizel.ai` domain

**For `qa.trizel.ai` (QA):**
- Same record types, different values — copy from Resend dashboard for the `qa.trizel.ai` domain

### 3.3 Create Separate API Keys

Go to **API Keys** → **Create API Key** — one per environment, each restricted to its own domain:

| Key Name         | Restricted to Domain | Used In     |
|------------------|----------------------|-------------|
| `trizel-dev`     | `dev.trizel.ai`      | Dev Vercel  |
| `trizel-qa`      | `qa.trizel.ai`       | QA Vercel   |
| `trizel-prod`    | `trizel.ai`          | Prod Vercel |

### 3.4 Configure Webhooks

Resend uses Svix for webhook signing. The signing secret is **provided by Resend** when you create the webhook — do NOT generate your own.

For each environment, go to **Resend Dashboard → Webhooks → Add Webhook**:

1. Enter the endpoint URL
2. Select the `email.received` event
3. Save — Resend provides a signing secret starting with `whsec_...`
4. Store that secret as `NEXT_RESEND_WEBHOOK_SECRET` in Vercel for that environment

| Environment | Endpoint URL                                  | Secret (from Resend)          |
|-------------|-----------------------------------------------|-------------------------------|
| Dev         | `https://dev.trizel.ai/api/email/ingest`      | `whsec_...` → Vercel Preview  |
| QA          | `https://qa.trizel.ai/api/email/ingest`       | `whsec_...` → Vercel QA       |
| Prod        | `https://trizel.ai/api/email/ingest`          | `whsec_...` → Vercel Prod     |

> **Important**: The app verifies Svix signatures using HMAC-SHA256. Using a self-generated secret (e.g. `openssl rand`) will cause signature verification to fail with 401 Unauthorized.

---

## 4. Cloudflare DNS Setup

### 3.1 DNS Records

In Cloudflare dashboard for `trizel.ai`, add CNAME records pointing to Vercel:

| Type  | Name  | Target                   | Proxy |
|-------|-------|--------------------------|-------|
| CNAME | `@`   | `cname.vercel-dns.com`   | DNS only (grey cloud) |
| CNAME | `www` | `cname.vercel-dns.com`   | DNS only (grey cloud) |
| CNAME | `dev` | `cname.vercel-dns.com`   | DNS only (grey cloud) |
| CNAME | `qa`  | `cname.vercel-dns.com`   | DNS only (grey cloud) |

> **Important**: Use "DNS only" (grey cloud) mode for Vercel domains. Cloudflare proxy can interfere with Vercel's SSL and edge routing.

### 3.2 SSL/TLS Settings

- SSL/TLS mode: Full (strict)
- Always Use HTTPS: On
- Minimum TLS Version: 1.2

---

## 5. GitHub Configuration

### 4.1 Create Branches

```bash
# Create develop branch from main
git checkout main
git pull origin main
git checkout -b develop
git push -u origin develop

# Create qa branch from main
git checkout main
git checkout -b qa
git push -u origin qa
```

### 4.2 GitHub Secrets

Go to Repository → Settings → Secrets and variables → Actions.

**Repository-level secrets** (shared across all environments):

| Secret                         | Description                          |
|--------------------------------|--------------------------------------|
| `VERCEL_ORG_ID`               | Vercel team/org ID                   |
| `VERCEL_PROJECT_ID`           | Vercel project ID                    |
| `VERCEL_TOKEN`                | Vercel API token                     |
| `SUPABASE_ACCESS_TOKEN`       | Supabase personal access token       |

**Environment-specific secrets** (set per GitHub Environment):

Create 3 GitHub Environments: `development`, `qa`, `production`.

For each environment:

| Secret                         | Value                                |
|--------------------------------|--------------------------------------|
| `SUPABASE_PROJECT_ID`         | Environment-specific project ref     |
| `SUPABASE_DB_PASSWORD`        | Environment-specific DB password     |
| `SUPABASE_SERVICE_ROLE_KEY`   | Environment-specific service role key|
| `SUPABASE_DB_WEBHOOK_SECRET`  | Environment-specific webhook secret  |

Also set per-environment secrets for CI (used in `deploy.yml`):

| Secret                         | Value                                |
|--------------------------------|--------------------------------------|
| `SUPABASE_PROJECT_ID_DEV`     | Dev Supabase project ref             |
| `SUPABASE_PROJECT_ID_QA`     | QA Supabase project ref              |
| `SUPABASE_PROJECT_ID_PROD`   | Prod Supabase project ref            |

### 4.3 Branch Protection Rules

Go to Repository → Settings → Branches → Add rule:

These rulesets have been created via GitHub API:

**Production** (`main`):
- Require pull request before merging (0 approvals currently)
- Require status checks: `ʦ TypeScript`, `🔒 Security Audit`
- Require branches to be up to date
- No deletion, no force push
- Code quality checks + Copilot code review enabled

**QA** (`qa`):
- Require pull request before merging (0 approvals currently)
- Require status checks: `ʦ TypeScript`
- No deletion, no force push

**Develop** (`develop`):
- No PR required (direct push allowed for development velocity)
- No deletion, no force push

> **TODO (when team grows)**: Update `required_approving_review_count` to `1` for both Production and QA rulesets. Go to Repository → Settings → Rules → edit each ruleset → Pull Request → Required approvals.

---

## 6. Branching Strategy

```
feature/* ──→ develop ──→ qa ──→ main
                │            │        │
                ▼            ▼        ▼
           dev.trizel.ai  qa.trizel.ai  trizel.ai
           (Dev Supabase) (QA Supabase) (Prod Supabase)
```

### Workflow

1. **Feature development**: Create `feature/*` branch from `develop`, PR back to `develop`
2. **Dev testing**: Merged features auto-deploy to `dev.trizel.ai`
3. **QA release**: Create PR from `develop` → `qa`, auto-deploys to `qa.trizel.ai`
4. **Production release**: Create PR from `qa` → `main`, auto-deploys to `trizel.ai`

### Hotfix

For urgent production fixes:
1. Create `hotfix/*` branch from `main`
2. PR to `main` (deploy to prod)
3. Backport: merge `main` → `qa` → `develop`

---

## 7. Post-Setup Checklist

- [ ] Supabase: Dev project exists and migrations are current
- [ ] Supabase: QA project created in Sydney, migrations applied
- [ ] Supabase: Prod project created in Sydney, migrations applied
- [ ] Supabase: Edge functions deployed to all 3 projects
- [ ] Supabase: Auth URLs configured per environment
- [ ] Supabase: Email templates uploaded to QA and Prod
- [ ] Vercel: QA custom environment created
- [ ] Vercel: Environment variables set for all 3 environments
- [ ] Vercel: Domains configured (trizel.ai, qa.trizel.ai, dev.trizel.ai)
- [ ] Cloudflare: DNS CNAME records added for all subdomains
- [ ] GitHub: `develop` and `qa` branches created
- [ ] GitHub: Repository secrets configured
- [ ] GitHub: Environment secrets configured
- [ ] GitHub: Branch protection rules set
- [ ] Test: Push to `develop` → verify dev.trizel.ai deploys
- [ ] Test: PR to `qa` → verify qa.trizel.ai deploys
- [ ] Test: PR to `main` → verify trizel.ai deploys
- [ ] Test: Migration change on `develop` → verify Dev DB updated
