# External Integrations

**Analysis Date:** 2026-03-25

## APIs & External Services

### Supabase (Primary Backend)
- **Purpose:** Database, authentication, storage, edge functions, realtime
- **SDK:** `@supabase/supabase-js` 2.93.1
- **Client wrappers:** `packages/supabase/src/clients/`
  - `server-client.ts` - RLS-protected server client
  - `server-admin-client.ts` - Service role client (bypasses RLS)
- **Auth vars:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- **Local config:** `apps/web/supabase/config.toml` (ports 54321-54327)

### Google Gemini AI
- **Purpose:** Invoice data extraction from PDFs and email attachments
- **Model:** `gemini-2.5-flash` via REST API (no SDK, direct HTTP calls)
- **Integration points:**
  - `apps/web/supabase/functions/process-invoice/index.ts` - PDF invoice extraction
  - `apps/web/supabase/functions/process-incoming-emails/index.ts` - Email attachment extraction
- **Auth:** `GEMINI_API_KEY` / `NEXT_GEMINI_API_KEY` / `SUPABASE_GEMINI_API_KEY`
- **Per-account API keys:** Supports account-level custom API keys stored in DB (provider: `gemini`)

### Stripe (Billing)
- **Purpose:** Payment processing, subscriptions
- **SDK:** `stripe` 20.2.0 (server), `@stripe/stripe-js` 8.6.4 / `@stripe/react-stripe-js` 5.5.0 (client)
- **Package:** `packages/billing/stripe/`
- **Webhook:** `apps/web/app/api/billing/webhook/route.ts`
- **Auth vars:** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`

### LemonSqueezy (Alternative Billing)
- **Purpose:** Alternative payment processor
- **Package:** `packages/billing/lemon-squeezy/`
- **Auth vars:** `LEMON_SQUEEZY_SECRET_KEY`, `LEMON_SQUEEZY_SIGNING_SECRET`, `LEMON_SQUEEZY_STORE_ID`

### Open Exchange Rates
- **Purpose:** Currency exchange rate data for freight invoicing
- **Integration point:** `apps/web/app/api/cron/refresh-exchange-rates/route.ts`
- **Service:** `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts`
- **Schedule:** Daily via Vercel cron (not in vercel.json, likely manually configured)

### Resend
- **Purpose:** Transactional email delivery and inbound email reception
- **Package:** `packages/mailers/resend/`
- **Inbound webhook:** `apps/web/app/api/email/ingest/route.ts` (handles `email.received` events with signature verification)
- **Auth var:** `RESEND_API_KEY`
- **Features:** Outbound emails + inbound email parsing with attachment extraction

### Nodemailer (Alternative Mailer)
- **Purpose:** SMTP-based email delivery (alternative to Resend)
- **Package:** `packages/mailers/nodemailer/`
- **Auth vars:** `EMAIL_SENDER`, `EMAIL_PORT`, `EMAIL_HOST`, `EMAIL_TLS`, `EMAIL_USER`, `EMAIL_PASSWORD`
- **Selection:** `MAILER_PROVIDER` env var (`resend` or `nodemailer`)

### Sentry (Error Tracking)
- **Purpose:** Error monitoring and performance tracking
- **SDK:** `@sentry/nextjs` 10.37.0
- **Package:** `packages/monitoring/sentry/`
- **Auth var:** `NEXT_PUBLIC_SENTRY_DSN`
- **Selection:** `NEXT_PUBLIC_MONITORING_PROVIDER` env var (conditionally loaded)

### Microsoft Clarity (Analytics)
- **Purpose:** Session recording and heatmaps
- **Integration:** `apps/web/components/root-providers.tsx`
- **Feature flag:** `enableClarity` in `apps/web/config/feature-flags.config.ts`
- **Auth var:** `NEXT_PUBLIC_ENABLE_CLARITY`
- **Consent:** Only activates after cookie consent when cookie banner is enabled

### Cloudflare Turnstile (CAPTCHA)
- **Purpose:** Bot protection on auth forms
- **SDK:** `@marsidev/react-turnstile` 1.4.1
- **Integration points:** `apps/web/app/auth/sign-in/page.tsx`, `apps/web/app/auth/sign-up/page.tsx`
- **Auth vars:** `NEXT_PUBLIC_CAPTCHA_SITE_KEY`, `CAPTCHA_SECRET_TOKEN`

### Keystatic (CMS)
- **Purpose:** Content management (blog, docs)
- **SDK:** `@keystatic/next` 5.0.4
- **Package:** `packages/cms/keystatic/`
- **API route:** `apps/web/app/api/keystatic/[...params]/route.ts`
- **Auth vars:** `KEYSTATIC_STORAGE_KIND`, `KEYSTATIC_STORAGE_REPO`, `KEYSTATIC_GITHUB_TOKEN`, etc.

## Data Storage

**Database:**
- PostgreSQL 17 via Supabase
- Connection: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- Client: Direct Supabase JS client (no ORM)
- Schema management: Numbered SQL files in `apps/web/supabase/schemas/` (00-69+)
- Key domain tables: invoices, rate cards, shipments, carriers, charge templates, lane pairs, organizations

**File Storage:**
- Supabase Storage
- Buckets: `account_image` (public), `invoices` (private, used for invoice PDF storage)
- RLS on storage objects via `apps/web/supabase/schemas/16-storage.sql`

**Caching:**
- None (no Redis/Memcached detected)
- React Query for client-side caching (`@tanstack/react-query`)

## Authentication & Identity

**Auth Provider:** Supabase Auth
- Email/password sign-in
- Magic link authentication
- OAuth providers: Apple (configurable, currently disabled locally)
- MFA: TOTP-based (enroll + verify enabled)
- Email confirmation required
- Invite-only by default (`enableSignup` defaults to `false`)
- OTP verification for sensitive operations (`packages/otp/`)
- Session: JWT with 3600s expiry

**Authorization:**
- Row Level Security (RLS) on all tables
- Role-based: `public.roles` table with hierarchy levels
- Permission-based: `public.app_permissions` enum with `has_permission()` function
- Helper functions: `has_role_on_account()`, `is_account_owner()`, `is_super_admin()`, `can_action_account_member()`
- Multi-tenant: accounts (personal + team) with memberships

## Monitoring & Observability

**Error Tracking:**
- Sentry (optional, provider-based via `@kit/monitoring`)
- Enabled via `NEXT_PUBLIC_MONITORING_PROVIDER=sentry`

**Logging:**
- Pino (default) or console logger (`packages/shared/src/logger/`)
- Selected via `LOGGER` env var
- `pino-pretty` for dev formatting (`apps/web/package.json` dev script pipes to pino-pretty)
- Structured logging with namespaced contexts

**Analytics:**
- Microsoft Clarity (session recording, optional)
- `@kit/analytics` package with pluggable provider architecture
- Currently uses `NullAnalyticsService` as default (no active provider detected)

## CI/CD & Deployment

**Hosting:** Vercel
- Deploy hooks triggered by GitHub Actions
- Three environments: develop, qa, Production
- Cron jobs defined in `apps/web/vercel.json`

**CI Pipeline:** GitHub Actions
- `.github/workflows/workflow.yml` - Security audit, TypeScript checks, linting
- `.github/workflows/deploy.yml` - Vercel deployment via deploy hooks
- `.github/workflows/supabase-deploy.yml` - Supabase migration deployment
- `.github/workflows/codeql.yml` - CodeQL security analysis
- `.github/workflows/branch-guard.yml` - Branch protection

**Database Deployment:**
- `pnpm --filter web supabase:deploy` - Links project and pushes migrations
- Separate GitHub workflow for Supabase deployments

## Webhooks & Callbacks

**Incoming Webhooks:**
- `apps/web/app/api/billing/webhook/route.ts` - Stripe/billing webhook events
- `apps/web/app/api/email/ingest/route.ts` - Resend inbound email webhook (`email.received`)
- `apps/web/app/api/auth/partner-invitations/accept/route.ts` - Partner invitation acceptance
- `apps/web/app/api/auth/partner-invitations/decline/route.ts` - Partner invitation decline
- Database webhooks handled via `@kit/database-webhooks` package

**Cron Jobs (Vercel):**
| Path | Schedule | Purpose |
|------|----------|---------|
| `/api/cron/process-emails` | Every 2 hours | Process incoming emails via Supabase Edge Function |
| `/api/cron/validate-invoices` | Daily at 4 PM UTC | Batch invoice validation |
| `/api/cron/auto-reject-expired-rate-cards` | Daily at midnight | Expire old rate cards |
| `/api/cron/refresh-exchange-rates` | (manually configured) | Fetch currency rates |
| `/api/cron/billing-cycle` | (manually configured) | Billing cycle processing |
| `/api/cron/billing` | (manually configured) | General billing operations |

**Cron Authentication:** Bearer token via `CRON_SECRET` env var

**Outgoing:**
- Supabase Edge Function invocations (process-invoice, process-incoming-emails)
- Gemini API calls from Edge Functions
- Open Exchange Rates API calls
- Stripe API calls
- Resend API calls (email sending)

## Supabase Edge Functions

| Function | Purpose | Trigger |
|----------|---------|---------|
| `process-invoice` | AI extraction from invoice PDFs using Gemini | HTTP POST from app |
| `process-incoming-emails` | Parse inbound emails and extract invoice data | Cron via `/api/cron/process-emails` |
| `process-pending-invoices` | Batch process pending invoices | HTTP POST |

## Environment Variables Summary

**Supabase (required):**
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_DB_WEBHOOK_SECRET`

**AI (required for invoice processing):**
- `GEMINI_API_KEY` / `NEXT_GEMINI_API_KEY`

**Billing (Stripe):**
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_BILLING_PROVIDER`

**Billing (LemonSqueezy alternative):**
- `LEMON_SQUEEZY_SECRET_KEY`
- `LEMON_SQUEEZY_SIGNING_SECRET`
- `LEMON_SQUEEZY_STORE_ID`

**Email:**
- `MAILER_PROVIDER` (resend | nodemailer)
- `RESEND_API_KEY`
- `EMAIL_SENDER`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_TLS`
- `CONTACT_EMAIL`

**Monitoring:**
- `NEXT_PUBLIC_MONITORING_PROVIDER`
- `NEXT_PUBLIC_SENTRY_DSN`
- `LOGGER` (pino | console)

**CAPTCHA:**
- `NEXT_PUBLIC_CAPTCHA_SITE_KEY`
- `CAPTCHA_SECRET_TOKEN`

**CMS (Keystatic):**
- `CMS_CLIENT`
- `KEYSTATIC_STORAGE_KIND`, `KEYSTATIC_STORAGE_REPO`, `KEYSTATIC_GITHUB_TOKEN`

**Application:**
- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_PRODUCT_NAME`
- `CRON_SECRET`

**Feature Flags (all `NEXT_PUBLIC_`):**
- `ENABLE_SIGNUP`, `ENABLE_THEME_TOGGLE`, `ENABLE_TEAM_ACCOUNTS`
- `ENABLE_ENHANCED_INVOICE_EXTRACTION`, `ENABLE_COOKIE_CONSENT`, `ENABLE_CLARITY`
- See `apps/web/config/feature-flags.config.ts` for complete list

**Env File Locations (existence only):**
- `apps/web/.env.development` - Dev defaults
- `apps/web/.env.production` - Production defaults
- `apps/web/.env.example` - Template
- `apps/web/.env.local.example` - Local overrides template
- `apps/web/.env.production.example` - Production template

---

*Integration audit: 2026-03-25*
