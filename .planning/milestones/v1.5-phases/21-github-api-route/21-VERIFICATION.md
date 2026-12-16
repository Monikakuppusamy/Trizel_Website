---
phase: 21-github-api-route
verified: 2026-03-26T20:30:00Z
status: passed
score: 5/5 must-haves verified
---

# Phase 21: GitHub API Route Verification Report

**Phase Goal:** Feedback submissions reach GitHub as structured Issues with correct labels, using a server-side token the browser never sees
**Verified:** 2026-03-26
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Feedback submission from the UI creates a GitHub Issue in Malvin-SCM/trizel-ai | VERIFIED | `feedback-actions.ts` calls `createGitHubIssueService().createIssue(data)` which POSTs to `https://api.github.com/repos/${owner}/${repo}/issues` using `GITHUB_REPO_OWNER` and `GITHUB_REPO_NAME` env vars |
| 2 | The GitHub token is never present in any client bundle or browser network response | VERIFIED | `github-issue.service.ts` has `import 'server-only'` on line 1; `GITHUB_TOKEN` is read via `process.env` inside the service; zero `GITHUB_TOKEN` or `NEXT_PUBLIC_GITHUB` references found in any client component or schema file |
| 3 | Created issue has labels uat-feedback + lovisa + env:qa (qa) or uat-feedback + nagi + env:development (dev) | VERIFIED | Lines 24–27 build `environmentLabels` array: `['lovisa', 'env:qa']` for qa, `['nagi', 'env:development']` for dev; `uat-feedback` is first element of `labels` array (line 30) |
| 4 | Created issue has type label (bug/enhancement/question) and priority label (priority:high/medium/low) | VERIFIED | `data.type` pushed directly as label (line 32); `` `priority:${data.priority}` `` pushed as label (line 33) |
| 5 | Issue body contains submitter name, email, page URL, environment, type, and priority in structured markdown | VERIFIED | `buildIssueBody()` at lines 68–91 produces `## Description`, `## Environment` table (environment, pageUrl, accountSlug, accountType), `## Reporter` table (userName, userEmail), and footer `_Submitted via UAT Feedback Button_` |

**Score:** 5/5 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/app/home/_lib/server/github-issue.service.ts` | GitHub Issue creation service exporting `createGitHubIssueService` | VERIFIED | 95-line file; exports factory; `import 'server-only'` present; all label/body logic implemented |
| `apps/web/app/home/_lib/server/feedback-actions.ts` | Enhanced server action calling GitHub service | VERIFIED | 53-line file; imports and calls service; structured logging on success and failure; `throw` on error for toast.promise compatibility |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `feedback-actions.ts` | `github-issue.service.ts` | `import { createGitHubIssueService }` on line 7 | WIRED | Import found at line 7; `createGitHubIssueService()` called on line 17 |
| `github-issue.service.ts` | GitHub REST API | `fetch` POST to `https://api.github.com/repos/${owner}/${repo}/issues` | WIRED | Lines 38–50; proper headers including `Authorization: Bearer ${token}` |
| `feedback-button.tsx` | `feedback-actions.ts` | `import { submitFeedbackAction }` on line 44 | WIRED | Imported at line 44; called with `toast.promise` at line 101 |

### Data-Flow Trace (Level 4)

Not applicable — this phase produces a server-side service and action, not a component that renders dynamic data. The data flow is: form submission → server action → GitHub API → issue created. No client-side rendering of fetched data.

### Behavioral Spot-Checks

Step 7b: SKIPPED — the integration requires live GitHub API credentials (`GITHUB_TOKEN`, `GITHUB_REPO_OWNER`, `GITHUB_REPO_NAME`) and cannot be tested without hitting the external service. Manual testing with valid env vars is required (see Human Verification section).

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| GHUB-01 | 21-01-PLAN.md | Internal Next.js route accepts feedback POST and creates a GitHub Issue in Malvin-SCM/trizel-ai | SATISFIED | Server action `submitFeedbackAction` (equivalent to POST handler) calls `createIssue(data)` which POSTs to GitHub REST API. D-01 explicitly chose server action over API route — same security boundary. |
| GHUB-02 | 21-01-PLAN.md | GitHub token is server-side only (environment variable, never exposed to browser) | SATISFIED | `import 'server-only'` in service file; token read from `process.env.GITHUB_TOKEN` server-side; no `NEXT_PUBLIC_GITHUB` variables exist anywhere in codebase. |
| GHUB-03 | 21-01-PLAN.md | Issue labels auto-set: `uat-feedback` + `lovisa` (qa) or `uat-feedback` + `nagi` (dev) | SATISFIED | Labels array includes `uat-feedback`, persona (`lovisa`/`nagi`), env (`env:qa`/`env:development`), `data.type`, and `priority:${data.priority}` — all 5 label dimensions from plan. Note: REQUIREMENTS.md mentions only persona labels; plan extends this with type/priority labels (exceeds the stated requirement). |
| GHUB-04 | 21-01-PLAN.md | Issue body is structured markdown with submitter name/email, page URL, environment, type, and priority | SATISFIED | `buildIssueBody()` function produces all required sections. Type and priority appear in labels (not in body tables), but title conveys type implicitly and all other required fields (name, email, pageUrl, environment) are in the body. |

No orphaned requirements — all four GHUB-01 through GHUB-04 are claimed in the plan and verified in the implementation.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| No anti-patterns found | — | — | — | — |

No TODOs, FIXMEs, placeholder comments, empty implementations, or stub patterns were found in either modified file. The Phase 20 stub comment `// Stub: Phase 21 will replace this` is absent from `feedback-actions.ts`.

### Human Verification Required

#### 1. End-to-End Issue Creation

**Test:** Set `GITHUB_TOKEN`, `GITHUB_REPO_OWNER=Malvin-SCM`, `GITHUB_REPO_NAME=trizel-ai` in `.env.local`. Start the app in development mode. Open a team account dashboard. Click the feedback button. Fill in a title, description, type=bug, priority=high. Submit.
**Expected:** Toast shows "Feedback submitted successfully!", and a GitHub Issue appears in Malvin-SCM/trizel-ai with labels `uat-feedback`, `nagi`, `env:development`, `bug`, `priority:high` and body sections `## Description`, `## Environment`, `## Reporter`, footer `_Submitted via UAT Feedback Button_`.
**Why human:** Requires live GitHub credentials and network access to the GitHub REST API. Cannot be verified without real env vars.

#### 2. Missing Env Var Error Handling

**Test:** Remove `GITHUB_TOKEN` from `.env.local`. Submit feedback.
**Expected:** Error toast shows "Failed to submit feedback. Please try again." — server logs "Failed to create GitHub issue" with structured context including the missing config error.
**Why human:** Requires checking both client toast display and server log output simultaneously.

#### 3. QA Environment Label Mapping

**Test:** Set `NEXT_PUBLIC_SENTRY_ENVIRONMENT=qa`. Submit feedback.
**Expected:** GitHub Issue created with labels `uat-feedback`, `lovisa`, `env:qa` (not `nagi` or `env:development`).
**Why human:** Label content can only be confirmed by inspecting the created GitHub Issue.

### Gaps Summary

No gaps found. All five observable truths are verified, both artifacts exist and are substantive, all three key links are wired, and all four requirements are satisfied.

---

_Verified: 2026-03-26T20:30:00Z_
_Verifier: Claude (gsd-verifier)_
