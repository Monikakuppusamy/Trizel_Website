-- ============================================================================
-- AT-OPS-002 / AT-OPS-003 · operational spine isolation, pgTAP
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(15);

select tests.create_supabase_user('ops_a', 'ops_a@test.com');
select tests.create_supabase_user('ops_b', 'ops_b@test.com');
select tests.create_supabase_user('ops_driver', 'ops_driver@test.com');

set local role postgres;

-- structural: RLS on + exactly 4 policies each
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='bookings'), 4, 'ST-01: bookings has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='master_shipments'), 4, 'ST-02: master_shipments has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='drivers'), 4, 'ST-03: drivers has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='vehicles'), 4, 'ST-04: vehicles has 4 policies');

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('ops_a'), tests.get_supabase_uid('ops_a'), 'Ops Cust', 'OPS-1');

insert into public.bookings (account_id, customer_id, notes)
select tests.get_supabase_uid('ops_a'), id, 'pgTAP booking'
from public.customer_relationships where customer_code='OPS-1';

-- 23 Aug (TRZ-MAS, AT-OPS-011): no mawb_number in this insert; migration 090 refuses one, because
-- assigning a MAWB is what generates the pre-alert and a row created with one has no event
-- explaining it. Two masters now, so RULE-01 below can still test MAWB uniqueness - through the
-- only path that can produce a MAWB at all.
insert into public.master_shipments (account_id, flight_number)
values (tests.get_supabase_uid('ops_a'), 'AI-101'),
       (tests.get_supabase_uid('ops_a'), 'AI-102');
select public.trz_seed_assign_mawb(tests.get_supabase_uid('ops_a'),
  (select id from public.master_shipments where flight_number='AI-101'), '098-11112222');

-- driver WITH a login (user_id set) — the AT-OPS-003 acceptance clause
insert into public.drivers (account_id, full_name, phone, user_id)
values (tests.get_supabase_uid('ops_a'), 'PgTap Driver', '+91-90000-00000', tests.get_supabase_uid('ops_driver'));

insert into public.vehicles (account_id, vehicle_number, vehicle_type)
values (tests.get_supabase_uid('ops_a'), 'TN-09-PG-0001', 'LCV');

-- owner (account member by definition) sees everything
select makerkit.authenticate_as('ops_a');
select is((select count(*)::int from public.bookings), 1,          'POS-01: member sees the booking');
select is((select count(*)::int from public.master_shipments), 2,  'POS-02: member sees the master shipments');
select is((select count(*)::int from public.drivers where user_id is not null), 1,
  'POS-03: a driver row with user_id set is readable by an account-member session');
select is((select count(*)::int from public.vehicles), 1,          'POS-04: member sees the vehicle');

-- the other account sees nothing and cannot write in
select makerkit.authenticate_as('ops_b');
select is((select count(*)::int from public.bookings), 0,          'NEG-01: other account sees zero bookings');
select is((select count(*)::int from public.master_shipments), 0,  'NEG-02: other account sees zero master shipments');
select is((select count(*)::int from public.drivers), 0,           'NEG-03: other account sees zero drivers');
select is((select count(*)::int from public.vehicles), 0,          'NEG-04: other account sees zero vehicles');

-- Since dom139 (TRZ-271) a BEFORE INSERT trigger issues the master's job number as the inserting seat, and a BEFORE
-- trigger runs before the row's own policy is checked. So the FIRST tenant policy a forged master meets is the job
-- number counter's, in the other account: still row level security, still 42501, one table earlier. The message is
-- pinned for the reason it always was (the dom090 guard also raises 42501, with other words).
select throws_ok(
  format($q$ insert into public.master_shipments (account_id, flight_number) values (%L, 'FORGED-1') $q$,
         tests.get_supabase_uid('ops_a')),
  '42501', 'new row violates row-level security policy for table "job_number_counters"',
  'NEG-05: cannot create a master shipment in another account');

-- MAWB uniqueness rule holds per account. Asked through the COMMAND since 23 Aug, because that is
-- the only thing that can put a MAWB on a master shipment at all: the insert this used to make is
-- now refused by migration 090's guard with 42501, which would have made this assertion pass for
-- the wrong reason had it only checked for "an error".
-- As the account OWNER through the APPLICATION path, not as postgres through the seed path: `owner`
-- holds shipments.mawb (migration 061), and this is the call a person actually makes.
select makerkit.authenticate_as('ops_a');
select throws_ok(
  format($q$ select public.assign_mawb(%L, (select id from public.master_shipments where flight_number='AI-102'), '098-11112222', extensions.uuid_generate_v4()) $q$,
         tests.get_supabase_uid('ops_a')),
  '23505', null,
  'RULE-01: the same MAWB on a second master shipment in one account is rejected');
set local role postgres;
select throws_ok(
  format($q$ insert into public.master_shipments (account_id, flight_number, mawb_number) values (%L, 'AI-103', '098-11113333') $q$,
         tests.get_supabase_uid('ops_a')),
  '42501', null,
  'RULE-02: and a master shipment cannot be CREATED carrying a MAWB at all (AT-OPS-011, migration 090) - the statement this file used to make');

select * from finish();
ROLLBACK;
