---
phase: 20-feedback-ui
plan: "01"
subsystem: feedback-ui
tags: [feedback, uat, floating-button, modal, server-action, environment-gating]
dependency_graph:
  requires: []
  provides: [feedback-schema, feedback-server-action, feedback-button-component]
  affects: [apps/web/app/home/(user)/layout.tsx, apps/web/app/home/[account]/layout.tsx]
tech_stack:
  added: []
  patterns: [enhanceAction, zodResolver, useForm, toast.promise, fixed-position-floating-button, environment-gating]
key_files:
  created:
    - apps/web/app/home/_lib/schemas/feedback.schema.ts
    - apps/web/app/home/_lib/server/feedback-actions.ts
    - apps/web/app/home/_components/feedback-button.tsx
  modified:
    - apps/web/app/home/(user)/layout.tsx
    - apps/web/app/home/[account]/layout.tsx
decisions:
  - "Environment gating via NEXT_PUBLIC_SENTRY_ENVIRONMENT: component returns null in production, renders only in development/qa"
  - "Props-based user/account data instead of workspace hooks to avoid context-specificity constraint"
  - "Inner component pattern (FeedbackButton + FeedbackButtonInner) to allow hooks after env check"
  - "useForm with as const defaultValues to resolve zodResolver TypeScript inference issue with .default() schema fields"
requirements-completed: [FBUI-01, FBUI-02, FBUI-03, FBUI-04, FBUI-05, FBUI-06]
metrics:
  duration_minutes: 4
  tasks_completed: 2
  tasks_total: 2
  files_created: 3
  files_modified: 2
  completed_date: "2026-03-26"
---

# Phase 20 Plan 01: UAT Feedback Button — UI Implementation Summary

Floating "Report Issue" button with modal form, session context auto-capture, and server action stub for UAT testers. Visible in development/qa only, hidden in production via environment variable gating.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create feedback schema and server action stub | 56799087 | feedback.schema.ts, feedback-actions.ts |
| 2 | Create floating feedback button and integrate into layouts | ef2fc64f | feedback-button.tsx, (user)/layout.tsx, [account]/layout.tsx |

## What Was Built

**Feedback Schema** (`apps/web/app/home/_lib/schemas/feedback.schema.ts`):
- `FeedbackFormSchema`: client-side fields — title (min 1, max 200), type (bug/enhancement/question, default bug), priority (high/medium/low, default medium), description (min 1, max 5000)
- `SubmitFeedbackSchema`: extends form schema with pageUrl, userName, userEmail, accountSlug (optional), accountType (optional), environment (development/qa)
- Exported types: `FeedbackFormData` and `SubmitFeedbackData` using `z.output<>`

**Server Action** (`apps/web/app/home/_lib/server/feedback-actions.ts`):
- `submitFeedbackAction` with `auth: true` and `schema: SubmitFeedbackSchema`
- Logs feedback details via structured logger
- Returns `{ success: true }` — stub for Phase 21 GitHub Issue creation

**Floating Feedback Button** (`apps/web/app/home/_components/feedback-button.tsx`):
- Environment check at component entry: `NEXT_PUBLIC_SENTRY_ENVIRONMENT === 'development' || 'qa'` — returns null otherwise
- Two-component pattern: `FeedbackButton` (env gate) + `FeedbackButtonInner` (hooks + UI)
- Fixed circular button `fixed bottom-6 right-6 z-50 h-12 w-12 rounded-full` with `MessageSquarePlus` icon
- Tooltip showing "Report Issue"
- Modal dialog with `react-hook-form` + `zodResolver(FeedbackFormSchema)`
- Four form fields: Title (Input), Type (Select), Priority (Select), Description (Textarea)
- Auto-captures `window.location.href`, userName, userEmail from props
- `toast.promise` for loading/success/error feedback
- All `data-test` attributes present for E2E testability

**Layout Integration**:
- `(user)/layout.tsx`: FeedbackButton added to both `SidebarLayout` and `HeaderLayout` inside `UserWorkspaceContextProvider`
- `[account]/layout.tsx`: FeedbackButton added to both `SidebarLayoutWrapper` and `HeaderLayoutWrapper` with `accountSlug` and `accountType` props

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed zodResolver TypeScript inference issue with .default() schema fields**
- **Found during:** Task 2
- **Issue:** Using `useForm<FeedbackFormData>` with `zodResolver(FeedbackFormSchema)` caused TypeScript errors because zod's `.default()` modifier creates a mismatch between input type (optional fields) and output type (required with defaults)
- **Fix:** Removed explicit generic on `useForm`, used `as const` on default values so TypeScript infers correctly; used `z.output<>` for FeedbackFormData type; typed onSubmit parameter explicitly
- **Files modified:** feedback-button.tsx, feedback.schema.ts
- **Commit:** ef2fc64f

## Known Stubs

| File | Stub | Reason |
|------|------|--------|
| apps/web/app/home/_lib/server/feedback-actions.ts | Returns `{ success: true }` without real API call | Phase 21 will add GitHub Issue creation via GitHub API |

This is an intentional stub. The feedback button UI is complete and functional. Phase 21 will replace the stub body with a GitHub API call to create issues.

## Self-Check: PASSED

- [x] `apps/web/app/home/_lib/schemas/feedback.schema.ts` exists with correct exports
- [x] `apps/web/app/home/_lib/server/feedback-actions.ts` exists with `submitFeedbackAction`
- [x] `apps/web/app/home/_components/feedback-button.tsx` exists with `FeedbackButton`
- [x] Commits 56799087 and ef2fc64f exist in git log
- [x] TypeScript compiles without errors in new files (`npx tsc --noEmit` shows 0 errors for feedback files)
- [x] Both layouts import and render FeedbackButton with correct props
