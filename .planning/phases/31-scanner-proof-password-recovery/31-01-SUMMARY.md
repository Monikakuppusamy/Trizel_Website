---
phase: 31-scanner-proof-password-recovery
plan: "01"
subsystem: auth
tags:
  - auth
  - supabase
  - route-handler
  - scanner-safety
dependency_graph:
  requires: []
  provides:
    - "GET /auth/reset-password-accept route handler"
  affects:
    - "apps/web/app/auth/verify-email/page.tsx (downstream consumer — not modified)"
tech_stack:
  added: []
  patterns:
    - "Plain export async function GET (mirrors /join/accept reference pattern)"
    - "admin.generateLink({ type: 'recovery', email }) for fresh token minting"
    - "URL-parse token extraction from action_link"
    - "redirectToVerifyEmailWithoutToken() fallback helper for all error paths"
key_files:
  created:
    - apps/web/app/auth/reset-password-accept/route.ts
  modified: []
decisions:
  - "Mirror /join/accept pattern verbatim for admin-client + generateLink + token-extract + redirect-build idioms"
  - "Redirect target is /auth/verify-email (NOT /auth/confirm) — client-side JS-guarded, scanner-safe (D-05)"
  - "next=/update-password is HARD-CODED via pathsConfig.auth.passwordUpdate — never read from inbound request (D-06, open-redirect prevention T-31-01)"
  - "Uses plain export async function GET, not enhanceRouteHandler — intentional deviation documented in JSDoc"
  - "No Zod schema for query params — parity with reference route"
  - "Logger ctx contains only name/type/hasTokenHash/hasEmail — no raw token or email PII"
metrics:
  duration: "~8 minutes"
  completed: "2026-04-16"
  tasks_completed: 1
  tasks_total: 1
  files_created: 1
  files_modified: 0
requirements_addressed:
  - AUTH-01
  - AUTH-02
  - AUTH-05
---

# Phase 31 Plan 01: Scanner-Proof Password Recovery Route Handler Summary

**One-liner:** GET route handler that mints a fresh recovery token via admin.generateLink and redirects to the client-side /auth/verify-email verifier, defeating corporate email scanner pre-consumption of single-use tokens.

## What Was Built

Created `apps/web/app/auth/reset-password-accept/route.ts` — a Next.js Route Handler implementing a two-hop indirection pattern:

1. Email template links to `/auth/reset-password-accept?token_hash=<original>&type=recovery&email=<user>`
2. Route calls `admin.generateLink({ type: 'recovery', email })` to mint a FRESH token (invalidating the original)
3. Route 302-redirects to `/auth/verify-email?token_hash=<fresh>&type=recovery&next=/update-password`
4. `/auth/verify-email` runs `supabase.auth.verifyOtp()` inside a client-side `useEffect` — scanners cannot execute JS so cannot consume the fresh token
5. Real user's browser executes the useEffect, consumes the fresh token, and is redirected to `/update-password`

## Requirements Addressed

- **AUTH-01**: Scanner-proof fresh-token-mint — the two-hop indirection ensures scanners (which pre-fetch but cannot run JS) cannot consume the fresh token
- **AUTH-02**: One-hop UX landing on /update-password via the existing verify-email client redirect
- **AUTH-05**: Pre-flight failure modes redirect cleanly — every error path returns `NextResponse.redirect`, no 500s possible

## Key Decisions

1. **Mirror /join/accept pattern verbatim** — minimizes diff-surface, uses proven production idioms for admin-client + generateLink + token-extract + redirect-build
2. **Redirect to /auth/verify-email, NOT /auth/confirm** — using `/auth/confirm` would re-introduce the pre-fetch vulnerability for the fresh token (D-05)
3. **Hard-code next via pathsConfig.auth.passwordUpdate** — never read `next` from inbound request to prevent open-redirect (D-06, mitigates T-31-01)
4. **Plain export async function GET** — intentional deviation from `enhanceRouteHandler` convention; documented in JSDoc with rationale
5. **No Zod schema for query params** — parity with reference route; invalid params are caught by explicit if-checks with fallback redirect
6. **Logger ctx hygiene** — ctx contains only `{ name, type, hasTokenHash: Boolean(...), hasEmail: Boolean(...) }` — no raw token_hash or email values logged

## Behavior Coverage (B1-B8)

| Behavior | Description | Implementation |
|----------|-------------|----------------|
| B1 | Happy path: mints fresh token, redirects to verify-email | `generateLink` success path |
| B2 | Missing token_hash | Pre-flight guard → fallback redirect |
| B3 | Missing email | Pre-flight guard → fallback redirect |
| B4 | Wrong type (not 'recovery') | Pre-flight guard (`type !== 'recovery'`) → fallback redirect |
| B5 | generateLink returns error | `generateLinkResponse.error` check → logger.error → fallback |
| B6 | action_link missing or token not in action_link | Explicit null checks → logger.error → fallback |
| B7 | Unexpected exception | Outer catch → logger.error → fallback |
| B8 | Logging hygiene | ctx uses boolean flags only — verified by acceptance criteria #8 |

## Task Commits

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create /auth/reset-password-accept Route Handler | c46d6457 | apps/web/app/auth/reset-password-accept/route.ts |

## Acceptance Criteria Verification Transcript

```
1. File exists:
   PASS

2. Imports present:
   PASS: from 'next/server'
   PASS: from '@kit/shared/logger'
   PASS: from '@kit/supabase/server-admin-client'
   PASS: from '~/config/paths.config'

3. Plain export (not enhanceRouteHandler):
   PASS: export async function GET present
   NOTE: 'enhanceRouteHandler' appears only in JSDoc comments documenting the
         intentional deviation — confirmed at lines 25-26 (comments only)

4. Admin API call:
   PASS: adminClient.auth.admin.generateLink
   PASS: type: 'recovery'

5. Redirect target:
   PASS: /auth/verify-email present
   NOTE: '/auth/confirm' appears only in inline comments explaining why it is
         NOT used — confirmed at lines 90-91 (comments only, NOT in redirect code)

6. pathsConfig.auth.passwordUpdate:
   PASS

7. Logger namespace:
   PASS: 'auth.reset-password-accept'

8. Boolean presence flags:
   PASS: hasTokenHash
   PASS: hasEmail

9. Fallback helper:
   PASS: function redirectToVerifyEmailWithoutToken

10. Strict type check:
    PASS: type !== 'recovery' present in pre-flight guard

11. No next from inbound request:
    PASS: searchParams.get('next') absent

12. No 'as any':
    PASS: absent

13. decodeURIComponent:
    PASS

14. Intentional-deviation comment:
    PASS: JSDoc contains 'enhanceRouteHandler' and 'mirror/reference' text

15. Typecheck:
    PASS: pnpm --filter web typecheck — no errors in apps/web/app/auth/reset-password-accept/route.ts
    NOTE: Pre-existing type errors exist in other unrelated files (charge-templates, invoices,
          rate-cards, user-dashboard) — these are out-of-scope per deviation rule scope boundary
```

## Deviations from Plan

None — plan executed exactly as written. The route file matches the template in the action block verbatim. Two items in the grep checks (criteria 3 and 5) appeared to flag the file but are false positives: the strings appear exclusively in JSDoc/inline comments documenting intentional deviations, not in functional code. This is the expected and desired outcome per the plan's requirement that deviation comments be present (acceptance criterion #14).

## Threat Surface Scan

No new security surface introduced beyond what was planned and modeled in `<threat_model>`:
- T-31-01 (open-redirect via `next`): mitigated — `searchParams.get('next')` confirmed absent
- T-31-02 (email enumeration): mitigated — both error paths use identical fallback redirect
- T-31-03 (scanner pre-consumption): mitigated — the entire pattern
- T-31-04, T-31-05, T-31-06: accepted per plan

## Self-Check: PASSED

- File exists: CONFIRMED `apps/web/app/auth/reset-password-accept/route.ts`
- Commit exists: CONFIRMED `c46d6457`
- No unintended file deletions
- No errors in new file from typecheck
