-- ============================================================================
-- Migrations 015-016 · the rate catalogue: isolation + the business-rule constraints, pgTAP
-- ============================================================================
-- customer_rate_cards, customer_rate_lines, vendor_rates, partner_vendors and
-- domestic_rate_weight_brackets: reachable within one account, unreachable across accounts
-- under the authenticated role; the basis-shape CHECK refuses a rate line that does not match
-- its own basis; a weight bracket must have exactly one parent; an exact duplicate rate line is
-- refused at the source rather than left for the resolver to call ambiguous; and "an override
-- must be logged" (docs/01 §9 step 6) holds at the storage layer on both line tables.
-- FIXTURES run as postgres (service-side setup); ASSERTIONS run as the authenticated users.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(46);

select tests.create_supabase_user('com_iso_a', 'com_iso_a@test.com');
select tests.create_supabase_user('com_iso_b', 'com_iso_b@test.com');
set local role postgres;

-- ── structural: the four-verb template on every new table
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='partner_vendors'), 4, 'ST-01: partner_vendors has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='customer_rate_cards'), 4, 'ST-02: customer_rate_cards has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='customer_rate_lines'), 4, 'ST-03: customer_rate_lines has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='vendor_rates'), 4, 'ST-04: vendor_rates has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='domestic_rate_weight_brackets'), 4, 'ST-05: domestic_rate_weight_brackets has 4 policies');
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'
  and c.relname in ('partner_vendors','customer_rate_cards','customer_rate_lines','vendor_rates','domestic_rate_weight_brackets')),
  'ST-06: RLS is enabled on all 5 rate-catalogue tables');
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema='public' and grantee='authenticated' and privilege_type='SELECT'
              and table_name in ('partner_vendors','customer_rate_cards','customer_rate_lines','vendor_rates','domestic_rate_weight_brackets')), 5,
  'ST-07: authenticated holds SELECT on all 5 (RLS filters rows on top of grants, it does not replace them)');
select ok((select bool_and(indexdef like '%account_id%') from pg_indexes
            where schemaname='public' and indexname in
              ('partner_vendors_account_category_idx','customer_rate_cards_account_customer_idx',
               'customer_rate_lines_account_card_idx','vendor_rates_account_cost_code_idx',
               'domestic_rate_weight_brackets_account_sell_idx','domestic_rate_weight_brackets_account_buy_idx')),
  'ST-08: every rate-catalogue index is tenant-leading (isolation-convention.md §3)');
select is((select count(*)::int from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='domestic_rate_basis'), 5,
  'ST-09: domestic_rate_basis carries the four docs/01 §9 units plus slab');

-- ── fixtures for account A (personal account: account id = user id)
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('com_iso_a'), tests.get_supabase_uid('com_iso_a'), 'PgTap Com Cust', 'PGT-COM');

insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode)
select tests.get_supabase_uid('com_iso_a'), id, 'PGT-CARD', 'PgTap card', 'air_a2a'
from public.customer_relationships where customer_code='PGT-COM' and lsp_account_id=tests.get_supabase_uid('com_iso_a');

insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, minimum_charge_paise)
select tests.get_supabase_uid('com_iso_a'), id, 'FREIGHT', 'per_kg', 8500, 200000 from public.customer_rate_cards where card_code='PGT-CARD' and account_id=tests.get_supabase_uid('com_iso_a');
insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, origin_location_id, destination_location_id, rate_basis)
select tests.get_supabase_uid('com_iso_a'), c.id, 'FREIGHT',
       (select id from public.locations where location_code='MAA'), (select id from public.locations where location_code='DEL'), 'slab'
from public.customer_rate_cards c where c.card_code='PGT-CARD' and c.account_id=tests.get_supabase_uid('com_iso_a');
insert into public.domestic_rate_weight_brackets (account_id, customer_rate_line_id, bracket_name, weight_from_kg, weight_to_kg, rate_paise)
select tests.get_supabase_uid('com_iso_a'), id, '+45', 45, null, 7200 from public.customer_rate_lines where rate_basis='slab' and account_id=tests.get_supabase_uid('com_iso_a');

insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
values (tests.get_supabase_uid('com_iso_a'), 'PGTAIR', 'PgTap Airline', 'airline');
insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
select tests.get_supabase_uid('com_iso_a'), id, 'AIR_FREIGHT', 'per_kg', 4600 from public.partner_vendors where vendor_code='PGTAIR' and account_id=tests.get_supabase_uid('com_iso_a');

-- ── the business-rule constraints (as postgres, so the failure is the CHECK and not RLS)
select throws_ok(
  format($q$ insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis)
             select %L, id, 'PICKUP', 'per_kg' from public.customer_rate_cards where card_code='PGT-CARD' and account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-01: a per_kg line with no rate is refused (customer_rate_lines_basis_shape)');
select throws_ok(
  format($q$ insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise)
             select %L, id, 'PICKUP', 'slab', 5000 from public.customer_rate_cards where card_code='PGT-CARD' and account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-02: a slab line carrying its own rate is refused: the brackets hold the rate');
select throws_ok(
  format($q$ insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, percent_bp)
             select %L, id, 'OTHER', 'percentage', 1500 from public.customer_rate_cards where card_code='PGT-CARD' and account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-03: a percentage line must say what it is a percentage OF');
select throws_ok(
  format($q$ insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, percent_bp, percent_of_charge_code)
             select %L, id, 'OTHER', 'percentage', 200000, 'FREIGHT' from public.customer_rate_cards where card_code='PGT-CARD' and account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-04: a percentage above 1000% is refused (customer_rate_lines_percent_range)');
select throws_ok(
  format($q$ insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise)
             select %L, id, 'freight', 'per_kg', 100 from public.customer_rate_cards where card_code='PGT-CARD' and account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-05: a lower-case charge code is refused (it would never match charge_tax_attributes)');
select throws_ok(
  format($q$ insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, minimum_charge_paise)
             select %L, id, 'FREIGHT', 'per_kg', 9900, 1 from public.customer_rate_cards where card_code='PGT-CARD' and account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23505', null, 'RULE-06: an EXACT duplicate rate line (same card, code, lane, start date) is refused at the source, not left to the resolver');
select throws_ok(
  format($q$ insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode, effective_from, effective_to)
             select %L, id, 'PGT-BADWIN', 'x', 'air_a2a', current_date, current_date - 1 from public.customer_relationships where customer_code='PGT-COM' and lsp_account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-07: a card whose validity ends before it starts is refused');
select throws_ok(
  format($q$ insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode, currency)
             select %L, id, 'PGT-USD', 'x', 'air_a2a', 'USD' from public.customer_relationships where customer_code='PGT-COM' and lsp_account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-08: Phase 1A is domestic: a non-INR card is refused');
-- 22P02, not 23514, since migration 078 (AT-COM-004): the category is now the enum
-- `public.vendor_category` carrying exactly the six OQ-043 categories (dom187), so an unknown value
-- fails as a TYPE error at the boundary rather than as a CHECK violation on a text column. The
-- fifth value this line used to allow, `other`, no longer exists; ven_vendor_categories.test.sql
-- asserts its refusal by name.
select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category) values (%L, 'PGTX', 'x', 'freight_forwarder') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '22P02', null, 'RULE-09: a vendor category outside the OQ-043 six is refused by the enum type itself');
select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category) values (%L, 'lower', 'x', 'airline') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-10: a lower-case vendor code is refused');
select throws_ok(
  format($q$ insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
             select %L, id, 'MYSTERY_COST', 'per_kg', 100 from public.partner_vendors where vendor_code='PGTAIR' and account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-11: a vendor rate may only produce a cost code lr_cost_lines already accepts');
select throws_ok(
  format($q$ insert into public.domestic_rate_weight_brackets (account_id, customer_rate_line_id, vendor_rate_id, weight_from_kg, rate_paise)
             select %L, (select id from public.customer_rate_lines where rate_basis='slab' and account_id=tests.get_supabase_uid('com_iso_a')), (select id from public.vendor_rates where account_id=tests.get_supabase_uid('com_iso_a') limit 1), 0, 100 $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-12: a weight bracket with TWO parents is refused (domestic_rate_weight_brackets_one_parent)');
select throws_ok(
  format($q$ insert into public.domestic_rate_weight_brackets (account_id, weight_from_kg, rate_paise) values (%L, 0, 100) $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-13: a weight bracket with NO parent is refused');
select throws_ok(
  format($q$ insert into public.domestic_rate_weight_brackets (account_id, customer_rate_line_id, weight_from_kg, weight_to_kg, rate_paise)
             select %L, (select id from public.customer_rate_lines where rate_basis='slab' and account_id=tests.get_supabase_uid('com_iso_a')), 100, 45, 100 $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'RULE-14: a weight bracket whose upper bound is below its lower bound is refused');

-- ── docs/01 §9 step 6 as a storage rule, on both line tables (migration 016)
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, status, origin_state, destination_state, chargeable_weight)
select tests.get_supabase_uid('com_iso_a'), 'BLIS/MAA/26/920001', id, 'PgTap Consignor', 'PgTap Consignee', 'draft', 'Tamil Nadu', 'Delhi', 100
from public.customer_relationships where customer_code='PGT-COM' and lsp_account_id=tests.get_supabase_uid('com_iso_a');
insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
select tests.get_supabase_uid('com_iso_a'), id, 1, 'FREIGHT', 'Air freight', '996531', 100, 'KG', 8500, 850000, true, 'rate_line:pgtap'
from public.house_records where lr_number='BLIS/MAA/26/920001' and account_id=tests.get_supabase_uid('com_iso_a');

select throws_ok(
  $q$ update public.lr_charge_lines set amount_paise = 1 where rate_source = 'rate_line:pgtap' $q$,
  '23514', null, 'OVR-01: changing a charge line''s amount without an override_reason is refused by the database');
select lives_ok(
  $q$ update public.lr_charge_lines set amount_paise = 1, override_reason = 'agreed with the customer' where rate_source = 'rate_line:pgtap' $q$,
  'OVR-02: the same change WITH a logged reason is accepted');
select throws_ok(
  format($q$ insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise)
             select %L, id, 1, 'AIR_FREIGHT', 'x', 100, 'KG', 4600, 1 from public.house_records where lr_number='BLIS/MAA/26/920001' and account_id=tests.get_supabase_uid('com_iso_a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '23514', null, 'OVR-03: the same rule holds on the buy side (lr_cost_lines_override_logged)');
select has_column('public', 'lr_cost_lines', 'is_auto_rated', 'OVR-04: lr_cost_lines carries is_auto_rated (migration 016)');
select has_column('public', 'lr_cost_lines', 'rate_source', 'OVR-05: lr_cost_lines carries rate_source');
select has_column('public', 'lr_cost_lines', 'vendor_id', 'OVR-06: lr_cost_lines carries the vendor it was bought from');

-- ── the owner of account A sees its own catalogue
select makerkit.authenticate_as('com_iso_a');
select is((select count(*)::int from public.customer_rate_cards), 1, 'POS-01: owner sees its rate card');
select is((select count(*)::int from public.customer_rate_lines), 2, 'POS-02: owner sees its two rate lines');
select is((select count(*)::int from public.domestic_rate_weight_brackets), 1, 'POS-03: owner sees its weight bracket');
select is((select count(*)::int from public.partner_vendors), 1, 'POS-04: owner sees its partner vendor');
select is((select count(*)::int from public.vendor_rates), 1, 'POS-05: owner sees its vendor rate');
select is((select count(*)::int from public.lr_cost_lines), 0, 'POS-06: no cost line was created by the refused insert above');

-- ── the other account sees NOTHING of it, and cannot write into it
select makerkit.authenticate_as('com_iso_b');
select is((select count(*)::int from public.customer_rate_cards), 0, 'NEG-01: another account sees zero rate cards');
select is((select count(*)::int from public.customer_rate_lines), 0, 'NEG-02: another account sees zero rate lines');
select is((select count(*)::int from public.domestic_rate_weight_brackets), 0, 'NEG-03: another account sees zero weight brackets');
select is((select count(*)::int from public.partner_vendors), 0, 'NEG-04: another account sees zero partner vendors (the buy side is internal, CONF-07)');
select is((select count(*)::int from public.vendor_rates), 0, 'NEG-05: another account sees zero vendor rates');
select throws_ok(
  format($q$ insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode)
             values (%L, (select id from public.customer_relationships where customer_code='PGT-COM' and lsp_account_id=tests.get_supabase_uid('com_iso_a')), 'FORGED', 'x', 'air_a2a') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '42501', 'new row violates row-level security policy for table "customer_rate_cards"',
  'NEG-06: cannot create a rate card in another account');
select throws_ok(
  format($q$ insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise)
             values (%L, (select id from public.customer_rate_cards limit 1), 'FREIGHT', 'per_kg', 1) $q$,
         tests.get_supabase_uid('com_iso_a')),
  '42501', 'new row violates row-level security policy for table "customer_rate_lines"',
  'NEG-07: cannot add a rate line into another account''s card');
select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category) values (%L, 'FORGED', 'x', 'airline') $q$,
         tests.get_supabase_uid('com_iso_a')),
  '42501', 'new row violates row-level security policy for table "partner_vendors"',
  'NEG-08: cannot add a vendor to another account''s partner network');
select throws_ok(
  format($q$ insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
             values (%L, (select id from public.partner_vendors limit 1), 'AIR_FREIGHT', 'per_kg', 1) $q$,
         tests.get_supabase_uid('com_iso_a')),
  '42501', 'new row violates row-level security policy for table "vendor_rates"',
  'NEG-09: cannot add a buy rate into another account''s partner network');
select is((select count(*)::int from public.lr_charge_lines), 0, 'NEG-10: another account sees zero charge lines');
select is((select count(*)::int from public.house_records), 0, 'NEG-11: another account sees zero house records');

select * from finish();
ROLLBACK;
