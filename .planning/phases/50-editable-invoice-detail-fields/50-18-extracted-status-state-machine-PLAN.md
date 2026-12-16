---
phase: 50-editable-invoice-detail-fields
plan: 18
type: execute
wave: 11
depends_on: []
files_modified:
  - apps/web/supabase/schemas/50-inaudit-core.sql
  - apps/web/supabase/schemas/52-inaudit-core-fixed.sql
  - apps/web/supabase/migrations/<timestamp-A>_add_extracted_invoice_status.sql
  - apps/web/supabase/migrations/<timestamp-B>_backfill_extracted_invoice_status.sql
  - apps/web/supabase/tests/phase50-18-extracted-status.sql
  - apps/web/lib/database.types.ts
  - apps/web/supabase/functions/process-invoice/index.ts
  - apps/web/supabase/functions/process-incoming-emails/index.ts
  - apps/web/app/api/cron/validate-invoices/route.ts
  - apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts
  - apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts
  - apps/web/app/home/[account]/invoices/_components/invoice-list.tsx
  - apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx
  - apps/web/public/locales/en/invoices.json
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/check-invoice-editable.test.ts
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts
  - apps/web/app/api/cron/validate-invoices/__tests__/route.test.ts
autonomous: false
requirements:
  - EDIT-02  # D-02: terminal states are read-only — reinforced with corrected state machine via `extracted`

must_haves:
  truths:
    - "A freshly-uploaded invoice (after AI extraction completes) shows status 'extracted' and has editable fields"
    - "The validate-invoices cron promotes 'extracted' to 'validated' on clean rate-card match"
    - "The validate-invoices cron promotes 'extracted' to 'discrepancy_found' when rate-card mismatches exist"
    - "Existing stuck 'processing'-with-extracted-data invoices are reachable for editing after deploy (backfill)"
    - "'validated' invoices are read-only in the UI (no edit button visible on sections)"
    - "Typecheck on the entire monorepo is clean (post-typegen)"
  artifacts:
    - path: "apps/web/supabase/schemas/50-inaudit-core.sql"
      provides: "Primary schema source-of-truth — invoice_status enum includes 'extracted'"
      contains: "'extracted'"
    - path: "apps/web/supabase/schemas/52-inaudit-core-fixed.sql"
      provides: "Alternate schema source-of-truth — invoice_status enum includes 'extracted'"
      contains: "'extracted'"
    - path: "apps/web/supabase/migrations/<timestamp-A>_add_extracted_invoice_status.sql"
      provides: "Idempotent ALTER TYPE migration adding 'extracted' enum value"
      contains: "ADD VALUE IF NOT EXISTS 'extracted'"
    - path: "apps/web/supabase/migrations/<timestamp-B>_backfill_extracted_invoice_status.sql"
      provides: "Backfill migration moving stuck processing-with-extracted-data invoices to 'extracted'"
      contains: "UPDATE public.invoices SET status='extracted'"
    - path: "apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts"
      provides: "EDITABLE_STATUSES = ['received','processing','extracted','discrepancy_found']; TERMINAL_STATUSES = ['validated','approved','paid','disputed']"
      contains: "'extracted'"
    - path: "apps/web/app/api/cron/validate-invoices/route.ts"
      provides: "Validation cron promotes extracted -> {validated, discrepancy_found} with WHERE status='extracted' precondition"
      contains: ".eq('status', 'extracted')"
  key_links:
    - from: "edge fn process-invoice/index.ts (post-AI completion writes)"
      to: "public.invoices.status"
      via: "supabaseClient.from('invoices').update({status:'extracted'})"
      pattern: "status: 'extracted'"
    - from: "validate-invoices cron route"
      to: "public.invoices.status"
      via: "admin client update with WHERE status='extracted' precondition"
      pattern: "\\.eq\\('status', 'extracted'\\)"
    - from: "check-invoice-editable.ts EDITABLE_STATUSES"
      to: "invoice-edit-actions.ts (D-02 gate)"
      via: "isStatusEditable / checkInvoiceEditable"
      pattern: "EDITABLE_STATUSES"
---

<objective>
Add a new `'extracted'` value to the `public.invoice_status` Postgres enum and rewire the invoice lifecycle so that AI-completed invoices land in `extracted` (not the overloaded `processing`), the validation cron promotes them to `validated` / `discrepancy_found`, and the Phase 50 editability gate is restructured to `EDITABLE = ['received', 'processing', 'extracted', 'discrepancy_found']` and `TERMINAL = ['validated', 'approved', 'paid', 'disputed']`. Ship the enum-add in one migration, the data backfill in a separate migration (Postgres forbids ADD VALUE + USE in the same transaction), update edge fns, the cron, the editability helper, list/filter UI pills, i18n, and tests.

Purpose: D-02 of Phase 50 assumed a clean tri-state (`received | validated | discrepancy_found` editable) but the edge fn overloads `processing` for both "AI in flight" and "AI done — awaiting review", which left every auto-ingested invoice stuck in a state the editor blocks. Splitting `processing` into `processing` (AI in flight) + `extracted` (AI complete) restores D-02's intent and gives the cron a clear target for `extracted -> {validated, discrepancy_found}` promotion.

Output: Two migrations (enum-add, backfill), regenerated TypeScript types, edge fn writes pointing at `extracted`, cron route updating status with `WHERE status='extracted'` precondition, updated editability helper, list/filter UI + i18n strings, plus regression tests. The plan is `autonomous: false` because the db push + typegen step is a BLOCKING human-action checkpoint.
</objective>

<context>
@CLAUDE.md
@apps/web/CLAUDE.md
@apps/web/AGENTS.md
@apps/web/supabase/AGENTS.md
@.planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md
@.planning/phases/50-editable-invoice-detail-fields/50-PATTERNS.md
@.planning/phases/50-editable-invoice-detail-fields/50-01-PLAN.md
@.planning/phases/50-editable-invoice-detail-fields/50-09-PLAN.md
@apps/web/supabase/schemas/50-inaudit-core.sql
@apps/web/supabase/schemas/52-inaudit-core-fixed.sql
@apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts
@apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts
@apps/web/app/api/cron/validate-invoices/route.ts
@apps/web/supabase/functions/process-invoice/index.ts
@apps/web/supabase/functions/process-incoming-emails/index.ts
@apps/web/app/home/[account]/invoices/_components/invoice-list.tsx
@apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx
@apps/web/public/locales/en/invoices.json

<interfaces>
<!-- Current enum definition (both schema files, line 12) -->
```sql
create type public.invoice_status as enum (
  'received', 'processing', 'validated', 'discrepancy_found',
  'approved', 'disputed', 'paid'
);
```

<!-- Post-Plan-50-18 enum definition -->
```sql
create type public.invoice_status as enum (
  'received', 'processing', 'extracted', 'validated', 'discrepancy_found',
  'approved', 'disputed', 'paid'
);
```

<!-- Existing helper contract (check-invoice-editable.ts) — to be updated -->
```ts
export const EDITABLE_STATUSES = ['received', 'validated', 'discrepancy_found'] as const;
export const TERMINAL_STATUSES = ['approved', 'paid', 'disputed', 'processing'] as const;
// New (Plan 50-18) — corrected per 2026-05-22 user direction:
//   - received and processing are EDITABLE (transitional, last-write-wins race with AI in processing accepted under D-02)
//   - validated is TERMINAL (clean rate-card match; no edits needed)
//   - extracted is the new state for "AI done, awaiting validation cron"
export const EDITABLE_STATUSES = ['received', 'processing', 'extracted', 'discrepancy_found'] as const;
export const TERMINAL_STATUSES = ['validated', 'approved', 'paid', 'disputed'] as const;
```

<!-- Existing autoUpdateInvoiceStatus contract (update-status-action.ts ~line 170-235) — current logic gates on 'received' which never fires post-extraction -->
Postgres constraint: `ALTER TYPE ... ADD VALUE` can run inside a transaction in Postgres 12+, BUT the new value cannot be USED in the SAME transaction. Therefore:
  - Migration A: `ALTER TYPE public.invoice_status ADD VALUE IF NOT EXISTS 'extracted';`
  - Migration B: `UPDATE public.invoices SET status='extracted' WHERE status='processing' AND extracted_data IS NOT NULL;`
Two migration files are MANDATORY. Splitting forces a transaction boundary between the ALTER TYPE and the UPDATE.
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Update both schema source-of-truth files (enum literal)</name>
  <files>apps/web/supabase/schemas/50-inaudit-core.sql, apps/web/supabase/schemas/52-inaudit-core-fixed.sql</files>
  <read_first>
    - apps/web/supabase/schemas/50-inaudit-core.sql (line 12, `create type public.invoice_status`)
    - apps/web/supabase/schemas/52-inaudit-core-fixed.sql (line 12, `create type public.invoice_status`)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` section — scope table row 1; "Postgres enum constraints" subsection)
    - .planning/phases/50-editable-invoice-detail-fields/50-PATTERNS.md (section 1 — schema-file lockstep rule)
    - .planning/phases/50-editable-invoice-detail-fields/50-01-PLAN.md (the canonical "both schema files updated identically" precedent)
  </read_first>
  <action>
    In BOTH `apps/web/supabase/schemas/50-inaudit-core.sql` (line 12) AND `apps/web/supabase/schemas/52-inaudit-core-fixed.sql` (line 12), replace the existing enum definition:

    ```sql
    create type public.invoice_status as enum ('received', 'processing', 'validated', 'discrepancy_found', 'approved', 'disputed', 'paid');
    ```

    with:

    ```sql
    create type public.invoice_status as enum ('received', 'processing', 'extracted', 'validated', 'discrepancy_found', 'approved', 'disputed', 'paid');
    ```

    Insert `'extracted'` between `'processing'` and `'validated'` (preserves the natural workflow order: received -> processing -> extracted -> validated). NO other edits to either file. Per 50-PATTERNS.md section 1, both files MUST be updated identically so future `supabase db diff` runs remain no-op.
  </action>
  <verify>
    <automated>grep -c "'extracted'" apps/web/supabase/schemas/50-inaudit-core.sql apps/web/supabase/schemas/52-inaudit-core-fixed.sql</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "'extracted'" apps/web/supabase/schemas/50-inaudit-core.sql` returns >= 1
    - `grep -c "'extracted'" apps/web/supabase/schemas/52-inaudit-core-fixed.sql` returns >= 1
    - `grep -n "create type public.invoice_status" apps/web/supabase/schemas/50-inaudit-core.sql` shows the new 8-value enum line containing all 8 values in order
    - `diff <(grep "create type public.invoice_status" apps/web/supabase/schemas/50-inaudit-core.sql) <(grep "create type public.invoice_status" apps/web/supabase/schemas/52-inaudit-core-fixed.sql)` returns empty (identical between the two schema files)
    - Original ordering preserved: `grep -E "'received'.*'processing'.*'extracted'.*'validated'.*'discrepancy_found'.*'approved'.*'disputed'.*'paid'" apps/web/supabase/schemas/50-inaudit-core.sql` returns 1 match
  </acceptance_criteria>
  <done>Both schema files declare an 8-value invoice_status enum with 'extracted' inserted between 'processing' and 'validated'. Files are byte-equivalent on the enum line.</done>
</task>

<task type="auto">
  <name>Task 2: Create enum-add migration (Migration A) — idempotent ALTER TYPE</name>
  <files>apps/web/supabase/migrations/&lt;timestamp-A&gt;_add_extracted_invoice_status.sql</files>
  <read_first>
    - apps/web/supabase/schemas/50-inaudit-core.sql (verify Task 1 landed)
    - apps/web/supabase/migrations/ (find a recent additive migration to use as a header pattern — e.g. the Phase 50 audit-trail migration `*add_is_user_correction_to_audit_trail.sql`)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` "Postgres enum constraints" subsection — explains why ALTER TYPE and UPDATE must be in separate files)
    - CLAUDE.md (project memory `feedback_migrations.md` — NEVER hand-create migration files; ALWAYS use `pnpm --filter web supabase migration new`)
  </read_first>
  <action>
    Project rule (CLAUDE.md, `feedback_migrations.md`): NEVER hand-create timestamp-prefixed migration files. The executor agent MUST ask the user to run:

    ```bash
    pnpm --filter web supabase migration new add_extracted_invoice_status
    ```

    Wait for the user to confirm the file was created (it will appear under `apps/web/supabase/migrations/<actual-timestamp>_add_extracted_invoice_status.sql`). Then write the following SQL into that file:

    ```sql
    -- =====================================================
    -- Phase 50 / Plan 50-18 — Add 'extracted' value to invoice_status enum
    --
    -- Splits the overloaded 'processing' state into:
    --   'processing' — AI extraction in flight (read-only)
    --   'extracted'  — AI extraction completed, awaiting validation (editable)
    --
    -- POSTGRES CONSTRAINT: ALTER TYPE ... ADD VALUE can run in a transaction
    -- but the new value CANNOT be used in the SAME transaction. The backfill
    -- UPDATE lives in a SEPARATE migration file (Migration B,
    -- *_backfill_extracted_invoice_status.sql).
    --
    -- Idempotent: ADD VALUE IF NOT EXISTS is a no-op if the value already exists.
    -- =====================================================

    ALTER TYPE public.invoice_status ADD VALUE IF NOT EXISTS 'extracted';

    -- Cannot run a verification SELECT in the same tx that adds the value.
    -- The PgTAP smoke test in apps/web/supabase/tests/phase50-18-extracted-status.sql
    -- handles post-migration verification.
    ```

    Do NOT include any `UPDATE` / `SELECT` referencing `'extracted'` in this file — the new enum value cannot be USED in the same transaction that ADDs it. Any such reference will fail at apply time. The backfill lives in Task 3's separate migration file.

    Do NOT push to DB in this task. Task 4 is the BLOCKING human-action checkpoint that runs `supabase db push`.
  </action>
  <verify>
    <automated>ls apps/web/supabase/migrations/ | grep "add_extracted_invoice_status" | wc -l</automated>
  </verify>
  <acceptance_criteria>
    - `ls apps/web/supabase/migrations/*_add_extracted_invoice_status.sql 2>/dev/null | wc -l` returns `1`
    - `grep -c "ADD VALUE IF NOT EXISTS 'extracted'" apps/web/supabase/migrations/*_add_extracted_invoice_status.sql` returns `1`
    - `grep -c "ALTER TYPE public.invoice_status" apps/web/supabase/migrations/*_add_extracted_invoice_status.sql` returns `1`
    - The file does NOT reference `'extracted'` in any UPDATE/SELECT/INSERT: `grep -E "(UPDATE|SELECT|INSERT).*'extracted'" apps/web/supabase/migrations/*_add_extracted_invoice_status.sql` returns 0 matches
    - File contains a comment block referencing the Postgres ADD-VALUE-then-USE constraint: `grep -c "POSTGRES CONSTRAINT" apps/web/supabase/migrations/*_add_extracted_invoice_status.sql` returns >= 1
  </acceptance_criteria>
  <done>Migration A exists. Contains a single idempotent ALTER TYPE statement. No reference to `'extracted'` anywhere except inside the ALTER TYPE literal. NOT yet applied to any DB.</done>
</task>

<task type="auto">
  <name>Task 3: Create backfill migration (Migration B) — UPDATE stuck rows</name>
  <files>apps/web/supabase/migrations/&lt;timestamp-B&gt;_backfill_extracted_invoice_status.sql</files>
  <read_first>
    - apps/web/supabase/migrations/&lt;timestamp-A&gt;_add_extracted_invoice_status.sql (verify Task 2 file exists)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` "Backfill correctness" subsection — extracted_data IS NOT NULL predicate)
    - CLAUDE.md (NEVER hand-create migration files — use `pnpm --filter web supabase migration new`)
  </read_first>
  <action>
    Ask the user to run:

    ```bash
    pnpm --filter web supabase migration new backfill_extracted_invoice_status
    ```

    IMPORTANT timestamp ordering: the user must run this command AFTER Task 2's `supabase migration new add_extracted_invoice_status` has produced its file, so this second file gets a LATER timestamp. The Supabase CLI uses wall-clock-second timestamps; running the two commands back-to-back guarantees the correct order. If the user accidentally ran them in reverse order, the executor MUST instruct them to delete the wrongly-ordered file and rerun.

    Once the file exists, write the following SQL into `apps/web/supabase/migrations/<actual-timestamp-B>_backfill_extracted_invoice_status.sql`:

    ```sql
    -- =====================================================
    -- Phase 50 / Plan 50-18 — Backfill stuck invoices to 'extracted'
    --
    -- Migration A added 'extracted' to the invoice_status enum. This migration
    -- moves invoices that completed AI extraction but never advanced past
    -- 'processing' (because the edge fn previously wrote 'processing' on AI
    -- success and no automated path promoted them) into the new 'extracted'
    -- state, where the Phase 50 edit UI can reach them.
    --
    -- Predicate safety:
    --   status='processing' AND extracted_data IS NOT NULL
    -- distinguishes "AI completed" rows from "AI mid-flight" rows (which have
    -- extracted_data IS NULL until the edge fn's final write at lines 949/974
    -- of process-invoice/index.ts).
    --
    -- Idempotent: re-running this migration is a no-op once rows are at
    -- 'extracted' (the WHERE clause excludes them).
    -- =====================================================

    UPDATE public.invoices
       SET status = 'extracted'
     WHERE status = 'processing'
       AND extracted_data IS NOT NULL;

    -- Verification block: report how many rows moved, fail loudly only if
    -- the column / enum value isn't in place (which would indicate Migration A
    -- did not apply).
    DO $$
    DECLARE
      moved_count integer;
    BEGIN
      GET DIAGNOSTICS moved_count = ROW_COUNT;
      RAISE NOTICE 'Phase 50-18 backfill: moved % invoice(s) from processing -> extracted', moved_count;

      IF NOT EXISTS (
        SELECT 1
          FROM pg_enum e
          JOIN pg_type t ON t.oid = e.enumtypid
         WHERE t.typname = 'invoice_status' AND e.enumlabel = 'extracted'
      ) THEN
        RAISE EXCEPTION 'Phase 50-18 migration sequencing error: extracted enum value missing — Migration A must run before Migration B';
      END IF;
    END $$;
    ```

    Note the verification block runs in a DIFFERENT transaction from Migration A (separate migration file = separate tx), so referencing the new enum value via the pg_enum catalog query is safe. Do NOT push to DB in this task.
  </action>
  <verify>
    <automated>ls apps/web/supabase/migrations/ | grep "backfill_extracted_invoice_status" | wc -l</automated>
  </verify>
  <acceptance_criteria>
    - `ls apps/web/supabase/migrations/*_backfill_extracted_invoice_status.sql 2>/dev/null | wc -l` returns `1`
    - `grep -c "UPDATE public.invoices" apps/web/supabase/migrations/*_backfill_extracted_invoice_status.sql` returns `1`
    - `grep -c "WHERE status = 'processing'" apps/web/supabase/migrations/*_backfill_extracted_invoice_status.sql` returns `1`
    - `grep -c "extracted_data IS NOT NULL" apps/web/supabase/migrations/*_backfill_extracted_invoice_status.sql` returns `1`
    - Timestamp of Migration B is strictly greater than Migration A: `ls apps/web/supabase/migrations/*_add_extracted_invoice_status.sql apps/web/supabase/migrations/*_backfill_extracted_invoice_status.sql | sort | head -1 | grep add_extracted_invoice_status` returns 1 line (i.e. Migration A sorts first lexicographically)
    - DO block fails loudly if Migration A is missing: `grep -c "RAISE EXCEPTION" apps/web/supabase/migrations/*_backfill_extracted_invoice_status.sql` returns >= 1
  </acceptance_criteria>
  <done>Migration B exists with a later timestamp than Migration A. Backfill UPDATE uses the `status='processing' AND extracted_data IS NOT NULL` predicate. Sequencing verification block fails fast if Migration A wasn't applied.</done>
</task>

<task type="auto">
  <name>Task 4: Create PgTAP smoke test for the new enum value</name>
  <files>apps/web/supabase/tests/phase50-18-extracted-status.sql</files>
  <read_first>
    - apps/web/supabase/tests/phase50-audit-trail.sql (Phase 50 PgTAP precedent — same plan(N) + BEGIN/ROLLBACK structure)
    - apps/web/supabase/tests/ (list existing tests to confirm file-naming convention)
    - .planning/phases/50-editable-invoice-detail-fields/50-01-PLAN.md Task 4 (PgTAP authoring pattern)
  </read_first>
  <action>
    Create `apps/web/supabase/tests/phase50-18-extracted-status.sql` with the following content. Plan-count is 2 (enum-value existence + ordering — the ordering plays nicely with PostgREST's status filter dropdown).

    ```sql
    -- =====================================================
    -- Phase 50 / Plan 50-18 PgTAP smoke test
    --
    -- Verifies:
    --   1. The 'extracted' value exists on the public.invoice_status enum
    --   2. The enum still contains the 7 pre-existing values
    --
    -- Run via:
    --   pnpm --filter web supabase test db
    -- =====================================================

    BEGIN;

    SELECT plan(2);

    -- Assertion 1: 'extracted' is a valid enum value
    SELECT ok(
      EXISTS (
        SELECT 1
          FROM pg_enum e
          JOIN pg_type t ON t.oid = e.enumtypid
         WHERE t.typname = 'invoice_status' AND e.enumlabel = 'extracted'
      ),
      'invoice_status enum should include extracted value'
    );

    -- Assertion 2: enum contains all 8 expected values
    SELECT results_eq(
      $$ SELECT enumlabel::text
           FROM pg_enum e
           JOIN pg_type t ON t.oid = e.enumtypid
          WHERE t.typname = 'invoice_status'
          ORDER BY e.enumsortorder $$,
      $$ VALUES ('received'), ('processing'), ('extracted'), ('validated'),
                ('discrepancy_found'), ('approved'), ('disputed'), ('paid') $$,
      'invoice_status enum should contain all 8 values in workflow order'
    );

    SELECT * FROM finish();

    ROLLBACK;
    ```
  </action>
  <verify>
    <automated>test -f apps/web/supabase/tests/phase50-18-extracted-status.sql && grep -c "'extracted'" apps/web/supabase/tests/phase50-18-extracted-status.sql</automated>
  </verify>
  <acceptance_criteria>
    - `test -f apps/web/supabase/tests/phase50-18-extracted-status.sql` returns 0 exit status
    - `grep -c "SELECT plan(2)" apps/web/supabase/tests/phase50-18-extracted-status.sql` returns `1`
    - `grep -c "results_eq" apps/web/supabase/tests/phase50-18-extracted-status.sql` returns >= 1
    - `grep -c "'extracted'" apps/web/supabase/tests/phase50-18-extracted-status.sql` returns >= 2
    - `grep -c "BEGIN;" apps/web/supabase/tests/phase50-18-extracted-status.sql` returns 1 AND `grep -c "ROLLBACK;" apps/web/supabase/tests/phase50-18-extracted-status.sql` returns 1
  </acceptance_criteria>
  <done>PgTAP smoke test exists with 2 assertions covering enum-value existence and full enum ordering.</done>
</task>

<task type="checkpoint:human-action" gate="blocking">
  <name>Task 5: [BLOCKING] User runs db push + PgTAP + typegen</name>
  <what-built>
    Tasks 1-4 created: two schema files updated to include 'extracted' in the enum, two migration files (A: ALTER TYPE; B: backfill UPDATE), and one PgTAP smoke test. NOTHING has been applied to any database yet. Tasks 6-15 depend on the regenerated `database.types.ts` containing 'extracted' as a valid `invoice_status` literal — otherwise TypeScript compilation of the edge fn / cron / helper changes will fail.
  </what-built>
  <how-to-verify>
    The user must run THREE commands from the project root, in order:

    ```bash
    # 1. Apply both migrations (A then B, in timestamp order)
    pnpm --filter web supabase db push

    # 2. Run the PgTAP smoke test against local DB
    pnpm --filter web supabase test db

    # 3. Regenerate TypeScript types so 'extracted' becomes a valid Database enum literal
    pnpm supabase:web:typegen
    ```

    Expected output:

    Step 1 (`db push`):
    - "Applying migration <timestamp-A>_add_extracted_invoice_status.sql" — no errors
    - "Applying migration <timestamp-B>_backfill_extracted_invoice_status.sql"
    - NOTICE line: "Phase 50-18 backfill: moved N invoice(s) from processing -> extracted"
    - "Finished supabase db push" with no errors
    - If re-run, both migrations are no-ops (idempotency)

    Step 2 (PgTAP):
    - "ok 1 - invoice_status enum should include extracted value"
    - "ok 2 - invoice_status enum should contain all 8 values in workflow order"
    - "Files=N, Tests=2, ..., Result: PASS"

    Step 3 (typegen):
    - Modifies `apps/web/lib/database.types.ts`
    - Confirm with `grep -c "'extracted'" apps/web/lib/database.types.ts` returning >= 1
    - Confirm `grep -A2 'invoice_status:' apps/web/lib/database.types.ts | head -20` shows the union now includes `"extracted"`

    PROHIBITED — do NOT run these (per project memory `feedback_no_remote_db.md` and CLAUDE.md):
    - `pnpm supabase:web:reset` (destroys local data)
    - `pnpm supabase:web:db:reset` (destroys local data)
    - Any direct SQL against the remote/QA/Prod Supabase project (must go through pipelines)
  </how-to-verify>
  <resume-signal>User confirms all three commands completed without errors AND grep confirms 'extracted' appears in database.types.ts. Type `applied` or `done`. Report errors for diagnosis otherwise.</resume-signal>
  <files>apps/web/lib/database.types.ts</files>
  <action>HUMAN-ACTION: Prompt the user to execute `pnpm --filter web supabase db push`, then `pnpm --filter web supabase test db`, then `pnpm supabase:web:typegen`, in that exact order. Wait for the user to confirm success of all three. Run `grep -c "extracted" apps/web/lib/database.types.ts` after the user confirms — must return >= 1 before unblocking downstream tasks. Do NOT proceed to Task 6 until both push, PgTAP green, and typegen have all confirmed by the user.</action>
  <verify>
    <automated>grep -c "extracted" apps/web/lib/database.types.ts</automated>
  </verify>
  <done>Both migrations applied to local DB. PgTAP smoke test PASS. database.types.ts contains "extracted" in the invoice_status enum union. Wave 11 downstream tasks (6-15) are unblocked.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 6: Update edge fn process-invoice to write 'extracted' on AI success</name>
  <files>apps/web/supabase/functions/process-invoice/index.ts</files>
  <read_first>
    - apps/web/supabase/functions/process-invoice/index.ts (lines 75-105 — the line-83 `status: 'processing'` write at AI start MUST be preserved; lines 940-985 — the two `status: 'processing'` writes on AI completion at lines 949 and 974 MUST be changed)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` "scope" table row 2 — the three exact line targets)
  </read_first>
  <behavior>
    - Edge fn at line ~83 still writes `status: 'processing'` (AI is in flight — UNCHANGED)
    - Edge fn at line ~949 writes `status: 'extracted'` (AI completed — CHANGED from 'processing')
    - Edge fn at line ~974 (duplicate-invoice-number retry path) writes `status: 'extracted'` (AI completed — CHANGED from 'processing')
    - No other status writes in this file are touched
  </behavior>
  <action>
    In `apps/web/supabase/functions/process-invoice/index.ts`:

    1. Line ~949: change `status: 'processing',` to `status: 'extracted',`. Comment the line: `// Phase 50-18: 'extracted' = AI complete, awaiting validation cron`.
    2. Line ~974: change `status: 'processing',` to `status: 'extracted',`. Same trailing comment.
    3. Line ~83: leave unchanged. This is the "AI in flight" pre-write — `'processing'` is correct here.

    Use anchor strings to locate the exact lines if line numbers drift:
    - The two CHANGE targets are inside `.update({...})` blocks where `extracted_data: invoiceData` appears on the next line (both occurrences).
    - The PRESERVE target is the `.update({ status: 'processing' })` block that does NOT set `extracted_data` (the pre-AI write).

    Note: edge function REDEPLOY to QA / Prod is OUT OF SCOPE for this plan — that's a manual ops step after PR merge. The local Supabase functions runtime picks up edits automatically when invoked. SUMMARY.md must explicitly call out the manual redeploy follow-up.
  </action>
  <verify>
    <automated>grep -nc "status: 'extracted'" apps/web/supabase/functions/process-invoice/index.ts</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "status: 'extracted'" apps/web/supabase/functions/process-invoice/index.ts` returns >= 2 (the two completion writes)
    - The line-83 region still writes `'processing'`: `awk 'NR>=80 && NR<=95' apps/web/supabase/functions/process-invoice/index.ts | grep -c "status: 'processing'"` returns 1
    - The two changed lines each have the explanatory comment: `grep -c "Phase 50-18" apps/web/supabase/functions/process-invoice/index.ts` returns >= 2
    - Total `'processing'` writes reduced from 3 (lines 83, 949, 974) to 1 (line 83 only): `grep -c "status: 'processing'" apps/web/supabase/functions/process-invoice/index.ts` returns 1
  </acceptance_criteria>
  <done>Edge fn writes 'extracted' on AI completion; preserves 'processing' on AI start. Local typecheck clean (Deno-flavored TS, types come from generated `Database` import or inline literal — confirm via `pnpm --filter web tsc --noEmit` after Task 9 which depends on the typegen output).</done>
</task>

<task type="auto" tdd="true">
  <name>Task 7: Update edge fn process-incoming-emails to write 'extracted'</name>
  <files>apps/web/supabase/functions/process-incoming-emails/index.ts</files>
  <read_first>
    - apps/web/supabase/functions/process-incoming-emails/index.ts (line 429 — the `status: 'processing'` INSERT after AI extraction returns)
    - apps/web/supabase/functions/process-invoice/index.ts (precedent for Task 6 lines 949/974 — same pattern)
  </read_first>
  <behavior>
    - Line ~429 in `process-incoming-emails/index.ts` INSERTs a new invoice with `status: 'extracted'` (CHANGED from 'processing') because AI extraction has already returned at this point in the flow
    - The other status references in this file (lines 143 `eq('status', 'processing')` for fetching pending emails, etc.) are read filters on the `incoming_emails` table — different table entirely — and MUST NOT be modified
  </behavior>
  <action>
    In `apps/web/supabase/functions/process-incoming-emails/index.ts`, line ~429, inside the `.insert({...})` block for `invoices` table:

    Change:
    ```ts
                    status: 'processing', // Set as processing for validation
    ```
    to:
    ```ts
                    status: 'extracted', // Phase 50-18: 'extracted' = AI complete, awaiting validation cron
    ```

    Use as an anchor: the line is inside an `.insert({...})` block that immediately follows `total_amount: invoiceData.total_amount,` and is followed by `extracted_data: invoiceData,`. This block writes to the `invoices` table — verifiable by the surrounding code calling `.from('invoices')` upstream.

    DO NOT modify line 143's `.eq('status', 'processing')` on `incoming_emails` (different table, different state machine).
  </action>
  <verify>
    <automated>grep -nc "status: 'extracted'" apps/web/supabase/functions/process-incoming-emails/index.ts</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "status: 'extracted'" apps/web/supabase/functions/process-incoming-emails/index.ts` returns 1
    - The `incoming_emails` filter at line ~143 still references `'processing'`: `grep -c "\\.eq('status', 'processing')" apps/web/supabase/functions/process-incoming-emails/index.ts` returns >= 1
    - The trailing comment is present: `grep -c "Phase 50-18" apps/web/supabase/functions/process-incoming-emails/index.ts` returns >= 1
  </acceptance_criteria>
  <done>process-incoming-emails inserts new invoices with status='extracted' after AI extraction completes; the unrelated incoming_emails status filter is untouched.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 8: Update check-invoice-editable.ts EDITABLE_STATUSES and TERMINAL_STATUSES</name>
  <files>apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts, apps/web/app/home/[account]/invoices/_lib/server/__tests__/check-invoice-editable.test.ts</files>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts (current EDITABLE/TERMINAL constants at lines 20-32)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` "scope" table row 4 — exact new constants; "Editability gate implications" subsection)
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/ (check whether check-invoice-editable.test.ts exists; if not, create it)
  </read_first>
  <behavior>
    Behavior under the new state machine (revised per 2026-05-22 user direction — `received` and `processing` are EDITABLE):
    - `isStatusEditable('received')` returns `true` (allow manual entry / pre-extraction edits if user opens an invoice that hasn't been processed yet)
    - `isStatusEditable('processing')` returns `true` (AI in flight — last-write-wins race with AI accepted under existing D-02 concurrent-edit model)
    - `isStatusEditable('extracted')` returns `true` (AI done — primary editable state)
    - `isStatusEditable('discrepancy_found')` returns `true` (validation found issues — user fixes)
    - `isStatusEditable('validated')` returns `false` (clean rate-card match, no edits needed — user explicitly stated this)
    - `isStatusEditable('approved' | 'paid' | 'disputed')` returns `false` (terminal accounting states)
    - `isStatusEditable(null | undefined | 'unknown')` returns `false`
    - `checkInvoiceEditable(invoiceId)` returns `{isEditable: false, reason: 'Invoice is validated and cannot be edited'}` for a validated invoice
    - `checkInvoiceEditable(invoiceId)` returns `{isEditable: true}` for an `extracted`, `received`, `processing`, or `discrepancy_found` invoice
  </behavior>
  <action>
    In `apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts`:

    1. Replace the `EDITABLE_STATUSES` constant (lines 20-24):
       ```ts
       export const EDITABLE_STATUSES = [
         'received',
         'validated',
         'discrepancy_found',
       ] as const;
       ```
       with:
       ```ts
       export const EDITABLE_STATUSES = [
         'received',
         'processing',
         'extracted',
         'discrepancy_found',
       ] as const;
       ```

    2. Replace the `TERMINAL_STATUSES` constant (lines 26-31):
       ```ts
       export const TERMINAL_STATUSES = [
         'approved',
         'paid',
         'disputed',
         'processing',
       ] as const;
       ```
       with:
       ```ts
       export const TERMINAL_STATUSES = [
         'validated',
         'approved',
         'paid',
         'disputed',
       ] as const;
       ```

    3. Update the JSDoc comment block (lines 5-18) to reflect the revised editability matrix:
       ```ts
       /**
        * Phase 50 / Plan 50-18 — Status-gating helper for editable invoice
        * detail fields (D-02, revised state machine — 2026-05-22).
        *
        * Editable statuses (UI inline edits allowed):
        *   - received          (manual entry / pre-extraction edits)
        *   - processing        (AI extraction in flight — last-write-wins race accepted)
        *   - extracted         (AI complete — primary editable state, awaiting validation)
        *   - discrepancy_found (validation found issues — awaiting user fix)
        *
        * Terminal/read-only statuses (UI inline edits blocked):
        *   - validated         (clean rate-card match — no edits needed)
        *   - approved, paid, disputed  (terminal accounting states)
        *
        * NOTE: 'extracted' is a new invoice_status enum value added in
        * Plan 50-18 migration *_add_extracted_invoice_status.sql.
        */
       ```

    4. Create or update the unit test file `apps/web/app/home/[account]/invoices/_lib/server/__tests__/check-invoice-editable.test.ts` with the following test cases (using Vitest):

       ```ts
       import { describe, it, expect } from 'vitest';
       import { isStatusEditable, EDITABLE_STATUSES, TERMINAL_STATUSES } from '../check-invoice-editable';

       describe('Plan 50-18 — isStatusEditable', () => {
         it.each(['received', 'processing', 'extracted', 'discrepancy_found'])('returns true for editable status %s', (s) => {
           expect(isStatusEditable(s)).toBe(true);
         });
         it('returns false for validated (now read-only)', () => {
           expect(isStatusEditable('validated')).toBe(false);
         });
         it.each(['approved', 'paid', 'disputed'])('returns false for terminal status %s', (s) => {
           expect(isStatusEditable(s)).toBe(false);
         });
         it('returns false for null/undefined/unknown', () => {
           expect(isStatusEditable(null)).toBe(false);
           expect(isStatusEditable(undefined)).toBe(false);
           expect(isStatusEditable('unknown-status')).toBe(false);
         });
       });

       describe('Plan 50-18 — EDITABLE_STATUSES constant', () => {
         it('contains received, processing, extracted, discrepancy_found', () => {
           expect([...EDITABLE_STATUSES].sort()).toEqual(
             ['discrepancy_found', 'extracted', 'processing', 'received']
           );
         });
       });

       describe('Plan 50-18 — TERMINAL_STATUSES constant', () => {
         it('contains validated, approved, paid, disputed', () => {
           expect([...TERMINAL_STATUSES].sort()).toEqual(
             ['approved', 'disputed', 'paid', 'validated']
           );
         });
       });
       ```

       If a `check-invoice-editable.test.ts` file already exists with stale assertions, REPLACE those assertions with the above set. Mark replaced blocks with `// Plan 50-18:` comments for traceability.
  </action>
  <verify>
    <automated>pnpm --filter web test check-invoice-editable</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "'extracted'" apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts` returns >= 1
    - `grep -A8 "EDITABLE_STATUSES = \[" apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts | grep -c "'extracted'"` returns 1
    - `grep -A8 "EDITABLE_STATUSES = \[" apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts | grep -c "'received'"` returns 1 (now editable again)
    - `grep -A8 "EDITABLE_STATUSES = \[" apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts | grep -c "'processing'"` returns 1 (now editable)
    - `grep -A6 "TERMINAL_STATUSES = \[" apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts | grep -c "'validated'"` returns 1 (now terminal)
    - `grep -A6 "TERMINAL_STATUSES = \[" apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts | grep -c "'received'"` returns 0 (no longer in terminal list)
    - `grep -A6 "TERMINAL_STATUSES = \[" apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts | grep -c "'processing'"` returns 0 (no longer in terminal list)
    - `pnpm --filter web test check-invoice-editable -- --run` passes with at least 6 test cases green
  </acceptance_criteria>
  <done>EDITABLE_STATUSES = ['received', 'processing', 'extracted', 'discrepancy_found']; TERMINAL_STATUSES = ['validated', 'approved', 'paid', 'disputed']. JSDoc updated. Unit tests assert the new behavior matrix.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 9: Update autoUpdateInvoiceStatus to operate on 'extracted'</name>
  <files>apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts</files>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts (lines 170-235 — `autoUpdateInvoiceStatus` function; specifically line 215 `if (invoice.status === 'received')`)
    - apps/web/app/api/cron/validate-invoices/route.ts (Task 10 will add the cron promotion path; this task adjusts the client-triggered fallback)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` "scope" table row 5 — planner picks: operate on `extracted` OR retire as dead code)
  </read_first>
  <behavior>
    Planner choice: KEEP the function but flip its trigger condition from `'received'` to `'extracted'`. Rationale: the cron (Task 10) is the primary promotion path, but client-triggered code (e.g. the "Re-run validation" button used during dispute resolution) may still invoke this function for an `extracted` invoice when validation completes synchronously rather than via cron. Removing it would silently break that surface. Cron and client-triggered paths converge on the same `WHERE status='extracted'` precondition.

    Behavior after change:
    - Called for an `extracted` invoice with 0 discrepancies -> promotes to `validated`
    - Called for an `extracted` invoice with >0 discrepancies -> promotes to `discrepancy_found` (NOT back to `processing` — that was the old code's bug, processing now means "AI in flight" only)
    - Called for any other status -> no-op (safe)
    - The status field on `updateInvoiceStatus` (lines 7-16) union does NOT include `extracted` because `extracted` is set by edge fn / migration only, never by user UI action. So the function-call signature of `updateInvoiceStatus` doesn't need widening — `autoUpdateInvoiceStatus` only WRITES `'validated'` or `'discrepancy_found'`, both of which are already in the union.
  </behavior>
  <action>
    In `apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts`, around line 215:

    1. Replace the conditional check:
       ```ts
           if (invoice.status === 'received') {
       ```
       with:
       ```ts
           // Plan 50-18: trigger on 'extracted' (AI complete) not 'received' (pre-extraction).
           // The cron at app/api/cron/validate-invoices/route.ts is the PRIMARY promotion path;
           // this function is the client-triggered fallback for sync re-validation flows.
           if (invoice.status === 'extracted') {
       ```

    2. Inside that block, replace the `newStatus = 'processing'` write (line 221) with `newStatus = 'discrepancy_found'`:
       ```ts
             } else if (discrepancyCount > 0) {
               newStatus = 'discrepancy_found';
               statusReason = `${discrepancyCount} discrepancies found requiring review`;
             }
       ```
       Rationale: under the new state machine, `processing` ONLY means "AI extraction in flight". Writing back to `processing` after extraction completed would corrupt the lifecycle.

    3. Verify the `updateInvoiceStatus` signature (lines 7-16) does NOT need to add `'extracted'` to its union — confirmed because nothing in this plan calls `updateInvoiceStatus(...status='extracted'...)`; the edge fn / migrations write `extracted` directly to the `invoices` table without going through this server action.
  </action>
  <verify>
    <automated>grep -c "invoice.status === 'extracted'" apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "invoice.status === 'extracted'" apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts` returns 1
    - `grep -c "invoice.status === 'received'" apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts` returns 0
    - `grep -c "newStatus = 'discrepancy_found'" apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts` returns 1
    - Inside `autoUpdateInvoiceStatus`, NO `newStatus = 'processing'` assignment exists post-extraction: `awk '/function autoUpdateInvoiceStatus/,/^}/' apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts | grep -c "newStatus = 'processing'"` returns 0
    - The Plan 50-18 comment is present: `grep -c "Plan 50-18" apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts` returns >= 1
  </acceptance_criteria>
  <done>autoUpdateInvoiceStatus gates on 'extracted', promotes to 'validated' on 0 discrepancies and 'discrepancy_found' on >0 (never back to 'processing'). Comment documents the cron-as-primary / client-triggered-as-fallback architecture.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 10: Add validate-invoices cron promotion (extracted -> validated/discrepancy_found)</name>
  <files>apps/web/app/api/cron/validate-invoices/route.ts, apps/web/app/api/cron/validate-invoices/__tests__/route.test.ts</files>
  <read_first>
    - apps/web/app/api/cron/validate-invoices/route.ts (line ~135 — where `validationService.validateInvoice` returns; line ~180 — where results.push records success)
    - apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts (Task 9's promotion logic — same `newStatus` rules; cron mirrors the same matrix)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` "scope" table row 3; T-50-18-03 threat — race with user-initiated status changes)
  </read_first>
  <behavior>
    After `validationService.validateInvoice(...)` returns successfully inside the per-invoice loop (around line 135 of route.ts):
    - Read `validationResult.total_discrepancies` (0 or >0)
    - Compute `newStatus`:
      - 0 discrepancies -> `'validated'`
      - >0 discrepancies -> `'discrepancy_found'`
    - Issue an UPDATE on `public.invoices` with WHERE clause `id = ? AND status = 'extracted'` (the precondition guards against races with user-initiated status changes — see T-50-18-03)
    - If the UPDATE affects 0 rows (no race or user-driven status change happened), log a warning and continue — DO NOT throw (the validation itself still succeeded)
    - If the UPDATE errors, log and continue (cron must not abort the batch)
  </behavior>
  <action>
    In `apps/web/app/api/cron/validate-invoices/route.ts`, immediately AFTER `logger.info({ ...ctx, validationId: validationResult?.id }, 'Validation completed successfully');` (around line 140) and BEFORE the `// Send email notifications if discrepancies found` block:

    ```ts
            // Plan 50-18: promote extracted -> validated / discrepancy_found based on validation result.
            // WHERE status='extracted' precondition guards against T-50-18-03 race with user-initiated
            // status changes (e.g. user disputes mid-validation). Affected-row count of 0 is logged
            // as a warning but does NOT fail the batch — the validation itself succeeded.
            try {
              const discrepancyCount = validationResult?.total_discrepancies ?? 0;
              const newStatus = discrepancyCount === 0 ? 'extracted_promotion_to_validated' : 'extracted_promotion_to_discrepancy';
              // Map to actual enum literal:
              const targetStatus: 'validated' | 'discrepancy_found' =
                discrepancyCount === 0 ? 'validated' : 'discrepancy_found';

              const { data: promoted, error: promoteError } = await adminClient
                .from('invoices')
                .update({ status: targetStatus, last_modified: new Date().toISOString() })
                .eq('id', pending.invoice_id)
                .eq('status', 'extracted')          // T-50-18-03 precondition
                .select('id');

              if (promoteError) {
                logger.error({ ...ctx, error: promoteError, targetStatus }, 'Plan 50-18: failed to promote invoice status post-validation');
              } else if (!promoted || promoted.length === 0) {
                logger.warn({ ...ctx, targetStatus }, 'Plan 50-18: invoice no longer in extracted state — skipping status promotion (likely user-initiated transition)');
              } else {
                logger.info({ ...ctx, targetStatus, discrepancyCount }, 'Plan 50-18: promoted invoice status post-validation');
              }
            } catch (promotionError) {
              // Defensive: never let promotion failure abort the cron batch
              logger.error({ ...ctx, error: promotionError }, 'Plan 50-18: unexpected error during status promotion');
            }
    ```

    Remove the unused `newStatus` variable name (rename to single inline `targetStatus` only — drop the unused string above). FINAL form should use just `targetStatus`.

    Create or extend `apps/web/app/api/cron/validate-invoices/__tests__/route.test.ts` with two integration test cases:

    ```ts
    import { describe, it, expect, vi, beforeEach } from 'vitest';

    describe('Plan 50-18 — validate-invoices cron status promotion', () => {
      // Test harness: mock adminClient.from('invoices').update(...).eq('id', X).eq('status', 'extracted')
      // Verify update payload + WHERE precondition + zero-affected-rows logging.

      it('promotes extracted -> validated on 0 discrepancies', async () => {
        // Arrange: validationService returns { total_discrepancies: 0 }
        // Act: call GET()
        // Assert: adminClient.update was called with { status: 'validated' } and .eq('status', 'extracted')
      });

      it('promotes extracted -> discrepancy_found on >0 discrepancies', async () => {
        // Arrange: validationService returns { total_discrepancies: 3 }
        // Act: call GET()
        // Assert: adminClient.update was called with { status: 'discrepancy_found' } and .eq('status', 'extracted')
      });

      it('logs warning when UPDATE affects 0 rows (race with user transition)', async () => {
        // Arrange: adminClient.update mock returns { data: [], error: null }
        // Act: call GET()
        // Assert: logger.warn called with message containing 'no longer in extracted state'
      });
    });
    ```

    Implement each test by mocking `getSupabaseServerAdminClient`, `createRateValidationService`, `getLogger`, and `mark_validation_in_progress_by_invoice`. The cron route already has 0 test coverage in the repo (per pre-flight grep) so creating the file is acceptable.
  </action>
  <verify>
    <automated>grep -c "\\.eq('status', 'extracted')" apps/web/app/api/cron/validate-invoices/route.ts</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "\\.eq('status', 'extracted')" apps/web/app/api/cron/validate-invoices/route.ts` returns >= 1
    - `grep -c "targetStatus" apps/web/app/api/cron/validate-invoices/route.ts` returns >= 3 (declared, used in update, used in log)
    - `grep -c "discrepancy_found" apps/web/app/api/cron/validate-invoices/route.ts` returns >= 1
    - The promotion block is wrapped in `try { ... } catch (promotionError) { ... }`: `grep -c "promotionError" apps/web/app/api/cron/validate-invoices/route.ts` returns >= 2
    - Zero-affected-rows path logs warn (not error): `grep -c "no longer in extracted state" apps/web/app/api/cron/validate-invoices/route.ts` returns 1
    - Vitest passes: `pnpm --filter web test validate-invoices -- --run` shows the 3 test cases green
  </acceptance_criteria>
  <done>Cron promotes extracted -> {validated, discrepancy_found} with a WHERE status='extracted' precondition guarding T-50-18-03. 0-row updates are warnings (not errors). 3 regression tests assert the behavior.</done>
</task>

<task type="auto">
  <name>Task 11: Add 'extracted' status pill to invoice list rendering</name>
  <files>apps/web/app/home/[account]/invoices/_components/invoice-list.tsx</files>
  <read_first>
    - apps/web/app/home/[account]/invoices/_components/invoice-list.tsx (lines 91-139 — `getStatusBadge` function with `statusConfig` object)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` "scope" table row 6 — visual styling distinct from processing's blue and validated's purple)
  </read_first>
  <action>
    In `apps/web/app/home/[account]/invoices/_components/invoice-list.tsx`, modify the `statusConfig` object inside `getStatusBadge` (lines 91-128). Insert a new entry for `extracted` BETWEEN `processing` and `validated` (preserves the workflow order users will see in the dropdown filter):

    Insert immediately after the `processing` block (line 102):

    ```tsx
          extracted: {
            label: 'Extracted',
            className: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300 border-sky-300 dark:border-sky-700',
            icon: CheckCircle,
          },
    ```

    Distinct color choice rationale (per CONTEXT.md scope-table row 6: "extracted ≈ info/blue, distinct from processing's orange and validated's green"):
    - Processing currently uses `blue-100/blue-700` (the existing CONTEXT line called it "orange" but actual code is blue — defer to actual code)
    - Validated uses `purple-100/purple-700`
    - 'extracted' uses `sky-100/sky-700` (lighter blue with green tint, distinct from both)
    - The `CheckCircle` icon signals "extraction done" (matches the user-perceptible semantics)

    No other changes to `getStatusBadge`. The fallback at line 130 (`|| statusConfig.received`) remains unchanged — it handles unknown status defensively.
  </action>
  <verify>
    <automated>grep -c "extracted:" apps/web/app/home/[account]/invoices/_components/invoice-list.tsx</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "extracted:" apps/web/app/home/[account]/invoices/_components/invoice-list.tsx` returns 1
    - `grep -c "Extracted" apps/web/app/home/[account]/invoices/_components/invoice-list.tsx` returns >= 1
    - The new block uses `sky-` color tokens (distinct from blue/purple): `grep -c "sky-100" apps/web/app/home/[account]/invoices/_components/invoice-list.tsx` returns >= 1
    - statusConfig still defines all OTHER 7 statuses: `awk '/statusConfig = \{/,/\};/' apps/web/app/home/[account]/invoices/_components/invoice-list.tsx | grep -cE "(received|processing|extracted|validated|discrepancy_found|approved|disputed|paid):"` returns 8
    - `pnpm --filter web typecheck` clean
  </acceptance_criteria>
  <done>Invoice list shows a sky-tinted "Extracted" pill for status='extracted' rows. All 8 enum values have pill configurations.</done>
</task>

<task type="auto">
  <name>Task 12: Add 'Extracted' option to invoice status filter dropdown</name>
  <files>apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx</files>
  <read_first>
    - apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx (lines 48-56 — `statusOptions` array)
  </read_first>
  <action>
    In `apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx`, modify the `statusOptions` array (lines 48-56). Insert the new `extracted` option BETWEEN `processing` and `validated`:

    Before:
    ```tsx
    const statusOptions = [
      { value: 'received', label: 'Received' },
      { value: 'processing', label: 'Processing' },
      { value: 'validated', label: 'Validated' },
      { value: 'discrepancy_found', label: 'Discrepancy' },
      { value: 'approved', label: 'Approved' },
      { value: 'disputed', label: 'Disputed' },
      { value: 'paid', label: 'Paid' },
    ];
    ```

    After:
    ```tsx
    const statusOptions = [
      { value: 'received', label: 'Received' },
      { value: 'processing', label: 'Processing' },
      { value: 'extracted', label: 'Extracted' },     // Plan 50-18
      { value: 'validated', label: 'Validated' },
      { value: 'discrepancy_found', label: 'Discrepancy' },
      { value: 'approved', label: 'Approved' },
      { value: 'disputed', label: 'Disputed' },
      { value: 'paid', label: 'Paid' },
    ];
    ```

    The filter is keyed off `invoice.status === statusFilter` in invoice-list.tsx line 62, so adding the option here automatically enables filtering by extracted with no additional plumbing.
  </action>
  <verify>
    <automated>grep -c "value: 'extracted'" apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "value: 'extracted'" apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx` returns 1
    - The statusOptions array contains all 8 options: `awk '/const statusOptions = \[/,/\];/' apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx | grep -cE "value: '(received|processing|extracted|validated|discrepancy_found|approved|disputed|paid)'"` returns 8
    - Plan 50-18 marker is present: `grep -c "Plan 50-18" apps/web/app/home/[account]/invoices/_components/invoice-filter-section.tsx` returns >= 1
  </acceptance_criteria>
  <done>Status filter dropdown surfaces "Extracted" as a selectable option between "Processing" and "Validated".</done>
</task>

<task type="auto">
  <name>Task 13: Add i18n strings for the 'extracted' status</name>
  <files>apps/web/public/locales/en/invoices.json</files>
  <read_first>
    - apps/web/public/locales/en/invoices.json (current file — Phase 50 already added editSection / correctedBadge / lineItems / multiCurrency keys)
  </read_first>
  <action>
    In `apps/web/public/locales/en/invoices.json`, add a new top-level `statusLabels` block (or merge into existing if present). Insert after the existing `multiCurrency` block, before the closing `}`:

    Current file ends:
    ```json
      "multiCurrency": {
        "missingRatesWarning": "Grand total excludes {{count}} unconverted line(s): {{codes}}"
      }
    }
    ```

    New file should end:
    ```json
      "multiCurrency": {
        "missingRatesWarning": "Grand total excludes {{count}} unconverted line(s): {{codes}}"
      },
      "statusLabels": {
        "received": "Received",
        "processing": "Processing",
        "extracted": "Extracted",
        "validated": "Validated",
        "discrepancy_found": "Discrepancy",
        "approved": "Approved",
        "disputed": "Disputed",
        "paid": "Paid"
      },
      "statusDescriptions": {
        "extracted": "AI extraction complete. Awaiting validation against rate cards."
      }
    }
    ```

    Note: the existing pill labels in invoice-list.tsx are hardcoded English strings, not i18n keys (per pre-flight read of getStatusBadge). The `statusLabels` block is added as a CANDIDATE for future i18n adoption — Plan 50-18 does NOT refactor the pill component to use Trans yet (that's a larger UX task). The block exists so that downstream i18n work has a known landing zone, AND so that locale switching surfaces (when wired) read 'Extracted' the same way as the hardcoded English string.

    No edits to non-English locale files — this codebase ships en only (per `apps/web/lib/i18n/i18n.settings.ts` `languages` array which is `[defaultLanguage]`).
  </action>
  <verify>
    <automated>grep -c "\"extracted\":" apps/web/public/locales/en/invoices.json</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "\"extracted\":" apps/web/public/locales/en/invoices.json` returns >= 2 (once in statusLabels, once in statusDescriptions)
    - JSON is still valid: `node -e "JSON.parse(require('fs').readFileSync('apps/web/public/locales/en/invoices.json'))"` exits 0
    - All 8 status labels present in statusLabels: `node -e "const j=JSON.parse(require('fs').readFileSync('apps/web/public/locales/en/invoices.json'));const keys=Object.keys(j.statusLabels||{});if(keys.length!==8){process.exit(1)}"` exits 0
  </acceptance_criteria>
  <done>i18n file contains a statusLabels block with all 8 enum values and a statusDescriptions block explaining the 'extracted' semantic. JSON validity preserved.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 14: Integration test — extract-then-edit round-trip on extracted invoice</name>
  <files>apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts</files>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (existing integration test file — append a new describe block at the end, do NOT modify existing blocks)
    - apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts (the helper under test)
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts (the server actions that gate on isStatusEditable)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` "must_haves" section — user-observable truth #1 and #5)
  </read_first>
  <behavior>
    Two integration scenarios to cover:
    1. A fresh `extracted` invoice (mocked to simulate edge fn write completing) is editable: `updateInvoiceHeaderAction({invoiceId, ...payload})` succeeds AND does NOT silently auto-promote to `validated` (the validated promotion happens only via the cron path tested in Task 10).
    2. A `validated` invoice is now read-only: `updateInvoiceHeaderAction({invoiceId, ...payload})` returns the status-gate error AND does NOT mutate any DB row.
  </behavior>
  <action>
    Append the following new describe block to `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` (after the LAST existing describe block — do NOT modify any existing assertions; this is purely additive):

    ```ts
    describe('Plan 50-18 — extract-then-edit state machine', () => {
      // Reuses the buildClient harness extension established by Plan 50-16 /
      // 50-17. See those plans' summaries for the harness shape if needed.

      it('allows editing a freshly extracted invoice (no auto-promotion to validated)', async () => {
        // Arrange: build a Supabase client mock whose .from('invoices').select()
        // resolves to { status: 'extracted', extracted_data: {...}, account_id: <uuid> }.
        // Stub the audit-trail insert and validation re-run.
        // Act: call updateInvoiceHeaderAction with a header field change.
        // Assert:
        //   - action returns { success: true } (no status-gate error)
        //   - the invoice was UPDATEd via the action's normal path (e.g. mock
        //     captures the .update() call with the header diff)
        //   - the invoice's status was NOT changed to 'validated' by this action
        //     (no .update({ status: 'validated' }) call observed; promotion
        //     happens via cron, tested separately in Task 10)
      });

      it('rejects edits to a validated invoice (now terminal per Plan 50-18)', async () => {
        // Arrange: client mock resolves to { status: 'validated', ... }.
        // Act: call updateInvoiceHeaderAction with a header field change.
        // Assert:
        //   - action returns { success: false, error: /validated/ } (status-gate
        //     rejection with a reason containing the word 'validated')
        //   - NO .update() was issued on the invoices table
      });

      it('rejects edits to a received invoice (now terminal per Plan 50-18 — no extracted_data yet)', async () => {
        // Mirror of the validated test but with status='received'.
        // Assert action returns success: false and no .update() issued.
      });
    });
    ```

    Implement the three test cases using the same `buildClient` harness pattern that Plans 50-16 and 50-17 established in this file. Mark all three test names with `Plan 50-18` for traceability.

    DO NOT modify any existing describe blocks. DO NOT revert any of the prior plans' inverted-assertion no-op markers (Plan 50-15 already restored those).
  </action>
  <verify>
    <automated>pnpm --filter web test invoice-edit-integration -- --run</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "Plan 50-18" apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` returns >= 3 (one per new test case at minimum)
    - The new describe block exists: `grep -c "Plan 50-18 — extract-then-edit state machine" apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` returns 1
    - The test file's prior existing describe blocks are untouched: `grep -cE "(Plan 50-16|Plan 50-17)" apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` returns the SAME count as before this task ran (check via git diff)
    - `pnpm --filter web test invoice-edit-integration -- --run` shows the entire file green (no regressions on 50-15 / 50-16 / 50-17 cases + 3 new Plan 50-18 cases green)
  </acceptance_criteria>
  <done>Integration test file gains 3 new test cases asserting (a) extracted invoices are editable, (b) validated invoices are now read-only, (c) received invoices are now read-only. Prior plan's tests still green.</done>
</task>

<task type="auto" gate="blocking">
  <name>Task 15: Closing verification — typecheck, lint, test all green</name>
  <files>(verification only — no source edits)</files>
  <read_first>
    - apps/web/package.json (verify the typecheck/lint/test scripts exist)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md (`<followup plan="50-18">` final "Wave structure" subsection — step 5 is this gate)
  </read_first>
  <action>
    Run the closing verification suite from the project root. ALL THREE must be green before the SUMMARY is written:

    ```bash
    pnpm --filter web typecheck
    pnpm --filter web lint
    pnpm --filter web test -- --run
    ```

    If `typecheck` fails:
    - Most likely cause: Task 5's `pnpm supabase:web:typegen` did not regenerate `apps/web/lib/database.types.ts` to include `'extracted'` in the invoice_status union. Verify with `grep -c "extracted" apps/web/lib/database.types.ts` and re-run typegen if 0.
    - Second most likely: a downstream consumer of `Database['public']['Enums']['invoice_status']` is using a narrower type literal. Surface the file and update.

    If `lint` fails:
    - Surface the failing files and fix without changing semantic behavior.

    If `test` fails:
    - Triage by suite: validate-invoices route (Task 10), check-invoice-editable (Task 8), invoice-edit-integration (Task 14). Any other failure is a regression and must be diagnosed before the plan is declared done.

    After all three green, manually verify the smoke recipe by performing these steps (record in SUMMARY.md):
    1. Open `pnpm --filter web supabase studio` and confirm `\d+ public.invoices` shows the `status` column type listing `'extracted'` as an enum value.
    2. In Studio, run `SELECT status, count(*) FROM invoices GROUP BY status;` and verify some rows are now at `'extracted'` (assuming the backfill found rows in local).
    3. In the app at `/home/<account>/invoices`, confirm an `extracted` invoice shows the sky-tinted "Extracted" pill AND the edit pencils are clickable on each section. Confirm a `validated` invoice shows the purple pill AND edit pencils are ABSENT or DISABLED.

    Note: the smoke recipe is documented in SUMMARY but NOT a blocking gate — automated tests cover the core behavior.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test -- --run</automated>
  </verify>
  <acceptance_criteria>
    - `pnpm --filter web typecheck` exits 0
    - `pnpm --filter web lint` exits 0
    - `pnpm --filter web test -- --run` exits 0
    - Specifically the three new test suites are green:
      - `pnpm --filter web test check-invoice-editable -- --run` (Task 8)
      - `pnpm --filter web test validate-invoices -- --run` (Task 10)
      - `pnpm --filter web test invoice-edit-integration -- --run` (Task 14)
    - `grep -c "extracted" apps/web/lib/database.types.ts` returns >= 1 (typegen sanity check)
  </acceptance_criteria>
  <done>Typecheck, lint, and full vitest suite all green. database.types.ts contains 'extracted' literal. Manual smoke recipe documented in SUMMARY.md.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Migration A -> public.invoice_status | DDL applied via `supabase db push` (service_role); enum value addition |
| Migration B -> public.invoices.status column | DML applied via `supabase db push` (service_role); backfill on tenant rows |
| Edge fn process-invoice -> public.invoices (status write) | service_role on Deno runtime; writes 'extracted' on AI completion |
| Validation cron -> public.invoices (status update) | admin client (service_role) with explicit precondition `WHERE status='extracted'` |
| Generated TypeScript types -> consumer code | Regenerated types must propagate before any consumer typechecks against the new enum literal |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-50-18-01 | Tampering | Migration A `ALTER TYPE ADD VALUE` is non-idempotent if re-applied | mitigate | Use `ADD VALUE IF NOT EXISTS 'extracted'` (Task 2). Re-running the migration is a no-op. PgTAP smoke test (Task 4) verifies the value exists exactly once in pg_enum. |
| T-50-18-02 | Tampering | Backfill predicate over-promotes in-flight invoices to 'extracted' | mitigate | Backfill WHERE clause is `status='processing' AND extracted_data IS NOT NULL`. The `extracted_data IS NOT NULL` predicate distinguishes "AI completed" rows (populated extracted_data per process-invoice/index.ts:949,974) from "AI mid-flight" rows (NULL extracted_data per the pre-AI write at line 83). Task 3 documents the race window: bounded by edge fn execution time (<60s typical). |
| T-50-18-03 | Tampering / Race condition | Validation cron promotion races with user-initiated status changes (e.g. user disputes mid-validation) | mitigate | Cron UPDATE includes `.eq('status', 'extracted')` precondition (Task 10). If the user transitioned the invoice to a different status between validation completion and cron promotion, the UPDATE affects 0 rows and is logged as a warning — the user's intent is preserved. Read-modify-write is collapsed into a single conditional UPDATE; no time-of-check / time-of-use gap. |
| T-50-18-04 | Information disclosure / Build break | Consumer code typechecks against stale `Database` types missing the 'extracted' literal | mitigate | Task 5 is a BLOCKING human-action checkpoint requiring `pnpm supabase:web:typegen` BEFORE any Tasks 6-15 run. Task 15's closing verification re-asserts `grep -c "extracted" apps/web/lib/database.types.ts >= 1`. Wave 11 cannot complete without the regenerated types in place. |
| T-50-18-05 | Denial of Service | Migration B UPDATE could lock the invoices table on a large dataset | accept | The `invoices` table is tenant-scoped and small in current envs (<10k rows across all accounts). Single UPDATE with a predicate matches typical maintenance load. If table grows substantially, future migrations can chunk via `WHERE id IN (...)` batches. |
| T-50-18-06 | Repudiation | Status promotion in the cron route is logged without a user_id (it's a system action) | accept | The status change is auditable via the `last_modified` timestamp + log records (`logger.info({...ctx, targetStatus, discrepancyCount}, 'Plan 50-18: promoted invoice status post-validation')`). No PII or sensitive transitions — pure system bookkeeping. Audit-trail integration is out of scope per CONTEXT scope row 8 ("no new audit-trail rows from cron promotion"). |
| T-50-18-07 | Elevation of Privilege | Backfill migration applied with service_role bypasses RLS | accept | Migrations always run with service_role; this is by design and consistent with all prior phase migrations. The backfill predicate is account-agnostic (no tenant boundary crossed — every row's account_id is preserved). No new surface exposed. |
</threat_model>

<verification>
After all tasks complete:
- Migration A and Migration B both applied locally; PgTAP smoke test PASS
- `database.types.ts` includes `'extracted'` in the invoice_status union
- Edge fn writes `'extracted'` on AI completion (3 changed lines: process-invoice:949,974 + process-incoming-emails:429); leaves the AI-in-flight write at process-invoice:83 as `'processing'`
- Validation cron has the new promotion block with the `WHERE status='extracted'` precondition; cron tests (3 cases) green
- `check-invoice-editable.ts` EDITABLE_STATUSES = ['extracted', 'discrepancy_found']; TERMINAL_STATUSES adds received + validated; unit tests (>= 6 cases) green
- `autoUpdateInvoiceStatus` gates on 'extracted' and never writes back to 'processing'
- Invoice list pill component recognizes 'extracted' with a distinct (sky) color
- Status filter dropdown surfaces 'Extracted' between Processing and Validated
- i18n file has a `statusLabels` block with all 8 values plus a `statusDescriptions.extracted` explanation
- 3 new Plan 50-18 integration tests in invoice-edit-integration.test.ts green; existing 50-15/16/17 tests unaffected
- `pnpm --filter web typecheck && lint && test -- --run` all exit 0

The plan touches NO files outside its declared `files_modified` list. No prior PLAN.md or SUMMARY.md is modified.
</verification>

<success_criteria>
- 6 must-have truths observable end-to-end:
  1. Freshly-extracted invoice (post-AI) shows status `extracted` and has editable fields (Tasks 6, 7, 8 ship the writes + the gate update)
  2. Cron promotes `extracted` -> `validated` on clean rate-card match (Task 10 + test #1)
  3. Cron promotes `extracted` -> `discrepancy_found` on rate-card mismatches (Task 10 + test #2)
  4. Stuck `processing`-with-extracted-data invoices reachable for editing post-deploy (Task 3 backfill)
  5. `validated` invoices are read-only in the UI (Task 8 EDITABLE_STATUSES drops 'validated')
  6. Monorepo typecheck clean (Task 15 closing gate)
- All files under `files_modified` were touched; nothing under `.planning/phases/50-editable-invoice-detail-fields/50-{01..17}-*` is touched (verifiable by `git diff --name-only develop... | grep -E "50-(0[1-9]|1[0-7])-" | wc -l` returns 0).
- Wave-internal sub-ordering preserved: schema-files first (Task 1), migrations next (Tasks 2, 3, 4), BLOCKING db push (Task 5), then everything downstream (Tasks 6-14), then closing gate (Task 15).
</success_criteria>

<output>
After completion, create `.planning/phases/50-editable-invoice-detail-fields/50-18-SUMMARY.md` documenting:
- The two migration filenames with actual timestamps (Migration A enum-add, Migration B backfill)
- Number of rows the backfill UPDATE moved in local (from the RAISE NOTICE output)
- Exact edge fn line edits (process-invoice.ts:949 + :974; process-incoming-emails.ts:429) — confirm process-invoice.ts:83 was preserved
- New EDITABLE_STATUSES / TERMINAL_STATUSES values
- Cron promotion block location (line number after insertion)
- PgTAP test result (2/2 PASS)
- Vitest result (3 new check-invoice-editable + 3 new validate-invoices + 3 new invoice-edit-integration = 9 new tests, plus any TDD-induced behavioral tests on Tasks 6/7/8 if added)
- Manual smoke recipe output from Task 15
- EXPLICIT follow-up call-out: "Edge function REDEPLOY to QA/Prod is a manual ops step after PR merges to develop. Local Supabase Functions runtime picks up edits automatically when invoked; QA/Prod require explicit `supabase functions deploy process-invoice` and `supabase functions deploy process-incoming-emails` against the respective projects."
- EXPLICIT call-out: "Retroactive 'validated' invoices stay at 'validated' and become read-only post-deploy. Per CONTEXT.md `<followup plan='50-18'>` 'Out of scope' subsection, users needing to edit existing validated invoices must use the dispute flow OR await a future 'request edit' workflow."
- Any deviations from the planned task list (with rationale)
</output>
