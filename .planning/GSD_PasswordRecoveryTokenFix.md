# GSD — Password Recovery Token Pre-Consumption Fix

## Problem
Password recovery emails link directly to `/auth/verify-email`, which calls 
`verifyOtp()` on page load. Corporate email scanners pre-fetch the link and 
consume the single-use token before the user clicks it.

## Fix
Mirror the `/join/accept` pattern exactly:
1. Create a new server route `/auth/reset-password-accept`
2. Route receives `token_hash` and `type=recovery` from the email link
3. Calls `admin.generateLink({ type: 'recovery' })` to mint a fresh token
4. Redirects to `/auth/verify-email` with the fresh token
5. Update the password recovery email template in Supabase Auth to point 
   to `/auth/reset-password-accept` instead of `/auth/verify-email`

## Blast Radius
- `apps/web/app/auth/reset-password-accept/route.ts` — NEW FILE (server route)
- Password recovery email template — Supabase Auth dashboard (Dev, QA, Prod)
- `/auth/verify-email/page.tsx` — NO CHANGES
- All other auth flows — NO CHANGES

## Out of Scope
- Invite flow
- Magic link flow
- Email confirmation flow

## Post-Deploy Steps (manual)
Update password recovery email template in all 3 Supabase Auth dashboards:
- Dev: `fdzlhlgcytfcmgyelgme`
- QA: `quphjipmrzdzfdjmktsb`
- Prod: `kobqncidlxkzzsukdpzp`

## Test Plan
- Recovery email link → lands on password reset page seamlessly (no extra clicks)
- Scanner pre-fetch → harmless (fresh token minted for real user)
- Genuine token expiry → clear error shown
- Invite / magic link / confirmation flows → unaffected

## Reference
- Notion: 3449a11320b681efbbd2d90a422a6e34
- Pattern reference: `apps/web/app/join/accept/route.ts`