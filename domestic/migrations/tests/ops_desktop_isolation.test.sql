-- Migrations 030 + 031 + 032 · booking payload, house_records ops columns, LR numbering (ASM-10) · pgTAP
-- TRZ-WEB-OPS lane. Structural (policies, columns), business rules (status vocabulary, paired refs),
-- the numbering counter as an authenticated session, and tenant isolation of both new tables.
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(29);   -- 23 Aug: two assertions were added without bumping this; pgTAP said so and nothing read it

select tests.create_supabase_user('ops_web_a', 'ops_web_a@test.com');
select tests.create_supabase_user('ops_web_b', 'ops_web_b@test.com');
set local role postgres;

-- structural ────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='booking_customer_refs'), 4,
  'ST-01: booking_customer_refs has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='lr_number_sequences'), 4,
  'ST-02: lr_number_sequences has 4 policies');
select has_column('public', 'bookings', 'pickup_date', 'ST-03: bookings.pickup_date exists (030)');
select has_column('public', 'bookings', 'po_number',   'ST-04: bookings.po_number exists (030)');
select is((select udt_name from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='mode'),
  'transport_mode', 'ST-05: bookings.mode is the same transport_mode enum as house_records.mode');
select has_column('public', 'house_records', 'lr_date',     'ST-06: house_records.lr_date exists (031)');
select has_column('public', 'house_records', 'pickup_date', 'ST-07: house_records.pickup_date exists (031)');
select has_column('public', 'house_records', 'closed_at',   'ST-08: house_records.closed_at exists (031)');
select col_type_is('public', 'house_records', 'lr_date', 'date', 'ST-09: lr_date is a calendar date, not an instant');

-- fixtures for account A (superuser): a customer and a booking with the 030 payload
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('ops_web_a'), tests.get_supabase_uid('ops_web_a'), 'Ops Web Cust', 'OPSW-1');
insert into public.bookings (account_id, customer_id, consignor_name, consignee_name, pieces, declared_weight_kg, pickup_date, po_number)
select tests.get_supabase_uid('ops_web_a'), id, 'PgTap Consignor', 'PgTap Consignee', 3, 120, current_date + 1, 'PGTAP-PO-1'
from public.customer_relationships where customer_code = 'OPSW-1';
create temp table pgtap_booking as select id from public.bookings where po_number = 'PGTAP-PO-1';
grant select on pgtap_booking to public;   -- so NEG-04 reaches RLS, not a temp-table permission error

-- business rules ────────────────────────────────────────────────────────────
select is((select status from public.bookings where po_number='PGTAP-PO-1'), 'requested',
  'RULE-01: a new booking starts as requested (030 default)');
select throws_ok($q$ update public.bookings set status='received' where po_number='PGTAP-PO-1' $q$, '23514', null,
  'RULE-02: the 006 vocabulary (received) is no longer a legal status');
select throws_ok($q$ update public.bookings set status='converted' where po_number='PGTAP-PO-1' $q$, '23514', null,
  'RULE-03: converted requires converted_at');
select throws_ok($q$ update public.bookings set status='declined' where po_number='PGTAP-PO-1' $q$, '23514', null,
  'RULE-04: declined requires a decline_reason');
select throws_ok($q$ insert into public.booking_customer_refs (account_id, booking_id, part_numbers, quantities)
  select account_id, id, array['P1','P2'], array[1] from public.bookings where po_number='PGTAP-PO-1' $q$, '23514', null,
  'RULE-05: part numbers and quantities must pair up');
select lives_ok($q$ insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
  select account_id, id, 'INV-1', '881234567890', array['P1','P2'], array[10,20] from public.bookings where po_number='PGTAP-PO-1' $q$,
  'RULE-06: a paired reference row (invoice, E-Way Bill, parts + quantities) is accepted');

-- numbering (ASM-10) ───────────────────────────────────────────────────────
select is(public.format_lr_number('BLIS/{branch}/{yy}/{seq6}', 'MAA', '26', 7), 'BLIS/MAA/26/000007',
  'NUM-01: the formatter pads {seq6} and substitutes {branch} and {yy}');

select makerkit.authenticate_as('ops_web_a');
select is(public.next_lr_number(tests.get_supabase_uid('ops_web_a'), 'MAA', 'BLIS/{branch}/{yy}/{seq6}', '26'), 'BLIS/MAA/26/000001',
  'NUM-02: first number on a fresh (account, branch, year) counter, as the authenticated owner');
select is(public.next_lr_number(tests.get_supabase_uid('ops_web_a'), 'MAA', 'BLIS/{branch}/{yy}/{seq6}', '26'), 'BLIS/MAA/26/000002',
  'NUM-03: the counter increments');
select is(public.next_lr_number(tests.get_supabase_uid('ops_web_a'), 'del', 'BLIS/{branch}/{yy}/{seq6}', '26'), 'BLIS/DEL/26/000001',
  'NUM-04: another branch has its own counter; the branch code is upper-cased');
insert into public.house_records (account_id, lr_number, consignor_name, consignee_name)
values (tests.get_supabase_uid('ops_web_a'), 'BLIS/MAA/26/000003', 'x', 'y');
select is(public.next_lr_number(tests.get_supabase_uid('ops_web_a'), 'MAA', 'BLIS/{branch}/{yy}/{seq6}', '26'), 'BLIS/MAA/26/000004',
  'NUM-05: a number already on an LR is skipped, never re-issued');
select throws_ok($q$ select public.next_lr_number(tests.get_supabase_uid('ops_web_a'), ' ', 'BLIS/{branch}/{yy}/{seq6}', '26') $q$, 'P0001', null,
  'NUM-06: no branch, no number (the origin airport is required)');
select throws_ok($q$ select public.next_lr_number(tests.get_supabase_uid('ops_web_a'), 'MAA', 'BLIS/{branch}/{yy}', '26') $q$, 'P0001', null,
  'NUM-07: a configured format without a {seq} placeholder is refused');
select is((select count(*)::int from public.booking_customer_refs), 1, 'POS-01: the owner sees its booking references');

-- the other account ────────────────────────────────────────────────────────
select makerkit.authenticate_as('ops_web_b');
select is(public.next_lr_number(tests.get_supabase_uid('ops_web_b'), 'MAA', 'BLIS/{branch}/{yy}/{seq6}', '26'), 'BLIS/MAA/26/000001',
  'NUM-08: counters are per account: B starts at 000001 while A is at 000004');
select throws_ok(
  format($q$ select public.next_lr_number(%L, 'MAA', 'BLIS/{branch}/{yy}/{seq6}', '26') $q$, tests.get_supabase_uid('ops_web_a')),
  '42501', null,
  'NUM-09: B cannot advance A''s counter (RLS on lr_number_sequences)');
select is((select count(*)::int from public.booking_customer_refs), 0, 'NEG-01: other account sees zero booking references');
select is((select count(*)::int from public.lr_number_sequences), 1, 'NEG-02: other account sees only its own counter row');
select is((select count(*)::int from public.bookings), 0, 'NEG-03: other account sees zero bookings');
select throws_ok(
  format($q$ insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number)
             values (%L, (select id from pgtap_booking), 'FORGED') $q$, tests.get_supabase_uid('ops_web_a')),
  '42501', 'new row violates row-level security policy for table "booking_customer_refs"',
  'NEG-04: cannot attach references to another account''s booking');

select * from finish();
ROLLBACK;
