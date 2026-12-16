# AT-PLT-001 · existing auth surface, mapped to REQ-PLT-01

**22 Aug 2026 · read from the export · module PLT-01 state was UNKNOWN, this closes it**

## Verdict

**Authentication is EXISTS, not MISSING.** The mobile app inherits a complete Supabase auth surface
and should wire into it rather than build one.

| Capability | Status | Evidence |
|---|---|---|
| Password sign-in | **EXISTS** | `packages/features/auth/src/password-sign-in-container.tsx`, `.schema.ts`, `-form.tsx` |
| Sign-up | **EXISTS** | `password-sign-up-container.tsx` |
| Password reset | **EXISTS** | `password-reset-request-container.tsx`, `password-reset.ts`; route `app/auth/password-reset` + `reset-password-accept` |
| OTP sign-in | **EXISTS** | `otp-sign-in-container.tsx`; `signInWithOtp` in 2 files; `@kit/otp` package |
| Magic link | **EXISTS** | `magic-link-auth-container.tsx` |
| OAuth providers | **EXISTS** | `oauth-providers.tsx`, `auth-provider-button.tsx`; `signInWithOAuth` |
| MFA | **EXISTS** | `mfa.ts`, `multi-factor-challenge-container.tsx`; 8 files reference MFA |
| Captcha | **EXISTS** | `captcha-field.tsx`; Turnstile across 18 files |
| Session refresh | **EXISTS** | `refreshSession` / `onAuthStateChange` in 3 files |
| Email verification | **EXISTS** | routes `app/auth/verify`, `verify-email`, `confirm`, `callback` |
| Invite acceptance | **EXISTS** | `app/auth/invite-accept`, `accept-partner-invitation` |

## Token lifetimes (`supabase/config.toml`)

| Setting | Value | Consequence for mobile |
|---|---|---|
| `jwt_expiry` | **3600** (1 h) | Access token dies hourly · the spike's silent-refresh path is mandatory, not optional |
| `enable_refresh_token_rotation` | **true** | Each refresh issues a new refresh token · the client must persist the rotated token or the next refresh fails |
| `refresh_token_reuse_interval` | **10** s | A rotated token stays valid 10 s · concurrent refreshes inside that window are safe, outside it they revoke the session |
| `otp_expiry` | **3600** | OTP valid 1 h |

## Gaps against REQ-PLT-01, for the mobile client specifically

1. **Rotation + offline is the real risk.** With rotation on and a 10-second reuse interval, a device
   that refreshes from two places at once outside that window can revoke its own session. The spike's
   single-flight sync engine already serialises this, which is now a correctness requirement rather
   than a nicety.
2. **A 1-hour JWT against multi-hour offline field work** means the queue must survive an expired
   token without data loss. The spike proves this: `AuthRequiredError` holds the queue and shows
   "Waiting for sign-in", then drains 0 seconds after re-login. **Verified behaviour, carried over.**
3. **No device-binding or MDM concept exists** · relevant to DEC-14/17, unanswered by Broekman IT.
4. **MFA on a shared field handset is unvalidated.** If Broekman enforces MFA, drivers hit a challenge
   at every session start. Not a code gap; a policy question for the device model.

## Conclusion

PLT-01 moves from UNKNOWN to **EXISTS with 4 noted gaps**, none of which require building auth. The
mobile work is wiring plus the rotation discipline in gap 1.
