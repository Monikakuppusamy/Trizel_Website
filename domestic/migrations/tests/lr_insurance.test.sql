-- Migration dom109 · house_records insurance columns, pgTAP
--
-- AT-DECA-015: the "Insurance and special instructions" section of every printed LR used to carry
-- one hard-coded "Not captured" sentence (documentService.ts) regardless of the row. dom109 adds the
-- columns that make it a per-shipment fact instead. This file proves three things: the columns exist
-- with the right types, house_records still has exactly the four account_id-leading policies dom009
-- gave it (no new policy was added, per the migration's own reasoning), and a second account's SELECT
-- of an insured LR returns zero rows — not merely assumed from the table's reputation.
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(15);

select tests.create_supabase_user('lr_ins_a', 'lr_ins_a@test.com');
select tests.create_supabase_user('lr_ins_b', 'lr_ins_b@test.com');
set local role postgres;

-- structural: the four columns, with the right types
select has_column('public', 'house_records', 'insured', 'ST-01: house_records.insured exists');
select col_type_is('public', 'house_records', 'insured', 'boolean', 'ST-02: insured is boolean');
select has_column('public', 'house_records', 'insurer_name', 'ST-03: house_records.insurer_name exists');
select col_type_is('public', 'house_records', 'insurer_name', 'text', 'ST-04: insurer_name is text');
select has_column('public', 'house_records', 'insurance_policy_number', 'ST-05: house_records.insurance_policy_number exists');
select col_type_is('public', 'house_records', 'insurance_policy_number', 'text', 'ST-06: insurance_policy_number is text');
select has_column('public', 'house_records', 'insured_value_paise', 'ST-07: house_records.insured_value_paise exists');
select col_type_is('public', 'house_records', 'insured_value_paise', 'bigint', 'ST-08: insured_value_paise is bigint (money as paise, dom012)');

-- a column add is not a new isolation surface: dom009's four policies, unchanged
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='house_records'), 4,
  'ST-09: house_records still has exactly 4 policies (dom031/dom050 proved a column add needs no new one)');

-- default: an LR created without insurance fields is honestly "not insured", not merely NULL
insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, declared_pieces, gross_weight_declared)
values (tests.get_supabase_uid('lr_ins_a'), 'BLIS/MAA/26/900101', 'PgTap Consignor', 'PgTap Consignee', 3, 120);
select is((select insured from public.house_records where lr_number='BLIS/MAA/26/900101'), false, 'INS-01: insured defaults to false');

-- the owner records real cover on a second LR
select makerkit.authenticate_as('lr_ins_a');
insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, declared_pieces, gross_weight_declared,
  insured, insurer_name, insurance_policy_number, insured_value_paise)
values (tests.get_supabase_uid('lr_ins_a'), 'BLIS/MAA/26/900102', 'PgTap Consignor', 'PgTap Consignee', 3, 120,
  true, 'ICICI Lombard General Insurance', 'ICICI/CGO/2026/771234', 8500000);
select is((select insurer_name from public.house_records where lr_number='BLIS/MAA/26/900102'),
  'ICICI Lombard General Insurance', 'INS-02: insurer_name round-trips for the owner');
select is((select insured_value_paise from public.house_records where lr_number='BLIS/MAA/26/900102'),
  8500000::bigint, 'INS-03: insured_value_paise round-trips as an exact integer, not a float');

-- the nonneg constraint rejects a negative declared value (still authenticated as the owner, so
-- this isolates the CHECK constraint failure from the RLS policy rather than triggering both)
select throws_ok(
  format($q$ insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, insured, insured_value_paise)
      values (%L, 'BAD-INS', 'x', 'y', true, -100) $q$, tests.get_supabase_uid('lr_ins_a')),
  '23514', null, 'INS-04: house_records_insured_value_nonneg rejects a negative insured value');

-- other account: cannot see the insured LR or its cover at all
select makerkit.authenticate_as('lr_ins_b');
select is((select count(*)::int from public.house_records where lr_number='BLIS/MAA/26/900102'), 0,
  'NEG-01: a second account''s SELECT of the insured LR returns zero rows');
select is((select count(*)::int from public.house_records where insurer_name = 'ICICI Lombard General Insurance'), 0,
  'NEG-02: a second account cannot find the cover by any of the new columns either');

select * from finish();
ROLLBACK;
