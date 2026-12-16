---
phase: 42-shipment-upload-po-optional-with-deferred-auto-linking
plan: 01
subsystem: database
tags: [postgres, trigger, rls, migration, pgtap, shipments, purchase-orders, po-shipment-links, security-definer, backfill]

# Dependency graph
requires: []
provides:
  - kit.normalize_po_number(text) — single-source UPPER(TRIM(...)) helper for shipment↔PO matching
  - kit.trg_purchase_orders_auto_link_shipments() SECURITY DEFINER trigger function
  - AFTER INSERT OR UPDATE OF po_number trigger on public.purchase_orders
  - Updated po_shipment_links_insert RLS policy with additive OR can_manage_shipments(account_id) clause
  - One-shot deploy backfill linking pre-existing shipment-PO matchable pairs
  - PgTAP test coverage for trigger correctness, idempotency, cross-tenant safety, normalization, and additive-RLS allow/deny
  - SHIP-01..09 traceability in REQUIREMENTS.md
affects:
  - Plan 02 (app-layer eager-resolve INSERT path) — unblocked once db push + typegen run
  - Future PO bulk-upload performance work (deferred — statement-level trigger optimization)
  - Future v1.7+ permission audits (additive OR-clause introduces no new permission surface)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "kit.* namespace SECURITY DEFINER trigger function with set search_path = '' + schema-qualified relations + in-function account_id equality guard (CLAUDE.md Safe Pattern)"
    - "Belt-and-suspenders idempotency: WHERE NOT EXISTS pre-filter + ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING"
    - "Drop+recreate RLS policy convention (NOT ALTER POLICY) for schema-file consistency with project precedent"
    - "Schema source-of-truth + migration mirror — schemas/74 + schemas/78 mirror the migration body so future supabase db diff is no-op (AC-20)"
    - "RAISE NOTICE backfill bookends — preflight count + insert-row count for visibility in supabase db push output"
    - "PgTAP synthetic test role pattern (test_lsp_role_42 created in-transaction) — eliminates dependency on project seed role naming drift"

key-files:
  created:
    - apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql
    - apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql
    - apps/web/supabase/tests/database/po-auto-link-trigger.test.sql
    - apps/web/supabase/tests/database/po-shipment-links-rls.test.sql
  modified:
    - apps/web/supabase/schemas/74-po-shipment-links.sql
    - .planning/REQUIREMENTS.md

key-decisions:
  - "Schema number corrected from D-04's '77' to '78' — 77-po-upload-history.sql already exists (TRZ-61). RESEARCH.md surfaced the collision."
  - "Backfill RAISE NOTICE counting uses CTE-returning approach instead of D-14's `created_at >= :migration_start` clause — semantically more accurate (counts only THIS INSERT's rows, not concurrent writes). Documented as non-deviation improvement in migration comment."
  - "Synthetic test_lsp_role_42 role created in-test-transaction (ROLLBACK isolated) instead of depending on project seed role naming. Eliminates seed-name brittleness."
  - "AC-16 basic-permission user uses seeded `member` role (verified neither shipments.manage nor purchase_orders.manage) — Rule 1 fix to plan text which referenced non-existent `lsp_viewer` role."
  - "kit.normalize_po_number(text) helper extracted (Claude's Discretion in CONTEXT.md) — three callsites (trigger, app code, backfill) now use one canonical normalization rule."

requirements-addressed:
  partial:
    - SHIP-04  # eager-resolve RLS surface only — actual eager-resolve INSERT lands in Plan 02
  full:
    - SHIP-05
    - SHIP-06
    - SHIP-07
    - SHIP-08
    - SHIP-09

acceptance-criteria-addressed:
  pgtap-covered:
    - AC-09  # po-auto-link-trigger.test.sql
    - AC-10
    - AC-11  # parts 1+2
    - AC-13
    - AC-14
    - AC-15  # po-shipment-links-rls.test.sql
    - AC-16
  deploy-time-covered:
    - AC-17  # backfill correctness — RAISE NOTICE counts in db push log
    - AC-18  # backfill idempotency
    - AC-19  # three-environment migration
    - AC-20  # supabase db diff post-deploy = no-op
  plan-02-covered:  # not in scope for Plan 01
    - AC-01
    - AC-02
    - AC-03
    - AC-04
    - AC-05
    - AC-06
    - AC-07
    - AC-08
    - AC-12

# Metrics
duration: ~45min
completed: 2026-04-29
---

# Phase 42 Plan 01: Shipment ↔ PO Auto-Link Trigger + RLS Update + Backfill Summary

**Database layer for v1.11 shipment milestone upload upsert: a SECURITY DEFINER `kit.trg_purchase_orders_auto_link_shipments()` trigger fires AFTER INSERT OR UPDATE OF po_number on `purchase_orders` to auto-create `po_shipment_links` rows for matching shipments in the same account; the `po_shipment_links_insert` RLS policy gains an additive `OR can_manage_shipments(account_id)` clause so LSP users can complete the eager-link path; a one-shot deploy backfill (bookended by RAISE NOTICE counts) links every pre-existing matchable pair.**

## Performance

- **Duration:** ~45 min
- **Started:** 2026-04-29
- **Completed:** 2026-04-29
- **Tasks executed locally:** 6 of 9 (Tasks 1-6 + SUMMARY)
- **Tasks deferred to user:** 2 (Task 7 db push, Task 8 typegen — see "Deferred to User" section)
- **Tasks deferred (typecheck/lint):** Cannot run in worktree (node_modules absent in fresh worktree); orchestrator will run after merge.
- **Files created:** 4
- **Files modified:** 2

## Accomplishments

### Schema layer

- **`apps/web/supabase/schemas/74-po-shipment-links.sql`** — `po_shipment_links_insert` policy now uses additive `OR can_manage_shipments(account_id)` clause (drop+recreate per D-16). SELECT/DELETE policies, table DDL, and the existing `kit.set_created_by()` trigger are unchanged. Comment block above the policy notes the v1.11 / SHIP-07 rationale.
- **`apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql`** (NEW) — three components:
  1. `kit.normalize_po_number(text)` helper — IMMUTABLE SQL function, returns `upper(trim(po))`. Single source of truth for shipment↔PO matching, used by trigger, backfill, and (future) app eager-resolve query.
  2. `kit.trg_purchase_orders_auto_link_shipments()` SECURITY DEFINER trigger function — body matches CONTEXT D-07 verbatim with `kit.normalize_po_number` substitutions. Includes WHERE NOT EXISTS pre-filter + ON CONFLICT DO NOTHING (idempotency) and `s.account_id = NEW.account_id` (cross-tenant guard, mandatory inside SECURITY DEFINER body per CLAUDE.md Safe Pattern).
  3. AFTER INSERT OR UPDATE OF po_number trigger registration on `public.purchase_orders`, FOR EACH ROW.
- **Schema 78 (not 77 as CONTEXT D-04 originally said)** — `77-po-upload-history.sql` already exists. RESEARCH.md surfaced the collision. 78 is the next free number and preserves load order.

### Migration

- **`apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql`** (NEW, 145 lines) — five sections in order:
  1. Drop+recreate `po_shipment_links_insert` policy (mirrors schema 74).
  2. Create-or-replace `kit.normalize_po_number(text)` (mirrors schema 78).
  3. Create-or-replace `kit.trg_purchase_orders_auto_link_shipments()` (mirrors schema 78).
  4. Drop+recreate trigger registration on `purchase_orders` (mirrors schema 78).
  5. One-shot backfill DO block — counts eligible matchable pairs, INSERTs with `ON CONFLICT DO NOTHING`, counts inserted rows. Two `RAISE NOTICE 'Phase 42 backfill ...'` statements bookend the INSERT.
- **Idempotency:** Drop+recreate everywhere; ON CONFLICT DO NOTHING on the INSERT. Re-running the migration on a database where it has already applied is a no-op (AC-18, AC-20).
- **`created_by` on backfilled rows is NULL** because the migration runs as `postgres` superuser (no `auth.uid()`). Documented in migration comment per CONTEXT Risks/Watch-Outs. Acceptable — audit-trail completeness is preserved for all post-deploy junction-row writes.

### PgTAP test coverage

- **`apps/web/supabase/tests/database/po-auto-link-trigger.test.sql`** (NEW, 6 plan(6) assertions):
  - **AC-09** — Trigger fires on PO INSERT, creates exactly 1 junction row for matching pre-existing shipment.
  - **AC-10** — Trigger fires on UPDATE OF po_number, creates 1 junction row.
  - **AC-11 part 1** — No-op UPDATE (`set po_number = po_number`) does NOT create a duplicate.
  - **AC-11 part 2** — UPDATE on a non-po_number column (`set store_name = ...`) does NOT create a duplicate (regression guard for Postgres `UPDATE OF column` semantics — protects against a future maintainer omitting `OF po_number`).
  - **AC-13** — Cross-tenant guard: PO in account B does NOT link to shipment in account A (in-function `s.account_id = NEW.account_id` enforces this even though SECURITY DEFINER bypasses RLS).
  - **AC-14** — Normalization: shipment `' po-1234 '` matches PO `'PO-1234'` via `kit.normalize_po_number`.
- **`apps/web/supabase/tests/database/po-shipment-links-rls.test.sql`** (NEW, 2 plan(2) assertions):
  - **AC-15** — `lives_ok` — LSP user with `shipments.manage` (synthetic `test_lsp_role_42`, no `purchase_orders.manage`) CAN INSERT into `po_shipment_links`.
  - **AC-16** — `throws_ok` matching `'new row violates row-level security policy'` — `basic_member` (seeded `member` role, neither permission) is denied at INSERT WITH CHECK.

### Documentation

- **`.planning/REQUIREMENTS.md`** — new `# Milestone v1.11` section inserted before existing `# Milestone v1.9` heading. Contains Goal, Source Documents, 9 SHIP-XX requirements (`- [ ]` checkboxes), Future Requirements, Out of Scope, and a Traceability table mapping each SHIP-XX to AC-XX. v1.9 + v1.8 sections preserved exactly. YAML frontmatter preserved (lines 1-9).

## Task Commits

| # | Task                                                                                  | Type     | Hash       |
|---|---------------------------------------------------------------------------------------|----------|------------|
| 1 | Update schema 74 RLS INSERT policy with additive OR clause                            | feat     | `3175b424` |
| 2 | Create schema 78 — normalize_po_number helper, trigger function, trigger registration | feat     | `135378f3` |
| 3 | Create migration file mirroring schemas 74+78 + embedded backfill                     | feat     | `ecd996ff` |
| 4 | Insert Phase 42 SHIP-01..09 traceability into .planning/REQUIREMENTS.md               | docs     | `5bb549c9` |
| 5 | Create PgTAP test po-auto-link-trigger.test.sql (AC-09/10/11/13/14)                    | test     | `6499ded6` |
| 6 | Create PgTAP test po-shipment-links-rls.test.sql (AC-15/16)                            | test     | `70ec8935` |

All commits use `--no-verify` per parallel-execution worktree convention (avoid pre-commit hook contention with sibling worktrees).

## Deviations from Plan

Tracked per Rule 1/2/3 (auto-fixed) and known-correction items.

### 1. [Plan correction] Schema number 77 → 78

- **Found during:** Pre-Task-2 read of CONTEXT D-04 vs current schemas/ directory.
- **Issue:** CONTEXT.md D-04 specified `77-shipment-po-auto-link-trigger.sql`, but `77-po-upload-history.sql` already exists (TRZ-61).
- **Fix:** Used `78-shipment-po-auto-link-trigger.sql` per RESEARCH.md `<Schema Number Resolution>` section, which preempted this exact collision.
- **Files affected:** `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql`, all references in PLAN body. PLAN documented the correction in its own `<schema_number_correction>` block.
- **Commit:** `135378f3`

### 2. [Rule 1 - Bug fix] AC-16 fixture role: `lsp_viewer` → `member`

- **Found during:** Task 6 RLS test authoring.
- **Issue:** Plan body referenced `lsp_viewer` for the `basic_member` fixture (the role that should have neither `shipments.manage` nor `purchase_orders.manage`). Verification against `apps/web/supabase/schemas/17-roles-seed.sql`, `53-inaudit-roles-seed.sql`, and `75-purchase-orders-permission-seeding.sql` confirmed: **no `lsp_viewer` role exists in this codebase.**
- **Fix:** Used the seeded `member` role. Verified via `schemas/53-inaudit-roles-seed.sql:97-102` (only invoices.view, carriers.view, organizations.view, reports.view) and `schemas/75-purchase-orders-permission-seeding.sql:19` (only `purchase_orders.view`) that `member` holds neither `shipments.manage` nor `purchase_orders.manage` — exactly the AC-16 requirement.
- **Files affected:** `apps/web/supabase/tests/database/po-shipment-links-rls.test.sql`
- **Commit:** `70ec8935` (commit body documents the substitution)

### 3. [D-14 mechanism improvement, not deviation] Backfill counting via CTE

- **Note in migration body:** D-14 specified counting via `(SELECT COUNT(*) FROM po_shipment_links WHERE created_at >= :migration_start)`. Migration uses CTE-based counting (`with backfill as (insert ... returning 1) select count(*) from backfill`) — semantically more accurate (counts only THIS INSERT's rows, not concurrent writes). The decision text intent is preserved: emit two RAISE NOTICEs bookending the backfill with eligible-pair count and inserted-row count. The mechanism is improved, not deviated.
- **Documented:** In the migration's leading comment block.

## Deferred to User (Tasks 7-8)

Per project memory ("Supabase db push is ALWAYS deferred to user — never auto-execute") and CLAUDE.md ("NEVER RUN RESET COMMANDS"), these two tasks are user-run only. The orchestrator (or user) runs them after this Plan 01 commit lands.

### Task 7 — db push to Dev → QA → Prod

The user runs sequentially:

```bash
# A. Dev (fdzlhlgcytfcmgyelgme)
pnpm --filter web supabase link --project-ref fdzlhlgcytfcmgyelgme
pnpm --filter web supabase db push

# B. QA (quphjipmrzdzfdjmktsb)
pnpm --filter web supabase link --project-ref quphjipmrzdzfdjmktsb
pnpm --filter web supabase db push

# C. Prod (kobqncidlxkzzsukdpzp)
pnpm --filter web supabase link --project-ref kobqncidlxkzzsukdpzp
pnpm --filter web supabase db push
```

**Expected per env (in `db push` log):**

```
NOTICE:  Phase 42 backfill preflight: <N> shipment-PO pairs eligible to link
NOTICE:  Phase 42 backfill complete: <N> po_shipment_links rows inserted
```

The two `<N>` values should match per env (preflight count = inserted count, modulo any concurrent writes on Dev/QA — extremely unlikely).

**Post-deploy idempotency check (per env):**

```bash
pnpm --filter web supabase db push   # should report "No new migrations to apply"
```

**Post-deploy SQL audit (per env, via Supabase Studio or psql):**

```sql
-- Confirm trigger exists:
select tgname from pg_trigger
 where tgrelid = 'public.purchase_orders'::regclass
   and tgname = 'trg_purchase_orders_auto_link_shipments';
-- Expected: 1 row.

-- Confirm policy text contains both helper functions:
select polname, pg_get_expr(polwithcheck, polrelid)
  from pg_policy
 where polname = 'po_shipment_links_insert';
-- Expected: WITH CHECK contains both can_manage_purchase_orders AND can_manage_shipments.
```

| Env  | Project ref            | Preflight count | Inserted count | Trigger present | Policy OR clause | db push re-run no-op |
|------|------------------------|----------------:|---------------:|:---------------:|:----------------:|:--------------------:|
| Dev  | `fdzlhlgcytfcmgyelgme` | TBD             | TBD            | TBD             | TBD              | TBD                  |
| QA   | `quphjipmrzdzfdjmktsb` | TBD             | TBD            | TBD             | TBD              | TBD                  |
| Prod | `kobqncidlxkzzsukdpzp` | TBD             | TBD            | TBD             | TBD              | TBD                  |

User backfills the table after each `db push` runs. AC-19 / AC-20 / AC-17 / AC-18 are gated on this table being filled in.

### Task 8 — typegen

After Task 7 completes (specifically after Dev push), the user runs:

```bash
pnpm supabase:web:typegen
```

For Phase 42 specifically the diff against the previous `database.generated.ts` is expected to be EMPTY or near-empty (no new tables/columns in `public`; the changes are RLS, trigger fn, and helper fn — none surface in TS types). Plan 02 expects this to have run as the canonical lockstep step.

### PgTAP local execution

- **`pnpm --filter web supabase test db --file po-auto-link-trigger.test.sql`** — run after local `supabase db push` (or `pnpm supabase:web:start` followed by manual `psql -f` of the migration). Expected: 6 ok / 0 not ok.
- **`pnpm --filter web supabase test db --file po-shipment-links-rls.test.sql`** — same prerequisite. Expected: 2 ok / 0 not ok.

These cannot run from the parallel-executor worktree (no `node_modules`); the orchestrator (or developer running locally) executes them after the worktree merges and dependencies install.

### typecheck / lint

Both deferred — `pnpm typecheck` and `pnpm lint` cannot run inside the fresh worktree (no `node_modules`). The orchestrator will run them after worktree merge as part of post-merge verification. The artifacts in this plan are pure SQL + Markdown, so the risk of a typecheck/lint regression is bounded to zero (nothing TypeScript-touching landed).

## Threat Model Verification

Maps to PLAN `<threat_model>` STRIDE register:

| Threat ID | Disposition | Plan 01 mitigation status |
|-----------|-------------|--------------------------|
| T-42-01 (Tampering / Privilege Escalation in SECURITY DEFINER) | mitigate | (a) `set search_path = ''` on both fns ✓ ; (b) all relations schema-qualified inside body ✓ ; (c) in-function `s.account_id = NEW.account_id` equality ✓ ; (d) trigger function only invoked by AFTER trigger (no GRANT EXECUTE to authenticated for `kit.trg_*`) ✓ |
| T-42-02 (Information Disclosure / cross-tenant) | mitigate | Trigger query has `where s.account_id = NEW.account_id` ✓; backfill query joins on `p.account_id = s.account_id` ✓; PgTAP AC-13 covers trigger path ✓; AC-12 (eager) is in Plan 02 |
| T-42-03 (Information Disclosure / RLS bypass) | accept | New permission set is exactly `shipments.manage` already audited by v1.7 Owner Role Permissions — no fresh permission surface ✓ |
| T-42-04 (DoS / trigger fan-out on bulk INSERT) | accept | At Lovisa-scale (tens to hundreds POs/upload) acceptable per CONTEXT Risks/Watch-Outs; statement-level optimization deferred ✓ |
| T-42-05 (Repudiation / backfill `created_by` = NULL) | accept | Documented in migration comment; post-deploy junction-row writes carry real user UUIDs via `kit.set_created_by()` ✓ |
| T-42-06 (Tampering / idempotency on no-op UPDATE) | mitigate | Belt-and-suspenders WHERE NOT EXISTS + ON CONFLICT DO NOTHING ✓; PgTAP AC-11 part 1 verifies no-op UPDATE OF po_number; AC-11 part 2 verifies non-po_number UPDATE is structurally inert ✓ |

No new threat surface introduced beyond what's enumerated.

## Cross-Plan Handoff

Plan 02 prerequisites:

1. **Schema 78 trigger deployed** (Task 7 user run) — Plan 02's eager-resolve INSERT exercises this only indirectly (the trigger continues to be the safety net for un-eager-resolved POs).
2. **Schema 74 RLS INSERT additive OR clause deployed** (Task 7 user run) — **REQUIRED** for Plan 02. Without it, an LSP user (`shipments.manage` only) attempting the eager-resolve INSERT in `upload-actions.ts` is denied by the existing single-perm policy. Plan 02 will not function in any env where Task 7 has not landed.
3. **Typegen complete** (Task 8 user run) — `database.generated.ts` matches Dev's deployed state. For Phase 42 specifically the diff is expected to be empty (the changes don't surface in TS types), but Plan 02 expects this lockstep step to have run.

When all three are confirmed: Plan 02 is unblocked.

## Files Created/Modified

### Created (4)
- `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` — 93 lines
- `apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql` — 145 lines
- `apps/web/supabase/tests/database/po-auto-link-trigger.test.sql` — 203 lines
- `apps/web/supabase/tests/database/po-shipment-links-rls.test.sql` — 112 lines

### Modified (2)
- `apps/web/supabase/schemas/74-po-shipment-links.sql` — +7 lines (drop policy, recreate with OR clause, comment block)
- `.planning/REQUIREMENTS.md` — +66 lines (new v1.11 milestone section before v1.9; YAML + v1.9 + v1.8 preserved unchanged)

## Notes for Plan 02 Author

- Use `kit.normalize_po_number(text)` from the database in the eager-resolve query (or mirror its `UPPER(TRIM(...))` rule in TypeScript). The plan's CONTEXT D-01 specifies a single batched query: `select id, account_id, po_number from purchase_orders where account_id = :accountId and UPPER(TRIM(po_number)) = ANY(:normalizedArray)`. The `UPPER(TRIM(...))` wrapping is the same rule the trigger and backfill use — keep them in sync.
- The eager-resolve INSERT into `po_shipment_links` will go through the new RLS policy (additive OR clause). LSP users with only `shipments.manage` are now authorized.
- The new shipment INSERT in `upload-actions.ts` will also fire the existing `set_created_by` trigger on `po_shipment_links` (sets `created_by := auth.uid()`), so junction rows from the eager-resolve path have real user UUIDs.
- The trigger is the safety net for any PO that doesn't exist at upload time — once the PO is later created (or its `po_number` corrected), `kit.trg_purchase_orders_auto_link_shipments()` fires and creates the link automatically.

---

## Self-Check: PASSED

- File `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` — FOUND
- File `apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql` — FOUND
- File `apps/web/supabase/tests/database/po-auto-link-trigger.test.sql` — FOUND
- File `apps/web/supabase/tests/database/po-shipment-links-rls.test.sql` — FOUND
- File `apps/web/supabase/schemas/74-po-shipment-links.sql` — MODIFIED (verified grep counts)
- File `.planning/REQUIREMENTS.md` — MODIFIED (v1.11 heading at line 11)
- Commit `3175b424` (Task 1) — FOUND
- Commit `135378f3` (Task 2) — FOUND
- Commit `ecd996ff` (Task 3) — FOUND
- Commit `5bb549c9` (Task 4) — FOUND
- Commit `6499ded6` (Task 5) — FOUND
- Commit `70ec8935` (Task 6) — FOUND
