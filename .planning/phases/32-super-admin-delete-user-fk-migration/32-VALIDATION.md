---
phase: 32
slug: super-admin-delete-user-fk-migration
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-04-18
---

# Phase 32 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. DDL-only phase: validation is catalog-state + PgTAP + per-env smoke.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | pgTAP (with `basejump-supabase_test_helpers` v0.0.6) |
| **Config file** | none — auto-bootstraps via `apps/web/supabase/tests/database/00000-dbdev.sql` |
| **Quick run command** | `pnpm --filter web supabase:test` |
| **Full suite command** | `pnpm supabase:web:test` |
| **Test directory** | `apps/web/supabase/tests/database/` |
| **Estimated runtime** | < 30 seconds locally |

---

## Sampling Rate

- **After every task commit:** `pnpm --filter web supabase:test` (PgTAP suite — full suite runs fast enough to be the "quick" loop)
- **After every plan wave:** Same full suite; additionally `supabase db diff` against dev DB to confirm no unintended drift
- **Before `/gsd-verify-work`:** Full PgTAP suite green AND per-env deploy gate passes (Dev → QA → Prod)
- **Max feedback latency:** ~30 seconds for local PgTAP; per-env smoke adds 1–2 min per environment

---

## Per-Task Verification Map

> Mirrors 32-01-PLAN.md final task list (11 tasks). Each row maps a task ID to its wave, requirement coverage, threat reference, test type, and automated verify command.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 32-01-01 | 01 | 0 | USR-03 | T-32-03 | Discovery query enumerates authoritative FK list from live Dev DB; replaces stale hand-list | manual (query output) | `test -f .planning/phases/32-super-admin-delete-user-fk-migration/32-DISCOVERY-FKS.md` | ✅ (query text in plan) | ⬜ pending |
| 32-01-02 | 01 | 0 | USR-05 | — | Pre-migration `pnpm typecheck` baseline captured for post-typegen diff | unit (exit-code capture) | `test -s .planning/phases/32-super-admin-delete-user-fk-migration/32-TYPECHECK-BASELINE.txt` | ✅ | ⬜ pending |
| 32-01-03 | 01 | 1 | USR-01, USR-02, USR-04, USR-05 | T-32-02, T-32-03, T-32-05 | Migration file enumerates per-column ALTER + D-07 assertion; zero new CASCADEs; zero phantom refs | unit (file content grep) | `ls apps/web/supabase/migrations/*_super_admin_delete_user_fk.sql \| head -1 \| xargs -I{} grep -c "c.confdeltype in ('a', 'r')" {}` | ❌ W0 | ⬜ pending |
| 32-01-04 | 01 | 1 | USR-05 | T-32-04 | Schema snapshot files (12 per D-12) updated in same commit as migration | manual review + grep | `grep -l "references auth.users on delete set null" apps/web/supabase/schemas/03-accounts.sql apps/web/supabase/schemas/67-shipment-documents-core.sql apps/web/supabase/schemas/61-rate-card-approval-workflow.sql` | ❌ W0 | ⬜ pending |
| 32-01-05 | 01 | 2 | USR-01, USR-02, USR-04, USR-05 | T-32-03 | `supabase db push` against local exits 0; D-07 predicate returns 0; db diff clean on 12 files | integration (local apply) | `psql "postgres://postgres:postgres@localhost:54322/postgres" -tAc "select count(*) from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace where c.contype='f' and c.confrelid='auth.users'::regclass and n.nspname='public' and c.confdeltype in ('a','r');"` | ❌ W0 | ⬜ pending |
| 32-01-06 | 01 | 2 | USR-01, USR-02, USR-04 | T-32-02, T-32-05 | PgTAP test file covers CASCADE, SET NULL, happy-path, catalog assertion (4 classes) | unit (file content grep) | `test -f apps/web/supabase/tests/database/super-admin-delete-user-fk.test.sql` | ❌ W0 | ⬜ pending |
| 32-01-07 | 01 | 2 | USR-01, USR-02, USR-04 | T-32-02, T-32-03, T-32-05 | Full PgTAP suite green after migration applied locally — BLOCKING gate before any deploy | unit + integration | `pnpm supabase:web:test` | ❌ W0 | ⬜ pending |
| 32-01-08 | 01 | 2 | USR-05 | T-32-04 | `pnpm supabase:web:typegen` regenerates types (both files); 5 nullability flips verified; atomic commit | unit (grep on regenerated file) | `grep -c "uploaded_by: string \| null" apps/web/lib/database.types.ts` | ❌ W0 | ⬜ pending |
| 32-01-09 | 01 | 3 | USR-05 | T-32-01 | `supabase db push` against Dev succeeds + admin-UI smoke delete | integration (per-env deploy) | `cd apps/web && supabase db diff 2>&1 \| head -20` (after `supabase link --project-ref fdzlhlgcytfcmgyelgme && supabase db push`) | ❌ W0 | ⬜ pending |
| 32-01-10 | 01 | 3 | USR-05 | T-32-01 | `supabase db push` against QA succeeds + admin-UI smoke delete | integration (per-env deploy) | `cd apps/web && supabase db diff 2>&1 \| head -20` (after `supabase link --project-ref quphjipmrzdzfdjmktsb && supabase db push`) | ❌ W0 | ⬜ pending |
| 32-01-11 | 01 | 3 | USR-05 | T-32-01 | `supabase db push` against Prod succeeds + admin-UI smoke delete + ROADMAP update | integration (per-env deploy) | `cd apps/web && supabase db diff 2>&1 \| head -20` (after `supabase link --project-ref kobqncidlxkzzsukdpzp && supabase db push`) | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Validation Layers (DDL-Phase Specific)

| Layer | What it validates | Mechanism |
|-------|-------------------|-----------|
| Unit (PgTAP class 4) | Constraint catalog matches the migration's intent (zero `NO ACTION`/`RESTRICT` remaining) | Catalog-assertion test — fails if any `NO ACTION`/`RESTRICT` FK to `auth.users` remains in `public.*` |
| Unit (PgTAP class 1) | CASCADE FKs cascade-delete dependents | Insert + delete + count assertion, in a BEGIN/ROLLBACK |
| Unit (PgTAP class 2) | SET NULL FKs null the column and preserve the row | Insert + delete + `is_null()` + `isnt_empty()` assertion |
| Integration (PgTAP class 3) | End-to-end: a multi-class user delete succeeds without SQLSTATE 23503 | Single test user with rows in 5+ representative tables; delete; assert no error and correct end-state |
| Integration (per-env) | Migration applies cleanly to a real Supabase project | `supabase db push` exit 0 + manual admin-UI delete smoke per env |
| Regression (permanent) | Any future FK added without `ON DELETE` action breaks `pnpm supabase:web:test` | Test class 4 stays in repo permanently — effectively a CI lint until the deferred linter ships |

---

## Wave 0 Requirements

- [ ] **Discovery query** — run `pg_constraint` query against Dev DB; capture output as input to D-03 per-column table. Replaces hand-curated CONTEXT.md list (authoritative source).
- [ ] **`pnpm typecheck` baseline** — capture pre-migration typecheck output; after migration + typegen, diff to identify files broken by `*_by` columns becoming nullable. (Fixes out-of-scope per CONTEXT.md; triage in-scope.)
- [ ] **`apps/web/supabase/tests/database/super-admin-delete-user-fk.test.sql`** — create from scratch; covers USR-01, USR-02, USR-04.
- [ ] Framework install: NOT NEEDED (pgTAP + basejump helpers already wired via `00000-dbdev.sql`).

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Admin-UI delete smoke in Dev | USR-05 | Requires real admin UI session + live Supabase env; not reproducible in PgTAP | (1) Admin UI → create disposable test user. (2) Admin UI → delete test user. (3) Confirm success toast + user no longer in admin list. (4) Check server logs show no 23503 error. |
| Admin-UI delete smoke in QA | USR-05 | Same as above | Same steps against QA admin UI |
| Admin-UI delete smoke in Prod | USR-05 | Same as above, against live production data | Same steps against Prod admin UI; disposable test user only. |
| `supabase db diff` review post-migration | USR-05 | Human must confirm no unexpected drift beyond FK-action changes | Run `supabase db diff` from `apps/web/`; review that only expected `ON DELETE` + `DROP NOT NULL` lines appear |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (discovery query, typecheck baseline, PgTAP file)
- [x] No watch-mode flags
- [x] Feedback latency < 30s (local PgTAP) + 1–2 min/env (deploy smokes)
- [x] `nyquist_compliant: true` set in frontmatter (plan-time compliance — every task has an `<automated>` command)

**Note on `wave_0_complete`:** Stays `false` at plan time. Wave 0 artifacts (`32-DISCOVERY-FKS.md`, `32-TYPECHECK-BASELINE.txt`) are produced at execution time by Tasks 32-01-01 and 32-01-02. Flipped to `true` by the executor after both Wave 0 tasks commit.

**Approval:** pending
