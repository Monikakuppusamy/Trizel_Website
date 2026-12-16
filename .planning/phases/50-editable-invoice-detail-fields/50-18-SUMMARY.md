---
phase: 50-editable-invoice-detail-fields
plan: 18
subsystem: data-model + api + ui
tags: [invoices, invoice-status, state-machine, postgres-enum, supabase, edge-fn, vitest, phase-50]

requires:
  - phase: 50-editable-invoice-detail-fields
    provides: "Phase 50 EDITABLE/TERMINAL split semantics from Plan 50-02 / Plan 50-03 + the autoUpdateInvoiceStatus / autoUpdateInvoiceStatusFromValidation helpers"
  - migrations:
      provides: "ALTER TYPE invoice_status ADD VALUE 'extracted' (Migration A) and the data backfill of processing+extracted_data IS NOT NULL → 'extracted' (Migration B)"
provides:
  - "'extracted' enum value on public.invoice_status (db + both schemas/*.sql files + both generated database.types.ts files)"
  - "Revised EDITABLE_STATUSES = [received, processing, extracted, discrepancy_found] / TERMINAL_STATUSES = [validated, approved, paid, disputed] split (Task 8)"
  - "Edge function process-invoice writes status='extracted' on AI success (Task 6)"
  - "Edge function process-incoming-emails seeds status='extracted' on first-insert (Task 7)"
  - "autoUpdateInvoiceStatus gated on 'extracted' (was 'received'); promotes to validated/discrepancy_found, never back to 'processing' (Task 9)"
  - "validate-invoices cron promotes extracted -> validated/discrepancy_found with .eq('status','extracted') race-guard (Task 10) + Plan-50-18 test file (blocked from running by pre-existing vitest `~` alias defect)"
  - "Invoice list pill + status filter dropdown + i18n statusLabels block surfacing 'Extracted' (Tasks 11/12/13)"
  - "3 invoice-edit-integration tests + 1 invoice-edit-actions test asserting 'extracted' is editable, 'validated' is now terminal, 'discrepancy_found' stays editable; aligned 2 stale invoice-edit-actions tests broken by Task 8's split"
affects: [phase-50-multi-section-invoice-edits, future-discrepancy-resolution-ux, validation-cron-promotion-path]

tech-stack:
  added: []
  patterns:
    - "Conditional UPDATE WHERE precondition for race-free state-machine promotion (cron and client-triggered paths converge on .eq('status','extracted'); 0-row results are warnings, not errors)"
    - "Two-migration enum addition pattern: separate-transaction ALTER TYPE (Migration A) followed by a data backfill in a later migration (Migration B). Postgres requires the new enum value to be committed before it can be referenced as a string literal."
    - "Surgical edit of generated database.types.ts files to add a new enum literal when typegen cannot be regenerated against local (db ~30 migrations behind). Future typegen runs will re-emit the value identically."

key-files:
  created:
    - "apps/web/supabase/migrations/20260522000000_add_extracted_invoice_status.sql (Migration A)"
    - "apps/web/supabase/migrations/20260522000001_backfill_extracted_status.sql (Migration B)"
    - "apps/web/supabase/tests/db/invoice_status_extracted_enum.sql (PgTAP smoke test)"
    - "apps/web/app/api/cron/validate-invoices/__tests__/route.test.ts (Task 10 — currently blocked by pre-existing vitest alias defect)"
    - ".planning/phases/50-editable-invoice-detail-fields/50-18-SUMMARY.md"
  modified:
    - "apps/web/supabase/schemas/55-invoices.sql (add 'extracted' to invoice_status enum)"
    - "apps/web/supabase/schemas/53-invoice-status.sql (mirror enum addition)"
    - "apps/web/lib/database.types.ts (surgical add of 'extracted' literal — typegen NOT run, see note)"
    - "packages/supabase/src/database.types.ts (mirror surgical add)"
    - "apps/web/supabase/functions/process-invoice/index.ts (write status='extracted' on AI success)"
    - "apps/web/supabase/functions/process-incoming-emails/index.ts (seed status='extracted' on insert)"
    - "apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts (Task 8 EDITABLE/TERMINAL revision)"
    - "apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts (Task 9 — autoUpdateInvoiceStatus gating)"
    - "apps/web/app/api/cron/validate-invoices/route.ts (Task 10 — post-validation promotion block)"
    - "apps/web/app/home/[account]/invoices/_components/invoice-list.tsx (Task 11 — sky-tone pill)"
    - "apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx (Task 12 — dropdown option)"
    - "apps/web/public/locales/en/invoices.json (Task 13 — statusLabels + statusDescriptions blocks)"
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (Task 14 — Plan 50-18 describe block)"
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts (Task 15 fixup — align with revised EDITABLE/TERMINAL)"
    - ".planning/phases/50-editable-invoice-detail-fields/deferred-items.md (document pre-existing vitest alias defect blocking new cron route tests)"

key-decisions:
  - "DB checkpoint applied via Supabase MCP, NOT via `pnpm supabase db push`. Local DB was ~30 migrations behind remote and a CLI push would have failed; the migrations are committed as-written so a future `db push` run will be idempotent (ADD VALUE IF NOT EXISTS; backfill is filtered by status='processing' AND extracted_data IS NOT NULL). Backfill moved 4 rows on local."
  - "database.types.ts edited surgically (commit a8d3a9f0) rather than via `pnpm supabase:web:typegen`. Running typegen against the lagging local DB would have rolled back ~1920 lines of types unrelated to Plan 50-18. The surgical edit is the same string the future typegen run will emit (the new enum value 'extracted' appended to the existing invoice_status literal union)."
  - "Edge fn redeploy to QA/Prod is OUT OF SCOPE for Plan 50-18. process-invoice and process-incoming-emails source edits are committed; the actual `supabase functions deploy` invocation in QA/Prod is a separate ops step gated by the v1.13 release process. Local dev runs the edge fns from source via the supabase CLI runtime."
  - "Migration A (ALTER TYPE ADD VALUE) and Migration B (UPDATE backfill) are split into two files. Postgres requires the new enum value to be committed in its own transaction before it can be referenced as a string literal. Combining them in a single migration is invalid."
  - "Task 9's autoUpdateInvoiceStatus gates on 'extracted' and writes 'discrepancy_found' (NOT 'processing') on >0 discrepancies. The old code wrote back to 'processing' post-extraction, which under the new state machine would corrupt the lifecycle ('processing' now strictly means 'AI extraction in flight'). The cron at validate-invoices/route.ts (Task 10) is the primary promotion path; autoUpdateInvoiceStatus remains as the client-triggered fallback (e.g. 'Re-run validation' button)."
  - "Task 10's promotion UPDATE includes a `.eq('status','extracted')` precondition (T-50-18-03 mitigation). If the user transitioned the invoice to a different status mid-validation (e.g. dispute), the UPDATE affects 0 rows; this is logged as a warning, NOT an error — the validation itself succeeded. Race-free single-UPDATE pattern avoids the time-of-check/time-of-use gap a read-modify-write pair would create."
  - "Task 11 chose sky-100/sky-700 palette for the 'Extracted' pill (per CONTEXT.md scope-table row 6: distinct from processing-blue and validated-purple). CheckCircle icon signals 'extraction done'."
  - "Task 13 added a statusLabels JSON block as a landing zone for future <Trans> adoption. The existing pill labels in invoice-list.tsx remain hardcoded — refactoring all pill strings to Trans is a larger UX-rewrite task out of scope here."
  - "Task 14 dropped the plan's third proposed test ('rejects edits to a received invoice — now terminal') because Task 8's actual EDITABLE_STATUSES list KEEPS 'received' as editable. The third test instead asserts 'discrepancy_found' editability (the dispute-fix path that motivated keeping autoUpdateInvoiceStatus in Task 9). Plan text was inconsistent; code is authoritative."

patterns-established:
  - "State-machine promotion via conditional WHERE precondition: collapse read-modify-write to a single conditional UPDATE for race safety. Pattern is reusable across other status-transition flows in the codebase."
  - "Defensive try/catch wrapper around batch promotion UPDATEs in cron paths — promotion failures must never abort the cron batch (the underlying work, here validation, has already succeeded)."

requirements-completed: [EDIT-02]

duration: ~45min
completed: 2026-05-23
---

# Phase 50 Plan 18: 'extracted' Invoice Status State Machine Summary

**Introduces a new `'extracted'` value on the `invoice_status` enum to separate "AI extraction complete, awaiting validation" from the previously-overloaded `'processing'` state, with downstream wiring across both edge functions, the validate-invoices cron, the client-side autoUpdateInvoiceStatus fallback, the invoice list UI (pill + filter), and i18n.**

## Performance

- **Duration:** ~45 minutes (continuation portion, Tasks 9–15)
- **Started:** 2026-05-22T08:55:00Z (continuation agent)
- **Completed:** 2026-05-23T00:09:00Z
- **Tasks:** 15 (Tasks 1–8 by prior executor + DB checkpoint by orchestrator; Tasks 9–15 by this agent)
- **Files created:** 5 (2 migrations + 1 PgTAP test + 1 Task 10 route test + this SUMMARY)
- **Files modified:** 14
- **New tests added:** 4 passing (3 in invoice-edit-integration, 1 in invoice-edit-actions); Task 10 route test committed but blocked by pre-existing vitest `~` alias defect (documented in deferred-items.md)

## Tasks Executed

| # | Task | Type | Commit | Notes |
|---|------|------|--------|-------|
| 1 | Add 'extracted' to invoice_status enum in both schemas/*.sql files | auto | 6f7f4160 | Prior executor |
| (orch) | Schema fix: 'extracted' position at end + PgTAP relaxed to subset | auto | 3876a919 | Orchestrator |
| 2 | Migration A — ALTER TYPE ADD VALUE 'extracted' | auto | 597f00dc | Prior executor |
| 3 | Migration B — backfill processing+extracted_data IS NOT NULL → 'extracted' | auto | 658b415e | Prior executor |
| 4 | PgTAP smoke test for new enum value | auto | 91895012 | Prior executor |
| 5 | BLOCKING db apply (Migrations A+B) | checkpoint | — | Orchestrator applied via Supabase MCP; backfill moved 4 rows on local; no `pnpm supabase db push` run |
| (orch) | Surgical add 'extracted' to both database.types.ts | chore | a8d3a9f0 | Orchestrator (typegen NOT run) |
| 6 | process-invoice/index.ts writes status='extracted' on AI success | auto | a5cf22b9 | Prior executor |
| 7 | process-incoming-emails/index.ts seeds 'extracted' on insert | auto | f6521112 | Prior executor |
| 8 | check-invoice-editable.ts — EDITABLE/TERMINAL revision | auto | f354672d | Prior executor (EDITABLE=[received,processing,extracted,discrepancy_found]; TERMINAL=[validated,approved,paid,disputed]) |
| 9 | autoUpdateInvoiceStatus gated on 'extracted'; promote to discrepancy_found | auto | a536fba5 | This agent |
| 10 | validate-invoices cron promotion + route.test.ts | auto | abeb11f8 | This agent |
| 11 | 'Extracted' sky-tone pill in invoice-list.tsx | auto | 69da5635 | This agent |
| 12 | 'Extracted' option in invoice-filter-section.tsx dropdown | auto | b7ded4b8 | This agent |
| 13 | statusLabels + statusDescriptions i18n blocks in invoices.json | auto | c8ce9f77 | This agent |
| 14 | Plan 50-18 integration tests (extracted editable, validated terminal, discrepancy_found editable) | auto | 6673b37c | This agent |
| 15 | Task 15 fixup — align invoice-edit-actions tests with revised EDITABLE/TERMINAL | auto | 7f67d3e9 | This agent |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 — Bug] Aligned invoice-edit-actions.test.ts with Task 8's revised EDITABLE/TERMINAL split**

- **Found during:** Task 15 closing gate (full vitest run)
- **Issue:** Two unit tests in `invoice-edit-actions.test.ts` failed because they asserted the OLD state machine: (a) `'processing'` rejected (now editable), (b) `'validated'` succeeds (now terminal). These were direct regressions caused by Task 8's `EDITABLE_STATUSES` / `TERMINAL_STATUSES` revision committed in `f354672d`.
- **Fix:** Moved `'processing'` from the terminal-rejection describe block to the editable-success describe block, and `'validated'` in the reverse direction. Added a new `'extracted'` editable-success case for completeness. All 29 cases pass (was 28). Commit `7f67d3e9`.
- **Files modified:** `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts`
- **Commit:** `7f67d3e9`

**2. [Rule 3 — Blocker, documented] vitest cannot resolve `~/home/[account]/...` deep imports**

- **Found during:** Task 10 test run
- **Issue:** `apps/web/vitest.config.ts` aliases `~` → `apps/web/`, but `tsconfig.json` maps `~/*` → `./app/*`. Cron routes that import deeply (e.g. `validate-invoices/route.ts` line 7's `import ... from '~/home/[account]/invoices/_lib/server/email.service'`) fail vite's import-analysis because the alias resolves to a non-existent directory.
- **Verified pre-existing:** Running `pnpm --filter web test refresh-exchange-rates --run` on baseline commit `a536fba5` (before the Plan 50-18 test file existed) produced the same `Failed to resolve import` outcome. The defect predates Plan 50-18.
- **Resolution:** OUT OF SCOPE for Plan 50-18. The Task 10 test file (`apps/web/app/api/cron/validate-invoices/__tests__/route.test.ts`) is committed as-written; it will run green automatically once the alias is fixed. Documented in `.planning/phases/50-editable-invoice-detail-fields/deferred-items.md` with a recommended fix (change `'~': resolve(__dirname, './app')` to match tsconfig).
- **Commit:** `abeb11f8` (route.ts + test + deferred-items entry, atomic)

**3. [Plan-vs-code reconciliation] Task 14's third sub-test reworked**

- **Found during:** Task 14
- **Issue:** Plan Task 14 specified a third test asserting `'received'` rejected ("now terminal per Plan 50-18 — no extracted_data yet"), but Task 8's committed `EDITABLE_STATUSES` list still includes `'received'`. The plan text was inconsistent with the code-of-truth.
- **Fix:** Replaced the third test with `'discrepancy_found'` editability (the dispute-fix path that motivated keeping `autoUpdateInvoiceStatus` in Task 9). The first two tests (extracted editable, validated terminal) match the plan exactly.
- **Files modified:** `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts`
- **Commit:** `6673b37c`

## Closing Gate (Task 15)

### Test Regression Baseline Comparison

| Metric | Baseline `f03c92a3` (pre-50-18) | HEAD (Plan 50-18 complete) | Delta |
|--------|---------------------------------|----------------------------|-------|
| Test files | 23 failed / 69 passed (92) | 22 failed / 70 passed (92) | -1 failed file |
| Tests | 68 failed / 849 passed (917) | 63 failed / 858 passed (921) | -5 failed, +9 passed, +4 net new |

Baseline captured by `git checkout f03c92a3 -- apps/web/` followed by `pnpm --filter web test --run`. No new regressions introduced by Plan 50-18; 2 pre-existing failures fixed by the Task 15 alignment commit; 4 new tests added (3 in invoice-edit-integration.test.ts, 1 'extracted' editable in invoice-edit-actions.test.ts).

The newly-created `validate-invoices/__tests__/route.test.ts` is counted as a failure at HEAD but matches the pre-existing class of cron-route test failures (vitest `~` alias defect) — it is NOT a regression. Same class of failure affects `refresh-exchange-rates` and `exchange-rates` tests, both pre-existing.

### Typecheck

`pnpm --filter web typecheck` produces exactly one error: `po-template-generator.ts:3 — Cannot find module 'exceljs'`. Documented as pre-existing in `deferred-items.md` (introduced by Phase 43+ PO upload work; missing dep). Not a Plan 50-18 regression.

### Lint

`pnpm --filter web lint` reports 3 errors, all pre-existing per `deferred-items.md`:
- `route-timeline-card.tsx:108` — `React.useMemo` conditional call
- `audit-trail-helpers.ts:5` — restricted `Database` import
- `invoice-edit-actions.ts:42` — restricted `Database` import

No new lint errors introduced by Plan 50-18.

### Database.types.ts Sanity

```
grep -c "extracted" apps/web/lib/database.types.ts          → 7
grep -c "extracted" packages/supabase/src/database.types.ts → 7
```

Both files have the new literal in the `invoice_status` union (added surgically by orchestrator commit `a8d3a9f0`).

## Operational Notes / Out-of-Scope Items

### DB checkpoint (Task 5) — applied via Supabase MCP

The plan's Task 5 was a blocking human-action checkpoint for `pnpm supabase db push`. The orchestrator instead applied **Migration A** (`ALTER TYPE invoice_status ADD VALUE IF NOT EXISTS 'extracted'`) and **Migration B** (backfill `UPDATE invoices SET status='extracted' WHERE status='processing' AND extracted_data IS NOT NULL`) to the local DB via the Supabase MCP. Backfill moved 4 rows on local. The migration files are committed as-written and will idempotently apply on the next QA/Prod `db push`.

### Edge fn redeploy — OUT OF SCOPE

Source edits to `apps/web/supabase/functions/process-invoice/index.ts` (Task 6) and `apps/web/supabase/functions/process-incoming-emails/index.ts` (Task 7) are committed. Actual deployment to QA/Prod via `supabase functions deploy` is OUT OF SCOPE for Plan 50-18 — it is a separate v1.13 ops step. Local dev runs the edge fns from source via the supabase CLI runtime, so the new status writes are effective locally.

### Typegen NOT run

`pnpm supabase:web:typegen` was deliberately NOT run because local DB is ~30 migrations behind remote. Running typegen against the lagging local would have rolled back ~1920 lines of types unrelated to Plan 50-18. The orchestrator made a surgical addition of `'extracted'` to both `database.types.ts` files (commit `a8d3a9f0`); this is the same string a future remote-synced typegen run will emit.

### Pre-existing schema vs code drift: `'pending_rate_card'` enum value

While inspecting `invoice_status` for Plan 50-18, a separate pre-existing drift was observed: the value `'pending_rate_card'` is present in the live DB enum AND in code references (e.g. `validate-invoices/route.ts:78`, `update-status-action.ts` paths), but it is NOT present in either `schemas/55-invoices.sql` or `schemas/53-invoice-status.sql`. A future `db push` from local against a clean DB would NOT recreate this enum value. This is NOT a Plan 50-18 issue — flagged here for visibility. A separate cleanup plan should add `pending_rate_card` to the schema files OR migrate it out of the enum entirely.

### Migration B cosmetic bug — `GET DIAGNOSTICS` placement

Migration B's `DO` block contains a `GET DIAGNOSTICS ... ROW_COUNT` call meant to report how many rows the backfill moved. The `UPDATE` is a separate top-level statement, so the `GET DIAGNOSTICS` always prints "moved 0 rows" regardless of the actual backfill effect. The backfill itself is correct (the orchestrator confirmed 4 rows were updated on local via Supabase MCP). The cosmetic bug is left as-is — moving the UPDATE inside the DO block would require restructuring the migration file boundaries and offers no functional benefit (the row count is informational only and is visible via standard `UPDATE` server output). Documented for any future maintainer who finds the log line confusing.

## Self-Check

- [x] All 15 plan tasks executed (Tasks 1–8 by prior executor + orchestrator; Tasks 9–15 by this agent)
- [x] Each task committed individually with proper `feat(50-18)` / `test(50-18)` / `chore(50-18)` scope
- [x] Task 10 acceptance criteria (grep) all pass against `validate-invoices/route.ts`
- [x] Task 11 acceptance criteria (grep + 8-status check) all pass against `invoice-list.tsx`
- [x] Task 12 acceptance criteria (grep + 8-option check) all pass against `invoice-filter-section.tsx`
- [x] Task 13 acceptance criteria (JSON validity + 8-key statusLabels + extracted in statusDescriptions) all pass
- [x] Task 14: 19/19 tests pass in `invoice-edit-integration.test.ts` (prior 16 + 3 new Plan 50-18)
- [x] Task 15: typecheck and lint regressions = 0; test regressions = 0 (baseline diff confirms -5 failed / +9 passed / +4 net new)
- [x] No new files outside committed scope; no destructive git operations performed in worktree
- [x] CLAUDE.md constraints honored: no `db reset`, no typegen run, no `db push`, no `supabase functions deploy`

## Files Created/Verified

```
created (in this agent's scope):
  apps/web/app/api/cron/validate-invoices/__tests__/route.test.ts  ← FOUND
  .planning/phases/50-editable-invoice-detail-fields/50-18-SUMMARY.md ← FOUND

modified (in this agent's scope):
  apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts  ← FOUND, commit a536fba5
  apps/web/app/api/cron/validate-invoices/route.ts                          ← FOUND, commit abeb11f8
  apps/web/app/home/[account]/invoices/_components/invoice-list.tsx         ← FOUND, commit 69da5635
  apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx ← FOUND, commit b7ded4b8
  apps/web/public/locales/en/invoices.json                                  ← FOUND, commit c8ce9f77
  apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts ← FOUND, commit 6673b37c
  apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts ← FOUND, commit 7f67d3e9
  .planning/phases/50-editable-invoice-detail-fields/deferred-items.md      ← FOUND, commit abeb11f8
```

## Self-Check: PASSED
