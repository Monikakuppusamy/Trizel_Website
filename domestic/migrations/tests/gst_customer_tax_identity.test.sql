-- ============================================================================
-- Migrations 070-071 · the customer's GST identity as columns: isolation + the format CHECKs, pgTAP
-- ============================================================================
-- AT-COM-001 (TRZ-GST, wave 7). Two claims, and the second is the one that matters:
--
--   1. `public.customer_tax_identities` is reachable inside one account and unreachable across
--      accounts under the authenticated role, per docs/isolation-convention.md.
--   2. THE FORMAT CHECKS REFUSE BAD INPUT. The point of moving GSTIN and PAN off a JSONB blob is
--      that a JSONB blob accepts anything. Every assertion below names a value that used to be
--      storable and is now refused: fifteen digits, a lower-case GSTIN, a missing 'Z', an entity
--      number of 0, a PAN that contradicts the GSTIN embedding it, a state of supply that
--      disagrees with the GSTIN's own state code, and a 'regular' registration with no GSTIN at all.
--
-- It also exercises `public.promote_customer_gst_identity()` (migration 071) in both directions: a
-- well-formed JSONB identity reaches the columns, and a malformed one raises NAMING THE CUSTOMER
-- instead of arriving as a blank field on a tax invoice.
--
-- FIXTURES run as postgres (service-side setup); ASSERTIONS run as the authenticated users.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(49);

select tests.create_supabase_user('gst_iso_a', 'gst_iso_a@test.com');
select tests.create_supabase_user('gst_iso_b', 'gst_iso_b@test.com');
select tests.create_supabase_user('gst_iso_c', 'gst_iso_c@test.com');
set local role postgres;

-- ── structural: the convention, on the one new table
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='customer_tax_identities'), 4,
  'ST-01: customer_tax_identities has 4 policies (the four-verb template)');
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='customer_tax_identities'),
  'ST-02: RLS is enabled on customer_tax_identities');
select is((select count(distinct privilege_type)::int from information_schema.role_table_grants
            where table_schema='public' and grantee='authenticated' and table_name='customer_tax_identities'
              and privilege_type in ('SELECT','INSERT','UPDATE','DELETE')), 4,
  'ST-03: authenticated holds all four table privileges (RLS filters rows on top of grants, it does not replace them)');
select ok((select bool_and(indexdef like '%(account_id,%') from pg_indexes
            where schemaname='public' and tablename='customer_tax_identities' and indexname <> 'customer_tax_identities_pkey'),
  'ST-04: every customer_tax_identities index is tenant-leading (isolation-convention.md §3)');
select has_column('public','customer_tax_identities','state_of_supply','ST-05: the table carries state_of_supply, the place of supply for this customer');
select ok((select is_generated = 'ALWAYS' from information_schema.columns
            where table_schema='public' and table_name='customer_tax_identities' and column_name='state_code'),
  'ST-06: state_code is GENERATED from state_of_supply, so nobody can put 27 beside Tamil Nadu');

-- ── the statutory state-code function agrees with packages/domain/src/gstStateCodes.ts
select is(public.gst_state_code('Tamil Nadu'), '33', 'FN-01: Tamil Nadu is 33');
select is(public.gst_state_code('karnataka'), '29', 'FN-02: the lookup is case-insensitive');
select is(public.gst_state_code('33'), '33', 'FN-03: an already-valid code passes through');
select is(public.gst_state_code('25'), null, 'FN-04: 25 (Daman and Diu, merged) is not a code that can be issued');
select is(public.gst_state_code('28'), null, 'FN-05: 28 (undivided Andhra Pradesh, bifurcated) is not a code that can be issued');
select is(public.gst_state_code('Wakanda'), null, 'FN-06: an unknown state name yields null, never a guess');
select is(public.gst_state_code(null), null, 'FN-07: null in, null out');

-- ── fixtures: account A's customer (personal account: account id = user id)
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('gst_iso_a'), tests.get_supabase_uid('gst_iso_a'), 'PgTap GST Customer', 'PGT-GST');

insert into public.customer_tax_identities (account_id, customer_id, legal_name, gstin, pan, billing_address, billing_city, billing_pin, state_of_supply)
select tests.get_supabase_uid('gst_iso_a'), id, 'PgTap GST Customer Private Limited',
       '33AAACP1234P1ZL', 'AAACP1234P', '12 Anna Salai, Chennai', 'Chennai', '600002', 'Tamil Nadu'
from public.customer_relationships where customer_code='PGT-GST' and lsp_account_id=tests.get_supabase_uid('gst_iso_a');

select is((select state_code from public.customer_tax_identities where gstin='33AAACP1234P1ZL'), '33',
  'POS-00: the generated state_code is 33, derived and not typed');

-- ── the format CHECKs. Each of these is a value the JSONB blob accepted without complaint.
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, billing_address, state_of_supply)
             select %L, id, '333456789012345', 'x', 'Tamil Nadu' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-01: fifteen DIGITS is not a GSTIN (the old JSONB took it)');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, billing_address, state_of_supply)
             select %L, id, '33aaacp1234p1zl', 'x', 'Tamil Nadu' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-02: a lower-case GSTIN is refused');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             select %L, id, '33AAACP1234P1XL', 'AAACP1234P', 'x', 'Tamil Nadu' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-03: position 14 is the literal Z; an X there is refused');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             select %L, id, '33AAACP1234P0ZL', 'AAACP1234P', 'x', 'Tamil Nadu' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-04: the entity number is 1-9 or A-Z; 0 is not a registration');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             select %L, id, '33AAACP1234P1Z', 'AAACP1234P', 'x', 'Tamil Nadu' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-05: fourteen characters is refused');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             select %L, id, '33AAACP1234P1ZLL', 'AAACP1234P', 'x', 'Tamil Nadu' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-06: sixteen characters is refused');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, pan, billing_address, state_of_supply, registration_type)
             select %L, id, 'AAACP1234', 'x', 'Tamil Nadu', 'unregistered' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-07: a nine-character PAN is refused');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, pan, billing_address, state_of_supply, registration_type)
             select %L, id, 'AAAC11234P', 'x', 'Tamil Nadu', 'unregistered' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-08: a PAN with a digit in the letter block is refused');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             select %L, id, '33AAACP1234P1ZL', 'AAACX9999X', 'x', 'Tamil Nadu' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-09: a PAN that is not the one the GSTIN embeds is refused (the error no format check catches)');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             select %L, id, '33AAACP1234P1ZL', 'AAACP1234P', 'x', 'Karnataka' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-10: a Tamil Nadu GSTIN with Karnataka as the state of supply is refused (IGST Act s.12(8)(a))');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, billing_address, state_of_supply, registration_type)
             select %L, id, 'x', 'Wakanda', 'unregistered' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-11: a state of supply with no GST state code is refused: the invoice could not carry a place of supply');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply, billing_pin)
             select %L, id, '33AAACP1234P1ZL', 'AAACP1234P', 'x', 'Tamil Nadu', '060002' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-12: a PIN starting with 0 is refused');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, billing_address, state_of_supply, registration_type)
             select %L, id, '   ', 'Tamil Nadu', 'unregistered' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-13: a blank billing address is refused (a tax invoice needs somewhere to bill)');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, billing_address, state_of_supply, registration_type)
             select %L, id, 'x', 'Tamil Nadu', 'regular' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-14: a REGULAR registration with no GSTIN is a contradiction and is refused');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, billing_address, state_of_supply, registration_type, invoice_format)
             select %L, id, 'x', 'Tamil Nadu', 'unregistered', 'quarterly' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23514', null, 'CHK-15: an invoice_format outside individual|consolidated is refused');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             select %L, id, '33AAACP1234P2ZL', 'AAACP1234P', 'x', 'Tamil Nadu' from public.customer_relationships where customer_code='PGT-GST' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '23505', null, 'CHK-16: one tax identity per customer, not two');

-- an UNREGISTERED customer legitimately has no GSTIN: the table allows it, the generator refuses to
-- issue a tax invoice to it (packages/domain/tests/gstIdentity.integration.test.ts).
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('gst_iso_a'), tests.get_supabase_uid('gst_iso_c'), 'PgTap Unregistered', 'PGT-UNREG');
select lives_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, billing_address, state_of_supply, registration_type)
             select %L, id, '9 Mount Road, Chennai', 'Tamil Nadu', 'unregistered' from public.customer_relationships where customer_code='PGT-UNREG' $q$,
         tests.get_supabase_uid('gst_iso_a')),
  'POS-01: an UNREGISTERED customer with no GSTIN is storable; refusing the INVOICE is the generator''s job');

-- ── migration 071 · the promotion, both ways
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code, customer_data)
values (tests.get_supabase_uid('gst_iso_b'), tests.get_supabase_uid('gst_iso_b'), 'PgTap Promoted Ltd', 'PGT-PROM',
        jsonb_build_object('gstin','29AAACQ5678Q1ZB','pan','AAACQ5678Q','billing_address','5 MG Road, Bengaluru',
                           'city','Bengaluru','pin','560001','state','Karnataka',
                           'invoice_format','consolidated','finance_contact_email','ap@pgtap-promoted.example'));
select is((select promoted from public.promote_customer_gst_identity(tests.get_supabase_uid('gst_iso_b'))), 1,
  'PRM-01: promote_customer_gst_identity moves one JSONB identity onto the columns');
select is((select gstin from public.customer_tax_identities where account_id=tests.get_supabase_uid('gst_iso_b')), '29AAACQ5678Q1ZB',
  'PRM-02: the GSTIN the seed wrote into customer_data is now on the column');
select is((select state_code from public.customer_tax_identities where account_id=tests.get_supabase_uid('gst_iso_b')), '29',
  'PRM-03: the state code is derived from the promoted state of supply');
select is((select invoice_format from public.customer_tax_identities where account_id=tests.get_supabase_uid('gst_iso_b')), 'consolidated',
  'PRM-04: invoice_format is carried across rather than stranded');
select is((select email from public.customer_contacts where account_id=tests.get_supabase_uid('gst_iso_b') and kind='finance'), 'ap@pgtap-promoted.example',
  'PRM-05: finance_contact_email lands in customer_contacts (dom020), not in a second contacts table');
select is((select promoted from public.promote_customer_gst_identity(tests.get_supabase_uid('gst_iso_b'))), 1,
  'PRM-06: promotion is idempotent — running it twice is an upsert, not a duplicate');
select is((select count(*)::int from public.customer_contacts where account_id=tests.get_supabase_uid('gst_iso_b') and kind='finance'), 1,
  'PRM-07: and the second run does not add a second finance contact');

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code, customer_data)
values (tests.get_supabase_uid('gst_iso_c'), tests.get_supabase_uid('gst_iso_c'), 'PgTap Malformed Ltd', 'PGT-BAD',
        jsonb_build_object('gstin','NOTAGSTIN123456','pan','AAACR9999R','billing_address','x','state','Tamil Nadu'));
select throws_ok(
  format($q$ select public.promote_customer_gst_identity(%L) $q$, tests.get_supabase_uid('gst_iso_c')),
  'P0001', null, 'PRM-08: a malformed GSTIN in customer_data raises during promotion, naming the customer, instead of reaching an invoice');

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('gst_iso_b'), tests.get_supabase_uid('gst_iso_a'), 'PgTap No Identity', 'PGT-NONE');
select is((select skipped from public.promote_customer_gst_identity(tests.get_supabase_uid('gst_iso_b'))), 1,
  'PRM-09: a customer with no GST identity on file is SKIPPED and counted, never given an invented one');

-- ── the owner of account A sees its own identities
select makerkit.authenticate_as('gst_iso_a');
select is((select count(*)::int from public.customer_tax_identities), 2, 'POS-02: account A sees its two tax identities');
select is((select gstin from public.customer_tax_identities
                where gstin is not null and account_id = tests.get_supabase_uid('gst_iso_a')),
             '33AAACP1234P1ZL', 'POS-03: and reads its own GSTIN');
select lives_ok(
  $q$ update public.customer_tax_identities set billing_city = 'Coimbatore' where gstin = '33AAACP1234P1ZL' $q$,
  'POS-04: account A can update its own tax identity');
select is((select billing_city from public.customer_tax_identities
            where gstin = '33AAACP1234P1ZL' and account_id = tests.get_supabase_uid('gst_iso_a')),
          'Coimbatore', 'POS-05: and the update actually landed - a denying policy matches zero rows, it does not raise');

-- ── the other account sees NOTHING of it, and cannot write into it
select makerkit.authenticate_as('gst_iso_b');
select is((select count(*)::int from public.customer_tax_identities where account_id = tests.get_supabase_uid('gst_iso_a')), 0,
  'NEG-01: another account sees zero of account A''s tax identities');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             values (%L, (select id from public.customer_relationships where customer_code='PGT-GST'), '33AAACZ0001Z1ZZ', 'AAACZ0001Z', 'forged', 'Tamil Nadu') $q$,
         tests.get_supabase_uid('gst_iso_a')),
  '42501', 'new row violates row-level security policy for table "customer_tax_identities"',
  'NEG-02: cannot create a tax identity in another account');
select is((select count(*)::int from public.customer_tax_identities where account_id = tests.get_supabase_uid('gst_iso_a')), 0,
  'NEG-03: and the refused insert left nothing behind');
select is((select count(*)::int from public.customer_tax_identities), 1, 'NEG-04: account B sees only its own one identity');
set local role postgres;
select is((select count(*)::int from public.customer_tax_identities where account_id = tests.get_supabase_uid('gst_iso_a')), 2,
  'NEG-05: as postgres, account A''s two rows are still there — B was filtered by RLS, not shown an empty table');

select * from finish();
ROLLBACK;
