---
phase: 260406-k8j-fix-lsp-onboarding-skip-for-now-redirect
plan: "01"
subsystem: onboarding
tags: [bug-fix, routing, lsp-onboarding]
key-files:
  modified:
    - apps/web/app/onboarding/lsp/page.tsx
    - apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx
decisions:
  - Compute lspDashboardPath once at component top rather than inline in each handler
metrics:
  completed: 2026-04-06
  tasks: 1
  files: 2
---

# Quick Task 260406-k8j: Fix LSP Onboarding "Skip for now" Redirect

**One-liner:** Routed LSP onboarding "Skip for now" and completion handler to `/home/${accountSlug}` instead of hardcoded `/home`.

## What Was Done

**Task 1: Pass account slug to wizard and route skip + completion to /home/{slug}**

Root cause: Both `router.push('/home')` call sites in `lsp-onboarding-wizard.tsx` (completion handler line 130, Skip button line 294) used the hardcoded `/home` path. Completing the profile "worked" incidentally because downstream redirect logic forwards LSP owners from `/home` to their team slug when `profile_complete=true`. Skipping does not set that flag, so users landed on personal `/home`.

Changes:
1. `apps/web/app/onboarding/lsp/page.tsx` — Added `slug` to the `accounts` select query; passed `accountSlug={userAccount.slug ?? ''}` to both `<LSPOnboardingWizard />` render sites (new-profile branch and existing-profile branch).
2. `apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx` — Added `accountSlug: string` to `LSPOnboardingWizardProps`; destructured it in the component signature; computed `const lspDashboardPath = \`/home/${accountSlug}\`` near component top; replaced both `router.push('/home')` calls with `router.push(lspDashboardPath)`.

## Verification

- `grep router.push('/home') apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx` returns no matches — confirmed.
- Typecheck: no errors in onboarding files. Pre-existing errors in `rate-validation.service.ts` (referencing `account_exchange_rates` table not in generated types) are out of scope.

## Deviations from Plan

None — plan executed exactly as written.

## Commits

| Hash | Message |
|------|---------|
| 8f54dc68 | fix(260406-k8j): route LSP onboarding skip and completion to /home/{accountSlug} |

## Self-Check: PASSED

- `apps/web/app/onboarding/lsp/page.tsx` — modified and committed
- `apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx` — modified and committed
- Commit `8f54dc68` exists in git log
