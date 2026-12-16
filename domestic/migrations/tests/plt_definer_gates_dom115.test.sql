-- ============================================================================
-- AT-PLT-016 · the four SECURITY DEFINER functions the census found · dom115 · pgTAP
-- ============================================================================
-- WHAT THIS FILE EXISTS TO PROVE. scripts/rls-coverage-audit.sql check f (UNGATED_DEFINER, added
-- in PR #65) found seven domestic SECURITY DEFINER functions that `authenticated` may execute and
-- that never consult the caller. Three were dom114's, already found by hand. FOUR were new, and
-- dom115 gates them. A definer function runs as its owner, so RLS is satisfied on every table it
-- reads: the refusals below cannot be asserted at a policy, only at the function, which is why
-- this file exists at all rather than being another isolation sweep.
--
-- THE SEAT THAT MAKES THIS FILE SHARP IS `lsp_viewer`. Measured against dom061's matrix rather
-- than chosen: it holds reference_data.view and NEITHER any notifications.* permission NOR
-- customers.manage. So one seat is ALLOWED the fleet history and REFUSED the notification owner
-- and the GST promotion, in the same run, which is what separates "the gate works" from "the gate
-- refuses everybody".
--
-- USES makerkit.authenticate_as AND NOT tests.authenticate_as, for the reason
-- flt_fleet_management.test.sql states: the latter leaves auth.uid() null, which is exactly the
-- "no end user" branch these gates are built around, so every refusal would pass for the wrong
-- reason - the gate would never fire and the file would be green against an ungated database.
--
-- BLOCK A RUNS BEFORE THE FIRST authenticate_as, ON PURPOSE. That is the only way to exercise the
-- no-end-user branch honestly: `set local role postgres` does NOT clear request.jwt.claims (the
-- defect dom114's header records finding in rol_membership_authority PSN-03), so once a seat has
-- been authenticated in this transaction, auth.uid() stays set. The seed path is therefore proved
-- first, in the same position scripts/seed-demo-gst.sql occupies for real.
--
-- EVERY REFUSAL IS PRECEDED BY A POSITIVE READ OF THE SAME SURFACE IN THE SAME RUN, because
-- "returns 0" and "raises" are both true of a surface that was never built.
--
-- PROVEN BOTH WAYS, which is rule 12 and the lesson the GST lane paid for: four of that lane's
-- assertions were green decorations, passing because a DIFFERENT constraint was quietly taking the
-- credit. So this file was run against a database with dom115's five definitions replaced by the
-- ungated originals from dom065, dom071 and dom093 (13 Oct 2026, a createdb -T copy of a migrated
-- clean room). EXACTLY the nine refusals failed - DGF-03, DGF-04, DGF-05, DGV-02, DGN-02, DGN-03,
-- DGP-02, DGP-03, DGP-04 - and the nine positive assertions stayed green. Not one of the nine
-- passes for a reason other than the gate.
--
-- DGC-01, DGC-02 and DGC-03 ARE GREEN ON BOTH OF THOSE DATABASES, deliberately, and that is not a
-- weakness: they are a REGRESSION test and not a gate test. They assert that dom115 did not break
-- trz_set_notification_config, whose behaviour is supposed to be identical before and after. So
-- they were proved against the version that WOULD break it, which is not hypothetical - it is the
-- obvious implementation of dom115: gate trz_notification_settings_owner and leave dom065's write
-- path calling it. Measured on a third copy, 13 Oct 2026: fifteen assertions report ok and then
-- DGC-01 does not merely fail, it ABORTS the suite, because the refusal is raised inside
-- trz_set_notification_config and propagates out through the test's own statement -
--
--     ERROR: You need one of notifications.view, notifications.manage, notifications.dispatch
--            on this account to read who owns this account's notification settings
--
-- which is the customer being told it needs a permission on an operator it has no seat on, in
-- order to change its own notification preference. These three assertions are the only thing in
-- the repository that would have caught that: the branch is live in demo-api routes/plt.ts, in
-- packages/domain/src/settingsConfig.ts and in the admin Notifications screen, and had no coverage
-- of any kind before this file.
--
-- Runs BEFORE scripts/seed-demo.sql, on fixtures of its own, inside one transaction that is rolled
-- back (nerv/SESSIONS.md rule 11), so it gives the same answer in any run order.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(18);

select tests.create_supabase_user('dg_owner',  'dg_owner@test.com');
select tests.create_supabase_user('dg_viewer', 'dg_viewer@test.com');
select tests.create_supabase_user('dg_driver', 'dg_driver@test.com');
select tests.create_supabase_user('dg_other',  'dg_other@test.com');
select tests.create_supabase_user('dg_cust',   'dg_cust@test.com');
set local role postgres;

-- TEAM accounts, not personal ones: has_role_on_account is false for a personal account, and the
-- customer_editable branch of trz_set_notification_config resolves through it.
select public.create_team_account('DgLsp'::text,   tests.get_supabase_uid('dg_owner'));
select public.create_team_account('DgOther'::text, tests.get_supabase_uid('dg_other'));
select public.create_team_account('DgCust'::text,  tests.get_supabase_uid('dg_cust'));

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('dg_viewer'), makerkit.get_account_id_by_slug('dglsp'), 'lsp_viewer'),
  (tests.get_supabase_uid('dg_driver'), makerkit.get_account_id_by_slug('dglsp'), 'lsp_driver');

-- ── the fleet, on both operators, so a cross-tenant read has something real to be refused
insert into public.drivers (account_id, full_name, phone) values
  (makerkit.get_account_id_by_slug('dglsp'),   'Dg Worked Once',      '+919000000301'),
  (makerkit.get_account_id_by_slug('dgother'), 'Dg Other Tenant Hand','+919000000302');
insert into public.vehicles (account_id, vehicle_number, vehicle_type) values
  (makerkit.get_account_id_by_slug('dglsp'),   'TN-01-DG-0001', 'LCV'),
  (makerkit.get_account_id_by_slug('dgother'), 'KA-01-DG-0001', 'LCV');
insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, driver_id, vehicle_id)
select makerkit.get_account_id_by_slug('dglsp'), 'DG/TEST/26/000001', 'Dg Consignor', 'Dg Consignee',
       (select id from public.drivers  where account_id=makerkit.get_account_id_by_slug('dglsp') and full_name='Dg Worked Once'),
       (select id from public.vehicles where account_id=makerkit.get_account_id_by_slug('dglsp') and vehicle_number='TN-01-DG-0001');

-- ── two customers carrying a GST identity in the JSONB, one per operator, so the NULL promotion
--    has something to promote in BOTH tenants: that is the claim seed-demo-gst.sql makes.
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code, customer_data) values
  (makerkit.get_account_id_by_slug('dglsp'), makerkit.get_account_id_by_slug('dgcust'),
   'Dg Customer Ltd', 'DG-C1',
   jsonb_build_object('gstin','29AAACQ5678Q1ZB','pan','AAACQ5678Q','billing_address','5 MG Road, Bengaluru',
                      'city','Bengaluru','pin','560001','state','Karnataka')),
  (makerkit.get_account_id_by_slug('dgother'), makerkit.get_account_id_by_slug('dgother'),
   'Dg Other Customer Ltd', 'DG-O1',
   jsonb_build_object('gstin','29AAACQ5678Q1ZB','pan','AAACQ5678Q','billing_address','9 Brigade Road, Bengaluru',
                      'city','Bengaluru','pin','560001','state','Karnataka'));

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- BLOCK A · THE NO-END-USER BRANCH, before any authenticate_as
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- scripts/seed-demo-gst.sql calls promote_customer_gst_identity(NULL) deliberately, to promote
-- across BOTH demo tenants, and its header says that is what makes the isolation test's two sides
-- real data. It runs under psql as the owner. If the gate were shaped around the NULL argument
-- instead of around the end user, this is the assertion that would have failed.
select is((select promoted from public.promote_customer_gst_identity(null)), 2,
  'DGS-01: a session with NO end user still promotes across EVERY tenant with a NULL argument, which is exactly what scripts/seed-demo-gst.sql does and the one caller the gate must not break');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- BLOCK B · trz_driver_history and trz_vehicle_history · counts for ANY entity id
-- ─────────────────────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('dg_owner');
select is((select h.lorry_receipts from public.trz_driver_history(
            (select id from public.drivers where full_name='Dg Worked Once')) h), 1,
  'DGF-01: the owner reads the driver history, so every refusal below is a refusal of something that exists');

select makerkit.authenticate_as('dg_viewer');
select is((select h.lorry_receipts from public.trz_driver_history(
            (select id from public.drivers where full_name='Dg Worked Once')) h), 1,
  'DGF-02: lsp_viewer reads it too - reference_data.view ALONE is enough, which is the pair dom094''s trz_fleet_drivers already demands before calling this, so no shipped caller is narrowed');

select makerkit.authenticate_as('dg_driver');
select throws_ok(
  format($q$ select * from public.trz_driver_history(%L::uuid) $q$,
         (select id from public.drivers where account_id=makerkit.get_account_id_by_slug('dglsp') and full_name='Dg Worked Once')),
  '42501', null,
  'DGF-03: the lsp_driver seat is refused its OWN operator''s driver history - it holds neither reference_data permission, and a handset is not an administrator');

select makerkit.authenticate_as('dg_other');
select throws_ok(
  format($q$ select * from public.trz_driver_history(%L::uuid) $q$,
         (select id from public.drivers where account_id=makerkit.get_account_id_by_slug('dglsp') and full_name='Dg Worked Once')),
  '42501', null,
  'DGF-04: THE FINDING. Another operator''s OWNER is refused, though it holds every permission on its own account. Before dom115 this returned the true counts for any driver uuid on the database');
select throws_ok(
  $q$ select * from public.trz_driver_history('00000000-0000-0000-0000-000000000000'::uuid) $q$,
  '42501', null,
  'DGF-05: and an id that is no driver at all gets the SAME refusal, not a row of zeros - otherwise the difference between the two replies would answer "is this uuid a driver somewhere"');

select makerkit.authenticate_as('dg_owner');
select is((select h.lorry_receipts from public.trz_vehicle_history(
            (select id from public.vehicles where vehicle_number='TN-01-DG-0001')) h), 1,
  'DGV-01: the owner reads the vehicle history');
select makerkit.authenticate_as('dg_other');
select throws_ok(
  format($q$ select * from public.trz_vehicle_history(%L::uuid) $q$,
         (select id from public.vehicles where vehicle_number='TN-01-DG-0001')),
  '42501', null,
  'DGV-02: and another operator is refused it. dom093''s body carried no tenant term at ALL - the gate resolves the account from public.vehicles, which the body never read');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- BLOCK C · trz_notification_settings_owner · one config value, for any account
-- ─────────────────────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('dg_owner');
select is(public.trz_notification_settings_owner(makerkit.get_account_id_by_slug('dglsp')), 'ops_managed',
  'DGN-01: the owner reads the settings owner, and an account with no row defaults to ops_managed');

select makerkit.authenticate_as('dg_viewer');
select throws_ok(
  format($q$ select public.trz_notification_settings_owner(%L::uuid) $q$,
         makerkit.get_account_id_by_slug('dglsp')),
  '42501', null,
  'DGN-02: lsp_viewer is refused it - the SAME seat that read the driver history two assertions ago. One gate firing and another not, on one seat, is what says these are permission checks and not a blanket refusal');

select makerkit.authenticate_as('dg_other');
select throws_ok(
  format($q$ select public.trz_notification_settings_owner(%L::uuid) $q$,
         makerkit.get_account_id_by_slug('dglsp')),
  '42501', null,
  'DGN-03: and another operator is refused it');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- BLOCK D · promote_customer_gst_identity · the only one of the seven that WRITES
-- ─────────────────────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('dg_owner');
select is((select promoted from public.promote_customer_gst_identity(makerkit.get_account_id_by_slug('dglsp'))), 1,
  'DGP-01: the owner promotes its OWN account''s identity, and promotes one - not the other tenant''s as well');
select throws_ok(
  $q$ select * from public.promote_customer_gst_identity(null) $q$,
  '42501', null,
  'DGP-02: but a SIGNED-IN session may not pass NULL. "Promote every tenant" is not an entitlement any seat has, and silently narrowing it to the caller''s own account would be a different function wearing this one''s name');

select makerkit.authenticate_as('dg_viewer');
select throws_ok(
  format($q$ select * from public.promote_customer_gst_identity(%L::uuid) $q$,
         makerkit.get_account_id_by_slug('dglsp')),
  '42501', null,
  'DGP-03: lsp_viewer is refused - this writes statutory identity rows, so the bar is customers.manage, the write bar, and not the view-or-manage pair dom114 chose for a read');

select makerkit.authenticate_as('dg_other');
select throws_ok(
  format($q$ select * from public.promote_customer_gst_identity(%L::uuid) $q$,
         makerkit.get_account_id_by_slug('dglsp')),
  '42501', null,
  'DGP-04: THE FINDING. Another operator cannot aim the promotion at this account. Before dom115 its upsert was `on conflict do UPDATE`, so this call OVERWROTE the target tenant''s stored GSTIN, PAN and billing address - the values a tax invoice prints');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- BLOCK E · trz_set_notification_config · the write path dom115 had to change, and which
--           NOTHING TESTED before this file
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- dom065 made this function SECURITY DEFINER *so that* the customer_editable branch can serve a
-- caller holding NO membership on the operator's account, and its first statement read
-- trz_notification_settings_owner to decide WHICH permission applies. Gating that helper would
-- have refused such a caller before it could reach the branch it is entitled to. dom115 reads
-- tenant_config directly instead. These three assertions are the regression test for that, and the
-- first coverage the branch has ever had: it is live in demo-api routes/plt.ts, in
-- packages/domain/src/settingsConfig.ts and in the admin Notifications screen.
set local role postgres;
insert into public.tenant_config (account_id, key, value) values
  (makerkit.get_account_id_by_slug('dglsp'), 'notifications.settings_owner', '"customer_editable"'::jsonb)
on conflict (account_id, key) do update set value = excluded.value;

select makerkit.authenticate_as('dg_cust');
select is((select c.enabled from public.trz_set_notification_config(
             makerkit.get_account_id_by_slug('dglsp'),
             (select id from public.customer_relationships where customer_code='DG-C1'),
             'PRE_ALERT_SENT', 'email'::public.notification_channel, true) c), true,
  'DGC-01: under customer_editable the CUSTOMER writes its own relationship''s config, holding nothing at all on the operator''s account. This is the path a gate on trz_notification_settings_owner would have broken silently');

set local role postgres;
update public.tenant_config set value = '"ops_managed"'::jsonb
 where account_id = makerkit.get_account_id_by_slug('dglsp') and key = 'notifications.settings_owner';

select makerkit.authenticate_as('dg_cust');
select throws_ok(
  format($q$ select * from public.trz_set_notification_config(%L::uuid, %L::uuid, 'PRE_ALERT_SENT', 'email'::public.notification_channel, false) $q$,
         makerkit.get_account_id_by_slug('dglsp'),
         (select id from public.customer_relationships where customer_code='DG-C1')),
  '42501', null,
  'DGC-02: and flipping that one tenant_config row back to ops_managed refuses the same customer. The branch still DISCRIMINATES, so DGC-01 passed because the key said customer_editable and not because the check went away');

select makerkit.authenticate_as('dg_owner');
select is((select c.enabled from public.trz_set_notification_config(
             makerkit.get_account_id_by_slug('dglsp'),
             (select id from public.customer_relationships where customer_code='DG-C1'),
             'PRE_ALERT_SENT', 'email'::public.notification_channel, false) c), false,
  'DGC-03: while the ops seat holding notifications.manage writes under ops_managed, which is the branch that was never in doubt and is here so DGC-02 is not the only evidence the function still works');

select * from finish();
ROLLBACK;
