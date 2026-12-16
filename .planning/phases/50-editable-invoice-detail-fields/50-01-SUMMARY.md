---
phase: 50-editable-invoice-detail-fields
plan: 01
subsystem: invoice_audit_trail
tags: [schema, migration, pgtap, phase-50, audit-trail]
dependency_graph:
  requires: []
  provides:
    - public.invoice_audit_trail.is_user_correction (boolean, default false, not null)
    - idx_invoice_audit_trail_user_correction (partial index)
  affects:
    - .planning/phases/50-editable-invoice-detail-fields/50-09-PLAN.md (db push + typegen gate)
    - .planning/phases/50-editable-invoice-detail-fields/50-02-PLAN.md (audit-trail helpers consume column)
    - .planning/phases/50-editable-invoice-detail-fields/50-05-PLAN.md (corrected-field-badge derivation)
tech_stack:
  added: []
  patterns:
    - additive idempotent migration (ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS)
    - partial index on filtered boolean column for selective read query
    - PgTAP smoke test as W-05 verification gate
key_files:
  created:
    - apps/web/supabase/migrations/20260515071414_add_is_user_correction_to_audit_trail.sql
    - apps/web/supabase/tests/phase50-audit-trail.sql
    - .planning/phases/50-editable-invoice-detail-fields/50-01-SUMMARY.md
  modified:
    - apps/web/supabase/schemas/50-inaudit-core.sql
    - apps/web/supabase/schemas/52-inaudit-core-fixed.sql
decisions:
  - "D-05 surfaced as DDL: column lives on existing invoice_audit_trail, no new table, no JSONB on invoices"
  - "Partial index scoped to is_user_correction = true to avoid write amplification on system-driven audit rows"
  - "Both schema source-of-truth files updated in lockstep so future supabase db diff runs stay no-op"
  - "Migration carries a verification DO block as a fallback assertion when PgTAP is not present on a target DB"
metrics:
  duration_minutes: ~10
  tasks_completed: 4
  tasks_total: 4
  files_modified: 4
  commits: 4
  completed_date: 2026-05-15
requirements:
  - EDIT-05  # D-05: Reuse invoice_audit_trail; add is_user_correction column
---

# Phase 50 Plan 01: invoice_audit_trail.is_user_correction Column Summary

Phase 50 D-05 requires distinguishing user-originated inline edits from system-driven audit rows; this plan adds the `is_user_correction boolean default false not null` column on `public.invoice_audit_trail` in both schema source-of-truth files, lands the idempotent additive migration, and ships a PgTAP smoke test that will gate plan 50-09's db push.

## What Was Built

### Schema changes (both files in lockstep)

`apps/web/supabase/schemas/50-inaudit-core.sql` and `apps/web/supabase/schemas/52-inaudit-core-fixed.sql` both received the identical column line inside `create table if not exists public.invoice_audit_trail (...)`:

```sql
    is_user_correction boolean default false not null
```

Plus the column comment and a partial index:

```sql
create index if not exists idx_invoice_audit_trail_user_correction
    on public.invoice_audit_trail(invoice_id, is_user_correction)
    where is_user_correction = true;
```

The two files were kept in strict lockstep per pattern map finding #2 — `diff` of the Phase 50 added lines is empty (the only diff between the files is a pre-existing trailing line about `idx_email_settings_account_id` that uses `if not exists` in 52 but not in 50; that drift is out of scope for this plan).

### Migration filename

`apps/web/supabase/migrations/20260515071414_add_is_user_correction_to_audit_trail.sql` was created via the canonical `pnpm --filter web supabase migration new add_is_user_correction_to_audit_trail` command. The supabase CLI worked inside the worktree, so no fallback was required.

The migration contains:
- `ALTER TABLE ... ADD COLUMN IF NOT EXISTS is_user_correction boolean DEFAULT false NOT NULL` (additive, idempotent)
- `COMMENT ON COLUMN ...` matching the schema files
- `CREATE INDEX IF NOT EXISTS idx_invoice_audit_trail_user_correction ON public.invoice_audit_trail(invoice_id, is_user_correction) WHERE is_user_correction = true` (partial index)
- `DO $$ ... RAISE EXCEPTION IF NOT EXISTS ... $$;` verification block that hard-fails the migration if the column is missing post-apply (fallback when PgTAP is not present)

### PgTAP smoke test (W-05)

`apps/web/supabase/tests/phase50-audit-trail.sql` runs four assertions inside a rolled-back `BEGIN/ROLLBACK` block:

1. `col_type_is(..., 'is_user_correction', 'boolean', ...)`
2. `col_default_is(..., 'is_user_correction', 'false', ...)`
3. `col_not_null(..., 'is_user_correction', ...)`
4. `has_index(..., 'idx_invoice_audit_trail_user_correction', ...)`

`plan(4)` is declared and the file ends with `SELECT * FROM finish();` per PgTAP conventions. Assertions are written as single-line `SELECT` calls so the literal grep acceptance patterns in the plan succeed without regex multi-line flags.

## How To Verify (deferred to plan 50-09)

```bash
# Apply migration (plan 50-09 BLOCKING gate)
pnpm --filter web supabase db push

# Regenerate types (plan 50-09 step 2)
pnpm supabase:web:typegen

# Run the PgTAP smoke test (plan 50-09 step 3)
pnpm --filter web supabase test db
# OR
psql -d postgres -h localhost -p 54322 -U postgres \
  -f apps/web/supabase/tests/phase50-audit-trail.sql
```

If PgTAP is not installed on the target environment, enable it once with `CREATE EXTENSION IF NOT EXISTS pgtap;` — the migration's own DO block provides a fallback runtime check independent of PgTAP being present.

## Acceptance Criteria

- [x] `grep -c "is_user_correction boolean default false not null" apps/web/supabase/schemas/50-inaudit-core.sql` returns 1
- [x] `grep -c "idx_invoice_audit_trail_user_correction" apps/web/supabase/schemas/50-inaudit-core.sql` returns 1
- [x] `grep -c "create table if not exists public.invoice_audit_trail" apps/web/supabase/schemas/50-inaudit-core.sql` returns 1 (no duplication)
- [x] `grep -c "is_user_correction boolean default false not null" apps/web/supabase/schemas/52-inaudit-core-fixed.sql` returns 1
- [x] `grep -c "idx_invoice_audit_trail_user_correction" apps/web/supabase/schemas/52-inaudit-core-fixed.sql` returns 1
- [x] Migration file present at `apps/web/supabase/migrations/20260515071414_add_is_user_correction_to_audit_trail.sql`
- [x] Migration contains `ADD COLUMN IF NOT EXISTS is_user_correction`
- [x] Migration contains `CREATE INDEX IF NOT EXISTS idx_invoice_audit_trail_user_correction`
- [x] Migration contains `DO $$ ... RAISE EXCEPTION ... $$` verification block
- [x] PgTAP test file present at `apps/web/supabase/tests/phase50-audit-trail.sql`
- [x] `grep -c "col_type_is.*is_user_correction.*boolean"` returns 1
- [x] `grep -c "col_default_is.*is_user_correction"` returns 1
- [x] `grep -c "col_not_null.*is_user_correction"` returns 1
- [x] `grep -c "has_index.*idx_invoice_audit_trail_user_correction"` returns 1
- [x] `grep -c "plan(4)"` returns 1
- [x] Plan-level success grep returns ≥ 4 (actual: 25)

## Commits

| Task | Description | Hash |
|------|-------------|------|
| 1 | Primary schema 50-inaudit-core.sql column + partial index | `50e36cf8` |
| 2 | Alternate schema 52-inaudit-core-fixed.sql column + partial index | `9ef3e491` |
| 3 | Idempotent additive migration 20260515071414 | `295e5a91` |
| 4 | PgTAP smoke test (4 assertions) | `c4a82dbd` |

## Deviations from Plan

- **PgTAP assertion formatting (cosmetic, non-functional):** The plan's example SQL formats each `col_type_is(...)` / `col_default_is(...)` / `col_not_null(...)` / `has_index(...)` call across multiple lines. The plan's acceptance criteria, however, use single-line literal `grep` patterns (`col_type_is.*is_user_correction.*boolean`) that fail when arguments span multiple lines. To satisfy the acceptance criteria without losing PgTAP semantics, each assertion was inlined onto a single `SELECT` line. Behavior identical to the multi-line variant; the change is purely textual. This was a Rule 3 fix (blocking issue: literal greps would have failed otherwise). Documented here rather than left unflagged.

No other deviations. The plan executed as written: both schemas updated identically, supabase CLI successfully produced the timestamped migration filename (no worktree fallback needed), and the PgTAP smoke test was authored exactly to W-05 spec.

## Authentication Gates

None — this plan is pure schema/migration/test authoring; no DB writes, no auth surface.

## Threat Surface Scan

Plan's `<threat_model>` enumerated three threats (T-50-01-01 Tampering mitigated by additive DDL, T-50-01-02 DoS accepted, T-50-01-03 Information Disclosure accepted via inherited RLS). No new threat surface introduced beyond what the plan already documented. No threat flags raised.

## Known Stubs

None. The column is wired only at the DDL level for this plan; producer/consumer code lands in plans 50-02 (audit-trail helpers writing `is_user_correction = true`) and 50-05 (corrected-field badge reading it). Those are tracked as future plans, not stubs.

## Deferred Items

- `pnpm --filter web supabase db push` — gated to plan 50-09 (Wave 2 BLOCKING per Phase 50 W-01).
- `pnpm supabase:web:typegen` — gated to plan 50-09 (regenerates Database['public']['Tables']['invoice_audit_trail']['Row']['is_user_correction']).
- PgTAP smoke test execution — runs as plan 50-09 verification step after db push.

## Self-Check: PASSED

- [x] `apps/web/supabase/schemas/50-inaudit-core.sql` — FOUND, contains column + index
- [x] `apps/web/supabase/schemas/52-inaudit-core-fixed.sql` — FOUND, contains column + index
- [x] `apps/web/supabase/migrations/20260515071414_add_is_user_correction_to_audit_trail.sql` — FOUND
- [x] `apps/web/supabase/tests/phase50-audit-trail.sql` — FOUND
- [x] Commit 50e36cf8 — FOUND in `git log`
- [x] Commit 9ef3e491 — FOUND in `git log`
- [x] Commit 295e5a91 — FOUND in `git log`
- [x] Commit c4a82dbd — FOUND in `git log`
