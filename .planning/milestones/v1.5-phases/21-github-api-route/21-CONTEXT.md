# Phase 21: GitHub API Route - Context

**Gathered:** 2026-03-26
**Status:** Ready for planning

<domain>
## Phase Boundary

Server-side integration that receives feedback form submissions (from Phase 20's UI) and creates GitHub Issues in the project repository. Includes structured issue body, label mapping, error handling, and environment-based configuration. No database tables — GitHub is the sole destination.

</domain>

<decisions>
## Implementation Decisions

### API Architecture
- **D-01:** Keep the existing `submitFeedbackAction` server action in `apps/web/app/home/_lib/server/feedback-actions.ts` — enhance the stub, do not create a new API route
- **D-02:** Use `enhanceAction` pattern with `auth: true` and `schema: SubmitFeedbackSchema`

### Issue Body Format
- **D-03:** Structured sections with markdown tables for metadata
- **D-04:** Sections in order: `## Description` (user text), `## Environment` (table: environment, page URL, account slug, account type), `## Reporter` (table: name, email)
- **D-05:** Footer: `---` followed by `_Submitted via UAT Feedback Button_`
- **D-06:** Issue title = feedback form title field (verbatim)

### Error Handling
- **D-07:** On GitHub API failure: log error server-side with structured logger, return `{ success: false }` to client
- **D-08:** No automatic retry — user can resubmit manually
- **D-09:** No database fallback — GitHub is sole destination
- **D-10:** Client uses `toast.promise` pattern for loading/success/error states

### Label Strategy
- **D-11:** Environment labels: `env:qa`, `env:development` — mapped from `environment` field
- **D-12:** Type labels: `bug`, `enhancement`, `question` — mapped from `type` field
- **D-13:** Priority labels: `priority:high`, `priority:medium`, `priority:low` — mapped from `priority` field
- **D-14:** Source label: `uat-feedback` — fixed on all issues to distinguish from manual issues

### Authentication & Config
- **D-15:** GitHub PAT stored as server-side env var `GITHUB_TOKEN` in `.env.local`
- **D-16:** Repository owner/name also stored as env vars (`GITHUB_REPO_OWNER`, `GITHUB_REPO_NAME`)

### Claude's Discretion
- Octokit vs raw fetch for GitHub API calls
- Exact logger context shape
- Whether to validate that labels exist in the repo before creating issues

</decisions>

<specifics>
## Specific Ideas

- Issue body should use the structured sections preview format that was selected during discussion (## Description, ## Environment table, ## Reporter table, footer)
- All four label dimensions (environment, type, priority, source) applied to every issue
- The `uat-feedback` source label makes it easy to filter all automated feedback in GitHub Issues

</specifics>

<canonical_refs>
## Canonical References

No external specs — requirements are fully captured in ROADMAP.md phase 21 section (GHUB-01 through GHUB-04) and decisions above.

### Existing implementation (Phase 20 output)
- `apps/web/app/home/_lib/server/feedback-actions.ts` — Current stub server action to enhance
- `apps/web/app/home/_lib/schemas/feedback.schema.ts` — `FeedbackFormSchema` and `SubmitFeedbackSchema` with all fields
- `apps/web/app/home/_components/feedback-button.tsx` — Client component already wired to `submitFeedbackAction`

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `FeedbackFormSchema` / `SubmitFeedbackSchema` in `apps/web/app/home/_lib/schemas/feedback.schema.ts` — already defines all fields with Zod validation
- `submitFeedbackAction` stub in `apps/web/app/home/_lib/server/feedback-actions.ts` — wired to feedback button, just needs GitHub integration
- `enhanceAction` from `@kit/next/actions` — standard Makerkit server action wrapper with auth + schema validation
- `getLogger` from `@kit/shared/logger` — structured logging for error handling

### Established Patterns
- Server actions use `enhanceAction` with auth + Zod schema (see CLAUDE.md examples)
- Error handling: try/catch with structured logger, return success/error object
- Environment variables: server-only secrets in `.env.local`, never exposed to client

### Integration Points
- `feedback-button.tsx` calls `submitFeedbackAction` — no client changes needed
- Client already uses `toast.promise` for loading/success/error states
- `SubmitFeedbackSchema` already captures all fields needed for the GitHub issue body

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 21-github-api-route*
*Context gathered: 2026-03-26*
