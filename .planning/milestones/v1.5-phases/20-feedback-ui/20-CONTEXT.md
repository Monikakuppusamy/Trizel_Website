# Phase 20: Feedback UI - Context

**Gathered:** 2026-03-26
**Status:** Ready for planning

<domain>
## Phase Boundary

UAT testers can report issues from any authenticated page via a floating button that opens a modal form. The form captures Title, Type, Priority, and Description from the tester, plus auto-captured session context (name, email, URL, account). Submission calls a server action that will be wired to the GitHub API route in Phase 21. Environment gating ensures the button only exists in development/qa.

</domain>

<decisions>
## Implementation Decisions

### Button Placement & Style
- **D-01:** Floating action button (FAB) fixed to the bottom-right corner of the viewport
- **D-02:** Circular icon-only button (~48px) with MessageSquare or Bug icon, primary color, elevated shadow
- **D-03:** Tooltip on hover showing "Report Issue"
- **D-04:** Fixed position — not draggable. No position state to persist.

### Session Context Capture
- **D-05:** Auto-capture: user name, email, current page URL, and account slug + account type
- **D-06:** On personal account pages, capture user info + URL only (no team slug/type)
- **D-07:** Auto-captured data is hidden — not shown in the modal. Modal shows only Title, Type, Priority, Description
- **D-08:** Button appears on all authenticated pages (/home/ — both personal and team). Single component in a root-level authenticated layout.

### Environment Gating
- **D-09:** Use `NEXT_PUBLIC_SENTRY_ENVIRONMENT` to gate visibility (per FBUI-01/FBUI-02). Show when value is 'development' or 'qa', hide completely (no DOM element) otherwise.

### Claude's Discretion
- Modal form layout: field ordering, dropdown vs radio for Type/Priority, Description field type (plain text vs textarea with markdown) — Claude can decide based on codebase patterns
- Loading/submitting states and form validation UX
- Z-index management for the floating button

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements
- `.planning/REQUIREMENTS.md` — FBUI-01 through FBUI-06 define the acceptance criteria for this phase

### Codebase Patterns
- `packages/ui/src/shadcn/dialog.tsx` — Dialog component to use for the feedback modal
- `packages/ui/src/makerkit/version-updater.tsx` — Example of a floating UI element pattern
- `packages/monitoring/sentry/src/services/sentry-monitoring.service.ts` — Uses NEXT_PUBLIC_SENTRY_ENVIRONMENT
- `apps/web/config/feature-flags.config.ts` — Feature flag pattern if needed for additional gating

### Form Patterns
- `apps/web/app/(marketing)/contact/_components/contact-form.tsx` — Example form with react-hook-form + Zod
- `packages/otp/src/components/verify-otp-form.tsx` — Form with transitions and toast feedback

### Session/Workspace Hooks
- `packages/features/accounts/src/components/user-workspace-context-provider.tsx` — Personal account context
- `packages/features/team-accounts/src/components/team-account-workspace-context-provider.tsx` — Team account context

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `@kit/ui/dialog` — Shadcn Dialog for modal
- `@kit/ui/sonner` (toast) — For success/error feedback after submission
- `@kit/ui/button` — Button components
- `react-hook-form` + `zodResolver` — Established form pattern
- `usePathname` from `next/navigation` — For capturing current page URL

### Established Patterns
- Forms use react-hook-form with Zod schemas and `enhanceAction` server actions
- Toast notifications via `toast.promise()` from `@kit/ui/sonner`
- Feature flags in `config/feature-flags.config.ts` with env var reading
- `'use client'` directive for interactive components

### Integration Points
- Button component should be placed in a shared authenticated layout (covers both personal and team pages)
- Server action will accept form data + session context and forward to Phase 21's API route
- Environment check at component level (client-side) using `NEXT_PUBLIC_SENTRY_ENVIRONMENT`

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 20-feedback-ui*
*Context gathered: 2026-03-26*
