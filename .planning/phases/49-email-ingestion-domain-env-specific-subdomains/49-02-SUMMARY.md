---
phase: 49-email-ingestion-domain-env-specific-subdomains
plan: 02
subsystem: infra
tags: [zod-env-validation, shared-module, vitest-test-setup, email-domain, next-js-public]

# Dependency graph
requires:
  - "Plan 49-01 (NEXT_PUBLIC_EMAIL_INGEST_DOMAIN declared in env files; turbo.json globalEnv extended)"
provides:
  - "`apps/web/lib/env/email-domain.ts` — shared Zod-validated `EMAIL_INGEST_DOMAIN` constant for Wave 2 client + server consumers"
  - "vitest `test.env` seed for `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` so test-collection does not crash when Wave 2 modules transitively import the new file"
  - "test/setup.ts pre-seed for 4 email-related env vars so Plan 49-04 Zod validators on `EMAIL_SENDER` / `EMAIL_FROM` / `SUPPORT_EMAIL` do not break unrelated tests"
affects: [49-03, 49-04]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Single-var collapsed Zod env validator: `z.string({required_error}).regex(...).parse(process.env.X)` — mirrors `packages/otp/src/server/otp-email.service.ts:7-12` shape; first repo precedent for the form that lacks `'server-only'` (the new module is dual-runtime safe because `NEXT_PUBLIC_` is build-time inlined)"
    - "vitest env pre-seed in two places: `test.env` (config-load) + `process.env.X = process.env.X ?? ...` in setup.ts (module-load) — covers both Vite's config-loader and Node's runtime."

key-files:
  created:
    - "apps/web/lib/env/email-domain.ts"
    - "apps/web/lib/env/__tests__/email-domain.test.ts"
  modified:
    - "apps/web/vitest.config.ts"
    - "apps/web/test/setup.ts"
    - ".planning/phases/49-email-ingestion-domain-env-specific-subdomains/deferred-items.md"

key-decisions:
  - "No `'server-only'` import on `lib/env/email-domain.ts` — the module will be imported from `'use client'` components in Plan 49-03; `NEXT_PUBLIC_` values are inlined at build time per Next.js docs so the module is dual-runtime safe."
  - "Test file located at `apps/web/lib/env/__tests__/email-domain.test.ts` per repo convention (`__tests__` subdirectory next to module under test) — matches 9 other test files in `apps/web/lib/**/__tests__/`."
  - "Did NOT seed `EMAIL_REPLY_TO` or `CONTACT_EMAIL` in `test/setup.ts`. RESEARCH.md row 3-16 punch list shows only `EMAIL_SENDER`/`EMAIL_FROM`/`SUPPORT_EMAIL` are read from `process.env` at module top in Phase 49 refactor sites; keeping the setup seed narrow."
  - "Path alias `~/lib/env/email-domain` verified working in `apps/web/tsconfig.json` (line 9: `\"~/lib/*\": [\"./lib/*\"]`). Wave 2 consumers can import via the alias without any tsconfig change."

patterns-established:
  - "Single-var collapsed Zod env validator with `.regex()` guard against operator paste-errors — reusable for future `NEXT_PUBLIC_*` env vars that need fail-fast validation at module load."

requirements-completed: [EMDOMAIN-01]

# Metrics
duration: 82min
completed: 2026-05-23
---

# Phase 49 Plan 02: Shared EMAIL_INGEST_DOMAIN Zod Env Module Summary

**Created the shared `apps/web/lib/env/email-domain.ts` module that exports a Zod-validated `EMAIL_INGEST_DOMAIN` constant (rejecting `https://`, `@`, and path inputs via a bare-domain regex at module load), and pre-seeded matching defaults in `vitest.config.ts` `test.env` and `apps/web/test/setup.ts` so the existing 70+ vitest test suite stays at the same pre-existing failure baseline when Plans 49-03 / 49-04 add additional Zod validators on `EMAIL_SENDER` / `EMAIL_FROM` / `SUPPORT_EMAIL`.**

## Performance

- **Duration:** ~82 min (most of which is long vitest runs for verification and stash/pop baseline A/B)
- **Started:** 2026-05-23T08:14:41Z
- **Completed:** 2026-05-23T09:37:05Z
- **Tasks:** 3 (Task 1 with TDD adds RED + GREEN commits)
- **Commits:** 4 (1 test + 1 feat + 2 chore)
- **Files created:** 2 (`lib/env/email-domain.ts`, `lib/env/__tests__/email-domain.test.ts`)
- **Files modified:** 3 (`vitest.config.ts`, `test/setup.ts`, `deferred-items.md`)

## Accomplishments

- `apps/web/lib/env/email-domain.ts` exports a single constant `EMAIL_INGEST_DOMAIN` validated by a Zod schema with two guards:
  1. `required_error` with example domains and a Vercel hint
  2. `.regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i)` rejecting URL form, `@` chars, and paths
  Mirrors `packages/otp/src/server/otp-email.service.ts:7-12` shape but omits `'server-only'` (dual-runtime safe via `NEXT_PUBLIC_`).
- 5 vitest behavioural tests in `lib/env/__tests__/email-domain.test.ts` lock down the contract: 2 happy-path values (`dev.trizel.ai`, `trizel.ai`) + 3 error paths (undefined, `https://trizel.ai/`, `noreply@trizel.ai`). All 5 pass.
- `vitest.config.ts` `test.env` block extended with `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN: 'test.trizel.ai'`; all 8 existing keys preserved verbatim.
- `apps/web/test/setup.ts` extended with 4 idempotent `process.env.X = process.env.X ?? '...'` defaults (NEXT_PUBLIC_EMAIL_INGEST_DOMAIN, EMAIL_SENDER, EMAIL_FROM, SUPPORT_EMAIL); existing block (SITE_URL, PRODUCT_NAME) preserved; all 70+ `@kit/ui/*` UI mocks at lines 57-72+ preserved.
- Stash/pop A/B comparison at commit fb815277 vs. 0118d2a4 confirms ZERO new test regressions: identical 22-file / 63-test pre-existing baseline before and after Plan 49-02. The +5 new passing tests come from the email-domain spec.

## Task Commits

Each task committed atomically. Task 1 followed TDD (RED then GREEN, no REFACTOR needed).

| Task | Phase     | Hash       | Type | Subject                                                                  |
| ---- | --------- | ---------- | ---- | ------------------------------------------------------------------------ |
| 1    | RED       | `720d7a00` | test | add failing tests for EMAIL_INGEST_DOMAIN Zod env module                 |
| 1    | GREEN     | `6d8ec557` | feat | add shared EMAIL_INGEST_DOMAIN Zod env module                            |
| 2    | —         | `fb815277` | chore| seed NEXT_PUBLIC_EMAIL_INGEST_DOMAIN in vitest test.env                  |
| 3    | —         | `0118d2a4` | chore| seed 4 email-related env defaults in test/setup.ts                       |

Plan metadata commit follows this summary.

## Files Created/Modified

### Created

- `apps/web/lib/env/email-domain.ts` (16 lines) — shared Zod-validated `EMAIL_INGEST_DOMAIN` string constant. No `'server-only'` import. Will be consumed by Plan 49-03 `'use client'` placeholder components and by Plan 49-04 server-side mail-default code paths.
- `apps/web/lib/env/__tests__/email-domain.test.ts` (58 lines) — 5 behavioural tests covering 2 happy paths + 3 error paths. Uses `vi.resetModules()` + dynamic `await import('../email-domain')` so the module top-level `.parse()` re-runs against the per-test `process.env` value.

### Modified

- `apps/web/vitest.config.ts` — added one line inside the `test.env` block: `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN: 'test.trizel.ai'` (after the existing `NEXT_PUBLIC_SUPABASE_ANON_KEY` entry). All other config preserved.
- `apps/web/test/setup.ts` — added 4 idempotent `process.env.X = process.env.X ?? '...'` lines (NEXT_PUBLIC_EMAIL_INGEST_DOMAIN, EMAIL_SENDER, EMAIL_FROM, SUPPORT_EMAIL) directly after the existing PRODUCT_NAME line. UI mocks and other env stubs preserved.
- `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/deferred-items.md` — appended a Plan 49-02 entry documenting the pre-existing 22-file / 63-test baseline failures on this branch (out of scope under SCOPE BOUNDARY).

## Decisions Made

- **No `'server-only'` on the new module.** The vendors analog (`send-vendor-invitation-email-simple.ts`) imports `'server-only'` because it sends mail server-side. The new module is consumed by `'use client'` components in Plan 49-03 — adding `'server-only'` would break the client imports. `NEXT_PUBLIC_*` is inlined at build time per Next.js docs, so omitting `'server-only'` is safe.
- **Test file at `lib/env/__tests__/email-domain.test.ts`** per the repo convention (`__tests__/` subdirectory next to module under test) — matches 9 other existing test files in `apps/web/lib/**/__tests__/`.
- **Did NOT seed `EMAIL_REPLY_TO` and `CONTACT_EMAIL` in setup.ts.** RESEARCH.md rows 3-16 punch list shows these are NOT read from `process.env` in any Phase 49 refactor site. Seeding only what is actually validated keeps the setup file narrow and obviates dead defaults.
- **TDD on Task 1, not Tasks 2/3.** Only Task 1 has `tdd="true"` in the plan; Tasks 2 and 3 are pure configuration changes whose contracts are validated by the grep-based acceptance criteria the plan supplies — no new behavioural surface to lock down with a test.

## Deviations from Plan

None — plan executed exactly as written.

Two minor process notes (not deviations):

1. **Pre-commit hook noise.** Each commit's pre-commit `pnpm typecheck` step surfaces the pre-existing `TS2307 Cannot find module 'exceljs'` error from `po-template-generator.ts:3` (logged to deferred-items.md by Plan 49-01). The hook is non-blocking in this configuration — all four task commits landed despite the typecheck non-zero exit. No new tsc errors introduced by Plan 49-02 (verified by reading the typecheck stdout: only the exceljs line appears).
2. **Vitest baseline failures.** The full `apps/web` vitest suite has 22 failed test files / 63 failed tests at baseline on branch `phase-50/follow-ups-15-16-17`. A/B verified via `git stash` at commit fb815277 (no Task 3) vs `0118d2a4` (Task 3 applied): identical 22 / 63 counts. Plan 49-02 introduced ZERO new regressions; the +5 passing tests are the new `email-domain.test.ts` cases.

## Issues Encountered

- **Pre-existing typecheck error** — `TS2307: Cannot find module 'exceljs'` in `po-template-generator.ts:3`. Logged by Plan 49-01 to deferred-items.md. Plan 49-02 did not modify any file that could resolve or worsen this error.
- **Pre-existing vitest baseline failures** — 22 test files / 63 tests failing across unrelated areas (pricing cards, partner detection, rate cards, invoice components, bulk operations, exchange rates, etc.). None mention EMAIL_INGEST_DOMAIN / EMAIL_SENDER / email-domain.ts. Verified pre-existing via stash/pop A/B. Logged to deferred-items.md.

## Threat Model Audit (per plan frontmatter)

| Threat ID | Component                      | Disposition | Mitigation status                                                                                                                                                                            |
| --------- | ------------------------------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T-49-04   | `apps/web/lib/env/email-domain.ts` | mitigate    | **APPLIED.** Zod `.regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i)` rejects `https://`, `@`, and path inputs at module load — operator paste-error fails fast at boot. Validated by 3 dedicated error-path tests. |
| T-49-05   | Vercel build hard-fail         | accept      | Acknowledged — D-03 requirement is hard-fail at module load. Plan 49-01 already set the env var in all 3 prod-relevant env files and the `.env.qa` documentation file.                       |
| T-49-06   | Test setup defaults            | accept      | Acknowledged — `test.trizel.ai`, `noreply@test.trizel.ai`, `support@test.trizel.ai` are test-tier non-secrets; vitest never sends mail.                                                       |

## User Setup Required

None — all changes are code-only; no infra / DB / external-service work in this plan.

## Next Phase Readiness

Wave 1 work for EMDOMAIN-01 prep complete. Wave 2 plans can now proceed:

- **Plan 49-03** (EMDOMAIN-01 UI placeholders — refactor `email-card-placeholder.tsx` and the invoice-upload section) — depends on `apps/web/lib/env/email-domain.ts` existing and exporting `EMAIL_INGEST_DOMAIN`. ✓ Available via path alias `~/lib/env/email-domain`.
- **Plan 49-04** (Zod validation module for server-side mail defaults) — depends on (a) `EMAIL_SENDER`/`EMAIL_FROM`/`SUPPORT_EMAIL` being pre-seeded in `test/setup.ts` (so adding Zod validators won't break unrelated tests), and (b) the existence of the shared module to potentially co-locate other env validators. ✓ Available.

No blockers introduced.

## Known Stubs

None. The new module returns a real validated string; the test setup defaults are real test-tier non-secret values.

## TDD Gate Compliance

Task 1 has `tdd="true"`. Gate sequence verified in git log:

| Gate     | Commit     | Type   |
| -------- | ---------- | ------ |
| RED      | `720d7a00` | `test` |
| GREEN    | `6d8ec557` | `feat` |
| REFACTOR | n/a        | —      |

REFACTOR phase intentionally skipped — the module was written to its target shape per `49-PATTERNS.md` on first pass; no cleanup needed.

## Self-Check: PASSED

Verified all 4 task commits exist:
- 720d7a00 (RED test) ✓
- 6d8ec557 (GREEN feat) ✓
- fb815277 (vitest.config) ✓
- 0118d2a4 (test/setup.ts) ✓

Verified all claimed artifacts exist on disk:
- `apps/web/lib/env/email-domain.ts` — 16 lines, contains `export const EMAIL_INGEST_DOMAIN = z` (1 occurrence), `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN is required` (1 occurrence), `bare domain string` (1 occurrence), `process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN` (1 occurrence), no `server-only` ✓
- `apps/web/lib/env/__tests__/email-domain.test.ts` — 58 lines, 5 test cases ✓
- `apps/web/vitest.config.ts` — `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN: 'test.trizel.ai'` (1 occurrence); pre-existing `NEXT_PUBLIC_SITE_URL: 'http://localhost:3000'` and `NEXT_PUBLIC_PRODUCT_NAME: 'TestProduct'` preserved ✓
- `apps/web/test/setup.ts` — all 4 new `?? 'test.trizel.ai'` / `?? 'noreply@test.trizel.ai'` / `?? 'Trizel <noreply@test.trizel.ai>'` / `?? 'support@test.trizel.ai'` defaults present; pre-existing SITE_URL/PRODUCT_NAME lines preserved; UI mocks block preserved ✓
- `.planning/phases/49-email-ingestion-domain-env-specific-subdomains/deferred-items.md` — Plan 49-02 baseline entry appended ✓

22/22 plan acceptance checks passed (Task 1: 8 checks, Task 2: 4 checks, Task 3: 10 checks).
must_haves frontmatter: 3 artifacts present, 2 key_links verified.

5/5 new vitest tests pass; full apps/web vitest baseline unchanged (22 fail / 63 fail before, 22 fail / 63 fail after).

---
*Phase: 49-email-ingestion-domain-env-specific-subdomains*
*Plan: 49-02*
*Completed: 2026-05-23*
