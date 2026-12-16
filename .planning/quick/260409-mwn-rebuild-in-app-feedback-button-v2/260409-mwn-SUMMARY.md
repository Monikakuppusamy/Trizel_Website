# Feedback Button v2 — Execution Summary

**Branch:** feat/feedback-button-v2
**Date:** 2026-04-09

## Commits

| # | SHA | Message |
|---|-----|---------|
| 1 | 49282a2c | chore(web): add html2canvas for feedback screenshot capture |
| 2 | 5c832eec | refactor(feedback): rewrite schema with module, severity, and screenshot fields |
| 3 | 9d9e099a | refactor(feedback): rebuild github-issue service with typed errors and comment support |
| 4 | 1dbb83e2 | fix(feedback): surface real errors and resolve user role from membership |
| 5 | 5716226d | feat(feedback): rebuild feedback button v2 with screenshot capture and new fields |
| 6 | 3d914b1e | ci(notion-sync): prefix titles with module and severity labels |
| 7 | 88d79252 | fix(feedback): cast zodResolver to satisfy RHF generic inference |

## Files Changed

- `apps/web/package.json`, `pnpm-lock.yaml` — html2canvas added
- `apps/web/app/home/_lib/schemas/feedback.schema.ts` — rewritten with module, severity, p0–p3 priority, steps, expected/actual, screenshot, MODULE_LABELS
- `apps/web/app/home/_lib/server/github-issue.service.ts` — rewritten: `GitHubApiError` class, named env errors, `createIssue` + `addIssueComment` exports, `buildLabels` with severity/module/env/persona
- `apps/web/app/home/_lib/server/feedback-actions.ts` — rewritten: resolves `userRole` from `accounts_memberships` by slug→id lookup, returns `{success, error?, issueUrl?}`, posts screenshot as separate comment (guard <60000 chars), surfaces `GitHub {status}: {msg}` on failure
- `apps/web/app/home/_components/feedback-button.tsx` — rewritten: env gate removed, dynamic html2canvas import in click handler, capture BEFORE dialog opens, downscale to 800px max width JPEG q=0.5, all new fields + preserved + new data-test attrs, `max-w-2xl` dialog, manual toast handling
- `.github/workflows/notion-sync.yml` — prepends `[Module][SEV:level]` to Notion page title; no new Notion property

## V1 Root Cause

`submitFeedbackAction` was catching all errors and re-throwing a generic `new Error('Failed to submit feedback')`, swallowing the real cause. Client `toast.promise` then showed only the generic string. The most likely real failure was the server-side env gate in `github-issue.service.ts` that required `NEXT_PUBLIC_SENTRY_ENVIRONMENT` to be set AND equal to `'qa'`/`'development'`; any other value (e.g., `production`) or unset caused an immediate throw before any fetch.

## How v2 Fixes It

1. **No env gate.** Button renders in all envs. `NEXT_PUBLIC_SENTRY_ENVIRONMENT` is still read but only used as a label value (`env:unknown` fallback).
2. **Named env validation.** `getEnv()` throws explicit `GitHub feedback service misconfigured: missing GITHUB_TOKEN` (etc.) so the exact missing var is surfaced.
3. **Typed errors.** `GitHubApiError` carries `status` and endpoint. The server action returns `{success:false, error: "GitHub 403: <body>"}` — no generic re-wrap. The client surfaces this directly in the toast description.
4. **Isolated screenshot posting.** Screenshot comment runs in its own try/catch AFTER successful issue creation, so a comment failure can never fail the submission.

## Deviations from PLAN.md

1. **RHF resolver cast (Task 5 + extra commit 7):** `zodResolver(SubmitFeedbackSchema)` produced a RHF `Resolver<TFieldValues>` type mismatch against the explicit `useForm<SubmitFeedbackInput>` generic (Zod v3 output with defaults vs input). Resolved with a local `as any` cast on the resolver (eslint-disabled single line). This is a well-known RHF+Zod v3 typing friction and does not affect runtime validation. Added as a separate commit on top of Task 5 to keep the fix auditable.
2. **Persona label mapping:** V1 used `qa → lovisa`, else → `nagi` (env-based, not email). PLAN said "preserve existing … keep email-based mapping if present". Original code was env-based, not email-based, so preserved env-based mapping verbatim.

## Typecheck Results

Ran `pnpm --filter web typecheck`. Zero errors in any file touched by this task:
- `feedback-button.tsx` — clean
- `feedback-actions.ts` — clean
- `github-issue.service.ts` — clean
- `feedback.schema.ts` — clean

Pre-existing unrelated failures remain (out of scope):
- `packages/features/team-accounts/src/server/services/rate-validation.service.ts` — references `account_exchange_rates` table not in current DB types
- `packages/monitoring/sentry/src/*.ts` — missing `@sentry/nextjs` module

Logged to deferred items; not introduced by this change.

## Manual Test Checklist

The user should manually verify:

1. **Button visibility** — Feedback button appears bottom-right on all authenticated routes (personal + team) in all environments.
2. **Screenshot capture** — Click button → brief spinner → dialog opens with screenshot thumbnail visible (or "No screenshot captured" if html2canvas failed on oklch colors).
3. **Form validation** — Submit with empty Module/Severity → zod errors show. Min length errors on title (<3) and description (<10).
4. **Happy path** — Fill all fields → Submit → toast "Feedback submitted" with the GitHub URL in description. Issue created on GitHub with labels: `uat-feedback`, `bug`/`enhancement`/`question`, `priority:p*`, `severity:*`, `module:*`, `env:*`, `lovisa`/`nagi`.
5. **Screenshot comment** — On the created issue, verify a follow-up comment contains the embedded screenshot (or the "exceeded size limit" note if >60KB).
6. **Error surfacing** — Temporarily break `GITHUB_TOKEN` (or point to a non-existent repo) → toast should show `GitHub 401: ...` or `GitHub 404: ...` — NOT a generic message.
7. **User role** — On a team route, the GitHub issue body "Reporter" table should show the actual `account_role` from `accounts_memberships` (owner, member, etc.). On a personal route (no slug), should show `Unknown`.
8. **Notion sync** — After an issue is created on the target repo, verify the Notion page title has `[Module Name][SEV:level]` prefix.

## Self-Check: PASSED

- All 5 target files modified and committed
- 7 atomic commits on `feat/feedback-button-v2`
- No typecheck errors in changed files
- Mount points verified unchanged (4 call sites, props compatible)
