---
phase: 21-github-api-route
plan: "01"
subsystem: feedback
tags: [github-api, server-action, server-only, uat-feedback]
dependency_graph:
  requires: [20-01]
  provides: [github-issue-creation]
  affects: [feedback-button]
tech_stack:
  added: []
  patterns: [server-only, native-fetch, enhanceAction, structured-logging]
key_files:
  created:
    - apps/web/app/home/_lib/server/github-issue.service.ts
  modified:
    - apps/web/app/home/_lib/server/feedback-actions.ts
key_decisions:
  - "Used native fetch over Octokit to avoid adding a dependency (discretion as per context)"
  - "Throw on error (not return { success: false }) for toast.promise compatibility"
  - "Validation of all three env vars at call time with a single descriptive error message"
requirements-completed: [GHUB-01, GHUB-02, GHUB-03, GHUB-04]
metrics:
  duration: 81s
  completed: "2026-03-26"
  tasks_completed: 2
  files_changed: 2
---

# Phase 21 Plan 01: GitHub API Route Summary

**One-liner:** Server-side GitHub Issue creation via native fetch with env-based label mapping (uat-feedback + lovisa/nagi + type + priority) and structured markdown body.

## What Was Built

Replaced the Phase 20 stub in `submitFeedbackAction` with real GitHub Issue creation:

1. **`github-issue.service.ts`** — New `GitHubIssueService` class with:
   - `import 'server-only'` guard (GHUB-02: token never in client bundle)
   - Env var validation at call time (`GITHUB_TOKEN`, `GITHUB_REPO_OWNER`, `GITHUB_REPO_NAME`)
   - Label builder: `uat-feedback` + persona (`lovisa`/`nagi`) + env (`env:qa`/`env:development`) + type + `priority:{level}`
   - Structured markdown body: `## Description`, `## Environment` table, `## Reporter` table, footer
   - Native `fetch` to `https://api.github.com/repos/{owner}/{repo}/issues`
   - Returns `{ issueNumber, issueUrl }` on success, throws with status/text on API error

2. **`feedback-actions.ts`** — Enhanced server action:
   - Imports and calls `createGitHubIssueService().createIssue(data)`
   - Logs success with `issueNumber` and `issueUrl` in context
   - Logs error with full structured context, then throws `Error('Failed to submit feedback')` for `toast.promise` error handler
   - Returns `{ success: true }` on success (client shape unchanged from stub)

## Verification Results

- `import 'server-only'` present in service (GHUB-02)
- Labels: `uat-feedback`, `lovisa`/`nagi`, `env:qa`/`env:development`, `data.type`, `priority:${data.priority}` (GHUB-03)
- Body sections: `## Description`, `## Environment`, `## Reporter`, `_Submitted via UAT Feedback Button_` (GHUB-04)
- `createIssue(data)` called from server action (GHUB-01)
- No `GITHUB_TOKEN` or GitHub references in client components
- TypeScript: no errors in modified files (pre-existing vitest config issue in separate config file is unrelated)

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| Task 1 | a071dc9d | feat(21-01): create GitHub Issue service |
| Task 2 | ecfc9146 | feat(21-01): wire GitHub service into submitFeedbackAction |

## Deviations from Plan

**1. [Rule 1 - Implementation note] throw vs return { success: false }**
- Context D-07 in CONTEXT.md says "return `{ success: false }`" but the PLAN.md clarified "throw is the agreed approach — it integrates naturally with toast.promise"
- Followed the PLAN.md clarification: used `throw new Error('Failed to submit feedback')` per D-07 agreed approach
- This is not a deviation but rather following the plan's explicit override of the context document

No other deviations — plan executed exactly as written.

## Known Stubs

None — `submitFeedbackAction` now makes real GitHub API calls. The integration requires `GITHUB_TOKEN`, `GITHUB_REPO_OWNER`, and `GITHUB_REPO_NAME` environment variables to be set for the action to succeed.

## Self-Check: PASSED

- [x] `apps/web/app/home/_lib/server/github-issue.service.ts` — exists
- [x] `apps/web/app/home/_lib/server/feedback-actions.ts` — modified
- [x] Commit a071dc9d — exists
- [x] Commit ecfc9146 — exists
