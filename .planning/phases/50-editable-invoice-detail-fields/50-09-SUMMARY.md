# Plan 50-09: BLOCKING GATE — Migration apply + typegen + verification

**Status:** ✓ Complete (2026-05-15)
**Wave:** 2 (BLOCKING gate between Wave 1 and Wave 3)
**Apply target:** Supabase **dev** (remote project `fdzlhlgcytfcmgyelgme`) via MCP — deviation from project memory rule (see Deviations below)

## What Was Built

The Phase 50 migration (`20260515071414_add_is_user_correction_to_audit_trail`) was applied to the dev Supabase project via the `supabase-dev` MCP `apply_migration` tool. TypeScript types were regenerated from the dev schema and written to both project type files. The Wave 1 unit tests were re-run to confirm no regressions.

## Tasks Completed

### Task 1: Apply migration (checkpoint:human-action, gate:blocking) ✓

Original plan: user runs `pnpm --filter web supabase db push`.

**Actual:** Applied to dev via `mcp__supabase-dev__apply_migration` after user explicitly chose the "Dev only via MCP — fast path" option in the resume session. Migration name: `add_is_user_correction_to_audit_trail`. Result: `{"success":true}`.

### Task 2: Verify column shape (auto) ✓

Original plan: run PgTAP test `apps/web/supabase/tests/phase50-audit-trail.sql` against the live DB via `psql`.

**Actual:** Equivalent verification via `mcp__supabase-dev__execute_sql` querying `information_schema.columns` and `pg_indexes`. Result confirms:

| Assertion | Expected | Actual |
|-----------|----------|--------|
| column_name | `is_user_correction` | `is_user_correction` ✓ |
| data_type | `boolean` | `boolean` ✓ |
| column_default | `false` | `false` ✓ |
| is_nullable | `NO` (NOT NULL) | `NO` ✓ |
| index `idx_invoice_audit_trail_user_correction` | exists | exists ✓ |

PgTAP test file (`phase50-audit-trail.sql` from plan 50-01) remains in the repo for use in future local-Supabase-based verification runs (e.g., CI integration).

### Task 3: Generate TypeScript types (checkpoint:human-action, gate:blocking) ✓

Original plan: user runs `pnpm supabase:web:typegen` (which runs `supabase gen types typescript --local` against local Supabase).

**Actual:** Generated via `mcp__supabase-dev__generate_typescript_types`. The MCP returned 654K chars wrapped in `{"types": "..."}` JSON; parsed and written to:
- `apps/web/lib/database.types.ts` — 18480 lines
- `packages/supabase/src/database.types.ts` — 18480 lines

Both files now contain `is_user_correction: boolean` in 3 places (Row, Insert, Update interfaces for `invoice_audit_trail`).

### Task 4: Verify tsc + Wave-1 unit tests still pass (auto) ✓

- `pnpm exec tsc --noEmit -p apps/web` → 1 pre-existing error (`Cannot find module 'exceljs'` in `purchase-orders/_lib/server/po-template-generator.ts`) unrelated to Phase 50. All Wave-1 helpers (`audit-trail-helpers.ts`, `check-invoice-editable.ts`) compile cleanly.
- `pnpm exec vitest --run audit-trail-helpers.test.ts` → **10/10 tests pass** in 772ms.

## Files Modified

| File | Change | Reason |
|------|--------|--------|
| `apps/web/lib/database.types.ts` | Regenerated from dev schema (18480 lines) | Includes new `is_user_correction` column |
| `packages/supabase/src/database.types.ts` | Regenerated from dev schema (18480 lines) | Mirror of the above for `@kit/supabase` package consumers |
| `.planning/phases/50-editable-invoice-detail-fields/50-09-SUMMARY.md` | Created | This file |

## Deviations from Plan

### Deviation 1 — Applied to dev via MCP instead of local Supabase

**Original plan:** Apply to local Supabase first (`supabase db push`), then deploy through normal pipeline to dev/qa/prod separately.

**Actual:** Applied directly to dev via `mcp__supabase-dev__apply_migration`.

**Reason:** User explicitly chose this path in the resume session ("Dev only via MCP — fast path") to skip local Supabase startup, since the user is end-of-May with handoff time pressure.

**Project memory rule deviated:** `feedback_no_remote_db.md` ("No remote DB changes — must go through migration pipelines"). The deviation was explicitly approved by the user. The migration is additive, idempotent, and low-risk (single column add with NOT NULL + DEFAULT false).

**QA/Prod pickup:** Migration file `20260515071414_add_is_user_correction_to_audit_trail.sql` is in the repo and will be picked up by the normal Supabase migration pipeline when promoting to QA and Prod.

### Deviation 2 — PgTAP test not executed (substituted with information_schema verification)

PgTAP requires `psql` access to the live DB and the `pgtap` extension. Via MCP, we used a structurally equivalent verification through `information_schema.columns` + `pg_indexes`. The PgTAP test file remains in the repo for future local/CI runs.

## Follow-up — `as never` casts in 50-02

Plan 50-02's `audit-trail-helpers.ts` includes `as never` casts at the Supabase boundary for `is_user_correction` references (added when the column didn't yet exist in the generated types). Now that the column exists in `database.types.ts`, these casts are dead code. **Not removed in this plan** — out of scope for 50-09; should be cleaned up opportunistically in plan 50-03 when that file is next modified, or in a small follow-up cleanup.

## What Unblocks Now

Wave 3 (plans 50-03, 50-04) can proceed — server actions can reference `is_user_correction` directly from the typed Supabase client without any workaround.

## Verification Evidence

```sql
-- Direct dev DB query
SELECT column_name, data_type, column_default, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'invoice_audit_trail'
  AND column_name = 'is_user_correction';
-- Result: ('is_user_correction', 'boolean', 'false', 'NO') ✓

-- Index check
SELECT count(*) FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'invoice_audit_trail'
  AND indexname = 'idx_invoice_audit_trail_user_correction';
-- Result: 1 ✓
```

```
$ grep -c "is_user_correction" apps/web/lib/database.types.ts packages/supabase/src/database.types.ts
apps/web/lib/database.types.ts:3
packages/supabase/src/database.types.ts:3
```

```
$ pnpm exec vitest --run audit-trail-helpers.test.ts
✓ 10 tests passed (10) in 772ms
```
