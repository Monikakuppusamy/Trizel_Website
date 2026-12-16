# Phase 49: Email Ingestion Domain — Env-Specific Subdomains — Context

**Gathered:** 2026-05-23
**Status:** Ready for planning
**Depends on:** Phase 48 (invoice processing must work end-to-end before changing the domain it ingests from). Per ROADMAP.md line 343, Phase 48 is "Resolved via ops (secrets) 2026-05-15".

<domain>
## Phase Boundary

Replace the ~25 hardcoded `trizel.ai` literals scattered across server code, UI placeholders, env files, and outbound-mail `from`/`reply-to` defaults with an env-driven domain so inbound (`invoices+{slug}@…`, `shipment+{slug}@…`) and outbound (`noreply@…`, `support@…`) addresses resolve to `dev.trizel.ai` / `qa.trizel.ai` / `trizel.ai` per environment. Coordinate the supporting DNS records (MX, TXT/SPF/DKIM) and Resend inbound-route configuration per environment so the existing `/api/email/ingest` webhook receives mail under all three subdomains. Cutover is zero-downtime because the inbound webhook (`apps/web/app/api/email/ingest/route.ts:362`) parses `+slug@` with a domain-agnostic regex — the new subdomains can route to the same handler before the code change ships.

In scope:
- New env var `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` (just the domain string, no `@` prefix) added to every committed env file (`.env`, `.env.local`, `.env.development`, `.env.example`, `.env.production`, `.env.test`, plus a new committed `.env.qa`).
- Two client-rendered UI placeholder strings refactored to read the env var: `invoices+${accountSlug}@${NEXT_PUBLIC_EMAIL_INGEST_DOMAIN}` (in `apps/web/app/home/[account]/invoices/_components/invoice-upload-section.tsx:670`) and `shipment+${accountSlug}@${NEXT_PUBLIC_EMAIL_INGEST_DOMAIN}` (in `apps/web/app/home/[account]/shipments/_components/email-card-placeholder.tsx:12`).
- Removal of source-code fallback literals `?? 'noreply@trizel.ai'`, `?? 'support@trizel.ai'`, `|| 'Trizel AI <support@trizel.ai>'` in the server files listed in `<code_context>`. Replaced with Zod-validated required env vars at module load (matching the pattern already in `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts:15-38` and `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts:8-31`).
- New `apps/web/.env.qa` committed file with QA-shaped values (mirrors existing `.env.development` / `.env.production` convention).
- DNS records (MX + TXT/SPF/DKIM as Resend specifies) for `dev.trizel.ai` and `qa.trizel.ai`. Prod stays at `trizel.ai`.
- Resend inbound routes per environment, each pointing to the env-specific `/api/email/ingest` webhook URL.
- Manual end-to-end UAT (send `invoices+lovisa@dev.trizel.ai`, `…@qa.trizel.ai`, `…@trizel.ai`; confirm row lands in `incoming_emails`).
- Two unit tests asserting `invoice-upload-section.tsx` and `email-card-placeholder.tsx` render the placeholder using `process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` (regression guard).
- `49-DEPLOY.md` runbook: DNS records to add, Resend inbound-route config per env, Vercel env-var values per env, manual UAT send sequence, rollback plan (delete new Resend route + revert env).

Out of scope:
- Audit-trail / comment / dashboard fallback display strings (`'system@trizel.ai'`, `'processor@trizel.ai'`, `'john.doe@trizel.ai'`, `'user@trizel.ai'`) in `invoice-actions.ts`, `invoice-audit-trail-client.tsx`, `invoice-comments-client.tsx`, `invoice-detail-view.tsx`, `dashboard-queries.ts` — kept as literals per D-04.
- `.env.example` / `.env.production.example` / dev-tool env-var hints in `apps/dev-tool/app/variables/lib/env-variables-model.ts:799,813` — anchored on prod (`trizel.ai`) per D-05.
- Marketing email templates (`contact-form-email.tsx`, `contact-acknowledgment-email.tsx`) — logo URLs (`https://trizel.ai/images/trizel-logo.png`) and `info@trizel.ai` stay literal per D-06.
- `NEXT_PUBLIC_SITE_URL` — different concept (app URL, not email domain). Already env-driven; not refactored or renamed in this phase per D-07.
- An ESLint `no-restricted-syntax` rule banning `trizel.ai` literals — rejected per D-12 (false-positive risk on marketing templates and audit fixtures that are intentionally kept).
- Marketing-site clone for QA / a `NEXT_PUBLIC_MARKETING_URL` env var — YAGNI; the marketing site lives at `trizel.ai` always per D-06.

</domain>

<decisions>
## Implementation Decisions

### Env var shape

- **D-01 (Single domain-only var, no per-purpose vars):** Add exactly one new env var, `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, whose value is the bare domain string (e.g., `dev.trizel.ai`, `qa.trizel.ai`, `trizel.ai`) — not a full address, not a URL. Existing full-address vars (`EMAIL_SENDER`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`, `CONTACT_EMAIL`) stay as independent full-address vars and get per-env values in the committed `.env.*` files. Reason: the codebase already treats each sender address as independently configurable; computing them from a root domain at runtime would break that contract and add a config layer for no payoff at this scale. Matches the roadmap's wording "One env var (`NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`) drives every user-visible mailbox string" exactly — "mailbox string" = the UI placeholder strings, not every outbound `from` address.

- **D-02 (NEXT_PUBLIC_ prefix is required):** The client components rendering the placeholder strings (`invoice-upload-section.tsx`, `email-card-placeholder.tsx`) read the env var directly inside JSX — `NEXT_PUBLIC_` is the only way to expose it to the browser bundle. Also signals correctly that this value is not a secret.

- **D-03 (Hard-fail on missing required envs):** Remove the `?? 'noreply@trizel.ai'`, `?? 'support@trizel.ai'`, and `|| 'Trizel AI <support@trizel.ai>'` literal fallbacks in `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts:59`, `apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts:51`, `apps/web/app/home/[account]/rate-cards/_lib/server/notification-service.ts:38`, `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-email.service.ts:53`, `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:121,150,325,334,339,623`, and `apps/web/app/home/[account]/invoices/_lib/server/invoice-actions.ts` (where applicable). Replace with Zod-validated required env vars at module load (pattern from `customer-actions.ts:15-38` and `send-vendor-invitation-email-simple.ts`). Reason: silent fallback to a prod-domain literal in dev/qa is a footgun that has already shipped to prod-shaped values in test runs; fail-fast at boot prevents reintroduction. The `noreply@example.com` fallback in `partner-actions.ts:108` falls under the same rule.

### Sweep scope

- **D-04 (Audit/comment fallback display strings stay literal):** Do not touch `'system@trizel.ai'`, `'processor@trizel.ai'`, `'john.doe@trizel.ai'`, `'user@trizel.ai'` in `apps/web/app/home/[account]/invoices/_lib/server/invoice-actions.ts:68,84`, `apps/web/app/home/[account]/invoices/[id]/_components/invoice-audit-trail-client.tsx:47,63,79,95`, `apps/web/app/home/[account]/invoices/[id]/_components/invoice-comments-client.tsx:144`, `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx:293`, and `apps/web/app/home/[account]/_lib/server/dashboard-queries.ts:45`. These are display-only fallbacks shown when the real user-email lookup returns null; the domain in the string is cosmetic and is not routed anywhere. Roadmap explicitly says "test fixtures may keep literals" — extend the spirit of that clause to these UI fallbacks. Touching them inflates phase scope and risks snapshot/unit-test fallout for zero functional benefit.

- **D-05 (`.env.example`, `.env.production.example`, dev-tool hints stay literal on `trizel.ai`):** `apps/web/.env.example`, `apps/web/.env.production.example`, and the example strings in `apps/dev-tool/app/variables/lib/env-variables-model.ts:799,813` are documentation. Anchor them on prod (`trizel.ai`) consistently with every other example value in the same files. Reason: the audience for these examples is internal devs who know the convention; switching to `dev.trizel.ai` in examples would imply a per-env example convention that doesn't exist elsewhere.

- **D-06 (Marketing email templates and `info@trizel.ai` are out of scope):** Leave `https://trizel.ai/images/trizel-logo.png` and `info@trizel.ai` literals in `apps/web/app/(marketing)/contact/_lib/email-templates/contact-form-email.tsx:32,221` and `apps/web/app/(marketing)/contact/_lib/email-templates/contact-acknowledgment-email.tsx:30,143,221` unchanged. The marketing site lives at `trizel.ai` regardless of environment, so these URLs do not need to vary per env. Do not introduce a `NEXT_PUBLIC_MARKETING_URL` companion var — YAGNI; revisit only when a per-env marketing-site clone exists. Researcher: capture this explicitly in the planner output so the planner does not accidentally include these files in the sweep.

- **D-07 (`NEXT_PUBLIC_SITE_URL` is not in scope):** Leave the existing `NEXT_PUBLIC_SITE_URL` env var alone. It is the *app* URL (used for invitation links, password-reset links, billing redirect URLs, admin-dashboard links via consumers like `apps/web/app/home/[account]/invoices/_lib/server/email.service.ts:40`, `resolution-actions.ts:295`, `partner-actions.ts:83,119`, `rate-card-vendor-actions.ts:217,1352`). It is already env-driven (`localhost:3000` in dev, etc.) and conceptually different from the email ingest domain. Do not rename, refactor, or audit values in this phase.

### Cutover sequence

- **D-08 (DNS + Resend routes first, then code deploy):** Dependency order is: (1) Add MX + TXT/SPF/DKIM records for `dev.trizel.ai` and `qa.trizel.ai` (Cloudflare DNS — `trizel.ai` DNS already lives there for the prod inbound route). (2) Add Resend inbound routes for each new subdomain, each pointing at the env-specific `/api/email/ingest` webhook URL with the env-specific Svix webhook secret. (3) Send a single test email from a local Gmail (e.g. `invoices+test-route@dev.trizel.ai`) and confirm a row lands in the dev `incoming_emails` table — this proves the route works *before* any code ships. (4) Then deploy the code change (env-driven placeholders + Zod-validated sender vars + new `.env.qa`). Reason: the inbound webhook regex (`apps/web/app/api/email/ingest/route.ts:362`) is domain-agnostic; the new subdomains route to the same handler whether or not the UI change is live. Zero-downtime; rollback is "delete the new Resend route" without any code revert.

- **D-09 (Single inbound route per env post-cutover; no dual-domain grace period):** Once code ships, retire the `trizel.ai` Resend inbound route for the dev/qa apps. Prod keeps `trizel.ai`. Reason: keeping `trizel.ai` active in dev/qa defeats the env-isolation goal of this phase (prod-domain emails would still hit dev). Users do not have saved addresses for dev/qa apps yet (these are internal-tester environments), so there's no long-tail concern. Prod inbound was always `trizel.ai` and continues to be; no change there.

### .env file strategy

- **D-10 (Create committed `apps/web/.env.qa`):** Add a new committed env file at `apps/web/.env.qa` mirroring the structure of `apps/web/.env.development` and `apps/web/.env.production`. Set `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=qa.trizel.ai`, `EMAIL_SENDER=noreply@qa.trizel.ai`, `EMAIL_FROM=Trizel <noreply@qa.trizel.ai>`, `EMAIL_REPLY_TO=support@qa.trizel.ai`, `SUPPORT_EMAIL=support@qa.trizel.ai`, `CONTACT_EMAIL=noreply@qa.trizel.ai`. Reason: matches the existing convention; new devs can read `.env.qa` to know what QA looks like; deploy provider (Vercel) overrides only the real secrets (`RESEND_API_KEY`, `NEXT_RESEND_WEBHOOK_SECRET`, etc.) on top of the committed file. Do **not** commit secrets — `.env.qa` carries only non-secret config (domain strings, sender display names, URLs). Researcher: verify the Next.js env-loading order resolves `.env.qa` from a custom build flag or `NODE_ENV` value, and pin the loading mechanism in the plan (this is the one piece that may need a small change in `apps/web/package.json` build/start scripts or in `next.config.ts`).

- **D-11 (Update existing committed env files):**
  - `apps/web/.env` → `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=trizel.ai` (root file, prod default)
  - `apps/web/.env.local` → `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=dev.trizel.ai`, `EMAIL_SENDER=noreply@dev.trizel.ai`
  - `apps/web/.env.development` → same as `.env.local` (dev runtime defaults)
  - `apps/web/.env.production` → `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=trizel.ai` (already correct domain, just add the new var)
  - `apps/web/.env.test` → `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=test.trizel.ai` or `localhost.trizel.ai` (test-fixture-only; tests don't actually send mail)
  - `apps/web/.env.example` and `apps/web/.env.production.example` → keep all values anchored on `trizel.ai` per D-05; just add the new var line with `trizel.ai` as the documented example.

### Verification

- **D-12 (Manual UAT send + targeted unit test for placeholder strings; no codebase-wide ESLint rule):** Verification surface is:
  1. **Manual UAT (per env):** Send a PDF attachment from a real Gmail account to `invoices+lovisa@dev.trizel.ai` (dev), `…@qa.trizel.ai` (QA), and `…@trizel.ai` (prod — existing path). Confirm a row lands in `incoming_emails` with the correct `account_id` lookup from the slug. Repeat once for the shipment ingestion path (`shipment+lovisa@…`). Pass evidence in `49-UAT.md`.
  2. **Targeted unit tests (2):** A test for `invoice-upload-section.tsx` that mocks `process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=dev.trizel.ai` and asserts the rendered placeholder contains `invoices+{accountSlug}@dev.trizel.ai`. A second test for `email-card-placeholder.tsx` doing the same for `shipment+…`. These are regression guards — they fail loudly if anyone reintroduces a literal `trizel.ai` in those two components.
  No ESLint `no-restricted-syntax` rule banning `trizel.ai` repo-wide (rejected because the marketing templates and audit-trail fixtures are intentionally kept as literals per D-04/D-06 — a global rule would either false-positive on them or require an unwieldy allow-list).

### Runbook

- **D-13 (Standard `49-DEPLOY.md` runbook):** Capture in `49-DEPLOY.md`:
  1. Cloudflare DNS records to add per env (MX `feedback-smtp.us-east-1.amazonses.com` or whatever Resend specifies; TXT for SPF; TXT for DKIM keys generated by Resend).
  2. Resend inbound-route config per env (route domain, recipient pattern `+*@`, webhook URL, signing secret).
  3. Vercel env-var values per env (the same as committed `.env.*` files for non-secrets, plus the real secrets).
  4. Manual UAT send sequence (see D-12).
  5. Rollback plan: delete the new Resend inbound route(s); revert the env-file commits; the source-code fallback removal (D-03) is the only piece that needs a code revert if rolled back, since the Zod validation would crash boot without `EMAIL_SENDER` set.
  No DKIM/SPF re-verification checklist row (Resend handles the per-subdomain DKIM key issuance automatically; just need to add the DNS records it gives you).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Source — Roadmap & Requirements
- `.planning/ROADMAP.md` §"Phase 49: Email Ingestion Domain — Env-Specific Subdomains" (line 271, success criteria at lines 275-279). Note line 273 records the Phase 48 dependency; ROADMAP.md line 343 confirms Phase 48 is resolved.
- `.planning/REQUIREMENTS.md` — no formal requirement IDs yet for Phase 49 (ROADMAP.md line 274 says "TBD (define during planning)"). Planner to mint EMDOMAIN-01..0N during plan-phase.

### Existing code — must read before refactor
- `apps/web/app/api/email/ingest/route.ts` (full file; especially line 360-376 where the slug-from-recipient regex parses `+(.+)@` domain-agnostically — this is what makes zero-downtime cutover possible).
- `apps/web/supabase/functions/process-incoming-emails/index.ts` — read line 133-180 to confirm the downstream pipeline keys off `incoming_emails.account_id` only; it does not care which subdomain the email arrived under.
- `apps/web/app/home/[account]/invoices/_components/invoice-upload-section.tsx:670` — one of the two client components that renders the inbound placeholder.
- `apps/web/app/home/[account]/shipments/_components/email-card-placeholder.tsx:12` — the other.

### Existing patterns to follow
- `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts:15-38` — Zod-validated required env var pattern. Reuse this exact shape for hardening `EMAIL_SENDER`, `EMAIL_FROM`, etc. when removing the literal fallbacks.
- `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts:8-31` — same pattern, additional reference.
- `apps/web/config/feature-flags.config.ts` (project context) — Zod-validation-at-module-load reference pattern, no email-specific content but same shape.

### Surface to refactor (full list — planner will derive from this)
- Server fallback removal (D-03):
  - `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts:59`
  - `apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts:51`
  - `apps/web/app/home/[account]/rate-cards/_lib/server/notification-service.ts:38`
  - `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-email.service.ts:53`
  - `apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts:121, 150, 325, 334, 339, 623`
  - `apps/web/app/home/[account]/partners/_lib/server/partner-actions.ts:108` (the `'noreply@example.com'` fallback — same fail-fast rule)
- Env files to update (D-10, D-11):
  - `apps/web/.env`, `apps/web/.env.local`, `apps/web/.env.development`, `apps/web/.env.production`, `apps/web/.env.test`, `apps/web/.env.example`, `apps/web/.env.production.example`, `apps/web/.env.local.example`
  - `apps/web/.env.qa` (new file)

### Out-of-scope but referenced (so planner knows NOT to touch)
- `apps/web/app/home/[account]/invoices/_lib/server/invoice-actions.ts:68, 84` — audit-trail fixtures (D-04)
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-audit-trail-client.tsx:47, 63, 79, 95` — audit-trail fixtures (D-04)
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-comments-client.tsx:144` — comment-author fallback (D-04)
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx:293` — comment-author fallback (D-04)
- `apps/web/app/home/[account]/_lib/server/dashboard-queries.ts:45` — dashboard fixture (D-04)
- `apps/web/app/(marketing)/contact/_lib/email-templates/contact-form-email.tsx:32, 221` — marketing logo + branding (D-06)
- `apps/web/app/(marketing)/contact/_lib/email-templates/contact-acknowledgment-email.tsx:30, 143, 221` — marketing logo + branding (D-06)
- `apps/dev-tool/app/variables/lib/env-variables-model.ts:799, 813` — dev-tool example hints (D-05)

### Planning artifacts to create
- `49-PLAN.md` (or multiple `49-NN-PLAN.md` files if scope warrants — planner decides)
- `49-DEPLOY.md` (runbook per D-13)
- `49-UAT.md` (UAT evidence post-execution per D-12)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Domain-agnostic inbound regex** (`apps/web/app/api/email/ingest/route.ts:362`): `recipientEmail.match(/\+(.+)@/)` extracts the slug regardless of the domain after the `@`. No change needed — this is what enables zero-downtime DNS-first cutover.
- **Zod-validated required env pattern** (`customer-actions.ts:15-38`, `send-vendor-invitation-email-simple.ts:8-31`): copy this shape for hardening the email sender vars when removing the literal fallbacks. Keeps the validation co-located with the consumer instead of centralizing into a global config object.
- **Existing per-env committed env files** (`.env`, `.env.local`, `.env.development`, `.env.production`, `.env.test`, plus `.example` siblings): convention is clear — non-secret config gets committed, real secrets get Vercel/Supabase overrides. Phase 49 adds `.env.qa` to fill the gap.

### Established Patterns
- **Env files are committed for non-secret config** — Trizel-AI already commits `.env.development` and `.env.production` with shaped non-secret values. The new `.env.qa` follows that.
- **`process.env.X` read at module load, NOT lazily** — the Zod-validation pattern (`customer-actions.ts`) reads + validates at module-import time. If you mistakenly read inside a hot function, you lose the fail-fast property. Researcher: confirm in the plan that Zod validation runs at module load for every refactored sender.
- **Resend webhook signed with Svix** (`route.ts:192-258`) — per-env webhook secret (`NEXT_RESEND_WEBHOOK_SECRET`). Each env's Resend route needs its own webhook secret; the runbook (D-13) captures this.
- **NEXT_PUBLIC_ prefix means client-readable** — the placeholder strings render in client components, so `NEXT_PUBLIC_` is required (D-02).

### Integration Points
- **Cloudflare DNS** (assumed — Trizel-AI's MX records currently live there for `trizel.ai`). Adding `dev.trizel.ai` and `qa.trizel.ai` MX + TXT records is a configuration step in Cloudflare, not a code change. Captured in `49-DEPLOY.md`.
- **Resend inbound-route configuration** — each subdomain needs its own route in Resend's dashboard pointing to the env-specific `/api/email/ingest` webhook URL with the env-specific Svix secret. Configuration step, not a code change.
- **Vercel env-var configuration** — once `.env.qa` is committed, Vercel still needs the real secrets (`RESEND_API_KEY`, `NEXT_RESEND_WEBHOOK_SECRET`) configured per env. The committed `.env.*` files set non-secret defaults; Vercel layers secrets on top.

### Risk surface
- **Next.js env-file loading order for `.env.qa`** — Next.js loads `.env.{NODE_ENV}` by default (`.env.development`, `.env.production`, `.env.test`). There is no built-in `.env.qa` loading path. Researcher: verify whether QA deploys set `NODE_ENV=production` (with `.env.production` overridden by Vercel env-vars) or actually use a custom mechanism. If `.env.qa` ends up unused by the runtime, it becomes documentation-only and the QA values still need to live in Vercel — that's still fine, just adjust D-10's framing.
- **Test suite snapshots** — search for any vitest snapshot or assertion containing the literal `invoices+` or `shipment+` followed by `@trizel.ai`. None expected since the UI placeholders are unique to invoice-upload-section.tsx and email-card-placeholder.tsx, but planner should grep before refactor.
- **Resend free-tier inbound limit** — each Resend account has per-domain inbound limits. Adding two new domains may incur additional cost; check the Resend billing dashboard before configuring routes for dev and qa.

</code_context>

<specifics>
## Specific Ideas

- Roadmap line 281 calls out a "UI hint: yes (mailbox display strings)" — i.e., this phase has a tiny UI surface (two placeholder strings). No new screens, no new components.
- The `incoming_emails` and `email_attachments` tables (consumed by `process-incoming-emails/index.ts`) need no schema change — they already store `recipient` as a free-form string and the downstream pipeline keys off `account_id`.
- Roadmap success criterion #3 says "Ops runbook captured in `49-DEPLOY.md`" — single artifact, no separate ops doc tree.

</specifics>

<deferred>
## Deferred Ideas

- **ESLint `no-restricted-syntax` rule banning `trizel.ai` literals** — considered and rejected (D-12). Worth revisiting if a future phase introduces a third out-of-scope domain split and the manual discipline of the fixture/marketing carve-outs becomes hard to enforce in code review.
- **`NEXT_PUBLIC_MARKETING_URL` companion env var** — not needed today (D-06). Promote to a real phase only when a per-env marketing-site clone exists.
- **Computed sender vars from a single root domain** (D-01 alternative) — rejected for this phase but a legitimate future cleanup if more sender purposes get added and the per-purpose env-var sprawl becomes unmaintainable.
- **Dual-domain grace period (keep `trizel.ai` Resend route live in dev/qa for 30 days)** — rejected for this phase (D-09) since dev/qa are internal-tester envs with no long-tail user-saved addresses. Reconsider only if external partners ever forward to dev/qa intentionally.

</deferred>

---

*Phase: 49-email-ingestion-domain-env-specific-subdomains*
*Context gathered: 2026-05-23*
