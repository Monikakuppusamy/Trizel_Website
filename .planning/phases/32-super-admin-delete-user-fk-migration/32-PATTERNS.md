# Phase 32: Super Admin Delete User FK Migration - Pattern Map

**Mapped:** 2026-04-18
**Files analyzed:** 14 (2 new + 12 modified schema snapshots)
**Analogs found:** 14 / 14 (every file class has a strong in-repo precedent)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/web/supabase/migrations/<ts>_super_admin_delete_user_fk.sql` (NEW) | DDL migration (FK redefinition + DROP NOT NULL + DO-block assertion) | one-shot DDL transaction | `apps/web/supabase/migrations/20251129031238_fix_validation_audit_log_cascade.sql` (drop+re-add CONSTRAINT) **+** `apps/web/supabase/migrations/20251129032259_fix_audit_trail_user_id.sql` (DROP NOT NULL + COMMENT) **+** `apps/web/supabase/migrations/20251122051943_fix_invoice_deletion_constraints.sql` (inline `ON DELETE SET NULL` on `performed_by`) | exact (3 composable analogs) |
| `apps/web/supabase/tests/database/super-admin-delete-user-fk.test.sql` (NEW) | PgTAP test (FK behavior + catalog assertion) | transactional BEGIN/ROLLBACK + `select plan(N)` + `select * from finish()` | `apps/web/supabase/tests/database/owner-role-rls.test.sql` (test structure, fixture setup, role switching, lives_ok/throws_ok) **+** `apps/web/supabase/tests/database/super-admin.test.sql` (super-admin identity setup; `delete from auth.users` precedent) | exact |
| `apps/web/supabase/schemas/03-accounts.sql` (MODIFY) | schema snapshot (declarative DDL source-of-truth) | declarative table definition | self (in-place edit of `created_by` / `updated_by` columns at lines 19-20 to add explicit `on delete set null`) | role-match (self-edit) |
| `apps/web/supabase/schemas/05-memberships.sql` (MODIFY) | schema snapshot | declarative | self (in-place edit of `created_by` / `updated_by` columns at lines 16-17) | role-match |
| `apps/web/supabase/schemas/50-inaudit-core.sql` (MODIFY) | schema snapshot | declarative | self | role-match |
| `apps/web/supabase/schemas/52-inaudit-core-fixed.sql` (MODIFY) | schema snapshot | declarative | self | role-match |
| `apps/web/supabase/schemas/55-inaudit-seed-data.sql` (MODIFY) | schema snapshot | declarative | self | role-match |
| `apps/web/supabase/schemas/61-rate-card-approval-workflow.sql` (MODIFY) | schema snapshot | declarative | self | role-match |
| `apps/web/supabase/schemas/62-ai-token-tracking.sql` (MODIFY) | schema snapshot | declarative | self | role-match |
| `apps/web/supabase/schemas/63-shipment-tracking-core.sql` (MODIFY) | schema snapshot | declarative | self (`created_by` line 88, `updated_by` line 89, `changed_by` lines 126/142) | role-match |
| `apps/web/supabase/schemas/66-master-bills.sql` (MODIFY) | schema snapshot | declarative | self | role-match |
| `apps/web/supabase/schemas/67-shipment-documents-core.sql` (MODIFY) | schema snapshot | declarative | self (`uploaded_by` line 76 — NOT NULL must be dropped; `deleted_by` line 78) | role-match |
| `apps/web/supabase/schemas/70-purchase-orders-core.sql` (MODIFY) | schema snapshot | declarative | self | role-match |
| `apps/web/supabase/schemas/74-po-shipment-links.sql` (MODIFY) | schema snapshot | declarative | self | role-match |

## Pattern Assignments

### `apps/web/supabase/migrations/<ts>_super_admin_delete_user_fk.sql` (NEW — DDL migration)

**Three composable analogs.** Use each for a distinct piece of the migration.

#### Analog A — DROP CONSTRAINT IF EXISTS / ADD CONSTRAINT with explicit ON DELETE
**Source:** `apps/web/supabase/migrations/20251129031238_fix_validation_audit_log_cascade.sql` (lines 4-17, 19-30)

```sql
-- Drop the existing constraint (if it exists with different names)
ALTER TABLE public.validation_audit_log
DROP CONSTRAINT IF EXISTS validation_audit_log_invoice_id_fkey;

ALTER TABLE public.validation_audit_log
DROP CONSTRAINT IF EXISTS fk_validation_audit_log_invoice;

-- Re-add the constraint with ON DELETE CASCADE
-- This ensures when an invoice is deleted, its validation audit logs are also deleted
ALTER TABLE public.validation_audit_log
ADD CONSTRAINT validation_audit_log_invoice_id_fkey
FOREIGN KEY (invoice_id)
REFERENCES public.invoices(id)
ON DELETE CASCADE;
```

**Apply to:** every column in the per-column policy table from D-03. Replace `validation_audit_log` / `invoice_id` / `public.invoices(id)` / `CASCADE` with the per-column triple. **Always include `IF EXISTS`** on the DROP — the live constraint name may differ from the auto-generated `<table>_<column>_fkey` if a prior migration explicitly named it (see Pitfall 1 in RESEARCH.md). For columns getting SET NULL, change the final clause to `ON DELETE SET NULL`.

**Pattern divergence vs. analog:** The analog drops/re-adds 3 constraints. The new migration enumerates ~30+ constraints across 13+ tables. The shape per column is identical; the file is just longer.

#### Analog B — DROP NOT NULL paired with the FK redefinition (for SET NULL on a NOT NULL column)
**Source:** `apps/web/supabase/migrations/20251129032259_fix_audit_trail_user_id.sql` (lines 5-7, 44-49)

```sql
-- Make user_id nullable in invoice_audit_trail
ALTER TABLE public.invoice_audit_trail
ALTER COLUMN user_id DROP NOT NULL;

-- (...later in the same migration...)

-- Also make validation_audit_log.performed_by nullable for consistency
ALTER TABLE public.validation_audit_log
ALTER COLUMN performed_by DROP NOT NULL;

COMMENT ON COLUMN public.invoice_audit_trail.user_id IS 'User who performed the action. NULL for system/service operations (e.g., email ingestion, Edge Functions)';
COMMENT ON COLUMN public.validation_audit_log.performed_by IS 'User who performed the action. NULL for system/service operations';
```

**Apply to:** every NOT NULL column getting SET NULL — per RESEARCH.md, that's **5 columns** (not 4 as CONTEXT.md D-04 says, after reconciling Conflicts #1, #2, #3):
1. `public.invoice_audit_trail.user_id` — *already* nullable per migration `20251129032259`; include the DROP NOT NULL anyway as a no-op for self-containedness with a comment per RESEARCH.md Open Question 1.
2. `public.rate_card_comments.user_id`
3. `public.shipment_documents.uploaded_by`
4. `public.invoice_comments.created_by` (added per RESEARCH.md Conflict #2)
5. `public.discrepancy_resolutions.created_by` (added per RESEARCH.md Conflict #2)

**DROP NOT NULL must precede the FK ADD CONSTRAINT** for the same column (see Pitfall 2 in RESEARCH.md). Add a `COMMENT ON COLUMN` clarifying the new nullability semantics — the analog's comment phrasing ("NULL after that user is deleted; NULL also for service-role/Edge Function operations") is the model.

#### Analog C — Inline `ON DELETE SET NULL` syntax for the new constraint clause
**Source:** `apps/web/supabase/migrations/20251122051943_fix_invoice_deletion_constraints.sql` (line 41)

```sql
-- Who performed the action
performed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
```

**Apply to:** the `ADD CONSTRAINT ... FOREIGN KEY (...) REFERENCES auth.users(id) ON DELETE SET NULL` syntax in every SET-NULL-policy ALTER block. This is the established repo idiom for the SET NULL action; matches the style operators expect to see in PR review.

#### Analog D — Final DO $$ assertion block (D-07 verbatim from CONTEXT.md)
**Source:** CONTEXT.md D-07 — verbatim. No prior repo analog for an end-of-migration assertion DO block, but the pattern of `DO $$ ... RAISE EXCEPTION ... $$` is standard PL/pgSQL.

```sql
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
    and c.confdeltype in ('a', 'r');  -- 'a' = NO ACTION, 'r' = RESTRICT
  if bad_count > 0 then
    raise exception 'Migration incomplete: % public.* FK(s) to auth.users still have NO ACTION/RESTRICT', bad_count;
  end if;
end $$;
```

**Apply to:** the very end of the migration file, after every per-column ALTER. This block is the safety net that catches any FK the hand-enumeration missed (e.g., FKs added by migrations on tables that have no schema-file home — RESEARCH.md Conflict #5 lists ~70+ such tables). If `bad_count > 0`, the migration aborts and rolls back.

#### Migration shell (assembled from the analogs)
A complete migration file looks like:

```sql
-- Per-column ALTER blocks grouped by table (Analog A + B + C)
-- Each block:
--   1. (if NOT NULL) ALTER COLUMN ... DROP NOT NULL;
--   2. ALTER TABLE ... DROP CONSTRAINT IF EXISTS <name>_fkey;
--   3. ALTER TABLE ... ADD CONSTRAINT <name>_fkey FOREIGN KEY (col)
--        REFERENCES auth.users(id) ON DELETE {CASCADE|SET NULL};
--   4. (optional, for clarity on SET NULL columns) COMMENT ON COLUMN ...

-- ============================================================
-- Final assertion: zero NO ACTION / RESTRICT FKs to auth.users
-- ============================================================
do $$ ... $$;  -- Analog D verbatim
```

---

### `apps/web/supabase/tests/database/super-admin-delete-user-fk.test.sql` (NEW — PgTAP test)

**Two composable analogs.** Use the first for structure, the second for super-admin identity / direct `delete from auth.users` precedent.

#### Analog A — Structure: BEGIN/ROLLBACK, plan(N), fixture setup, lives_ok/throws_ok, finish()
**Source:** `apps/web/supabase/tests/database/owner-role-rls.test.sql` (lines 1-23, 86-90, 95-150, 222-227)

**Test file shell:**
```sql
BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(N);  -- adjust N to match number of select-assertion calls

-- ============================================================
-- FIXTURE SETUP
-- ============================================================

-- Create test users via the helper
select tests.create_supabase_user('cascade_test_user', 'cascade-test@trizel.com');
select tests.create_supabase_user('setnull_test_user', 'setnull-test@trizel.com');
select tests.create_supabase_user('integration_test_user', 'integration-test@trizel.com');
select tests.create_supabase_user('team_owner', 'team-owner@trizel.com');

-- Switch to service_role for setup operations
set local role service_role;

-- Create a team account so we can attach memberships / dependent rows
select public.create_team_account('FKTestTeam'::text, tests.get_supabase_uid('team_owner'));

-- Pin the account_id in a session variable for cross-role reuse (see owner-role-rls.test.sql:28)
select set_config('test.account_id', makerkit.get_account_id_by_slug('fktestteam')::text, true);

-- ... per-test setup (insert dependent rows referencing each test user) ...

-- ============================================================
-- TEST 1: CASCADE behavior (D-08 step 1)
-- ============================================================
-- (assertions go here — see Analog B for the delete-from-auth.users precedent)

-- ============================================================
-- TEST 2: SET NULL behavior (D-08 step 2)
-- ============================================================

-- ============================================================
-- TEST 3: Happy-path integration (D-08 step 3)
-- ============================================================

-- ============================================================
-- TEST 4: pg_constraint catalog assertion (D-08 step 4)
-- ============================================================

select * from finish();
ROLLBACK;
```

**Concrete fixture pattern from analog (lines 16-52):**
```sql
select tests.create_supabase_user('primary_owner', 'primary_owner@test.com');
select tests.create_supabase_user('owner_user', 'owner_user@test.com');
select tests.create_supabase_user('member_user', 'member_user@test.com');
select tests.create_supabase_user('viewer_user', 'viewer_user@test.com');

set local role service_role;
select public.create_team_account('OwnerRLSTest'::text, tests.get_supabase_uid('primary_owner'));

select set_config('test.account_id', makerkit.get_account_id_by_slug('ownerrlstest')::text, true);

insert into public.accounts_memberships (account_id, user_id, account_role)
values (
  current_setting('test.account_id')::uuid,
  tests.get_supabase_uid('owner_user'),
  'owner'
);
```

**Concrete assertion patterns from analog:**
- `select lives_ok($$ <stmt> $$, '<message>');` — line 100, 116, 133, 147, 158, 176
- `select throws_ok($$ <stmt> $$, '<error msg>', '<test name>');` — lines 189-192
- Role switching: `set local role postgres;` / `set local role service_role;` / `select makerkit.authenticate_as('user_label');`

#### Analog B — Super-admin identity setup AND direct `delete from auth.users` precedent
**Source:** `apps/web/supabase/tests/database/super-admin.test.sql` (lines 14-32, 173-176)

**Super-admin setup (lines 23-32):**
```sql
create or replace function makerkit.setup_super_admin() returns void as $$
begin
    perform makerkit.authenticate_as('super_admin');
    perform makerkit.set_mfa_factor();
    perform makerkit.set_session_aal('aal2');
    perform makerkit.set_super_admin();
end $$ language plpgsql;

-- Test super admin with AAL2
select makerkit.setup_super_admin();
```

**Direct DELETE FROM auth.users precedent (lines 173-176):**
```sql
do $$
begin
    delete from public.accounts where id = tests.get_supabase_uid('regular_user');
end $$;
```

This proves direct `delete from auth.users where id = ...` is a valid PgTAP idiom in this repo. Use the same shape — wrapped in `do $$ ... $$` if you need PL/pgSQL semantics, or as a plain SQL statement otherwise — to exercise the FK CASCADE/SET NULL behavior in tests 1-3.

**Critical for this phase (per RESEARCH.md Pitfall 5):** Do **NOT** attempt `select auth.admin.delete_user(...)` — no such SQL function exists. `delete from auth.users where id = tests.get_supabase_uid('label')` is the only PgTAP-compatible mechanism.

#### Catalog assertion test (D-08 step 4) — verbatim from RESEARCH.md Example 6
```sql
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
```

**Pattern divergence vs. owner-role-rls.test.sql:** That analog tests RLS-policy enforcement; this test exercises FK constraint behavior under DELETE. The structure (BEGIN/plan/fixture/assertions/finish/ROLLBACK) is identical; only the assertion bodies differ.

---

### Schema snapshot files (12 modifications) — `apps/web/supabase/schemas/*.sql`

**All 12 files share the same modification pattern.** The analog is the file itself — each schema declaration is edited in place to add the new `on delete` clause and (for the 5 NOT NULL columns) drop the `not null` clause.

#### Pattern: in-place column-declaration edit
**Source for the syntax:** `apps/web/supabase/schemas/03-accounts.sql:12` already shows the full `references auth.users on delete cascade not null` form for `primary_owner_user_id`. Copy this idiom for every other auth.users FK declaration.

**Before (typical stale snapshot — `03-accounts.sql:19-20`):**
```sql
created_by uuid references auth.users,
updated_by uuid references auth.users,
```

**After (snapshot synced with migration's SET NULL action):**
```sql
created_by uuid references auth.users on delete set null,
updated_by uuid references auth.users on delete set null,
```

**For `67-shipment-documents-core.sql:76` (the NOT NULL `uploaded_by` case):**

Before:
```sql
uploaded_by uuid references auth.users not null default auth.uid(),
```

After:
```sql
uploaded_by uuid references auth.users on delete set null default auth.uid(),
-- (note: NOT NULL clause removed)
```

**For columns already correct (already CASCADE) — verify and leave alone:**

`03-accounts.sql:12` already has `references auth.users on delete cascade not null` for `primary_owner_user_id` — **no edit needed**.
`05-memberships.sql:11` already has `references auth.users on delete cascade not null` for `user_id` — **no edit needed**.

#### File-specific anchors (where the planner finds the exact lines to edit)

| File | Lines to edit | Action |
|------|--------------|--------|
| `03-accounts.sql` | 19, 20 (`created_by`, `updated_by`) | Add `on delete set null` |
| `05-memberships.sql` | 16, 17 (`created_by`, `updated_by`) | Add `on delete set null` |
| `50-inaudit-core.sql` | All `created_by`/`updated_by`/`reviewed_by` columns on carriers/service_types/organizations/activities/agreement_types/rate_cards/invoices/email_settings (per CONTEXT.md canonical_refs) | Add `on delete set null`; for the NOT NULL `invoice_audit_trail.user_id` (line ~294 per debug artifact), drop `not null` AND add `on delete set null` |
| `52-inaudit-core-fixed.sql` | Newer versions of inaudit-core columns plus `invoice_audit_trail.user_id`, `invoice_validations.reviewed_by` | Same treatment as 50-inaudit-core; reconcile per D-05 |
| `55-inaudit-seed-data.sql` | Lines ~219 (`invoice_comments.created_by` NOT NULL), ~276 (`discrepancy_resolutions.created_by` NOT NULL) | Drop `not null` AND add `on delete set null` |
| `61-rate-card-approval-workflow.sql` | `rate_card_comments.user_id` (NOT NULL) | Drop `not null` AND add `on delete set null` |
| `62-ai-token-tracking.sql` | `ai_token_usage.created_by` | Add `on delete set null` |
| `63-shipment-tracking-core.sql` | 88, 89 (`shipments.created_by`/`updated_by`), 126, 142 (`shipment_events.changed_by`, `shipment_status_history.changed_by`) | Add `on delete set null` |
| `66-master-bills.sql` | `master_bills.created_by`/`updated_by` | Add `on delete set null` |
| `67-shipment-documents-core.sql` | 76 (`uploaded_by` NOT NULL), 78 (`deleted_by` nullable) | Drop `not null` on 76 AND add `on delete set null`; add `on delete set null` to 78 |
| `70-purchase-orders-core.sql` | `purchase_orders.created_by`/`updated_by`, `po_lines.created_by`/`updated_by` | Add `on delete set null` |
| `74-po-shipment-links.sql` | `po_shipment_links.created_by` | Add `on delete set null` |

**Pattern divergence:** RESEARCH.md Conflict #5 documents that the live DB has FKs from tables (`charge_codes`, `vendor_management.*`, `account_tax_rates`, etc.) that do **not** appear in any schema file. For those, the migration is the schema's only home — there is no schema-file edit to make. The 12 files above are the comprehensive schema-snapshot edit set; anything beyond is inherent drift from the schema-file → migration disconnect and is acceptable per RESEARCH.md Pitfall 3.

---

## Shared Patterns

### Migration safety: idempotent DROP CONSTRAINT
**Source:** `apps/web/supabase/migrations/20251129031238_fix_validation_audit_log_cascade.sql:5-9`

```sql
ALTER TABLE public.validation_audit_log
DROP CONSTRAINT IF EXISTS validation_audit_log_invoice_id_fkey;

ALTER TABLE public.validation_audit_log
DROP CONSTRAINT IF EXISTS fk_validation_audit_log_invoice;
```

**Apply to:** every DROP CONSTRAINT in the new migration. The `IF EXISTS` clause makes the migration tolerant of (a) name drift from prior manual migrations, (b) re-runs, and (c) constraints that were never created in some environments. RESEARCH.md Pitfall 1 and Pitfall 6 both depend on this pattern.

### Comment-on-column nullability semantics
**Source:** `apps/web/supabase/migrations/20251129032259_fix_audit_trail_user_id.sql:48`

```sql
COMMENT ON COLUMN public.invoice_audit_trail.user_id IS 'User who performed the action. NULL for system/service operations (e.g., email ingestion, Edge Functions)';
```

**Apply to:** every column where the migration changes nullability semantics (the 5 NOT NULL → nullable columns). Comment text should explain when NULL appears now (e.g., "after the user is deleted; also for service-role operations"). Reviewer-friendly and self-documenting.

### Test fixture: account_id session variable
**Source:** `apps/web/supabase/tests/database/owner-role-rls.test.sql:25-28`

```sql
-- Store the account_id in a session variable so we can reference it after slug changes
-- (the update_slug_from_account_name trigger changes the slug when name is updated).
-- Session variables are accessible from any role context, unlike temp tables.
select set_config('test.account_id', makerkit.get_account_id_by_slug('ownerrlstest')::text, true);

-- Later: current_setting('test.account_id')::uuid
```

**Apply to:** the new test file's fixture block. Avoids repeated `get_account_id_by_slug` calls and survives role switches.

### Test fixture: role switching for service_role setup
**Source:** `apps/web/supabase/tests/database/owner-role-rls.test.sql:22, 92, 106-108`

```sql
set local role service_role;
-- ... do INSERTs/UPDATEs that need to bypass RLS ...
set local role postgres;
-- or:
select makerkit.authenticate_as('user_label');
```

**Apply to:** every place in the new test file that needs to insert dependent rows (use `service_role`) or evaluate from a specific user's perspective (use `makerkit.authenticate_as`).

### Per-env deploy runbook
**Source:** `docs/MULTI_ENV_SETUP_GUIDE.md:31-42` and `apps/web/package.json:28`

```bash
cd apps/web

# Dev
supabase link --project-ref fdzlhlgcytfcmgyelgme
supabase db push

# QA
supabase link --project-ref quphjipmrzdzfdjmktsb
supabase db push

# Prod
supabase link --project-ref kobqncidlxkzzsukdpzp
supabase db push
```

**Apply to:** the deploy plan in PLAN.md (Wave 3 / final). After each `db push`, the manual smoke is: create a disposable test user via the admin UI → delete via the admin UI → confirm success toast and that the user no longer appears in the admin list (per CONTEXT.md D-10).

---

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| (none) | — | — | Every file class in this phase has a strong in-repo precedent. The DDL migration shape is well-established (`fix_validation_audit_log_cascade`, `fix_audit_trail_user_id`, `fix_invoice_deletion_constraints`); the PgTAP test shape is well-established (`owner-role-rls.test.sql`, `super-admin.test.sql`); the schema snapshot edits are self-edits to existing declarations. |

**Notable absence (called out for planner awareness, not blocking):** No prior migration in the repo has used the `DO $$ ... RAISE EXCEPTION $$` end-of-file assertion pattern. The block is novel for this codebase but uses standard PL/pgSQL — copy verbatim from CONTEXT.md D-07.

---

## Metadata

**Analog search scope:**
- `apps/web/supabase/migrations/*.sql` — for DDL pattern references
- `apps/web/supabase/tests/database/*.sql` — for PgTAP test patterns
- `apps/web/supabase/schemas/*.sql` — for declarative-snapshot patterns
- `docs/MULTI_ENV_SETUP_GUIDE.md` — for per-env deploy runbook

**Files scanned:** 7 analog files read in full (3 migrations + 2 PgTAP tests + 2 helper bootstraps); 12 schema files spot-checked for line numbers.

**Pattern extraction date:** 2026-04-18
