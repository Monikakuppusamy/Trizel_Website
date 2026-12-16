# Phase 31: Scanner-Proof Password Recovery - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-16
**Phase:** 31-scanner-proof-password-recovery
**Areas discussed:** Error UX on invalid token, Redirect target after minting, Template update procedure, Test strategy

---

## Area Selection

| Option | Description | Selected |
|--------|-------------|----------|
| Error UX on invalid token | Where the new route redirects on missing token_hash / generateLink failure | ✓ |
| Redirect target after minting | Target URL after a fresh token is minted; `next` param handling | ✓ |
| Template update procedure | How the 3-dashboard manual update is tracked; whether to update local template | ✓ |
| Test strategy | Automated vs manual verification; runbook format | ✓ |

**User's choice:** All four areas.
**Notes:** Spec is unusually tight (mirror `/join/accept` verbatim, route path fixed, `/auth/verify-email/page.tsx` explicitly out of scope). Gray areas are limited to user-facing behavior at the edges.

---

## Error UX on Invalid Token

### Q1: Missing token_hash / generateLink failure — user lands where?

| Option | Description | Selected |
|--------|-------------|----------|
| `/auth/password-reset?error=...` | Back to the request-a-reset page with error banner | |
| `/auth/verify-email?error=...` | Reuse verify-email's existing error UI | ✓ |
| `/auth/sign-in?error=...` | Send user to sign-in with error | |

**User's choice:** `/auth/verify-email?error=...`
**Notes:** Prefers single error surface. Concentrates all recovery-related failure states in one place.

### Q2: Same surface for new-route errors AND genuine-expired-token errors?

| Option | Description | Selected |
|--------|-------------|----------|
| Same surface | Both land on `/auth/verify-email` | ✓ |
| Different surfaces | New-route errors → password-reset; verify-email handles its own | |

**User's choice:** Same surface.
**Notes:** Single error path for the whole recovery flow.

### Q3: How to emit errors at `/auth/verify-email` without editing the page?

| Option | Description | Selected |
|--------|-------------|----------|
| Redirect WITHOUT token_hash — reuse existing "No token provided" handler | Zero page edits; existing error path kicks in | ✓ |
| Redirect with sentinel invalid token that triggers "expired" | Triggers existing "expired" Alert via verifyOtp failure; slightly dishonest messaging | |
| Break scope — add `?error=` read to verify-email/page.tsx | Most honest messaging; violates "no changes" rule | |

**User's choice:** Redirect without token_hash.
**Notes:** Resolves the tension — spec's "no changes to verify-email" stays intact because the existing page already handles the empty-token branch.

---

## Redirect Target After Minting

### Q1: Shape of the redirect URL

| Option | Description | Selected |
|--------|-------------|----------|
| `/auth/verify-email?token_hash=<fresh>&type=recovery&next=/update-password` | Exactly what the current template produces, with a fresh token | ✓ |
| `/auth/confirm?token_hash=<fresh>&type=recovery&next=/update-password` | Mirror `/join/accept` path choice | |
| Same as A but omit `next` | Let verify-email fall back to `/home` | |

**User's choice:** Option A.
**Notes:** `/auth/verify-email` is scanner-safe because it does client-side verification (JS required). `/auth/confirm` would re-expose the fresh token to scanner pre-fetch. One-hop lands user on `/update-password` satisfying SC-1.

### Q2: `next` param — read from request or hard-code?

| Option | Description | Selected |
|--------|-------------|----------|
| Hard-code `next=/update-password` in the route | Deterministic, scanner-safe, no open-redirect surface | ✓ |
| Pass `next` through from the incoming request | Flexible; needs validation for open-redirect safety | |

**User's choice:** Hard-code.
**Notes:** No current use case for a different destination; avoids an unnecessary open-redirect surface.

---

## Template Update Procedure

### Q1: How to track the 3-dashboard manual update?

| Option | Description | Selected |
|--------|-------------|----------|
| `/docs` runbook + phase deliverable checklist | Writable, searchable, re-usable | ✓ |
| Phase deliverable checklist only | No separate docs file | |
| Commit message + inline route comment only | Leanest; invisible after commit scrolls away | |

**User's choice:** Runbook + checklist.
**Notes:** Builds `docs/PASSWORD_RECOVERY_TEMPLATE_UPDATE.md` as the durable source of truth. Phase plan mirrors the per-env checkboxes so progress is visible in planning artifacts.

### Q2: Update the local `supabase/templates/reset-password.html` too?

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, update it | Local dev exercises the new route automatically | ✓ |
| No, leave local alone | Only cloud dashboards get updated | |

**User's choice:** Yes.
**Notes:** Avoids drift between local and cloud. Local testers hit the same code path in Inbucket.

---

## Test Strategy

### Q1: Automation posture

| Option | Description | Selected |
|--------|-------------|----------|
| Playwright E2E + manual per-env smoke | Simulated double-fetch + regression guard for other auth flows | |
| Manual per-env smoke only | Ship, click real recovery emails in Dev/QA/Prod | ✓ |
| Unit test on route handler + manual per-env smoke | Mocked admin.generateLink test | |

**User's choice:** Manual per-env smoke only.
**Notes:** Narrowly-scoped bug fix; cost of E2E not justified for the current blast radius.

### Q2: Smoke test format

| Option | Description | Selected |
|--------|-------------|----------|
| Written checklist in /docs runbook | Per-env step list, living document | ✓ |
| Single-line instruction in phase plan | Concise; relies on tester's judgment | |

**User's choice:** Written checklist in runbook.
**Notes:** Same document as the template-update runbook — one place to look for the whole operational flow.

---

## Claude's Discretion

- Logging shape inside the new route (match `/join/accept/route.ts` conventions).
- Variable names, context object shape, error message text in logs.
- Exact HTML markup of the runbook file (as long as per-env checklists are explicit).
- Whether to log a distinct INFO line when a scanner vs real-user request is inferred (we can't actually distinguish them).

## Deferred Ideas

- Automate Supabase template deployment (out of scope in REQUIREMENTS.md).
- Rate-limit `admin.generateLink` calls (out of scope).
- Invite / magic-link / email-confirmation scanner-safety audit (not reported as affected).
- Add `?error=` query-param rendering to `/auth/verify-email/page.tsx` (breaks scope rule).
- Playwright E2E simulating scanner pre-fetch (deferred to a future auth-coverage phase).

## Reviewed Todos (not folded)

- **Rate comparison module UX overhaul** — rate-cards UI, not auth.
- **Extract UOM display formatter into shared util** — rate-cards UI, not auth.
