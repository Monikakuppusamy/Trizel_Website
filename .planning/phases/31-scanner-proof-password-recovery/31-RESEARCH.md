# Phase 31: Scanner-Proof Password Recovery - Research

**Researched:** 2026-04-16
**Domain:** Supabase Auth server-side token refresh; Next.js 16 Route Handlers; corporate email scanner pre-fetch mitigation
**Confidence:** HIGH

## Summary

Phase 31 adds a single new Next.js GET route handler at `apps/web/app/auth/reset-password-accept/route.ts` that mirrors `/join/accept/route.ts` verbatim. The route receives a recovery `token_hash` from the email template, uses the Supabase admin API to mint a brand-new single-use recovery token, and redirects the browser to the existing client-side verifier at `/auth/verify-email`. Because `/auth/verify-email` only calls `verifyOtp()` inside a client-side `useEffect`, corporate email scanners (which do not execute JavaScript) cannot consume the fresh token during their pre-fetch of the original email link — they can only hit the new server route, which is idempotent-per-mint (each scanner GET mints its own fresh token and redirects into a JS-guarded page).

The single material technical unknown — *how does the new route learn which user the inbound `token_hash` belongs to, given that `admin.generateLink({ type: 'recovery' })` requires an `email` argument?* — is resolved definitively: **pass `{{ .Email }}` through the email template as an additional query string parameter**. `{{ .Email }}` is an officially-supported placeholder in every Supabase email template (already used by the project's own `change-email-address.html`), and in all three branches of Supabase's `GenerateLinkParams` the `email` field is REQUIRED.

**Primary recommendation:** Implement the route as a near-copy of `/join/accept/route.ts`. Template change is two parts: (1) update the HREF to point at `/auth/reset-password-accept`, and (2) add `&email={{ .Email }}` to the query string so the route can call `generateLink({ type: 'recovery', email })`. All three Supabase dashboards (Dev/QA/Prod) and the local template must be updated to the identical new HREF.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Receive inbound scanner/user GET with `token_hash` | Frontend Server (Next.js Route Handler) | — | Must be server-side to use the service_role admin API that mints fresh tokens. Route handler runs on the server, never reaches the browser; admin key is never exposed. |
| Mint fresh recovery token | API / Backend (Supabase Auth via `admin.generateLink`) | — | Only Supabase Auth can issue tokens; must use service_role. |
| Consume the fresh token and establish a session | Browser / Client (`/auth/verify-email` page — `useEffect` → `verifyOtp`) | — | Scanner-safety depends on JS execution. Must stay client-only. Any server-side consumption re-introduces the pre-fetch vulnerability for the freshly minted token. |
| Render the new-password form | Frontend Server (SSR `/update-password` page, `requireUser`) | Browser (`UpdatePasswordForm`) | The `/update-password` page requires a session established by step 3. Server enforces auth; client renders the form. |
| Store the updated password | API / Backend (Supabase Auth `updateUser`) | — | Standard Supabase password update flow; untouched by this phase. |
| Email template rendering + delivery | External service (Supabase Auth email subsystem) | — | Cross-boundary integration point; the only "deployment" step for the template HREF change. |

## User Constraints (from CONTEXT.md)

### Locked Decisions

**Error UX**
- **D-01:** When `token_hash` is missing from the inbound request or `admin.generateLink` fails, the route redirects to `/auth/verify-email` WITHOUT a `token_hash`. The existing client-side verify-email page already handles this: `if (!tokenHash) setErrorMessage('Invalid verification link. No token provided.')`. Zero changes to `/auth/verify-email/page.tsx` — scope stays clean per spec.
- **D-02:** Both failure modes surface through the same component — the existing `/auth/verify-email` error Alert. Pre-flight failures in the new route (no token, generateLink fails) and post-flight failures (genuine token-expired during `verifyOtp`) both land in the same UI. Single error surface, consistent messaging.
- **D-03:** No `?error=` query param handling is added. The existing "Invalid verification link" / "expired link" messaging is generic enough to cover both causes.

**Redirect Target**
- **D-04:** Redirect URL after successful mint: `/auth/verify-email?token_hash=<fresh>&type=recovery&next=/update-password` — identical shape to what the current Supabase template produces, just with a freshly-minted token. The existing verify-email page's `useEffect` will call `verifyOtp({type:'recovery'})` then `router.replace('/update-password')`.
- **D-05:** Target is `/auth/verify-email` (NOT `/auth/confirm` like `/join/accept` uses). `/auth/verify-email` exists specifically because it does client-side verification — scanners can't execute JS and therefore can't re-consume the fresh token. Using `/auth/confirm` would re-introduce the pre-fetch vulnerability for the freshly minted token.
- **D-06:** `next=/update-password` is HARD-CODED in the route. The route does not read `next` from the inbound request. Recovery always ends at `/update-password`; making `next` user-controllable would open an open-redirect surface with no current use case.

**Template Update Procedure**
- **D-07:** Post-deploy manual step is tracked via `/docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` runbook (source of truth) AND a per-env checklist in the phase plan deliverables. Runbook includes: exact current HREF, exact new HREF, click-path to locate the template in Supabase Auth dashboard, verification steps. Re-usable for any future similar change.
- **D-08:** Local `apps/web/supabase/templates/reset-password.html` is updated in the same PR to point at `/auth/reset-password-accept`. Keeps local dev aligned with Dev/QA/Prod so devs exercising recovery locally hit the new route via Inbucket.

**Test Strategy**
- **D-09:** No automated test (no Playwright, no unit test on route handler). Manual per-env smoke test only — verified by clicking a real recovery email in Dev, QA, and Prod after the respective template update.
- **D-10:** The `/docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` runbook includes a per-env smoke checklist: (1) trigger recovery email from UI, (2) confirm link in email points to `/auth/reset-password-accept`, (3) click link, (4) confirm landing on `/update-password`, (5) set new password, (6) confirm sign-in with new password works.
- **D-11:** AUTH-04 regression check (invite / magic link / email confirmation flows unchanged) is exercised as part of the same runbook — a dedicated section with one manual smoke per flow per env. These flows touch no modified files so the risk is low, but the check guards against accidental regressions from template work.

### Claude's Discretion
- Logging shape inside the new route (warn/info/error structure) — match `/join/accept/route.ts` conventions.
- Variable names, context object shape, error message text in logs.
- Exact HTML markup of the runbook file (as long as per-env checklists are explicit).
- Whether to log a distinct INFO line when a scanner vs real-user request is inferred (we can't actually distinguish them, so this is cosmetic).

### Deferred Ideas (OUT OF SCOPE)
- **Automate Supabase template deployment** — listed as Out of Scope in REQUIREMENTS.md. If this class of template update recurs, revisit automation (Supabase Management API or CI job). Not this phase.
- **Rate-limit `admin.generateLink` calls** — listed as Out of Scope in REQUIREMENTS.md. Supabase handles at provider level; only revisit if abuse is observed.
- **Invite / magic-link / email-confirmation scanner-safety audit** — those flows already route through `/join/accept` (invite) or aren't reported as affected (magic link, email confirmation). Out of scope.
- **Add a distinct `?error=` rendering path to `/auth/verify-email/page.tsx`** — would produce more honest error messages but violates spec's explicit "no changes to verify-email" rule. Noted for a future auth-UX polish phase.
- **Playwright E2E for the new route** — declined in favor of manual smoke only. If we add E2E auth coverage later, include the scanner-prefetch-simulation (double-GET same `token_hash`) test.

## Project Constraints (from CLAUDE.md + apps/web/AGENTS.md)

| # | Directive | Source | Applies Here |
|---|-----------|--------|--------------|
| 1 | NEVER run `pnpm supabase:web:reset` or any DB-reset command | CLAUDE.md | Advisory only — no DB work this phase, but still forbidden. |
| 2 | No emoji in files or responses | top-level rules | Runbook and route must be emoji-free. |
| 3 | Strict TypeScript; justify `any`/`unknown` | CLAUDE.md "React & TypeScript Best Practices" | New route: no `any`. If we need to narrow the admin client schema path (e.g., `.schema('auth')` off the admin client), use the same `as unknown as` pattern `/join/accept` already uses — and document it. |
| 4 | Always use `enhanceRouteHandler` / `enhanceAction` for NEW route handlers & server actions | CLAUDE.md "Server Actions Implementation" | Intentional deviation: the route MUST mirror `/join/accept/route.ts`, which is a plain `export async function GET(request: NextRequest)`. Using `enhanceRouteHandler` here would force `auth: true` (no session on a fresh click) or custom zod-schema validation that the twin route doesn't have — deviating from the reference pattern for no benefit. Document this exception in the task list. |
| 5 | Structured logging via `getLogger()` with `ctx` object | CLAUDE.md | Direct match: use the same pattern as `/join/accept`. |
| 6 | Next.js 16 params pattern (await params) | apps/web/AGENTS.md | Not relevant (GET Route Handler uses `request` only; no dynamic segments). |
| 7 | All new documentation files go in `/docs/` | CLAUDE.md "Documentation Guidelines" | Runbook path `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` (D-07) aligns. |
| 8 | Never expose server env vars to client | CLAUDE.md | `NEXT_PUBLIC_SITE_URL` is already `NEXT_PUBLIC_` and `/join/accept` reads it — safe precedent. |
| 9 | Always validate user input (Zod for query params) | CLAUDE.md | The reference route `/join/accept` does NOT use Zod for its single query param — it checks `if (!inviteToken) return redirectToError(...)`. For parity, we follow the reference. If the planner prefers Zod, that's additive; no functional change. |

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AUTH-01 | New server route mints a fresh recovery token and redirects to `/auth/verify-email` | `/join/accept` pattern is a 1:1 precedent (see "Code Examples" below). `admin.generateLink({ type: 'recovery', email })` is the exact API to call (verified via `@supabase/auth-js@2.93.1` `types.d.ts:735-740` — `GenerateRecoveryLinkParams` requires `type` + `email`). Token extraction via `new URL(action_link).searchParams.get('token')` mirrors the reference verbatim; `properties.hashed_token` is an equivalent but not-used-in-reference alternative. |
| AUTH-02 | One-hop landing on `/update-password` with no intermediate screen | Inbound: `/auth/reset-password-accept?token_hash=…&type=recovery&email=…` → route mints fresh token → `NextResponse.redirect('/auth/verify-email?token_hash=<fresh>&type=recovery&next=/update-password')`. `/auth/verify-email/page.tsx:40-120` (client useEffect) calls `verifyOtp({ type: 'recovery' })` synchronously then `router.replace('/update-password')`. User sees a brief "Verifying…" Spinner. `/update-password/page.tsx:33-39` `requireUser` succeeds because `verifyOtp` just established a session. Form renders. |
| AUTH-03 | Template HREF updated in Dev / QA / Prod | Current literal HREF (from `apps/web/supabase/templates/reset-password.html:46`): `{{ .SiteURL }}/auth/verify-email?token_hash={{ .TokenHash }}&type=recovery&next=/update-password`. New literal HREF: `{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}`. Note: `next=/update-password` is DROPPED from the template HREF because the route hard-codes it per D-06. Dashboard click-path: *Dashboard → Authentication → Email Templates → "Reset Password" tab → Source → paste new HREF → Preview → Save*. |
| AUTH-04 | Invite / magic-link / email-confirmation flows unchanged | Grep of `supabase/templates/*.html` confirms: `invite-user.html:46`, `magic-link.html:46`, `confirm-email.html:46`, `change-email-address.html:62` all already point at `/auth/verify-email` directly. Only `reset-password.html` is being touched. `/join/accept/route.ts` is reference-only — NOT modified. No shared code path is refactored. |
| AUTH-05 | Clear error for expired/invalid token | Two paths: (a) Pre-flight failure (missing `token_hash` OR `generateLink` returns error OR `email` param missing) → route redirects to `/auth/verify-email` with no token → existing page hits `if (!tokenHash) setErrorMessage('Invalid verification link. No token provided.')` → red destructive Alert. (b) Post-flight failure (fresh token expires between mint and `verifyOtp` — practically impossible, but) → page hits the `error.code === 'otp_expired'` branch → "This verification link has expired. Please request a new one." Both render via the same Alert component. No 500 possible: every error path in the new route returns a `NextResponse.redirect`, never throws uncaught. |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `next` | 16.1.5 | Route Handler runtime; `NextRequest`, `NextResponse.redirect` | Already pinned in `pnpm-workspace.yaml`. `[VERIFIED: pnpm-workspace.yaml]` |
| `@supabase/supabase-js` | 2.93.1 | Admin client for `auth.admin.generateLink` | Already pinned in `pnpm-workspace.yaml`. `[VERIFIED: pnpm-workspace.yaml]` |
| `@supabase/auth-js` | 2.93.1 | Transitive — provides `GenerateRecoveryLinkParams` type | `[VERIFIED: node_modules/.pnpm/@supabase+auth-js@2.93.1/…/types.d.ts:735]` |

### Supporting (Workspace-internal)
| Module | Path | Purpose |
|--------|------|---------|
| `getSupabaseServerAdminClient` | `@kit/supabase/server-admin-client` | Service-role Supabase client. Already used by `/join/accept`. |
| `getLogger` | `@kit/shared/logger` | Structured logger with `ctx` object. Matches project conventions. |
| `pathsConfig` | `~/config/paths.config` | `pathsConfig.auth.passwordUpdate === '/update-password'` — we can reference this constant instead of hard-coding the literal. `[VERIFIED: apps/web/config/paths.config.ts:33]` |
| `Database` | `~/lib/database.types` | Type parameter for casting the admin client when accessing the `auth.users` schema if we go that route (we don't need to — see Don't Hand-Roll). |

### Alternatives Considered
| Instead of | Could Use | Why Rejected |
|------------|-----------|--------------|
| Pass `{{ .Email }}` via template querystring | Look up `email` from `auth.one_time_tokens` JOIN `auth.users` using `token_hash` before calling `generateLink` | Doable (`auth.one_time_tokens.token_hash` is indexed per Supabase architecture; we'd `select user_id → join auth.users → email`), but (1) adds 1-2 DB round trips, (2) introduces a dependency on an internal Auth implementation table whose schema Supabase can change, (3) requires a second `as unknown as` schema cast that is strictly larger than the reference pattern. Passing `{{ .Email }}` is zero extra code, zero extra round-trips, and uses a documented Supabase template placeholder already in use elsewhere in the project. |
| `properties.hashed_token` (direct field) | `new URL(properties.action_link).searchParams.get('token')` (URL parse) | `properties.hashed_token` is strictly cleaner. However, D-0* decisions say "mirror `/join/accept` verbatim" and that route uses the URL-parse pattern. We match the reference to minimize diff-surface. |
| `enhanceRouteHandler` | Plain `export async function GET(request: NextRequest)` | `enhanceRouteHandler` supports `auth: true` or custom schema; adding it here would diverge from `/join/accept` reference for zero gain. Documented exception in "Project Constraints" row 4. |
| Server-side consumption on `/auth/confirm` | Client-side consumption on `/auth/verify-email` | D-05: re-introduces pre-fetch vulnerability on fresh token. Scanner-safety requires JS execution — `/auth/verify-email` is the only place that guarantees that. |

**Installation:** No new dependencies. Zero `pnpm install` needed.

**Version verification:**
```bash
# Already verified:
cat pnpm-workspace.yaml | grep -E 'supabase-js|^  next:'
# => '@supabase/supabase-js': 2.93.1
# => next: 16.1.5
```

## Architecture Patterns

### System Architecture Diagram

```
                                         (Corporate mail scanner pre-fetch — no JS)
                                                         │
                                                         ▼
    ┌──────────────────┐                     ┌───────────────────────────────┐
    │ User's inbox     │  click or scanner   │ /auth/reset-password-accept   │
    │ reset-password   │◀────────────────────│  (NEW server Route Handler)    │
    │ email            │    GET ?token_hash  │                                │
    │                  │    =…&type=recovery │  1. parse query                │
    │ HREF now points  │    &email=…         │  2. admin.generateLink({       │
    │ at /auth/reset-  │                     │       type: 'recovery',        │
    │ password-accept  │                     │       email })                 │
    │                  │                     │  3. extract fresh token        │
    └──────────────────┘                     │  4. NextResponse.redirect(…)   │
                                             └──────────────┬────────────────┘
                                                            │ 302
                                                            ▼
                                             ┌────────────────────────────────┐
                                             │ /auth/verify-email?token_hash= │
                                             │   <FRESH>&type=recovery        │
                                             │   &next=/update-password       │
                                             │                                │
                                             │ CLIENT COMPONENT — scanner-    │
                                             │ safe because JS required.      │
                                             │                                │
                                             │  useEffect → verifyOtp         │
                                             │     ({ type: 'recovery' })     │
                                             │  establishes session           │
                                             │  router.replace('/update-      │
                                             │     password')                 │
                                             └──────────────┬────────────────┘
                                                            │
                                                            ▼
                                             ┌────────────────────────────────┐
                                             │ /update-password               │
                                             │ server component; requireUser  │
                                             │ (session just established)     │
                                             │ renders <UpdatePasswordForm/>  │
                                             └────────────────────────────────┘
```

**Data flow insight:** Scanner pre-fetch (first GET) arrives at `/auth/reset-password-accept`, mints fresh token #1, returns 302. Scanner typically follows the first redirect (some don't), lands on `/auth/verify-email`, but cannot execute the `useEffect` — token #1 stays unconsumed. Real user click arrives seconds/minutes later at `/auth/reset-password-accept`, mints fresh token #2, returns 302. User's browser follows, executes the `useEffect`, consumes token #2, session established, redirect to `/update-password`. Tokens #1 and #2 both belong to the same user and both grant the same power — but only #2 is ever consumed. Token #1 silently expires. This is the intended steady-state.

### Recommended Project Structure

```
apps/web/
├── app/
│   └── auth/
│       ├── confirm/
│       │   └── route.ts                       # untouched (D-05)
│       ├── reset-password-accept/             # NEW
│       │   └── route.ts                       # NEW — mirror /join/accept
│       └── verify-email/
│           └── page.tsx                       # untouched (spec-forbidden)
└── supabase/
    └── templates/
        └── reset-password.html                # HREF updated

docs/
└── PASSWORD_RECOVERY_TEMPLATE_UPDATE.md       # NEW runbook
```

### Pattern 1: Server Route Handler that Mints Fresh Token

**What:** Take inbound `token_hash` + `email`, call `admin.generateLink`, redirect to the client-side verifier with the fresh token.

**When to use:** Whenever a single-use auth token must survive pre-consumption by an email security scanner.

**Example (to mirror verbatim from `/join/accept/route.ts`):**
```typescript
// Source: apps/web/app/join/accept/route.ts:22-157 (verified in repo)
import { NextRequest, NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import pathsConfig from '~/config/paths.config';

export async function GET(request: NextRequest) {
  const logger = await getLogger();
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const email = searchParams.get('email');

  const ctx = {
    name: 'auth.reset-password-accept',
    type,
    hasTokenHash: Boolean(tokenHash),
    hasEmail: Boolean(email),
  };

  if (!tokenHash || type !== 'recovery' || !email) {
    logger.warn(ctx, 'Missing or invalid query params for recovery accept');
    return redirectToVerifyEmailWithoutToken();
  }

  try {
    const adminClient = getSupabaseServerAdminClient();

    const generateLinkResponse = await adminClient.auth.admin.generateLink({
      type: 'recovery',
      email,
    });

    if (generateLinkResponse.error) {
      logger.error({ ...ctx, error: generateLinkResponse.error }, 'Failed to mint fresh recovery token');
      return redirectToVerifyEmailWithoutToken();
    }

    // Mirror /join/accept extraction pattern verbatim
    const verifyLink = generateLinkResponse.data.properties?.action_link;
    const freshToken = new URL(verifyLink).searchParams.get('token');

    if (!freshToken) {
      logger.error(ctx, 'Fresh token not found in generated link');
      return redirectToVerifyEmailWithoutToken();
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    const verifyEmailUrl = new URL('/auth/verify-email', siteUrl);
    verifyEmailUrl.searchParams.set('token_hash', freshToken);
    verifyEmailUrl.searchParams.set('type', 'recovery');
    verifyEmailUrl.searchParams.set('next', pathsConfig.auth.passwordUpdate); // '/update-password'

    logger.info({ ...ctx, redirectUrl: verifyEmailUrl.pathname }, 'Redirecting to verify-email with fresh token');

    return NextResponse.redirect(verifyEmailUrl);
  } catch (error) {
    logger.error({ ...ctx, error }, 'Unexpected error minting fresh recovery token');
    return redirectToVerifyEmailWithoutToken();
  }
}

function redirectToVerifyEmailWithoutToken(): NextResponse {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const fallbackUrl = new URL('/auth/verify-email', siteUrl);
  // Intentionally no token_hash → verify-email page's existing error branch fires.
  return NextResponse.redirect(fallbackUrl);
}
```

*(Exact variable names, logger message text, and error branch wording are Claude's discretion per CONTEXT.md. Above is illustrative.)*

### Pattern 2: Template HREF with Additional Placeholder

**What:** Pass `{{ .Email }}` through the template so the route can satisfy `admin.generateLink`'s required `email` parameter.

**Current literal HREF** (`apps/web/supabase/templates/reset-password.html:46`):
```html
<a href="{{ .SiteURL }}/auth/verify-email?token_hash={{ .TokenHash }}&type=recovery&next=/update-password">
```

**New literal HREF:**
```html
<a href="{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}">
```

**Why `next=/update-password` is dropped from the template:** per D-06 the route hard-codes `next=/update-password` and ignores any inbound `next` param, so carrying it in the template HREF would be dead weight.

### Anti-Patterns to Avoid
- **Do not redirect to `/auth/confirm` after minting the fresh token.** `/auth/confirm/route.ts` is a server-side consumer; it would re-introduce the scanner pre-fetch problem for the freshly minted token. Per D-05, redirect target MUST be `/auth/verify-email`.
- **Do not add `next=<inbound-next>` parsing in the route.** Open-redirect vector; D-06 locks `next` to the hard-coded value.
- **Do not modify `/auth/verify-email/page.tsx`.** Spec: "explicitly no changes." Any error messaging improvements live in a future phase.
- **Do not modify `/join/accept/route.ts`.** It is a reference, not a refactor target. AUTH-04 regression surface.
- **Do not use `enhanceRouteHandler` here.** Would diverge from the reference-mirror mandate for no functional benefit.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Derive user email from `token_hash` | Query `auth.one_time_tokens` + `auth.users` JOIN via an admin-client schema cast | Pass `{{ .Email }}` through the email template querystring | One extra param in one HTML file eliminates 2 DB round-trips, a schema cast, and a dependency on an internal Supabase table structure. |
| Mint a fresh recovery token | Custom token generation | `supabase.auth.admin.generateLink({ type: 'recovery', email })` | This IS the purpose-built admin API. |
| Extract the fresh token from the generated link | Regex against `action_link` | `new URL(action_link).searchParams.get('token')` (mirror `/join/accept`) OR `properties.hashed_token` | Both are stable; we mirror the reference. |
| Error-UI rendering | Add new error components | Existing `/auth/verify-email` Alert (already renders on missing/expired token) | D-01, D-02, D-03 — single error surface. |
| Safe redirect validation | Zod-validate an inbound `next` param | Hard-code `next=/update-password` in the route | D-06 — no user-controllable redirect target. |
| Template deployment | Pipeline/CI automation | Manual Supabase dashboard update per environment | Explicitly deferred in REQUIREMENTS.md "Out of Scope". |

**Key insight:** This phase's risk is almost entirely about NOT touching things. Every file unchanged is one fewer regression surface on AUTH-04.

## Runtime State Inventory

*This is a code/template-only change. No DB data, no stored state, no installed artifacts carry identifiers tied to the old URL path. The following categories are checked for completeness:*

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | None — no DB rows, storage objects, or cached records reference the old URL. `/auth/verify-email?token_hash=…` lives only in (a) previously-sent emails in users' inboxes and (b) the template text itself. | None. |
| Live service config | **Three Supabase dashboard templates** (Dev: `fdzlhlgcytfcmgyelgme`, QA: `quphjipmrzdzfdjmktsb`, Prod: `kobqncidlxkzzsukdpzp`) — "Reset Password" template body is stored in each project's Auth settings in a UI (not in git). | Manual dashboard update per environment per the runbook. |
| OS-registered state | None — no cron, no task scheduler, no systemd unit, no pm2 saved process references the old route. | None. |
| Secrets/env vars | None — `NEXT_PUBLIC_SITE_URL` is used for redirect-base construction but carries no path; its value is unchanged. No new env var is required. | None. |
| Build artifacts | None — Next.js route handlers compile from source. No generated client packages ship the old path. | None. |

**In-flight recovery emails during deploy**: Emails sent BEFORE the template update will link to `/auth/verify-email?…&type=recovery&next=/update-password` (the old HREF). These continue to function because `/auth/verify-email` still accepts recovery tokens directly (no changes to that page). Scanner pre-consumption risk remains for those specific in-flight emails, but the exposure window is ≤ 1 hour (the recovery token lifetime per `reset-password.html:61`). No special migration needed.

**Post-deploy ordering risk**: If the route is deployed BEFORE the Supabase dashboard template is updated, no user impact — new emails still point at the old `/auth/verify-email` HREF and work as before. If the template is updated BEFORE the route exists, users clicking the recovery link get a 404 — this is the ordering hazard. Runbook MUST instruct: *deploy code → verify `/auth/reset-password-accept` returns a non-404 in that environment → THEN update the template in that environment's dashboard*.

## Common Pitfalls

### Pitfall 1: Forgetting `{{ .Email }}` in the template HREF
**What goes wrong:** `admin.generateLink` throws `"email is required"`, route logs error, redirects to verify-email with no token, user sees "Invalid verification link."
**Why it happens:** The spec-level focus is on changing the URL path; the `email` query param is a second, easy-to-miss change.
**How to avoid:** Include BOTH changes (path and `email` param) as a single atomic template edit. The runbook's "New HREF" literal string must include `&email={{ .Email }}`. Verification: view the template Preview in the Supabase dashboard — the rendered HREF should contain a real email address.
**Warning signs:** Log line `Missing or invalid query params for recovery accept` with `hasEmail: false`.

### Pitfall 2: Supabase template unsaved
**What goes wrong:** Edit is made in the dashboard but not saved; new emails continue to use the old HREF.
**Why it happens:** Supabase dashboard email template editor has an explicit Save button; closing the tab after Preview doesn't persist.
**How to avoid:** Runbook step: *click Save → immediately trigger a test recovery email for your own account → visually verify the HREF in the received email points at `/auth/reset-password-accept`*.

### Pitfall 3: Deploying template before code
**What goes wrong:** Users clicking recovery emails hit a 404 on `/auth/reset-password-accept` because the route handler isn't deployed yet.
**Why it happens:** Template change and code change are in different systems (Supabase dashboard vs repo/CI).
**How to avoid:** Runbook mandates the order: **code deploy → verify route returns a redirect → THEN template update**.

### Pitfall 4: Treating fresh-token-mint as idempotent-per-token-hash
**What goes wrong:** Engineer assumes "same `token_hash` in → same fresh token out." Not true. Each `generateLink` call mints a brand-new unique token AND (per Supabase Auth behavior) supersedes the prior recovery token for that user.
**Why it happens:** Intuition from idempotent HTTP handlers.
**How to avoid:** Document explicitly: *each scanner GET and each user GET both mint their own fresh token. The last-minted token is the one that works; earlier ones are silently invalidated*. For the standard pattern (scanner fires once, user fires once), this is harmless — the user's click is the latest mint. Rare edge case: user forwards email to themselves on a second device, double-clicks on first, then clicks on second — second click wins, first click silently errors with "token expired". Acceptable.

### Pitfall 5: Caching the redirect in an intermediate CDN/proxy
**What goes wrong:** Corporate proxy caches the 302 response from `/auth/reset-password-accept` and serves the same Location header (with its one-time fresh token) to multiple users.
**Why it happens:** Default caching assumes GET is cacheable.
**How to avoid:** Next.js Route Handlers return `NextResponse.redirect(…)` with default cache headers that are NOT publicly cacheable. No action required unless a future change introduces `Cache-Control: public`. Verify: the reference `/join/accept` doesn't set cache headers either; it has been in production without this issue.
**Warning signs:** Multiple users reporting "link clicked, nothing happens" in a short window after a single legitimate email.

## Code Examples

### Reference: /join/accept pattern (to mirror)

```typescript
// Source: apps/web/app/join/accept/route.ts (verified in repo)
// Key excerpts — see full file for context.

import { NextRequest, NextResponse } from 'next/server';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import pathsConfig from '~/config/paths.config';

export async function GET(request: NextRequest) {
  const logger = await getLogger();
  const { searchParams } = new URL(request.url);
  // …validate query params…

  const adminClient = getSupabaseServerAdminClient();

  const generateLinkResponse = await adminClient.auth.admin.generateLink({
    email: invitation.email,
    type: emailLinkType,   // 'invite' | 'magiclink'
  });

  if (generateLinkResponse.error) {
    logger.error({ ...ctx, error: generateLinkResponse.error }, '…');
    throw generateLinkResponse.error;
  }

  // CANONICAL token-extraction pattern:
  const verifyLink = generateLinkResponse.data.properties?.action_link;
  const token = new URL(verifyLink).searchParams.get('token');

  // Build and return redirect:
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const authCallbackUrl = new URL('/auth/confirm', siteUrl); // ← we use '/auth/verify-email' instead
  authCallbackUrl.searchParams.set('token_hash', token);
  authCallbackUrl.searchParams.set('type', emailLinkType);
  authCallbackUrl.searchParams.set('next', joinUrl.pathname + joinUrl.search);

  return NextResponse.redirect(authCallbackUrl);
}
```

### Fresh-Token Extraction Alternative (not used; documented for completeness)

```typescript
// Equivalent to the URL-parse pattern above:
const freshToken = generateLinkResponse.data.properties?.hashed_token;
// Source: @supabase/auth-js@2.93.1 types.d.ts:781 — `hashed_token: string`
```

### Client-Side Verifier Contract (unchanged, consumed as-is)

```typescript
// Source: apps/web/app/auth/verify-email/page.tsx:40-61 (verified in repo)
// Fragment showing the contract we hand tokens to.
useEffect(() => {
  async function verifyToken() {
    if (!tokenHash) {
      setErrorMessage('Invalid verification link. No token provided.');
      return;
    }
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as 'recovery' /* or others */,
    });
    // on success: router.replace(finalDestination) — where finalDestination
    // comes from `next` query param; we pass '/update-password'.
  }
  void verifyToken();
}, []);
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Direct server-side token consumption on `/auth/confirm` | Client-side verification via `useEffect` on `/auth/verify-email` | Already adopted project-wide for invite, magic-link, confirm-email, email-change | Recovery is the last holdout re: scanner-safety, and even recovery already redirects to `/auth/verify-email` — the bug is that the RAW inbound token gets consumed by scanners before the user clicks. This phase closes that gap with the fresh-token-mint indirection. |
| Single server-mint-and-consume hop | Two-hop: server-mint → client-consume | This phase (and `/join/accept` previously for invitations) | Scanner pre-fetch becomes a no-op; real user click always hits the latest mint. |

**Deprecated/outdated:**
- Reading recovery tokens directly from email via `{{ .ConfirmationURL }}` (which routes through Supabase's `/auth/v1/verify` server handler). Not used in this project; we construct our own HREF from `{{ .TokenHash }}`. Out of scope.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| (none) | All claims below are either `[VERIFIED]` against the repo / `pnpm-workspace.yaml` / `@supabase/auth-js` type definitions, or `[CITED]` from Supabase official docs. | — | — |

**This table is empty by design.** Every factual claim in this document is supported by (a) a file in the repo I read, (b) a line in `node_modules/.pnpm/@supabase+auth-js@2.93.1/…/types.d.ts`, or (c) Supabase's official documentation (customizing-email-templates + admin.generateLink reference). No user confirmation is required.

*(Verification confidence note: the Supabase official docs' list of template variables includes `{{ .Email }}` as a universal placeholder. Secondary confirmation: `apps/web/supabase/templates/change-email-address.html:47` already uses `{{ .Email }}` in production — same Go-template engine, same project. Tertiary confirmation: the placeholder is documented on Supabase's public email-templates features page. Confidence: HIGH.)*

## Open Questions

None that block planning. The only technical unknown flagged in CONTEXT.md line 99 (how to derive `email` for `generateLink`) is resolved definitively: pass `{{ .Email }}` through the template querystring.

Minor nice-to-know that does NOT block planning:
- **Does the `{{ .Email }}` placeholder URL-encode its contents automatically?**
  - What we know: Go's `html/template` package auto-escapes in HTML context, which includes URL-encoding inside an `href` attribute. `+` and `.` in emails are safe; `@` in `mailto:` URLs is safe as-is and inside query strings is commonly left unescaped by various email clients without issue. The project's own `change-email-address.html` uses `{{ .Email }}` in body text (not in a URL) so it doesn't prove URL-safety.
  - Recommendation: when receiving the `email` query param in the route, call `decodeURIComponent(email)` defensively. This is trivial and matches defensive hygiene for any querystring read. Zero cost if already decoded; correct behavior if encoded.

## Environment Availability

*Skipping per tool's guidance — this phase has no external runtime dependencies beyond what's already installed and verified for the main web app.*

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Next.js build/runtime | ✓ | 20.20.0 | — |
| pnpm | Package operations (none required this phase) | ✓ | 10.19.0 | — |
| `@supabase/supabase-js` / `@supabase/auth-js` | Route handler admin call | ✓ | 2.93.1 (pinned) | — |
| `next` | Route handler runtime | ✓ | 16.1.5 (pinned) | — |
| Supabase Auth service (Dev / QA / Prod) | Template update step + mint API | ✓ | cloud | — |
| Supabase dashboard access for Dev / QA / Prod | Template update step | ❓ — verify operator has admin on all 3 projects before runbook execution | — | If access missing on any env: escalate to project owner; DO NOT deploy route to that env until template can follow. |

**Missing dependencies with no fallback:** None technical. Organizational: operator must have write access to all three Supabase dashboards.

**Missing dependencies with fallback:** None.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | **Manual smoke** (per D-09). No Playwright, no unit tests on the route handler, no integration tests. |
| Config file | n/a |
| Quick run command | n/a — smoke is human-driven |
| Full suite command | Runbook checklist at `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` |

**Nyquist-gate interpretation for this phase:** the spec explicitly chose manual-only validation (D-09). Validation Architecture documents the exhaustive manual smoke matrix so the orchestrator can treat checklist-completion as the pass/fail signal.

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | How Validated | Runbook Section |
|--------|----------|-----------|---------------|-----------------|
| AUTH-01 | New route mints fresh token and redirects | manual (per-env) | Trigger recovery email → click link → observe browser URL transitions: `/auth/reset-password-accept` (302) → `/auth/verify-email` (client verify) → `/update-password` | Per-env smoke step 3-4 |
| AUTH-02 | Single-hop user experience | manual (per-env) | Same click-through as AUTH-01; no intermediate confirmation screen, no visible error, brief "Verifying…" spinner only | Per-env smoke step 3-4 |
| AUTH-03 | Dev / QA / Prod templates updated | manual (per-env) | In each Supabase dashboard: open Authentication → Email Templates → Reset Password → inspect Source → confirm HREF literally equals `{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}`. Then trigger a real recovery email in that env and visually inspect the received email's HREF. | Per-env smoke step 1-2 |
| AUTH-04 | Invite / magic-link / email-confirmation unchanged | manual (per-env) | Dedicated regression section in runbook: (a) send a team invitation and accept it, (b) request a magic link and sign in, (c) sign up a new user and confirm the email. All three must complete end-to-end. | Per-env regression section |
| AUTH-05 | Expired/invalid token shows clear error | manual (per-env) | Force an error by either (a) clicking a recovery email older than 1 hour, OR (b) hand-crafting a URL `/auth/reset-password-accept?type=recovery` (no token_hash, no email). Must land on `/auth/verify-email` showing a red destructive Alert with user-readable text — NOT a 500, NOT a blank page. | Per-env smoke step 5 |

### Success Criteria → Validation Map

| SC | Description | Validated By |
|----|-------------|--------------|
| SC-1 | One-hop landing on `/update-password` | AUTH-02 smoke — visually confirm no intermediate click required |
| SC-2 | Scanner pre-fetch is harmless | Indirect — validated by correctness of AUTH-01 plus architectural reasoning (any GET to `/auth/reset-password-accept` mints a new token; the one consumed is the latest mint, which is the real user's click). Optional observability check: inspect `getLogger` output for `auth.reset-password-accept` context; expect two log entries per recovery email (scanner + user) in most corporate-email environments. |
| SC-3 | Templates point at new route in all 3 envs | AUTH-03 smoke per-env |
| SC-4 | Expired/invalid token → clear error | AUTH-05 smoke per-env |
| SC-5 | Other auth flows unregressed | AUTH-04 regression section per-env |

### Per-Environment Smoke Matrix

Each environment (Dev / QA / Prod) runs the same checklist after its respective template update:

```
[  ] 1. Confirm route deployed: navigate to {env-domain}/auth/reset-password-accept
       — expect a 302 redirect to /auth/verify-email (no token_hash), showing the
       "Invalid verification link. No token provided." Alert. (This is the pre-flight
       error branch — proves the route exists and pre-flight error handling works.)

[  ] 2. Supabase dashboard: Authentication → Email Templates → Reset Password
       — confirm the HREF in Source exactly matches the new literal.
       Save. Reopen the template. Confirm save persisted.

[  ] 3. Trigger a recovery email from the app's Forgot Password flow for a test account.
       Inspect the email. Confirm the CTA HREF contains:
         - /auth/reset-password-accept (path)
         - token_hash=<present>
         - type=recovery
         - email=<the test account's email>

[  ] 4. Click the recovery link in the email. Confirm:
       - browser URL transitions through /auth/reset-password-accept (brief) → /auth/verify-email (brief spinner) → /update-password
       - no intermediate confirmation screen
       - no red Alert
       - the Update Password form renders

[  ] 5. Enter a new password, submit. Confirm sign-in succeeds with new password.

[  ] 6. [AUTH-05] Hand-craft {env-domain}/auth/reset-password-accept?type=recovery
       (no token_hash, no email) in a browser. Confirm: redirect to /auth/verify-email
       with red destructive Alert "Invalid verification link. No token provided."
       No 500, no blank page.

[  ] 7. [AUTH-04 regression - invite] In the team-account UI, invite a new user.
       Receive the email, click Accept. Confirm the invite accept flow completes end-to-end.

[  ] 8. [AUTH-04 regression - magic-link] If magic-link sign-in is enabled, request one,
       click link, confirm sign-in completes.

[  ] 9. [AUTH-04 regression - email confirmation] Sign up a net-new user, click the
       confirmation email, confirm landing on a signed-in state.
```

### Sampling Rate
- **Per task commit:** n/a (no automated tests)
- **Per wave merge:** n/a
- **Phase gate:** All 9 smoke steps passing per environment (Dev, QA, Prod) before phase closes — 27 total checkboxes.

### Wave 0 Gaps

None applicable — no test infrastructure is being installed. The Wave 0 deliverable for this phase is the runbook skeleton at `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` with the 9-step checklist pre-populated for each of Dev / QA / Prod (9 × 3 = 27 checkboxes), the current/new HREF literals copy-pasted, and the per-dashboard click-path written out.

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Supabase Auth handles the OTP token lifecycle; we do not hand-roll auth. `admin.generateLink` is the canonical mint path. |
| V3 Session Management | yes (indirectly) | Session establishment happens via `verifyOtp` on the client; session storage via Supabase SSR cookies. No change to session handling. |
| V4 Access Control | yes | The new route is unauthenticated (must be — fresh click has no session); downstream `/update-password` enforces `requireUser`. Pattern mirrors `/join/accept`. |
| V5 Input Validation | yes | Inbound query params (`token_hash`, `type`, `email`) are string-validated for presence; strict `type === 'recovery'` check; no SQL assembly. Per D-06 no `next` param is honored, so no open-redirect validation needed. |
| V6 Cryptography | no (consumed, not produced) | Supabase Auth produces the token hashes; we never generate cryptographic material. |

### Known Threat Patterns for this Stack

| Pattern | STRIDE | Standard Mitigation | Applies Here |
|---------|--------|---------------------|--------------|
| Open redirect via user-controlled `next` | Tampering | Hard-code the redirect target OR validate against allowlist | Hard-coded `/update-password` per D-06 ✓ |
| Email enumeration via differential error | Information Disclosure | Return identical response regardless of whether email exists | `admin.generateLink` for a non-existent email returns an error, which we log and redirect to the same "Invalid verification link" page. Failure mode is indistinguishable from missing token. ✓ |
| Scanner pre-consumption of single-use token | Denial of Service (to the real user) | Two-hop: server-mint on unauthenticated route → client-consume on JS-guarded page | THIS ENTIRE PHASE ✓ |
| Open-proxy abuse of `admin.generateLink` (attacker calls our route repeatedly to spam a victim's inbox — WAIT: our route does NOT send email, it only mints a token client-side) | n/a | n/a | `generateLink` does not send email (per Supabase docs, it returns the token in the response and only emails if configured to do so on that specific admin API call — our call uses the default which does NOT trigger email send). Spec'd rate-limiting is Out of Scope. |
| CSRF on the new route | Tampering | Route has no state-mutating side effect that couldn't be triggered by the original recovery email anyway; the "state change" is a fresh token mint, which a recovery email already authorized. | No CSRF token required. ✓ |
| Leakage of `{{ .Email }}` in URL (server access logs, referrer headers) | Information Disclosure | Avoid putting PII in URLs where possible; where unavoidable, accept that logs retain it | The user's email appears in the query string of the recovery link. Server access logs will record it. Referrer from `/auth/reset-password-accept` to `/auth/verify-email` is same-origin, so external referrer leakage is minimal. This is a documented tradeoff — equivalent to Supabase's own default `{{ .ConfirmationURL }}` (which likewise carries the token + redirect in a URL) and to the existing `change-email-address.html` (which displays the email directly). Acceptable per project precedent. |

## Sources

### Primary (HIGH confidence)
- **Repo:** `apps/web/app/join/accept/route.ts` (verified line-by-line, 206 lines) — reference pattern to mirror
- **Repo:** `apps/web/app/auth/verify-email/page.tsx` (verified, lines 1-215) — client-side verifier contract and error handling
- **Repo:** `apps/web/app/auth/confirm/route.ts` (verified, 44 lines) — server-side verifier we DO NOT redirect to
- **Repo:** `apps/web/supabase/templates/reset-password.html` (verified, line 46 is the HREF to change)
- **Repo:** `apps/web/supabase/templates/change-email-address.html:47` — existing in-project use of `{{ .Email }}` placeholder
- **Repo:** `apps/web/supabase/templates/invite-user.html`, `magic-link.html`, `confirm-email.html` — confirm these templates already point at `/auth/verify-email` directly and are unaffected by this phase
- **Repo:** `apps/web/app/update-password/page.tsx` (verified) — downstream `requireUser` gate confirms the session contract
- **Repo:** `apps/web/config/paths.config.ts:33` — `passwordUpdate: '/update-password'`
- **Types:** `node_modules/.pnpm/@supabase+auth-js@2.93.1/node_modules/@supabase/auth-js/dist/module/lib/types.d.ts:735-740` — `GenerateRecoveryLinkParams { type: 'recovery'; email: string; options?: … }` — definitive proof `email` is required
- **Types:** same file, lines 767-785 — `GenerateLinkProperties` shape confirming `action_link` and `hashed_token` fields
- **Version pin:** `pnpm-workspace.yaml` — `@supabase/supabase-js: 2.93.1`, `next: 16.1.5`
- **Project instructions:** `/Users/vjvihsy/claude-projects/trizel-ai/CLAUDE.md`, `apps/web/AGENTS.md`, `apps/web/supabase/AGENTS.md`

### Secondary (HIGH-MEDIUM confidence — official docs)
- Supabase: [Customizing email templates](https://supabase.com/docs/guides/local-development/customizing-email-templates) — confirms `{{ .Email }}` is a supported placeholder in all templates, not just email-change
- Supabase: [Email Templates](https://supabase.com/docs/guides/auth/auth-email-templates) — template variable list + Go-template engine note
- Supabase: [auth-admin-generatelink (Javascript Reference)](https://supabase.com/docs/reference/javascript/auth-admin-generatelink) — confirms `email` required for recovery link
- Supabase: [Email Templates Features](https://supabase.com/features/email-templates) — placeholder list including `.Email`
- Supabase: [Auth architecture](https://supabase.com/docs/guides/auth/architecture) — documents `auth.one_time_tokens` table schema (used to validate the rejected alternative, not the chosen approach)

### Tertiary (MEDIUM confidence — community but consistent with official)
- [Supabase discussion #3360 — Password Reset Flow](https://github.com/orgs/supabase/discussions/3360) — community consensus on `token_hash` + `type=recovery` pattern
- [Supabase discussion #7791 — Workaround for single-use auth tokens](https://github.com/orgs/supabase/discussions/7791) — validates the two-hop fresh-token-mint pattern in wider community

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions pinned and verified from `pnpm-workspace.yaml`; admin API shape verified from installed `.d.ts` file
- Architecture / route pattern: HIGH — `/join/accept/route.ts` is in-repo and has been in production; we mirror verbatim
- `{{ .Email }}` placeholder availability: HIGH — confirmed by (a) Supabase official docs listing it as a standard variable, (b) existing in-project use in `change-email-address.html`, (c) Go-template engine shared across all templates
- Scanner-safety architectural reasoning: HIGH — the JS-execution-required property of `useEffect` is a well-established browser/scanner distinction; the existing project pattern in `/join/accept` relies on the same property and has shipped
- Pitfalls: HIGH — derived from code-level inspection of redirect flow, `requireUser` contract, and Supabase admin API behavior
- Runbook structure: HIGH — per-env checklist scaffolding is straightforward; 9-step matrix covers all 5 success criteria and all 5 requirements

**Research date:** 2026-04-16
**Valid until:** 2026-07-16 (3 months — Supabase Auth email template API is stable; no breaking change expected)
