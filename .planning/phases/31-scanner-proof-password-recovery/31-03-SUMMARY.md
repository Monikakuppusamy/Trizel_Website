---
phase: "31-scanner-proof-password-recovery"
plan: "03"
subsystem: "auth-docs"
tags:
  - docs
  - runbook
  - deployment
  - password-recovery
  - auth
dependency_graph:
  requires:
    - "31-01-PLAN.md (route implementation — runbook references it)"
    - "31-02-PLAN.md (local template update — runbook references it)"
  provides:
    - "docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md — operational runbook for all 3 env template updates"
    - "AUTH-03: Dev/QA/Prod operator procedure documented"
    - "AUTH-04: Regression guard checklist embedded per env"
    - "AUTH-05: Expired-token error smoke procedure per env"
  affects:
    - "Phase 31 completion gate — 27/27 checkboxes must be ticked before phase closes"
tech_stack:
  added: []
  patterns:
    - "Runbook-as-validation-artifact pattern (per D-09 manual-only test strategy)"
    - "Per-env duplication with domain substitution for smoke checklists"
    - "Deployment-order rule: code first, verify route, then template update"
key_files:
  created:
    - docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md
  modified: []
decisions:
  - "Runbook IS the behavioral validation artifact per D-09 (manual-only test strategy — no Playwright, no unit tests)"
  - "27-checkbox smoke matrix is the phase completion gate (9 steps x 3 envs)"
  - "Deployment-order rule documented: code deploy first, verify /auth/reset-password-accept returns 302, THEN update dashboard template"
  - "Both literal HREF strings (current and new) included verbatim for byte-exact copy-paste verification"
  - "Known Tradeoff section documents the email-in-URL query string privacy tradeoff (accepted per project precedent)"
metrics:
  duration_minutes: 2
  completed_date: "2026-04-17"
  tasks_completed: 1
  tasks_total: 1
  files_created: 1
  files_modified: 0
---

# Phase 31 Plan 03: Password Recovery Template Update Runbook Summary

**One-liner:** Operational runbook at `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` with 27-checkbox per-environment smoke matrix covering Dev/QA/Prod template update procedure for the scanner-proof password recovery fix.

## What Was Built

Created `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` — a complete operational runbook that serves as:
1. The operator instruction manual for manually updating the Supabase Auth "Reset Password" email template in Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), and Production (`kobqncidlxkzzsukdpzp`) Supabase projects.
2. The phase's behavioral validation artifact per D-09 (manual-only test strategy) — the 27-checkbox smoke matrix inside the runbook IS the phase completion gate.

## Runbook Structure

The file contains these sections in order:

1. Title + scope intro
2. Issue / Root Cause / Solution — orients future operators on WHY this runbook exists
3. Environment Overview table — three rows with Supabase project refs and domains
4. Deployment Order (CRITICAL) — code deploy first, verify route live, THEN template update
5. Template HREF Change — current HREF (literal A) and new HREF (literal B) in copy-pasteable code blocks
6. Supabase Dashboard Click-Path — breadcrumb identical across all 3 projects
7. Per-Environment Smoke Checklist — 3 subsections (Dev / QA / Prod) with 9 steps each (27 checkboxes total)
8. Known Tradeoff: Email in URL Query String — documented privacy tradeoff accepted per project precedent
9. Common Pitfalls — 5 pitfalls from RESEARCH.md
10. Related Documents — references to code changes (Plans 01 and 02) and reference pattern

## Acceptance Criteria Verification Transcript

All 15 acceptance criteria pass:

```
AC 1:  test -f docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md         => PASS
AC 2a: grep -F "fdzlhlgcytfcmgyelgme" [file]                    => PASS (2 matches)
AC 2b: grep -F "quphjipmrzdzfdjmktsb" [file]                    => PASS (2 matches)
AC 2c: grep -F "kobqncidlxkzzsukdpzp" [file]                    => PASS (2 matches)
AC 3a: grep -F "auth/verify-email?token_hash=...&next=..."       => PASS (1 match in code block)
AC 3b: grep -F "auth/reset-password-accept?token_hash=...&email=..." => PASS (4 matches)
AC 4a: grep -E "^### Dev" [file]                                 => PASS
AC 4b: grep -E "^### QA" [file]                                  => PASS
AC 4c: grep -E "^### Production" [file]                          => PASS
AC 5:  grep -cE "^- \[ \]" [file]                                => PASS (27 checkboxes)
AC 6a: grep -Fi "invite" [file]                                  => PASS (3 matches)
AC 6b: grep -Fi "magic-link" [file]                              => PASS (3 matches)
AC 6c: grep -Fi "email confirmation" [file]                      => PASS (3 matches)
AC 7:  grep -cF "[AUTH-04 regression" [file]                     => PASS (9 matches)
AC 8:  grep -cF "[AUTH-05]" [file]                               => PASS (3 matches)
AC 9a: grep -Fi "Deployment Order" [file]                        => PASS
AC 9b: grep -Fi "route is live" [file]                           => PASS (3 matches)
AC 10a: grep -F "Authentication" [file]                          => PASS
AC 10b: grep -F "Email Templates" [file]                         => PASS
AC 10c: grep -F "Reset Password" [file]                          => PASS
AC 11: grep -Fi "Common Pitfalls" [file]                         => PASS
AC 12a: grep -E "^## Issue" [file]                               => PASS
AC 12b: grep -E "^## Root Cause" [file]                          => PASS
AC 12c: grep -E "^## Solution" [file]                            => PASS
AC 13: grep for emoji patterns                                   => PASS (no emoji found)
AC 14a: grep -Fi "Known Tradeoff" [file]                         => PASS
AC 14b: grep -Fi "query string" [file]                           => PASS
AC 15a: grep -F "apps/web/app/auth/reset-password-accept/route.ts" => PASS
AC 15b: grep -F "apps/web/supabase/templates/reset-password.html"  => PASS
AC 15c: grep -F "apps/web/app/join/accept/route.ts"              => PASS
```

## Commits

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create password recovery template update runbook | b89b3f28 | docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md (created) |

## Deviations from Plan

None — plan executed exactly as written. The runbook content template was provided verbatim in the plan's `<action>` block and was followed precisely.

## Requirements Addressed

- AUTH-03: Dev/QA/Prod template update procedure documented with all three project refs, click-path, and per-env checklists
- AUTH-04: Regression guard for invite/magic-link/email-confirmation flows embedded per env (9 checkboxes across 3 envs)
- AUTH-05: Expired/invalid token error smoke procedure documented per env (3 checkboxes, one per env)

## Phase Completion Gate

The runbook is the phase completion gate per D-09. All 27 checkboxes across Dev/QA/Prod must be ticked before marking Phase 31 complete. The deployment-order rule is enforced: code deploy and route verification must precede the dashboard template update in each environment.

## Known Stubs

None — this is a pure documentation file with no code or stubs.

## Threat Flags

None — this is a pure documentation file. No new network endpoints, auth paths, file access patterns, or schema changes introduced.

## Self-Check: PASSED

- `test -f docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` => PASS (file exists)
- `git log --oneline | grep b89b3f28` => b89b3f28 docs(31-03): create password recovery template update runbook
