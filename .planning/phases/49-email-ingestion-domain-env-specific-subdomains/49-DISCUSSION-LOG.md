# Phase 49: Email Ingestion Domain — Env-Specific Subdomains — Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in `49-CONTEXT.md` — this log preserves the alternatives considered.

**Date:** 2026-05-23
**Phase:** 49-email-ingestion-domain-env-specific-subdomains
**Areas discussed:** Env var surface & fallback policy, Fixture/mock data sweep scope, Marketing vs ingest domain split, DNS/Resend cutover sequence & .env.qa story

---

## Gray-area selection

| Area | Selected |
|------|----------|
| Env var surface & fallback policy | ✓ |
| Fixture/mock data sweep scope | ✓ |
| Marketing vs ingest domain split | ✓ |
| DNS/Resend cutover sequence & .env.qa story | ✓ |

**User's choice:** All four areas.

---

## Env var surface & fallback policy

### Q1: How should the new NEXT_PUBLIC_EMAIL_INGEST_DOMAIN relate to existing EMAIL_SENDER / EMAIL_FROM / EMAIL_REPLY_TO / SUPPORT_EMAIL / CONTACT_EMAIL vars?

| Option | Description | Selected |
|--------|-------------|----------|
| Single domain var, full-address vars stay (recommended) | NEXT_PUBLIC_EMAIL_INGEST_DOMAIN holds JUST the domain and drives UI placeholders. Existing full-address vars stay env-driven per existing convention. Lowest refactor surface, matches roadmap wording exactly. | ✓ |
| Single domain var + derive sender vars at boot | One root domain var; sender addresses computed as `${prefix}@${ingestDomain}`. Maximally DRY but adds a runtime config layer and breaks the per-address configurability. | |
| Domain var + per-purpose domain vars | Separate inbound/outbound domain vars in case SPF-verified send domain ever diverges. YAGNI for now. | |

**User's choice:** Single domain var, full-address vars stay.

### Q2: What should happen to the source-code fallbacks like `process.env.EMAIL_SENDER ?? 'noreply@trizel.ai'`?

| Option | Description | Selected |
|--------|-------------|----------|
| Hard-fail when env is missing (recommended) | Remove the `?? 'noreply@trizel.ai'` literals. Validate at module load via Zod (matches customer-actions.ts pattern). | ✓ |
| Keep fallback but make it env-aware | Replace literal with `noreply@${NEXT_PUBLIC_EMAIL_INGEST_DOMAIN ?? 'trizel.ai'}`. Dev still boots with missing env. | |
| Keep current literals | Don't touch fallbacks; rely on .env.* files being correct. Lowest risk; literal stays a footgun. | |

**User's choice:** Hard-fail when env is missing.

### Q3: Should NEXT_PUBLIC_EMAIL_INGEST_DOMAIN be NEXT_PUBLIC_ (client-readable) or server-only?

| Option | Description | Selected |
|--------|-------------|----------|
| NEXT_PUBLIC_ (recommended) | Matches roadmap wording. Client components render the placeholder directly in JSX — need NEXT_PUBLIC_. | ✓ |
| Server-only | Render placeholder server-side. More restrictive but inflates refactor scope. | |

**User's choice:** NEXT_PUBLIC_ (recommended).

---

## Fixture/mock data sweep scope

### Q1: How should we handle the `'system@trizel.ai'` / `'processor@trizel.ai'` / `'john.doe@trizel.ai'` / `'user@trizel.ai'` literals in audit/comment/dashboard files?

| Option | Description | Selected |
|--------|-------------|----------|
| Leave them as 'trizel.ai' literals (recommended) | Roadmap says 'test fixtures may keep literals'. These are display-only fallbacks; the domain isn't routed. Touching them adds test-snapshot risk for zero benefit. | ✓ |
| Sweep them with the rest | Replace with `system@${NEXT_PUBLIC_EMAIL_INGEST_DOMAIN}`. Zero-literal policy. Higher snapshot/test risk. | |
| Replace with non-domain sentinels | Replace 'system@trizel.ai' with 'System' (no @). Cleanest semantically; most invasive. | |

**User's choice:** Leave them as 'trizel.ai' literals.

### Q2: What about .env.example / .env.production.example / dev-tool env-variables-model.ts hints?

| Option | Description | Selected |
|--------|-------------|----------|
| Keep trizel.ai literals (recommended) | These are example/documentation values; anchoring on prod is the convention. 'test fixtures may keep literals' principle. | ✓ |
| Update to dev subdomain | Switch to `noreply@dev.trizel.ai` so .env.example seeds a dev-safe default. Inconsistent with other example values. | |
| Replace with `<your-domain>` placeholders | Generic placeholder syntax. Overkill for private repo. | |

**User's choice:** Keep trizel.ai literals.

---

## Marketing vs ingest domain split

### Q1: Marketing email templates reference `https://trizel.ai/images/trizel-logo.png` and `info@trizel.ai`. Handle how?

| Option | Description | Selected |
|--------|-------------|----------|
| Leave as trizel.ai literals — out of scope (recommended) | Marketing site lives at trizel.ai regardless of environment. Logo CDN and info@ are user-visible brand content. Out of scope. | ✓ |
| Parameterize via NEXT_PUBLIC_MARKETING_URL | New sibling env var. YAGNI; inflates phase scope. | |
| Sweep into the ingest-domain refactor | Reuse NEXT_PUBLIC_EMAIL_INGEST_DOMAIN. Would render https://dev.trizel.ai/logo... — broken. | |

**User's choice:** Leave as trizel.ai literals.

### Q2: NEXT_PUBLIC_SITE_URL — touch it in this phase?

| Option | Description | Selected |
|--------|-------------|----------|
| Leave alone — different concept (recommended) | NEXT_PUBLIC_SITE_URL is the app URL, not the email domain. Already env-driven. Different concern. | ✓ |
| Audit & document per-env values in runbook | Don't refactor, but check Vercel values in 49-DEPLOY.md. Belt-and-braces. | |

**User's choice:** Leave NEXT_PUBLIC_SITE_URL alone.

---

## DNS/Resend cutover sequence & .env.qa story

### Q1: Cutover sequence for DNS records + Resend inbound routes?

| Option | Description | Selected |
|--------|-------------|----------|
| DNS + Resend routes first, then code deploy (recommended) | (1) DNS, (2) Resend routes, (3) verify with test send, (4) deploy code. Domain-agnostic regex makes this zero-downtime. | ✓ |
| Code deploy first, then DNS + Resend | UI shows new placeholder before inbound is live. User confusion risk. | |
| Parallel — keep trizel.ai inbound indefinitely | Both addresses route to same webhook. Defeats env-isolation goal. | |

**User's choice:** DNS + Resend routes first, then code deploy.

### Q2: Does QA need a committed .env.qa file?

| Option | Description | Selected |
|--------|-------------|----------|
| Create committed apps/web/.env.qa (recommended) | Mirrors .env.development/.env.production convention. Source-of-truth in repo; secrets layer in Vercel. | ✓ |
| Push QA values via deploy provider only | Cleaner config separation; obscures QA reality from repo readers. | |
| Use .env.production with provider override | Smallest footprint; QA truth lives only in Vercel. | |

**User's choice:** Create committed apps/web/.env.qa.

### Q3: How do we verify the cutover end-to-end?

| Option | Description | Selected |
|--------|-------------|----------|
| Manual UAT send + unit test on placeholder strings (recommended) | Send-and-verify per env + targeted unit tests asserting placeholder uses env var. Regression guard. | ✓ |
| Manual UAT only | Send-and-verify per env, skip unit tests. Lighter scope. | |
| Add ESLint rule banning 'trizel.ai' literal in source | Strongest long-term guard. Biggest config lift; false-positive risk on marketing/fixtures. | |

**User's choice:** Manual UAT send + unit test on placeholder strings.

### Q4: Anything else for 49-DEPLOY.md runbook?

| Option | Description | Selected |
|--------|-------------|----------|
| Standard runbook only (recommended) | DNS records, Resend routes, Vercel env-vars, UAT sequence, rollback. No escalation paths. | ✓ |
| Explicit rollback steps + dual-domain grace period | Standard + "keep trizel.ai inbound for 30 days" clause. | |
| Standard + DKIM/SPF re-verification checklist | Resend may auto-handle DKIM key issuance; checklist for safety. | |

**User's choice:** Standard runbook only.

---

## Claude's Discretion

The user selected the recommended option on every question, so this phase has no explicit "you decide" buckets. Planner has flexibility on:
- Mechanics of the Zod validation refactor (one shared schema vs per-file schemas — both work, choose by file count after grepping the call sites).
- Plan-file granularity (one big `49-PLAN.md` or split into env-files / source-refactor / runbook plans — planner's call based on dependency analysis).
- Whether the Resend inbound-route + DNS work warrants its own non-autonomous plan that gates on user-confirmation that ops steps were completed.

## Deferred Ideas

- ESLint `no-restricted-syntax` rule banning `trizel.ai` literals — deferred (D-12); revisit if domain splits proliferate.
- `NEXT_PUBLIC_MARKETING_URL` companion env var — deferred (D-06); promote to a real phase only when a per-env marketing-site clone exists.
- Computed sender vars from a single root domain — deferred (D-01); revisit if per-purpose env-var sprawl becomes unmaintainable.
- Dual-domain grace period for legacy trizel.ai inbound in dev/qa — deferred (D-09); reconsider only if external partners forward to dev/qa intentionally.
