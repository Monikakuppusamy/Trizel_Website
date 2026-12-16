-- ============================================================================
-- AT-OPS-015 · driver and vehicle management · pgTAP
-- ============================================================================
-- THE THREE CLAIMS THIS FILE EXISTS TO PROVE, and the reason each needs the DATABASE and not a
-- route returning 403:
--
--   1. WHO MAY WRITE THE FLEET. Before dom093, `public.drivers` and `public.vehicles` carried the
--      four-policy template, whose predicate is `has_role_on_account(account_id)` — "is this
--      caller a MEMBER", not "may this caller do that". Measured on trizel_cleanroom_155704 as
--      `ravi`, the driver seat: INSERT 0 1, UPDATE 1, DELETE 1. A handset could rename and delete
--      the fleet. Every refusal below is asserted at the FUNCTION (which names the permission) AND
--      at RLS (which is the one no code path can skip).
--
--   2. DEACTIVATION, NOT DELETION. The foreign keys from house_records and transport_legs refuse
--      to delete a driver who is ON an LR. They do NOT refuse to delete a driver who SIGNED one:
--      public.lr_documents records the POD against `uploaded_by`, an auth.users id with no foreign
--      key to public.drivers. DEL-05/06/07 build exactly that driver — a signed POD and no LR —
--      and prove the FK would have let them be erased.
--
--   3. THREE TABLES, ONE HUMAN. `drivers` is what the person is to operations, `field_personas` is
--      the demo handset identity, `accounts_memberships` is the authority. Nothing joined the
--      first to the other two until dom093/094.
--
-- USES makerkit.authenticate_as AND NOT tests.authenticate_as. The latter leaves auth.uid() null,
-- so trz_may_see returns NULL, every restrictive policy is neither true nor false, and every
-- "reads 0 / is refused" assertion passes for the wrong reason (nerv/SESSIONS.md wave 8, rule 12).
--
-- EVERY SURFACE ASSERTED ABOUT IS SEEDED FIRST. The FIX-* block below exists because "reads 0" is
-- true of an empty table: each isolation assertion is preceded by a positive count from the same
-- surface in the same run.
--
-- Runs BEFORE scripts/seed-demo.sql, on fixtures of its own, inside one transaction that is rolled
-- back (nerv/SESSIONS.md rule 11), so it gives the same answer in any run order.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(76);

select tests.create_supabase_user('flt_owner',    'flt_owner@test.com');
select tests.create_supabase_user('flt_mgmt',     'flt_mgmt@test.com');
select tests.create_supabase_user('flt_ops',      'flt_ops@test.com');
select tests.create_supabase_user('flt_accts',    'flt_accts@test.com');
select tests.create_supabase_user('flt_driver',   'flt_driver@test.com');
select tests.create_supabase_user('flt_airport',  'flt_airport@test.com');
select tests.create_supabase_user('flt_delivery', 'flt_delivery@test.com');
select tests.create_supabase_user('flt_cust',     'flt_cust@test.com');
select tests.create_supabase_user('flt_podman',   'flt_podman@test.com');
select tests.create_supabase_user('flt_newhand',  'flt_newhand@test.com');
select tests.create_supabase_user('flt_other',    'flt_other@test.com');
set local role postgres;

select public.create_team_account('FltTeam'::text,  tests.get_supabase_uid('flt_owner'));
select public.create_team_account('FltOther'::text, tests.get_supabase_uid('flt_other'));

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('flt_owner'),    makerkit.get_account_id_by_slug('fltteam'),  'owner'),
  (tests.get_supabase_uid('flt_mgmt'),     makerkit.get_account_id_by_slug('fltteam'),  'lsp_management'),
  (tests.get_supabase_uid('flt_ops'),      makerkit.get_account_id_by_slug('fltteam'),  'lsp_operations_manager'),
  (tests.get_supabase_uid('flt_accts'),    makerkit.get_account_id_by_slug('fltteam'),  'lsp_accounts'),
  (tests.get_supabase_uid('flt_driver'),   makerkit.get_account_id_by_slug('fltteam'),  'lsp_driver'),
  (tests.get_supabase_uid('flt_airport'),  makerkit.get_account_id_by_slug('fltteam'),  'lsp_airport_staff'),
  (tests.get_supabase_uid('flt_delivery'), makerkit.get_account_id_by_slug('fltteam'),  'lsp_delivery_staff'),
  (tests.get_supabase_uid('flt_podman'),   makerkit.get_account_id_by_slug('fltteam'),  'lsp_delivery_staff'),
  -- a SECOND lsp_driver seat: seated, carrying a handset identity, and with no driver record.
  -- Exactly the state dom093's census found on the real demo tenant (`Bala Subramanian`), planted
  -- here so CEN-01 asserts the census FINDS it and ONE-01 asserts the screen REPAIRS it.
  (tests.get_supabase_uid('flt_newhand'),  makerkit.get_account_id_by_slug('fltteam'),  'lsp_driver'),
  -- an OUTSIDE PARTY holding a seat on the operator's own account. ADR-013 says this must never
  -- happen; TRZ-ROL closed the door that CREATES one but could not remove one that already exists,
  -- so IDN-06 proves the fleet refuses to make such a seat the driver of record.
  (tests.get_supabase_uid('flt_cust'),     makerkit.get_account_id_by_slug('fltteam'),  'customer'),
  (tests.get_supabase_uid('flt_other'),    makerkit.get_account_id_by_slug('fltother'), 'owner')
on conflict (user_id, account_id) do nothing;

-- ── the fleet, and the history that makes deletion the wrong verb ───────────────────────────
insert into public.drivers (account_id, full_name, phone, licence_number) values
  (makerkit.get_account_id_by_slug('fltteam'), 'Flt Subcontracted', '+919000000101', 'TN-01'),
  (makerkit.get_account_id_by_slug('fltteam'), 'Flt Never Worked',  '+919000000102', 'TN-02');
insert into public.drivers (account_id, full_name, phone, user_id) values
  (makerkit.get_account_id_by_slug('fltteam'), 'Flt On An LR',   '+919000000103', tests.get_supabase_uid('flt_driver')),
  -- THE ONE THE FOREIGN KEYS DO NOT PROTECT: a signed POD and no LR of their own.
  (makerkit.get_account_id_by_slug('fltteam'), 'Flt Signed A POD', '+919000000104', tests.get_supabase_uid('flt_podman'));
insert into public.vehicles (account_id, vehicle_number, vehicle_type) values
  (makerkit.get_account_id_by_slug('fltteam'), 'TN-01-FLT-0001', 'LCV'),
  (makerkit.get_account_id_by_slug('fltteam'), 'TN-01-FLT-0002', 'LCV');
insert into public.drivers (account_id, full_name, phone) values
  (makerkit.get_account_id_by_slug('fltother'), 'Other Tenant Driver', '+919000000201');
insert into public.vehicles (account_id, vehicle_number) values
  (makerkit.get_account_id_by_slug('fltother'), 'KA-01-OTH-0001');

-- the handset identity with no driver record. Membership FIRST and persona SECOND, as
-- scripts/seed-demo-rol.sql does, so dom062's trigger validates the persona against the seat.
insert into public.field_personas (account_id, user_id, persona, display_name, phone) values
  (makerkit.get_account_id_by_slug('fltteam'), tests.get_supabase_uid('flt_newhand'),
   'driver', 'Flt New Hand', '+919000000105');

insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, driver_id, vehicle_id)
select makerkit.get_account_id_by_slug('fltteam'), 'FLT/TEST/26/000001', 'Flt Consignor', 'Flt Consignee',
       (select id from public.drivers where account_id=makerkit.get_account_id_by_slug('fltteam') and full_name='Flt On An LR'),
       (select id from public.vehicles where account_id=makerkit.get_account_id_by_slug('fltteam') and vehicle_number='TN-01-FLT-0001');

-- the POD, signed by flt_podman, on somebody else's LR. This is the whole of `Flt Signed A POD`'s
-- history: no house_records row points at them, and no transport_legs row either.
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes, uploaded_by)
select makerkit.get_account_id_by_slug('fltteam'),
       (select id from public.house_records where lr_number='FLT/TEST/26/000001'),
       'pod_photo', extensions.uuid_generate_v4(), 3, '\x010203'::bytea, tests.get_supabase_uid('flt_podman');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 0 · THE MODEL · which roles hold the gate, measured rather than inferred from its NAME
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Wave 7 found three permissions whose names implied a boundary their grant lists did not enforce.
-- These six assertions are the check that this lane did not make a fourth.
select is((select count(*)::int from public.role_permissions where permission::text='reference_data.manage'), 4,
  'PERM-01: reference_data.manage - the gate this lane chose - is held by exactly FOUR roles');
select is((select string_agg(role, ' · ' order by role) from public.role_permissions where permission::text='reference_data.manage'),
  'lsp_account_manager · lsp_management · lsp_owner · owner',
  'PERM-02: and they are named rather than counted, because a count of 4 still passes if somebody swaps one for `vendor`');
select is((select count(*)::int from public.role_permissions
            where permission::text='reference_data.manage' and public.trz_outside_party_role(role)), 0,
  'PERM-03: not one of them is a party OUTSIDE the logistics operator - which is the check `settings.manage` would have failed');
select is((select count(*)::int from public.role_permissions
            where role in ('lsp_driver','lsp_airport_staff','lsp_delivery_staff')
              and permission::text='reference_data.manage'), 0,
  'PERM-04: no FIELD role holds it, so a handset cannot rewrite the fleet - the model-level claim every refusal below depends on');
select is((select count(*)::int from public.role_permissions
            where permission::text='settings.manage' and public.trz_outside_party_role(role)), 3,
  'PERM-05: MEASURED ALTERNATIVE - `settings.manage`, the obvious-sounding gate, reaches THREE outside-party roles (vendor, subcontractor and shipper_account_manager) out of the ten that hold it. This is why dom074 invented tenant_settings.manage and why this lane did not reuse either of them.');
select is((select count(*)::int from public.role_permissions
            where permission::text='shipments.manage' and public.trz_outside_party_role(role)), 2,
  'PERM-06: MEASURED ALTERNATIVE - and `shipments.manage` reaches shipper_account_manager and shipper_operations_coordinator');
select ok((select count(*)::int from public.role_permissions
            where role='lsp_operations_manager' and permission::text='reference_data.view') = 1
      and (select count(*)::int from public.role_permissions
            where role='lsp_operations_manager' and permission::text='reference_data.manage') = 0,
  'PERM-07: KNOWN FACT, and a founder decision made visible rather than made quietly - the OPS DESK holds reference_data.view and NOT .manage, so it may pick a driver and not create one. One row in role_permissions changes it; this assertion fails the day somebody adds that row.');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · STRUCTURE · the dom007 template is intact and the gate is ANDed onto it
-- ─────────────────────────────────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='drivers'), 4,
  'ST-01: drivers still has dom007''s FOUR permissive policies - tenant isolation is unchanged');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='vehicles'), 4,
  'ST-02: and vehicles does too');
select is((select string_agg(policyname, ', ' order by policyname) from pg_policies
            where permissive='RESTRICTIVE' and schemaname='public' and tablename='drivers' and policyname not like '%\_outside\_party\_%'),
  'drivers_fleet_delete_gate, drivers_fleet_update_gate, drivers_fleet_write_gate',
  'ST-03: the three RESTRICTIVE write gates on drivers, named. RESTRICTIVE ANDs onto the template rather than replacing it, so isolation and permission are two rules and not one');
select is((select string_agg(policyname, ', ' order by policyname) from pg_policies
            where permissive='RESTRICTIVE' and schemaname='public' and tablename='vehicles' and policyname not like '%\_outside\_party\_%'),
  'vehicles_fleet_delete_gate, vehicles_fleet_update_gate, vehicles_fleet_write_gate',
  'ST-04: and on vehicles');
select is((select count(*)::int from pg_indexes where schemaname='public' and indexname='drivers_account_user_uq'), 1,
  'ST-05: one login is ONE driver record - dom007 indexed (account_id, user_id) but did not constrain it');
select is((select count(*)::int from pg_trigger t join pg_class c on c.oid=t.tgrelid
            where c.relname in ('drivers','vehicles') and t.tgname like 'trz_%no_erase%'), 2,
  'ST-06: and both tables refuse an erasure at the table, not only at the screen');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · FIXTURE SANITY · every surface asserted about below is non-empty FIRST
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- "Reads 0" is true of an empty table. Wave 7's own fix suite shipped three assertions that were
-- true of nothing; these four are what stop the same thing here.
select is((select count(*)::int from public.drivers where account_id=makerkit.get_account_id_by_slug('fltteam')), 4,
  'FIX-01: there ARE four drivers on this account, so the zeroes below are refusals and not emptiness');
select is((select count(*)::int from public.vehicles where account_id=makerkit.get_account_id_by_slug('fltteam')), 2,
  'FIX-02: and two vehicles');
select is((select count(*)::int from public.drivers where account_id=makerkit.get_account_id_by_slug('fltother')), 1,
  'FIX-03: and the OTHER tenant has one of its own, so its isolation is a wall and not an absence');
select is((select count(*)::int from public.house_records where account_id=makerkit.get_account_id_by_slug('fltteam')), 1,
  'FIX-04: and one lorry receipt, which is what makes deletion the wrong verb');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · THE POSITIVE PATH · a management seat runs its own fleet without an engineer
-- ─────────────────────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('flt_mgmt');
select is((select count(*)::int from public.trz_fleet_drivers(makerkit.get_account_id_by_slug('fltteam'))), 4,
  'POS-01: management reads the driver list');
select is((select count(*)::int from public.trz_fleet_vehicles(makerkit.get_account_id_by_slug('fltteam'))), 2,
  'POS-02: and the vehicle list');
select is((select full_name from public.trz_create_driver(makerkit.get_account_id_by_slug('fltteam'), '  Flt New Hire ', ' +91 90000 00105 ')),
  'Flt New Hire', 'POS-03: management adds a driver, and the name is trimmed on the way in');
select is((select vehicle_number from public.trz_create_vehicle(makerkit.get_account_id_by_slug('fltteam'), 'tn-01-flt-0003', 'MCV')),
  'TN-01-FLT-0003',
  'POS-04: and a vehicle, upper-cased because dom007 made (account_id, vehicle_number) unique and two spellings are one lorry');
select is((select phone from public.trz_update_driver(makerkit.get_account_id_by_slug('fltteam'),
            (select id from public.drivers where full_name='Flt New Hire'), null, '+919000000106')),
  '+919000000106', 'POS-05: and edits one');
select throws_like(
  format($q$ select public.trz_create_driver(%L::uuid, '', '+919000000107') $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%needs a name%', 'POS-06: and a driver with no name is refused, because the name is printed on every lorry receipt they carry');
select throws_like(
  format($q$ select public.trz_create_driver(%L::uuid, 'No Number', '  ') $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%needs a phone number%', 'POS-07: as is one with no phone number');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 4 · THE REFUSAL MATRIX · at the FUNCTION, which names the permission
-- ─────────────────────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('flt_driver');
select throws_like(
  format($q$ select public.trz_create_driver(%L::uuid, 'Forged', '+919000000199') $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%reference_data.manage%', 'DRV-01: a DRIVER seat cannot add a driver, and the refusal NAMES the permission it lacks');
select throws_like(
  format($q$ select * from public.trz_set_driver_active(%L::uuid, %L::uuid, false) $q$,
         makerkit.get_account_id_by_slug('fltteam'), (select id from public.drivers where full_name='Flt On An LR')),
  '%reference_data.manage%', 'DRV-02: nor take one out of service - including HIMSELF, which is the act a handset would actually try');
select throws_like(
  format($q$ select * from public.trz_link_driver_login(%L::uuid, %L::uuid, %L::uuid) $q$,
         makerkit.get_account_id_by_slug('fltteam'),
         (select id from public.drivers where full_name='Flt Subcontracted'),
         tests.get_supabase_uid('flt_driver')),
  '%reference_data.manage%', 'DRV-03: nor bind a login to a driver record');
select throws_like(
  format($q$ select public.trz_create_vehicle(%L::uuid, 'TN-01-FORGED') $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%reference_data.manage%', 'DRV-04: nor add a vehicle');
select is((select count(*)::int from public.drivers where account_id=makerkit.get_account_id_by_slug('fltteam')), 5,
  'DRV-05: but a driver still SELECTs public.drivers, every row - the handset shows the lorry it is assigned to and /ops/pickers reads the same table, so the READ side keeps dom007''s template exactly and only the three write verbs are narrowed');
select throws_like(
  format($q$ select count(*) from public.trz_fleet_drivers(%L::uuid) $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%reference_data.view, reference_data.manage%',
  'DRV-06: what a driver may NOT read is the MANAGEMENT list, which joins auth.users emails, the platform role and the counted history - a different surface from the picker, gated on reference_data.view, which no field role holds');

select makerkit.authenticate_as('flt_airport');
select throws_like(
  format($q$ select public.trz_create_driver(%L::uuid, 'Forged', '+919000000198') $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%reference_data.manage%', 'AIR-01: an AIRPORT seat is refused too');
select makerkit.authenticate_as('flt_delivery');
select throws_like(
  format($q$ select public.trz_create_driver(%L::uuid, 'Forged', '+919000000197') $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%reference_data.manage%', 'DEL-01: and a DELIVERY seat');
select makerkit.authenticate_as('flt_accts');
select throws_like(
  format($q$ select public.trz_create_driver(%L::uuid, 'Forged', '+919000000196') $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%reference_data.manage%', 'ACC-01: and the ACCOUNTS seat - invoicing is not fleet administration');
select makerkit.authenticate_as('flt_ops');
select throws_like(
  format($q$ select public.trz_create_driver(%L::uuid, 'Forged', '+919000000195') $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%reference_data.manage%', 'OPS-01: and the OPS DESK, which holds shipments.manage and reference_data.VIEW. This is PERM-07 made concrete: the desk that assigns drivers all day cannot create one.');
select is((select count(*)::int from public.trz_fleet_drivers(makerkit.get_account_id_by_slug('fltteam'))), 5,
  'OPS-02: but it reads the list, because reference_data.view is what the picker needs');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 5 · THE SAME REFUSALS AT RLS · with the function bypassed entirely
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- A route can be added without its check and a definer function can forget its own gate. This is
-- the layer no code path can skip, and these five assertions are the reason the writes in dom094
-- are `security invoker` rather than `security definer`.
select makerkit.authenticate_as('flt_driver');
select throws_ok(
  format($q$ insert into public.drivers (account_id, full_name, phone) values (%L, 'RLS Forged', '+919000000194') $q$,
         makerkit.get_account_id_by_slug('fltteam')),
  '42501', 'new row violates row-level security policy "drivers_fleet_write_gate" for table "drivers"',
  'RLS-01: a driver seat''s direct INSERT is refused by the POLICY, by name. Before dom093 this returned INSERT 0 1.');
select throws_ok(
  format($q$ insert into public.vehicles (account_id, vehicle_number) values (%L, 'TN-01-RLS-9999') $q$,
         makerkit.get_account_id_by_slug('fltteam')),
  '42501', 'new row violates row-level security policy "vehicles_fleet_write_gate" for table "vehicles"',
  'RLS-02: and the same for a vehicle');
-- Written as "do it, then look" rather than as a CTE: a RESTRICTIVE `using` makes the row
-- invisible to the write rather than raising, so the failure mode is SILENCE and the only honest
-- assertion is that nothing moved. That silence is exactly what it was before dom093 - except that
-- then the row DID move.
update public.drivers set full_name='RLS Overwrite' where full_name='Flt Subcontracted';
select is((select count(*)::int from public.drivers where full_name='RLS Overwrite'), 0,
  'RLS-03: a direct UPDATE by a driver seat changes nothing. It does not raise - a restrictive `using` makes the row invisible to the update - so this asserts the row, not an error. Measured before dom093 on the demo tenant: UPDATE 1, `Murugan T` renamed by a handset.');
delete from public.drivers where full_name='Flt Never Worked';
select is((select count(*)::int from public.drivers where full_name='Flt Never Worked'), 1,
  'RLS-04: and a direct DELETE removes nothing - including the one driver with NO history, whom the erasure trigger would have allowed through. The policy refuses before the trigger is ever asked.');
select makerkit.authenticate_as('flt_ops');
select throws_ok(
  format($q$ insert into public.drivers (account_id, full_name, phone) values (%L, 'Ops Forged', '+919000000193') $q$,
         makerkit.get_account_id_by_slug('fltteam')),
  '42501', 'new row violates row-level security policy "drivers_fleet_write_gate" for table "drivers"',
  'RLS-05: the ops desk too. It holds shipments.manage, which is not this gate.');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 6 · CROSS-ACCOUNT ISOLATION · the permission layer ANDs onto it rather than replacing it
-- ─────────────────────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('flt_other');
select is((select count(*)::int from public.drivers), 1,
  'ISO-01: the other tenant''s OWNER sees exactly its OWN one driver - not five, and not zero, which is what an empty table would have said');
select is((select count(*)::int from public.vehicles), 1,
  'ISO-02: and its own one vehicle');
select throws_like(
  format($q$ select count(*) from public.trz_fleet_drivers(%L::uuid) $q$, makerkit.get_account_id_by_slug('fltteam')),
  '%reference_data%',
  'ISO-03: and asking for OUR fleet by account id is refused - it holds `owner` on its own account, which carries reference_data.manage THERE and nothing here');
select throws_ok(
  format($q$ insert into public.drivers (account_id, full_name, phone) values (%L, 'Cross Tenant', '+919000000192') $q$,
         makerkit.get_account_id_by_slug('fltteam')),
  '42501', null,
  'ISO-04: and it cannot write a driver into our account');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 7 · DEACTIVATION, NOT DELETION
-- ─────────────────────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('flt_mgmt');
select throws_like(
  format($q$ delete from public.drivers where id = %L $q$,
         (select id from public.drivers where full_name='Flt On An LR')),
  '%cannot be erased%1 lorry receipt%',
  'ERA-01: a driver on a lorry receipt cannot be erased, and the message is a sentence naming what would be orphaned rather than a foreign-key constraint name');
select is((select h.lorry_receipts from public.trz_driver_history(
            (select id from public.drivers where full_name='Flt Signed A POD')) h), 0,
  'ERA-02: `Flt Signed A POD` is on ZERO lorry receipts...');
select is((select h.transport_legs from public.trz_driver_history(
            (select id from public.drivers where full_name='Flt Signed A POD')) h), 0,
  'ERA-03: ...and zero transport legs, so BOTH foreign keys would have allowed the delete');
select is((select h.documents_signed from public.trz_driver_history(
            (select id from public.drivers where full_name='Flt Signed A POD')) h), 1,
  'ERA-04: ...but they signed one POD, which is recorded against auth.users and carries no foreign key to public.drivers at all');
select throws_like(
  format($q$ delete from public.drivers where id = %L $q$,
         (select id from public.drivers where full_name='Flt Signed A POD')),
  '%signed 1 document%',
  'ERA-05: and the delete is refused anyway. THIS is the case the schema alone did not cover: a driver whose only trace is a signature.');
select lives_ok(
  format($q$ delete from public.drivers where id = %L $q$,
         (select id from public.drivers where full_name='Flt Never Worked')),
  'ERA-06: a driver who has NEVER worked may still be deleted - the rule is about history, not a blanket ban, so a typo is correctable');
select throws_like(
  format($q$ delete from public.vehicles where id = %L $q$,
         (select id from public.vehicles where vehicle_number='TN-01-FLT-0001')),
  '%cannot be erased%1 lorry receipt%',
  'ERA-07: and the same for a vehicle that has carried cargo');

-- the act that replaces it
select is((select d.is_active from public.trz_set_driver_active(makerkit.get_account_id_by_slug('fltteam'),
            (select id from public.drivers where full_name='Flt On An LR'), false) d), false,
  'DCT-01: deactivation succeeds where deletion failed');
select is((select count(*)::int from public.drivers
            where account_id=makerkit.get_account_id_by_slug('fltteam') and is_active), 3,
  'DCT-02: three of the four remaining drivers are still active - the row was retired, not removed');
select is((select count(*)::int from public.drivers
            where account_id=makerkit.get_account_id_by_slug('fltteam')
              and is_active and full_name='Flt On An LR'), 0,
  'DCT-03: and the inactive one is gone from EXACTLY the query /ops/pickers runs (`where account_id=$1 and is_active`), so they stop receiving assignments');
select is((select d.full_name from public.house_records h join public.drivers d on d.id=h.driver_id
            where h.lr_number='FLT/TEST/26/000001'), 'Flt On An LR',
  'DCT-04: while the lorry receipt they already carried still resolves their name - the history stays readable, which is the whole difference from a delete');
select is((select h.total from public.trz_driver_history(
            (select id from public.drivers where full_name='Flt On An LR')) h), 1,
  'DCT-05: and their history is unchanged by the deactivation - still the one lorry receipt that refused the delete a moment ago');
select is((select v.is_active from public.trz_set_vehicle_active(makerkit.get_account_id_by_slug('fltteam'),
            (select id from public.vehicles where vehicle_number='TN-01-FLT-0001'), false) v), false,
  'DCT-06: same for the vehicle');
select is((select d.is_active from public.trz_set_driver_active(makerkit.get_account_id_by_slug('fltteam'),
            (select id from public.drivers where full_name='Flt On An LR'), true) d), true,
  'DCT-07: and it is reversible, which a delete is not');

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 8 · THREE TABLES, ONE HUMAN
-- ─────────────────────────────────────────────────────────────────────────────────────────────
select is((select count(*)::int from public.trz_fleet_candidate_logins(makerkit.get_account_id_by_slug('fltteam'))), 2,
  'IDN-01: exactly two seats on this account have a platform role that projects to the `driver` persona, DERIVED through dom062''s mapping rather than from a list anybody typed');
select throws_like(
  format($q$ select * from public.trz_link_driver_login(%L::uuid, %L::uuid, %L::uuid) $q$,
         makerkit.get_account_id_by_slug('fltteam'),
         (select id from public.drivers where full_name='Flt Subcontracted'),
         tests.get_supabase_uid('flt_accts')),
  '%does not present the `driver` persona%',
  'IDN-02: a seat whose role does not project to `driver` cannot be made the driver of record - the handset and the lorry receipt would disagree about who is driving');
select throws_like(
  format($q$ select * from public.trz_link_driver_login(%L::uuid, %L::uuid, %L::uuid) $q$,
         makerkit.get_account_id_by_slug('fltteam'),
         (select id from public.drivers where full_name='Flt Subcontracted'),
         tests.get_supabase_uid('flt_other')),
  '%holds no seat on this account%',
  'IDN-03: nor can somebody with no membership at all - dom062 calls that a persona that answers to nothing');
select throws_like(
  format($q$ update public.drivers set user_id = %L where full_name = 'Flt Subcontracted' $q$,
         tests.get_supabase_uid('flt_cust')),
  '%OUTSIDE the logistics operator%',
  'IDN-04: and a login holding an outside-party role is refused AT THE TABLE, not only by the function - the same set dom061''s AT-COM-017 guard and dom080''s trz_outside_party_role name');
select throws_ok(
  format($q$ update public.drivers set user_id = %L where full_name = 'Flt Subcontracted' $q$,
         tests.get_supabase_uid('flt_driver')),
  '23505', null,
  'IDN-05: one login is ONE driver record. flt_driver already has `Flt On An LR`; a second is a unique violation rather than a quietly duplicated human.');

-- THE CENSUS, asserted HERE, before the link repairs the thing it is meant to find.
select is((select count(*)::int from public.trz_fleet_identity_drift(makerkit.get_account_id_by_slug('fltteam'))
            where problem='handset identity without a driver record'), 1,
  'CEN-01: the census finds the shape it found on the REAL demo tenant - a seated lsp_driver with an active handset identity and no driver record, who can sign in and can never be assigned a pickup because /ops/pickers reads public.drivers');
select is((select x.who from public.trz_fleet_identity_drift(makerkit.get_account_id_by_slug('fltteam')) x
            where x.problem='handset identity without a driver record'), 'Flt New Hand',
  'CEN-02: and it names the person, from the account-scoped call, without being told which row to look at');

-- the one transaction
select is((select l.persona_created from public.trz_link_driver_login(makerkit.get_account_id_by_slug('fltteam'),
            (select id from public.drivers where full_name='Flt Subcontracted'),
            tests.get_supabase_uid('flt_newhand')) l), false,
  'ONE-01: linking a person who ALREADY has a handset identity updates it rather than creating a second');
select is((select fp.persona::text from public.field_personas fp
            where fp.user_id=tests.get_supabase_uid('flt_newhand')
              and fp.account_id=makerkit.get_account_id_by_slug('fltteam')), 'driver',
  'ONE-02: ...and it is `driver`, written in the SAME statement as drivers.user_id rather than by a second act somebody has to remember');
-- ONE-03 used to select field_personas.phone directly, as this management seat. dom113 withdrew that
-- column (and demo_username, demo_secret_hash) from every direct reader, because the handset number is
-- the sign-in credential; an administrator reads it through the gated trz_fleet_drivers, which is the
-- path the Fleet screen uses. The value asserted is unchanged.
select is((select d.persona_phone from public.trz_fleet_drivers(makerkit.get_account_id_by_slug('fltteam')) d
            where d.user_id=tests.get_supabase_uid('flt_newhand')), '+919000000101',
  'ONE-03: ...carrying the phone number from the DRIVER RECORD, replacing the +919000000105 the handset had. The lorry receipt prints one column and the demo OTP sign-in resolves the other, and dom093''s census found exactly that pair disagreeing on the demo tenant.');
select is((select count(*)::int from public.trz_fleet_identity_drift(makerkit.get_account_id_by_slug('fltteam'))
            where problem='handset identity without a driver record'), 0,
  'ONE-04: and CEN-01 is now false - one transaction turned two disconnected halves into one human');
select is((select d.handset_disabled from public.trz_set_driver_active(makerkit.get_account_id_by_slug('fltteam'),
            (select id from public.drivers where full_name='Flt Subcontracted'), false) d), true,
  'ONE-05: deactivating a LINKED driver retires the handset identity too - a driver whose operational row is retired while their app still signs in is the half-deleted human this lane exists to prevent');
select is((select fp.is_active from public.field_personas fp
            where fp.user_id=tests.get_supabase_uid('flt_newhand')
              and fp.account_id=makerkit.get_account_id_by_slug('fltteam')), false,
  'ONE-06: ...in the field_personas row itself');
select is((select count(*)::int from public.accounts_memberships
            where user_id=tests.get_supabase_uid('flt_newhand')
              and account_id=makerkit.get_account_id_by_slug('fltteam')), 1,
  'ONE-07: and the platform MEMBERSHIP is untouched, because removing somebody from the account is TRZ-ROL''s surface and gated on members.manage there, not on the fleet');
select is((select u.persona_retired from public.trz_unlink_driver_login(makerkit.get_account_id_by_slug('fltteam'),
            (select id from public.drivers where full_name='Flt Subcontracted')) u), false,
  'ONE-08: unlinking an already-retired persona reports it retired nothing, rather than claiming an act it did not perform');
select is((select user_id from public.drivers where full_name='Flt Subcontracted'), null::uuid,
  'ONE-09: ...and the driver record keeps existing without a login, which is the normal state for a subcontracted driver');

-- the phone comparison the census's fourth shape rests on
select is(public.trz_normalise_msisdn('+91-90000-00001'), public.trz_normalise_msisdn('+919000000001'),
  'CEN-03: two spellings of one Indian mobile number compare EQUAL, so the phone census reports real disagreements and not formatting. These are the two shapes actually in the demo seed.');
select isnt(public.trz_normalise_msisdn('+919000000001'), public.trz_normalise_msisdn('+919000000002'),
  'CEN-04: and two different numbers do not, so it has not been made blind in order to be quiet');

select * from finish();
ROLLBACK;
