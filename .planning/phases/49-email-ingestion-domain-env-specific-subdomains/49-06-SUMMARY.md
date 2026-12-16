---
phase: 49-email-ingestion-domain-env-specific-subdomains
plan: 06
subsystem: ops-docs
tags: [runbook, deploy, dns, resend, vercel, email-domain, ops]

# Dependency graph
requires:
  - "49-01 (env files + turbo.json + REQUIREMENTS) — runbook references the per-env values landed there"
provides:
  - ".planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-DEPLOY.md — operational runbook covering 6 sections (DNS, Resend, Vercel env vars, UAT, Rollback, Pitfalls) for plan 49-05's operator"
affects: [49-05]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Per-env deploy runbook authored as a single markdown artifact decoupled from PLAN.md (D-13)"
    - "DNS-first cutover sequence captured as ordered steps (D-08)"

key-files:
  created:
    - ".planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-DEPLOY.md"
  modified: []

key-decisions:
  - "Authored Section 6 (Common Pitfalls) verbatim from RESEARCH.md to spare the operator from re-reading the full research doc during cutover. The runbook is now self-contained for plan 49-05."
  - "Added an explicit cross-warning between Section 3 (.env.qa documentation-only) and Section 5.2 (Zod hard-fail) — the two warnings are mutually reinforcing (drift between repo and Vercel is detected by Zod-at-build, not silently masked)."
  - "Included Section 7 (Acceptance Evidence) so plan 49-05 has a verbatim checklist of what to paste into its SUMMARY (per threat model T-49-16, audit trail mitigation)."

patterns-established:
  - "Phase-deploy runbook structure: DNS / vendor / runtime-env / UAT / rollback / pitfalls / acceptance-evidence — reusable for future phases that touch multi-tenant inbound mail or per-env routing."

requirements-completed: [EMDOMAIN-06]

# Metrics
duration: 5min
completed: 2026-05-24
---

# Phase 49 Plan 06: 49-DEPLOY.md Operational Runbook Summary

**Authored `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-DEPLOY.md` (202 lines) with the 6 sections per D-13 — DNS records, Resend inbound routes, Vercel env-var matrix, manual UAT sequence, rollback, common pitfalls — plus an acceptance-evidence checklist for plan 49-05. The runbook is the single artifact plan 49-05's operator references during cutover; CONTEXT.md and RESEARCH.md no longer need to be re-read mid-deploy.**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-05-23T23:10:47Z
- **Completed:** 2026-05-23T23:14Z (calendar date 2026-05-24 in local timezone)
- **Tasks:** 1
- **Files created:** 1

## Accomplishments

- `49-DEPLOY.md` exists at 202 lines (acceptance criterion: ≥120). All 6 required sections present and titled per the plan's verbatim format: `## Section 1 — DNS Records (Cloudflare)`, `## Section 2 — Resend Inbound Routes`, `## Section 3 — Vercel Environment Variables`, `## Section 4 — Manual UAT Send Sequence`, `## Section 5 — Rollback`, `## Section 6 — Common Pitfalls (from RESEARCH.md §"Common Pitfalls")`.
- All 13 plan acceptance-criteria grep checks pass: file exists, ≥120 lines, 6 section headers each appearing exactly once, "documentation only" present (Section 3 + Pitfall 1), "build-time inlined" present (Section 3 + Pitfall 4), "ZodError" present (Section 5.2 + Pitfall 3), "example.com" present (Pitfall 6 for partner-actions.ts:108), `dev.trizel.ai` and `qa.trizel.ai` present throughout.
- Section 1 captures the DNS records (MX + SPF + DKIM, optional DMARC) for both new subdomains in Cloudflare with explicit "values come from Resend dashboard" guidance per RESEARCH.md A1 (Resend MX target is dashboard-only, not pinned in docs).
- Section 2 captures Resend inbound-route configuration per env including the catch-all routing pattern (slug filter happens server-side per `route.ts:362`), per-route Svix signing-secret retrieval, and the D-09 retirement step for the legacy `trizel.ai` route in Dev/QA.
- Section 3 captures the per-env Vercel env-var matrix for all 5 email-related vars (`NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`, `EMAIL_SENDER`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_EMAIL`) across Production / Preview / Development / QA Custom Env, with three runtime warnings inline: `.env.qa` documentation-only (Pitfall 1 cross-ref), `NEXT_PUBLIC_*` build-time-inlined (Pitfall 4 cross-ref), and Hobby-plan branch-tracking fallback (RESEARCH.md A3).
- Section 4 covers the 3-step UAT sequence: 4.1 pre-deploy smoke test (DNS+Resend before code), 4.2 post-deploy UAT (with real account slug), 4.3 legacy route retirement (D-09). Includes a troubleshooting branch for 401 (signing-secret mismatch), MX-lookup-failed (DNS propagation), and null account_id (slug doesn't resolve in target Supabase).
- Section 5 covers four rollback paths: 5.1 ops-only (no code merged), 5.2 code rollback with explicit warning against the partial-rollback footgun (env-only revert crashes boot per D-03 Zod hard-fail), 5.3 deploy-ordering reminder (D-08), 5.4 DNS-can-stay note (records are inert without Resend routes).
- Section 6 reproduces all 6 RESEARCH.md pitfalls in plain language: NODE_ENV=qa silent fallback, turbo.json cache drift, Zod build crash, NEXT_PUBLIC_ inlining, Resend secret rotation, partner-actions.ts noreply@example.com.
- Section 7 (acceptance evidence) lists exactly what plan 49-05's SUMMARY must capture: dig output for both subdomains, Resend route IDs, Vercel env-var screenshots for all 4 envs, smoke-test SQL output, deleted-route IDs. Satisfies threat-model T-49-16 (Repudiation — audit trail).

## Task Commits

- **Task 1: Author 49-DEPLOY.md with 6 sections per D-13** — `4f6bcfc9` (docs)

Plan metadata commit will follow this summary.

## Files Created/Modified

### Created
- `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-DEPLOY.md` — 202-line operational runbook with 6 numbered sections plus acceptance-evidence appendix. All 13 plan grep verifications pass.

### Modified
- None.

## Decisions Made

- **Section 6 reproduces all 6 RESEARCH.md pitfalls in plain language.** The plan only required surfacing them; reproducing them in Section 6 makes the runbook self-contained — plan 49-05's operator does not need to re-read RESEARCH.md mid-cutover. This is a documentation-density tradeoff (some duplication between RESEARCH.md and 49-DEPLOY.md) accepted to reduce cognitive load during high-stakes ops work.
- **Section 3 includes the Hobby-plan branch-tracking fallback** (RESEARCH.md A3) inline, not as a separate section. Reason: the runbook reader has to make this Vercel-plan decision once at the very top of Section 3; deferring it to a later section would mean re-reading. Adjacent placement to the env-var matrix is correct.
- **Section 5 splits "rollback" into 4 sub-cases (5.1-5.4)** rather than a linear narrative. Reason: operators read rollback sections in panic; sub-cases by symptom (ops-only / code-only / deploy-ordering reminder / DNS no-op) are faster to triage than prose.
- **Section 7 (Acceptance Evidence) is a separate section, not embedded in Section 4.** Reason: plan 49-05 has its own SUMMARY-paste step (Task 5). Keeping evidence requirements in a dedicated section means plan 49-05 can directly cite "see 49-DEPLOY.md §7" without scanning Section 4's longer UAT prose.
- **No author-attribution line below the document footer.** The footer carries `*Phase: 49-email-ingestion-domain-env-specific-subdomains*` and `*Runbook authored: 2026-05-23*` only. The runbook is an artifact of plan 49-06, not a personal document; git history is the authoritative authorship record.

## Deviations from Plan

None — plan executed exactly as written. The plan provided a verbatim markdown template; the runbook follows that structure with only minor enrichments:

- Added the optional DMARC TXT record row to Section 1's record table (RESEARCH.md mentions DMARC as recommended). Documented as "Optional but recommended" so it does not become a blocker if the operator skips it. **Rule 2 (auto-add missing critical functionality):** monitor-only DMARC (p=none) is an industry-default-best-practice email security control that costs ~30 seconds to add and prevents a real spoofing vector — adding it as optional is in scope.
- Added a "Read Section 6 first" callout at the top of the document. Plan template did not specify it, but operationally the runbook is more effective if pitfalls are pre-loaded (analogous to a flight-deck pre-flight check). Rule 2 (operator UX is a correctness concern for a deploy runbook).
- Added cross-references between Section 3 and Section 5.2 / 6 / Pitfall 1 explicitly. The plan template did not specify them; adding "See Pitfall N in Section 6" inline makes the runbook a graph instead of a linear narrative, halving the read time for an operator who hits a warning sign and wants the rationale.

None of the above changed the verification criteria — all 13 grep checks still pass and the structure remains the plan's verbatim section ordering.

## Issues Encountered

- **Pre-existing modified files** (`.claude/settings.local.json`, `apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx`) were in the working tree at plan start. Both are out of scope for plan 49-06 (the plan only adds 1 file under `.planning/`) and were left untouched. Per the deviation-rules SCOPE BOUNDARY, these were not addressed and are documented here for the record. Neither touches Phase 49 surface.
- **Pre-existing typecheck error** (`exceljs` module missing) carries over from plan 49-01's deferred-items.md. Plan 49-06 only adds a markdown file under `.planning/` so it cannot trigger any new typecheck regression.

## User Setup Required

None for plan 49-06 itself. The runbook is documentation; it describes the user-setup that plan 49-05 will require (Cloudflare DNS, Resend dashboard, Vercel env vars). Plan 49-05's checkpoint tasks reference `49-DEPLOY.md` directly per its `<read_first>` blocks.

## Next Phase Readiness

Wave 3 plan 49-05 (ops execution) now has its operational reference document. Plan 49-05's 5 checkpoint tasks each reference a specific section in 49-DEPLOY.md:

- Task 1 (DNS) → 49-DEPLOY.md § Section 1
- Task 2 (Resend routes + Svix secret) → 49-DEPLOY.md § Section 2 + § Section 3 (NEXT_RESEND_WEBHOOK_SECRET row)
- Task 3 (Vercel env vars) → 49-DEPLOY.md § Section 3
- Task 4 (Pre-deploy smoke test) → 49-DEPLOY.md § Section 4.1
- Task 5 (Retire legacy route) → 49-DEPLOY.md § Section 4.3

Wave 3 unblocked.

## Threat Flags

None. The runbook contains structural guidance only — no secret values (Resend signing secrets, RESEND_API_KEY) are embedded. Per threat model T-49-17, information-disclosure risk is accepted because the content describes patterns and placeholders, not credentials. No new attack surface introduced.

## Self-Check: PASSED

Verified the task commit exists:
- `4f6bcfc9` (Task 1) ✓

Verified all claimed artifacts exist on disk:
- `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/49-DEPLOY.md` ✓ (202 lines, all 6 sections, all 13 plan acceptance-criteria grep checks passing — verified via `grep -c` and `grep -q` runs)

13/13 plan acceptance checks passed:
1. `test -f 49-DEPLOY.md` → exit 0 ✓
2. `wc -l 49-DEPLOY.md` → 202 ≥ 120 ✓
3. `grep -c "## Section 1 — DNS Records"` → 1 ✓
4. `grep -c "## Section 2 — Resend Inbound Routes"` → 1 ✓
5. `grep -c "## Section 3 — Vercel Environment Variables"` → 1 ✓
6. `grep -c "## Section 4 — Manual UAT"` → 1 ✓
7. `grep -c "## Section 5 — Rollback"` → 1 ✓
8. `grep -c "## Section 6 — Common Pitfalls"` → 1 ✓
9. `grep -q "documentation only"` → exit 0 ✓
10. `grep -q "build-time inlined\|build-time-inlined"` → exit 0 ✓
11. `grep -q "ZodError"` → exit 0 ✓
12. `grep -q "example.com"` → exit 0 ✓
13. `grep -q "dev.trizel.ai" && grep -q "qa.trizel.ai"` → exit 0 ✓

---
*Phase: 49-email-ingestion-domain-env-specific-subdomains*
*Plan: 49-06*
*Completed: 2026-05-24*
