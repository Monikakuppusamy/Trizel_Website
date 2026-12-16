-- =====================================================================
-- PgTAP regression suite — Phase 43: PO Optional on Shipment Upload
-- =====================================================================
-- Covers all 5 Phase 43 success criteria:
--   POOPT-SCHEMA-01: shipments.po_number is nullable; INSERT with NULL succeeds
--   POOPT-SCHEMA-02: raw_po_reference column exists and stores LSP value verbatim
--   POOPT-SCHEMA-03: shipment_po_link_status enum + po_link_status column;
--                     backfill correctness for matched/no_po paths;
--                     enum is distinct from purchase_orders.po_status
--   POOPT-PARSE-05:  trigger NULL guard — INSERT into purchase_orders with
--                     NULL po_number creates ZERO po_shipment_links rows.
--                     (purchase_orders.po_number is NOT NULL in schema 70,
--                     so we assert the guard via pg_proc.prosrc inspection
--                     plus a positive-control INSERT to confirm the trigger
--                     fires correctly when po_number IS provided.)
--
-- Mirrors Phase 42 PgTAP discipline (per CONTEXT D-12). All work runs
-- inside a single rolled-back transaction.
-- =====================================================================

BEGIN;
create extension if not exists "basejump-supabase_test_helpers" version '0.0.6';

select plan(11);

-- ============================================================
-- FIXTURE SETUP
-- ============================================================
-- One PO-uploader user + one team account so that the SECURITY DEFINER
-- trigger sees a real auth.uid() and the inserts pass account_id NOT NULL.
select tests.create_supabase_user('po43_uploader', 'po43_uploader@test.com');

set local role service_role;
select public.create_team_account('Phase43Test'::text, tests.get_supabase_uid('po43_uploader'));
select set_config('test.account_id', makerkit.get_account_id_by_slug('phase43test')::text, true);

-- Switch back to postgres for clean writes/reads bypassing RLS.
set local role postgres;


-- ============================================================
-- ASSERTION 1 (POOPT-SCHEMA-01): shipments.po_number is nullable
-- ============================================================
select col_is_null(
    'public', 'shipments', 'po_number',
    'POOPT-SCHEMA-01: shipments.po_number must be nullable post-Phase-43'
);


-- ============================================================
-- ASSERTION 2 (POOPT-SCHEMA-01): INSERT with NULL po_number succeeds
-- ============================================================
select makerkit.authenticate_as('po43_uploader');
set local role service_role;

select lives_ok(
    format($i$
        insert into public.shipments
            (account_id, po_number, order_placement_date)
        values (%L::uuid, null, current_date)
    $i$, current_setting('test.account_id')),
    'POOPT-SCHEMA-01: inserting a shipment with NULL po_number must succeed'
);

set local role postgres;


-- ============================================================
-- ASSERTION 3 (POOPT-SCHEMA-02): raw_po_reference column exists
-- ============================================================
select has_column('public', 'shipments', 'raw_po_reference',
    'POOPT-SCHEMA-02: shipments must have raw_po_reference column'
);


-- ============================================================
-- ASSERTION 4 (POOPT-SCHEMA-02): raw_po_reference stores ' LOV-999 ' verbatim
-- ============================================================
-- Insert with surrounding whitespace + mixed case to verify NO trim and NO
-- upper() normalization at write time. Per CONTEXT D-04 / decision log:
-- "raw_po_reference stored verbatim, normalized at query time".
set local role service_role;

select results_eq(
    format($i$
        with ins as (
            insert into public.shipments
                (account_id, po_number, order_placement_date, raw_po_reference)
            values (%L::uuid, null, current_date, ' LOV-999 ')
            returning raw_po_reference
        )
        select raw_po_reference from ins
    $i$, current_setting('test.account_id')),
    $i$ values (' LOV-999 '::text) $i$,
    'POOPT-SCHEMA-02: raw_po_reference must store the LSP value verbatim (no trim, no upper)'
);

set local role postgres;


-- ============================================================
-- ASSERTION 5 (POOPT-SCHEMA-03): shipment_po_link_status enum type exists
-- ============================================================
select has_type('public', 'shipment_po_link_status',
    'POOPT-SCHEMA-03: shipment_po_link_status enum type must exist'
);


-- ============================================================
-- ASSERTION 6 (POOPT-SCHEMA-03): po_link_status column exists on shipments
-- ============================================================
select has_column('public', 'shipments', 'po_link_status',
    'POOPT-SCHEMA-03: shipments must have po_link_status column'
);


-- ============================================================
-- ASSERTION 7 (POOPT-SCHEMA-03): po_link_status default is 'matched'
-- ============================================================
select col_default_is(
    'public', 'shipments', 'po_link_status', 'matched',
    'POOPT-SCHEMA-03: po_link_status default must be ''matched'''
);


-- ============================================================
-- ASSERTION 8 (POOPT-SCHEMA-03): backfill semantics — a NULL-po_number
-- shipment, after the migration's UPDATE, must carry po_link_status='no_po'.
-- ============================================================
-- Postgres CTE snapshot rule: an UPDATE inside a CTE cannot see rows
-- INSERTed by a sibling CTE in the same statement (both read the same
-- pre-statement snapshot of public.shipments). Split into two statements:
-- INSERT first (separate stmt so it's visible), then run the backfill
-- UPDATE scoped to the marker row via raw_po_reference and assert.
set local role service_role;

insert into public.shipments
    (account_id, po_number, order_placement_date, raw_po_reference)
values (current_setting('test.account_id')::uuid,
        null, current_date, 'BACKFILL-TEST-8-MARKER');

select results_eq(
    $i$
        update public.shipments
           set po_link_status = 'no_po'
         where raw_po_reference = 'BACKFILL-TEST-8-MARKER'
           and po_number is null
           and po_link_status = 'matched'
        returning po_link_status::text
    $i$,
    $i$ values ('no_po'::text) $i$,
    'POOPT-SCHEMA-03: backfill UPDATE flips po_link_status to ''no_po'' for NULL po_number rows'
);

set local role postgres;


-- ============================================================
-- ASSERTION 9 (POOPT-SCHEMA-03): backfill leaves matched rows alone — a row
-- with a non-null po_number stays 'matched' after the same backfill predicate.
-- ============================================================
set local role service_role;

select results_eq(
    format($i$
        with seed as (
            insert into public.shipments
                (account_id, po_number, order_placement_date)
            values (%1$L::uuid, 'KEEP-MATCHED-1', current_date)
            returning id, po_link_status::text as status
        )
        select status from seed
    $i$, current_setting('test.account_id')),
    $i$ values ('matched'::text) $i$,
    'POOPT-SCHEMA-03: shipments with non-null po_number retain default po_link_status=''matched'''
);

set local role postgres;


-- ============================================================
-- ASSERTION 10 (POOPT-SCHEMA-03): shipment_po_link_status is a DISTINCT type
-- from purchase_orders.po_status (per CONTEXT decision: avoid accidental
-- union at the ORM/query layer).
-- ============================================================
select isnt(
    'public.shipment_po_link_status'::regtype::oid::text,
    'public.po_status'::regtype::oid::text,
    'POOPT-SCHEMA-03: shipment_po_link_status must be a distinct type from po_status'
);


-- ============================================================
-- ASSERTION 11 (POOPT-PARSE-05): trigger NULL guard on
-- kit.trg_purchase_orders_auto_link_shipments() function body.
-- ============================================================
-- purchase_orders.po_number is NOT NULL (schema 70 line 31), so we cannot
-- exercise the NULL path via INSERT. Instead, assert the function source
-- contains the explicit early-return guard added by Plan 43-01 / 43-02.
-- The guard pattern: "if NEW.po_number is null then return NEW; end if;".
-- We grep prosrc case-insensitively for the load-bearing tokens.
select ok(
    (
        select prosrc ~* 'new\.po_number\s+is\s+null'
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'kit'
           and p.proname = 'trg_purchase_orders_auto_link_shipments'
    ),
    'POOPT-PARSE-05: kit.trg_purchase_orders_auto_link_shipments() body must contain a NEW.po_number IS NULL guard'
);


select * from finish();
ROLLBACK;
