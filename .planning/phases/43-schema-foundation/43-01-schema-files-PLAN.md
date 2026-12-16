---
phase: 43-schema-foundation
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/supabase/schemas/63-shipment-tracking-core.sql
  - apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql
  - apps/web/supabase/schemas/79-shipment-po-link-status.sql
autonomous: true
requirements:
  - POOPT-SCHEMA-01
  - POOPT-SCHEMA-02
  - POOPT-SCHEMA-03
  - POOPT-PARSE-05
must_haves:
  truths:
    - "Schema-source-of-truth files declare po_number as nullable"
    - "Schema-source-of-truth files declare raw_po_reference TEXT column"
    - "Schema-source-of-truth files declare shipment_po_link_status enum and po_link_status column DEFAULT 'matched'"
    - "Trigger function source-of-truth has IF NEW.po_number IS NULL THEN RETURN NEW; END IF; as the first statement of its body"
  artifacts:
    - path: "apps/web/supabase/schemas/63-shipment-tracking-core.sql"
      provides: "po_number declared without NOT NULL"
    - path: "apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql"
      provides: "kit.trg_purchase_orders_auto_link_shipments() body with NULL guard"
    - path: "apps/web/supabase/schemas/79-shipment-po-link-status.sql"
      provides: "shipment_po_link_status enum + raw_po_reference + po_link_status columns + comments"
  key_links:
    - from: "schemas/79-shipment-po-link-status.sql"
      to: "schemas/63-shipment-tracking-core.sql"
      via: "ALTER TABLE public.shipments ADD COLUMN ..."
      pattern: "alter table public.shipments add column"
    - from: "schemas/78-shipment-po-auto-link-trigger.sql"
      to: "kit.trg_purchase_orders_auto_link_shipments()"
      via: "CREATE OR REPLACE FUNCTION body, first statement = NULL guard"
      pattern: "if NEW.po_number is null then return NEW"
---

<objective>
Update Supabase schema source-of-truth files to declare the Phase 43 schema shape: nullable po_number, raw_po_reference, shipment_po_link_status enum + po_link_status column, and the NULL guard on the Phase 42 trigger function. No migration is written in this plan — schema files only. The migration (Plan 02) and PgTAP suite (Plan 03) reference exactly the shapes declared here.

Per CONTEXT.md D-01, D-03, D-07: schema-file lockstep with the migration is mandatory.

Purpose: Establish source-of-truth for downstream `supabase db diff` to be a no-op after Plan 02's migration is pushed. Without this, every future diff will regenerate Phase 43 changes as drift.

Output: Three schema files updated/created.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/ROADMAP.md
@.planning/phases/43-schema-foundation/43-CONTEXT.md
@apps/web/supabase/schemas/63-shipment-tracking-core.sql
@apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql
@apps/web/supabase/schemas/74-po-shipment-links.sql
@apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql

<interfaces>
Existing trigger function signature (must be preserved exactly when CREATE OR REPLACE'd):

```sql
create or replace function kit.trg_purchase_orders_auto_link_shipments()
  returns trigger
  language plpgsql
  security definer
  set search_path = '' as $$
begin
    -- ... body ...
    return NEW;
end;
$$;
```

Existing column being changed (schemas/63 line 51):
```
po_number varchar(50) not null,
```
Becomes (single-line edit):
```
po_number varchar(50),
```
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Drop NOT NULL on shipments.po_number in schema 63</name>
  <files>apps/web/supabase/schemas/63-shipment-tracking-core.sql</files>
  <read_first>
    - apps/web/supabase/schemas/63-shipment-tracking-core.sql (lines 40-75; locate `po_number varchar(50) not null` at line 51)
    - .planning/phases/43-schema-foundation/43-CONTEXT.md (D-03)
  </read_first>
  <action>
    Per D-03, edit ONE line in schemas/63-shipment-tracking-core.sql. Locate line 51:
    ```
        po_number varchar(50) not null,
    ```
    Replace with (drop the `not null`):
    ```
        po_number varchar(50),
    ```
    Do NOT change any other line. Do NOT add a comment-on-column. Do NOT add or move other Phase 43 columns into this file — they live in schema 79 per D-01.
  </action>
  <verify>
    <automated>grep -n "^\s*po_number varchar(50)\s*,\s*$" apps/web/supabase/schemas/63-shipment-tracking-core.sql | grep -v "not null"</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "po_number varchar(50) not null" apps/web/supabase/schemas/63-shipment-tracking-core.sql` returns 0.
    - `grep -c "po_number varchar(50)," apps/web/supabase/schemas/63-shipment-tracking-core.sql` returns 1.
    - File is otherwise byte-identical to pre-edit (no whitespace, no other lines touched).
  </acceptance_criteria>
  <done>schema 63 declares po_number as nullable; no other change.</done>
</task>

<task type="auto">
  <name>Task 2: Create schema 79 — enum, raw_po_reference, po_link_status</name>
  <files>apps/web/supabase/schemas/79-shipment-po-link-status.sql</files>
  <read_first>
    - apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql (per-feature schema-file pattern, header style)
    - apps/web/supabase/schemas/77-po-upload-history.sql (numbering precedent if present)
    - .planning/phases/43-schema-foundation/43-CONTEXT.md (D-01, D-04, D-05, D-06, D-08)
  </read_first>
  <action>
    Create new file `apps/web/supabase/schemas/79-shipment-po-link-status.sql` with the following content verbatim (mirrors Phase 42 schema-78 header style, idempotent per D-08):

    ```sql
    /*
     * -------------------------------------------------------
     * Section: Shipment ↔ PO Link Status (Phase 43, v1.12 ENH-ST-002)
     *
     * Adds the shipment-side PO link state machine introduced in v1.12:
     *   - shipment_po_link_status enum (matched / unmatched / no_po)
     *   - shipments.po_link_status column (NOT NULL DEFAULT 'matched')
     *   - shipments.raw_po_reference column (verbatim LSP-submitted reference)
     *
     * Distinct from purchase_orders.po_status (draft/active/shipped/closed) —
     * see CONTEXT D-06. po_link_status describes the SHIPMENT's resolution
     * state against a PO; po_status describes the PO lifecycle.
     *
     * raw_po_reference stores what the forwarder submitted EXACTLY (no
     * normalization, no trim) per CONTEXT D-04 / success criterion #2.
     * Normalization (kit.normalize_po_number) is applied only at query time.
     *
     * Idempotency (CONTEXT D-08): DO-block enum guard, ADD COLUMN IF NOT
     * EXISTS for both columns. Re-running this declaration on a populated
     * environment is a no-op.
     * -------------------------------------------------------
     */


    -- ========================================================
    -- ENUM: public.shipment_po_link_status
    -- ========================================================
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


    -- ========================================================
    -- COLUMNS on public.shipments
    -- ========================================================
    alter table public.shipments
      add column if not exists raw_po_reference text;

    alter table public.shipments
      add column if not exists po_link_status public.shipment_po_link_status
        not null default 'matched';


    -- ========================================================
    -- COMMENTS
    -- ========================================================
    comment on column public.shipments.raw_po_reference is
      'Verbatim PO reference as submitted by the LSP forwarder (no normalization, no trim). Populated for unmatched rows so Lovisa can see the original value when resolving in the mapping view. NULL for matched and no_po rows.';

    comment on column public.shipments.po_link_status is
      'Shipment-side PO link resolution state. matched = po_number resolves to a real purchase_orders row in the same account. unmatched = LSP submitted a PO reference that does not match any known PO (raw value preserved in raw_po_reference). no_po = LSP submitted no PO reference at all. Distinct from purchase_orders.po_status (PO lifecycle).';

    comment on type public.shipment_po_link_status is
      'Phase 43 (v1.12 ENH-ST-002) — shipment-side PO link state. Distinct from purchase_orders.po_status.';
    ```

    Do NOT include the migration's RAISE NOTICEs or backfill UPDATE in this file — those belong only in the migration (Plan 02). Schema files describe end-state, migrations describe transitions.
  </action>
  <verify>
    <automated>test -f apps/web/supabase/schemas/79-shipment-po-link-status.sql &amp;&amp; grep -c "create type public.shipment_po_link_status as enum" apps/web/supabase/schemas/79-shipment-po-link-status.sql</automated>
  </verify>
  <acceptance_criteria>
    - `apps/web/supabase/schemas/79-shipment-po-link-status.sql` exists.
    - `grep -c "create type public.shipment_po_link_status as enum" apps/web/supabase/schemas/79-shipment-po-link-status.sql` returns 1.
    - `grep -c "'matched'" apps/web/supabase/schemas/79-shipment-po-link-status.sql` returns at least 2 (enum value + column default).
    - `grep -c "'unmatched'" apps/web/supabase/schemas/79-shipment-po-link-status.sql` returns 1.
    - `grep -c "'no_po'" apps/web/supabase/schemas/79-shipment-po-link-status.sql` returns 1.
    - `grep -c "add column if not exists raw_po_reference text" apps/web/supabase/schemas/79-shipment-po-link-status.sql` returns 1.
    - `grep -c "add column if not exists po_link_status public.shipment_po_link_status" apps/web/supabase/schemas/79-shipment-po-link-status.sql` returns 1.
    - `grep -c "not null default 'matched'" apps/web/supabase/schemas/79-shipment-po-link-status.sql` returns 1.
    - File contains NO `update public.shipments` statement (backfill belongs in migration only).
    - File contains NO `raise notice` statement.
  </acceptance_criteria>
  <done>Schema 79 file declares the enum and both columns idempotently with comments.</done>
</task>

<task type="auto">
  <name>Task 3: Add NULL guard to trigger function in schema 78</name>
  <files>apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql</files>
  <read_first>
    - apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql (full file; locate the `kit.trg_purchase_orders_auto_link_shipments()` body, lines 51-74)
    - .planning/phases/43-schema-foundation/43-CONTEXT.md (D-07)
  </read_first>
  <action>
    Per D-07, modify the body of `kit.trg_purchase_orders_auto_link_shipments()` in schema 78 so the FIRST statement after `begin` is the NULL guard. Locate the existing function body (line 56-73):

    ```sql
    begin
        -- SECURITY DEFINER + account_id equality guard (CLAUDE.md Safe Pattern).
        -- The WHERE NOT EXISTS pre-filter + ON CONFLICT DO NOTHING jointly
        -- guarantee idempotency on no-op UPDATE OF po_number (AC-11 part 1).
        insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
        ...
    ```

    Insert the guard immediately after `begin` and before the existing comment block, so the new function body looks like:

    ```sql
    begin
        -- Phase 43 (v1.12) NULL guard — POOPT-PARSE-05.
        -- A purchase_orders row inserted with NULL po_number cannot match any
        -- shipment by normalize(po_number); short-circuit explicitly so the
        -- intent is documented in source. Without this guard the SELECT below
        -- is still safe (kit.normalize_po_number(NULL) = NULL, NULL = NULL is
        -- NULL, and the SELECT returns zero rows), but explicit > implicit.
        if NEW.po_number is null then
            return NEW;
        end if;

        -- SECURITY DEFINER + account_id equality guard (CLAUDE.md Safe Pattern).
        -- The WHERE NOT EXISTS pre-filter + ON CONFLICT DO NOTHING jointly
        -- guarantee idempotency on no-op UPDATE OF po_number (AC-11 part 1).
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
    ```

    Do NOT change the function signature, return type, language, security clause, or `set search_path`. Do NOT modify the trigger registration block at the bottom of the file.
  </action>
  <verify>
    <automated>grep -A2 "^begin$" apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql | grep -c "Phase 43"</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "if NEW.po_number is null then" apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` returns 1.
    - `grep -c "POOPT-PARSE-05" apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` returns 1.
    - The line `if NEW.po_number is null then` appears BEFORE the line `insert into public.po_shipment_links` in the file (verifiable by `grep -n` line numbers).
    - The trigger registration block (`drop trigger if exists trg_purchase_orders_auto_link_shipments`, `create trigger trg_purchase_orders_auto_link_shipments`) is unchanged — `grep -c "after insert or update of po_number on public.purchase_orders" apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` returns 1.
    - Function signature unchanged — `grep -c "create or replace function kit.trg_purchase_orders_auto_link_shipments()" apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` returns 1.
  </acceptance_criteria>
  <done>Schema 78 trigger function body opens with the NULL guard; trigger registration unchanged.</done>
</task>

</tasks>

<verification>
After all three tasks:
- `grep -c "po_number varchar(50) not null" apps/web/supabase/schemas/63-shipment-tracking-core.sql` returns 0
- `apps/web/supabase/schemas/79-shipment-po-link-status.sql` exists and declares enum + 2 columns + comments
- `grep -c "if NEW.po_number is null then" apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` returns 1
- No backfill UPDATE or RAISE NOTICE leaked into schema files
</verification>

<success_criteria>
The three Supabase schema-source files declare the Phase 43 end-state:
1. po_number nullable in schema 63
2. shipment_po_link_status enum + raw_po_reference + po_link_status in schema 79 (idempotent DDL)
3. NULL guard inside the existing trigger function body in schema 78 (signature unchanged)

After Plan 02's migration runs, `supabase db diff` produces no output (lockstep verified).
</success_criteria>

<output>
After completion, create `.planning/phases/43-schema-foundation/43-01-SUMMARY.md` documenting the three file edits and verifying acceptance criteria.
</output>
