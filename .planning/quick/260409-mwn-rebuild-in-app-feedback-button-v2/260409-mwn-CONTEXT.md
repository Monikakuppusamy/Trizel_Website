# Quick Task 260409-mwn: Rebuild in-app feedback button v2 — Context

**Gathered:** 2026-04-09
**Status:** Ready for planning
**Branch:** feat/feedback-button-v2

## Task Boundary

Full rebuild (not patch) of the in-app feedback button. Replace existing files:
- `apps/web/app/home/_components/feedback-button.tsx`
- `apps/web/app/home/_lib/schemas/feedback.schema.ts`
- `apps/web/app/home/_lib/server/feedback-actions.ts`
- `apps/web/app/home/_lib/server/github-issue.service.ts`
- `.github/workflows/notion-sync.yml` (update label mapping)

Mount points to verify/update:
- `apps/web/app/home/[account]/layout.tsx` (~L146, ~L199)
- `apps/web/app/home/(user)/layout.tsx` (~L61, ~L89)

V1 is broken: submission throws "Failed to save the issue" — diagnose during rebuild.

## Implementation Decisions

### Environment gate
- REMOVED. Button renders in all environments (dev/qa/prod).

### Screenshot capture
- Research correction: `html2canvas` is NOT a direct dep. Executor must add it: `pnpm --filter web add html2canvas`.
- Capture on button click, before dialog opens. Dynamic import (client-only, avoid SSR).
- **Size handling:** downscale canvas to max 800px wide, export as JPEG @ quality 0.5, then base64-encode. GitHub comment body limit is 65536 chars. If encoded length > 60000, drop the screenshot and post a comment note `_[screenshot exceeded size limit, omitted]_` instead.
- Attach via `POST /repos/{owner}/{repo}/issues/{number}/comments` with markdown `![screenshot](data:image/jpeg;base64,...)`.
- Preview thumbnail shown in dialog (max-h 200px, object-contain).
- Graceful degradation: capture failure → log warning, continue without screenshot. Never block submission.

### Form fields
Existing: Title, Type (bug/enhancement/question), Priority, Description
New:
- **Module/Area** (select, required): Rate Cards | Shipments | Purchase Orders | Invoice Validation | Charge Templates | LSP Management | Onboarding | Other
- **Severity** (select, required): Critical | High | Medium | Low
- **Steps to Reproduce** (textarea, ≤2000, optional)
- **Expected vs Actual** (textarea, ≤2000, optional)

### Auto-captured fields
- `pageUrl`: `window.location.href`
- Submitter name + email from auth session
- `accountSlug` + `accountType` from props
- `environment`: `NEXT_PUBLIC_SENTRY_ENVIRONMENT`
- `timestamp`: ISO string
- **userRole: sourced from `accounts_memberships.account_role` for the current account.** Falls back to `'Unknown'` if no membership row.

### GitHub Issue body
Structured markdown template (Summary / Details table / Steps / Expected vs Actual / Reporter table) — verbatim from spec.

### GitHub labels
Keep: `uat-feedback`, type (`bug`/`enhancement`/`question`), `priority:{p}`, `env:{env}`, persona (`lovisa`/`nagi`).
Add: `severity:{s}`, `module:{slug}` (slugified, e.g. `module:rate-cards`).

### Notion sync (.github/workflows/notion-sync.yml)
- Module label → prepend `[Module Name]` to Notion page title.
- Severity label → try mapping to a `Severity` select property in the Notion DB; if the property does not exist, prepend `[SEV:critical]` to title alongside the module prefix.
- Keep all other existing label→property mappings.

### Test IDs
Preserve: `feedback-button`, `feedback-title-input`, `feedback-type-select`, `feedback-priority-select`, `feedback-description-input`, `feedback-submit-button`.
Add: `feedback-module-select`, `feedback-severity-select`, `feedback-steps-input`, `feedback-expected-actual-input`.

### Error handling
- No silent failures. Server action returns `{ success, error, issueUrl? }`.
- `github-issue.service.ts` throws typed errors with HTTP status on GitHub API failure; server action surfaces them to a toast including status code.
- Root cause of V1 "Failed to save the issue": investigate during executor — likely missing env vars check, wrong fetch URL, or octokit misuse. Add explicit env var validation at top of service with clear errors.
- Client validates required fields via zod before submission.

### Styling
- `max-w-2xl` dialog, Shadcn form components, Tailwind semantic classes.
- Grouped visually: (Title + Module + Type + Severity + Priority) | (Description) | (Steps) | (Expected vs Actual) | (Screenshot preview).

## Claude's Discretion
- Exact layout/grouping within dialog
- Slugification helper for module labels
- Octokit vs native fetch for GitHub API (prefer lightweight native fetch given existing service already uses it, unless @octokit/rest is already a dep)
- Zod schema split (client vs server) — keep single schema file

## Out of Scope
- New env vars
- Supabase storage bucket for screenshots
- Notion DB schema changes (sync tolerates missing Severity property)
- Tests beyond smoke-level typecheck/lint
