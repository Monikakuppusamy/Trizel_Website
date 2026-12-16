-- =====================================================================
-- PgTAP regression suite — Phase 47: Path A Auto-Link
-- =====================================================================
-- Locks in all 5 ROADMAP success criteria plus the D-08 multi-batch race
-- and the Phase 46 user-path regression.
--
-- Scenario map → assertion #s:
--   D-12 #1 Happy path                                    → 1, 2, 3
--   D-12 #2 Multi-shipment → one PO                       → 4, 5
--   D-08    Multi-PO same-batch race (RESEARCH §5)        → 6, 7
--   D-12 #3 Ambiguity guard via normalize-equiv (RESEARCH §6) → 8, 9
--   D-12 #4 Cross-account isolation                       → 10
--   D-12 #5 Idempotency on UPDATE OF po_number same value → 11, 12
--   D-12 #6 NULL po_number guard regression               → 13
--   D-12 #7 Phase 46 user-path still works (D-04 refactor) → 14, 15, 16
--
-- All work runs inside a single rolled-back transaction.
-- =====================================================================

BEGIN;
create extension if not exists "basejump-supabase_test_helpers" version '0.0.6';

select plan(16);

-- =====================================================================
-- FIXTURE SETUP — two accounts (A, B), one user with shipments.manage
-- =====================================================================

select tests.create_supabase_user('p47_alice', 'p47_alice@a.test');
select tests.create_supabase_user('p47_bob',   'p47_bob@b.test');

set local role service_role;

select public.create_team_account('Phase47TestA'::text, tests.get_supabase_uid('p47_alice'));
select public.create_team_account('Phase47TestB'::text, tests.get_supabase_uid('p47_bob'));

select set_config('test.account_a', makerkit.get_account_id_by_slug('phase47testa')::text, true);
select set_config('test.account_b', makerkit.get_account_id_by_slug('phase47testb')::text, true);

-- Synthetic role granting shipments.manage on Account A so resolve_po_mapping
-- (D-12 #7) exercises the has_permission gate, not the owner-bypass.
set local role postgres;

insert into public.roles (name, hierarchy_level)
values ('test_ship_manager_47', 50)
on conflict (name) do nothing;

insert into public.role_permissions (role, permission)
values ('test_ship_manager_47', 'shipments.manage'::public.app_permissions)
on conflict (role, permission) do nothing;

update public.accounts_memberships
   set account_role = 'test_ship_manager_47'
 where account_id = current_setting('test.account_a')::uuid
   and user_id    = tests.get_supabase_uid('p47_alice');

set local role service_role;


-- ============================================================
-- SCENARIO 1: Happy path (D-12 #1)
-- Seed Unmatched shipment with raw_po_reference='LOV-XTEST'.
-- Insert PO 'LOV-XTEST'. Assert auto-link.
-- ============================================================
insert into public.shipments
    (id, account_id, po_number, order_placement_date, status, phase, is_at_risk,
     po_link_status, raw_po_reference, created_by)
values
    ('a0000001-0000-0000-0000-000000000001'::uuid,
     current_setting('test.account_a')::uuid,
     null, '2026-04-01', 'created', 'origin', false,
     'unmatched'::public.shipment_po_link_status, 'LOV-XTEST',
     tests.get_supabase_uid('p47_alice'));

-- Trigger fires here:
insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11110001-0000-0000-0000-000000000001'::uuid,
        current_setting('test.account_a')::uuid,
        'LOV-XTEST',
        tests.get_supabase_uid('p47_alice'));

-- Assertion 1: shipment is now matched, po_number set, raw_po_reference cleared.
select results_eq(
    $$ select po_link_status::text, po_number, raw_po_reference
         from public.shipments
        where id = 'a0000001-0000-0000-0000-000000000001'::uuid $$,
    $$ values ('matched'::text, 'LOV-XTEST'::varchar, NULL::text) $$,
    'D-12 #1 happy path: shipment auto-linked (status=matched, po_number set, raw_po_reference cleared)'
);

-- Assertion 2: exactly one junction row exists for the pair.
select is(
    (select count(*)::int
       from public.po_shipment_links
      where purchase_order_id = '11110001-0000-0000-0000-000000000001'::uuid
        and shipment_id       = 'a0000001-0000-0000-0000-000000000001'::uuid),
    1,
    'D-12 #1 happy path: exactly one po_shipment_links junction row'
);

-- Assertion 3: D-09 — auto-link did NOT set updated_by (trigger path).
select is(
    (select updated_by
       from public.shipments
      where id = 'a0000001-0000-0000-0000-000000000001'::uuid),
    null::uuid,
    'D-09 trigger path: updated_by remains NULL after auto-link (helper does not set it)'
);


-- ============================================================
-- SCENARIO 2: Multiple shipments → one PO (D-12 #2)
-- Two Unmatched shipments, both raw_po_reference='LOV-MULTI'.
-- One PO 'LOV-MULTI' inserted. Both auto-link.
-- ============================================================
insert into public.shipments
    (id, account_id, po_number, order_placement_date, status, phase, is_at_risk,
     po_link_status, raw_po_reference, created_by)
values
    ('a0000002-0000-0000-0000-000000000001'::uuid,
     current_setting('test.account_a')::uuid, null, '2026-04-01', 'created', 'origin', false,
     'unmatched'::public.shipment_po_link_status, 'LOV-MULTI',
     tests.get_supabase_uid('p47_alice')),
    ('a0000002-0000-0000-0000-000000000002'::uuid,
     current_setting('test.account_a')::uuid, null, '2026-04-01', 'created', 'origin', false,
     'unmatched'::public.shipment_po_link_status, 'LOV-MULTI',
     tests.get_supabase_uid('p47_alice'));

insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11110002-0000-0000-0000-000000000001'::uuid,
        current_setting('test.account_a')::uuid,
        'LOV-MULTI',
        tests.get_supabase_uid('p47_alice'));

-- Assertion 4: both shipments matched.
select is(
    (select count(*)::int
       from public.shipments
      where account_id = current_setting('test.account_a')::uuid
        and po_link_status = 'matched'::public.shipment_po_link_status
        and po_number = 'LOV-MULTI'),
    2,
    'D-12 #2 multi-shipment → one PO: both Unmatched shipments auto-linked'
);

-- Assertion 5: two junction rows exist.
select is(
    (select count(*)::int
       from public.po_shipment_links
      where purchase_order_id = '11110002-0000-0000-0000-000000000001'::uuid),
    2,
    'D-12 #2: two po_shipment_links rows for one PO'
);


-- ============================================================
-- SCENARIO 3: Multi-PO same-batch race (D-08 / RESEARCH §5)
-- Two normalize-equivalent POs inserted in same statement; the
-- already-matched filter prevents double-linking.
-- ============================================================
insert into public.shipments
    (id, account_id, po_number, order_placement_date, status, phase, is_at_risk,
     po_link_status, raw_po_reference, created_by)
values
    ('a0000003-0000-0000-0000-000000000001'::uuid,
     current_setting('test.account_a')::uuid, null, '2026-04-01', 'created', 'origin', false,
     'unmatched'::public.shipment_po_link_status, 'LOV-RACE',
     tests.get_supabase_uid('p47_alice'));

-- Two normalize-equivalent POs inserted in one statement.
-- Both pass the unique constraint (distinct literals: 'LOV-RACE' vs 'lov race').
select lives_ok(
    format($i$
        insert into public.purchase_orders (id, account_id, po_number, created_by) values
          ('11110003-0000-0000-0000-000000000001'::uuid,
           %1$L::uuid, 'LOV-RACE', %2$L::uuid),
          ('11110003-0000-0000-0000-000000000002'::uuid,
           %1$L::uuid, 'lov race', %2$L::uuid)
    $i$, current_setting('test.account_a'),
        tests.get_supabase_uid('p47_alice')),
    'D-08 race: multi-row INSERT of two normalize-equivalent POs lives'
);

-- Assertion 7 (assertion #6 used by lives_ok above): exactly one junction row
-- — the second trigger sees status='matched' and skips, no duplicate.
select is(
    (select count(*)::int
       from public.po_shipment_links
      where shipment_id = 'a0000003-0000-0000-0000-000000000001'::uuid),
    1,
    'D-08 race: exactly one po_shipment_links row even though two normalize-equivalent POs inserted'
);


-- ============================================================
-- SCENARIO 4: Ambiguity guard via normalize-equivalent (D-12 #3 / RESEARCH §6)
-- Existing PO 'LOV-AMBIG' already in place.
-- Unmatched shipment with raw_po_reference='LOV-AMBIG'.
-- Insert SECOND PO 'lov ambig' (distinct literal, normalize-equivalent).
-- Shipment should NOT auto-link — ambiguity guard fires (two POs match).
-- ============================================================
insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11110004-0000-0000-0000-000000000001'::uuid,
        current_setting('test.account_a')::uuid,
        'LOV-AMBIG',
        tests.get_supabase_uid('p47_alice'));

insert into public.shipments
    (id, account_id, po_number, order_placement_date, status, phase, is_at_risk,
     po_link_status, raw_po_reference, created_by)
values
    ('a0000004-0000-0000-0000-000000000001'::uuid,
     current_setting('test.account_a')::uuid, null, '2026-04-01', 'created', 'origin', false,
     'unmatched'::public.shipment_po_link_status, 'LOV-AMBIG',
     tests.get_supabase_uid('p47_alice'));

-- The first PO's trigger ran before the shipment was seeded (trigger fired on
-- INSERT INTO purchase_orders above), so no link yet. Now insert the SECOND
-- normalize-equivalent PO — its trigger should hit the ambiguity guard.
insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11110004-0000-0000-0000-000000000002'::uuid,
        current_setting('test.account_a')::uuid,
        'lov ambig',
        tests.get_supabase_uid('p47_alice'));

-- Assertion 8: shipment stays unmatched (ambiguity guard fired — two POs in
-- the same account normalize-match the shipment's raw_po_reference).
select is(
    (select po_link_status::text
       from public.shipments
      where id = 'a0000004-0000-0000-0000-000000000001'::uuid),
    'unmatched',
    'D-12 #3 / RESEARCH §6: shipment stays unmatched when raw_po_reference matches multiple POs (normalize-equivalent)'
);

-- Assertion 9: no junction row for that shipment.
select is(
    (select count(*)::int
       from public.po_shipment_links
      where shipment_id = 'a0000004-0000-0000-0000-000000000001'::uuid),
    0,
    'D-12 #3: no junction row created when ambiguity guard fires'
);


-- ============================================================
-- SCENARIO 5: Cross-account isolation (D-12 #4)
-- Unmatched shipment in Account A, raw_po_reference='LOV-CROSS'.
-- Insert PO 'LOV-CROSS' in Account B. Account A's shipment is NOT touched.
-- ============================================================
insert into public.shipments
    (id, account_id, po_number, order_placement_date, status, phase, is_at_risk,
     po_link_status, raw_po_reference, created_by)
values
    ('a0000005-0000-0000-0000-000000000001'::uuid,
     current_setting('test.account_a')::uuid, null, '2026-04-01', 'created', 'origin', false,
     'unmatched'::public.shipment_po_link_status, 'LOV-CROSS',
     tests.get_supabase_uid('p47_alice'));

insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('22220001-0000-0000-0000-000000000001'::uuid,
        current_setting('test.account_b')::uuid,
        'LOV-CROSS',
        tests.get_supabase_uid('p47_bob'));

-- Assertion 10: Account A's shipment is untouched.
select results_eq(
    $$ select po_link_status::text, raw_po_reference
         from public.shipments
        where id = 'a0000005-0000-0000-0000-000000000001'::uuid $$,
    $$ values ('unmatched'::text, 'LOV-CROSS'::text) $$,
    'D-12 #4 cross-account isolation: Account B PO insert did not auto-link Account A shipment'
);


-- ============================================================
-- SCENARIO 6: Idempotency on UPDATE OF po_number to same value (D-12 #5)
-- ============================================================
insert into public.shipments
    (id, account_id, po_number, order_placement_date, status, phase, is_at_risk,
     po_link_status, raw_po_reference, created_by)
values
    ('a0000006-0000-0000-0000-000000000001'::uuid,
     current_setting('test.account_a')::uuid, null, '2026-04-01', 'created', 'origin', false,
     'unmatched'::public.shipment_po_link_status, 'LOV-IDEM',
     tests.get_supabase_uid('p47_alice'));

insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11110006-0000-0000-0000-000000000001'::uuid,
        current_setting('test.account_a')::uuid,
        'LOV-IDEM',
        tests.get_supabase_uid('p47_alice'));

-- Update PO with same po_number — trigger fires again (UPDATE OF po_number).
update public.purchase_orders
   set po_number = 'LOV-IDEM'
 where id = '11110006-0000-0000-0000-000000000001'::uuid;

-- Assertion 11: still exactly one junction row.
select is(
    (select count(*)::int
       from public.po_shipment_links
      where purchase_order_id = '11110006-0000-0000-0000-000000000001'::uuid
        and shipment_id       = 'a0000006-0000-0000-0000-000000000001'::uuid),
    1,
    'D-12 #5 idempotency: UPDATE OF po_number to same value does not duplicate junction row'
);

-- Assertion 12: shipment row still matched (no double-flip).
select is(
    (select po_link_status::text
       from public.shipments
      where id = 'a0000006-0000-0000-0000-000000000001'::uuid),
    'matched',
    'D-12 #5 idempotency: shipment remains matched after no-op UPDATE'
);


-- ============================================================
-- SCENARIO 7: NULL po_number guard regression (D-12 #6)
-- purchase_orders.po_number is NOT NULL in schema 70, so we cannot exercise
-- the NULL path via INSERT. Instead, assert the trigger function source
-- still contains the NULL guard.
-- ============================================================
select ok(
    (
        select prosrc ~* 'new\.po_number\s+is\s+null'
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'kit'
           and p.proname = 'trg_purchase_orders_auto_link_shipments'
    ),
    'D-12 #6 / D-11: trigger function body retains NEW.po_number IS NULL guard'
);


-- ============================================================
-- SCENARIO 8: Phase 46 user-path regression (D-12 #7)
-- After the D-04 refactor, public.resolve_po_mapping should still work:
-- permitted caller, no_po shipment, valid PO → matched + junction + updated_by set.
-- ============================================================
insert into public.shipments
    (id, account_id, po_number, order_placement_date, status, phase, is_at_risk,
     po_link_status, raw_po_reference, created_by)
values
    ('a0000007-0000-0000-0000-000000000001'::uuid,
     current_setting('test.account_a')::uuid, null, '2026-04-01', 'created', 'origin', false,
     'no_po'::public.shipment_po_link_status, null,
     tests.get_supabase_uid('p47_alice'));

insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11110007-0000-0000-0000-000000000001'::uuid,
        current_setting('test.account_a')::uuid,
        'PO-USERPATH',
        tests.get_supabase_uid('p47_alice'));

set local role postgres;
select makerkit.authenticate_as('p47_alice');

-- Assertion 14: lives_ok — permitted user resolves the no_po shipment.
select lives_ok(
    $$ select public.resolve_po_mapping(
         current_setting('test.account_a')::uuid,
         'a0000007-0000-0000-0000-000000000001'::uuid,
         '11110007-0000-0000-0000-000000000001'::uuid
       ) $$,
    'D-12 #7: refactored resolve_po_mapping still resolves a no_po shipment'
);

set local role service_role;

-- Assertion 15: shipment row updated atomically.
select results_eq(
    $$ select po_link_status::text, po_number, raw_po_reference
         from public.shipments
        where id = 'a0000007-0000-0000-0000-000000000001'::uuid $$,
    $$ values ('matched'::text, 'PO-USERPATH'::varchar, NULL::text) $$,
    'D-12 #7: resolve_po_mapping post-state correct (status, po_number, raw_po_reference)'
);

-- Assertion 16 (RESEARCH §12): user-path sets updated_by — proves the D-04
-- refactor preserved the audit trail. Compare against alice's uid.
select is(
    (select updated_by
       from public.shipments
      where id = 'a0000007-0000-0000-0000-000000000001'::uuid),
    tests.get_supabase_uid('p47_alice'),
    'RESEARCH §12: user-path resolve_po_mapping sets updated_by = auth.uid()'
);


-- =====================================================================
-- TEARDOWN
-- =====================================================================
select * from finish();
ROLLBACK;
