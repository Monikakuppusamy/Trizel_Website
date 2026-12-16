# Phase 32: Super Admin Delete User FK Migration - Research

**Researched:** 2026-04-18
**Domain:** PostgreSQL DDL migration — foreign-key ON DELETE actions on `auth.users(id)` references
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Per-Column Policy Approach**
- **D-01:** Planner produces the per-column policy table in `32-01-PLAN.md` by applying the heuristic in **D-02** to every column enumerated in the debug artifact (and any additional `auth.users(id)` FKs in `public.*` it discovers via `pg_constraint`). User approves the table once at the PLAN stage rather than walking columns individually here.
- **D-02:** Heuristic the planner MUST apply, in this order:
  1. **Audit / history / metadata columns** (`created_by`, `updated_by`, `reviewed_by`, `changed_by`, `deleted_by`, `uploaded_by`, and `user_id` on `*_audit_trail` / `*_comments` / `*_validations` style tables) → **`ON DELETE SET NULL`**. If currently `NOT NULL`, also drop the `NOT NULL` constraint.
  2. **Ownership / personal-association columns** where the owning row is meaningless without the user → **`ON DELETE CASCADE`**. (In this codebase: `accounts.primary_owner_user_id`, `accounts_memberships.user_id`, `invitations.invited_by`, `one_time_tokens.user_id` — already CASCADE; verify and leave alone.)
  3. **Default for ambiguous columns** → **`ON DELETE SET NULL`** (data-preserving). Flag with "ambiguous — defaulted to SET NULL".
- **D-03:** Per-column rationale recorded in `32-01-PLAN.md` as a markdown table: `schema.table.column | current FK action | new FK action | NOT NULL change | rationale`.

**NOT NULL Columns**
- **D-04:** All four currently-NOT-NULL `auth.users` references — `public.invoice_audit_trail.user_id`, `public.rate_card_comments.user_id`, `public.shipment_documents.uploaded_by`, `public.invoice_discrepancies.user_id` — get **drop NOT NULL + ON DELETE SET NULL**. Audit/forensic trail integrity wins over identity. **NOTE: research has uncovered conflicts and additions — see "Conflicts with CONTEXT.md" section below.**
- **D-05:** `public.invoice_discrepancies.user_id` (older `50-inaudit-core.sql`) vs `public.invoice_validations.reviewed_by` (newer `52-inaudit-core-fixed.sql`) — debug artifact flagged "verify vs 52-fixed". Planner confirms which schema is live in production and applies the FK change to the live one only. **NOTE: see "Conflicts with CONTEXT.md" — there is no `invoice_discrepancies` table.**

**Migration Shape**
- **D-06:** Hand-enumerated `ALTER TABLE ... DROP CONSTRAINT / ADD CONSTRAINT` per column for every FK in the per-column table from D-03. One statement per column, grouped by table, in a single transaction.
- **D-07:** **Plus** an assertion query at the end of the migration that fails if any FK to `auth.users(id)` in `public.*` still has `NO ACTION` or `RESTRICT`. Verbatim query in CONTEXT.md.

**Test Coverage**
- **D-08:** Class-based PgTAP tests in `apps/web/supabase/tests/database/super-admin-delete-user-fk.test.sql`:
  1. CASCADE behavior test (representative tables)
  2. SET NULL behavior test (representative tables)
  3. Happy-path integration test (every class)
  4. Constraint assertion test (same query as D-07)
- **D-09:** Use existing `basejump-supabase_test_helpers` patterns from `apps/web/supabase/tests/admin-account-creation.test.sql`. Wrap each test in `BEGIN`/`ROLLBACK`.

**Deploy**
- **D-10:** Sequential `supabase db push` against Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), Prod (`kobqncidlxkzzsukdpzp`). Per-env smoke check: create disposable test user → delete via admin UI.
- **D-11:** No maintenance window; metadata-only DDL.

**Schema Snapshot**
- **D-12:** After migration written, schema files in `apps/web/supabase/schemas/` updated in same commit so each FK column declaration carries new `ON DELETE` action and any dropped `NOT NULL`. Files: `03-accounts.sql`, `05-memberships.sql`, `50-inaudit-core.sql`, `52-inaudit-core-fixed.sql`, `55-inaudit-seed-data.sql`, `61-rate-card-approval-workflow.sql`, `62-ai-token-tracking.sql`, `63-shipment-tracking-core.sql`, `66-master-bills.sql`, `67-shipment-documents-core.sql`, `70-purchase-orders-core.sql`, `74-po-shipment-links.sql`, plus any others surfaced by the assertion query.

### Claude's Discretion

- Exact migration file timestamp suffix (`super_admin_delete_user_fk` is fine).
- One `ALTER TABLE` per table vs one per column.
- PgTAP plan numbers and test naming.
- Whether the assertion query (D-07) is a shared helper function or inlined in the migration's DO block.

### Deferred Ideas (OUT OF SCOPE)

- Soft-delete workflow for `auth.users` (`deleted_at` column + filtering views).
- Type-to-confirm UX on admin delete.
- CI lint check that fails when new `auth.users(id)` FKs lack explicit `ON DELETE`.
- Backfill / cleanup of pre-existing orphan rows.
- UI fallback display for SET NULL'd `*_by` columns.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| USR-01 | Super Admin hard-delete of `auth.users` row succeeds for a user with rows in every class of dependent table — no SQLSTATE 23503. | Standard Stack (DDL ALTER), Architecture Patterns (single-transaction per-table ALTER), PgTAP test class 3 (happy-path integration), Transitive Cascade Map. |
| USR-02 | Every FK in `public.*` referencing `auth.users(id)` has explicit `ON DELETE` action — verified by `pg_constraint` query returning zero `NO ACTION`/`RESTRICT`. | Code Examples (assertion query verbatim), Don't Hand-Roll (use `pg_constraint` not hand list), PgTAP test class 4 (constraint assertion). |
| USR-03 | Per-column policy decisions recorded in plan with rationale. | Architecture Patterns (per-column rationale table), Heuristic in D-02. |
| USR-04 | PgTAP tests cover CASCADE behavior, SET NULL behavior, and no-orphan-rows; suite exits 0. | PgTAP infrastructure section (basejump-supabase_test_helpers, BEGIN/ROLLBACK pattern, `tests.create_supabase_user`, `pnpm supabase:web:test`). |
| USR-05 | Migration applies cleanly via `supabase db push` in Dev/QA/Prod; schema snapshot updated. | Standard Stack (`supabase db push`), Architecture Patterns (per-env deploy via `supabase link --project-ref`), Schema Snapshot Workflow. |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

The following directives from `CLAUDE.md` are non-negotiable. The plan MUST honor them:

- **NEVER run `pnpm supabase:web:reset` or `pnpm supabase:web:db:reset`** — both are data-destructive on the local database.
- **Migration workflow:** `pnpm --filter web supabase migration new <descriptive_name>` to create the file; write SQL; `pnpm --filter web supabase db push` to apply locally; `pnpm supabase:web:typegen` to regenerate types.
- **Migrations vs seed data:** Migration files contain ONLY DDL. No `INSERT` of test/sample data. (This phase is pure DDL — fine.)
- **Always enable RLS on new tables.** (No new tables in this phase, but verify if any added.)
- **Use existing helper functions** — do not recreate `is_account_owner`, `has_role_on_account`, `is_super_admin`, etc.
- **Type generation must run after schema change** so `apps/web/lib/database.types.ts` and `packages/supabase/src/database.types.ts` reflect the new column nullability.

## Summary

This is a **pure DDL migration phase** — no application code, no business logic, no new tables. The technical task is well-defined: replace the implicit `NO ACTION` (default) FK action on every `public.*` column referencing `auth.users(id)` with an explicit `ON DELETE CASCADE` or `ON DELETE SET NULL`, and drop the `NOT NULL` constraint on the four (actually six — see below) NOT NULL columns so they tolerate the SET NULL action.

The standard Postgres approach is `ALTER TABLE ... DROP CONSTRAINT ... ADD CONSTRAINT ... REFERENCES auth.users(id) ON DELETE SET NULL`. Postgres does not support modifying an existing constraint's `ON DELETE` action in a single statement — you must drop and re-add. This is a metadata-only operation: no table rewrite, no row scan beyond the constraint validation (which is satisfied by definition since the FK was already valid).

**Primary recommendation:** Drive the migration's content from `pg_constraint` introspection (D-07's assertion query), not from a hand-curated list. The schema files in `apps/web/supabase/schemas/` are demonstrably stale relative to the live database (e.g., `invoice_audit_trail.user_id` was already made nullable by migration `20251129032259_fix_audit_trail_user_id.sql` but the schema files still show `not null`). Hand enumeration **WILL miss columns**. The assertion query is the source of truth.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| FK constraint redefinition | Database (Postgres DDL) | — | This phase is exclusively DDL; no app-tier work. |
| Constraint enumeration / verification | Database (`pg_constraint`) | — | Source of truth for "which FKs exist with which actions" lives in catalog tables, not app code. |
| Test execution | Database (PgTAP via `supabase db test`) | — | All assertions run inside Postgres transactions via `*.test.sql`. |
| Migration deploy | CLI tooling (`supabase db push`) | CI/CD (manual per-env) | Sequential per-env push; project-ref linking gates each environment. |
| Type-generation propagation | Build tooling (`supabase gen types typescript`) | Frontend Server (TS compiler) | Generated types live in `apps/web/lib/database.types.ts` + `packages/supabase/src/database.types.ts`; consumed at build time. |
| Smoke verification | Browser / Admin UI | API (`supabase.auth.admin.deleteUser`) | The post-deploy human smoke is a click in the admin UI; failure surfaces via the already-shipped error logging in `AdminAuthUserService`. |

## Standard Stack

### Core (already in repo — no installs needed)

| Tool | Version | Purpose | Why Standard |
|------|---------|---------|--------------|
| Supabase CLI | (whatever the dev has installed; per `apps/web/package.json` script `"supabase": "supabase"`) | Migration file creation, local apply, project linking, prod push, db test runner | Official tooling; the only sanctioned way to push migrations to managed Supabase projects. [VERIFIED: `apps/web/package.json` lines 17-30] |
| PostgreSQL | 17 (per `apps/web/supabase/config.toml:21` `major_version = 17`) | Target database | Locked by Supabase project config. [VERIFIED: `apps/web/supabase/config.toml:21`] |
| pgTAP | (auto-installed by `00000-dbdev.sql`) | Test framework | Industry-standard SQL test harness; already wired into existing test suite. [VERIFIED: `apps/web/supabase/tests/database/00000-dbdev.sql:1-58`] |
| basejump-supabase_test_helpers | 0.0.6 (`create extension "basejump-supabase_test_helpers" version '0.0.6'`) | Helpers for `tests.create_supabase_user`, `tests.get_supabase_uid`, `tests.authenticate_as` | Used in every existing test file. [VERIFIED: grep across `apps/web/supabase/tests/database/`] |
| `pg_constraint` (Postgres catalog) | n/a (built-in) | Enumerate FKs and their `confdeltype` ('a'=NO ACTION, 'r'=RESTRICT, 'c'=CASCADE, 'n'=SET NULL, 'd'=SET DEFAULT) | Authoritative source for actual FK state in the live DB. [CITED: https://www.postgresql.org/docs/17/catalog-pg-constraint.html] |

### Supporting

| Tool | Purpose | When to Use |
|------|---------|-------------|
| `supabase db diff` (`pnpm --filter web supabase:db:diff`) | Generate a migration file from schema-file edits | Modify-existing flow per `apps/web/supabase/AGENTS.md`. Optional here since migration is hand-written. |
| `supabase gen types typescript --local` | Regenerate `database.types.ts` after schema change | Run via `pnpm supabase:web:typegen` AFTER migration applied locally. |
| `pnpm supabase:web:test` | Run the entire `*.test.sql` suite | Local test execution; runs `supabase db test`. [VERIFIED: `package.json` line 5] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Hand-enumerated `ALTER TABLE` per column (D-06) | A single `DO $$ ... $$` block that loops over `pg_constraint` rows and dynamically generates ALTER statements | Loop is more concise and self-correcting against new FKs added between research and ship. Hand list is more reviewable in PR diff and traceable to the per-column rationale table. **Honor D-06: hand-enumerate, but USE the assertion query (D-07) as the safety net.** |
| `supabase db push` (per-env) | GitHub Actions workflow `.github/workflows/supabase-deploy.yml` exists | Workflow exists but per `MULTI_ENV_SETUP_GUIDE.md` the documented manual flow is `supabase link --project-ref X && supabase db push`. CI workflow may not be wired for every env; manual is the safer choice for a one-off FK migration. |

**No new packages need to be installed.** Everything required is already present.

**Version verification:** All tooling is workspace-pinned via `pnpm`. The `supabase` CLI version is whatever the operator has globally installed; it should be ≥ 1.x. No `npm view` needed.

## Architecture Patterns

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                      Phase 32 Execution Flow                         │
└─────────────────────────────────────────────────────────────────────┘

   Author writes ──┐
                   ▼
   ┌──────────────────────────────────────┐
   │  apps/web/supabase/migrations/       │
   │  <ts>_super_admin_delete_user_fk.sql │
   │                                      │
   │  • DROP / ADD CONSTRAINT per FK      │
   │  • DROP NOT NULL on 6 columns        │
   │  • Final DO $$ assertion (D-07)      │
   └──────────────┬───────────────────────┘
                  │
                  │ pnpm --filter web supabase db push (LOCAL)
                  ▼
        ┌──────────────────────┐         ┌─────────────────────────┐
        │  Local Postgres 17   │ ◄────── │ apps/web/supabase/      │
        │  (dev DB)            │         │ schemas/*.sql (updated  │
        │                      │         │ in same commit per D-12)│
        └──────┬───────────────┘         └─────────────────────────┘
               │
               │ pnpm supabase:web:typegen
               ▼
   ┌──────────────────────────────────────┐
   │  apps/web/lib/database.types.ts      │
   │  packages/supabase/src/              │
   │     database.types.ts                │
   │  (regenerated; *_by cols flip to     │
   │   string|null where NOT NULL was     │
   │   dropped — see "Type Surface Area") │
   └──────────────┬───────────────────────┘
                  │
                  │ pnpm supabase:web:test (PgTAP suite)
                  ▼
   ┌──────────────────────────────────────┐
   │  apps/web/supabase/tests/database/   │
   │   super-admin-delete-user-fk.test.sql│
   │                                      │
   │  Test 1: CASCADE behavior            │
   │  Test 2: SET NULL behavior           │
   │  Test 3: Happy-path delete           │
   │  Test 4: pg_constraint assertion     │
   └──────────────┬───────────────────────┘
                  │
                  │ supabase link --project-ref <DEV>
                  │ supabase db push
                  ▼
            ┌──────────┐  smoke   ┌──────────┐  smoke   ┌──────────┐
            │   DEV    │─────────▶│    QA    │─────────▶│   PROD   │
            │fdzlhl... │          │quphji... │          │kobqnc... │
            └──────────┘          └──────────┘          └──────────┘
                  │                     │                     │
                  ▼                     ▼                     ▼
            Admin UI:           Admin UI:           Admin UI:
            create test user    create test user    create test user
            → delete            → delete            → delete
            → assert no 23503   → assert no 23503   → assert no 23503
```

### Recommended Project Structure

```
apps/web/supabase/
├── migrations/
│   └── <YYYYMMDDHHMMSS>_super_admin_delete_user_fk.sql   # NEW
├── schemas/
│   ├── 03-accounts.sql                                   # EDITED
│   ├── 05-memberships.sql                                # EDITED
│   ├── 29-subcontractor-charge-code-markups.sql          # EDITED
│   ├── 50-inaudit-core.sql                               # EDITED
│   ├── 52-inaudit-core-fixed.sql                         # EDITED
│   ├── 55-inaudit-seed-data.sql                          # EDITED
│   ├── 61-rate-card-approval-workflow.sql                # EDITED
│   ├── 62-ai-token-tracking.sql                          # EDITED
│   ├── 63-shipment-tracking-core.sql                     # EDITED
│   ├── 66-master-bills.sql                               # EDITED
│   ├── 67-shipment-documents-core.sql                    # EDITED
│   ├── 70-purchase-orders-core.sql                       # EDITED
│   └── 74-po-shipment-links.sql                          # EDITED
└── tests/database/
    └── super-admin-delete-user-fk.test.sql               # NEW
```

### Pattern 1: Drop + Re-add FK Constraint

**What:** Postgres has no `ALTER TABLE ... ALTER CONSTRAINT ... ON DELETE ...` syntax. To change `ON DELETE` action, you must `DROP CONSTRAINT` and `ADD CONSTRAINT`. Drop-and-re-add inside a single transaction is atomic; no window where the FK is missing visible to other sessions.
**When to use:** Always, for changing FK actions on an existing constraint.
**Example:**
```sql
-- Source: postgres docs (https://www.postgresql.org/docs/17/sql-altertable.html)
-- and existing migration 20251129031238_fix_validation_audit_log_cascade.sql

ALTER TABLE public.invoice_audit_trail
  DROP CONSTRAINT IF EXISTS invoice_audit_trail_user_id_fkey;

ALTER TABLE public.invoice_audit_trail
  ADD CONSTRAINT invoice_audit_trail_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;
```

**Important:** The default constraint name for an inline `references auth.users` declaration is `<table>_<column>_fkey`. Use `\d+ <table>` in psql or query `pg_constraint` to confirm the live name. The `IF EXISTS` guard tolerates name drift.

### Pattern 2: Drop NOT NULL Before Setting SET NULL

**What:** A column with `NOT NULL` cannot accept SET NULL. Must drop NOT NULL first.
**When to use:** Every NOT NULL column getting `ON DELETE SET NULL`.
**Example:**
```sql
-- Source: existing migration 20251129032259_fix_audit_trail_user_id.sql
ALTER TABLE public.invoice_audit_trail
  ALTER COLUMN user_id DROP NOT NULL;

-- Then drop + re-add the FK with SET NULL
ALTER TABLE public.invoice_audit_trail
  DROP CONSTRAINT IF EXISTS invoice_audit_trail_user_id_fkey;

ALTER TABLE public.invoice_audit_trail
  ADD CONSTRAINT invoice_audit_trail_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.invoice_audit_trail.user_id IS
  'User who performed the action. NULL after that user is deleted; NULL also for service-role/Edge Function operations.';
```

### Pattern 3: Migration-Level Assertion via DO $$

**What:** Final defensive check at the end of the migration that fails the migration if any `public.*` FK to `auth.users(id)` still has implicit action.
**When to use:** Always, per D-07. Belt-and-suspenders against missing a column.
**Example:** verbatim from CONTEXT.md D-07 — a `DO $$ ... $$` block querying `pg_constraint` for `c.confdeltype in ('a', 'r')` where `c.confrelid = 'auth.users'::regclass` and `n.nspname = 'public'`. Raises exception if `bad_count > 0`.

### Pattern 4: Per-Env Deploy Sequence

**What:** Sequential `supabase link --project-ref <REF> && supabase db push` for Dev → QA → Prod.
**When to use:** Per D-10 / USR-05.
**Example:** From `apps/web/package.json:28` and `docs/MULTI_ENV_SETUP_GUIDE.md:34-42`:
```bash
# Dev
cd apps/web
supabase link --project-ref fdzlhlgcytfcmgyelgme
supabase db push

# QA — repeat
supabase link --project-ref quphjipmrzdzfdjmktsb
supabase db push

# Prod — repeat
supabase link --project-ref kobqncidlxkzzsukdpzp
supabase db push
```
Each `link` call updates `.supabase/.temp/project-ref` locally — only one project is "linked" at a time. Push is non-interactive; it lists pending migrations and applies them. Authentication is handled by `supabase login` (one-time) or `SUPABASE_ACCESS_TOKEN` env var. **Documented in repo at `docs/MULTI_ENV_SETUP_GUIDE.md` lines 31-42.**

### Pattern 5: PgTAP Test with `BEGIN / ROLLBACK` and `basejump-supabase_test_helpers`

**What:** Each `*.test.sql` file is wrapped in `begin ... rollback`. Inside the transaction, the test installs `basejump-supabase_test_helpers`, creates users via `tests.create_supabase_user('label', 'email')`, gets their UUIDs via `tests.get_supabase_uid('label')`, switches identity via `tests.authenticate_as('label')`, runs assertions via `select ok(...)`, `select is(...)`, `select throws_ok(...)`, and ends with `select * from finish()` then `rollback`.
**When to use:** Every test file in `apps/web/supabase/tests/database/`.
**Example:** [VERIFIED: `apps/web/supabase/tests/database/owner-role-rls.test.sql:1-25`]
```sql
BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(N);  -- where N is the number of assertions

select tests.create_supabase_user('test_user_label', 'test@example.com');
-- ... setup, assertions ...

select * from finish();
ROLLBACK;
```

**Critical for this phase:** `DELETE FROM auth.users WHERE id = tests.get_supabase_uid('label')` IS allowed inside the BEGIN/ROLLBACK — Postgres permits direct DELETE on `auth.users`. The trigger `on_auth_user_created` (which calls `kit.setup_new_user`) fires on INSERT only, not DELETE. The trigger that auto-creates a personal account from `auth.users` insert IS a concern for setup (it creates accounts you didn't ask for), but `tests.create_supabase_user` already accounts for this. Direct `DELETE FROM auth.users WHERE id = ...` exercises the FK CASCADE / SET NULL behavior identically to `auth.admin.deleteUser()` because `auth.admin.deleteUser` ultimately performs the same SQL DELETE.

**Do NOT** use `auth.admin.delete_user` PL/pgSQL function inside a PgTAP test — there is no such SQL-callable function; `auth.admin.deleteUser()` is a Supabase Admin API method (Node SDK), not Postgres SQL. Direct `DELETE FROM auth.users` is the only PgTAP-compatible mechanism.

### Anti-Patterns to Avoid

- **Don't try to modify an existing constraint's ON DELETE action without DROP+ADD.** Postgres doesn't support it. `ALTER TABLE ... ALTER CONSTRAINT` only changes deferrability, not action.
- **Don't omit the `IF EXISTS` clause on the DROP CONSTRAINT.** The constraint name in prod may differ from the schema-file declaration if a manual migration ever renamed it. `IF EXISTS` makes the migration idempotent and tolerant of name drift.
- **Don't hand-curate the column list and skip the `pg_constraint` assertion.** The schema files are stale (proven by `invoice_audit_trail.user_id` already having NOT NULL dropped via prior migration). The assertion query is the only authoritative source.
- **Don't try to use `auth.admin.deleteUser()` inside a PgTAP test.** It's a Node SDK method, not a SQL function. Use `DELETE FROM auth.users WHERE id = ...`.
- **Don't run `pnpm supabase:web:reset`** under any circumstance during this phase. CLAUDE.md flags this as data-destructive.
- **Don't write the migration without first running the assertion query against the live dev DB** to discover what's actually there. Use `psql -h <host> -U postgres -d postgres -f <discovery.sql>` or the Supabase Studio SQL editor against the dev project.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Enumerate FKs in `public.*` referencing `auth.users(id)` | Hand-curated list from grep'ing schema files | Query `pg_constraint` joined to `pg_class` and `pg_namespace` (D-07) | Schema files are stale; migrations have added FKs the schemas don't reflect; `pg_constraint` is authoritative. |
| Test FK CASCADE / SET NULL behavior | Custom assertion logic | PgTAP `is()`, `ok()`, `throws_ok()`, `is_null()`, `results_eq()` | Standard test framework; existing `apps/web/supabase/tests/database/` files all use it. |
| Set up test users with auth identity | Manually `INSERT INTO auth.users ... SET LOCAL ROLE ... set_config('request.jwt.claims', ...)` | `tests.create_supabase_user('label', 'email')` + `tests.authenticate_as('label')` from `basejump-supabase_test_helpers` | Pre-existing helper handles all the setup including `raw_user_meta_data->>'test_identifier'` linkage. |
| Multi-env deploy orchestration | Custom shell script | `supabase link --project-ref X && supabase db push` per env | Documented in `docs/MULTI_ENV_SETUP_GUIDE.md`; standard Supabase CLI flow. |
| Detect type-changes for `*_by` columns post-migration | grep through TS files for `created_by` | Run `pnpm supabase:web:typegen` then `pnpm typecheck` | TypeScript compiler will surface every place a non-nullable assumption is now violated; faster and more accurate than grep. |

**Key insight:** This domain has Postgres + Supabase doing all the heavy lifting. Custom code is anti-pattern. The migration is ~15-30 lines of `ALTER TABLE` plus the assertion query; the test file is ~150 lines of straight pgTAP. There is nothing to architect — only to enumerate accurately.

## Runtime State Inventory

This is a DDL change with no rename, no business-data migration, no string replacement. But it does have runtime impact worth surfacing:

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | **Existing rows in NOT NULL `*_by`/`user_id` columns** — invoice_audit_trail (already nullable per migration `20251129032259`), rate_card_comments.user_id (still NOT NULL, contains real user IDs), shipment_documents.uploaded_by (NOT NULL, contains real user IDs), invoice_comments.created_by (NOT NULL per `55-inaudit-seed-data.sql:219`), discrepancy_resolutions.created_by (NOT NULL per `55-inaudit-seed-data.sql:276`). After DROP NOT NULL + SET NULL, existing rows keep their UUID values; only future delete-user events will null them. | **No data migration.** Code edit only (the migration). |
| Live service config | None — no n8n/Datadog/Cloudflare/Tailscale assets reference these column constraints. | None. |
| OS-registered state | None — no Windows tasks, launchd, systemd, pm2 references. | None. |
| Secrets/env vars | None — no env var references column nullability. | None. |
| Build artifacts | **`apps/web/lib/database.types.ts` and `packages/supabase/src/database.types.ts`** — generated TS files will reflect new nullability after `pnpm supabase:web:typegen`. Currently both files show some columns as `string | null` (mostly the already-nullable ones) and some as `string` (the NOT NULL ones). After this migration, the four+ NOT NULL columns flip to `string \| null`. | **Run typegen after migration applied; commit regenerated types in same PR.** Also run `pnpm typecheck` to surface any non-null-assumption breakages — see "Type Surface Area" section below. |

**The canonical question:** *After the migration applies, what runtime systems still have the old constraint cached, stored, or registered?*
- Answer: **The two TypeScript types files** in `apps/web/lib/database.types.ts` and `packages/supabase/src/database.types.ts`. Both must be regenerated.
- Edge Functions in `apps/web/supabase/functions/` may import generated types — typegen propagates here too if they reference the same `database.types.ts`.

## Conflicts with CONTEXT.md (FLAGGED FOR PLANNER)

These are issues uncovered during research that contradict the locked CONTEXT.md decisions. The planner must reconcile, **NOT silently override**:

### Conflict #1 — `invoice_discrepancies` table does NOT exist

CONTEXT.md D-04 lists `public.invoice_discrepancies.user_id` as a NOT NULL column to fix. **There is no `invoice_discrepancies` table in either the schema files or the live database.**

- `grep -n invoice_discrepancies apps/web/supabase/schemas/*.sql` → no matches.
- `grep -n invoice_discrepancies apps/web/lib/database.types.ts` → no matches.
- The actual NOT NULL `user_id` reference at `50-inaudit-core.sql:294` (the line the debug artifact cited) is `invoice_audit_trail.user_id`, NOT `invoice_discrepancies.user_id`. The debug artifact misnamed the table; CONTEXT.md propagated the misnaming.

**The debug artifact and CONTEXT.md both list `invoice_audit_trail.user_id` AND `invoice_discrepancies.user_id` as separate NOT NULL columns. They are the same column, named differently.** D-04's "all four" is actually three distinct columns (invoice_audit_trail, rate_card_comments, shipment_documents) plus a phantom.

**Action for planner:** Drop `invoice_discrepancies.user_id` from the per-column table. It does not exist.

### Conflict #2 — Two additional NOT NULL `created_by` columns exist that CONTEXT.md missed

CONTEXT.md D-04 names "all four currently-NOT-NULL `auth.users` references". Research finds **two more**:

- `public.invoice_comments.created_by` — `NOT NULL` per `apps/web/supabase/schemas/55-inaudit-seed-data.sql:219`
- `public.discrepancy_resolutions.created_by` — `NOT NULL` per `apps/web/supabase/schemas/55-inaudit-seed-data.sql:276`

Both fall under D-02 heuristic case 1 (audit/comment-style metadata) → **DROP NOT NULL + SET NULL**.

**Action for planner:** Add these two to the per-column policy table. Net NOT NULL columns to fix is **5** (invoice_audit_trail.user_id [already nullable in prod], rate_card_comments.user_id, shipment_documents.uploaded_by, invoice_comments.created_by, discrepancy_resolutions.created_by) — not 4.

### Conflict #3 — `invoice_audit_trail.user_id` is ALREADY nullable in the live database

Migration `apps/web/supabase/migrations/20251129032259_fix_audit_trail_user_id.sql` (lines 1-7) already executed `ALTER COLUMN user_id DROP NOT NULL` against this column. The schema files are stale and still show `not null`.

**Action for planner:**
- The migration MUST NOT include `ALTER TABLE ... ALTER COLUMN user_id DROP NOT NULL` for `invoice_audit_trail.user_id` — that statement is idempotent and won't error, but the schema file edit per D-12 must accurately reflect that the column has been nullable since 2025-11-29.
- The FK constraint `invoice_audit_trail_user_id_fkey` on this column STILL has implicit `NO ACTION` (per `apps/web/public.roles:8124`) — the prior fix only changed nullability, not the cascade action. So the DROP CONSTRAINT / ADD CONSTRAINT with SET NULL IS still needed.

### Conflict #4 — `validation_audit_log.performed_by` is also already nullable AND has SET NULL

Migration `20251129032259` ALSO dropped NOT NULL on `validation_audit_log.performed_by`, and migration `20251122051943_fix_invoice_deletion_constraints.sql:41` defined `performed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL` for `system_audit_log.performed_by`.

**Action for planner:** `validation_audit_log` is not in the schema files but is in the migrations. Verify via assertion query whether `validation_audit_log.performed_by` has SET NULL or NO ACTION — if NO ACTION, add it to the per-column table; if SET NULL, leave alone. Same for any other `performed_by` columns.

### Conflict #5 — Schema files are systematically stale (the meta-conflict)

The `apps/web/supabase/schemas/*.sql` files enumerate 23 distinct `auth.users` references (per `grep -n "auth.users" apps/web/supabase/schemas/*.sql`). The `apps/web/supabase/migrations/*.sql` files contain **another ~70+ references** to `auth.users` from tables that are NOT defined in any schema file (charge_codes, vendor_management, customer_relationships, charge_templates, account_tax_rates, account_exchange_rates, vendor_tolerance_overrides, pending_carriers, po_audit_log, invoice_task_system, partner_*, lsp_profiles, shipper_profiles, account_applications, etc.).

**Implication:** The hand-enumeration approach in D-06 will systematically miss these tables. The D-07 assertion query will catch them at migration-apply time and FAIL the migration with `bad_count > 0`. Without running the assertion query against the dev DB FIRST (during planning), the migration will fail on first apply and require iteration.

**Action for planner:**
1. **Make Wave 0 of the plan a `pg_constraint` discovery query against the live dev DB.** Run via Supabase Studio SQL editor or `psql` against `fdzlhlgcytfcmgyelgme`. This produces the authoritative per-column list — replacing the hand-curated CONTEXT.md list.
2. The D-06 hand-enumerated `ALTER TABLE` shape stays, but its INPUT comes from step 1, not from the debug artifact / CONTEXT.md.
3. The D-12 schema-snapshot updates are limited to the 13 schema files CONTEXT.md identified — that IS comprehensive of what `apps/web/supabase/schemas/` declares — but the migration itself touches tables NOT in any schema file (e.g., `charge_codes`, `vendor_management.subcontractor_relationships`, `account_tax_rates`). For those, the migration is the schema's only home; no schema-file edit is possible.

## Common Pitfalls

### Pitfall 1: Constraint name mismatch between schema declaration and live DB
**What goes wrong:** `ALTER TABLE ... DROP CONSTRAINT <name>` fails with "constraint does not exist" because the live name differs from the inline-`references` syntax convention.
**Why it happens:** The auto-generated FK name from `created_by uuid references auth.users` is typically `<table>_created_by_fkey`, but if a prior migration ever recreated the constraint via explicit `ADD CONSTRAINT some_other_name` (e.g., the `not valid` pattern in `20250616120004_invoice-comments-and-seed-data.sql:51`), the live name differs.
**How to avoid:** ALWAYS use `IF EXISTS` on DROP CONSTRAINT. Discover live names by querying `pg_constraint` joined to `pg_class` filtered by `confrelid = 'auth.users'::regclass` — emit `conname` for each row.
**Warning signs:** `supabase db push` fails on a specific ALTER TABLE, complaining about a missing constraint.

### Pitfall 2: Trying to SET NULL without DROP NOT NULL first
**What goes wrong:** `ON DELETE SET NULL` action on a NOT NULL column. The constraint is created successfully, BUT the next time someone tries to delete an `auth.users` row whose UUID appears in that column, Postgres raises `null value in column ... violates not-null constraint`.
**Why it happens:** Author forgot the column is NOT NULL.
**How to avoid:** ALWAYS pair `ALTER COLUMN ... DROP NOT NULL` with the FK redefinition for any column that's getting SET NULL. The PgTAP CASCADE/SET NULL test (D-08 step 2) catches this — it actively performs the delete and asserts the null state.
**Warning signs:** Delete fails with `null value in column "user_id" of relation "<table>" violates not-null constraint` AFTER this migration.

### Pitfall 3: Stale schema files cause `supabase db diff` to flag "drift"
**What goes wrong:** Future `supabase db diff` runs produce noisy diffs because schema files don't match the live DB.
**Why it happens:** D-12 updates schemas in same commit, but ONLY for the 13 files CONTEXT.md enumerated. Migrations have added many tables (charge_codes, vendor_management.*, account_tax_rates, etc.) that have no schema-file home.
**How to avoid:** Acceptance is "supabase db diff" between the post-migration dev DB and the schema files contains ONLY the FK action changes covered by D-12 schema edits — anything else is pre-existing drift, not introduced by this phase.
**Warning signs:** Post-migration `supabase db diff` shows tens of lines of unrelated drift. **Pre-existing condition; not a regression from this phase.**

### Pitfall 4: Trigger `on_auth_user_created` interferes with PgTAP test setup
**What goes wrong:** Test inserts into `auth.users` (via `tests.create_supabase_user`), the trigger fires, creates a personal account in `public.accounts`, then test-cleanup ROLLBACK works fine. But if the test then tries to assert "user has only X accounts", the auto-created personal account confounds the count.
**Why it happens:** Trigger `on_auth_user_created` calls `kit.setup_new_user` which inserts into `public.accounts` with `is_personal_account = true`.
**How to avoid:** The "happy path delete" test in D-08 step 3 should explicitly include the auto-created personal account in its dependency-row inventory. After delete, that personal account row should be CASCADE-deleted (per `accounts.primary_owner_user_id ON DELETE CASCADE` from `03-accounts.sql:12`).
**Warning signs:** Test asserts "expected 0 dependent rows after delete" and the assertion fails with "got 1" — that 1 is the auto-created personal account row that needed to be in the expected dependents.

### Pitfall 5: `auth.admin.deleteUser` not callable from PgTAP
**What goes wrong:** Test author tries `select auth.admin.delete_user(...)` and gets "function does not exist".
**Why it happens:** `auth.admin.deleteUser()` is the Supabase Admin Node SDK method; it ultimately issues HTTP to the Auth API, which itself executes `DELETE FROM auth.users`. There is no SQL-callable equivalent.
**How to avoid:** In PgTAP tests, use `delete from auth.users where id = tests.get_supabase_uid('label')`. This exercises the same FK behavior since the FKs are what gate the delete.
**Warning signs:** Test fails immediately with "function auth.admin.delete_user does not exist".

### Pitfall 6: Migration fails idempotency on second apply
**What goes wrong:** Migration is re-applied (e.g., applied to QA, then re-applied accidentally), and `ADD CONSTRAINT` fails with "constraint already exists".
**Why it happens:** `ADD CONSTRAINT` is not idempotent unless wrapped.
**How to avoid:** Use `DROP CONSTRAINT IF EXISTS` before every `ADD CONSTRAINT`. If the migration is naturally idempotent, the per-env push is safe to re-run.
**Warning signs:** Re-running `supabase db push` complains about duplicate constraints.

### Pitfall 7: RLS UPDATE policies silently break for SET NULL'd rows
**What goes wrong:** RLS policies like `invoice_comments_update USING (created_by = auth.uid() OR ...)` evaluate `NULL = auth.uid()` → NULL → policy denies. Deleted users' comments become un-updatable by anyone except admins (admin branch is `EXISTS (SELECT 1 ... has_permission('invoices.admin'))`).
**Why it happens:** SQL three-valued logic.
**How to avoid:** This is **acceptable behavior** — deleted users' artifacts shouldn't be editable by surviving users. But it should be flagged so admin-tier UX accounts for it. NOT a bug to fix in this phase per CONTEXT.md OUT-OF-SCOPE.
**Warning signs:** User reports "I can't edit this comment" on a row whose `created_by` is NULL.

## Code Examples

Verified patterns ready for the planner to cite directly in plan tasks:

### Example 1: The Discovery Query (run in Wave 0 against dev DB)

```sql
-- Source: derived from CONTEXT.md D-07 + pg_constraint catalog reference
-- Run against: dev DB (fdzlhlgcytfcmgyelgme) via Supabase Studio SQL editor
-- Purpose: Authoritative enumeration of every public.* FK to auth.users
--          along with current ON DELETE action and column nullability.

select
  n.nspname || '.' || t.relname || '.' || a.attname as column_full_name,
  c.conname as constraint_name,
  case c.confdeltype
    when 'a' then 'NO ACTION'
    when 'r' then 'RESTRICT'
    when 'c' then 'CASCADE'
    when 'n' then 'SET NULL'
    when 'd' then 'SET DEFAULT'
  end as on_delete_action,
  not a.attnotnull as is_nullable
from pg_constraint c
join pg_class t on t.oid = c.conrelid
join pg_namespace n on n.oid = t.relnamespace
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
where c.contype = 'f'
  and c.confrelid = 'auth.users'::regclass
  and n.nspname = 'public'
order by t.relname, a.attname;
```

This produces the per-column rationale-table input for D-03. The planner USES this output (not the debug artifact) as the source of truth.

### Example 2: One ALTER TABLE block per column (D-06 shape)

```sql
-- Source: existing migration 20251129031238_fix_validation_audit_log_cascade.sql:1-17
-- Pattern for every column in the per-column table

-- ============================================================
-- public.invoice_comments.created_by → SET NULL + DROP NOT NULL
-- ============================================================
ALTER TABLE public.invoice_comments
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.invoice_comments
  DROP CONSTRAINT IF EXISTS invoice_comments_created_by_fkey;

ALTER TABLE public.invoice_comments
  ADD CONSTRAINT invoice_comments_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id)
  ON DELETE SET NULL;

COMMENT ON COLUMN public.invoice_comments.created_by IS
  'User who created the comment. NULL after that user is deleted.';
```

### Example 3: Final assertion DO block (D-07 verbatim)

```sql
-- Source: CONTEXT.md D-07
do $$
declare
  bad_count int;
begin
  select count(*) into bad_count
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where c.contype = 'f'
    and c.confrelid = 'auth.users'::regclass
    and n.nspname = 'public'
    and c.confdeltype in ('a', 'r');
  if bad_count > 0 then
    raise exception 'Migration incomplete: % public.* FK(s) to auth.users still have NO ACTION/RESTRICT', bad_count;
  end if;
end $$;
```

### Example 4: PgTAP CASCADE-behavior test (D-08 step 1)

```sql
-- Source: pattern from apps/web/supabase/tests/database/owner-role-rls.test.sql + super-admin.test.sql

BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(3);

-- Setup
select tests.create_supabase_user('cascade_test_user', 'cascade-test@trizel.com');
set local role service_role;

-- Create a team account owned by another user (so primary_owner_user_id FK doesn't get deleted)
select tests.create_supabase_user('team_owner', 'team-owner@trizel.com');
select public.create_team_account('CascadeTestTeam', tests.get_supabase_uid('team_owner'));

-- Add cascade_test_user as a member (CASCADE FK on accounts_memberships.user_id)
insert into public.accounts_memberships (account_id, user_id, account_role)
values (
  makerkit.get_account_id_by_slug('cascadetestteam'),
  tests.get_supabase_uid('cascade_test_user'),
  'member'
);

-- Pre-delete: assert membership row exists
select is(
  (select count(*)::int from public.accounts_memberships
    where user_id = tests.get_supabase_uid('cascade_test_user')),
  1,
  'membership row exists pre-delete'
);

-- Act: delete the user
delete from auth.users where id = tests.get_supabase_uid('cascade_test_user');

-- Post-delete: membership row should be CASCADE-deleted
select is(
  (select count(*)::int from public.accounts_memberships
    where user_id = tests.get_supabase_uid('cascade_test_user')),
  0,
  'CASCADE: membership row deleted with user'
);

-- And the personal account auto-created by on_auth_user_created should also be gone
select is(
  (select count(*)::int from public.accounts
    where primary_owner_user_id = tests.get_supabase_uid('cascade_test_user')),
  0,
  'CASCADE: personal account deleted with user'
);

select * from finish();
ROLLBACK;
```

### Example 5: PgTAP SET NULL behavior test (D-08 step 2)

```sql
BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';
select plan(2);

select tests.create_supabase_user('audit_user', 'audit-test@trizel.com');
set local role service_role;

-- Insert dependent row in invoice_audit_trail (after migration: SET NULL on user_id)
-- Need an invoice to FK to first
select tests.create_supabase_user('account_owner', 'audit-acc@trizel.com');
select public.create_team_account('AuditTestTeam', tests.get_supabase_uid('account_owner'));
-- ... insert an invoice for this account, then an audit_trail row referencing audit_user ...
-- (planner produces full setup per actual invoice schema)

-- Act: delete the user
delete from auth.users where id = tests.get_supabase_uid('audit_user');

-- Assert: row still exists (not CASCADEd) but user_id is now NULL
select is_null(
  (select user_id from public.invoice_audit_trail
    where /* the row created above */),
  'SET NULL: invoice_audit_trail.user_id is null after user delete'
);

-- And the row itself is preserved
select isnt_empty(
  $$ select 1 from public.invoice_audit_trail where /* row predicate */ $$,
  'SET NULL: audit row preserved after user delete'
);

select * from finish();
ROLLBACK;
```

### Example 6: PgTAP constraint-assertion test (D-08 step 4)

```sql
BEGIN;
select plan(1);

select is(
  (select count(*)::int
   from pg_constraint c
   join pg_class t on t.oid = c.conrelid
   join pg_namespace n on n.oid = t.relnamespace
   where c.contype = 'f'
     and c.confrelid = 'auth.users'::regclass
     and n.nspname = 'public'
     and c.confdeltype in ('a', 'r')),
  0,
  'no public.* FK to auth.users has implicit NO ACTION or RESTRICT'
);

select * from finish();
ROLLBACK;
```

This same query is the migration's own assertion (D-07) and the regression-suite's permanent guard. Triple-purpose.

### Example 7: Per-env deploy

```bash
# Source: docs/MULTI_ENV_SETUP_GUIDE.md:31-42 + apps/web/package.json:28
# Authentication: requires SUPABASE_ACCESS_TOKEN env var or `supabase login` first

cd apps/web

# DEV
supabase link --project-ref fdzlhlgcytfcmgyelgme
supabase db push
# → manually trigger admin-UI smoke: create disposable user, delete via UI, confirm success

# QA
supabase link --project-ref quphjipmrzdzfdjmktsb
supabase db push
# → smoke

# PROD
supabase link --project-ref kobqncidlxkzzsukdpzp
supabase db push
# → smoke
```

## Transitive Cascade Map

When `auth.users` row is deleted, here's the full graph of CASCADE-driven deletions that fire (before this migration's new SET NULL'd columns are even considered):

```
auth.users (target row)
   │
   ├─ CASCADE → public.accounts WHERE primary_owner_user_id = X
   │      [via 03-accounts.sql:12 — `primary_owner_user_id ... on delete cascade`]
   │      = the user's personal account (always 1, auto-created by trigger on_auth_user_created)
   │      + every team account where the user is the primary owner
   │
   │      Each deleted account in turn fires:
   │      ├─ CASCADE → public.accounts_memberships WHERE account_id = Y
   │      │      [via 05-memberships.sql:12 — `account_id references public.accounts on delete cascade`]
   │      │
   │      ├─ CASCADE → ~34 other tables with `account_id ... on delete cascade`
   │      │      (verified count: `grep -rn "account_id.*on delete cascade" schemas/` → 34)
   │      │      includes: invoices, invoice_line_items, invoice_validations, invoice_audit_trail,
   │      │      rate_cards, rate_card_lane_pairs, rate_card_charges, rate_card_comments,
   │      │      shipments, shipment_documents, shipment_events, shipment_status_history,
   │      │      master_bills, purchase_orders, po_lines, po_shipment_links, ai_token_usage, etc.
   │      │
   │      └─ Cascade depth varies; e.g., invoices → invoice_line_items → invoice_validations
   │
   ├─ CASCADE → public.accounts_memberships WHERE user_id = X
   │      [via 05-memberships.sql:11 — `user_id ... on delete cascade not null`]
   │      (memberships in OTHER teams the user belonged to but didn't own)
   │
   ├─ CASCADE → public.invitations WHERE invited_by = X
   │      [via 07-invitations.sql:13 — `invited_by ... on delete cascade not null`]
   │
   ├─ CASCADE → public.one_time_tokens WHERE user_id = X
   │      [via 12-one-time-tokens.sql:15 — `user_id ... on delete cascade null`]
   │
   ├─ CASCADE → public.system_audit_log... wait, system_audit_log uses SET NULL
   │      [via 20251122051943_fix_invoice_deletion_constraints.sql:41 — already SET NULL]
   │
   └─ NEW (this migration) → SET NULL on every *_by / metadata column
          across the ~70+ tables enumerated by the discovery query.
          Rows preserved; FK column becomes NULL.
```

**Implication for happy-path test (D-08 step 3):** The test must seed the user as either (a) a non-primary-owner of one team account, or (b) a primary owner of one team account, and then assert appropriate CASCADE/preservation behavior across both. The simplest "covers everything" test:

1. Create user U.
2. Let trigger auto-create personal account P (always happens).
3. Have a separate team account T owned by another user O. Add U as a member of T.
4. Insert audit/comment/document rows in 5-10 representative dependent tables, each referencing U.
5. Delete U.
6. Assert: P is gone (CASCADE via primary_owner_user_id), U's membership in T is gone (CASCADE via accounts_memberships.user_id), audit rows in dependent tables still exist with user_id/created_by/etc. = NULL (SET NULL), and `auth.users where id = U` returns 0 rows.

## Type Surface Area (Post-Typegen Impact)

After `pnpm supabase:web:typegen`, the following columns will flip from `string` (non-nullable) to `string | null` in `apps/web/lib/database.types.ts` and `packages/supabase/src/database.types.ts`:

| Table.Column | Current TS Type | New TS Type | Impact Risk |
|---|---|---|---|
| `invoice_audit_trail.user_id` | already `string \| null` (per migration 20251129032259) | unchanged | None — already nullable. |
| `rate_card_comments.user_id` | `string` | `string \| null` | **MEDIUM** — code in `apps/web/app/home/[account]/rate-cards/[id]/page.tsx:247,593` and `packages/.../rate-card-vendor-actions.ts:385,593` reads from this table. Need to verify whether display layer dereferences `comment.user_id` without null check. Also `rate_card_comments` has duplicate denormalized `user_name` and `user_email` columns (`61-rate-card-approval-workflow.sql:60-61`) that REMAIN non-null — UI can fall back to those. |
| `shipment_documents.uploaded_by` | `string` | `string \| null` | **MEDIUM** — code in `apps/web/app/home/[account]/shipments/[shipmentId]/_components/documents-section.tsx:30` types `uploaded_by: string` (non-null assumption). Will produce a TS error on typegen. Server-side writes in `document-actions.ts:315` (`uploaded_by: user.id`) are unaffected (writing always uses authenticated user). |
| `invoice_comments.created_by` | `string` | `string \| null` | **LOW-MEDIUM** — read in `apps/web/app/home/[account]/invoices/_lib/server/comment-actions.ts` (verify); write paths use `auth.uid()` and are unaffected. |
| `discrepancy_resolutions.created_by` | `string` | `string \| null` | **LOW-MEDIUM** — verify read paths in resolution-actions.ts. |
| `validation_audit_log.performed_by` | already nullable per migration `20251129032259` | unchanged | None. |

**Pre-flight check the planner should add as a Wave 0 task:** Run `pnpm typecheck` in dry-run AFTER the migration has been applied to dev DB and types regenerated. Capture the list of files that fail. If <5 files: include null-guards in this phase as a follow-up task. If ≥5 files: scope as a separate quick task per CONTEXT.md "deferred — UI fallback display". The CONTEXT.md OUT-OF-SCOPE section says "if any actual breakage is found, plan a follow-up quick task — out of scope for this phase" — so the action is to TRIAGE, not necessarily to FIX in this phase.

**Files most likely to need null-guards** (best estimate from grep):
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/documents-section.tsx` (typed `uploaded_by: string`)
- `apps/web/app/home/[account]/rate-cards/[id]/page.tsx` (renders rate_card_comments)
- Comment/audit display components in invoices

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Hand-curate FK column lists from grep'ing schema files | Query `pg_constraint` against the live DB | Always — but in this codebase the schemas have drifted enough that catalog-driven enumeration is now mandatory | Phase 32's success depends on this. |
| Inline `references auth.users` (no explicit ON DELETE) → defaults to NO ACTION | Explicit `ON DELETE CASCADE` or `ON DELETE SET NULL` in every new FK declaration | Best practice always; this phase enforces it for `auth.users` references | The deferred CI lint check (CONTEXT.md) would prevent regression. |
| Generic `throw new Error('Failed to delete user')` swallowing real Postgres errors | Structured `getLogger()` + thrown error includes `error.message` | Already shipped on this branch in commit `98008cb6` per debug artifact | Future FK gaps surface clear `23503 ... violates foreign key constraint "<name>" on table "<table>"` messages. |

**Deprecated/outdated:**
- The schema file approach as a sole source of truth — the migrations have outpaced the schemas for new domain tables. **Not a regression to fix in this phase**; just a constraint to work around.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Direct `DELETE FROM auth.users` inside a PgTAP `BEGIN/ROLLBACK` works exactly like `auth.admin.deleteUser()` for FK behavior. | Pattern 5 / Pitfall 5 | LOW — both ultimately issue the same SQL DELETE; the Admin SDK adds session/JWT cleanup that's irrelevant to FK assertions. If wrong, the test would not surface the FK behavior accurately. Mitigation: the post-deploy admin-UI smoke (D-10) is the integration backstop. |
| A2 | The `supabase db push` deploy authentication uses `supabase login` (interactive) or `SUPABASE_ACCESS_TOKEN` env var. Repo's `MULTI_ENV_SETUP_GUIDE.md` doesn't specify. | Pattern 4 / per-env deploy | LOW — operator already pushed prior migrations to all 3 envs, so the auth flow is established. Plan should remind them to verify they're logged in to the right org before linking. |
| A3 | `pnpm supabase:web:test` runs `supabase db test` which iterates `*.test.sql` files in `apps/web/supabase/tests/database/` (not `apps/web/supabase/tests/`). The `admin-account-creation.test.sql` file lives at the higher level and may NOT be picked up by `db test`. | PgTAP infrastructure | MEDIUM — if the test file location matters, the new test must go in `tests/database/` not `tests/`. The CONTEXT.md D-08 already specifies `tests/database/super-admin-delete-user-fk.test.sql` so this is honored. The `admin-account-creation.test.sql` at `tests/` may be a manual test script invoked separately. |
| A4 | The two TypeScript types files (`apps/web/lib/database.types.ts` + `packages/supabase/src/database.types.ts`) get regenerated by the same `pnpm supabase:web:typegen` script (per `apps/web/package.json` `supabase:typegen`). Both are committed. | Type Surface Area | LOW — verified: `apps/web/package.json:24-26` runs `supabase:typegen:packages` then `supabase:typegen:app`, writing both files. |
| A5 | The discovery query (Example 1) returns ALL `public.*` FKs to `auth.users`, including those defined in tables created by migrations alone (no schema-file home). | Pattern 1 / Conflicts #5 | NONE — `pg_constraint` is the catalog; it reflects the live state regardless of how the constraint was created. Verified via Postgres docs. |

## Open Questions (RESOLVED)

1. **Should the migration include `ALTER COLUMN ... DROP NOT NULL` for `invoice_audit_trail.user_id` even though prior migration already did it?**
   - What we know: Migration `20251129032259` already dropped NOT NULL. Re-running `ALTER COLUMN ... DROP NOT NULL` on an already-nullable column is a no-op (succeeds silently in Postgres). Adding it preserves migration self-containedness.
   - What's unclear: Stylistic — include for completeness, or omit to signal "this column was handled in a prior migration"?
   - RESOLVED: **Include it with a comment**: `-- Already nullable per migration 20251129032259; this is a no-op preserved for migration self-containedness.` Idempotent and reviewer-friendly.
   - Operationalized in 32-01-PLAN.md Task 3 Step 2 — the `invoice_audit_trail.user_id` ALTER block emits `DROP NOT NULL` with the inline comment noting it is a no-op preserved from migration 20251129032259.

2. **Does the PgTAP test suite run automatically on a CI gate, or only manually via `pnpm supabase:web:test`?**
   - What we know: `package.json` exposes `supabase:web:test` script; `.github/workflows/supabase-deploy.yml` exists.
   - What's unclear: Whether the test suite is gated in CI before deploy.
   - RESOLVED: Planner runs `pnpm supabase:web:test` locally as a pre-deploy gate regardless of CI config. If deploy goes via the GH Action, planner verifies the action runs `db test` first.
   - Operationalized in 32-01-PLAN.md Task 7 [BLOCKING — local test gate] — `pnpm supabase:web:test` must exit 0 before any per-env deploy (Tasks 9–11).

3. **Do any RLS policies hard-require non-null `*_by` columns via `IS NOT NULL` predicates?**
   - What we know: Spot-check found `created_by = auth.uid()` patterns (which fail safely as no-match rather than erroring). No `IS NOT NULL` predicates found.
   - What's unclear: Triggers / SECURITY DEFINER functions that dereference these columns.
   - RESOLVED: After migration applies on dev, run a manual smoke of UPDATE/DELETE on a few SET NULL'd rows via the admin user. If anything errors, surface in plan.
   - Operationalized in 32-01-PLAN.md Task 9 Step 3 — admin-UI smoke delete on Dev exercises the SET NULL-ing path end-to-end and the operator is instructed to watch server logs for ~2 minutes around the delete for any trigger / SECURITY DEFINER errors.

4. **Are there `auth.users` FKs in non-`public` schemas (e.g., `kit.*`, `vault.*`, custom schemas) that should also be addressed?**
   - What we know: CONTEXT.md Out-of-Scope explicitly excludes `kit.*` schema changes. The assertion query filters `n.nspname = 'public'`.
   - What's unclear: Whether non-public-non-kit schemas exist with such FKs.
   - RESOLVED: Run the discovery query without the `nspname = 'public'` filter ONCE during research-validation in dev DB. If it surfaces nothing surprising (only `public` rows), proceed as-is. If it surfaces non-public rows, escalate to user — currently scoped as out-of-scope but worth confirming.
   - Operationalized in 32-01-PLAN.md Task 1 Step 2 — the non-public-schema sanity query is explicit (`n.nspname not in ('public', 'auth', 'storage', 'kit')`), the expected result is 0 rows, and Task 1 acceptance_criteria gates on either 0 rows OR explicit escalation noted in the discovery artifact.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Supabase CLI | Migration creation, db push, db test, typegen | ✓ (per `apps/web/package.json` script binding) | per operator's install | — |
| PostgreSQL 17 (local) | Local migration apply, PgTAP suite | ✓ (per `config.toml:21`) | 17 | — |
| Node.js / pnpm | All scripting | ✓ (workspace) | per repo `.nvmrc` if any | — |
| Internet access to Supabase Dev/QA/Prod control planes | `supabase link` + `db push` to remote envs | ✓ (assumed; operator has used these in prior phases) | n/a | — |
| `SUPABASE_ACCESS_TOKEN` or `supabase login` session | Authenticated push | ✓ (assumed; see A2) | n/a | Run `supabase login` interactively if not set |
| basejump-supabase_test_helpers v0.0.6 | PgTAP test fixtures | ✓ (auto-installed by `00000-dbdev.sql`) | 0.0.6 | — |

**Missing dependencies with no fallback:** None.
**Missing dependencies with fallback:** None.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | pgTAP (with `basejump-supabase_test_helpers` v0.0.6) |
| Config file | none — auto-bootstraps via `apps/web/supabase/tests/database/00000-dbdev.sql` |
| Quick run command | `pnpm --filter web supabase:test` (alias of `supabase db test`) |
| Full suite command | `pnpm supabase:web:test` (root-level alias of the above) |
| Test directory | `apps/web/supabase/tests/database/` |
| Test file naming | `<topic>.test.sql` |
| Test pattern | `BEGIN; create extension "basejump-supabase_test_helpers" version '0.0.6'; select plan(N); ... select * from finish(); ROLLBACK;` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| USR-01 | Hard-delete of `auth.users` row succeeds for a user with rows in every class of dependent table; no SQLSTATE 23503. | integration (PgTAP) | `pnpm supabase:web:test` (runs full suite including new file) | ❌ Wave 0 — file does not yet exist |
| USR-02 | Zero `public.*` FKs to `auth.users` have implicit `NO ACTION`/`RESTRICT`. | unit (PgTAP — catalog assertion) | `pnpm supabase:web:test` (constraint-assertion test in same file) | ❌ Wave 0 |
| USR-03 | Per-column policy decisions recorded in plan with rationale. | doc-only (review of `32-01-PLAN.md` per-column table) | manual review of plan diff | n/a |
| USR-04 | PgTAP tests exit 0 covering CASCADE, SET NULL, and no-orphan-rows. | unit + integration (PgTAP) | `pnpm supabase:web:test` | ❌ Wave 0 |
| USR-05 | Migration applies cleanly via `supabase db push` Dev → QA → Prod, schema snapshot updated. | integration (per-env smoke + post-deploy `db diff`) | `cd apps/web && supabase link --project-ref X && supabase db push` per env, plus admin-UI delete smoke | n/a — runtime verification, not unit-testable |

### Sampling Rate
- **Per task commit:** `pnpm --filter web supabase:test` (PgTAP suite — under 30 seconds locally with empty test schema)
- **Per wave merge:** Same — full suite green
- **Phase gate:** Full PgTAP suite green AND `supabase db diff` against dev DB shows no unintended drift (only the FK action changes covered by D-12 schema edits)
- **Per-env deploy gate:** PgTAP green locally → `db push` to that env → admin-UI smoke (manual: create test user, delete, confirm 0 errors).

### Validation Layers (DDL-Phase Specific)
| Layer | What it validates | Mechanism |
|-------|-------------------|-----------|
| Unit (PgTAP class 4) | Constraint catalog matches the migration's intent | Catalog-assertion test — fails if any `NO ACTION`/`RESTRICT` remains |
| Unit (PgTAP class 1) | CASCADE FKs cascade-delete dependents | Insert + delete + count assertion in transactional test |
| Unit (PgTAP class 2) | SET NULL FKs null the column and preserve the row | Insert + delete + `is_null()` + `isnt_empty()` assertion |
| Integration (PgTAP class 3) | End-to-end: a multi-class user delete succeeds without 23503 | Single user with rows in 5+ representative tables; delete; assert no error and correct end-state |
| Integration (per-env) | The migration applies cleanly to a real Supabase project | `supabase db push` exit code 0 + manual admin-UI delete smoke |
| Regression (permanent) | The constraint-assertion query lives in the test suite, so any future FK added without `ON DELETE` action breaks `pnpm supabase:web:test` | Test class 4 stays in repo permanently (effectively a CI lint until the deferred linter ships) |

### Wave 0 Gaps
- [ ] `apps/web/supabase/tests/database/super-admin-delete-user-fk.test.sql` — covers USR-01, USR-02, USR-04. Must be created in this phase.
- [ ] **Discovery query against dev DB** — Wave 0 task: run Example 1 against dev DB, capture output as input to D-03 per-column table. This replaces hand-curated CONTEXT.md list.
- [ ] **`pnpm typecheck` baseline + post-typegen diff** — Wave 0 task: capture pre-migration typecheck output; after migration + typegen, diff to identify files broken by `*_by` columns becoming nullable. (Out-of-scope to FIX per CONTEXT.md, but in-scope to TRIAGE.)
- Framework install: not needed (already wired).

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | Phase changes FK actions only; no auth flow changes. |
| V3 Session Management | no | n/a. |
| V4 Access Control | yes (indirectly) | RLS policies on touched tables (`invoice_comments`, `rate_card_comments`, `discrepancy_resolutions`) reference `created_by = auth.uid()`. After SET NULL, deleted users' rows become non-updatable by everyone except admins. **Behavior is correct (deleted users shouldn't have editable artifacts) and acceptable per CONTEXT.md OUT-OF-SCOPE.** Document as expected behavior; no policy changes needed in this phase. |
| V5 Input Validation | no | DDL-only; no user input handling. |
| V6 Cryptography | no | n/a. |
| V7 Errors & Logging | yes | Already addressed in this branch's commit `98008cb6` — `AdminAuthUserService.deleteUser()` logs the real Postgres error and includes the message in the thrown Error. Per CONTEXT.md, no further changes. |
| V14 Configuration | yes | Migration runs against three Supabase projects (Dev/QA/Prod); ensure correct `--project-ref` for each. The `MULTI_ENV_SETUP_GUIDE.md` is the runbook. |

### Known Threat Patterns for {DDL migrations on `auth.users` FK constraints}

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Migration runs against wrong environment (e.g., links to Prod, applies Dev migration) | Tampering | Per-env script captures `--project-ref` explicitly; visual check of `supabase status` before push; post-link confirmation prompt. Operator awareness. |
| `ON DELETE CASCADE` accidentally added to a column that should be SET NULL → mass data loss when a user is deleted | Tampering | Heuristic D-02 defaults ambiguous columns to SET NULL (data-preserving). Per-column rationale table in D-03 forces explicit per-column intent. PgTAP class 1 vs class 2 tests verify CASCADE-vs-SET-NULL on representative tables. |
| Stale schema files cause regression — future `supabase db diff` clobbers the new FK actions | Repudiation | D-12 forces schema snapshot update in same commit. Acceptance check: `supabase db diff` post-migration shows no drift related to FK actions. |
| Deleted-user data leaks via residual rows with non-null `*_by` columns the SET NULL didn't reach | Information Disclosure | The D-07 assertion catches missed FKs at migration-apply time. The PgTAP regression test (class 4) catches future regressions. |
| Concurrent `auth.admin.deleteUser` during migration apply causes deadlock | Denial of Service | DDL on FK constraints takes a brief `ACCESS EXCLUSIVE` lock on the target table during DROP/ADD. For high-traffic tables, prefer running outside peak hours (D-11). No formal maintenance window required. |

## Sources

### Primary (HIGH confidence)
- `apps/web/CLAUDE.md` + `apps/web/AGENTS.md` — Web app conventions
- `apps/web/supabase/CLAUDE.md` + `apps/web/supabase/AGENTS.md` — Database conventions
- `CLAUDE.md` (root) — Migration workflow and forbidden commands
- `apps/web/package.json:17-30` — Supabase CLI scripts: `supabase:test`, `supabase:typegen`, `supabase:deploy`
- `apps/web/supabase/config.toml:21` — Postgres major version
- `apps/web/supabase/schemas/*.sql` — Schema source files (with caveat: stale relative to live DB)
- `apps/web/supabase/migrations/*.sql` — All migrations, including:
  - `20251129032259_fix_audit_trail_user_id.sql` — Pattern reference for DROP NOT NULL + null-tolerant trigger
  - `20251129031238_fix_validation_audit_log_cascade.sql` — Pattern reference for DROP CONSTRAINT IF EXISTS / ADD CONSTRAINT ... ON DELETE CASCADE
  - `20251122051943_fix_invoice_deletion_constraints.sql` — Pattern reference for `system_audit_log.performed_by ON DELETE SET NULL`
  - `20251119000000_create_bulk_validation_batches.sql:14` — Pattern reference for inline `created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL`
- `apps/web/supabase/tests/database/owner-role-rls.test.sql:1-80` — Reference PgTAP structure with `basejump-supabase_test_helpers`
- `apps/web/supabase/tests/database/super-admin.test.sql:1-80` — Reference for super-admin identity setup
- `apps/web/supabase/tests/database/00000-dbdev.sql` — Bootstrap of dbdev + basejump helpers
- `apps/web/supabase/tests/database/00000-makerkit-helpers.sql` — `makerkit.authenticate_as`, `makerkit.set_super_admin`, etc.
- `docs/MULTI_ENV_SETUP_GUIDE.md:31-42` — Per-env `supabase link --project-ref X && supabase db push` pattern
- `apps/web/lib/database.types.ts` — Current type-generation snapshot for nullability comparison
- `apps/web/public.roles` — Snapshot of live prod schema (confirms `invoice_audit_trail.user_id` already nullable)
- `.planning/debug/super-admin-delete-user-fails.md` — Authoritative root-cause analysis
- PostgreSQL 17 docs — `pg_constraint` catalog, `ALTER TABLE` syntax, FK action codes

### Secondary (MEDIUM confidence)
- [Basejump pgTAP testing guide](https://usebasejump.com/blog/testing-on-supabase-with-pgtap)
- [Supabase pgTAP overview](https://supabase.com/docs/guides/database/extensions/pgtap)
- [Supabase Local Testing overview](https://supabase.com/docs/guides/local-development/testing/overview)
- [GitHub: usebasejump/supabase-test-helpers](https://github.com/usebasejump/supabase-test-helpers)

### Tertiary (LOW confidence)
- (none — all critical claims verified against repo or official docs)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all tools verified in repo, all commands traced to `package.json` or `MULTI_ENV_SETUP_GUIDE.md`.
- Architecture (per-column ALTER + assertion query + PgTAP suite + per-env deploy): HIGH — every pattern has a working precedent in the repo.
- Pitfalls: HIGH — derived from concrete in-repo evidence and Postgres-documented behavior.
- Conflicts with CONTEXT.md: HIGH — verified by direct grep against schema files, migrations, and `lib/database.types.ts`.
- Type Surface Area: MEDIUM — column-level impact verified; specific application-code breakage estimated from grep but not exhaustively traced. Wave 0 typecheck is the authoritative answer.

**Research date:** 2026-04-18
**Valid until:** 2026-05-02 (14 days; codebase is actively evolving — re-run discovery query before each new env push to surface FKs added in the meantime)
