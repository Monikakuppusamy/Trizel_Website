# Phase 50 — Deferred Items

Out-of-scope discoveries logged during execution per executor scope boundary rules.
These are pre-existing issues NOT directly caused by Plan 50-15 / 50-16 changes; do not fix here.

## Pre-existing typecheck failures (unrelated to Plan 50-15 / 50-16)

| Discovered | File | Error | Notes |
|------------|------|-------|-------|
| 2026-05-21 (50-15) | `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts:3` | `TS2307: Cannot find module 'exceljs' or its corresponding type declarations.` | Verified pre-existing via `git stash && pnpm --filter web typecheck` on Plan 50-15 base commit `a4354c07` (re-verified on Plan 50-16 base commit `44069757`). Likely missing dependency in apps/web package.json (`exceljs` not listed). Belongs to whichever phase introduced the PO template generator (Phase 43+ PO upload work). |

## Pre-existing test failures (unrelated to Plan 50-15 / 50-16)

| Discovered | File | Test | Notes |
|------------|------|------|-------|
| 2026-05-21 (50-15) | `apps/web/app/home/[account]/invoices/_lib/server/__tests__/extraction-actions.test.ts:268` | `Extraction Actions - Integration Tests > Data Transformation > should calculate total from line items` (`AssertionError: expected 2950 to be less than 1`) | Verified pre-existing via `git stash && pnpm test --run extraction-actions.test.ts` on Plan 50-15 base. Stale fixture/calculation assertion in the extraction integration suite. |
| 2026-05-21 (50-16) | `apps/web/app/home/[account]/invoices/_components/__tests__/extraction-preview.test.tsx` (7 cases) | "should enable editing mode...", "should show save draft button...", "should show add line item button...", "should render confirm button", "should handle confirmation callback", "should calculate line item amount...", "should show remove button..." | Verified pre-existing via `git stash -u && pnpm --filter web test --run "app/home/[account]/invoices/"` on Plan 50-16 base — same `14 failed \| 433 passed (447)` outcome before and after Plan 50-16 changes. Component-level tests appear to be querying for testids that no longer match the current ExtractionPreview rendering. Not touched by 50-16. |
| 2026-05-21 (50-16) | `apps/web/app/home/[account]/invoices/_components/__tests__/bulk-operations.test.tsx` (6 cases) | `useBulkSelection Hook > *` — multiple `toggle / select all / max limit / someSelected / multiple items` | Pre-existing. Hook-implementation mismatch with the test expectations; unaffected by Plan 50-16. |
| 2026-05-21 (50-16) | `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-detail-{integration,edit-integration}.test.tsx`, `tax-summary-card.test.tsx`, `voyage-route-components.test.tsx`, `purchase-orders-and-containers.test.tsx` | All five files fail to collect (`0 tests`) due to `approval-actions.ts:4:31` import chain failure | Pre-existing build-time module resolution failure during vitest collection. Same outcome on base commit `44069757`. |
| 2026-05-21 (50-17) | re-confirmed all above | same failure counts | After Plan 50-17 ran the invoices test suite reports `14 failed \| 437 passed (451)` — exactly +4 passing tests vs the Plan 50-16 baseline (`14 failed \| 433 passed (447)`). The +4 are the new Plan 50-17 cases; the 14 failures are the unchanged pre-existing set above. No regression. |

## Pre-existing lint errors (unrelated to Plan 50-15 / 50-16 / 50-17)

| Discovered | File | Error | Notes |
|------------|------|-------|-------|
| 2026-05-21 (50-17) | `apps/web/app/home/[account]/invoices/[id]/_components/route-timeline-card.tsx:108` | `React Hook "React.useMemo" is called conditionally` (`react-hooks/rules-of-hooks`) | Pre-existing on develop; not touched by Plan 50-17. |
| 2026-05-21 (50-17) | `apps/web/app/home/[account]/invoices/_lib/server/audit-trail-helpers.ts:5` | `'Database' import from '@kit/supabase/database' is restricted` (`no-restricted-imports`) | Pre-existing import-restriction rule; phase-50 baseline. |
| 2026-05-21 (50-17) | `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts:42` | `'Database' import from '@kit/supabase/database' is restricted` (`no-restricted-imports`) | Pre-existing — same import is present at HEAD `7366e76d` (Phase 50 merge). Verified by `git show 7366e76d:.../invoice-edit-actions.ts` containing the same `import type { Database }` line. Not introduced by 50-17. |

## Pre-existing vitest config defect (cron routes that import `~/home/[account]/...`)

| Discovered | File | Error | Notes |
|------------|------|-------|-------|
| 2026-05-22 (50-18) | `apps/web/vitest.config.ts` resolve.alias `~` | `Failed to resolve import "~/home/[account]/invoices/_lib/server/email.service" from "app/api/cron/validate-invoices/route.ts"` | Pre-existing: the vitest `~` alias resolves to `apps/web/` whereas `tsconfig.json` `paths` map `~/*` to `./app/*` (i.e. `apps/web/app/`). Cron route tests in `apps/web/app/api/cron/` therefore can't load any route module that imports `~/home/[account]/...` (which is now common across `validate-invoices/route.ts`, `refresh-exchange-rates/route.ts`, `exchange-rates/route.ts`). Verified pre-existing by running `pnpm --filter web test refresh-exchange-rates --run` on baseline commit `a536fba5` (Task 9) BEFORE introducing the Plan 50-18 test file — same `Failed to resolve import` outcome. Fix is to either change the alias to `'~': resolve(__dirname, './app')` (matching tsconfig) or to add a more specific `'~/home': resolve(__dirname, './app/home')` alias. The `'~/home/[account]/...'` import literal is otherwise legal Next.js, and Vite's import-analysis would resolve it correctly with the right alias. Out of scope for Plan 50-18; the Plan 50-18 test file (`apps/web/app/api/cron/validate-invoices/__tests__/route.test.ts`) is committed as-written so it will run green automatically once this alias is fixed. Plan 50-18's Task 10 grep-based acceptance criteria all pass against the route.ts changes regardless. |
