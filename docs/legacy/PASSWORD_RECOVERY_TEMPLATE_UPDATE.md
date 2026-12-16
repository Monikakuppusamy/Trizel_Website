# Password Recovery Template Update Runbook

This runbook covers the manual Supabase Auth email template update required to ship Phase 31 (Scanner-Proof Password Recovery) across Dev, QA, and Production. The 27-checkbox smoke matrix at the end of this file is the phase's behavioral validation artifact per `D-09` (manual-only test strategy).

## Issue

Corporate email scanners pre-fetch the CTA link in password-recovery emails and consume the single-use recovery token BEFORE the real user clicks, causing the user's click to fail with an "invalid or expired token" error.

## Root Cause

The password-recovery email template's HREF points directly at `/auth/verify-email`, which is a client-side consumer of the token. However, because the URL itself contains the single-use `token_hash`, any HTTP GET to that URL is enough to burn the token server-side via Supabase Auth's OTP lookup — scanner pre-fetch qualifies.

## Solution

Add a new server-side indirection route at `/auth/reset-password-accept` that mints a FRESH recovery token on each GET and 302-redirects to `/auth/verify-email` with the fresh token. Because `/auth/verify-email` only calls `verifyOtp` inside a client-side `useEffect`, scanners (which cannot execute JS) cannot consume the fresh token during their pre-fetch. The real user's later click mints a newer token that wins.

Full phase spec: `.planning/GSD_PasswordRecoveryTokenFix.md`
Phase plan: `.planning/phases/31-scanner-proof-password-recovery/`

## Environment Overview

| Environment | Supabase Project Ref     | Application Domain       |
|-------------|--------------------------|--------------------------|
| Development | `fdzlhlgcytfcmgyelgme`   | `https://dev.trizel.ai`  |
| QA          | `quphjipmrzdzfdjmktsb`   | `https://qa.trizel.ai`   |
| Production  | `kobqncidlxkzzsukdpzp`   | `https://trizel.ai`      |

## Deployment Order (CRITICAL)

For each environment, follow this exact order:

1. Merge the phase code to the target branch (develop / qa / main).
2. Verify deployment completed in that environment's hosting (Vercel).
3. Verify the new route is live: navigate to `{env-domain}/auth/reset-password-accept` in a browser. Expect a `302` redirect to `/auth/verify-email` (with no token_hash), and the existing client-side Alert reading "Invalid verification link. No token provided." This proves the route exists and its pre-flight error branch works.
4. ONLY AFTER step 3 passes: update the Supabase dashboard email template for that environment (instructions below).
5. Run the 9-step smoke checklist for that environment.

Do NOT update the Supabase dashboard template before the route is live — users clicking recovery emails in the window between template update and route deploy will get a 404 on `/auth/reset-password-accept`.

## Template HREF Change

This change replaces the HREF on the CTA button inside the Supabase "Reset Password" email template. Three things change atomically:

1. Path: `/auth/verify-email` becomes `/auth/reset-password-accept`.
2. Query param dropped: `&next=/update-password` (the new route hard-codes this — carrying it in the template is dead weight).
3. Query param added: `&email={{ .Email }}` (required by `admin.generateLink({ type: 'recovery', email })`).

### Current HREF (to replace)

```
{{ .SiteURL }}/auth/verify-email?token_hash={{ .TokenHash }}&type=recovery&next=/update-password
```

### New HREF (to paste)

```
{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email | urlquery }}
```

## Supabase Dashboard Click-Path

Identical for all three projects. Log into the target Supabase project, then:

`Dashboard → Authentication → Email Templates → Reset Password tab → Source → replace HREF → Preview → Save → Reopen template to confirm the save persisted`

Notes:
- Supabase's template editor has an explicit Save button. Closing the tab after Preview does NOT persist changes.
- After Save, reopen the template to confirm the new HREF still shows — this guards against the "unsaved" pitfall.
- The Preview pane renders `{{ .Email }}` as a real email address; if Preview shows the literal `{{ .Email }}` string, the placeholder is not being substituted — escalate (do not proceed).

## Per-Environment Smoke Checklist

All three environments run the same 9-step checklist. Phase completion gate: 27 of 27 checkboxes ticked.

### Dev — `fdzlhlgcytfcmgyelgme` (`https://dev.trizel.ai`)

- [ ] 1. Confirm route deployed: navigate to `https://dev.trizel.ai/auth/reset-password-accept` — expect a 302 redirect to `/auth/verify-email` (no token_hash), showing the "Invalid verification link. No token provided." Alert. Proves the route exists and pre-flight error handling works.
- [ ] 2. Supabase dashboard: `Authentication → Email Templates → Reset Password`. Confirm the HREF in Source exactly matches the new literal `{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email | urlquery }}`. Save. Reopen template. Confirm save persisted.
- [ ] 3. Trigger a recovery email from the Forgot Password flow at `https://dev.trizel.ai/auth/password-reset` for a test account. Inspect the received email. Confirm the CTA HREF contains: `/auth/reset-password-accept` (path), `token_hash=<present>`, `type=recovery`, `email=<the test account's email>`.
- [ ] 4. Click the recovery link. Confirm browser URL transitions through `/auth/reset-password-accept` (brief) → `/auth/verify-email` (brief spinner) → `/update-password`. No intermediate confirmation screen. No red Alert.
- [ ] 5. Enter a new password, submit. Confirm sign-in succeeds with the new password.
- [ ] 6. [AUTH-05] Hand-craft `https://dev.trizel.ai/auth/reset-password-accept?type=recovery` (no token_hash, no email). Confirm: redirect to `/auth/verify-email` with red destructive Alert "Invalid verification link. No token provided." No 500, no blank page.
- [ ] 7. [AUTH-04 regression - invite] In the team-account UI, invite a new user. Receive the email, click Accept. Confirm invite accept flow completes end-to-end.
- [ ] 8. [AUTH-04 regression - magic-link] If magic-link is enabled, request one, click the link, confirm sign-in completes.
- [ ] 9. [AUTH-04 regression - email confirmation] Sign up a net-new user, click the confirmation email, confirm landing on a signed-in state.

### QA — `quphjipmrzdzfdjmktsb` (`https://qa.trizel.ai`)

- [ ] 1. Confirm route deployed: navigate to `https://qa.trizel.ai/auth/reset-password-accept` — expect a 302 redirect to `/auth/verify-email` (no token_hash), showing the "Invalid verification link. No token provided." Alert. Proves the route exists and pre-flight error handling works.
- [ ] 2. Supabase dashboard: `Authentication → Email Templates → Reset Password`. Confirm the HREF in Source exactly matches the new literal `{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email | urlquery }}`. Save. Reopen template. Confirm save persisted.
- [ ] 3. Trigger a recovery email from the Forgot Password flow at `https://qa.trizel.ai/auth/password-reset` for a test account. Inspect the received email. Confirm the CTA HREF contains: `/auth/reset-password-accept` (path), `token_hash=<present>`, `type=recovery`, `email=<the test account's email>`.
- [ ] 4. Click the recovery link. Confirm browser URL transitions through `/auth/reset-password-accept` (brief) → `/auth/verify-email` (brief spinner) → `/update-password`. No intermediate confirmation screen. No red Alert.
- [ ] 5. Enter a new password, submit. Confirm sign-in succeeds with the new password.
- [ ] 6. [AUTH-05] Hand-craft `https://qa.trizel.ai/auth/reset-password-accept?type=recovery` (no token_hash, no email). Confirm: redirect to `/auth/verify-email` with red destructive Alert "Invalid verification link. No token provided." No 500, no blank page.
- [ ] 7. [AUTH-04 regression - invite] In the team-account UI, invite a new user. Receive the email, click Accept. Confirm invite accept flow completes end-to-end.
- [ ] 8. [AUTH-04 regression - magic-link] If magic-link is enabled, request one, click the link, confirm sign-in completes.
- [ ] 9. [AUTH-04 regression - email confirmation] Sign up a net-new user, click the confirmation email, confirm landing on a signed-in state.

### Production — `kobqncidlxkzzsukdpzp` (`https://trizel.ai`)

- [ ] 1. Confirm route deployed: navigate to `https://trizel.ai/auth/reset-password-accept` — expect a 302 redirect to `/auth/verify-email` (no token_hash), showing the "Invalid verification link. No token provided." Alert. Proves the route exists and pre-flight error handling works.
- [ ] 2. Supabase dashboard: `Authentication → Email Templates → Reset Password`. Confirm the HREF in Source exactly matches the new literal `{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email | urlquery }}`. Save. Reopen template. Confirm save persisted.
- [ ] 3. Trigger a recovery email from the Forgot Password flow at `https://trizel.ai/auth/password-reset` for a test account. Inspect the received email. Confirm the CTA HREF contains: `/auth/reset-password-accept` (path), `token_hash=<present>`, `type=recovery`, `email=<the test account's email>`.
- [ ] 4. Click the recovery link. Confirm browser URL transitions through `/auth/reset-password-accept` (brief) → `/auth/verify-email` (brief spinner) → `/update-password`. No intermediate confirmation screen. No red Alert.
- [ ] 5. Enter a new password, submit. Confirm sign-in succeeds with the new password.
- [ ] 6. [AUTH-05] Hand-craft `https://trizel.ai/auth/reset-password-accept?type=recovery` (no token_hash, no email). Confirm: redirect to `/auth/verify-email` with red destructive Alert "Invalid verification link. No token provided." No 500, no blank page.
- [ ] 7. [AUTH-04 regression - invite] In the team-account UI, invite a new user. Receive the email, click Accept. Confirm invite accept flow completes end-to-end.
- [ ] 8. [AUTH-04 regression - magic-link] If magic-link is enabled, request one, click the link, confirm sign-in completes.
- [ ] 9. [AUTH-04 regression - email confirmation] Sign up a net-new user, click the confirmation email, confirm landing on a signed-in state.

## Known Tradeoff: Email in URL Query String

The new HREF carries the user's email in the query string (`email={{ .Email }}`). Server access logs will therefore record `?email=…` entries for recovery clicks. The referrer from `/auth/reset-password-accept` to `/auth/verify-email` is same-origin, so external referrer leakage is minimal. This is equivalent to Supabase's default `{{ .ConfirmationURL }}` and to the existing `change-email-address.html` template. Accepted per project precedent.

## Common Pitfalls

1. **Forgetting `{{ .Email }}` in the template HREF.** Without the `email` query param, `admin.generateLink` errors with "email is required"; the route redirects to `/auth/verify-email` with no token, and the user sees "Invalid verification link." Verify: in the Supabase Preview pane, confirm the rendered HREF contains a real email address, not the literal `{{ .Email }}` string.

2. **Saving the template in the dashboard.** Supabase's editor has an explicit Save button; closing the tab after Preview does NOT persist the change. Always click Save, then reopen the template to confirm the new HREF is still present.

3. **Deploying the template before the code.** If the Supabase dashboard template is updated before the `/auth/reset-password-accept` route is live, users clicking recovery emails get a 404. Always verify the route returns a 302 in the target env BEFORE updating the dashboard.

4. **Expecting idempotent-per-token-hash mints.** Each GET to `/auth/reset-password-accept` mints a brand-new recovery token and supersedes the prior one for that user. For the standard scanner-then-user pattern, this is harmless — the user's click is the latest mint. Edge case: user forwards the email to themselves, clicks from both devices quickly — the second click wins, the first errors with "expired" on `/auth/verify-email`. Acceptable per D-01 / D-02.

5. **Proxy/CDN caching the 302 response.** Next.js Route Handlers return non-publicly-cacheable responses by default. The reference `/join/accept` has shipped without this issue. Warning sign: multiple users reporting "link clicked, nothing happens" in a short window after a single legitimate email.

## Related Documents

- Phase spec: `.planning/GSD_PasswordRecoveryTokenFix.md`
- Phase context: `.planning/phases/31-scanner-proof-password-recovery/31-CONTEXT.md`
- Phase research: `.planning/phases/31-scanner-proof-password-recovery/31-RESEARCH.md`
- Phase validation strategy: `.planning/phases/31-scanner-proof-password-recovery/31-VALIDATION.md`
- New route: `apps/web/app/auth/reset-password-accept/route.ts` (Phase 31 Plan 01)
- Local template: `apps/web/supabase/templates/reset-password.html` (Phase 31 Plan 02)
- Reference pattern: `apps/web/app/join/accept/route.ts`
