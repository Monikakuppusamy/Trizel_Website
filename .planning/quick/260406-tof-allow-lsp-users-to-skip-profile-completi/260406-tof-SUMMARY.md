---
phase: 260406-tof-allow-lsp-users-to-skip-profile-completi
plan: "01"
subsystem: lsp-onboarding
tags: [cookie, guard, skip, onboarding, lsp]
key-files:
  modified:
    - apps/web/app/home/[account]/_lib/server/check-lsp-profile.ts
    - apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx
decisions:
  - Client-settable cookie (no httpOnly) so browser can write it without a server action
  - 24-hour max-age matches the plan requirement for eventual re-prompting
  - Cookie name lsp-onboarding-skipped kept in sync between guard and wizard
metrics:
  duration: ~5 min
  completed: 2026-04-06
  tasks: 2
  files: 2
---

# Phase 260406-tof Plan 01: Allow LSP Users to Skip Profile Completion

**One-liner:** 24-hour skip cookie gates the LSP onboarding redirect, letting users defer profile completion without a redirect loop.

## What Was Done

### Task 1 — Honor skip cookie in `checkLSPProfileComplete`

`apps/web/app/home/[account]/_lib/server/check-lsp-profile.ts`

- Added `import { cookies } from 'next/headers'`
- After confirming profile is incomplete, reads `lsp-onboarding-skipped` cookie via `await cookies()`
- If cookie value is `'1'`, returns `true` (no redirect) — user deferred onboarding
- Otherwise falls through to existing `redirect('/onboarding/lsp')` behavior

### Task 2 — Set skip cookie from "Skip for now" button

`apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx`

- Replaced bare `router.push(lspDashboardPath)` onClick with handler that first sets `document.cookie = 'lsp-onboarding-skipped=1; path=/; max-age=86400; samesite=lax'`
- Then proceeds with existing `router.push(lspDashboardPath)`

## Verification

- `pnpm --filter web typecheck` — no errors in modified files (pre-existing unrelated errors in codebase)
- `pnpm --filter web lint` — no errors; only pre-existing warnings in wizard (unused imports, any types)

## Commits

| Hash | Message |
|------|---------|
| 2658f05a | feat(260406-tof-01): allow LSP users to skip profile completion via cookie |

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- `check-lsp-profile.ts` modified and committed
- `lsp-onboarding-wizard.tsx` modified and committed
- Commit `2658f05a` exists in git log
- No errors in our files from typecheck or lint
