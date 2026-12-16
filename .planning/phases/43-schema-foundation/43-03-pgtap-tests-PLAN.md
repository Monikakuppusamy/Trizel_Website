---
phase: 43-schema-foundation
plan: 03
type: execute
wave: 2
depends_on: [43-01]
files_modified:
  - apps/web/supabase/tests/phase43-po-optional-schema.sql
autonomous: true
requirements:
  - POOPT-SCHEMA-01
  - POOPT-SCHEMA-02
  - POOPT-SCHEMA-03
  - POOPT-PARSE-05
must_haves:
  truths:
    - "PgTAP test file exists at apps/web/supabase/tests/phase43-po-optional-schema.sql"
    - "Tests assert col_is_null('shipments','po_number')"
    - "Tests assert has_column('shipments','raw_po_reference') and verbatim store/retrieve of 'LOV-999'"
    - "Tests assert has_type('shipment_po_link_status') and has_column('shipments','po_link_status')"
    - "Tests assert backfill correctness for both 'matched' (po_number not null) and 'no_po' (po_number null) paths"
    - "Tests assert trigger NULL guard — INSERT into purchase_orders with NULL po_number creates zero po_shipment_links rows"
  artifacts:
    - path: "apps/web/supabase/tests/phase43-po-optional-schema.sql"
      provides: "PgTAP regression suite covering all 5 Phase 43 success criteria"
      min_lines: 80
  key_links:
    - from: "test file"
      to: "apps/web/supabase/migrations/<timestamp>_phase43_po_optional_schema.sql"
      via: "executes against migrated DB; assertions verify migration outcome"
      pattern: "select col_is_null|select has_column|select has_type"
---

<objective>
Create a PgTAP regression suite at `apps/web/supabase/tests/phase43-po-optional-schema.sql` covering all 5 Phase 43 success criteria. Mirrors Phase 42 PgTAP discipline (per CONTEXT D-12). Approximately 8–10 assertions. The test runs against a database where Plan 02's migration has been applied — so this plan can be authored in parallel with Plan 02 (both depend only on Plan 01 schema declarations); execution of the test happens in Plan 04 after `db push`.

Output: One new PgTAP test file.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/phases/43-schema-foundation/43-CONTEXT.md
@apps/web/supabase/schemas/79-shipment-po-link-status.sql
@apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql
@apps/web/supabase/schemas/63-shipment-tracking-core.sql
@apps/web/supabase/schemas/74-po-shipment-links.sql
</context>

<tasks>

<task type="auto">
  <name>Task 1: Inspect existing PgTAP suite for harness conventions</name>
  <files>(read-only)</files>
  <read_first>
    - apps/web/supabase/tests/ (list directory; look for existing phase42-* or v1.10 pgtap files for begin/plan/finish boilerplate)
    - .planning/phases/43-schema-foundation/43-CONTEXT.md (D-12)
  </read_first>
  <action>
    Run `ls apps/web/supabase/tests/` and identify the most recent PgTAP file (likely phase42-* or a v1.10 test). Read its first ~20 lines and last ~5 lines to extract the exact `begin;` / `select plan(N);` / `select * from finish();` / `rollback;` boilerplate the project uses. Note: the test seeds its own data (account, shipment, purchase_order rows) inside the transaction so it can be rolled back at the end.

    Capture: account-creation idiom, shipment-insert idiom, purchase_orders-insert idiom (these are needed by Task 2). Do NOT modify any file in this task.
  </action>
  <verify>
    <automated>ls apps/web/supabase/tests/ | head -20</automated>
  </verify>
  <acceptance_criteria>
    - Directory listing shows at least one prior PgTAP test file.
    - Implementer has noted the exact `begin;` / `select plan(...)` / `finish()` / `rollback;` boilerplate for use in Task 2.
    - Implementer has noted how prior tests seed an `accounts` row and a `shipments` row (column shapes from schemas 03 and 63).
  </acceptance_criteria>
  <done>Boilerplate and seed idioms captured for Task 2.</done>
</task>

<task type="auto">
  <name>Task 2: Write phase43-po-optional-schema.sql PgTAP suite</name>
  <files>apps/web/supabase/tests/phase43-po-optional-schema.sql</files>
  <read_first>
    - The most recent PgTAP file in apps/web/supabase/tests/ (template for begin/plan/finish boilerplate, account/shipment/PO seed pattern)
    - apps/web/supabase/schemas/63-shipment-tracking-core.sql (shipments column shapes — NOT NULL columns require seed values: `account_id`, `order_placement_date`)
    - apps/web/supabase/schemas/74-po-shipment-links.sql (po_shipment_links columns)
    - .planning/phases/43-schema-foundation/43-CONTEXT.md (D-12 — the 8-10 assertion list)
  </read_first>
  <action>
    Create `apps/web/supabase/tests/phase43-po-optional-schema.sql`. Use the existing PgTAP boilerplate from Task 1's reference file. Plan for 10 assertions. Test outline:

    ```sql
    begin;

    select plan(10);

    -- ---------------------------------------------------------------
    -- Setup: create a dedicated test account + a couple of seed rows.
    -- All work is inside a transaction; rollback at the end.
    -- ---------------------------------------------------------------
    -- Use whatever helper the prior PgTAP suites use; if none, insert
    -- directly into auth.users + public.accounts. Capture the IDs into
    -- psql variables (\set or DECLARE in DO blocks) for use below.
    --
    -- Seed two shipments in the test account:
    --   shipment_with_po:    po_number = 'TEST-PO-001', po_link_status default 'matched'
    --   shipment_without_po: po_number = NULL,          po_link_status post-backfill 'no_po'
    --
    -- Note: test account is freshly created mid-transaction, so the
    -- backfill UPDATE in the migration won't have processed these rows.
    -- For the "po_link_status correctly backfilled" assertions, the test
    -- explicitly inserts a NULL-po_number row and asserts the migration's
    -- UPDATE logic by re-running the same UPDATE inside the test, OR
    -- simpler: assert the column DEFAULT and INSERT-with-explicit-state
    -- semantics. Choose the approach that is verifiable end-to-end.

    -- ---------------------------------------------------------------
    -- ASSERTION 1 (POOPT-SCHEMA-01): po_number is nullable
    -- ---------------------------------------------------------------
    select col_is_null(
        'public', 'shipments', 'po_number',
        'shipments.po_number must be nullable post-Phase-43'
    );

    -- ---------------------------------------------------------------
    -- ASSERTION 2 (POOPT-SCHEMA-01): INSERT with NULL po_number succeeds
    -- ---------------------------------------------------------------
    select lives_ok(
        $i$
            insert into public.shipments (account_id, po_number, order_placement_date)
            values ('<TEST_ACCOUNT_ID>', null, current_date)
        $i$,
        'inserting a shipment with NULL po_number must succeed'
    );

    -- ---------------------------------------------------------------
    -- ASSERTION 3 (POOPT-SCHEMA-02): raw_po_reference column exists
    -- ---------------------------------------------------------------
    select has_column(
        'public', 'shipments', 'raw_po_reference',
        'shipments must have raw_po_reference column'
    );

    -- ---------------------------------------------------------------
    -- ASSERTION 4 (POOPT-SCHEMA-02): raw_po_reference stores 'LOV-999' verbatim
    -- ---------------------------------------------------------------
    -- INSERT a shipment with raw_po_reference = ' LOV-999 ' (with surrounding
    -- whitespace to verify NO trim/normalization), then SELECT it back and
    -- assert exact equality.
    select results_eq(
        $i$
            with ins as (
                insert into public.shipments (account_id, po_number, order_placement_date, raw_po_reference)
                values ('<TEST_ACCOUNT_ID>', null, current_date, ' LOV-999 ')
                returning raw_po_reference
            )
            select raw_po_reference from ins
        $i$,
        $i$ values (' LOV-999 '::text) $i$,
        'raw_po_reference must store the LSP value verbatim (no trim, no upper)'
    );

    -- ---------------------------------------------------------------
    -- ASSERTION 5 (POOPT-SCHEMA-03): shipment_po_link_status enum exists
    -- ---------------------------------------------------------------
    select has_type(
        'public', 'shipment_po_link_status',
        'shipment_po_link_status enum type must exist'
    );

    -- ---------------------------------------------------------------
    -- ASSERTION 6 (POOPT-SCHEMA-03): po_link_status column exists on shipments
    -- ---------------------------------------------------------------
    select has_column(
        'public', 'shipments', 'po_link_status',
        'shipments must have po_link_status column'
    );

    -- ---------------------------------------------------------------
    -- ASSERTION 7 (POOPT-SCHEMA-03): default value is 'matched'
    -- ---------------------------------------------------------------
    select col_default_is(
        'public', 'shipments', 'po_link_status', 'matched',
        'po_link_status default must be matched'
    );

    -- ---------------------------------------------------------------
    -- ASSERTION 8 (POOPT-SCHEMA-03): backfill semantics — NULL po_number row
    -- inserted with default 'matched' then run the same UPDATE the migration
    -- runs; expect po_link_status flips to 'no_po'.
    -- ---------------------------------------------------------------
    -- Insert a row with NULL po_number; default makes it 'matched'.
    -- Run the migration's backfill UPDATE.
    -- Assert the row is now 'no_po'.
    select results_eq(
        $i$
            with seed as (
                insert into public.shipments (account_id, po_number, order_placement_date)
                values ('<TEST_ACCOUNT_ID>', null, current_date)
                returning id
            ),
            backfill as (
                update public.shipments
                   set po_link_status = 'no_po'
                  where id = (select id from seed)
                    and po_number is null
                    and po_link_status = 'matched'
                returning po_link_status::text as status
            )
            select status from backfill
        $i$,
        $i$ values ('no_po'::text) $i$,
        'backfill UPDATE flips po_link_status to no_po for NULL po_number rows'
    );

    -- ---------------------------------------------------------------
    -- ASSERTION 9 (POOPT-SCHEMA-03): enum is distinct from po_status
    -- ---------------------------------------------------------------
    -- Verify shipment_po_link_status and po_status are different types.
    select isnt(
        (select 'shipment_po_link_status'::regtype::oid),
        (select 'po_status'::regtype::oid),
        'shipment_po_link_status must be a distinct type from po_status'
    );

    -- ---------------------------------------------------------------
    -- ASSERTION 10 (POOPT-PARSE-05): trigger NULL guard — inserting a PO
    -- with NULL po_number creates ZERO po_shipment_links rows.
    -- ---------------------------------------------------------------
    -- Pre-condition: count po_shipment_links rows for the test account.
    -- Action: insert into public.purchase_orders a row with po_number = NULL.
    -- Post-condition: count is unchanged.
    select results_eq(
        $i$
            with before_count as (
                select count(*)::bigint as n from public.po_shipment_links where account_id = '<TEST_ACCOUNT_ID>'
            ),
            ins as (
                insert into public.purchase_orders (account_id, po_number /*, other NOT NULL cols */)
                values ('<TEST_ACCOUNT_ID>', null /*, ... */)
                returning 1
            ),
            after_count as (
                select count(*)::bigint as n from public.po_shipment_links where account_id = '<TEST_ACCOUNT_ID>'
            )
            select (select n from after_count) - (select n from before_count)
        $i$,
        $i$ values (0::bigint) $i$,
        'NULL po_number on purchase_orders insert must NOT create po_shipment_links rows (trigger guard)'
    );

    select * from finish();

    rollback;
    ```

    Implementation notes for the executor:
    1. Replace `<TEST_ACCOUNT_ID>` with whatever convention the prior PgTAP files use (psql `\set var`, a `tests.create_supabase_user` helper, or an inline DO-block + variable).
    2. For Assertion 10, `purchase_orders` likely has additional NOT NULL columns beyond `account_id` and `po_number`. Read `apps/web/supabase/schemas/70-purchase-orders-core.sql` to enumerate them and supply minimal values. If the table has a NOT NULL constraint on `po_number`, the test instead asserts the trigger function's body contains the guard via a query against `pg_proc.prosrc` — adapt accordingly. Prefer the live INSERT path if `po_number` is nullable on `purchase_orders`.
    3. Match the project's existing PgTAP file for `begin;` / `select plan(N);` / `select * from finish();` / `rollback;` style.
    4. If the existing suite uses a `tests.` schema helper to create accounts, use it.
  </action>
  <verify>
    <automated>test -f apps/web/supabase/tests/phase43-po-optional-schema.sql &amp;&amp; grep -c "select plan(10)" apps/web/supabase/tests/phase43-po-optional-schema.sql</automated>
  </verify>
  <acceptance_criteria>
    - File `apps/web/supabase/tests/phase43-po-optional-schema.sql` exists.
    - `grep -c "select plan(10)" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns 1 (or matches the actual planned count if executor adjusts).
    - `grep -c "col_is_null" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns at least 1 and the call references `'po_number'`.
    - `grep -c "has_column.*raw_po_reference" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns at least 1.
    - `grep -c "has_type.*shipment_po_link_status" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns at least 1.
    - `grep -c "has_column.*po_link_status" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns at least 1.
    - `grep -c "LOV-999" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns at least 1.
    - `grep -c "no_po" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns at least 2 (backfill assertion + trigger or enum reference).
    - `grep -c "po_shipment_links" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns at least 1 (trigger no-op assertion).
    - `grep -c "begin;" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns 1 and `grep -c "rollback;" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns 1.
    - `grep -c "finish()" apps/web/supabase/tests/phase43-po-optional-schema.sql` returns 1.
    - File line count >= 80 (not a stub).
  </acceptance_criteria>
  <done>PgTAP test file authored covering all 5 success criteria across ~10 assertions.</done>
</task>

</tasks>

<verification>
File `apps/web/supabase/tests/phase43-po-optional-schema.sql` exists, ~80+ lines, ~10 assertions, covers all 5 phase success criteria, follows project PgTAP conventions, runs inside a single rolled-back transaction.
</verification>

<success_criteria>
A regression suite that — when Plan 04 runs `pg_prove` against the locally migrated database — exits 0 and verifies all 5 Phase 43 success criteria.
</success_criteria>

<output>
After completion, create `.planning/phases/43-schema-foundation/43-03-SUMMARY.md` documenting the test file, assertion count, and per-success-criterion mapping.
</output>
