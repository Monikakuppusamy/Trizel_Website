# Phase 32: Super Admin Delete User FK Migration - Context

**Gathered:** 2026-04-18
**Status:** Ready for planning
**Branch:** `fix/trz7-delete-user-fk` (service-layer fix already landed in 98008cb6)

<domain>
## Phase Boundary

Add explicit `ON DELETE` actions (CASCADE or SET NULL) to every FK column in `public.*` that references `auth.users(id)` and currently uses the implicit `NO ACTION` / `RESTRICT`, so a Super Admin can hard-delete an `auth.users` row without hitting a Postgres `foreign_key_violation` (SQLSTATE 23503).

Ships:
1. A single Supabase migration (`apps/web/supabase/migrations/<ts>_super_admin_delete_user_fk.sql`).
2. Synced schema snapshot in `apps/web/supabase/schemas/` so future `supabase db diff` runs are clean.
3. PgTAP coverage in `apps/web/supabase/tests/database/` proving CASCADE / SET NULL behavior and asserting zero remaining `NO ACTION` / `RESTRICT` FKs to `auth.users` in `public.*`.
4. Deploy via `supabase db push` to Dev → QA → Prod with a post-deploy smoke check (Super Admin deletes a disposable test user) in each environment.

**Explicitly NOT in scope** (already locked in REQUIREMENTS.md "Out of Scope"):
- Soft-delete workflow / `deleted_at` column.
- Any change to `deleteUserAction`, `AdminAuthUserService`, or admin UI (error surfacing already shipped on this branch).
- `kit.*` schema changes — only `public.*` FKs are touched.
- Backfill / cleanup of pre-existing orphan rows (handled opportunistically by the migration; SET NULL is idempotent and CASCADE never fires on missing parents).
- Automated FK-action linter / CI check (deferred per REQUIREMENTS.md).

</domain>

<decisions>
## Implementation Decisions

### Per-Column Policy Approach
- **D-01:** Planner produces the per-column policy table in `32-01-PLAN.md` by applying the heuristic in **D-02** to every column enumerated in the debug artifact (and any additional `auth.users(id)` FKs in `public.*` it discovers via `pg_constraint`). User approves the table once at the PLAN stage rather than walking columns individually here.
- **D-02:** Heuristic the planner MUST apply, in this order:
  1. **Audit / history / metadata columns** (`created_by`, `updated_by`, `reviewed_by`, `changed_by`, `deleted_by`, `uploaded_by`, and `user_id` on `*_audit_trail` / `*_comments` / `*_validations` style tables) → **`ON DELETE SET NULL`**. If currently `NOT NULL`, also drop the `NOT NULL` constraint. Preserves the audit/forensic record after the user is deleted.
  2. **Ownership / personal-association columns** where the owning row is meaningless without the user → **`ON DELETE CASCADE`**. (Note: in this codebase, the only such cases — `accounts.primary_owner_user_id`, `accounts_memberships.user_id`, `invitations.invited_by`, `one_time_tokens.user_id` — already have CASCADE; the planner verifies and leaves them alone.)
  3. **Default for ambiguous columns** → **`ON DELETE SET NULL`** (data-preserving). Planner flags the column in the rationale column with "ambiguous — defaulted to SET NULL" so the user can override at PLAN review.
- **D-03:** Per-column rationale (1 sentence per column) is recorded in `32-01-PLAN.md` as a markdown table with columns: `schema.table.column | current FK action | new FK action | NOT NULL change | rationale`. This satisfies USR-03 directly.

### NOT NULL Columns
- **D-04:** All four currently-NOT-NULL `auth.users` references — `public.invoice_audit_trail.user_id`, `public.rate_card_comments.user_id`, `public.shipment_documents.uploaded_by`, `public.invoice_discrepancies.user_id` — get **drop NOT NULL + ON DELETE SET NULL**. Audit/forensic trail integrity wins over identity. Planner must:
  1. Verify any application read paths against these columns tolerate `NULL` (or add a `coalesce(user_id::text, 'deleted user')` style display fallback in the migration if needed — but UI changes are out of scope, so prefer to confirm tolerance).
  2. Confirm no RLS policy or trigger on these tables hard-requires `user_id IS NOT NULL`.
- **D-05:** `public.invoice_discrepancies.user_id` (older `50-inaudit-core.sql`) vs `public.invoice_validations.reviewed_by` (newer `52-inaudit-core-fixed.sql`) — debug artifact flagged "verify vs 52-fixed". Planner confirms which schema is live in production and applies the FK change to the live one only; if both tables exist, both get the treatment.

### Migration Shape
- **D-06:** **Hand-enumerated `ALTER TABLE ... DROP CONSTRAINT / ADD CONSTRAINT` per column** for every FK in the per-column table from D-03. One statement per column, grouped by table, in a single transaction. Reviewable in the migration diff and traceable back to the rationale table.
- **D-07:** **Plus** an assertion query at the end of the migration that fails the migration if any FK to `auth.users(id)` in `public.*` still has `NO ACTION` or `RESTRICT`:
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
  This satisfies USR-02 directly and catches any FK the hand-enumeration missed (newer schemas added since the debug artifact was written).

### Test Coverage
- **D-08:** **Class-based PgTAP tests** in `apps/web/supabase/tests/database/super-admin-delete-user-fk.test.sql`:
  1. **CASCADE behavior test** — insert a user; insert dependent rows in 2-3 representative CASCADE-policy tables (e.g., `accounts_memberships`, `invitations`); delete the user; assert the dependent rows are gone.
  2. **SET NULL behavior test** — insert a user; insert dependent rows in 2-3 representative SET NULL-policy tables (e.g., `invoice_audit_trail`, `rate_card_comments`, one `*_by` column on a `50-inaudit-core` table); delete the user; assert the FK columns are now NULL and the rows still exist.
  3. **Happy-path integration test** — insert a user with rows in EVERY class of dependent table enumerated in the debug artifact; delete the user; assert no `foreign_key_violation` is raised and the user row is gone. Directly validates USR-01.
  4. **Constraint assertion test** — run the same `pg_constraint` query as the migration's D-07 assertion, assert zero `NO ACTION` / `RESTRICT` FKs to `auth.users` remain in `public.*`. Validates USR-02 at suite-run time, not just at migration-apply time.
- **D-09:** Use existing `basejump-supabase_test_helpers` patterns from `apps/web/supabase/tests/admin-account-creation.test.sql` for test-user setup. Wrap each test in `BEGIN`/`ROLLBACK` so the suite is rerunnable.

### Deploy
- **D-10:** Standard sequential deploy via `supabase db push` against Dev (`fdzlhlgcytfcmgyelgme`), then QA (`quphjipmrzdzfdjmktsb`), then Prod (`kobqncidlxkzzsukdpzp`). Per-env smoke check: create a disposable test user via the admin UI, then delete via the admin UI, confirm success toast and that the user no longer appears in the admin list. The smoke-check user owns no business data — just a plain account — so SET NULL / CASCADE behavior is mostly exercised via the PgTAP suite, not the prod smoke.
- **D-11:** No maintenance window; the migration is metadata-only DDL on FK constraints (no data rewrite, no table lock beyond the `ALTER TABLE` short window). Prefer running outside peak hours but no formal window.

### Schema Snapshot
- **D-12:** After the migration is written, the schema files in `apps/web/supabase/schemas/` (specifically `03-accounts.sql`, `05-memberships.sql`, `50-inaudit-core.sql`, `52-inaudit-core-fixed.sql`, `55-inaudit-seed-data.sql`, `61-rate-card-approval-workflow.sql`, `62-ai-token-tracking.sql`, `63-shipment-tracking-core.sql`, `66-master-bills.sql`, `67-shipment-documents-core.sql`, `70-purchase-orders-core.sql`, `74-po-shipment-links.sql`) are updated in the same commit so each FK column declaration carries the new `ON DELETE` action and any dropped `NOT NULL`. Satisfies USR-05 schema-snapshot clause and keeps `supabase db diff` clean for future migrations.

### Claude's Discretion
- Exact naming of the migration file timestamp suffix (`super_admin_delete_user_fk` is fine).
- Whether to split the migration into one `ALTER TABLE` per table vs one per column (both end up identical post-apply; planner picks the more readable shape).
- PgTAP plan numbers and test naming within the test file.
- Whether the assertion query (D-07) lives in a shared helper function or is inlined in the migration's DO block.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase Source-of-Truth Documents
- `.planning/debug/super-admin-delete-user-fails.md` — Authoritative enumeration of the ~15 blocking FK columns (NOT NULL vs nullable groupings), root-cause analysis of both bugs, and the explicit deferral of the migration to this phase.
- `.planning/REQUIREMENTS.md` (USR-01 through USR-05) — Acceptance criteria for this phase including verification queries and per-env deploy.
- `.planning/ROADMAP.md` (Phase 32 section) — Goal statement and success criteria.

### Schemas Touched (per Evidence in debug artifact)
- `apps/web/supabase/schemas/03-accounts.sql` — `accounts.created_by` / `updated_by` (nullable). `accounts.primary_owner_user_id` already CASCADE — verify and leave alone.
- `apps/web/supabase/schemas/05-memberships.sql` — `accounts_memberships.created_by` / `updated_by` (nullable). `accounts_memberships.user_id` already CASCADE.
- `apps/web/supabase/schemas/07-invitations.sql` — `invitations.invited_by` already CASCADE; verify only.
- `apps/web/supabase/schemas/12-one-time-tokens.sql` — `one_time_tokens.user_id` already CASCADE; verify only.
- `apps/web/supabase/schemas/50-inaudit-core.sql` — Many `created_by`/`updated_by` on carriers/service_types/organizations/activities/agreement_types/rate_cards/invoices/email_settings; `invoice_validations.reviewed_by`; `invoice_discrepancies.user_id` (NOT NULL).
- `apps/web/supabase/schemas/52-inaudit-core-fixed.sql` — Newer versions of inaudit-core columns plus `invoice_audit_trail.user_id` (NOT NULL); `invoice_validations.reviewed_by`. Planner reconciles vs `50-inaudit-core.sql`.
- `apps/web/supabase/schemas/55-inaudit-seed-data.sql` — `created_by` (NOT NULL) and `updated_by` (nullable) on seed tables (lines 219-278).
- `apps/web/supabase/schemas/61-rate-card-approval-workflow.sql` — `rate_card_comments.user_id` (NOT NULL).
- `apps/web/supabase/schemas/62-ai-token-tracking.sql` — `ai_token_usage.created_by` (nullable).
- `apps/web/supabase/schemas/63-shipment-tracking-core.sql` — `shipments.created_by`/`updated_by`, `shipment_events.changed_by`, `shipment_status_history.changed_by` (all nullable).
- `apps/web/supabase/schemas/66-master-bills.sql` — `master_bills.created_by`/`updated_by` (nullable).
- `apps/web/supabase/schemas/67-shipment-documents-core.sql` — `shipment_documents.uploaded_by` (NOT NULL) and `deleted_by` (nullable).
- `apps/web/supabase/schemas/70-purchase-orders-core.sql` — `purchase_orders.created_by`/`updated_by` and `po_lines.created_by`/`updated_by` (nullable).
- `apps/web/supabase/schemas/74-po-shipment-links.sql` — `po_shipment_links.created_by` (nullable).
- `apps/web/supabase/schemas/29-subcontractor-charge-code-markups.sql` (or wherever it lives) — `subcontractor_charge_code_markups.created_by`/`updated_by` (nullable, per debug artifact).

### Pattern References
- `apps/web/supabase/tests/admin-account-creation.test.sql` — Reference pattern for pgTAP test-user setup, JWT claim impersonation, BEGIN/ROLLBACK wrapping.
- `apps/web/supabase/tests/database/` — Existing test directory; new test file goes here.
- `packages/features/admin/src/lib/server/services/admin-auth-user.service.ts` (post-fix, commit 98008cb6) — Service-layer error surfacing already in place; this is what will report any 23503 in prod if a column is missed.

### Conventions
- `.planning/codebase/CONVENTIONS.md` (DB section) — snake_case tables/functions, RLS naming patterns.
- `.planning/codebase/TESTING.md` (Database Testing section) — pgTAP via `basejump-supabase_test_helpers`, location `apps/web/supabase/tests/database/`, run via `pnpm supabase:web:test`.
- `CLAUDE.md` (Migration Workflow section) — `pnpm --filter web supabase migration new <name>` to create file, `pnpm --filter web supabase db push` to apply, `pnpm supabase:web:typegen` to regenerate types after. NEVER `pnpm supabase:web:reset` (data-destructive).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Existing CASCADE patterns** — `accounts.primary_owner_user_id`, `accounts_memberships.user_id`, `invitations.invited_by`, `one_time_tokens.user_id` are already correctly CASCADEd; the migration uses the same syntax convention (`references auth.users on delete cascade`).
- **`basejump-supabase_test_helpers`** — already wired into `apps/web/supabase/tests/`. Provides `tests.create_supabase_user` / JWT-claim helpers used in `admin-account-creation.test.sql`.
- **Service-layer error surfacing** — `AdminAuthUserService.deleteUser()` (commit 98008cb6) now logs the real Supabase error via `getLogger()` and includes the message in the thrown Error. Means any FK column missed by this migration WILL surface a clear `23503 ... violates foreign key constraint "<name>" on table "<table>"` in both server logs and the admin toast — making future gap diagnosis easy.

### Established Patterns
- **Migration naming** — Existing migrations use `YYYYMMDDHHMMSS_descriptive_name.sql` (see `20260415032531_fix_rls_security_advisor_warnings.sql`). Use `<ts>_super_admin_delete_user_fk.sql` or similar.
- **Schema file numbering** — schemas live in `apps/web/supabase/schemas/` numbered by domain area (`03-`, `05-`, `50-`, `52-`, `61-`, etc.). Migration touches files; the schema-file edits in the same commit ARE the snapshot sync.
- **DDL-only migrations** — Several existing migrations (e.g., `20260412043215_fix_owner_role_rls_alignment.sql`, `20260415032531_fix_rls_security_advisor_warnings.sql`) are pure DDL with no data rewrite — same shape as this migration.

### Integration Points
- **No app-layer integration** — This phase is database-only. The admin delete UI flow already routes through `AdminAuthUserService.deleteUser()` → `supabase.auth.admin.deleteUser()`; the fix lives entirely below that interface in Postgres FK constraints.
- **TypeScript types** — `pnpm supabase:web:typegen` after migration to regenerate `~/lib/database.types`. Planner includes this as an explicit step. Some `*_by` columns become nullable where they weren't, so generated types may flip from `string` to `string | null` — TypeScript may surface a few non-null assumptions in the codebase that the planner needs to chase down (or scope a follow-up quick task if many).

### Constraints
- **`primary_owner_user_id` is CASCADE on accounts** — When a user is deleted, every personal account they own (and any team account where they're the primary owner) is also deleted via CASCADE. That cascade in turn fires CASCADE through `accounts_memberships.account_id` and any other `account_id ON DELETE CASCADE` FKs. So the surface area of a user delete is much larger than just the auth.users row — the planner should think about whether the PgTAP "happy path" test exercises this transitive cascade explicitly.
- **`SECURITY DEFINER` functions on these tables** — None of the FK changes affect function bodies, but the planner verifies no `SECURITY DEFINER` function on a touched table assumes `*_by IS NOT NULL` (would throw a runtime null-deref).
- **Branch already has uncommitted-but-needed app code** — `fix/trz7-delete-user-fk` already contains the service-layer error-surfacing fix (commit 98008cb6). New migration commits land on the same branch. PR will include both halves of TRZ-7.

</code_context>

<specifics>
## Specific Ideas

- **Migration assertion query** is spelled out verbatim in D-07 — planner copies it (or the helper-function version) into the migration. The same query becomes the body of the constraint-assertion PgTAP test in D-08 step 4.
- **Heuristic phrasing for the planner** is spelled out verbatim in D-02 — planner uses these exact category labels in the per-column rationale table for traceability ("audit/history/metadata", "ownership/personal-association", "ambiguous — defaulted to SET NULL").
- **PgTAP test patterns** to follow: `apps/web/supabase/tests/admin-account-creation.test.sql` (reference structure + helpers).

</specifics>

<deferred>
## Deferred Ideas

- **Soft-delete workflow for `auth.users`** (`deleted_at` column + filtering views) — would change the entire shape of "delete a user". Out of scope per REQUIREMENTS.md; future milestone if data-retention rules tighten.
- **Type-to-confirm UX on admin delete** — UX safety net for irreversible action. Future quick task or admin-UX milestone.
- **CI lint check that fails when new `auth.users(id)` FKs lack explicit `ON DELETE`** — the right durable guard against this regressing. Defer until after this migration ships and we know the assertion query works as expected; then convert it into a CI-time check.
- **Backfill / cleanup of pre-existing orphan rows** — out of scope; SET NULL is idempotent and CASCADE never fires on missing parents, so the migration tolerates orphans. Dedicated cleanup job is a separate quick task if/when needed.
- **UI fallback display for SET NULL'd `*_by` columns** — if any UI surface assumes `created_by`/`uploaded_by` is non-null and deref's `users.full_name` etc., it will break for rows belonging to deleted users. Planner spot-checks during planning; if any actual breakage is found, plan a follow-up quick task — out of scope for this phase.

</deferred>

---

*Phase: 32-super-admin-delete-user-fk-migration*
*Context gathered: 2026-04-18*
