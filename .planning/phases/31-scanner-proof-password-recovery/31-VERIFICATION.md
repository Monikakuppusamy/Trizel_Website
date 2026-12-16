---
phase: 31-scanner-proof-password-recovery
verified: 2026-04-17T02:00:00Z
status: human_needed
score: 4/5 must-haves verified
overrides_applied: 0
human_verification:
  - test: "Click a real password recovery email in each environment (Dev/QA/Prod) and confirm the full happy-path flow works end-to-end."
    expected: "Browser URL transitions /auth/reset-password-accept (brief) → /auth/verify-email (brief spinner) → /update-password. No intermediate confirmation screen. No red Alert. Password can be reset and user signs in with the new password."
    why_human: "Requires live Supabase Auth email delivery, real browser JS execution (the scanner-safety depends on useEffect not running during pre-fetch), and each cloud environment's deployed route. Cannot be verified with grep or static analysis."
  - test: "Confirm the Supabase Auth dashboard Reset Password email template in Dev (fdzlhlgcytfcmgyelgme), QA (quphjipmrzdzfdjmktsb), and Prod (kobqncidlxkzzsukdpzp) has been updated to the new HREF."
    expected: "Dashboard → Authentication → Email Templates → Reset Password → Source shows exactly: {{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}"
    why_human: "Cloud Supabase Auth dashboard templates cannot be verified programmatically. Requires manual login to each dashboard and visual inspection per the runbook in docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md."
  - test: "Verify invite acceptance, magic-link sign-in, and email-confirmation flows complete end-to-end in at least one environment after the route is deployed."
    expected: "All three flows complete successfully with no regressions. Invite accept lands on /update-password (set password), magic-link sign-in completes, email confirmation produces a signed-in state."
    why_human: "Requires live email delivery, browser interaction, and real Supabase Auth sessions. The code paths are not modified by this phase but regression confirmation requires human execution."
---

# Phase 31: Scanner-Proof Password Recovery Verification Report

**Phase Goal:** Users can reliably reset their password from an emailed link even when corporate email scanners pre-fetch the URL, while every other auth flow (invite, magic link, email confirmation) continues to work unchanged.
**Verified:** 2026-04-17T02:00:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A user clicking a recovery email link lands on the password reset page in one hop — no extra clicks, no intermediate confirmation screen, no error — even if scanner pre-fetched. | ? HUMAN NEEDED | Route exists and implements the correct two-hop pattern (code verified). End-to-end click behavior requires live email + browser. |
| 2 | A corporate email scanner pre-fetching the recovery link is harmless: server route mints a fresh token and redirects, leaving original token available for real user. | VERIFIED (code) | route.ts calls `adminClient.auth.admin.generateLink({ type: 'recovery', email })` on every GET, then 302-redirects to `/auth/verify-email` which is JS-gated. Scanners cannot run the `useEffect`. |
| 3 | The password recovery email in Dev/QA/Prod points at `/auth/reset-password-accept`. | ? HUMAN NEEDED | Local template verified. Cloud Supabase Auth dashboard templates require human inspection per runbook. |
| 4 | A user with a genuinely expired or invalid recovery token sees a clear, user-facing error on `/auth/verify-email` — no 500, no blank screen, no silent failure. | VERIFIED | verify-email/page.tsx line 46 renders "Invalid verification link. No token provided." when tokenHash is absent. route.ts fallback always redirects to /auth/verify-email without token (no 500 possible — every error path returns NextResponse.redirect). |
| 5 | Invite acceptance, magic-link sign-in, and email-confirmation flows continue to work end-to-end with no regressions. | ? HUMAN NEEDED | Code guard confirmed: only reset-password.html was modified (other templates unchanged). Functional regression requires human execution of invite/magic-link/email-confirm flows. |

**Score:** 2/5 truths fully verified (truths 2 and 4); 3/5 require human verification but have supporting code evidence.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/app/auth/reset-password-accept/route.ts` | GET Route Handler that mints fresh recovery token and redirects to /auth/verify-email | VERIFIED | File exists, 127 lines, contains all required imports, `export async function GET`, `adminClient.auth.admin.generateLink`, `type: 'recovery'`, `/auth/verify-email` redirect, `pathsConfig.auth.passwordUpdate`, `redirectToVerifyEmailWithoutToken` fallback, `hasTokenHash`/`hasEmail` boolean flags. No `enhanceRouteHandler`, no `as any`, no `searchParams.get('next')`. |
| `apps/web/supabase/templates/reset-password.html` | Local Supabase Auth reset-password email template with updated HREF pointing at new server route | VERIFIED | Line 46 contains `{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}`. Old HREF absent. Exactly one occurrence of `reset-password-accept`. All other template content (security notice, anchor text, footer) preserved unchanged. |
| `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` | Operational runbook with 27-checkbox per-environment smoke matrix | VERIFIED | File exists, contains all three Supabase project refs, 27 `- [ ]` checkboxes (9 steps x 3 envs), 9 `[AUTH-04 regression` markers, 3 `[AUTH-05]` markers, Deployment Order section, both literal HREF strings in code blocks, Issue/Root Cause/Solution framing, Common Pitfalls, Related Documents. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `route.ts` | `@kit/supabase/server-admin-client` | `getSupabaseServerAdminClient()` + `adminClient.auth.admin.generateLink` | VERIFIED | Import present at line 4; `adminClient.auth.admin.generateLink` present at line 61. |
| `route.ts` | `apps/web/app/auth/verify-email/page.tsx` | `NextResponse.redirect` to `/auth/verify-email?token_hash=<fresh>&type=recovery&next=/update-password` | VERIFIED | Line 94: `new URL('/auth/verify-email', siteUrl)`. verify-email/page.tsx accepts `type='recovery'` (line 59) and handles missing tokenHash with "Invalid verification link" error (line 46). |
| `route.ts` | `apps/web/config/paths.config.ts` | `import pathsConfig` + `pathsConfig.auth.passwordUpdate` | VERIFIED | Import at line 6; used at line 99 for hard-coded `next` param. |
| `reset-password.html` | `route.ts` | Template HREF substitution produces URL hitting new route | VERIFIED | Template line 46 HREF contains `/auth/reset-password-accept` path. Local alignment confirmed. Cloud dashboard templates require human step (SC-3). |

### Data-Flow Trace (Level 4)

Not applicable — this phase produces a server-side redirect route and email template update, not a component that renders data from a database query. The route produces a 302 redirect (not rendered output). The downstream consumer (`verify-email/page.tsx`) was not modified by this phase.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Route file is substantive (>60 lines) | `wc -l route.ts` | 127 lines | PASS |
| All required imports present | grep checks | 4/4 present | PASS |
| Admin API call with correct type | grep `adminClient.auth.admin.generateLink` + `type: 'recovery'` | Both present | PASS |
| Redirect target is /auth/verify-email not /auth/confirm | grep functional code | /auth/confirm only in comments | PASS |
| No open-redirect surface | grep `searchParams.get('next')` | Absent | PASS |
| Fallback covers all error paths | grep `redirectToVerifyEmailWithoutToken` | 4 call sites + 1 definition | PASS |
| Template HREF updated | grep exact new literal | Present at line 46 | PASS |
| Old template HREF gone | grep exact old literal | Absent | PASS |
| Other templates untouched | grep `reset-password-accept` in each other template | 0 matches in all 4 other templates | PASS |
| Runbook checkbox count | `grep -cE "^\- \[ \]"` | 27 | PASS |
| All 3 commits exist | git log | c46d6457, fd500d43, b89b3f28 all present | PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| AUTH-01 | Plans 01, 02 | Scanner-proof fresh-token-mint via new server route | VERIFIED (code) | route.ts mints fresh token on every GET; template HREF updated locally. |
| AUTH-02 | Plan 01 | One-hop landing on /update-password via verify-email client redirect | VERIFIED (code) | route.ts redirects to /auth/verify-email?next=/update-password; verify-email useEffect calls router.replace(next). End-to-end requires human smoke. |
| AUTH-03 | Plans 02, 03 | Cloud template updated in Dev/QA/Prod Supabase dashboards | HUMAN NEEDED | Runbook created and complete. Cloud dashboard updates are a manual post-deploy step not yet confirmed executed. |
| AUTH-04 | Plan 03 | Invite/magic-link/email-confirm flows work unchanged | HUMAN NEEDED | No code changes to other auth flows or templates confirmed. Functional regression verification requires human execution. |
| AUTH-05 | Plans 01, 03 | Expired/invalid token surfaces clear user-facing error, no 500 | VERIFIED (code) | route.ts always returns NextResponse.redirect (never throws). verify-email renders destructive Alert when tokenHash absent. |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| None | — | — | — | No anti-patterns found in modified files. |

### Human Verification Required

#### 1. End-to-End Happy-Path Recovery Flow (SC-1, AUTH-02)

**Test:** Trigger a password recovery email for a test account in Dev (https://dev.trizel.ai/auth/password-reset). Click the received email's CTA link.
**Expected:** Browser URL transitions through `/auth/reset-password-accept` (brief) → `/auth/verify-email` (brief spinner) → `/update-password`. No intermediate confirmation screen. No red Alert. Enter a new password; confirm sign-in succeeds with the new password.
**Why human:** Requires live Supabase Auth email delivery, real browser with JavaScript execution, and a deployed environment. The scanner-safety mechanism (scanner cannot run the `useEffect` that consumes the token) cannot be verified statically.

#### 2. Cloud Supabase Auth Dashboard Template Update (SC-3, AUTH-03)

**Test:** Log into each Supabase dashboard (Dev: fdzlhlgcytfcmgyelgme, QA: quphjipmrzdzfdjmktsb, Prod: kobqncidlxkzzsukdpzp). Navigate to Authentication → Email Templates → Reset Password → Source.
**Expected:** HREF in the template exactly matches: `{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}`
**Why human:** Cloud Supabase Auth email templates are managed via the Supabase web dashboard. There is no API or code mechanism to read or write them programmatically in this project. The runbook at `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` documents the exact click-path and must be followed per environment.

#### 3. AUTH-04 Regression Check (SC-5)

**Test:** In at least one environment, exercise invite acceptance (invite a user, click the invite email Accept button), magic-link sign-in (if enabled), and email confirmation (sign up a new user, click confirmation email).
**Expected:** All three flows complete successfully. Invite accept lands on set-password page. Magic-link sign-in completes. Email confirmation produces a signed-in state.
**Why human:** Requires live email delivery and real browser sessions. The code guard (other templates not modified, no changes to auth flow logic) is verified, but functional regression requires actual execution.

### Gaps Summary

No automated gaps found. All three modified artifacts exist and are substantive. The route implements the correct pattern with all required safety properties. The local email template is correctly updated. The runbook is complete and operational.

The three human verification items are all expected per the phase's design decision D-09 (manual-only test strategy). The cloud dashboard template updates (SC-3/AUTH-03) are a post-deploy operator step documented in the runbook. The end-to-end smoke matrix (SC-1/AUTH-02 and SC-5/AUTH-04) requires live environments.

---

_Verified: 2026-04-17T02:00:00Z_
_Verifier: Claude (gsd-verifier)_
