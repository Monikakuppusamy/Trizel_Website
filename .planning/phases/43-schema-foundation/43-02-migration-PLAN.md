---
phase: 43-schema-foundation
plan: 02
type: execute
wave: 2
depends_on: [43-01]
files_modified:
  - apps/web/supabase/migrations/<timestamp>_phase43_po_optional_schema.sql
autonomous: false
requirements:
  - POOPT-SCHEMA-01
  - POOPT-SCHEMA-02
  - POOPT-SCHEMA-03
  - POOPT-PARSE-05
must_haves:
  truths:
    - "A new hand-written migration file exists at apps/web/supabase/migrations/<timestamp>_phase43_po_optional_schema.sql"
    - "Migration drops NOT NULL on shipments.po_number"
    - "Migration creates shipment_po_link_status enum idempotently (DO-block guard)"
    - "Migration adds raw_po_reference and po_link_status columns idempotently (ADD COLUMN IF NOT EXISTS)"
    - "Migration backfills po_link_status='no_po' WHERE po_number IS NULL"
    - "Migration CREATE OR REPLACE-s kit.trg_purchase_orders_auto_link_shipments() with the NULL guard at top of body"
    - "Migration emits [phase43] RAISE NOTICEs around each major step"
  artifacts:
    - path: "apps/web/supabase/migrations/<timestamp>_phase43_po_optional_schema.sql"
      provides: "Phase 43 deployable DDL"
      contains: "create type public.shipment_po_link_status"
  key_links:
    - from: "migration"
      to: "schemas/79-shipment-po-link-status.sql"
      via: "matching DDL shape (lockstep)"
      pattern: "create type public.shipment_po_link_status as enum"
    - from: "migration"
      to: "schemas/78-shipment-po-auto-link-trigger.sql"
      via: "matching CREATE OR REPLACE FUNCTION body"
      pattern: "if NEW.po_number is null then"
---

<objective>
Hand-write the Phase 43 migration that mirrors the schema-file changes from Plan 01 and applies them to the database. Per CONTEXT D-02 / D-14: do NOT use `supabase db diff`; the user runs `supabase migration new` to create the timestamped file, then this plan writes the SQL into it. Mirrors the structure of Phase 42's migration (`20260429231314_phase42_shipment_po_auto_link.sql`).

Per D-08, D-09, D-10, D-11: idempotent DDL throughout, single-UPDATE backfill, RAISE NOTICE diagnostics, no pre-flight RAISE EXCEPTION.

Output: One new migration file containing the full Phase 43 SQL.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/phases/43-schema-foundation/43-CONTEXT.md
@apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql
@apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql
@apps/web/supabase/schemas/79-shipment-po-link-status.sql
@CLAUDE.md
</context>

<tasks>

<task type="checkpoint:human-action" gate="blocking">
  <name>Task 1: User generates timestamped migration filename</name>
  <files>apps/web/supabase/migrations/&lt;timestamp&gt;_phase43_po_optional_schema.sql</files>
  <read_first>
    - CLAUDE.md (Migration Workflow — "NEVER run reset; user runs migration new")
    - .planning/phases/43-schema-foundation/43-CONTEXT.md (D-02, D-14)
    - apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql (precedent)
  </read_first>
  <what-built>Nothing yet — pre-task. Per D-14, the implementer cannot run `supabase migration new` on the user's behalf.</what-built>
  <how-to-verify>
    Run the following command from the repo root:

    ```bash
    pnpm --filter web supabase migration new phase43_po_optional_schema
    ```

    Then confirm the file exists:

    ```bash
    ls apps/web/supabase/migrations/*phase43_po_optional_schema.sql
    ```

    Paste the resulting filename (the `<timestamp>_phase43_po_optional_schema.sql`) back so Task 2 can write into the exact path.
  </how-to-verify>
  <acceptance_criteria>
    - `ls apps/web/supabase/migrations/*phase43_po_optional_schema.sql` returns exactly one file path.
    - The file is currently empty or contains only the supabase-cli boilerplate.
  </acceptance_criteria>
  <resume-signal>Paste the migration filename (e.g. `20260501XXXXXX_phase43_po_optional_schema.sql`).</resume-signal>
</task>

<task type="auto">
  <name>Task 2: Write Phase 43 migration SQL</name>
  <files>apps/web/supabase/migrations/&lt;timestamp&gt;_phase43_po_optional_schema.sql</files>
  <read_first>
    - The migration file path returned by Task 1 (read current contents — should be empty or boilerplate)
    - apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql (full file — structural template)
    - apps/web/supabase/schemas/79-shipment-po-link-status.sql (must mirror)
    - apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql (function body must match exactly)
  </read_first>
  <action>
    Write the following SQL into the migration file (replace any boilerplate). Sections mirror Phase 42's layout — header, then numbered DDL blocks, then DO-block backfill with bookend RAISE NOTICEs.

    ```sql
    -- =====================================================================
    -- Phase 43 (v1.12 ENH-ST-002) — PO Optional on Shipment Upload :: Schema Foundation
    --
    -- Mirrors schemas/63-shipment-tracking-core.sql (drop NOT NULL on
    -- po_number), schemas/79-shipment-po-link-status.sql (new enum + two
    -- columns), and schemas/78-shipment-po-auto-link-trigger.sql (NULL
    -- guard added to existing trigger function body).
    --
    -- Idempotency (CONTEXT D-08):
    --   - DO-block guard for enum create
    --   - ALTER TABLE ... ADD COLUMN IF NOT EXISTS for both new columns
    --   - ALTER TABLE ... DROP NOT NULL is always safe / no-op when already nullable
    --   - CREATE OR REPLACE FUNCTION for the trigger function (signature unchanged)
    --   - Backfill UPDATE filtered by current state — re-runnable as a no-op
    --
    -- No pre-flight RAISE EXCEPTION (CONTEXT D-11) — known Dev/QA/Prod drift
    -- means assertions would block deploys; idempotent operators are the only
    -- safety net, and the RAISE NOTICEs document the actual starting state
    -- per environment.
    --
    -- Re-runnable on Dev (fdzlhlgcytfcmgyelgme) / QA (quphjipmrzdzfdjmktsb) /
    -- Prod (kobqncidlxkzzsukdpzp) without manual intervention.
    -- =====================================================================


    -- ---------------------------------------------------------------------
    -- 1. DROP NOT NULL on shipments.po_number (POOPT-SCHEMA-01)
    -- ---------------------------------------------------------------------
    alter table public.shipments
      alter column po_number drop not null;

    do $$
    begin
        raise notice '[phase43] po_number NOT NULL dropped';
    end$$;


    -- ---------------------------------------------------------------------
    -- 2. CREATE ENUM shipment_po_link_status (POOPT-SCHEMA-03)
    -- DO-block guard so re-runs are no-op even on Postgres versions where
    -- CREATE TYPE IF NOT EXISTS is not native.
    -- ---------------------------------------------------------------------
    do $$
    begin
        if not exists (
            select 1 from pg_type where typname = 'shipment_po_link_status'
        ) then
            create type public.shipment_po_link_status as enum (
                'matched',
                'unmatched',
                'no_po'
            );
        end if;
    end$$;


    -- ---------------------------------------------------------------------
    -- 3. ADD COLUMNS raw_po_reference + po_link_status (POOPT-SCHEMA-02, POOPT-SCHEMA-03)
    -- po_link_status defaults to 'matched' so existing rows immediately
    -- inherit the correct state (per CONTEXT D-05); the no_po backfill in
    -- step 4 flips the small minority of NULL-po_number rows.
    -- ---------------------------------------------------------------------
    alter table public.shipments
      add column if not exists raw_po_reference text;

    alter table public.shipments
      add column if not exists po_link_status public.shipment_po_link_status
        not null default 'matched';

    do $$
    begin
        raise notice '[phase43] enum/columns added';
    end$$;


    -- ---------------------------------------------------------------------
    -- 4. BACKFILL po_link_status (POOPT-SCHEMA-03)
    -- Single UPDATE flips the no_po rows; matched rows already correct via
    -- the column default. Idempotent: re-running once data is correct
    -- updates 0 rows.
    -- ---------------------------------------------------------------------
    do $$
    declare
        backfill_count bigint;
    begin
        with backfill as (
            update public.shipments
               set po_link_status = 'no_po'
             where po_number is null
               and po_link_status = 'matched'
            returning 1
        )
        select count(*) into backfill_count from backfill;

        raise notice '[phase43] backfilled % rows to no_po', backfill_count;
    end$$;


    -- ---------------------------------------------------------------------
    -- 5. EXTEND TRIGGER FUNCTION with NULL guard (POOPT-PARSE-05)
    -- Mirrors schemas/78-shipment-po-auto-link-trigger.sql post-Phase-43.
    -- Signature, language, security clause, search_path: UNCHANGED.
    -- Trigger registration is NOT redeclared (still active from Phase 42).
    -- ---------------------------------------------------------------------
    create or replace function kit.trg_purchase_orders_auto_link_shipments()
      returns trigger
      language plpgsql
      security definer
      set search_path = '' as $$
    begin
        -- Phase 43 (v1.12) NULL guard — POOPT-PARSE-05.
        -- A purchase_orders row inserted with NULL po_number cannot match
        -- any shipment by normalize(po_number); short-circuit explicitly.
        if NEW.po_number is null then
            return NEW;
        end if;

        -- SECURITY DEFINER + account_id equality guard (CLAUDE.md Safe Pattern).
        -- WHERE NOT EXISTS pre-filter + ON CONFLICT DO NOTHING jointly
        -- guarantee idempotency on no-op UPDATE OF po_number.
        insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
        select NEW.account_id, NEW.id, s.id
          from public.shipments s
         where s.account_id = NEW.account_id
           and kit.normalize_po_number(s.po_number) = kit.normalize_po_number(NEW.po_number)
           and not exists (
             select 1 from public.po_shipment_links l
              where l.purchase_order_id = NEW.id
                and l.shipment_id = s.id
           )
        on conflict (purchase_order_id, shipment_id) do nothing;

        return NEW;
    end;
    $$;

    do $$
    begin
        raise notice '[phase43] trigger NULL guard applied';
    end$$;


    -- ---------------------------------------------------------------------
    -- 6. COMMENTS (mirrors schema 79)
    -- ---------------------------------------------------------------------
    comment on column public.shipments.raw_po_reference is
      'Verbatim PO reference as submitted by the LSP forwarder (no normalization, no trim). Populated for unmatched rows so Lovisa can see the original value when resolving in the mapping view. NULL for matched and no_po rows.';

    comment on column public.shipments.po_link_status is
      'Shipment-side PO link resolution state. matched = po_number resolves to a real purchase_orders row in the same account. unmatched = LSP submitted a PO reference that does not match any known PO (raw value preserved in raw_po_reference). no_po = LSP submitted no PO reference at all. Distinct from purchase_orders.po_status (PO lifecycle).';

    comment on type public.shipment_po_link_status is
      'Phase 43 (v1.12 ENH-ST-002) — shipment-side PO link state. Distinct from purchase_orders.po_status.';
    ```

    Use absolute file path returned by Task 1. Use the Write tool (overwrite any boilerplate). Do NOT add a trailing trigger registration block — the trigger from Phase 42 is still valid; only the function body changes.
  </action>
  <verify>
    <automated>MIG=$(ls apps/web/supabase/migrations/*phase43_po_optional_schema.sql); grep -c "alter column po_number drop not null" "$MIG"</automated>
  </verify>
  <acceptance_criteria>
    Let `MIG=$(ls apps/web/supabase/migrations/*phase43_po_optional_schema.sql)`. Then:
    - `grep -c "alter column po_number drop not null" "$MIG"` returns 1.
    - `grep -c "create type public.shipment_po_link_status as enum" "$MIG"` returns 1.
    - `grep -c "add column if not exists raw_po_reference text" "$MIG"` returns 1.
    - `grep -c "add column if not exists po_link_status public.shipment_po_link_status" "$MIG"` returns 1.
    - `grep -c "not null default 'matched'" "$MIG"` returns 1.
    - `grep -c "set po_link_status = 'no_po'" "$MIG"` returns 1.
    - `grep -c "where po_number is null" "$MIG"` returns at least 1.
    - `grep -c "if NEW.po_number is null then" "$MIG"` returns 1.
    - `grep -c "create or replace function kit.trg_purchase_orders_auto_link_shipments()" "$MIG"` returns 1.
    - `grep -c "\[phase43\] po_number NOT NULL dropped" "$MIG"` returns 1.
    - `grep -c "\[phase43\] enum/columns added" "$MIG"` returns 1.
    - `grep -cE "\[phase43\] backfilled % rows to no_po" "$MIG"` returns 1.
    - `grep -c "\[phase43\] trigger NULL guard applied" "$MIG"` returns 1.
    - `grep -c "raise exception" "$MIG"` returns 0 (per D-11, no pre-flight assertions).
    - `grep -c "create trigger trg_purchase_orders_auto_link_shipments" "$MIG"` returns 0 (trigger registration NOT redeclared).
  </acceptance_criteria>
  <done>Migration file populated with idempotent Phase 43 DDL + RAISE NOTICEs + trigger function update.</done>
</task>

</tasks>

<verification>
- New migration file exists with `phase43_po_optional_schema.sql` suffix
- All five DDL blocks present (drop not null, enum create, add columns, backfill, function replace)
- Four `[phase43]` RAISE NOTICEs present
- No `raise exception`, no `create trigger` (registration not redeclared)
- Function signature byte-identical to schema 78 post-Plan-01
</verification>

<success_criteria>
A single hand-written migration file deploys all four Phase 43 requirements (POOPT-SCHEMA-01, 02, 03, POOPT-PARSE-05) idempotently, mirrors Phase 42's structural pattern, and is safe to re-run on any of Dev/QA/Prod.
</success_criteria>

<output>
After completion, create `.planning/phases/43-schema-foundation/43-02-SUMMARY.md` documenting the migration filename and the SQL block summary.
</output>
