---
phase: 31-scanner-proof-password-recovery
reviewed: 2026-04-16T00:00:00Z
fix_commit: 867a94c4
depth: standard
files_reviewed: 3
files_reviewed_list:
  - apps/web/app/auth/reset-password-accept/route.ts
  - apps/web/supabase/templates/reset-password.html
  - docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md
findings:
  critical: 1
  warning: 3
  info: 2
  total: 6
  resolved: 2
  deferred: 4
resolved_ids:
  - CR-01
  - WR-03
deferred_ids:
  - WR-01
  - WR-02
  - IN-01
  - IN-02
status: partially_resolved
---

# Phase 31: Code Review Report

**Reviewed:** 2026-04-16T00:00:00Z
**Depth:** standard
**Files Reviewed:** 3
**Status:** issues_found

## Summary

Phase 31 adds a server-side indirection route (`/auth/reset-password-accept`) that mints a fresh Supabase recovery token on each GET and 302-redirects to the client-side `/auth/verify-email` page. The approach correctly defeats scanner pre-consumption because token verification only happens inside a `useEffect`. The admin client usage is legitimate and the intent mirrors the reference `/join/accept/route.ts` closely.

One critical issue exists: `NEXT_PUBLIC_SITE_URL` is used unguarded as the base for `new URL(...)`. If the variable is absent or empty, `new URL('/auth/verify-email', undefined)` throws a `TypeError` at runtime — this code path is hit both in the happy path and in `redirectToVerifyEmailWithoutToken`, so both branches crash instead of redirecting. Three warnings cover unsafe URL extraction from the generated action_link, email value reflection into logs, and a `{{ .Email }}` URL-encoding gap in the template. Two info items cover code style.

---

## Critical Issues

### CR-01: Unguarded `NEXT_PUBLIC_SITE_URL` causes runtime TypeError crash

**File:** `apps/web/app/auth/reset-password-accept/route.ts:93-94` and `:124-125`

**Issue:** Both the happy path and the fallback `redirectToVerifyEmailWithoutToken` call `new URL('/auth/verify-email', siteUrl)` where `siteUrl = process.env.NEXT_PUBLIC_SITE_URL`. `new URL(path, base)` throws `TypeError: Invalid URL` when `base` is `undefined` or an empty string. If this environment variable is missing or blank in any deployment, **every** request to the route crashes with a 500 instead of producing the graceful `/auth/verify-email` redirect. The `try/catch` in the happy path catches it and calls `redirectToVerifyEmailWithoutToken` — but that helper has the same bug, so the catch just re-throws and Next.js serves a 500.

The reference `/join/accept/route.ts` has the identical pattern (line 117) and is also technically vulnerable, but the recovery route makes the bug reachable on **every call** because the fallback is the same helper.

**Fix:**
```typescript
// At module top-level (or inside the function with a guard):
function getSiteUrl(): string {
  const url = process.env.NEXT_PUBLIC_SITE_URL;
  if (!url) {
    throw new Error('NEXT_PUBLIC_SITE_URL is not configured');
  }
  return url;
}

// Then in redirectToVerifyEmailWithoutToken:
function redirectToVerifyEmailWithoutToken(): NextResponse {
  try {
    const fallbackUrl = new URL('/auth/verify-email', getSiteUrl());
    return NextResponse.redirect(fallbackUrl);
  } catch {
    // Absolute last-resort if env var is absent
    return NextResponse.redirect('/auth/verify-email');
  }
}
```

Alternatively, assert at startup (in the route module body, outside the handler) so misconfiguration is caught at build/boot time rather than on the first request.

---

## Warnings

### WR-01: `new URL(verifyLink)` is not guarded against a non-URL string

**File:** `apps/web/app/auth/reset-password-accept/route.ts:83`

**Issue:** `verifyLink` is typed as `string | undefined` (`properties?.action_link`). The `if (!verifyLink)` guard on line 78 ensures it is truthy, but does not guarantee it is a valid absolute URL. If Supabase ever returns a relative path or a malformed string in `action_link`, `new URL(verifyLink)` throws a `TypeError` that propagates outside the `try/catch` block (it is already inside `try`, so it would be caught, but the log message would be misleading — it surfaces as "Unexpected error" rather than "Fresh token not found in generated action_link"). More importantly, no validation is done that the parsed URL's origin matches `NEXT_PUBLIC_SITE_URL` — a compromised or misconfigured Supabase instance could theoretically return a link pointing to an attacker-controlled domain, and the token would be extracted from it and redirected to the attacker's origin (via `verifyEmailUrl` which is always on `siteUrl`, so the extracted token value itself is safe, but the concern is forward-looking).

**Fix:**
```typescript
let freshToken: string | null = null;
try {
  const parsedLink = new URL(verifyLink);
  freshToken = parsedLink.searchParams.get('token');
} catch {
  logger.error(ctx, 'action_link from Supabase is not a valid URL');
  return redirectToVerifyEmailWithoutToken();
}

if (!freshToken) {
  logger.error(ctx, 'Fresh token not found in generated action_link');
  return redirectToVerifyEmailWithoutToken();
}
```

### WR-02: Email value reflected into structured log without sanitization

**File:** `apps/web/app/auth/reset-password-accept/route.ts:39-44`

**Issue:** `emailParam` (raw user input from the query string, before `decodeURIComponent`) is captured in the `ctx` object as `hasEmail: Boolean(emailParam)` — this is fine. However, after decoding (`email = decodeURIComponent(emailParam)`), the decoded email is never logged directly, so there is no log-injection risk from the email value itself. The risk is subtler: `type` is logged verbatim (line 41) from user-supplied input. A caller can craft `?type=recovery%0A<injected line>` (newline injection) in text-format log sinks. This is low-severity for structured (JSON) loggers but worth noting.

**Fix:** Validate or sanitize `type` before placing it in `ctx`. Since the pre-flight check already enforces `type === 'recovery'`, log the hardcoded string rather than the user value:
```typescript
const ctx = {
  name: 'auth.reset-password-accept',
  type: type === 'recovery' ? 'recovery' : 'invalid',   // never raw user input
  hasTokenHash: Boolean(tokenHash),
  hasEmail: Boolean(emailParam),
};
```

### WR-03: Template `{{ .Email }}` is not URL-encoded in the HREF — double-encoding risk on special characters

**File:** `apps/web/supabase/templates/reset-password.html:46`

**Issue:** The CTA HREF is:
```
{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}
```
Go's `html/template` auto-escapes `{{ .Email }}` in an HTML attribute context using HTML-entity encoding, **not** URL percent-encoding. An email address containing `+` (a valid RFC 5322 local-part character, common for sub-addressing like `user+tag@example.com`) will appear literally as `user+tag@example.com` in the HREF. When parsed by a browser or HTTP client, `+` in a query string means space, so the route receives `email=user tag@example.com` after URL decoding. The `decodeURIComponent` in the route does not fix this because the `+` was never percent-encoded.

The result: `admin.generateLink({ type: 'recovery', email: 'user tag@example.com' })` will fail to find the user and return an error, causing a silent redirect to `/auth/verify-email` with no token, leaving `+`-addressed users unable to reset their passwords.

**Fix:** Use Go template's `urlquery` function to percent-encode the email value before embedding it in the query string:
```html
<a href="{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&amp;type=recovery&amp;email={{ .Email | urlquery }}"
```
Note `&amp;` for HTML-safe attribute encoding of `&`, and `urlquery` to percent-encode the email for query string safety. The route's `decodeURIComponent` call already handles the percent-decoding on arrival.

---

## Info

### IN-01: `tokenHash` param is accepted but never used in the route body

**File:** `apps/web/app/auth/reset-password-accept/route.ts:35`

**Issue:** `tokenHash` is read from the query string and checked for presence in the pre-flight guard (line 49), but its value is never used — the route calls `admin.generateLink({ type: 'recovery', email })` which mints a completely new token regardless of the incoming `token_hash`. This is intentional by design (the old token may already be burned by the scanner), but accepting and requiring a parameter that is never consumed could be confusing to future maintainers. It also means a caller can pass any non-empty string as `token_hash` and the route will happily mint a new token for the supplied email.

No immediate security risk because `admin.generateLink` only succeeds for users who exist in `auth.users`, and the fresh token is what gets used — not the original. But the `token_hash` presence requirement provides minimal additional defense.

**Suggestion:** Either document explicitly in the pre-flight comment that `tokenHash` is presence-checked but not validated (to prevent confusion), or drop the `tokenHash` requirement if the design allows it. A code comment citing D-06 or PATTERNS.md would suffice.

### IN-02: Runbook uses Supabase project ref IDs in plain text

**File:** `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md:23-26`

**Issue:** The runbook's Environment Overview table contains Supabase project reference identifiers for Dev, QA, and Production environments (`fdzlhlgcytfcmgyelgme`, `quphjipmrzdzfdjmktsb`, `kobqncidlxkzzsukdpzp`). These are not secrets — project refs are semi-public identifiers used in Supabase API URLs — but their presence in a committed docs file means they appear in git history permanently. If the security posture changes (e.g., a project ref is used to construct unauthenticated API calls), future engineers may not realize the refs were committed.

**Suggestion:** Replace with environment variable names or placeholder labels in the committed doc (e.g., `$SUPABASE_PROJECT_REF_DEV`) and keep the actual values in a team wiki or internal Notion page. Low priority — not a current security risk.

---

_Reviewed: 2026-04-16T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
