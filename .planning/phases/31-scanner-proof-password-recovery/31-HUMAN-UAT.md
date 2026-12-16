---
status: partial
phase: 31-scanner-proof-password-recovery
source: [31-VERIFICATION.md]
started: 2026-04-17T02:15:00Z
updated: 2026-04-17T02:15:00Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. End-to-End Happy-Path Recovery Flow (SC-1, AUTH-02)
expected: Trigger a password recovery email for a test account in Dev (https://dev.trizel.ai/auth/password-reset). Click the received email's CTA link. Browser URL transitions through `/auth/reset-password-accept` (brief) → `/auth/verify-email` (brief spinner) → `/update-password`. No intermediate confirmation screen. No red Alert. Enter a new password; confirm sign-in succeeds with the new password.
result: [pending]

### 2. Cloud Supabase Auth Dashboard Template Update (SC-3, AUTH-03)
expected: Log into each Supabase dashboard (Dev: fdzlhlgcytfcmgyelgme, QA: quphjipmrzdzfdjmktsb, Prod: kobqncidlxkzzsukdpzp). Navigate to Authentication → Email Templates → Reset Password → Source. HREF in the template exactly matches `{{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}`. Follow the 27-checkbox smoke matrix in `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md`.
result: [pending]

### 3. AUTH-04 Regression Check (SC-5)
expected: In at least one environment, exercise invite acceptance (invite a user, click the invite email Accept button), magic-link sign-in (if enabled), and email confirmation (sign up a new user, click confirmation email). All three flows complete successfully. Invite accept lands on set-password page. Magic-link sign-in completes. Email confirmation produces a signed-in state.
result: [pending]

## Summary

total: 3
passed: 0
issues: 0
pending: 3
skipped: 0
blocked: 0

## Gaps
