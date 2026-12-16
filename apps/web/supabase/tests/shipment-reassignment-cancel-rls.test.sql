-- =====================================================================
-- PgTAP regression suite — Section 6: Re-assignment & cancel-after-accept
-- (Model 2). Proves the DB-level guarantees behind the feature:
--
--   * A voided (status='cancelled') shipment is read-only for EVERYONE
--     (is_shipment_manageable() returns false for both parties) AND is
--     hard-blocked by the prevent_cancelled_shipment_update trigger.
--   * The old LSP retains READ-ONLY visibility of the cancelled shipment
--     (its vendor_relationship_id is intentionally NOT nulled).
--   * Re-assignment to a DIFFERENT LSP yields a fresh shipment the new LSP
--     can manage and the old LSP cannot even see.
--   * Re-assignment to the SAME LSP yields a fresh manageable shipment while
--     the original stays cancelled.
--   * An unrelated LSP is denied throughout (negative isolation).
--
-- NOTE: "cancel blocked once the shipment progresses past 'created'" is a
-- business rule enforced in the cancelPoAssignmentAction server action
-- (it inspects shipment.status before voiding), NOT a DB constraint — the
-- trigger only blocks writes to an ALREADY-cancelled shipment. That rule is
-- therefore covered by the action's guard, not by this SQL suite.
--
-- Helper-call style mirrors apps/web/supabase/tests/po-shipper-role-rls.test.sql
-- (basejump-supabase_test_helpers v0.0.6). All work runs inside a single
-- rolled-back transaction; no committed data is mutated.
-- =====================================================================

BEGIN;
create extension if not exists "basejump-supabase_test_helpers" version '0.0.6';

select plan(13);

-- =====================================================================
-- FIXTURE SETUP
-- =====================================================================
-- Users (each is the PRIMARY OWNER of their own account, so can_view_/
-- can_manage_shipments short-circuit to true via is_account_owner):
--   shipper — owner of the Shipper account (owns every shipment).
--   lspa    — owner of LSP A; shipper↔lspa via relationship relA.
--   lspb    — owner of LSP B; shipper↔lspb via relationship relB.
-- Shipment S1 is owned by shipper and shared with LSP A (relA).
-- =====================================================================
select tests.create_supabase_user('shipper', 'shipper@s.test');
select tests.create_supabase_user('lspa',    'lspa@a.test');
select tests.create_supabase_user('lspb',    'lspb@b.test');

set local role service_role;

select public.create_team_account('Sec6Shipper'::text, tests.get_supabase_uid('shipper'));
select public.create_team_account('Sec6LspA'::text,    tests.get_supabase_uid('lspa'));
select public.create_team_account('Sec6LspB'::text,    tests.get_supabase_uid('lspb'));

select set_config('test.shipper', makerkit.get_account_id_by_slug('sec6shipper')::text, true);
select set_config('test.lspa',    makerkit.get_account_id_by_slug('sec6lspa')::text, true);
select set_config('test.lspb',    makerkit.get_account_id_by_slug('sec6lspb')::text, true);

-- Vendor relationships (shipper as the shipper side).
insert into public.vendor_relationships (id, shipper_account_id, vendor_account_id, vendor_name)
values
  ('d1000000-0000-0000-0000-0000000000a1'::uuid,
   current_setting('test.shipper')::uuid, current_setting('test.lspa')::uuid, 'LSP A'),
  ('d2000000-0000-0000-0000-0000000000b2'::uuid,
   current_setting('test.shipper')::uuid, current_setting('test.lspb')::uuid, 'LSP B');

-- S1: shipper-owned, shared with LSP A (relA), status 'created'.
insert into public.shipments
  (id, account_id, vendor_relationship_id, po_number, shipment_number, status, phase, is_at_risk)
values
  ('51000000-0000-0000-0000-000000000001'::uuid,
   current_setting('test.shipper')::uuid,
   'd1000000-0000-0000-0000-0000000000a1'::uuid,
   'SEC6-PO-1', 'SEC6-S1', 'created', 'origin', false);

set local role postgres;


-- =====================================================================
-- PART A — while S1.status = 'created'
-- =====================================================================

-- #1 LSP A (linked party) can manage S1.
select makerkit.authenticate_as('lspa');
select is(
  public.is_shipment_manageable('51000000-0000-0000-0000-000000000001'::uuid),
  true,
  '#1: linked LSP A can manage S1 while status=created'
);

-- #2 Shipper (owner) can manage S1.
select makerkit.authenticate_as('shipper');
select is(
  public.is_shipment_manageable('51000000-0000-0000-0000-000000000001'::uuid),
  true,
  '#2: owner shipper can manage S1 while status=created'
);

-- #3 Unrelated LSP B cannot manage S1.
select makerkit.authenticate_as('lspb');
select is(
  public.is_shipment_manageable('51000000-0000-0000-0000-000000000001'::uuid),
  false,
  '#3: unrelated LSP B cannot manage S1 (negative isolation)'
);


-- =====================================================================
-- PART B — void S1 (cancel-after-accept). Shipper transitions
-- created -> cancelled (allowed because OLD.status <> 'cancelled').
-- =====================================================================
set local role service_role;
update public.shipments
  set status = 'cancelled'
  where id = '51000000-0000-0000-0000-000000000001'::uuid;
set local role postgres;

-- #4 After void: LSP A can no longer manage S1 (read-only for everyone).
select makerkit.authenticate_as('lspa');
select is(
  public.is_shipment_manageable('51000000-0000-0000-0000-000000000001'::uuid),
  false,
  '#4: voided S1 is not manageable by LSP A'
);

-- #5 After void: shipper can no longer manage S1.
select makerkit.authenticate_as('shipper');
select is(
  public.is_shipment_manageable('51000000-0000-0000-0000-000000000001'::uuid),
  false,
  '#5: voided S1 is not manageable by owner shipper'
);

-- #6 Old LSP A retains READ-ONLY visibility of the cancelled shipment.
select makerkit.authenticate_as('lspa');
select is(
  (select count(*)::int from public.shipments
     where id = '51000000-0000-0000-0000-000000000001'::uuid),
  1,
  '#6: old LSP A still SEES the cancelled S1 (history retained)'
);

-- #7 Shipper still sees the cancelled shipment.
select makerkit.authenticate_as('shipper');
select is(
  (select count(*)::int from public.shipments
     where id = '51000000-0000-0000-0000-000000000001'::uuid),
  1,
  '#7: shipper still SEES the cancelled S1'
);

-- #8 Hard DB guard: any UPDATE to the cancelled S1 is blocked by the trigger.
set local role service_role;
select throws_ok(
  $$ update public.shipments set notes = 'x'
       where id = '51000000-0000-0000-0000-000000000001'::uuid $$,
  'This shipment has been cancelled and is read-only.',
  '#8: trigger blocks any update to a cancelled shipment'
);
set local role postgres;


-- =====================================================================
-- PART C — re-assignment to a DIFFERENT LSP (B): a fresh shipment S2
-- shared via relB. Mirrors acceptPoAssignmentAction creating a new
-- shipment for the new assignment.
-- =====================================================================
set local role service_role;
insert into public.shipments
  (id, account_id, vendor_relationship_id, po_number, shipment_number, status, phase, is_at_risk)
values
  ('52000000-0000-0000-0000-000000000002'::uuid,
   current_setting('test.shipper')::uuid,
   'd2000000-0000-0000-0000-0000000000b2'::uuid,
   'SEC6-PO-1', 'SEC6-S2', 'created', 'origin', false);
set local role postgres;

-- #9 New LSP B can manage the fresh shipment S2.
select makerkit.authenticate_as('lspb');
select is(
  public.is_shipment_manageable('52000000-0000-0000-0000-000000000002'::uuid),
  true,
  '#9: re-assigned LSP B can manage the fresh shipment S2'
);

-- #10 Old LSP A cannot even SEE S2 (it is shared only with B).
select makerkit.authenticate_as('lspa');
select is(
  (select count(*)::int from public.shipments
     where id = '52000000-0000-0000-0000-000000000002'::uuid),
  0,
  '#10: old LSP A cannot see the re-assigned shipment S2'
);

-- #11 Old LSP A still sees its cancelled S1 (history unaffected by re-assign).
select is(
  (select count(*)::int from public.shipments
     where id = '51000000-0000-0000-0000-000000000001'::uuid),
  1,
  '#11: old LSP A still sees cancelled S1 after re-assignment elsewhere'
);


-- =====================================================================
-- PART D — re-assignment to the SAME LSP (A): another fresh shipment S3
-- shared via relA, while the original S1 stays cancelled.
-- =====================================================================
set local role service_role;
insert into public.shipments
  (id, account_id, vendor_relationship_id, po_number, shipment_number, status, phase, is_at_risk)
values
  ('53000000-0000-0000-0000-000000000003'::uuid,
   current_setting('test.shipper')::uuid,
   'd1000000-0000-0000-0000-0000000000a1'::uuid,
   'SEC6-PO-1', 'SEC6-S3', 'created', 'origin', false);
set local role postgres;

-- #12 LSP A can manage the brand-new same-LSP shipment S3.
select makerkit.authenticate_as('lspa');
select is(
  public.is_shipment_manageable('53000000-0000-0000-0000-000000000003'::uuid),
  true,
  '#12: same-LSP re-assignment yields a fresh manageable shipment S3'
);

-- #13 Unrelated LSP B cannot see S1 throughout (negative isolation).
select makerkit.authenticate_as('lspb');
select is(
  (select count(*)::int from public.shipments
     where id = '51000000-0000-0000-0000-000000000001'::uuid),
  0,
  '#13: unrelated LSP B never sees S1 (negative isolation)'
);


-- =====================================================================
-- TEARDOWN
-- =====================================================================
select * from finish();
ROLLBACK;
