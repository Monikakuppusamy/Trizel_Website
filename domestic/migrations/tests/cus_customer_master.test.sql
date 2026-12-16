-- ============================================================================
-- Migrations 085-088 · the customer master: the write gate, the read gate, and no hard delete
-- ============================================================================
-- AT-COM-002 / AT-COM-003 (TRZ-CUS, wave 8). Four claims, and none of them may be taken on trust:
--
--   1. THE WRITE GATE IS `customers.manage` AND NOTHING WIDER. Before dom085 the effective rule on
--      `customer_relationships` was the UNION of two migrations' permissive policies:
--      `settings.manage` (ten roles, including member, vendor and subcontractor) OR an account_role
--      literally named owner/admin/member. Measured on a built database, `lsp_operations_manager`
--      could create and rename customers while holding no customers.* permission at all.
--
--   2. A CUSTOMER IS NEVER ERASED. `customer_relationships_lsp_delete` (20250720000004) let an
--      owner/admin seat delete a dependency-free customer, and six of the twelve foreign keys into
--      the table are ON DELETE CASCADE, so the GSTIN wave 7 put behind eleven CHECK constraints
--      went with it. Both halves are asserted: the policy refuses, and the trigger refuses the
--      paths a policy does not reach — while the referential cascade from a deleted ACCOUNT still
--      works, which is the one delete that must not break.
--
--   3. EVERY REFUSAL HAS A SENTENCE. dom086's translation table is asserted EXHAUSTIVE against
--      pg_constraint and pg_indexes rather than against a list typed here, so a constraint added by
--      a later wave fails this file until somebody writes what to tell the operator. A table with
--      most of the constraints in it is worse than none: the missing one reaches a screen that
--      otherwise looks finished.
--
--   4. CROSS-ACCOUNT ISOLATION STILL HOLDS. Adding restrictive policies to a platform table can
--      only narrow, but "can only" is the reasoning that put a five-value CHECK and an enum on one
--      column, so it is re-verified rather than assumed.
--
-- SEATS, NOT PERSONAL ACCOUNTS. `public.trz_may_see(account, perms)` is true when
-- `account = auth.uid()`, which is the personal-account case. Every fixture below is therefore a
-- TEAM account with real `accounts_memberships` rows: on a personal account every permission
-- assertion in this file would pass for the wrong reason.
--
-- `makerkit.authenticate_as`, never `tests.authenticate_as`: the latter leaves `auth.uid()` null,
-- `trz_may_see` returns NULL rather than false, and every "reads 0" assertion passes for the wrong
-- reason (nerv/SESSIONS.md wave-8 brief; wave 7 lost an hour to it).
--
-- EVERY "reads 0" HAS A CONTROL. A count of zero is true of an empty table, so each one is paired
-- with a service-side count proving there was something to fail to read.
--
-- FIXTURES run as postgres (service-side setup); ASSERTIONS run as the authenticated seats.
-- Every assertion here was proved able to FAIL before it was trusted (rule 12); the red output is
-- in nerv/sessions/CUS.log.md.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(69);

select tests.create_supabase_user('cus_owner', 'cus_owner@test.com');
select tests.create_supabase_user('cus_mgmt',  'cus_mgmt@test.com');
select tests.create_supabase_user('cus_ops',   'cus_ops@test.com');
select tests.create_supabase_user('cus_acct',  'cus_acct@test.com');
select tests.create_supabase_user('cus_drv',   'cus_drv@test.com');
select tests.create_supabase_user('cus_other', 'cus_other@test.com');
set local role postgres;

select public.create_team_account('CusTeam'::text,  tests.get_supabase_uid('cus_owner'));
select public.create_team_account('CusOther'::text, tests.get_supabase_uid('cus_other'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('cus_owner'), makerkit.get_account_id_by_slug('custeam'),  'owner'),
  (tests.get_supabase_uid('cus_mgmt'),  makerkit.get_account_id_by_slug('custeam'),  'lsp_management'),
  (tests.get_supabase_uid('cus_ops'),   makerkit.get_account_id_by_slug('custeam'),  'lsp_operations_manager'),
  (tests.get_supabase_uid('cus_acct'),  makerkit.get_account_id_by_slug('custeam'),  'lsp_accounts'),
  (tests.get_supabase_uid('cus_drv'),   makerkit.get_account_id_by_slug('custeam'),  'lsp_driver'),
  (tests.get_supabase_uid('cus_other'), makerkit.get_account_id_by_slug('cusother'), 'owner')
on conflict (user_id, account_id) do nothing;

-- Three counterparty accounts, because customer_relationships is UNIQUE(lsp, customer_account_id).
select public.create_team_account('CusCounterA'::text, tests.get_supabase_uid('cus_owner'));
select public.create_team_account('CusCounterB'::text, tests.get_supabase_uid('cus_owner'));
select public.create_team_account('CusCounterC'::text, tests.get_supabase_uid('cus_other'));

-- CUS-TRADED · a customer with a shipment against it, so DEL-03 refuses for the FK reason.
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('custeam'), makerkit.get_account_id_by_slug('cuscountera'),
        'Cus PgTap Traded', 'CUS-TRADED');
insert into public.customer_tax_identities
  (account_id, customer_id, legal_name, gstin, pan, billing_address, billing_city, billing_pin, state_of_supply)
select makerkit.get_account_id_by_slug('custeam'), id, 'Cus PgTap Traded Private Limited',
       '33AAACZ7777Z1ZK', 'AAACZ7777Z', '4 Probe Road, Chennai', 'Chennai', '600002', 'Tamil Nadu'
  from public.customer_relationships where customer_code = 'CUS-TRADED';
insert into public.customer_contacts (account_id, customer_id, kind, name, email, is_default, is_active)
select makerkit.get_account_id_by_slug('custeam'), id, 'finance', 'Cus PgTap AP', 'ap@cuspgtap.example', true, true
  from public.customer_relationships where customer_code = 'CUS-TRADED';
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
                                  status, origin_state, destination_state, chargeable_weight)
select makerkit.get_account_id_by_slug('custeam'), 'BLIS/MAA/26/930001', id, 'Cus Consignor', 'Cus Consignee',
       'pod_received', 'Tamil Nadu', 'Karnataka', 100
  from public.customer_relationships where customer_code = 'CUS-TRADED';

-- CUS-FRESH · nothing billed to it. This is the row the measurement found ERASABLE.
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('custeam'), makerkit.get_account_id_by_slug('cuscounterb'),
        'Cus PgTap Fresh', 'CUS-FRESH');

-- The other tenant's own customer, so every cross-account assertion has something to fail to read.
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('cusother'), makerkit.get_account_id_by_slug('cuscounterc'),
        'Cus PgTap Other', 'CUS-OTHER');
insert into public.customer_tax_identities
  (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
select makerkit.get_account_id_by_slug('cusother'), id, '29AAACY6666Y1ZJ', 'AAACY6666Y',
       '9 Other Road, Bengaluru', 'Karnataka'
  from public.customer_relationships where customer_code = 'CUS-OTHER';

-- ── structural · the gates exist and nothing was replaced ────────────────────────────────────
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='customer_relationships'
            and permissive='RESTRICTIVE' and cmd='INSERT' and coalesce(with_check,'') like '%customers.manage%'), 1,
  'ST-01: a RESTRICTIVE INSERT policy on customer_relationships demands customers.manage');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='customer_relationships'
            and permissive='RESTRICTIVE' and cmd='UPDATE' and coalesce(qual,'') like '%customers.manage%'), 1,
  'ST-02: and a RESTRICTIVE UPDATE policy does the same');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='customer_relationships'
            and permissive='RESTRICTIVE' and cmd='DELETE' and qual = 'false'), 1,
  'ST-03: DELETE is refused outright by a RESTRICTIVE policy - not merely absent, which is how 20250720000004 got a delete path nobody meant to ship');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='customer_tax_identities'
            and permissive='RESTRICTIVE' and policyname not like '%\_outside\_party\_%'), 4,
  'ST-04: customer_tax_identities carries four RESTRICTIVE policies (insert, update, delete, and the read gate), not counting dom150''s outside-party containment');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='customer_tax_identities'
            and permissive='PERMISSIVE'), 4,
  'ST-05: dom070''s four-verb isolation template is INTACT - the restrictive layer ANDs onto it and replaced nothing');
select is((select count(*)::int from pg_trigger where tgrelid='public.customer_relationships'::regclass
            and tgname='trz_customer_no_hard_delete_trg' and not tgisinternal), 1,
  'ST-06: the BEFORE DELETE trigger exists, for the paths a policy does not reach (service_role, the table owner, a migration)');
select is((select count(distinct privilege_type)::int from information_schema.role_table_grants
            where table_schema='public' and grantee='authenticated' and table_name='customer_tax_identities'
              and privilege_type in ('SELECT','INSERT','UPDATE','DELETE')), 4,
  'ST-07: authenticated still holds all four table privileges - RLS filters rows on top of grants, it does not replace them');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='customer_relationships'
            and permissive='RESTRICTIVE' and cmd='SELECT'), 0,
  'ST-08: there is deliberately NO restrictive SELECT policy on customer_relationships - see the note at the foot of dom085; RD-05 asserts what that leaves open');

-- ── exhaustiveness · every constraint has a sentence, derived not typed ──────────────────────
select is((select coalesce(array_agg(c.conname::text order by c.conname), '{}')
             from pg_constraint c
            where c.conrelid in ('public.customer_tax_identities'::regclass, 'public.customer_relationships'::regclass)
              and c.contype in ('c','u')
              and not exists (select 1 from public.trz_customer_field_rules r where r.constraint_name = c.conname)),
  '{}'::text[],
  'EX-01: EVERY check and unique constraint on both tables has a message. Derived from pg_constraint, so a constraint a later wave adds fails HERE until somebody writes what to tell the operator');
select is((select coalesce(array_agg(i.indexname::text order by i.indexname), '{}')
             from pg_indexes i
            where i.schemaname='public' and i.tablename in ('customer_tax_identities','customer_relationships')
              and i.indexdef like '%UNIQUE%' and i.indexname not like '%_pkey'
              and not exists (select 1 from pg_constraint c where c.conname = i.indexname)
              and not exists (select 1 from public.trz_customer_field_rules r where r.constraint_name = i.indexname)),
  '{}'::text[],
  'EX-02: and every UNIQUE INDEX that is not a constraint - customer_tax_identities_account_gstin_idx is a partial index, so pg_constraint alone would have missed it');
select is((select coalesce(array_agg(r.constraint_name order by r.constraint_name), '{}')
             from public.trz_customer_field_rules r
            where not exists (select 1 from pg_constraint c where c.conname = r.constraint_name)
              and not exists (select 1 from pg_indexes i where i.schemaname='public' and i.indexname = r.constraint_name)),
  '{}'::text[],
  'EX-03: and the other direction - a rule about a constraint that does not exist is a message nobody will ever see');
select is((select coalesce(array_agg(r.field order by r.field), '{}')
             from public.trz_customer_field_rules r
            where r.field <> '*'
              and not exists (select 1 from information_schema.columns col
                               where col.table_schema='public' and col.table_name = r.relation and col.column_name = r.field)),
  '{}'::text[],
  'EX-04: every rule points at a REAL column of its own relation, so a message cannot be attached to a form field that does not exist');
select ok((select bool_and(length(btrim(message)) > 40) from public.trz_customer_field_rules),
  'EX-05: every message is a sentence, not a label. "Invalid GSTIN" is what this table exists to replace');
select ok((select bool_and(message not like '%_chk%' and message not like '%constraint%' and message !~ '[0-9]{5}')
             from public.trz_customer_field_rules),
  'EX-06: and no message quotes a constraint name or an SQLSTATE back at the operator');

-- ── the permission containment dom085''s permissive policy protects against ──────────────────
select is((select coalesce(array_agg(rp.role::text order by rp.role::text), '{}')
             from public.role_permissions rp
            where rp.permission::text = 'customers.manage'
              and rp.role::text not in ('owner','admin','member')
              and not exists (select 1 from public.role_permissions s
                               where s.role = rp.role and s.permission::text = 'settings.manage')),
  '{}'::text[],
  'PERM-01: every role holding customers.manage today ALSO passes one of the platform''s existing permissive policies, so dom085''s own permissive policy widens nothing. When this goes red, that policy is the reason the customer screen still works');
select is((select count(*)::int from public.role_permissions rp
            where rp.permission::text = 'customers.manage' and public.trz_outside_party_role(rp.role::text)), 0,
  'PERM-02: no party on the other side of the transaction - customer, partner, vendor, subcontractor, shipper_* - holds customers.manage');

-- ── the write gate, behaviourally ────────────────────────────────────────────────────────────
select makerkit.authenticate_as('cus_mgmt');
select lives_ok(
  format($q$ insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
             values (%L, %L, 'Cus PgTap Made By Management', 'CUS-MGMT') $q$,
         makerkit.get_account_id_by_slug('custeam'), tests.get_supabase_uid('cus_mgmt')),
  'WR-01: a seat holding customers.manage creates a customer');
select lives_ok(
  $q$ update public.customer_relationships set customer_name = 'Cus PgTap Traded (renamed)'
       where customer_code = 'CUS-TRADED' $q$,
  'WR-02: and renames one');
select is((select customer_name from public.customer_relationships where customer_code='CUS-TRADED'),
  'Cus PgTap Traded (renamed)', 'WR-03: the rename actually landed, so WR-02 is not a statement that matched nothing');
select lives_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             select %L, id, '33AAACW5555W1ZH', 'AAACW5555W', '5 Probe Road', 'Tamil Nadu'
               from public.customer_relationships where customer_code = 'CUS-FRESH' $q$,
         makerkit.get_account_id_by_slug('custeam')),
  'WR-04: and files a GST identity');

select makerkit.authenticate_as('cus_ops');
-- THE HOLE THIS LANE CLOSES. `lsp_operations_manager` holds settings.manage and no customers.*,
-- and before dom085 both of these succeeded.
select throws_ok(
  format($q$ insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
             values (%L, %L, 'Cus PgTap Ops Made This', 'CUS-OPS') $q$,
         makerkit.get_account_id_by_slug('custeam'), tests.get_supabase_uid('cus_ops')),
  '42501', 'new row violates row-level security policy "customer_relationships_customers_manage_insert" for table "customer_relationships"',
  'WR-05: an operations manager - settings.manage, no customers.manage - is REFUSED the insert by the policy, not by a route');
select lives_ok(
  $q$ update public.customer_relationships set customer_name = 'Ops renamed this' where customer_code = 'CUS-TRADED' $q$,
  'WR-06: its UPDATE raises NOTHING - RLS makes a refused update a silent no-op, which is why the next assertion and not this one is the proof');
select is((select customer_name from public.customer_relationships where customer_code='CUS-TRADED'),
  'Cus PgTap Traded (renamed)',
  'WR-07: and the customer still carries the name management gave it: the operations manager''s update changed nothing');
select throws_ok(
  format($q$ insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
             select %L, id, '33AAACO4444O1ZG', 'AAACO4444O', 'x', 'Tamil Nadu'
               from public.customer_relationships where customer_code = 'CUS-TRADED' $q$,
         makerkit.get_account_id_by_slug('custeam')),
  '42501', 'new row violates row-level security policy "customer_tax_identities_customers_manage_insert" for table "customer_tax_identities"',
  'WR-08: and it cannot file a GSTIN either - the identity takes the same gate as the master record');
select throws_ok(
  format($q$ select public.trz_create_customer(%L, 'CUS-OPS2', 'Cus PgTap Ops Second Try') $q$,
         makerkit.get_account_id_by_slug('custeam')),
  '42501', null,
  'WR-09: and the create FUNCTION refuses it with a sentence naming the permission, before RLS is even reached');
select throws_ok(
  format($q$ select public.trz_set_customer_status(%L, (select id from public.customer_relationships where customer_code='CUS-TRADED'), 'inactive') $q$,
         makerkit.get_account_id_by_slug('custeam')),
  '42501', null, 'WR-10: nor may it deactivate one');

select makerkit.authenticate_as('cus_drv');
select throws_ok(
  format($q$ insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
             values (%L, %L, 'Cus PgTap Driver Made This', 'CUS-DRV') $q$,
         makerkit.get_account_id_by_slug('custeam'), tests.get_supabase_uid('cus_drv')),
  '42501', 'new row violates row-level security policy for table "customer_relationships"',
  'WR-11: a driver is refused too - the field roles hold no customers permission at all');

-- ── the read gate ────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('cus_mgmt');
select is((select count(*)::int from public.customer_tax_identities), 2,
  'RD-01: management reads its account''s two GST identities');
select makerkit.authenticate_as('cus_acct');
select is((select t.gstin from public.customer_tax_identities t
             join public.customer_relationships cr on cr.id = t.customer_id
            where cr.customer_code = 'CUS-TRADED'), '33AAACZ7777Z1ZK',
  'RD-02: the accounts seat reads the recipient GSTIN - invoiceService.printModel() LEFT JOINs this table as the CALLING session, so a gate that excluded finance would stop every invoice');
select makerkit.authenticate_as('cus_drv');
select is((select count(*)::int from public.customer_tax_identities), 0,
  'RD-03: a driver reads ZERO GST identities - a recipient''s GSTIN, PAN and billing address is the invoice''s addressee block and no handset needs it');
select isnt((select count(*)::int from public.customer_relationships where lsp_account_id = makerkit.get_account_id_by_slug('custeam')), 0,
  'RD-04: and the SAME driver reads the customer NAMES. This is the open half dom085 records rather than closes: customer_relationships is joined by the ops board, the DSR, the reporting projector and the portal, and a restrictive read gate on it is a platform-wide change this build cannot measure. Delete this assertion the day it is closed, and say so');
set local role postgres;
select isnt((select count(*)::int from public.customer_tax_identities where account_id = makerkit.get_account_id_by_slug('custeam')), 0,
  'RD-05: CONTROL - there ARE identities on this account to fail to read, so RD-03 is not a count of an empty table');

-- ── cross-account isolation, re-verified after the change ────────────────────────────────────
select makerkit.authenticate_as('cus_other');
select is((select count(*)::int from public.customer_relationships
            where lsp_account_id = makerkit.get_account_id_by_slug('custeam')), 0,
  'ISO-01: the other tenant sees ZERO of this account''s customers');
select is((select count(*)::int from public.customer_tax_identities
            where account_id = makerkit.get_account_id_by_slug('custeam')), 0,
  'ISO-02: and ZERO of its GST identities');
select is((select count(*)::int from public.customer_relationships
            where lsp_account_id = makerkit.get_account_id_by_slug('cusother')), 1,
  'ISO-03: CONTROL - it does see its OWN customer, so ISO-01 is isolation and not a broken session');
select throws_ok(
  format($q$ insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
             values (%L, %L, 'Cus PgTap Forged', 'CUS-FORGED') $q$,
         makerkit.get_account_id_by_slug('custeam'), tests.get_supabase_uid('cus_other')),
  '42501', 'new row violates row-level security policy for table "customer_relationships"',
  'ISO-04: and cannot file a customer into another account');
select throws_ok(
  format($q$ select public.trz_customer_directory(%L) $q$, makerkit.get_account_id_by_slug('custeam')),
  '42501', null, 'ISO-05: the directory function refuses it as well, naming the permission it lacks on that account');
select throws_ok(
  format($q$ select public.trz_customer_detail(%L, (select id from public.customer_relationships where customer_code='CUS-TRADED')) $q$,
         makerkit.get_account_id_by_slug('custeam')),
  '42501', null, 'ISO-06: and so does the detail function');

-- ── NO HARD DELETE ───────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('cus_owner');
-- `cus_owner` holds account_role 'owner', which is exactly what customer_relationships_lsp_delete
-- admits. Before dom085 this deleted the row.
select lives_ok(
  $q$ delete from public.customer_relationships where customer_code = 'CUS-FRESH' $q$,
  'DEL-01: an owner''s DELETE raises nothing - a restrictive policy makes it match no rows, silently, which is why the next assertion and not this one is the proof');
select is((select count(*)::int from public.customer_relationships where customer_code = 'CUS-FRESH'), 1,
  'DEL-02: and the dependency-free customer is STILL THERE. Before dom085 this row, its GSTIN and its contacts were gone');
select lives_ok(
  $q$ delete from public.customer_tax_identities where gstin = '33AAACW5555W1ZH' $q$,
  'DEL-03: the same for a GST identity - silent');
select is((select count(*)::int from public.customer_tax_identities where gstin = '33AAACW5555W1ZH'), 1,
  'DEL-04: and it survives. A customer that stops being registered is registration_type=unregistered, not a deleted row');

set local role postgres;
-- The trigger, which reaches where the policy does not: this DELETE runs as postgres, with RLS off.
select throws_ok(
  $q$ delete from public.customer_relationships where customer_code = 'CUS-TRADED' $q$,
  '2BP01', null,
  'DEL-05: a customer with a shipment against it is refused even from the SERVICE side, by the trigger, with 2BP01 - not by a raw 23503 naming a foreign key');
select throws_like(
  $q$ delete from public.customer_relationships where customer_code = 'CUS-TRADED' $q$,
  '%1 shipment(s)%',
  'DEL-06: and the message NAMES what stands in the way. "violates foreign key constraint bookings_customer_id_fkey" is what this replaces');
select throws_like(
  $q$ delete from public.customer_relationships where customer_code = 'CUS-FRESH' $q$,
  '%deactivated, never erased%',
  'DEL-07: a customer with NOTHING against it is refused too, and told why: deleting it would cascade away its GST identity, contacts, rate cards, notification settings and blanket POs');

-- THE ONE DELETE THAT MUST STILL WORK. PostgreSQL runs a referential cascade as the table owner
-- with row security off, so the policy never sees it; the trigger does, and lets it through because
-- the parent account is already gone. Removing the operator is not erasing one of its customers.
select public.create_team_account('CusDoomed'::text, tests.get_supabase_uid('cus_other'));
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('cusdoomed'), makerkit.get_account_id_by_slug('cuscounterc'),
        'Cus PgTap Doomed Customer', 'CUS-DOOM');
insert into public.customer_tax_identities (account_id, customer_id, gstin, pan, billing_address, state_of_supply)
select makerkit.get_account_id_by_slug('cusdoomed'), id, '33AAACD3333D1ZF', 'AAACD3333D', '3 Doom Road', 'Tamil Nadu'
  from public.customer_relationships where customer_code = 'CUS-DOOM';
select is((select count(*)::int from public.customer_relationships where customer_code='CUS-DOOM'), 1,
  'DEL-08: CONTROL - the doomed account has a customer to lose, so DEL-10 is not a delete of nothing');
select lives_ok(
  format($q$ delete from public.accounts where id = %L $q$, makerkit.get_account_id_by_slug('cusdoomed')),
  'DEL-09: deleting the ACCOUNT still works - the trigger lets the referential cascade through');
select is((select count(*)::int from public.customer_relationships where customer_code='CUS-DOOM'), 0,
  'DEL-10: and the cascade took its customer with it, as it always did');

-- ── deactivation · the act that exists INSTEAD ───────────────────────────────────────────────
select makerkit.authenticate_as('cus_mgmt');
select is((select public.trz_set_customer_status(makerkit.get_account_id_by_slug('custeam'),
              (select id from public.customer_relationships where customer_code='CUS-TRADED'), 'inactive')->>'to'),
  'inactive', 'DEA-01: management deactivates a customer');
select is((select customer_status from public.customer_relationships where customer_code='CUS-TRADED'), 'inactive',
  'DEA-02: and the column actually changed, so DEA-01 is not a function returning its own argument');
select is((select count(*)::int from public.house_records
            where billing_customer_id = (select id from public.customer_relationships where customer_code='CUS-TRADED')), 1,
  'DEA-03: the shipment against it is UNTOUCHED. That is the whole reason deactivation is an acceptable answer to "remove this customer"');
select is((select count(*)::int from public.customer_tax_identities
            where customer_id = (select id from public.customer_relationships where customer_code='CUS-TRADED')), 1,
  'DEA-04: and so is its GST identity, so a document already issued still resolves its recipient');
select is((select public.trz_set_customer_status(makerkit.get_account_id_by_slug('custeam'),
              (select id from public.customer_relationships where customer_code='CUS-TRADED'), 'active')->>'to'),
  'active', 'DEA-05: and it can be brought back - deactivation is reversible, which erasure is not');
select throws_ok(
  format($q$ select public.trz_set_customer_status(%L, (select id from public.customer_relationships where customer_code='CUS-TRADED'), 'deleted') $q$,
         makerkit.get_account_id_by_slug('custeam')),
  '23514', null, 'DEA-06: and "deleted" is not one of the four statuses, so the rule cannot be routed around by writing it into the column');

-- ── the read surfaces ────────────────────────────────────────────────────────────────────────
select is((select public.trz_customer_directory(makerkit.get_account_id_by_slug('custeam'))->>'count')::int, 3,
  'FN-01: the directory returns this account''s three customers');
select is((select public.trz_customer_directory(makerkit.get_account_id_by_slug('custeam'), '33AAACZ7777Z1ZK')->>'count')::int, 1,
  'FN-02: and finds one by its GSTIN - what an operator has in hand when a GST query arrives');
select is((select public.trz_customer_directory(makerkit.get_account_id_by_slug('custeam'), 'CUS-MGMT')->>'count')::int, 1,
  'FN-03: and by its code');
select ok((select (public.trz_customer_detail(makerkit.get_account_id_by_slug('custeam'),
              (select id from public.customer_relationships where customer_code='CUS-TRADED'))->>'invoiceable')::boolean),
  'FN-04: a customer with a GSTIN and a regular registration is invoiceable');
select ok(not (select (public.trz_customer_detail(makerkit.get_account_id_by_slug('custeam'),
              (select id from public.customer_relationships where customer_code='CUS-MGMT'))->>'invoiceable')::boolean),
  'FN-05: one with no GST identity is NOT, and the screen says so instead of letting the generator refuse at the till');
select matches((select public.trz_customer_detail(makerkit.get_account_id_by_slug('custeam'),
              (select id from public.customer_relationships where customer_code='CUS-MGMT'))->>'not_invoiceable_because'),
  'no GST identity',
  'FN-06: and it says WHY, in the generator''s own terms');
select is((select public.trz_customer_detail(makerkit.get_account_id_by_slug('custeam'),
              (select id from public.customer_relationships where customer_code='CUS-TRADED'))->>'erasable'), 'false',
  'FN-07: erasable is false on every customer, whatever its history - the rule is not "delete when empty"');
select throws_ok(
  format($q$ select public.trz_customer_detail(%L, '00000000-0000-0000-0000-000000000000'::uuid) $q$,
         makerkit.get_account_id_by_slug('custeam')),
  'P0002', null, 'FN-08: an id that is not on this account answers "there is no such customer", not "there is one and you may not see it" - an id must not be an oracle');
select throws_ok(
  format($q$ select public.trz_update_customer(%L, (select id from public.customer_relationships where customer_code='CUS-TRADED'), '{"customer_code":"CUS-RENAMED"}'::jsonb) $q$,
         makerkit.get_account_id_by_slug('custeam')),
  '0A000', null, 'FN-09: a customer code cannot be patched - it is printed on every document already issued and is the join key in the reports');
select throws_ok(
  format($q$ select public.trz_update_customer(%L, (select id from public.customer_relationships where customer_code='CUS-TRADED'), '{"customer_status":"inactive"}'::jsonb) $q$,
         makerkit.get_account_id_by_slug('custeam')),
  '0A000', null, 'FN-10: nor can the status, so "stopped trading" stays distinguishable from "someone edited a field"');
select is((select public.trz_customer_dependents(makerkit.get_account_id_by_slug('custeam'),
              (select id from public.customer_relationships where customer_code='CUS-TRADED'))->>'shipments')::int, 1,
  'FN-11: trz_customer_dependents counts what stands against erasure, and one implementation answers the trigger, the API and the screen');

-- ── the constraints still refuse, THROUGH the write function ─────────────────────────────────
-- dom070''s suite proves the CHECKs refuse a direct INSERT. These prove the write path this lane
-- built does not soften them - an upsert with a coalesce in the wrong place would.
select throws_ok(
  format($q$ select public.trz_upsert_customer_identity(%L, (select id from public.customer_relationships where customer_code='CUS-MGMT'),
             '{"gstin":"33AAACP1234P1ZL","pan":"AAACX9999X","billing_address":"x","state_of_supply":"Tamil Nadu"}'::jsonb) $q$,
         makerkit.get_account_id_by_slug('custeam')),
  '23514', null, 'CHK-01: a PAN the GSTIN does not embed is still refused when it arrives through the form''s write path');
select throws_ok(
  format($q$ select public.trz_upsert_customer_identity(%L, (select id from public.customer_relationships where customer_code='CUS-MGMT'),
             '{"gstin":"33AAACP1234P1ZL","pan":"AAACP1234P","billing_address":"x","state_of_supply":"Karnataka"}'::jsonb) $q$,
         makerkit.get_account_id_by_slug('custeam')),
  '23514', null, 'CHK-02: and so is a Tamil Nadu GSTIN with Karnataka as the place of supply');
select is((select public.trz_upsert_customer_identity(makerkit.get_account_id_by_slug('custeam'),
             (select id from public.customer_relationships where customer_code='CUS-MGMT'),
             '{"gstin":"33aaacp1234p1zl","pan":"aaacp1234p","billing_address":"7 Probe Road","state_of_supply":"Tamil Nadu"}'::jsonb)->>'gstin'),
  '33AAACP1234P1ZL',
  'CHK-03: a lower-case GSTIN is stored upper case - the same registration written by two people, which is transcription and not correction. 33AAACP1234P1ZM would still be a different string and still refused');
select is((select state_code from public.customer_tax_identities
             where customer_id = (select id from public.customer_relationships where customer_code='CUS-MGMT')), '33',
  'CHK-04: and the state code is GENERATED from the state, so the form cannot put 27 beside Tamil Nadu even by trying');

select * from finish();
ROLLBACK;
