# Phase 31: Scanner-Proof Password Recovery - Pattern Map

**Mapped:** 2026-04-16
**Files analyzed:** 3
**Analogs found:** 3 / 3

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/web/app/auth/reset-password-accept/route.ts` (NEW) | Next.js GET Route Handler (unauthenticated, admin-client) | request-response: inbound `token_hash`+`email` → admin API mint → 302 redirect | `apps/web/app/join/accept/route.ts` | **exact** (CONTEXT.md mandates verbatim mirror) |
| `apps/web/supabase/templates/reset-password.html` (MODIFY) | Supabase Auth email template (Go `html/template`) | template placeholder substitution — surgical HREF edit on line 46 | `apps/web/supabase/templates/change-email-address.html` (for `{{ .Email }}` placeholder usage) | **role-match** — same template engine, proves `{{ .Email }}` is available |
| `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` (NEW) | Operational runbook (markdown) | static documentation — per-env manual procedure | `docs/MULTI_ENV_SETUP_GUIDE.md` (per-env tables, numbered steps, click-paths); `docs/FIX_APPROVAL_EMAIL_URL.md` (email-URL-fix with dashboard step) | **role-match** — runbook-style docs with per-env checklists exist in `/docs` |

---

## Pattern Assignments

### `apps/web/app/auth/reset-password-accept/route.ts` (NEW — GET Route Handler)

**Analog:** `apps/web/app/join/accept/route.ts` (206 lines, production, verified)
**Match quality:** exact — CONTEXT.md D-0* locks "mirror verbatim."

**Reference file to read first:** `apps/web/app/join/accept/route.ts` (full file).

---

**Imports pattern** (mirror from `/join/accept/route.ts` lines 1–9):
```typescript
import { NextRequest, NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import pathsConfig from '~/config/paths.config';
```

**NOTE:** Drop `import { SupabaseClient } from '@supabase/supabase-js';` and `import { Database } from '~/lib/database.types';` from the reference — the new route does NOT need `determineEmailLinkType()` (per CONTEXT.md lines 97–98: "recovery always targets an existing auth user by definition, so we can skip that branch entirely"). Less code, no `as unknown as` cast needed.

---

**Route handler shape** (mirror from `/join/accept/route.ts` lines 22–30 for the entry, 33–37 for pre-flight validation):

Current reference (`/join/accept/route.ts` lines 22–37):
```typescript
export async function GET(request: NextRequest) {
  const logger = await getLogger();
  const { searchParams } = new URL(request.url);
  const inviteToken = searchParams.get('invite_token');

  const ctx = {
    name: 'join.accept',
    inviteToken,
  };

  // Validate invite token is provided
  if (!inviteToken) {
    logger.warn(ctx, 'Missing invite_token parameter');

    return redirectToError('Invalid invitation link');
  }
```

Adapt to read **three** query params (`token_hash`, `type`, `email`) per RESEARCH.md Pattern 1. Pre-flight validation must require all three AND `type === 'recovery'` (D-06 + RESEARCH.md AUTH-05).

---

**Admin-client + generateLink pattern** (mirror from `/join/accept/route.ts` lines 40, 90–105):

Current reference (lines 40 + 89–105):
```typescript
const adminClient = getSupabaseServerAdminClient();

// …

// Generate fresh Supabase auth link
const generateLinkResponse = await adminClient.auth.admin.generateLink({
  email: invitation.email,
  type: emailLinkType,
});

if (generateLinkResponse.error) {
  logger.error(
    {
      ...ctx,
      error: generateLinkResponse.error,
    },
    'Failed to generate auth link',
  );

  throw generateLinkResponse.error;
}
```

Adaptation for recovery: hard-code `type: 'recovery'` and pass the `email` query param (after `decodeURIComponent(email)` per RESEARCH.md Open Questions). Instead of `throw`, redirect to `/auth/verify-email` with no token (D-01). Never throw — every error path returns a `NextResponse.redirect`.

---

**Fresh-token extraction pattern** (mirror VERBATIM from `/join/accept/route.ts` lines 107–114):
```typescript
// Extract token from generated link
const verifyLink = generateLinkResponse.data.properties?.action_link;
const token = new URL(verifyLink).searchParams.get('token');

if (!token) {
  logger.error(ctx, 'Token not found in generated link');
  throw new Error('Token in verify link from Supabase Auth was not found');
}
```

**CRITICAL:** Use the URL-parse pattern, NOT `properties.hashed_token`, per RESEARCH.md "Alternatives Considered" — this matches the reference verbatim and minimizes diff-surface. In the new route, replace the `throw` branch with a redirect-to-fallback (no token) for D-02 single-error-surface compliance.

---

**Redirect-URL construction pattern** (mirror from `/join/accept/route.ts` lines 116–145, ADAPTED for D-05 target):

Current reference (lines 116–145):
```typescript
// Build redirect URL to auth confirmation with fresh token
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const authCallbackUrl = new URL('/auth/confirm', siteUrl);

// Add auth parameters
authCallbackUrl.searchParams.set('token_hash', token);
authCallbackUrl.searchParams.set('type', emailLinkType);

// Add next parameter to redirect to join page after auth
const joinUrl = new URL(pathsConfig.app.joinTeam, siteUrl);
joinUrl.searchParams.set('invite_token', inviteToken);

// …

// Use pathname + search to create a safe relative path for validation
authCallbackUrl.searchParams.set('next', joinUrl.pathname + joinUrl.search);

logger.info(
  {
    ...ctx,
    redirectUrl: authCallbackUrl.pathname,
  },
  'Redirecting to auth confirmation with fresh token',
);

// Redirect to auth confirmation
return NextResponse.redirect(authCallbackUrl);
```

**Two critical divergences for the new route (per D-05, D-06):**
1. Base path is `'/auth/verify-email'` (NOT `/auth/confirm`). `/auth/confirm` would re-introduce scanner pre-fetch vulnerability because it consumes server-side.
2. `next` is HARD-CODED to `pathsConfig.auth.passwordUpdate` (`/update-password`, verified in `apps/web/config/paths.config.ts:33`). Do NOT read `next` from the inbound request — open-redirect surface with no current use case.

Final redirect shape: `/auth/verify-email?token_hash=<fresh>&type=recovery&next=/update-password`.

---

**Error-fallback function pattern** (mirror from `/join/accept/route.ts` lines 198–205):

Current reference (lines 194–205):
```typescript
/**
 * @name redirectToError
 * @description Redirects to join page with error message
 */
function redirectToError(message: string): NextResponse {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const errorUrl = new URL(pathsConfig.app.joinTeam, siteUrl);

  errorUrl.searchParams.set('error', message);

  return NextResponse.redirect(errorUrl);
}
```

**Adaptation for the new route:** The helper redirects to `/auth/verify-email` with NO `token_hash` — the existing verify-email page's error branch fires automatically (D-01, D-02, D-03). Per D-03, do NOT add an `?error=` query param. RESEARCH.md Pattern 1 illustrative code names it `redirectToVerifyEmailWithoutToken`:
```typescript
function redirectToVerifyEmailWithoutToken(): NextResponse {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const fallbackUrl = new URL('/auth/verify-email', siteUrl);
  // Intentionally no token_hash → verify-email page's existing error branch fires.
  return NextResponse.redirect(fallbackUrl);
}
```

---

**Logging pattern** (mirror from `/join/accept/route.ts` — three shapes used across the file):

| Level | When | Reference line | Shape |
|-------|------|----------------|-------|
| `warn` | Missing/invalid query params | line 34 | `logger.warn(ctx, 'Missing invite_token parameter');` |
| `info` | Progress / success | lines 63–70, 136–142 | `logger.info({ ...ctx, email: invitation.email }, 'Valid invitation found. Generating auth link...');` |
| `error` | generateLink failure, token-extract failure, catch-all | lines 96–102, 146–153 | `logger.error({ ...ctx, error: generateLinkResponse.error }, 'Failed to generate auth link');` |

Context shape for new route (per RESEARCH.md Pattern 1 illustrative code):
```typescript
const ctx = {
  name: 'auth.reset-password-accept',
  type,
  hasTokenHash: Boolean(tokenHash),
  hasEmail: Boolean(email),
};
```
Do NOT put the raw `email` value or the raw `tokenHash` into `ctx` — only boolean presence flags. Matches `/join/accept` hygiene (reference logs `inviteToken` but ONLY because it's not a live cryptographic secret; the recovery `token_hash` IS one).

---

**Try/catch wrapper pattern** (mirror from `/join/accept/route.ts` lines 39, 146–156):
```typescript
try {
  // …admin operation + redirect build + return NextResponse.redirect…
} catch (error) {
  logger.error(
    {
      ...ctx,
      error,
    },
    'Failed to process invitation acceptance',
  );

  return redirectToError('An error occurred processing your invitation');
}
```
Adapt: catch-all returns the fallback-redirect helper (no error query param). Never let the handler throw uncaught — every path returns a `NextResponse.redirect` per RESEARCH.md AUTH-05.

---

**Documented intentional deviations from project-wide conventions (for planner to call out in task notes):**

1. **Plain `export async function GET` instead of `enhanceRouteHandler`** — project-wide CLAUDE.md directive says to use `enhanceRouteHandler` for all new route handlers. RESEARCH.md "Project Constraints" row 4 documents the intentional exception: the reference route `/join/accept/route.ts` uses plain GET, and matching the reference is the whole point. `enhanceRouteHandler` would force `auth: true` (there's no session yet) or custom Zod schema validation the reference doesn't have.

2. **No Zod schema for query-param validation** — project-wide directive says to use Zod for all user input. RESEARCH.md "Project Constraints" row 9 documents the intentional exception: the reference uses plain `if (!x) return redirect(...)` string-presence checks. Parity over pedantry.

---

### `apps/web/supabase/templates/reset-password.html` (MODIFY — HREF surgical edit)

**Analog:** `apps/web/supabase/templates/change-email-address.html` (for `{{ .Email }}` placeholder precedent only).
**Match quality:** role-match for the placeholder proof; the edit itself is a one-line diff on `reset-password.html` line 46.

**Reference files to read first:**
- `apps/web/supabase/templates/reset-password.html` (current HREF on line 46)
- `apps/web/supabase/templates/change-email-address.html` (line 47 — existing `{{ .Email }}` usage in the same Go-template engine)

---

**Current HREF (exact line to replace — `reset-password.html` line 46):**
```html
<a href="{{ .SiteURL }}/auth/verify-email?token_hash={{ .TokenHash }}&type=recovery&next=/update-password"
```

**New HREF (exact replacement):**
```html
<a href="{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}"
```

**Changes (atomic, all three must ship together or the route 500s):**
1. Path: `/auth/verify-email` → `/auth/reset-password-accept`
2. Drop: `&next=/update-password` (route hard-codes this per D-06; carrying it in the template is dead weight)
3. Add: `&email={{ .Email }}` (required by `admin.generateLink({ type: 'recovery', email })` per `@supabase/auth-js@2.93.1` `types.d.ts:735–740`)

**Placeholder precedent for `{{ .Email }}`** (from `change-email-address.html` line 47):
```html
<p style="margin:0 0 8px 0;font-size:14px;color:#6b7280;">
  <strong>From:</strong> {{ .Email }}
</p>
```
This proves `{{ .Email }}` is a live, rendering placeholder in the project's Supabase template engine. Note: `change-email-address.html` uses it in body text (not a URL), so URL-safety is inferred from Go's `html/template` auto-escaping in `href` attribute context — defensive `decodeURIComponent(email)` in the route handles any over-escaping.

**Do NOT touch any other line** in `reset-password.html`. Preserve all styling, logo src, preview text, security-notice block, footer. Line 46's `<a>` open-tag is the only edit.

---

### `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` (NEW — operational runbook)

**Analogs:**
1. `docs/MULTI_ENV_SETUP_GUIDE.md` — **primary structural analog** (per-env tables, numbered section headings, Supabase dashboard click-paths, env-matrix format). Best match for the per-env sections D-07 requires.
2. `docs/FIX_APPROVAL_EMAIL_URL.md` — **secondary analog** (email-URL-fix doc with "Issue / Root Cause / Solution / Verify" flow and specific dashboard step). Best match for the "why does this runbook exist" framing.

**Reference files to read first:**
- `docs/MULTI_ENV_SETUP_GUIDE.md` (skim — per-env section shape, table formatting)
- `docs/FIX_APPROVAL_EMAIL_URL.md` (full — 48 lines — issue-framing pattern)

---

**Structural conventions extracted from `MULTI_ENV_SETUP_GUIDE.md` (proposed for new runbook):**

From lines 1–5 (header + intro):
```markdown
# Multi-Environment Setup Guide

This document covers the manual configuration steps for setting up Dev, QA, and Production environments for Trizel across Vercel, Supabase, and Cloudflare.
```
**Adopt:** single H1 title; single-sentence intro that states scope.

From lines 7–13 (environment overview table):
```markdown
## Environment Overview

| Environment | Branch    | Domain           | Supabase Project | Vercel Environment          |
|-------------|-----------|------------------|------------------|-----------------------------|
| Development | `develop` | dev.trizel.ai    | trizel-dev       | Preview (branch-linked)     |
| QA          | `qa`      | qa.trizel.ai     | trizel-qa        | QA (custom environment)     |
| Production  | `main`    | trizel.ai        | trizel-prod      | Production                  |
```
**Adopt:** put the three Supabase project-refs (from CONTEXT.md: Dev `fdzlhlgcytfcmgyelgme`, QA `quphjipmrzdzfdjmktsb`, Prod `kobqncidlxkzzsukdpzp`) in a similar table at the top.

From lines 65–72 (per-setting table with env columns):
```markdown
### 1.5 Configure Auth Settings

For each project, go to Dashboard → Authentication → URL Configuration:

| Setting              | Dev                        | QA                       | Prod               |
|----------------------|----------------------------|--------------------------|---------------------|
| Site URL             | `https://dev.trizel.ai`    | `https://qa.trizel.ai`   | `https://trizel.ai` |
```
**Adopt:** per-env values in table form; "For each project, go to Dashboard → … → …" click-path pattern.

---

**Structural conventions extracted from `FIX_APPROVAL_EMAIL_URL.md` (proposed for new runbook):**

From lines 1–9 (issue framing):
```markdown
# Fix for Rate Card Approval Email URL

## Issue
The rate card approval emails are showing localhost:3000 instead of the actual domain URL.

## Root Cause
The environment variable `NEXT_PUBLIC_SITE_URL` is not set in the environment where the application is running.

## Solution
```
**Adopt:** prelude with "Issue / Root Cause / Solution" to orient future operators on *why* this runbook exists. For Phase 31: issue = scanner pre-consumes single-use recovery tokens; root cause = recovery email HREF pointed at a server-side consumer; solution = new server route mints fresh token + redirects to JS-guarded client verifier.

From lines 24–29 (verify-after-action checklist):
```markdown
### 2. Verify the Setting

After setting the environment variable:
1. Restart your application
2. Submit a new rate card for approval
3. Check that the approval email contains the correct URL
```
**Adopt:** numbered verification steps immediately after each action. Phase 31 requires a 9-step smoke per env (see Shared Patterns section below).

---

**Proposed runbook structure (synthesized from D-07, D-10, D-11, RESEARCH.md "Per-Environment Smoke Matrix"):**

```markdown
# Password Recovery Template Update Runbook

## Issue
(Scanner-pre-consumption problem — 2-3 sentences)

## Root Cause
(Old HREF routed through server-side consumer — 2-3 sentences)

## Solution
(New route + template HREF change — 2-3 sentences + link to phase spec)

## Environment Overview
| Env | Supabase Project Ref | Domain |
| --- | --- | --- |
| Dev | fdzlhlgcytfcmgyelgme | https://dev.trizel.ai |
| QA  | quphjipmrzdzfdjmktsb | https://qa.trizel.ai  |
| Prod| kobqncidlxkzzsukdpzp | https://trizel.ai     |

## Deployment Order (CRITICAL)
1. Merge code to target branch.
2. Verify `/auth/reset-password-accept` returns a redirect (non-404) in that env.
3. ONLY THEN update the Supabase dashboard template for that env.

## Template HREF Change

### Current HREF (to replace)
`{{ .SiteURL }}/auth/verify-email?token_hash={{ .TokenHash }}&type=recovery&next=/update-password`

### New HREF (to paste)
`{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}`

## Supabase Dashboard Click-Path (same for all 3 projects)
Dashboard → Authentication → Email Templates → "Reset Password" tab → Source → replace HREF → Preview → Save → Reopen to confirm save persisted.

## Per-Environment Smoke Checklist

### Dev (fdzlhlgcytfcmgyelgme)
- [ ] 1. Route deployed — confirm 302 from {env}/auth/reset-password-accept
- [ ] 2. Template saved — dashboard source matches new HREF
- [ ] 3. Real email triggered — HREF contains /auth/reset-password-accept, token_hash, type=recovery, email
- [ ] 4. Click link — URL transitions through accept → verify-email → update-password
- [ ] 5. Set new password — sign-in works
- [ ] 6. [AUTH-05] Hand-crafted {env}/auth/reset-password-accept?type=recovery → red Alert on verify-email
- [ ] 7. [AUTH-04] Team invite flow end-to-end
- [ ] 8. [AUTH-04] Magic-link flow end-to-end
- [ ] 9. [AUTH-04] Email confirmation flow end-to-end

### QA (quphjipmrzdzfdjmktsb)
(same 9 steps)

### Prod (kobqncidlxkzzsukdpzp)
(same 9 steps)

## Pitfalls
(list from RESEARCH.md "Common Pitfalls" — 5 items)
```

---

## Shared Patterns

### Scanner-Safety Architectural Pattern

**Source:** `apps/web/app/join/accept/route.ts` (production reference)
**Apply to:** Route handler only — not the template or runbook directly, but the architectural reason the template and runbook exist.

The two-hop pattern: server-side mint on unauthenticated route → 302 → client-side consume on JS-guarded page. Scanner pre-fetch arrives at the route, mints a token, but cannot follow the client-side `verifyOtp` in the `useEffect` on `/auth/verify-email`. Real user click mints a different fresh token; their browser executes the `useEffect`, consumes it, redirects to `/update-password`.

The planner should call this out explicitly in the task for the route handler to ground reviewers on *why* the redirect target is `/auth/verify-email` (client) and not `/auth/confirm` (server) per D-05.

---

### Structured Logging Idiom

**Source:** `apps/web/app/join/accept/route.ts` lines 23, 27–30, 96–102
**Apply to:** New route handler only.

Pattern:
```typescript
const logger = await getLogger();
const ctx = { name: '<namespace>.<action>', ...booleanFlags };
logger.warn(ctx, '<short present-tense message>');
logger.info({ ...ctx, additionalField }, '<short present-tense message>');
logger.error({ ...ctx, error }, '<short present-tense message>');
```
Context object is always a plain object literal. Messages are short, present tense. `error` object spread into context, never stringified. No PII or secrets in `ctx` fields — only booleans and safe metadata.

---

### Error-Path Convention

**Source:** `apps/web/app/join/accept/route.ts` lines 33–37, 51–61, 146–156, 198–205
**Apply to:** New route handler only.

Every error path — missing params, admin-call failure, token-extract failure, catch-all — MUST return a `NextResponse.redirect` to a user-visible page, never a thrown error or JSON response. For this phase, the target page is `/auth/verify-email` with NO `token_hash` (D-01/D-02/D-03 — leverage existing client-side error Alert).

---

### Next.js + Supabase-Admin-Client Import Block

**Source:** `apps/web/app/join/accept/route.ts` lines 1–9 (trimmed for this phase)
**Apply to:** New route handler.

```typescript
import { NextRequest, NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import pathsConfig from '~/config/paths.config';
```
Canonical ordering: external → @kit/* → ~/* (relative app imports). Blank line between groups. All three @kit/* imports and `pathsConfig` are used.

---

### Markdown Runbook Structure (per-env matrix)

**Source:** `docs/MULTI_ENV_SETUP_GUIDE.md` lines 7–13, 65–72
**Apply to:** New runbook file.

- H1 title + single-sentence scope intro
- Environment-overview table with Supabase project refs from CONTEXT.md
- Per-section H2 with ordered action steps
- Click-path as a single-line breadcrumb: `Dashboard → Authentication → Email Templates → …`
- Per-env checklist using `- [ ]` Markdown task-list syntax
- Exact "Current HREF" and "New HREF" literal code blocks for copy-paste verification (per D-07)

---

## No Analog Found

None — all three files have a strong in-repo analog:

| File | Analog | Notes |
|------|--------|-------|
| Route handler | `/join/accept/route.ts` | Exact mirror by design (CONTEXT.md). |
| HTML template edit | `change-email-address.html` | Confirms `{{ .Email }}` placeholder is live in this project's Go-template engine. |
| Runbook | `MULTI_ENV_SETUP_GUIDE.md` + `FIX_APPROVAL_EMAIL_URL.md` | Structural and framing patterns, respectively. |

---

## Metadata

**Analog search scope:**
- `apps/web/app/` for route handlers (specifically `auth/`, `join/`)
- `apps/web/supabase/templates/` for email templates (all 5 templates scanned; only `reset-password.html` modified)
- `docs/` for existing operator runbooks (2 strong analogs, one structural + one framing)
- `apps/web/config/paths.config.ts` for `pathsConfig.auth.passwordUpdate` (verified line 33 = `/update-password`)

**Files scanned:** ~15 direct reads + directory listings.

**Pattern extraction date:** 2026-04-16

**Canonical reference (planner MUST instruct implementer to read first):** `apps/web/app/join/accept/route.ts` — all 206 lines, end-to-end. Every non-trivial pattern in the new route comes from this file.
