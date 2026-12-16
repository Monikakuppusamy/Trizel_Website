# Phase 49: Email Ingestion Domain — Env-Specific Subdomains — Research

**Researched:** 2026-05-23
**Domain:** Next.js 15 env-loading + Resend inbound webhook routing + Vercel custom environments
**Confidence:** HIGH for code-surface findings (verified via repo grep); HIGH for Next.js env-load order (verified via official docs at v16.2.6); MEDIUM for Resend inbound specifics (verified via docs index + multiple secondary sources, but exact MX hostname not pinned by Resend public docs — see Risks)

## Summary

Phase 49 is fundamentally an **env-driven configuration + DNS/SaaS-routing** phase, not a code-architecture phase. The webhook ingest regex (`apps/web/app/api/email/ingest/route.ts:362` — `recipientEmail.match(/\+(.+)@/)`) is already domain-agnostic, so the cutover risk is concentrated in three places: (1) Next.js's strict `NODE_ENV` whitelist (`production` / `development` / `test` only — `.env.qa` is **not** auto-loaded), (2) Vercel env-var precedence when committed `.env.qa` meets dashboard-configured custom-environment variables, and (3) per-environment Resend inbound DNS + webhook secret rotation.

The CONTEXT.md sweep list is essentially complete and accurate — repo greps show 13 in-scope source-file locations across 9 files, plus 9 env files (8 existing + 1 new `.env.qa`). One additional finding the planner must address: **`turbo.json`'s `globalEnv` list** (root file) is missing several email-related vars (`EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `NEXT_RESEND_WEBHOOK_SECRET`, and the new `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`), which will cause Turborepo cache invalidation to silently miss env changes if not added.

**Primary recommendation:** Treat the committed `.env.qa` file as **documentation only** (clearly stated in the file header) and rely on Vercel Custom Environments to actually drive runtime values for QA deploys. Hard-fail at module load via Zod (matching `customer-actions.ts:15-38`) on every refactored sender; create one shared `apps/web/lib/env/email-domain.ts` for the `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` read since it is consumed by exactly two client components that need identical validation semantics.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01 (Single domain-only var, no per-purpose vars):** Add exactly one new env var, `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, whose value is the bare domain string (e.g., `dev.trizel.ai`, `qa.trizel.ai`, `trizel.ai`) — not a full address, not a URL. Existing full-address vars (`EMAIL_SENDER`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `CONTACT_EMAIL`) stay as independent full-address vars and get per-env values in the committed `.env.*` files.

- **D-02 (NEXT_PUBLIC_ prefix is required):** The client components rendering the placeholder strings (`invoice-upload-section.tsx`, `email-card-placeholder.tsx`) read the env var directly inside JSX — `NEXT_PUBLIC_` is the only way to expose it to the browser bundle. Also signals correctly that this value is not a secret.

- **D-03 (Hard-fail on missing required envs):** Remove the `?? 'noreply@trizel.ai'`, `?? 'support@trizel.ai'`, and `|| 'Trizel AI <support@trizel.ai>'` literal fallbacks in `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts:59`, `apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts:51`, `apps/web/app/home/[account]/rate-cards/_lib/server/notification-service.ts:38`, `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-email.service.ts:53`, `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:121, 150, 325, 334, 339, 623`, and `apps/web/app/home/[account]/invoices/_lib/server/invoice-actions.ts` (where applicable). Replace with Zod-validated required env vars at module load. The `noreply@example.com` fallback in `partner-actions.ts:108` falls under the same rule.

- **D-04 (Audit/comment fallback display strings stay literal):** Do not touch `'system@trizel.ai'`, `'processor@trizel.ai'`, `'john.doe@trizel.ai'`, `'user@trizel.ai'` in `invoice-actions.ts:68,84`, `invoice-audit-trail-client.tsx:47,63,79,95`, `invoice-comments-client.tsx:144`, `invoice-detail-view.tsx:293`, `dashboard-queries.ts:45`. These are display-only fallbacks.

- **D-05 (`.env.example`, `.env.production.example`, dev-tool hints stay literal on `trizel.ai`):** Anchor documentation files on prod consistently.

- **D-06 (Marketing email templates and `info@trizel.ai` are out of scope):** Leave `contact-form-email.tsx`, `contact-acknowledgment-email.tsx`, and `info@trizel.ai` unchanged. Do not introduce a `NEXT_PUBLIC_MARKETING_URL` companion var.

- **D-07 (`NEXT_PUBLIC_SITE_URL` is not in scope):** Leave existing `NEXT_PUBLIC_SITE_URL` alone — it is the app URL, conceptually different from the email ingest domain.

- **D-08 (DNS + Resend routes first, then code deploy):** Dependency order: (1) Add MX + TXT/SPF/DKIM records for `dev.trizel.ai` and `qa.trizel.ai`. (2) Add Resend inbound routes for each new subdomain. (3) Send a test email to confirm route works *before* any code ships. (4) Then deploy the code change. Zero-downtime; rollback is "delete the new Resend route" without any code revert.

- **D-09 (Single inbound route per env post-cutover; no dual-domain grace period):** Once code ships, retire `trizel.ai` Resend inbound route for dev/qa apps. Prod keeps `trizel.ai`.

- **D-10 (Create committed `apps/web/.env.qa`):** Add a new committed env file at `apps/web/.env.qa` mirroring `.env.development` / `.env.production`. Carries non-secret config only. Researcher: verify the Next.js env-loading order — pinned below.

- **D-11 (Update existing committed env files):**
  - `.env` → `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=trizel.ai`
  - `.env.local` → `dev.trizel.ai`, `EMAIL_SENDER=noreply@dev.trizel.ai`
  - `.env.development` → same as `.env.local`
  - `.env.production` → `trizel.ai`
  - `.env.test` → `test.trizel.ai` or `localhost.trizel.ai`
  - `.env.example` / `.env.production.example` → keep all values anchored on `trizel.ai` per D-05.

- **D-12 (Manual UAT send + targeted unit test for placeholder strings; no codebase-wide ESLint rule):** Manual UAT (per env) + 2 targeted unit tests for `invoice-upload-section.tsx` and `email-card-placeholder.tsx`. No ESLint `no-restricted-syntax` rule.

- **D-13 (Standard `49-DEPLOY.md` runbook):** Capture DNS records to add, Resend inbound-route config per env, Vercel env-var values per env, manual UAT send sequence, rollback plan. No DKIM/SPF re-verification checklist row.

### Claude's Discretion

- The Next.js `.env.qa` loading mechanism (the single ambiguous item flagged in D-10) — resolved below in §Decision research.
- The Zod env-validation factoring: shared `lib/env/*.ts` module vs per-consumer duplication — recommendation below.
- The vitest test mocking pattern for the two regression-guard tests — pattern documented below.
- Plan breakdown (4-6 plans) — proposed below.
- EMDOMAIN-NN requirement IDs — proposed below.

### Deferred Ideas (OUT OF SCOPE)

- **ESLint `no-restricted-syntax` rule banning `trizel.ai` literals** — rejected per D-12.
- **`NEXT_PUBLIC_MARKETING_URL` companion env var** — not needed today per D-06.
- **Computed sender vars from a single root domain** — rejected for this phase.
- **Dual-domain grace period (keep `trizel.ai` Resend route live in dev/qa for 30 days)** — rejected per D-09.

</user_constraints>

## Project Constraints (from CLAUDE.md and apps/web/AGENTS.md)

- **Never run `pnpm supabase:web:reset` or `pnpm supabase:web:db:reset`** — these are explicit destructive operations the planner / executor must never invoke. Phase 49 is purely a code + DNS + env-config phase and should not touch any database schema or migrations. [VERIFIED: CLAUDE.md lines 19-21]
- **NEXT_PUBLIC_ prefix is the only way to expose env vars to the browser bundle.** Already aligned with D-02. [VERIFIED: Next.js 16 docs, "Bundling Environment Variables for the Browser"]
- **Server vs Client component rules:** the two refactor surfaces (`invoice-upload-section.tsx`, `email-card-placeholder.tsx`) are both `'use client'` components. Reading `process.env.NEXT_PUBLIC_*` directly in JSX is correct per CLAUDE.md "Data Passing — Never pass sensitive data to Client Components" (this value is intentionally public).
- **Forms/server-actions pattern:** none of the Phase 49 changes introduce or modify a server action. No `enhanceAction` work expected. The mailer-consumer refactors are inside existing service classes.
- **Logging:** when refactoring senders, retain existing `getLogger()` / `logger.error()` calls per CLAUDE.md "Structured Logging". No new log statements expected.

## Phase Requirements

> The planner will mint the official EMDOMAIN-NN IDs. The table below proposes a grouping that maps 1:1 to the four natural plan boundaries.

| Proposed ID | Description | Research Support |
|----|-------------|------------------|
| EMDOMAIN-01 | One env var `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` (bare domain string) drives the two client-rendered mailbox placeholder strings. Hard-fail at module load if missing. | §Standard Stack (Zod env precedent); §Concrete file punch list rows 1-2 |
| EMDOMAIN-02 | All server-side outbound mail sender vars (`EMAIL_SENDER`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `CONTACT_EMAIL`) read via Zod-validated module-load constants in every consumer file; literal `?? 'noreply@trizel.ai'` / `?? 'support@trizel.ai'` / `|| 'Trizel AI <support@trizel.ai>'` / `'noreply@example.com'` fallbacks removed from the 12 in-scope consumer lines (D-03). | §Concrete file punch list rows 3-15; §Implementation pattern: Zod env validation |
| EMDOMAIN-03 | Committed env files updated: `.env`, `.env.local`, `.env.development`, `.env.production`, `.env.test`, `.env.example`, `.env.production.example`, plus a new `.env.qa`. `turbo.json` `globalEnv` extended to include the new var + any currently-missing sender vars. | §Concrete file punch list rows 16-23; §Decision research: Next.js .env.qa loading; §Vercel env-var precedence |
| EMDOMAIN-04 | DNS records (MX, TXT/SPF, DKIM) added for `dev.trizel.ai` and `qa.trizel.ai` in Cloudflare; corresponding Resend inbound routes configured with per-env webhook URLs and per-env Svix signing secrets; cutover completed in the DNS-first order specified in D-08; `trizel.ai` Resend inbound route retired for dev/qa apps per D-09. | §Decision research: Resend per-subdomain inbound routes; §Implementation: Cutover sequence |
| EMDOMAIN-05 | Two vitest regression tests guard the placeholder strings against future literal regressions. Manual end-to-end UAT (PDF attachment) sent through each subdomain confirms inbound webhook lands a row in `incoming_emails` for the correct account. | §Implementation pattern: vitest env stubbing; §Validation Architecture |
| EMDOMAIN-06 | `49-DEPLOY.md` runbook captured per D-13 (DNS records, Resend route config, Vercel env-var values, UAT sequence, rollback). | §Implementation: Runbook structure |

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Render `invoices+{slug}@<domain>` placeholder | Browser (client component) | Frontend Server (build-time inlining of `NEXT_PUBLIC_*`) | Two `'use client'` components render the placeholder inside JSX. `NEXT_PUBLIC_` is inlined at `next build` per Next.js docs. |
| Outbound sender `from` address resolution | API/Backend (server-only modules) | — | All consumers are `'use server'` actions or `import 'server-only'` service classes; env reads happen at module load (Node.js runtime). |
| Inbound email reception → webhook delivery | External SaaS (Resend) | DNS (Cloudflare) | Cloudflare MX → Resend MTA → Resend signs webhook with Svix → POSTs to Next.js route handler. |
| Inbound email parsing → account lookup | API/Backend (`/api/email/ingest/route.ts`) | Database (RLS-bypassed admin client) | Existing handler; no change for Phase 49 (regex is domain-agnostic). |
| Per-env env-var resolution at build | Build (`next build` on Vercel) | Vercel Custom Environments | Build-time inlining for `NEXT_PUBLIC_*`; runtime read for the rest. |
| Per-env env-var resolution at runtime | API/Backend (Node.js process) | Vercel Custom Environments | Server-side env reads at module load; values come from Vercel env-var snapshot at deploy time. |

## Concrete file punch list (verified by repo grep on 2026-05-23)

> Grep command run: `grep -rn 'trizel\.ai' apps/web --include='*.ts' --include='*.tsx'` and the equivalent on `packages/`. The list below excludes everything carved out by D-04 (audit/comment fixtures), D-05 (env example files and dev-tool hints — they remain literal), D-06 (marketing templates), test fixtures, and the comment-only line in `route.ts:360`.

| # | File:line | Current literal | Refactor target |
|---|-----------|-----------------|-----------------|
| 1 | `apps/web/app/home/[account]/invoices/_components/invoice-upload-section.tsx:670` | `invoices+{accountSlug}@trizel.ai` (in JSX) | Read `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` → render `` invoices+${accountSlug}@${EMAIL_INGEST_DOMAIN} `` |
| 2 | `apps/web/app/home/[account]/shipments/_components/email-card-placeholder.tsx:12` | `` `shipment+${accountSlug}@trizel.ai` `` | Same pattern |
| 3 | `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts:59` | `process.env.EMAIL_SENDER ?? 'noreply@trizel.ai'` | Zod-validated `EMAIL_SENDER` constant; drop fallback |
| 4 | `apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts:51` | `from: 'Trizel AI <support@trizel.ai>'` (literal) | Read Zod-validated `EMAIL_FROM` |
| 5 | `apps/web/app/home/[account]/rate-cards/_lib/server/notification-service.ts:38` | `process.env.EMAIL_FROM \|\| 'Trizel AI <support@trizel.ai>'` | Zod-validated `EMAIL_FROM` constant; drop fallback |
| 6 | `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-email.service.ts:53` | `from: 'Trizel AI <support@trizel.ai>'` (literal) | Read Zod-validated `EMAIL_FROM` |
| 7 | `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:121` | `process.env.EMAIL_SENDER \|\| process.env.EMAIL_FROM \|\| 'noreply@trizel.ai'` | Zod-validated `EMAIL_SENDER` |
| 8 | `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:150` | Same as #7 | Same |
| 9 | `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:325` | Same as #7 | Same |
| 10 | `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:334` | `process.env.SUPPORT_EMAIL \|\| 'support@trizel.ai'` | Zod-validated `SUPPORT_EMAIL` |
| 11 | `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:339` | Same as #7 | Same |
| 12 | `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:623` | Same as #7 | Same |
| 13 | `apps/web/app/home/[account]/partners/_lib/server/partner-actions.ts:108` | `process.env.EMAIL_SENDER \|\| 'noreply@example.com'` | Zod-validated `EMAIL_SENDER`; drop the `example.com` fallback. [CITED: CONTEXT.md D-03] |
| 14 | `apps/web/app/api/admin/accounts/create/route.ts:129` | `process.env.EMAIL_FROM \|\| 'Trizel AI <support@trizel.ai>'` | Zod-validated `EMAIL_FROM` — **NEW; not in CONTEXT.md list, surfaced by grep** |
| 15 | `apps/web/app/api/admin/accounts/resend-invitation/route.ts:106` | Same as #14 | Same — **NEW; not in CONTEXT.md list, surfaced by grep** |
| 16 | `apps/web/app/api/team-accounts/[accountId]/partners/invite/route.ts:127` | `process.env.EMAIL_SENDER \|\| process.env.EMAIL_FROM \|\| 'noreply@example.com'` | Zod-validated `EMAIL_SENDER` — **NEW; not in CONTEXT.md list, surfaced by grep** |

### Files surfaced by grep but kept OUT of scope per locked decisions

| File:line | Current literal | Decision |
|-----------|-----------------|----------|
| `apps/web/app/home/[account]/invoices/_lib/server/invoice-actions.ts:68,84` | `'system@trizel.ai'`, `'processor@trizel.ai'` | OOS per D-04 (display-only fallback) |
| `apps/web/app/home/[account]/invoices/[id]/_components/invoice-audit-trail-client.tsx:47,63,79,95` | various `@trizel.ai` | OOS per D-04 |
| `apps/web/app/home/[account]/invoices/[id]/_components/invoice-comments-client.tsx:144` | `'user@trizel.ai'` | OOS per D-04 |
| `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx:293` | `'user@trizel.ai'` | OOS per D-04 |
| `apps/web/app/home/[account]/_lib/server/dashboard-queries.ts:45` | `'processor@trizel.ai'` | OOS per D-04 |
| `apps/web/app/(marketing)/contact/_lib/email-templates/contact-form-email.tsx:32,221` | logo URL | OOS per D-06 |
| `apps/web/app/(marketing)/contact/_lib/email-templates/contact-acknowledgment-email.tsx:30,143,219,269` | logo URL + `info@trizel.ai` | OOS per D-06 |
| `apps/web/app/(marketing)/(legal)/privacy-policy/page.tsx:32` | "...the Trizel platform at trizel.ai." | OOS — marketing/legal copy |
| `apps/web/app/auth/verify-email/page.tsx:168` | `https://dev.trizel.ai/auth/callback?next=...` in **comment** | OOS — comment only |
| `apps/web/test-email-template.ts:15` | `magicLink: 'https://trizel.ai/approve?token=abc123'` | OOS — test/preview fixture |
| `apps/web/app/home/[account]/invoices/_lib/server/__tests__/task-notifications.test.ts:240,259` | `viewLink: 'https://app.trizel.ai/...'` | OOS — test fixture |
| `apps/dev-tool/app/variables/lib/env-variables-model.ts:799,813` | `Ex. "Trizel <admin@trizel.ai>"` (hint string) | OOS per D-05 |
| `packages/email-templates/src/emails/account-delete.email.tsx:38` | `'https://app.trizel.ai'` fallback for `NEXT_PUBLIC_SITE_URL` | OOS per D-07 (site-URL concept) |
| `packages/email-templates/src/emails/team-welcome.email.tsx:136,142` | docs/support links | OOS per D-06 (marketing/transactional brand asset) |
| `packages/email-templates/src/components/trizel-footer.tsx:17,18` | `support@trizel.ai` footer link | OOS — branded footer template; would couple to D-06 if touched |

> **Plan-checker tripwire:** The CONTEXT.md sweep list named 12 files. Grep surfaced 3 additional in-scope files (#14, #15, #16 above) that consume `EMAIL_FROM`/`EMAIL_SENDER` with literal fallbacks. The planner MUST include them — leaving them out re-introduces the exact silent-fallback footgun D-03 was written to eliminate. [VERIFIED: repo grep 2026-05-23]

### Env files to update

| # | File | Action |
|---|------|--------|
| 17 | `apps/web/.env` | Add `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=trizel.ai` (root file, prod default) per D-11 |
| 18 | `apps/web/.env.local` | Add `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=dev.trizel.ai` + verify `EMAIL_SENDER=noreply@dev.trizel.ai` per D-11 |
| 19 | `apps/web/.env.development` | Same as #18 per D-11 |
| 20 | `apps/web/.env.production` | Add `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=trizel.ai` per D-11 |
| 21 | `apps/web/.env.test` | Add `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=test.trizel.ai` (test-fixture, mail never sent) per D-11 |
| 22 | `apps/web/.env.example` | Add commented example line anchored on `trizel.ai` per D-05 |
| 23 | `apps/web/.env.production.example` | Same as #22 |
| 24 | `apps/web/.env.qa` (**NEW FILE**) | Create per D-10; see §Decision research below for loading-mechanism caveat |
| 25 | `turbo.json` (root) | Add `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `NEXT_RESEND_WEBHOOK_SECRET` to `globalEnv` list. **NEW finding — see §Vercel env-var precedence** |

> **`apps/web/.env.local.example` exists (8 lines, 854 bytes per `ls`) but the CONTEXT.md D-11 list omitted it.** Recommend the planner add a row that anchors the same example on `trizel.ai` for consistency with #22-23.

## Decision research: Next.js `.env.qa` loading mechanism (resolves D-10 ambiguity)

### What Next.js officially supports

[VERIFIED: Next.js 16.2.6 docs, https://nextjs.org/docs/app/guides/environment-variables, last-updated 2026-05-19]

> "The allowed values for `NODE_ENV` are `production`, `development` and `test`."

> Environment Variable Load Order (Next.js):
> 1. `process.env`
> 2. `.env.$(NODE_ENV).local`
> 3. `.env.local` (Not checked when `NODE_ENV` is `test`.)
> 4. `.env.$(NODE_ENV)`
> 5. `.env`

This means **`.env.qa` is never auto-loaded by `next dev` or `next start`** — Next.js will not interpret `NODE_ENV=qa` as a valid environment. Setting `NODE_ENV=qa` in a custom start script causes Next.js to fall back to `production` defaults (per "If the environment variable `NODE_ENV` is unassigned, Next.js automatically assigns `development` when running the `next dev` command, or `production` for all other commands"), and `.env.qa` is treated as just another file Next.js doesn't recognize.

### Options evaluated

| Option | Mechanism | Pros | Cons | Recommendation |
|--------|-----------|------|------|----------------|
| **A. NODE_ENV=production + Vercel env-var override** | QA build runs with `NODE_ENV=production`; QA-specific values live in Vercel Custom Environment "qa". `.env.qa` exists as docs only, never read by runtime. | Zero changes to package.json scripts or next.config.mjs. Aligned with Next.js's documented `NODE_ENV` whitelist. Aligned with Vercel's Custom Environments product (Pro plan includes 1 custom env). | `.env.qa` becomes "honest documentation, never read" — the file is misleading to a future dev unless headered clearly. | **RECOMMENDED.** Add a comment header in `.env.qa` stating the values are documentation-only and runtime values come from Vercel Custom Environment "qa". |
| **B. dotenv-cli wrapper in package.json** | Add `"start:qa": "dotenv -e .env.qa -- next start"`. | `.env.qa` is actually read at runtime when started with this script. | New dependency (`dotenv-cli`). Vercel doesn't honor custom start commands by default — would only help local QA-shaped runs. Doubles config surface (the same values must still live in Vercel for the actual QA deploy). | Reject — duplicates effort. |
| **C. `loadEnvConfig` in custom server / instrumentation hook** | Use `@next/env`'s `loadEnvConfig` in `instrumentation.ts` to manually load `.env.qa` when an env var like `APP_ENV=qa` is set. | Works at runtime even on Vercel. | Adds runtime complexity. Easy to forget when adding new env vars. Trizel-AI does not currently have an `instrumentation.ts` doing env loading (verified via `find apps/web -maxdepth 4 -name 'env.ts' -o -name 'instrumentation.ts'`). | Reject — overkill for a single env var. |
| **D. Vercel branch-deploy env-vars + no committed `.env.qa`** | Commit nothing; QA values live entirely in Vercel UI. | Cleanest at runtime. | Violates D-10 explicitly. Loses the "new dev can read `.env.qa` to know what QA looks like" benefit the user articulated. | Reject — contradicts locked decision. |

### Recommended approach (Option A) — concrete plan-time guidance

1. **Create `apps/web/.env.qa`** with a literal comment header on lines 1-6:

   ```
   # ============================================================================
   # apps/web/.env.qa — DOCUMENTATION ONLY
   # ============================================================================
   # Next.js does NOT auto-load this file at runtime — `NODE_ENV` must be one
   # of `development`, `production`, `test` (see Next.js env docs).
   # QA deploys run with NODE_ENV=production and pull values from the Vercel
   # Custom Environment "qa". This file documents the shape of those values for
   # any developer reading the repo.
   # ============================================================================
   ```

2. **Vercel side (captured in `49-DEPLOY.md`):** Create a Vercel Custom Environment named `qa` on the Trizel project (Pro plan includes 1 free; Enterprise allows 12). Set all the non-secret values from `.env.qa` plus the QA-specific `RESEND_API_KEY`, `NEXT_RESEND_WEBHOOK_SECRET`, and other secrets.

3. **`NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` specifically** is `NEXT_PUBLIC_*` and gets inlined at build time per Next.js docs ("After being built, your app will no longer respond to changes to these environment variables ... so these values need to be set appropriately when the project is built"). The Vercel build for the QA environment is the only place this value matters for the two client components.

4. **`turbo.json` `globalEnv`:** Add `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `NEXT_RESEND_WEBHOOK_SECRET`. Turborepo invalidates its cache when any var in `globalEnv` changes; missing the new var means a value change in Vercel could be served from a stale Turbo cache during build.

[CITED: https://vercel.com/docs/deployments/environments — "Custom environments are useful for longer-running pre-production environments like `staging`, `QA`, or any other specialized workflow you require."]

## Decision research: Resend per-subdomain inbound routes + DNS

### What Resend supports (confirmed)

[VERIFIED: https://resend.com/docs/dashboard/receiving/introduction — "You can add the MX record to any subdomain (e.g. `subdomain.yourdomain.tld`) and receive emails there."]

[VERIFIED: WebSearch corroborated across multiple sources — a single Resend account hosts multiple verified domains; each inbound domain configures its own webhook URL; each webhook has its own Svix signing secret accessible from the webhook details page or via the create-webhook API response.]

### Configuration steps (for `49-DEPLOY.md`)

**Per-subdomain DNS records (added in Cloudflare):**

| Record | Hostname | Type | Value | Notes |
|--------|----------|------|-------|-------|
| MX | `dev.trizel.ai` | MX | (provided by Resend dashboard on adding the domain) | Resend's MX hostname is shown in the domain-add UI; do NOT assume `feedback-smtp.us-east-1.amazonses.com` — that's an SPF feedback record, not an inbound MX. [VERIFIED: WebFetch of Resend docs — "On the dashboard, you'll see the MX and TXT records that need to be added to your DNS provider."] |
| SPF (TXT) | `dev.trizel.ai` | TXT | `v=spf1 include:_spf.resend.com ~all` (or similar — value provided by Resend) | Required for outbound DKIM alignment. |
| DKIM (TXT) | `resend._domainkey.dev.trizel.ai` (or similar Resend-issued selector) | TXT | (long public key, provided by Resend) | Generated by Resend per domain; copy-paste from dashboard. |
| DMARC (TXT, optional) | `_dmarc.dev.trizel.ai` | TXT | `v=DMARC1; p=none;` | Optional. Recommended `p=none` initially to monitor before tightening. |

> **Why the MX hostname is not pinned in this research:** Resend's public docs page (https://resend.com/docs/dashboard/receiving/introduction) tells you the records are shown in the dashboard but does not enumerate them in the public docs. The exact MX target is shown when you click "Add Domain" in the dashboard. The runbook MUST capture the actual values shown for each subdomain at config time. [ASSUMED] that Resend's MX target is stable across domains added on the same account at the same time, but verify in the dashboard.

**Resend inbound route configuration:**

| Env | Domain | Route pattern | Webhook URL | Svix secret env var |
|-----|--------|---------------|-------------|---------------------|
| Dev | `dev.trizel.ai` | catch-all (Resend routes by destination domain, not by `+slug` pattern — filtering happens in our `/api/email/ingest` handler) | `https://<dev-vercel-url>/api/email/ingest` | `NEXT_RESEND_WEBHOOK_SECRET` (already exists, value scoped per env in Vercel) |
| QA | `qa.trizel.ai` | catch-all | `https://<qa-vercel-url>/api/email/ingest` | Same name, QA-scoped value |
| Prod | `trizel.ai` (existing) | catch-all (no change) | `https://trizel.ai/api/email/ingest` (existing) | Same name, prod-scoped value (no change) |

**Webhook secret strategy:**

> Each webhook in Resend has its own Svix signing secret. Confirmed by Resend's own changelog ("Managing Webhooks via API") and Svix's general documentation pattern. The signing secret is accessible from the webhook details page in the Resend dashboard or returned by the API when creating the webhook. [VERIFIED: WebSearch corroboration; CONFIRMED via existing Trizel use of `NEXT_RESEND_WEBHOOK_SECRET` — this env var is already per-env via Vercel's env-var system.]

**Recommendation:** One secret per env, stored in `NEXT_RESEND_WEBHOOK_SECRET` per-env in Vercel (Trizel-AI already does this for prod). No new env var needed for the secret; the existing one's value differs per Vercel environment.

**Zero-downtime cutover order (codified in `49-DEPLOY.md`):**

1. **DNS first:** Add MX/SPF/DKIM records for `dev.trizel.ai` and `qa.trizel.ai` in Cloudflare. DNS propagation typically completes within minutes for new records on an already-active zone but allow up to 60 minutes.
2. **Resend routes second:** In Resend dashboard, add `dev.trizel.ai` and `qa.trizel.ai` as receiving domains. Wait for Resend to verify the DKIM/SPF records (usually 1-5 min). Add inbound webhook routes for each pointing to the corresponding `/api/email/ingest` URL. Store each webhook's Svix signing secret in the corresponding Vercel env (`NEXT_RESEND_WEBHOOK_SECRET` for Dev environment, same name for QA Custom Environment).
3. **Pre-deploy smoke test:** Send a single email to `invoices+test-route-49@dev.trizel.ai` from a personal Gmail. Confirm a row lands in the dev `incoming_emails` table with the expected `account_id` lookup. The existing slug-extraction regex (`/\+(.+)@/`) is domain-agnostic, so this works *before* any code change ships. [VERIFIED: `apps/web/app/api/email/ingest/route.ts:362`]
4. **Code deploy:** Merge the Phase 49 branch. The two client-component placeholder strings now render the env-specific domain.
5. **Retire old route in dev/qa (D-09):** Delete the `trizel.ai` inbound route in Resend for the dev/qa Vercel deploys (this is configuration-only in the Resend dashboard — there is no "active" / "retired" state visible to users). Prod's `trizel.ai` route stays.

**Rollback:** If a problem surfaces post-cutover, delete the new Resend inbound routes for `dev.trizel.ai` / `qa.trizel.ai` (one-click in Resend dashboard) and revert the code commits (`git revert`). Because D-03 made the Zod env validation hard-fail, a partial-rollback that drops only the env file changes but not the code will crash the app at boot — documented in `49-DEPLOY.md` rollback section.

## Implementation pattern: Zod env validation (recommended factoring)

### Existing precedent in the codebase

Verified via `grep -rn 'z\.object\|process\.env\.EMAIL'` on `apps/web` and `packages`:

| Location | Pattern | Notes |
|----------|---------|-------|
| `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts:15-47` | `z.object({...}).parse({...})` for `EMAIL_SENDER`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PRODUCT_NAME`, `customerInvitePath` together | The CONTEXT.md canonical reference. Module-load validation. |
| `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts:8-40` | Same shape as customer-actions.ts | Second reference. |
| `apps/web/app/(marketing)/contact/_lib/server/server-actions.ts:12-27` | Two `.parse(process.env.X)` one-liners side-by-side (one for `CONTACT_EMAIL`, one for `EMAIL_SENDER`) | Slightly less ceremony — one call per var instead of bundled object |
| `packages/otp/src/server/otp-email.service.ts:7-19` | Two top-level `z.string().min(1).parse(process.env.X)` constants | Same style as contact server-actions |
| `apps/web/config/feature-flags.config.ts` | Centralized config with `FeatureFlagsSchema` `.parse(...)` | This is the ONLY centralized env-validation pattern in the repo today. All other consumers self-validate. |
| `apps/web/vitest.config.ts:11-20` | Vitest declares `test.env` with the NEXT_PUBLIC_* values needed for test runs | Where tests get their env from. |

### Recommendation: hybrid — one shared module for the new var, per-consumer validation for the existing sender vars

**For `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` (the new var):** Create one shared module `apps/web/lib/env/email-domain.ts`:

```typescript
// apps/web/lib/env/email-domain.ts
import { z } from 'zod';

// Read + validate at module load. NEXT_PUBLIC_ is inlined at build time per
// Next.js docs, so this is safe to import from both client and server code.
export const EMAIL_INGEST_DOMAIN = z
  .string({
    required_error:
      'NEXT_PUBLIC_EMAIL_INGEST_DOMAIN is required (e.g., "trizel.ai", "dev.trizel.ai", "qa.trizel.ai"). Set it in apps/web/.env.* and in Vercel project env vars.',
  })
  .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, {
    message:
      'NEXT_PUBLIC_EMAIL_INGEST_DOMAIN must be a bare domain string (no @, no protocol, no path).',
  })
  .parse(process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN);
```

The two client components import it: `import { EMAIL_INGEST_DOMAIN } from '~/lib/env/email-domain';`. Reason: (1) two consumers means a shared module is cheaper than two copies of the same Zod schema; (2) the regex guard ("must be a bare domain, no @, no protocol") prevents the common operator-error of pasting `https://trizel.ai/` or `noreply@trizel.ai` and silently breaking the placeholder render.

**For `EMAIL_SENDER` / `EMAIL_FROM` / `EMAIL_REPLY_TO` / `SUPPORT_EMAIL`:** Keep per-consumer Zod validation matching the existing precedent (`customer-actions.ts`, `contact/server-actions.ts`, `packages/otp/...otp-email.service.ts`). Reason: each consumer has slightly different needs (some need `EMAIL_FROM`, some need `EMAIL_SENDER`, billing actions need both, partner-actions has its own `noreply@example.com` history). Centralizing them into one global env module would (a) force all consumers to load all email vars even when they only need one, and (b) require touching the existing two precedent files (`customer-actions.ts`, `vendors/.../send-vendor-invitation-email-simple.ts`) just for consistency — out of scope. Trizel-AI's established convention is per-consumer validation; this phase upholds it.

**Concrete refactor template for each of #3-16 in the punch list:**

```typescript
// Before:
const NOTIFY_FROM = process.env.EMAIL_SENDER ?? 'noreply@trizel.ai';

// After:
import { z } from 'zod';
const NOTIFY_FROM = z
  .string({ required_error: 'EMAIL_SENDER is required' })
  .min(1)
  .parse(process.env.EMAIL_SENDER);
```

**Validation timing constraint (carried forward from CONTEXT.md `<code_context>`):** All `.parse(...)` calls must be at module top-level (load time), NOT inside hot functions. Module-load validation is what gives the "boot crashes if env is missing" property D-03 demands. The planner should add a per-task verification step: "the new constant is declared outside any function/class body."

## Implementation pattern: vitest env stubbing for client components

### Established Trizel-AI pattern (verified)

1. **Global defaults** in `apps/web/vitest.config.ts` `test.env`: NEXT_PUBLIC_SITE_URL, NEXT_PUBLIC_PRODUCT_NAME, etc. Add `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN: 'test.trizel.ai'` here so any test that imports a module reading the var works without further setup. [VERIFIED: apps/web/vitest.config.ts:11-20]
2. **Per-test override** via direct `process.env.X = '...'` assignment before importing the module under test. Examples: `apps/web/app/api/cron/refresh-exchange-rates/__tests__/route.test.ts:91-92` (sets `OPEN_EXCHANGE_RATES_APP_ID` + `CRON_SECRET` before `import { GET } from '../route'`).
3. **No vi.stubEnv/vi.unstubAllEnvs in current code** — `grep -rn 'vi\.stubEnv'` returns zero hits. `vi.stubGlobal` is used (for `fetch`) but not `stubEnv`. Stay consistent: direct `process.env` assignment + (optional) `afterEach(() => { delete process.env.X })` cleanup. [VERIFIED: grep 2026-05-23]

### Concrete test sketch for the two regression-guard tests

Because the `EMAIL_INGEST_DOMAIN` constant is read **at module load** via Zod `.parse()`, the env must be set **before** the test file imports the component. The shared `apps/web/lib/env/email-domain.ts` will throw at import time if `process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` is unset, so the global `vitest.config.ts test.env` entry is mandatory. Per-test overrides via `process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'dev.trizel.ai'` followed by `vi.resetModules()` then `await import('../email-card-placeholder')` will exercise the desired value.

```typescript
// apps/web/app/home/[account]/shipments/_components/__tests__/email-card-placeholder.test.tsx
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

describe('EmailCardPlaceholder (Phase 49 regression guard)', () => {
  const originalEnv = process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN;

  afterEach(() => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = originalEnv;
    vi.resetModules();
  });

  it('renders the placeholder using NEXT_PUBLIC_EMAIL_INGEST_DOMAIN', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'dev.trizel.ai';
    vi.resetModules();
    const { EmailCardPlaceholder } = await import('../email-card-placeholder');
    render(<EmailCardPlaceholder accountSlug="lovisa" />);
    expect(screen.getByText('shipment+lovisa@dev.trizel.ai')).toBeInTheDocument();
  });

  it('fails loudly if the literal "trizel.ai" leaks back into the JSX', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'qa.trizel.ai';
    vi.resetModules();
    const { EmailCardPlaceholder } = await import('../email-card-placeholder');
    render(<EmailCardPlaceholder accountSlug="lovisa" />);
    // The assertion is that the rendered text DOES contain qa.trizel.ai
    // (proving env-driven), NOT that no occurrence of "trizel.ai" exists
    // (that would always be true).
    expect(screen.getByText('shipment+lovisa@qa.trizel.ai')).toBeInTheDocument();
  });
});
```

Equivalent test for `invoice-upload-section.tsx` — same shape but the component is heavier (uploaders, dropzone) so will likely need to mock several `@kit/ui/*` and the supabase client. Look at `apps/web/app/home/[account]/invoices/_components/__tests__/extraction-preview.test.tsx` for the established heavy-component-mocking pattern in this directory.

> The plan should consider whether the regression-guard test is the entire upload section (heavy component) or a tiny sub-component extracted just for the placeholder. The CONTEXT.md test scope (D-12) does NOT require extracting a new component, so the planner should stub the upload section's heavy collaborators and test the rendered output narrowly.

## Vercel env-var precedence (item 5 — clarification)

### What Vercel does

[VERIFIED: https://vercel.com/docs/environment-variables and /docs/deployments/environments, both last updated Feb 2026]

1. **Vercel maintains its own env-var store per Environment** (Production / Preview / Development / each Custom Environment like "qa"). At build time, Vercel injects these into `process.env` BEFORE `next build` runs.
2. **Committed `.env` files in the repo are read by Next.js itself**, not by Vercel. So if Vercel puts `EMAIL_SENDER=noreply@prod.trizel.ai` in `process.env`, and the committed `apps/web/.env.production` has `EMAIL_SENDER=noreply@trizel.ai`, **Vercel's value wins** because Next.js's load order #1 (`process.env`) is checked before #4 (`.env.$(NODE_ENV)`).
3. **`.env.qa` is never auto-loaded** (Next.js doesn't recognize `NODE_ENV=qa`). So committing `.env.qa` does NOT cause it to be read at build time on Vercel — Vercel relies entirely on its own env-var store for the "qa" Custom Environment.

### Practical implication

The committed `apps/web/.env.qa` file is **documentation**, not config. The runbook (D-13) MUST capture the same values being entered into the Vercel "qa" Custom Environment dashboard. Drift between the two is a hazard — explicitly call out in `49-DEPLOY.md`: "After updating `.env.qa` in the repo, also update the Vercel Custom Environment 'qa' values to match; the repo file is not auto-applied."

### `turbo.json` `globalEnv` (newly surfaced finding)

[VERIFIED: `cat turbo.json` shows the current `globalEnv` list. Missing from it: `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `NEXT_RESEND_WEBHOOK_SECRET`.]

Turborepo invalidates its build cache whenever any var in `globalEnv` changes value. Vars NOT in the list mean a value change in Vercel can be served from a stale Turbo cache. `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, and `NEXT_RESEND_WEBHOOK_SECRET` are all consumed by the codebase but absent from `globalEnv` — pre-existing inconsistency that Phase 49 should fix as part of the env-hardening sweep, alongside adding `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`.

## Runtime State Inventory

> Phase 49 is partially a refactor (string replacement across 16 source lines) but the only true runtime state at risk is **DNS records, Resend dashboard configuration, and Vercel env-var snapshots** — none of which a grep of the repo finds. This section pins what the deploy runbook must address.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| **Stored data** | `incoming_emails` table stores `recipient` as free-form text (e.g., `invoices+lovisa@trizel.ai`). Existing rows are historical and do not need backfill — the `account_id` column already drives all downstream logic. | None — no data migration. [VERIFIED: `route.ts:404-418` inserts `recipient: recipientEmail` verbatim; downstream `process-incoming-emails/index.ts` keys off `account_id` only per CONTEXT.md `<code_context>`] |
| **Live service config** | (1) **Cloudflare DNS zone for `trizel.ai`** — needs new MX/TXT/DKIM records for `dev.trizel.ai` and `qa.trizel.ai`. Not in git. (2) **Resend dashboard** — needs new inbound routes for the two subdomains, each with its own webhook URL and Svix secret. Not in git. (3) **Vercel project env vars** — `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` + sender vars per env (Development/Preview/Production/QA Custom Env). Not in git. | All three are runbook items, captured in `49-DEPLOY.md`. |
| **OS-registered state** | None. Phase 49 doesn't touch Task Scheduler, pm2, systemd, launchd. | None — verified by scope. |
| **Secrets and env vars** | `NEXT_RESEND_WEBHOOK_SECRET` (already exists) needs a new per-env value for the new QA env's Resend inbound webhook. `RESEND_API_KEY` likely shared per Resend-account (one API key works for both inbound and outbound across all domains on the account) but verify in dashboard. | Vercel Custom Environment "qa" entry for `NEXT_RESEND_WEBHOOK_SECRET` carries the QA-specific webhook secret. Captured in `49-DEPLOY.md`. |
| **Build artifacts / installed packages** | None. No package installs, no compiled binaries. `pnpm install` is not needed unless the planner accepts the recommendation to add the new `lib/env/email-domain.ts` and runs the typecheck step. | None — verified. |

## Common Pitfalls

### Pitfall 1: Setting `NODE_ENV=qa` thinking Next.js will pick up `.env.qa`

**What goes wrong:** Operator sees `.env.qa` committed and assumes Next.js auto-loads it when `NODE_ENV=qa`. In reality, Next.js silently falls back to `production` defaults and `.env.qa` is ignored. Result: QA app boots with prod-shaped env values, which may "look right" but routes prod email traffic.

**Why it happens:** Next.js docs explicitly limit `NODE_ENV` to `production`/`development`/`test`, but this is one short bullet in a long page and easy to miss.

**How to avoid:** (1) The `49-DEPLOY.md` runbook MUST state "QA builds run with `NODE_ENV=production`; QA values come from Vercel Custom Environment 'qa'". (2) The `.env.qa` file header explains this in plain English on line 1-6 (per Option A recommendation above).

**Warning signs:** A QA deploy that "boots fine" but sends/receives email on `trizel.ai` instead of `qa.trizel.ai`. Cross-check with the Vercel Custom Environment env-var screen during the manual UAT step.

### Pitfall 2: Forgetting to add the new var to `turbo.json` `globalEnv`

**What goes wrong:** A devleoper updates the env-var value in Vercel; Turborepo serves a stale cached build that doesn't pick up the change.

**Why it happens:** `globalEnv` is a low-visibility file most contributors don't touch.

**How to avoid:** Include `turbo.json` in the env-files plan (#25 in the punch list). Plan-checker can grep for `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` in `turbo.json` as a verification step.

### Pitfall 3: Module-load Zod `.parse(process.env.X)` crashes the build, not just the runtime

**What goes wrong:** If `EMAIL_SENDER` is unset in Vercel for a given env, Zod throws at the top of the module file. Top-of-file throws during `next build` cause the build to fail (not just runtime). Result: the QA deploy bricks until Vercel env is fixed.

**Why it happens:** Module-load validation is precisely what D-03 demands ("hard-fail on missing required envs"), but this couples the build environment to the runtime environment — a build that succeeds doesn't guarantee the runtime env is complete, but a build that fails does mean the build env is incomplete.

**How to avoid:** Ensure ALL Vercel environments (Production, Preview, Development, QA Custom Environment) have ALL the required env vars set BEFORE merging the Phase 49 code. The runbook's pre-cutover checklist must include "verify env vars set in all 4 Vercel environments."

**Warning signs:** A Vercel deploy that fails build with a `ZodError` referencing `EMAIL_SENDER`, `EMAIL_FROM`, `SUPPORT_EMAIL`, or `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`. This is recoverable in seconds — add the missing var in Vercel UI and redeploy.

### Pitfall 4: `NEXT_PUBLIC_*` is build-time-inlined; runtime changes don't take effect

**What goes wrong:** A dev changes `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` in Vercel UI but doesn't trigger a redeploy. The change has no effect because the value was inlined into the JS bundle at the previous build.

**Why it happens:** Next.js docs are explicit but the gotcha bites operators used to runtime env vars. [VERIFIED: Next.js 16.2.6 docs — "After being built, your app will no longer respond to changes to these environment variables ... so these values need to be set appropriately when the project is built."]

**How to avoid:** Runbook explicitly says "After changing `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, trigger a redeploy in Vercel."

### Pitfall 5: Resend webhook signing secret rotation on Resend's side invalidates webhook signature verification

**What goes wrong:** Operator rotates the Resend webhook secret in the Resend dashboard but forgets to update `NEXT_RESEND_WEBHOOK_SECRET` in Vercel. All inbound emails 401 silently.

**Why it happens:** Resend's webhook details page shows a "Reveal secret" / "Rotate" button. The Vercel side is decoupled.

**How to avoid:** Runbook captures the rotation procedure: "Rotate in Resend → copy new secret → update `NEXT_RESEND_WEBHOOK_SECRET` in Vercel (for the matching environment) → redeploy or restart the function so the new secret takes effect." (Server-side env vars are read on each function cold-start, so usually no explicit redeploy is needed, but flag it as safe.)

### Pitfall 6: `partner-actions.ts:108` fallback uses `'noreply@example.com'` not `'noreply@trizel.ai'`

**What goes wrong:** The CONTEXT.md D-03 enumeration of fallbacks-to-remove names this file but mentions the fallback as `'noreply@example.com'`. Without careful reading, a contributor might miss it (it's not a `trizel.ai` literal). A plain `grep 'trizel.ai'` won't catch it.

**How to avoid:** Plan task referencing this file lists the literal exactly. Plan-checker validation step: grep `partner-actions.ts` for `'noreply@'` (not just `'trizel.ai'`).

## Code Examples

### Concrete refactor — placeholder component

```tsx
// apps/web/app/home/[account]/shipments/_components/email-card-placeholder.tsx
// BEFORE (line 12):
const emailAddress = `shipment+${accountSlug}@trizel.ai`;

// AFTER:
import { EMAIL_INGEST_DOMAIN } from '~/lib/env/email-domain';
// ... inside the component:
const emailAddress = `shipment+${accountSlug}@${EMAIL_INGEST_DOMAIN}`;
```

### Concrete refactor — server-side sender constant

```typescript
// apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts
// BEFORE (line 59):
const NOTIFY_FROM = process.env.EMAIL_SENDER ?? 'noreply@trizel.ai';

// AFTER (matching customer-actions.ts:15-47 precedent):
import { z } from 'zod';
const NOTIFY_FROM = z
  .string({ required_error: 'EMAIL_SENDER is required' })
  .min(1)
  .parse(process.env.EMAIL_SENDER);
```

### Concrete refactor — inline literal `from:` in a mail call

```typescript
// apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts
// BEFORE (line 51, inside sendApprovalRequestEmail):
const result = await mailer.sendEmail({
  to: data.approverEmail,
  from: 'Trizel AI <support@trizel.ai>',
  subject,
  html,
});

// AFTER — module-top declaration:
import { z } from 'zod';
const EMAIL_FROM = z
  .string({ required_error: 'EMAIL_FROM is required' })
  .min(1)
  .parse(process.env.EMAIL_FROM);

// then inside the function:
const result = await mailer.sendEmail({
  to: data.approverEmail,
  from: EMAIL_FROM,
  subject,
  html,
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Hardcoded `'noreply@trizel.ai'` fallback in source | Zod-validated module-load env constant | Codebase convention since Trizel-AI launch (per `customer-actions.ts`, `otp-email.service.ts`) | Phase 49 propagates the convention to 14 more lines. |
| Single `NODE_ENV` per env with bespoke `.env.{ENV}` loading via dotenv-cli | Vercel Custom Environments + committed-but-documentation-only `.env.qa` | Vercel Custom Environments GA'd in Vercel Pro/Enterprise plans (date not pinned but predates 2026-02 doc update) | Trizel can use the documented Vercel feature rather than building a custom env-loading wrapper. |
| Hardcoded `feedback-smtp.us-east-1.amazonses.com` MX assumption | MX hostname per-domain from Resend dashboard | Resend's inbound product has evolved; do not assume legacy AWS-SES hostnames | Runbook copies the actual values from Resend dashboard at config time. |

## Assumptions Log

> Claims I could not fully verify. Discuss-phase should validate these before they become locked decisions; plan-time should validate where they affect the runbook.

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The exact Resend inbound MX hostname is the same across all subdomains added to the same Resend account at the same time (i.e., one MX value works for both `dev.trizel.ai` and `qa.trizel.ai`). | §Decision research: Resend per-subdomain DNS | If wrong: each subdomain has its own MX hostname in the Resend dashboard. Runbook step "copy MX value from Resend dashboard" handles this either way — no actual risk. ASSUMED only for cleanliness of the DNS-record table. |
| A2 | A single `RESEND_API_KEY` works across all inbound and outbound operations for all domains attached to the same Resend account. | §Decision research: Resend; §Runtime State Inventory | If wrong: per-env API keys are needed. Existing Trizel use of `RESEND_API_KEY` already implies one key per account; planner to verify by inspecting the Resend dashboard at runbook-execution time. |
| A3 | Vercel's Trizel project is on a plan that supports at least 1 Custom Environment (Pro: 1, Enterprise: 12). | §Decision research: Next.js .env.qa loading | If wrong (Hobby plan): no Custom Environment available; QA env-var management would need a different mechanism (e.g., Preview-deployment branch tracking — supported on all Vercel plans). Mitigation: ask user to confirm Vercel plan tier at plan-time. |
| A4 | Cloudflare is Trizel's DNS provider (assumed by CONTEXT.md `<code_context>` "Cloudflare DNS — assumed — Trizel-AI's MX records currently live there for `trizel.ai`"). | §Decision research: Resend DNS; `49-DEPLOY.md` runbook | If wrong (e.g., Route53, Namecheap): runbook DNS step language changes but the underlying records are identical. Low risk. |
| A5 | The two refactor-target client components (`invoice-upload-section.tsx`, `email-card-placeholder.tsx`) are NOT referenced by any vitest snapshot containing the literal "trizel.ai". | §Concrete file punch list; §Implementation pattern: vitest | VERIFIED via `grep -rn 'invoices+\|shipment+' apps/web --include='*.test.*'` returning zero hits. Confidence is HIGH for vitest; Playwright e2e was not checked (no e2e tests exist for these two components per the test-file inventory). |
| A6 | `partner-actions.ts:108` `'noreply@example.com'` fallback should be removed in this phase (CONTEXT.md D-03 implies it; the wording "the noreply@example.com fallback in partner-actions.ts:108 falls under the same rule" is unambiguous). | §Concrete file punch list row 13 | If wrong: minor — leaves a domain inconsistency but no behavior break. |
| A7 | The dev-tool app (`apps/dev-tool/.../env-variables-model.ts:799,813`) is out of scope per D-05 even though it's a different app surface from `apps/web`. | §Concrete punch list "OOS" table | Confirmed by D-05 wording. No risk. |

## Open Questions

1. **Does Trizel-AI's Vercel project support Custom Environments?**
   - What we know: Custom Environments require Pro or Enterprise plan. STATE.md / project context does not pin the plan.
   - What's unclear: Pro plan tier vs Enterprise tier (matters only for the number of Custom Environments, not for whether QA can have one).
   - Recommendation: Plan-time step — ask user or check Vercel project settings → Environments tab. If Hobby plan, switch QA to use a Vercel Preview env with branch-tracking (still works, just less ergonomic).

2. **Does the QA Vercel deployment currently exist?**
   - What we know: STATE.md mentions QA promotions ("QA promotion pending") implying a QA environment exists in some form. Phase 47 v1.12 references `quphjipmrzdzfdjmktsb` as the QA Supabase project.
   - What's unclear: Whether QA is currently a Vercel Preview deployment (branch-tracked) or already a Custom Environment.
   - Recommendation: Plan-time discovery — confirm with user or inspect Vercel dashboard. Drives whether the plan includes "create QA Custom Environment" as a setup task or just "add env vars to existing QA env."

3. **Are there in-flight email cron jobs or scheduled tasks that reference a hardcoded `trizel.ai` mailbox?**
   - What we know: The `process-incoming-emails` Supabase edge function (CONTEXT.md `<canonical_refs>`) is recipient-agnostic per CONTEXT.md.
   - What's unclear: Any Supabase cron jobs or other edge functions that hardcode `trizel.ai` in service-account email logic.
   - Recommendation: Plan-time grep of `apps/web/supabase/functions/` for `trizel.ai`. Quick check, low risk.

## Environment Availability

> Phase 49 has external dependencies on DNS, Resend, and Vercel. Probing them requires dashboard access (not shell-accessible from this research session). The table below captures what the planner / executor must confirm at runbook-time.

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Cloudflare DNS console (or current DNS provider) | EMDOMAIN-04 (add MX/TXT/DKIM) | ✓ assumed (Trizel runs prod email today) | n/a | None — DNS records are required to receive mail |
| Resend dashboard access for Trizel account | EMDOMAIN-04 (add inbound routes per env) | ✓ assumed (prod ingest works today) | n/a | None |
| Vercel project admin access | EMDOMAIN-03 (env vars), EMDOMAIN-04 (deploys) | ✓ assumed | n/a | None |
| Vercel plan ≥ Pro (for Custom Environments) | EMDOMAIN-03 (`.env.qa` companion Vercel Custom Env) | ❓ — unverified at research-time | unknown | Vercel Preview env with branch-tracking on a `qa/*` branch namespace |
| `pnpm test` (vitest) | EMDOMAIN-05 (regression tests) | ✓ — vitest config and 30+ existing test files present | vitest v3 (catalog) | None — testing is mandatory per CLAUDE.md |
| Gmail/Outlook account for manual UAT send | EMDOMAIN-05 (UAT) | ✓ — operator has personal email | n/a | Any external email account that can send PDF attachments |

**Missing dependencies with no fallback:** Vercel plan check (Q1 above) is the only unverified blocker. Mitigation: 30 seconds in the Vercel dashboard at plan-time resolves.

**Missing dependencies with fallback:** Vercel Custom Environment (Pro+ only) → Vercel Preview deployment with branch-tracking (all plans).

## Validation Architecture

> Per `.planning/config.json`: `nyquist_validation` is absent from the file (only `workflow.research` is set, to `false`). Per the research-agent rubric, absent = enabled, so this section is included.

### Test Framework

| Property | Value |
|----------|-------|
| Framework | vitest 3 (workspace catalog version), with `@vitejs/plugin-react`, jsdom env, globals enabled |
| Config file | `apps/web/vitest.config.ts` |
| Setup file | `apps/web/test/setup.ts` |
| Quick run command | `cd apps/web && pnpm test:run -- --no-coverage <test-file-glob>` |
| Full suite command | `pnpm --filter web test:run` |

### Phase Requirements → Test Map

| Req ID (proposed) | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| EMDOMAIN-01 | `email-card-placeholder.tsx` renders `shipment+<slug>@<EMAIL_INGEST_DOMAIN>` | unit | `pnpm --filter web test:run apps/web/app/home/[account]/shipments/_components/__tests__/email-card-placeholder.test.tsx` | ❌ Wave 0 (Plan 49-N1) |
| EMDOMAIN-01 | `invoice-upload-section.tsx` renders `invoices+<slug>@<EMAIL_INGEST_DOMAIN>` | unit | `pnpm --filter web test:run apps/web/app/home/[account]/invoices/_components/__tests__/invoice-upload-section.test.tsx` | ❌ Wave 0 (Plan 49-N2 — may need test added to existing test file if one exists for the component) |
| EMDOMAIN-02 | Module-load Zod validation rejects missing `EMAIL_SENDER` | unit (negative — assert module-import throws) | Inline in any of #14-16 refactored modules' new co-located test | ❌ Wave 0 (Plan 49-N3 — optional; manual UAT covers this) |
| EMDOMAIN-04 | Inbound webhook successfully receives email under `dev.trizel.ai` / `qa.trizel.ai` / `trizel.ai` | manual-only | "Send PDF from real Gmail → `invoices+lovisa@<subdomain>` → confirm row in `incoming_emails` table" | manual-only justified — depends on live DNS + Resend |
| EMDOMAIN-04 | Inbound webhook rejects invalid Svix signature | already covered (existing) | `pnpm --filter web test:run apps/web/app/api/email/ingest/__tests__/route.test.ts` — IF such a test exists | ❓ verify at plan-time |

### Sampling Rate

- **Per task commit:** `pnpm --filter web test:run -- <file-under-edit>` (single-file run; ~5s on the targeted component).
- **Per wave merge:** `pnpm --filter web test:run -- --no-coverage` (full vitest suite; runs in ~30s based on the test inventory size).
- **Phase gate:** Full suite green before `/gsd-verify-work`, plus manual UAT per `49-UAT.md`.

### Wave 0 Gaps

- [ ] `apps/web/app/home/[account]/shipments/_components/__tests__/email-card-placeholder.test.tsx` — covers EMDOMAIN-01 placeholder regression for shipment
- [ ] `apps/web/app/home/[account]/invoices/_components/__tests__/invoice-upload-section.test.tsx` — covers EMDOMAIN-01 placeholder regression for invoices. **Check at plan-time if this file already exists**; the test grouping pattern in `_components/__tests__/` is established (per the file inventory).
- [ ] `apps/web/vitest.config.ts` — add `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN: 'test.trizel.ai'` to the `test.env` object so the Zod parse at module-load doesn't crash other tests that transitively import the new shared module.
- [ ] `apps/web/test/setup.ts` — likewise add `process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = ... ?? 'test.trizel.ai'` (matching the pattern already used for `NEXT_PUBLIC_SITE_URL`/`NEXT_PUBLIC_PRODUCT_NAME` on lines 9-10).

## Security Domain

> Required by default (`security_enforcement` not explicitly disabled in `.planning/config.json`).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | no | Phase 49 doesn't touch auth flows. |
| V3 Session Management | no | Same. |
| V4 Access Control | no | RLS unchanged. The inbound webhook already uses the admin client with manual validation per CLAUDE.md "Admin Client Usage" guidance — no change. |
| V5 Input Validation | yes | Two surfaces: (1) Zod validation of `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` at module load (regex restricts to bare-domain shape, blocks operator-error injection of `@`/`/`); (2) the existing Svix signature verification on inbound webhooks (`route.ts:192-258`) is unchanged but per-env-secret-scoped. |
| V6 Cryptography | yes | Svix HMAC-SHA256 webhook verification — already in code, unchanged. The new requirement is per-env secret values (Vercel Custom Environment "qa" carries a distinct `NEXT_RESEND_WEBHOOK_SECRET`). |
| V14 Configuration | yes | Module-load Zod hard-fail on missing env vars matches ASVS "fail securely" — config errors prevent boot rather than silently using a wrong-domain fallback. |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Operator pastes `https://dev.trizel.ai/` into `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` | Tampering / Configuration error | Zod regex `^[a-z0-9.-]+\.[a-z]{2,}$` rejects URLs/protocols at module load. |
| QA deploy accidentally uses prod's `NEXT_RESEND_WEBHOOK_SECRET` | Spoofing / Repudiation | Each Vercel environment (Production/QA/Preview/Development) carries its own secret value; Resend issues per-webhook secrets. Webhook signature verification at `route.ts:320` rejects any inbound request whose signature doesn't match the env's secret. |
| Cross-env email leakage (prod email accidentally ingested by QA) | Information Disclosure | D-09 retires the prod-domain inbound route from dev/qa Resend accounts. After cutover, an email to `invoices+lovisa@trizel.ai` cannot route to QA's `/api/email/ingest` because Resend's dashboard for QA does not have `trizel.ai` as a receiving domain. |
| Race between DNS propagation and Resend route addition | Denial of Service (transient) | Cutover sequence D-08 adds DNS records FIRST, waits for propagation, THEN adds Resend route. |

## Sources

### Primary (HIGH confidence)
- `apps/web/app/api/email/ingest/route.ts` (full file, current at commit on `phase-50/follow-ups-15-16-17` 2026-05-23) — domain-agnostic slug regex confirmed at line 362.
- `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts:15-47` — canonical Zod env-validation precedent.
- `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts:8-40` — second precedent.
- `apps/web/vitest.config.ts:11-20` + `apps/web/test/setup.ts:9-10` — established vitest env-stub pattern.
- `turbo.json` (project root) — `globalEnv` list inspected; new vars added per recommendation #25.
- `https://nextjs.org/docs/app/guides/environment-variables` (v16.2.6, lastUpdated 2026-05-19) — Next.js env loading rules, `NODE_ENV` whitelist, build-time inlining of `NEXT_PUBLIC_*`.
- `https://vercel.com/docs/environment-variables` (lastUpdated 2026-02-23) — env-var precedence.
- `https://vercel.com/docs/deployments/environments` (lastUpdated 2026-02-27) — Custom Environments concept and plan tiers.

### Secondary (MEDIUM confidence)
- `https://resend.com/docs/dashboard/receiving/introduction` — verified multi-domain inbound support; DNS records-list pointer is to the in-dashboard UI rather than enumerated in public docs.
- WebSearch cross-references (Anymail, Svix blog, Resend GitHub `resend-webhooks-ingester`) — confirmed per-webhook signing secrets and Svix verification model.

### Tertiary (LOW confidence — flagged with `[ASSUMED]` tags above)
- Exact MX hostname per subdomain (Assumption A1) — read from Resend dashboard at runbook-execution time.
- Vercel plan tier for Trizel project (Question 1) — confirm at plan-time.

## Metadata

**Confidence breakdown:**
- Concrete file punch list: HIGH — repo greps run on 2026-05-23, master branch baseline.
- Standard stack (Zod / vitest / `@next/env`): HIGH — verified against existing code precedents in the repo + Next.js official docs.
- Next.js `.env.qa` loading mechanism: HIGH — directly quoted from Next.js 16.2.6 docs.
- Vercel env-var precedence + Custom Environments: HIGH — current Vercel docs read 2026-05-23.
- Resend inbound DNS/webhook specifics: MEDIUM — public docs point to dashboard for exact values; assumptions A1/A2 noted.
- Pitfalls: HIGH — each pitfall traced to a verified docs claim or repo file.

**Research date:** 2026-05-23
**Valid until:** 2026-06-23 (30 days for stable docs; re-check Resend inbound if anything dashboard-side changes).

---

## Proposed plan breakdown (4-6 plans)

> Maps to the 6 proposed EMDOMAIN-NN requirement IDs. The planner can collapse plans #4 + #5 into a single ops plan if scope warrants.

| # | Plan name | Objective | Addresses |
|---|-----------|-----------|-----------|
| 49-01 | `lib/env/email-domain.ts` + client-component refactor | Add shared Zod module + refactor the 2 client-component placeholder lines. Add the 2 vitest regression tests. Update `vitest.config.ts` `test.env` + `test/setup.ts`. | EMDOMAIN-01, EMDOMAIN-05 (the 2 unit tests) |
| 49-02 | Server-side sender hardening | Refactor the 14 server-side `from`/sender lines (#3-16 in punch list) to use Zod-validated module-load constants. Drop all literal `'noreply@trizel.ai'` / `'support@trizel.ai'` / `'noreply@example.com'` fallbacks. | EMDOMAIN-02 |
| 49-03 | Env files + `turbo.json` sweep | Update `.env`, `.env.local`, `.env.development`, `.env.production`, `.env.test`, `.env.example`, `.env.production.example`, `.env.local.example`, plus `turbo.json` `globalEnv`. Create new `apps/web/.env.qa` with documentation header. | EMDOMAIN-03 |
| 49-04 | DNS + Resend inbound setup (ops) | Add MX/TXT/DKIM records for `dev.trizel.ai` and `qa.trizel.ai` in Cloudflare. Add Resend inbound routes per env. Pre-deploy smoke test. Set Vercel env-vars per env (incl. QA Custom Environment if not present, or Preview branch-track if Hobby plan). | EMDOMAIN-04 (DNS + Resend portion); EMDOMAIN-03 (Vercel env-vars portion) |
| 49-05 | Code deploy + manual UAT | Merge code change, run manual UAT per `49-UAT.md` per env, retire `trizel.ai` dev/qa Resend route per D-09. | EMDOMAIN-04 (cutover finalization), EMDOMAIN-05 (manual UAT portion) |
| 49-06 | `49-DEPLOY.md` runbook | Author the deploy runbook per D-13: DNS records, Resend config, Vercel env-vars, UAT sequence, rollback. | EMDOMAIN-06 |

> Optional consolidation: Plans 49-04 + 49-05 + 49-06 can fold into a single "ops + runbook" plan if the planner prefers fewer plans. The pre-cutover smoke test in 49-04 is the only step that must run BEFORE 49-01 / 49-02 / 49-03 code lands. Plans 49-01/02/03 can ship in any order relative to each other; they're independent.

## Risks & gotchas (summary)

- **Hard-fail at module load is recoverable in seconds but breaks builds, not just runtime.** Pre-cutover checklist must verify all 4 Vercel envs (Production, Preview, Development, QA Custom Env) have all 5 email-related vars set. (Pitfall 3)
- **`.env.qa` is documentation only on Vercel.** Drift between repo file and Vercel UI values is a hazard; `49-DEPLOY.md` calls this out explicitly. (Pitfall 1, §Vercel env-var precedence)
- **`turbo.json` `globalEnv` invalidation list is incomplete today** even before Phase 49. Sweep adds 5 vars in one go. (§Vercel env-var precedence)
- **`NEXT_PUBLIC_*` is build-time inlined.** Changing the value in Vercel UI requires a redeploy. (Pitfall 4)
- **3 additional in-scope files surfaced by grep** beyond the CONTEXT.md D-03 enumeration (#14, #15, #16 in punch list) must be included in EMDOMAIN-02. Plan-checker tripwire flagged in §Concrete file punch list.
- **Vercel plan tier (Pro vs Hobby) is unverified.** Affects whether QA can be a Custom Environment or must be a Preview branch-track. (Open Question 1, Assumption A3)

---

*Phase: 49-email-ingestion-domain-env-specific-subdomains*
*Researched: 2026-05-23*
