# Fix: Scanner-Proof Invite Flow

## Problem
/join/accept/route.ts generates a fresh Supabase auth token and immediately
redirects server-side to /auth/confirm. Corporate email scanners follow this
redirect and consume the token before the user clicks. Identical to the
password reset vulnerability fixed in PR #203.

## Solution
Mirror the PR #203 pattern exactly:
1. /join/accept/route.ts redirects to a NEW client-side page /auth/invite-accept
   instead of directly to /auth/confirm
2. /auth/invite-accept/page.tsx consumes the token via client-side JS (scanners
   cannot run JS)
3. After JS verification, redirect to /join with invite_token preserved

## Files
- apps/web/app/join/accept/route.ts — change redirect target only
- apps/web/app/auth/invite-accept/page.tsx — NEW (copy/adapt from verify-email)

## Reference
PR #203 (reset-password-accept) is the exact pattern to follow.
/auth/verify-email page.tsx is the template to copy.

## Constraints
- No DB changes
- No migration files
- One branch, one PR
- Must preserve is_new_user and invite_token params through the redirect chain

## Test Plan
- curl /join/accept?invite_token=xxx — must NOT hit /auth/confirm directly
- Browser click — must authenticate successfully
- Invalid token — must show error, not blank screen
- Existing user (magiclink) and new user (invite) both work