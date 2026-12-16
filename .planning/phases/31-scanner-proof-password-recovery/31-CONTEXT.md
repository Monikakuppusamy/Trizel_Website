# Phase 31: Scanner-Proof Password Recovery - Context

**Gathered:** 2026-04-16
**Status:** Ready for planning

<domain>
## Phase Boundary

Deliver a new server route `/auth/reset-password-accept` that mirrors the `/join/accept` pattern verbatim: receives `token_hash` + `type=recovery` from the email link, calls `admin.generateLink({ type: 'recovery' })` to mint a fresh recovery token, and redirects to `/auth/verify-email` with that fresh token. Update the local and Dev/QA/Prod password-recovery email templates to point at the new route. Do not modify `/auth/verify-email/page.tsx`, `/auth/confirm/route.ts`, `/join/accept/route.ts`, or any other auth flow.

</domain>

<decisions>
## Implementation Decisions

### Error UX
- **D-01:** When `token_hash` is missing from the inbound request or `admin.generateLink` fails, the route redirects to `/auth/verify-email` WITHOUT a `token_hash`. The existing client-side verify-email page already handles this: `if (!tokenHash) setErrorMessage('Invalid verification link. No token provided.')`. Zero changes to `/auth/verify-email/page.tsx` — scope stays clean per spec.
- **D-02:** Both failure modes surface through the same component — the existing `/auth/verify-email` error Alert. Pre-flight failures in the new route (no token, generateLink fails) and post-flight failures (genuine token-expired during `verifyOtp`) both land in the same UI. Single error surface, consistent messaging.
- **D-03:** No `?error=` query param handling is added. The existing "Invalid verification link" / "expired link" messaging is generic enough to cover both causes.

### Redirect Target
- **D-04:** Redirect URL after successful mint: `/auth/verify-email?token_hash=<fresh>&type=recovery&next=/update-password` — identical shape to what the current Supabase template produces, just with a freshly-minted token. The existing verify-email page's `useEffect` will call `verifyOtp({type:'recovery'})` then `router.replace('/update-password')`.
- **D-05:** Target is `/auth/verify-email` (NOT `/auth/confirm` like `/join/accept` uses). `/auth/verify-email` exists specifically because it does client-side verification — scanners can't execute JS and therefore can't re-consume the fresh token. Using `/auth/confirm` would re-introduce the pre-fetch vulnerability for the freshly minted token.
- **D-06:** `next=/update-password` is HARD-CODED in the route. The route does not read `next` from the inbound request. Recovery always ends at `/update-password`; making `next` user-controllable would open an open-redirect surface with no current use case.

### Template Update Procedure
- **D-07:** Post-deploy manual step is tracked via `/docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` runbook (source of truth) AND a per-env checklist in the phase plan deliverables. Runbook includes: exact current HREF, exact new HREF, click-path to locate the template in Supabase Auth dashboard, verification steps. Re-usable for any future similar change.
- **D-08:** Local `apps/web/supabase/templates/reset-password.html` is updated in the same PR to point at `/auth/reset-password-accept`. Keeps local dev aligned with Dev/QA/Prod so devs exercising recovery locally hit the new route via Inbucket.

### Test Strategy
- **D-09:** No automated test (no Playwright, no unit test on route handler). Manual per-env smoke test only — verified by clicking a real recovery email in Dev, QA, and Prod after the respective template update.
- **D-10:** The `/docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` runbook includes a per-env smoke checklist: (1) trigger recovery email from UI, (2) confirm link in email points to `/auth/reset-password-accept`, (3) click link, (4) confirm landing on `/update-password`, (5) set new password, (6) confirm sign-in with new password works.
- **D-11:** AUTH-04 regression check (invite / magic link / email confirmation flows unchanged) is exercised as part of the same runbook — a dedicated section with one manual smoke per flow per env. These flows touch no modified files so the risk is low, but the check guards against accidental regressions from template work.

### Claude's Discretion
- Logging shape inside the new route (warn/info/error structure) — match `/join/accept/route.ts` conventions.
- Variable names, context object shape, error message text in logs.
- Exact HTML markup of the runbook file (as long as per-env checklists are explicit).
- Whether to log a distinct INFO line when a scanner vs real-user request is inferred (we can't actually distinguish them, so this is cosmetic).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Spec & Requirements
- `.planning/GSD_PasswordRecoveryTokenFix.md` — root spec: problem, fix approach, blast radius, out-of-scope list, post-deploy manual step
- `.planning/REQUIREMENTS.md` — AUTH-01 through AUTH-05 with per-requirement acceptance criteria and phase mapping
- `.planning/ROADMAP.md` §"Phase 31" — 5 success criteria (SC-1 through SC-5)

### Pattern Reference (must mirror verbatim)
- `apps/web/app/join/accept/route.ts` — exact pattern to mirror for the new route. Uses `getSupabaseServerAdminClient()`, calls `adminClient.auth.admin.generateLink()`, extracts token from `generateLinkResponse.data.properties?.action_link`, redirects via `NextResponse.redirect()`. Follows `getLogger()` warn/info/error structure.

### Files Touched by Scope
- `apps/web/app/auth/reset-password-accept/route.ts` — NEW FILE to create
- `apps/web/supabase/templates/reset-password.html` — update HREF from `/auth/verify-email?...` to `/auth/reset-password-accept?...`
- `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` — NEW runbook to create

### Files Explicitly NOT Touched (scope guard)
- `apps/web/app/auth/verify-email/page.tsx` — spec: "explicitly no changes"
- `apps/web/app/auth/confirm/route.ts` — unchanged
- `apps/web/app/join/accept/route.ts` — reference only
- Invite / magic link / email confirmation flow code paths — untouched per AUTH-04

### Supabase Projects (post-deploy)
- Dev: `fdzlhlgcytfcmgyelgme`
- QA: `quphjipmrzdzfdjmktsb`
- Prod: `kobqncidlxkzzsukdpzp`

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `getSupabaseServerAdminClient()` from `@kit/supabase/server-admin-client` — already used by `/join/accept/route.ts`; gives access to `auth.admin.generateLink()`.
- `getLogger()` from `@kit/shared/logger` — structured logging with context object; conventional across server routes.
- `NextResponse.redirect()` — standard Next.js 15 redirect primitive; used by `/join/accept` and `/auth/confirm`.
- `process.env.NEXT_PUBLIC_SITE_URL` — already read by `/join/accept` for building redirect URLs.

### Established Patterns
- **Server route shape** (from `/join/accept/route.ts`): `export async function GET(request: NextRequest)` → parse query params → admin operation → build redirect URL → `return NextResponse.redirect(url)`. Error branches redirect to a user-visible page with no trace.
- **Admin link generation**: `adminClient.auth.admin.generateLink({ email, type })` returns `{ data: { properties: { action_link } } }`; the fresh token is extracted via `new URL(action_link).searchParams.get('token')`.
- **Logging context**: every log line carries a `ctx = { name: 'route.name', ...relevantFields }` object; `.info`, `.warn`, `.error` used appropriately.
- **Email template placeholders** (from `supabase/templates/*.html`): `{{ .SiteURL }}`, `{{ .TokenHash }}`, `{{ .RedirectTo }}` — Go template syntax; these are already used in `reset-password.html` and `invite-user.html`.
- **Scanner-safety idiom**: client-side verification at `/auth/verify-email/page.tsx` specifically exists to defeat pre-fetch (scanners don't run JS). Server-side verification at `/auth/confirm/route.ts` is NOT scanner-safe for single-use tokens — hence the new route must redirect to `/auth/verify-email`, not `/auth/confirm`.

### Integration Points
- Supabase Auth dashboard email template (cloud, 3 projects) — the ONLY cross-boundary integration point; manual step per environment.
- No database schema changes.
- No middleware changes.
- No config file changes (feature flags, paths config, navigation configs all untouched).
- No new dependencies.

### Key Constraints from Existing Code
- The admin API shape for user existence lookup (`schema('auth').from('users')`) used in `determineEmailLinkType()` inside `/join/accept` is NOT needed here — password recovery always targets an existing auth user by definition, so we can skip that branch entirely.
- `generateLink({ type: 'recovery' })` expects an `email` input. The new route must derive the email associated with the incoming `token_hash`. Research step should confirm whether Supabase exposes the email on a pre-consumption lookup of `token_hash`, or whether the template needs to pass `{{ .Email }}` alongside `{{ .TokenHash }}`.

</code_context>

<specifics>
## Specific Ideas

- **Runbook tone:** operational, numbered steps, per-env sections. Include old HREF + new HREF as literal strings so copy-paste verification is possible.
- **Fresh token `next=/update-password`:** user lands directly on the password-entry screen — one hop, zero extra clicks (SC-1).
- **Scanner behavior assumption:** scanners pre-fetch the link but don't follow multi-hop redirects beyond the first. Since the new route's first redirect hands a fresh token to `/auth/verify-email`, and `/auth/verify-email` only runs its verifyOtp in a client `useEffect` (JS required), the scanner's second hop is a no-op. The real user's browser then executes the verify on click.

</specifics>

<deferred>
## Deferred Ideas

- **Automate Supabase template deployment** — listed as Out of Scope in REQUIREMENTS.md. If this class of template update recurs, revisit automation (Supabase Management API or CI job). Not this phase.
- **Rate-limit `admin.generateLink` calls** — listed as Out of Scope in REQUIREMENTS.md. Supabase handles at provider level; only revisit if abuse is observed.
- **Invite / magic-link / email-confirmation scanner-safety audit** — those flows already route through `/join/accept` (invite) or aren't reported as affected (magic link, email confirmation). Out of scope.
- **Add a distinct `?error=` rendering path to `/auth/verify-email/page.tsx`** — would produce more honest error messages but violates spec's explicit "no changes to verify-email" rule. Noted for a future auth-UX polish phase.
- **Playwright E2E for the new route** — declined in favor of manual smoke only. If we add E2E auth coverage later, include the scanner-prefetch-simulation (double-GET same `token_hash`) test.

### Reviewed Todos (not folded)
- **Rate comparison module UX overhaul** (`2026-04-13-rate-comparison-ux-overhaul.md`) — matched on generic keywords (fix, page, dashboard) but belongs to the rate-cards surface, not auth. Deferred.
- **Extract UOM display formatter into shared util** (`2026-04-11-extract-uom-display-formatter-into-shared-util.md`) — UI/rate-card concern. Not auth-related. Deferred.

</deferred>

---

*Phase: 31-scanner-proof-password-recovery*
*Context gathered: 2026-04-16*
