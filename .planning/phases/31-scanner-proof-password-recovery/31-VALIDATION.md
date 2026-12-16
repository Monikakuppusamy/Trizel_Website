---
phase: 31
slug: scanner-proof-password-recovery
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-16
---

# Phase 31 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Manual smoke (per D-09) — no Playwright, no unit tests, no integration tests |
| **Config file** | n/a — smoke is human-driven per runbook |
| **Quick run command** | `pnpm --filter web build` (type-check / compile gate only) |
| **Full suite command** | `pnpm lint && pnpm typecheck && pnpm --filter web build` + manual runbook in `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` |
| **Estimated runtime** | Automated gate: ~60s. Manual smoke per env: ~10 min. Full 3-env sweep: ~30 min. |

**Nyquist-gate interpretation for this phase:** The spec explicitly chose manual-only validation (D-09, D-10, D-11). Automated coverage is limited to lint / type-check / build so that obvious regressions (import typos, TypeScript errors, missing symbols) surface pre-merge. End-to-end behavior validation is the runbook checklist — treat checklist completion per environment as the pass/fail signal.

---

## Sampling Rate

- **After every task commit:** Run `pnpm lint --filter web` + `pnpm --filter web typecheck` on touched files
- **After every plan wave:** Run `pnpm --filter web build`
- **Before `/gsd-verify-work`:** Build must be green AND local manual smoke (via Inbucket email at `http://localhost:54324`) must complete the 9-step checklist at least once against the local Supabase template
- **Max feedback latency:** ~60 seconds (automated gate)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 31-01-01 | 01 | 1 | AUTH-01, AUTH-05 | Scanner pre-consumption (mitigated by JS-required verify) | New route `/auth/reset-password-accept` returns 302 redirect on both valid and invalid input; no 500; no uncaught throw | type-check + build | `pnpm --filter web typecheck && pnpm --filter web build` | ✅ (post-task) | ⬜ pending |
| 31-01-02 | 01 | 1 | AUTH-01 | — | Route imports resolve (`getSupabaseServerAdminClient`, `getLogger`, `pathsConfig`) | grep | `grep -E "getSupabaseServerAdminClient\|getLogger\|pathsConfig" apps/web/app/auth/reset-password-accept/route.ts` | ✅ (post-task) | ⬜ pending |
| 31-02-01 | 02 | 1 | AUTH-01, AUTH-03 | — | Local `reset-password.html` HREF updated to point at new route AND contains `email={{ .Email }}` | grep | `grep -E "reset-password-accept\\?token_hash=\\{\\{ \\.TokenHash \\}\\}&type=recovery&email=\\{\\{ \\.Email \\}\\}" apps/web/supabase/templates/reset-password.html` | ✅ (post-task) | ⬜ pending |
| 31-02-02 | 02 | 1 | AUTH-01 | — | Local `reset-password.html` does NOT reference old `/auth/verify-email` path in HREF | grep | `! grep -E "auth/verify-email\\?token_hash=\\{\\{ \\.TokenHash \\}\\}&type=recovery" apps/web/supabase/templates/reset-password.html` | ✅ (post-task) | ⬜ pending |
| 31-03-01 | 03 | 1 | AUTH-03, AUTH-04, AUTH-05 | Operator error in dashboard update | Runbook file exists with per-env sections, current/new HREF literals, click-path, and 9-step smoke checklist | file exists + grep | `test -f docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md && grep -c "fdzlhlgcytfcmgyelgme\|quphjipmrzdzfdjmktsb\|kobqncidlxkzzsukdpzp" docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` | ✅ (post-task) | ⬜ pending |
| 31-03-02 | 03 | 1 | AUTH-03 | — | Runbook contains BOTH the literal current HREF and the literal new HREF for copy-paste verification | grep | `grep -F "auth/verify-email?token_hash={{ .TokenHash }}&type=recovery&next=/update-password" docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md && grep -F "auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}" docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` | ✅ (post-task) | ⬜ pending |
| 31-03-03 | 03 | 1 | AUTH-04 | Regression in untouched flows | Runbook includes AUTH-04 regression section for invite / magic-link / email-confirmation | grep | `grep -Ei "invite\|magic\|email.?confirm" docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` | ✅ (post-task) | ⬜ pending |
| 31-99-01 | 99 | 2 | AUTH-01, AUTH-02, AUTH-05 | — | Local Inbucket smoke: trigger recovery email, click link, land on `/update-password`, set new password, sign in | manual | Documented in runbook "Local Dev Smoke" section | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

**Note on automated coverage:** The per-task automated commands above are intentionally limited to presence/absence checks on files and symbols (`grep`, `test -f`, `typecheck`, `build`). The actual behavioral validation — that the route mints a fresh token, that the redirect chain works end-to-end, that the UI renders correctly — is delegated to the per-environment manual smoke matrix below, per D-09.

---

## Wave 0 Requirements

- [ ] `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` — runbook skeleton with per-env checklists (Dev / QA / Prod × 9 steps = 27 checkboxes)
- [ ] No test framework install required — project already has TypeScript / Next.js build pipeline, no new test harness for this phase

*Existing infrastructure covers all phase requirements except behavioral validation, which is explicitly manual per D-09.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Recovery email HREF in Dev dashboard literally equals new target | AUTH-03 | Supabase dashboard state is not in git; requires operator login | Runbook Dev §2: "Authentication → Email Templates → Reset Password → Source" — visually confirm HREF matches new literal |
| Recovery email HREF in QA dashboard literally equals new target | AUTH-03 | Same | Runbook QA §2 (identical click-path) |
| Recovery email HREF in Prod dashboard literally equals new target | AUTH-03 | Same | Runbook Prod §2 (identical click-path) |
| Clicked real recovery email in Dev lands on `/update-password` in one hop | AUTH-01, AUTH-02, SC-1, SC-2 | Full scanner-proof behavior requires real Supabase-sent email and real browser click | Runbook Dev §3-5 |
| Clicked real recovery email in QA lands on `/update-password` in one hop | AUTH-01, AUTH-02, SC-1, SC-2 | Same | Runbook QA §3-5 |
| Clicked real recovery email in Prod lands on `/update-password` in one hop | AUTH-01, AUTH-02, SC-1, SC-2 | Same | Runbook Prod §3-5 |
| Invalid/expired recovery link shows user-readable error (no 500, no blank) in each env | AUTH-05, SC-4 | Requires real browser and real `/auth/verify-email` client render | Runbook §6 per env — hand-craft URL with missing `token_hash` |
| Invite-acceptance flow still works in each env after template change | AUTH-04, SC-5 | Untouched code path but exercised end-to-end as regression guard | Runbook §7 per env |
| Magic-link sign-in still works in each env (if enabled) | AUTH-04, SC-5 | Same | Runbook §8 per env |
| Email-confirmation flow still works in each env | AUTH-04, SC-5 | Same | Runbook §9 per env |

**Why all behavioral verification is manual:** D-09 explicitly rejects automated tests for this phase. The rationale: the single code surface being added (a GET route handler calling an admin API) has a verbatim in-repo reference (`/join/accept/route.ts`) that has shipped to production; the template update is a content change with no logic; and the cross-boundary component (Supabase dashboard) is inherently not automatable without a separate CI job that is out-of-scope per REQUIREMENTS.md.

---

## Per-Environment Smoke Matrix

Each environment (Dev / QA / Prod) runs the same 9-step checklist after its respective template update. The runbook file (`docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md`) duplicates this matrix for each env.

```
[  ] 1. Confirm route deployed: navigate to {env-domain}/auth/reset-password-accept
       — expect a 302 redirect to /auth/verify-email (no token_hash), showing the
       "Invalid verification link. No token provided." Alert. (Proves route exists
       and pre-flight error handling works.)

[  ] 2. Supabase dashboard: Authentication → Email Templates → Reset Password
       — confirm the HREF in Source exactly matches the new literal:
         {{ .SiteURL }}/auth/reset-password-accept?token_hash={{ .TokenHash }}&type=recovery&email={{ .Email }}
       Save. Reopen template. Confirm save persisted.

[  ] 3. Trigger a recovery email from the app's Forgot Password flow for a test account.
       Inspect the received email. Confirm the CTA HREF contains:
         - /auth/reset-password-accept (path)
         - token_hash=<present>
         - type=recovery
         - email=<the test account's email>

[  ] 4. Click the recovery link. Confirm browser URL transitions through:
       /auth/reset-password-accept (brief) → /auth/verify-email (brief spinner) → /update-password
       No intermediate confirmation screen. No red Alert.

[  ] 5. Enter a new password, submit. Confirm sign-in succeeds with the new password.

[  ] 6. [AUTH-05] Hand-craft {env-domain}/auth/reset-password-accept?type=recovery
       (no token_hash, no email). Confirm: redirect to /auth/verify-email with red
       destructive Alert "Invalid verification link. No token provided."
       No 500, no blank page.

[  ] 7. [AUTH-04 regression - invite] In the team-account UI, invite a new user.
       Receive the email, click Accept. Confirm invite accept flow completes end-to-end.

[  ] 8. [AUTH-04 regression - magic-link] If magic-link is enabled, request one,
       click link, confirm sign-in completes.

[  ] 9. [AUTH-04 regression - email confirmation] Sign up a net-new user, click the
       confirmation email, confirm landing on a signed-in state.
```

**Phase completion gate:** 27 total checkboxes (9 × 3 envs) must all be ✅ before phase closes.

---

## Validation Sign-Off

- [ ] All tasks have automated verify commands OR Wave 0 runbook dependency
- [ ] Sampling continuity: lint/typecheck/build runs on every commit
- [ ] Wave 0 runbook skeleton covers all 27 per-env manual checks
- [ ] No watch-mode flags in CI
- [ ] Feedback latency < 60s for automated gate
- [ ] `nyquist_compliant: true` set in frontmatter after Wave 0 runbook is populated

**Approval:** pending
