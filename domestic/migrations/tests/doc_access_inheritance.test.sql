-- ============================================================================
-- TRZ-DOC10 · AT-SVC-013 · access-control inheritance for documents · migration 102
-- and the store's ceiling · AT-SVC-014 · migration 103
-- ============================================================================
-- AT-SVC-013's acceptance, in its own words: "no document reachable by a party who cannot see its
-- record" - both negative cases return zero rows, and the positive case for an authorised member
-- succeeds. This file is that sentence, in both directions, on real bytes.
--
-- THE ATTACK IS NAMING AN ID. Cross-account isolation was already true before migration 102 and is
-- not what this file is about: the tenant policy answered that. What it did not answer is a row
-- whose account_id IS the caller's and whose PARENT is somebody else's, and a row whose kind is a
-- rendering of a table the caller is separately forbidden. Both are seeded here as real documents
-- with real bytes, and every "reads 0" assertion below is made against a table that is NOT empty -
-- proven by the postgres-side count beside it, because "reads 0" is true of an empty table and that
-- is not evidence.
--
-- EVERY SEAT AUTHENTICATES THROUGH makerkit.authenticate_as, never tests.authenticate_as: the
-- latter leaves auth.uid() null, which makes trz_may_see return NULL rather than false and every
-- refusal assertion pass for the wrong reason (wave 7 paid for this once already).
--
-- Fixtures are this file's own, in one transaction, rolled back (rule 11). LR numbers come from the
-- 98xxxx pgTAP-only range, which no seed file and no other suite uses.
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(54);

-- ── fixtures ────────────────────────────────────────────────────────────────
-- One carrier with four seats that differ ONLY in role, one rival carrier, one customer.
select tests.create_supabase_user('ih_owner',  'ih_owner@test.com');
select tests.create_supabase_user('ih_ops',    'ih_ops@test.com');
select tests.create_supabase_user('ih_driver', 'ih_driver@test.com');
select tests.create_supabase_user('ih_money',  'ih_money@test.com');
select tests.create_supabase_user('ih_rival',  'ih_rival@test.com');
select tests.create_supabase_user('ih_cust',   'ih_cust@test.com');
set local role postgres;
select public.create_team_account('IhLsp'::text,   tests.get_supabase_uid('ih_owner'));
select public.create_team_account('IhRival'::text, tests.get_supabase_uid('ih_rival'));
select public.create_team_account('IhCust'::text,  tests.get_supabase_uid('ih_cust'));

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('ih_ops'),    makerkit.get_account_id_by_slug('ihlsp'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('ih_driver'), makerkit.get_account_id_by_slug('ihlsp'), 'lsp_driver'),
  (tests.get_supabase_uid('ih_money'),  makerkit.get_account_id_by_slug('ihlsp'), 'lsp_accounts'),
  (tests.get_supabase_uid('ih_cust'),   makerkit.get_account_id_by_slug('ihcust'), 'owner')
on conflict do nothing;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('ihlsp'), makerkit.get_account_id_by_slug('ihcust'), 'Inheritance Cust', 'IH-A');

-- The carrier's own LR, and the RIVAL carrier's LR, which is the parent the planted row points at.
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
    mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared,
    chargeable_weight, delivered_at, recipient_name, pod_received_at)
select makerkit.get_account_id_by_slug('ihlsp'), 'BLIS/MAA/26/980001', cr.id, 'IH Consignor', 'IH Consignee',
       'air_d2d', 'prepaid', 'pod_received', 'Tamil Nadu', 'Karnataka', 3, 90, 95,
       now() - interval '3 hours', 'IH Recipient', now() - interval '2 hours'
from public.customer_relationships cr where cr.customer_code='IH-A';

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('ihrival'), makerkit.get_account_id_by_slug('ihrival'), 'Rival Cust', 'IH-R');
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
    mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared)
select makerkit.get_account_id_by_slug('ihrival'), 'BLIS/MAA/26/980002', cr.id, 'R Consignor', 'R Consignee',
       'air_a2a', 'prepaid', 'assigned', 'Tamil Nadu', 'Delhi', 1, 10
from public.customer_relationships cr where cr.customer_code='IH-R';

-- An ISSUED invoice for the carrier's LR, so the money gate has a real invoice behind it and the
-- two gates (the invoice's, migration 064, and the document's, migration 102) can be compared.
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date,
  billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
select makerkit.get_account_id_by_slug('ihlsp'), 'individual', 'issued', 'IH/INV/26-27/00001', '2026-27', current_date - 2,
  cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 100000, 0, 18000, 18000, 118000, now() - interval '2 days'
from public.customer_relationships cr where cr.customer_code='IH-A';

-- FOUR REAL DOCUMENTS with real bytes: the two the LR carries, the money one, and the planted one.
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes,
                                 origin, generated_at, document_number, render_version)
select makerkit.get_account_id_by_slug('ihlsp'), hr.id, 'lr', '22222222-2222-4222-8222-000000000001'::uuid,
       'text/html; charset=utf-8', 25, '<h1>LR 980001</h1>'::bytea, 'generated', now(), 'BLIS/MAA/26/980001', 'trizel.document.render/1'
from public.house_records hr where hr.lr_number='BLIS/MAA/26/980001';

insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin)
select makerkit.get_account_id_by_slug('ihlsp'), hr.id, 'pod_photo', '22222222-2222-4222-8222-000000000002'::uuid,
       'image/jpeg', 4, '\xffd8ffd9'::bytea, 'uploaded'
from public.house_records hr where hr.lr_number='BLIS/MAA/26/980001';

insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes,
                                 origin, generated_at, document_number, render_version, source_invoice_id)
select makerkit.get_account_id_by_slug('ihlsp'), hr.id, 'tax_invoice', '22222222-2222-4222-8222-000000000003'::uuid,
       'text/html; charset=utf-8', 44, '<h1>IH/INV/26-27/00001 total 1180.00</h1>'::bytea,
       'generated', now(), 'IH/INV/26-27/00001', 'trizel.document.render/1', ci.id
from public.house_records hr, public.customer_invoices ci
where hr.lr_number='BLIS/MAA/26/980001' and ci.invoice_number='IH/INV/26-27/00001';

-- THE PLANTED ROW. account_id says IhLsp, so the tenant policy from migration 010 is satisfied
-- completely. house_record_id points at the RIVAL's LR. Before migration 102 nothing asked.
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin)
select makerkit.get_account_id_by_slug('ihlsp'), hr.id, 'other', '22222222-2222-4222-8222-000000000004'::uuid,
       'application/pdf', 9, '\x255044462d312e3478'::bytea, 'uploaded'
from public.house_records hr where hr.lr_number='BLIS/MAA/26/980002';

-- Ids captured as postgres, because the seats below are precisely the ones that must not see them.
create temporary table ih_ids as
  select kind, id, operation_id from public.lr_documents
   where operation_id in ('22222222-2222-4222-8222-000000000001'::uuid, '22222222-2222-4222-8222-000000000002'::uuid,
                          '22222222-2222-4222-8222-000000000003'::uuid, '22222222-2222-4222-8222-000000000004'::uuid);
grant select on ih_ids to authenticated;

-- The same, for the two LRs and the carrier's account. The write assertions below have to NAME the
-- rival's LR id: written as `select ... from house_records where lr_number = ...` the INSERT simply
-- finds no row for a seat that cannot see it, inserts nothing, throws nothing, and the assertion
-- passes for the wrong reason. Found by running it (rule 12) - WR-01 reported "caught: no exception"
-- and was green in the sense that nothing happened, which is not the sense the test is about.
create temporary table ih_lrs as
  select 'own'::text as label, id from public.house_records where lr_number='BLIS/MAA/26/980001'
  union all
  select 'rival', id from public.house_records where lr_number='BLIS/MAA/26/980002'
  union all
  select 'account', makerkit.get_account_id_by_slug('ihlsp');
grant select on ih_lrs to authenticated;

-- ════════════════════════════════════════ 0 · the fixtures are REAL, not absent
-- Every "reads 0" below is only evidence because these four rows exist. Asserted first, as postgres.
select is((select count(*)::int from ih_ids), 4,
  'FX-01: four documents were actually seeded — every refusal after this is a refusal of something that exists');
select is((select count(*)::int from public.lr_documents d join ih_ids i on i.id=d.id where octet_length(d.bytes) > 0), 4,
  'FX-02: and all four carry real bytes, so "reads 0" can never be true because the bytes were never written');
select is((select count(*)::int from public.customer_invoices where invoice_number='IH/INV/26-27/00001'), 1,
  'FX-03: with a real issued invoice behind the tax-invoice copy');

-- ════════════════════════════════════════ 1 · the shape migration 102 landed
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='lr_documents' and permissive='PERMISSIVE'), 3,
  'SH-01: the three PERMISSIVE policies (010 select+insert, 037 update) are untouched — 102 adds, it does not rewrite');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='lr_documents' and permissive='RESTRICTIVE' and policyname not like '%\_outside\_party\_%'), 7,
  'SH-02: and seven RESTRICTIVE ones AND onto them: parent-LR and money, each on select, insert and update (102), and the pod_photo INSERT gate (130), not counting dom150''s outside-party containment');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='lr_documents' and cmd='DELETE'), 0,
  'SH-03: still NO delete policy of any kind — this lane did not add one and must not');
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema='public' and table_name='lr_documents' and grantee='authenticated' and privilege_type='DELETE'), 0,
  'SH-04: and authenticated still holds no DELETE grant');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='lr_documents'
            and permissive='RESTRICTIVE' and not ('authenticated' = any(roles))), 0,
  'SH-05: every restrictive policy is scoped to `authenticated`, so the SECURITY DEFINER portal readers are untouched');

-- The money clause is migration 064's list, not a second list that agrees today. Both quals are read
-- from pg_policies and compared, so an edit to 064 that forgets this file fails HERE.
select is(
  (select count(*)::int from pg_policies a, pg_policies b
    where a.tablename='customer_invoices' and a.policyname='customer_invoices_money_visibility'
      and b.tablename='lr_documents'      and b.policyname='lr_documents_money_visibility'
      and (select array_agg(m[1] order by m[1]) from regexp_matches(a.qual, '''([a-z_]+\.[a-z_]+)''', 'g') m)
        = (select array_agg(m[1] order by m[1]) from regexp_matches(b.qual, '''([a-z_]+\.[a-z_]+)''', 'g') m)), 1,
  'SH-06: the document''s money permission list is the same set of permissions migration 064 put on customer_invoices — one rule, read from both policies rather than believed');

-- ── the gap between the two gates on the upload route, recorded as a checked fact ───────────
-- POST /doc/upload asks for documents.generate; the money policy above additionally asks for one of
-- migration 064's seven on a tax_invoice or credit_note. For five of the six roles that hold
-- documents.generate those are the same people. `owner` is the exception, deliberately: dom061 does
-- CORRECTED after running it. The assertion here originally claimed that of the six roles holding
-- `documents.generate`, exactly one - `owner` - held no money permission, and was therefore the
-- one seat that passes the route's gate and is refused by the policy. **That is false.** Measured:
-- all six hold at least one of the seven money permissions, and `lr_documents_money_visibility`
-- gates on that same seven-permission list, so NO seat is caught between the route and the policy.
-- The claim was reasoned out and never executed, because it was written after the Engine went
-- offline; it failed on its first real run. What IS true and worth pinning is narrower: `owner` is
-- the only one of the six that lacks `costs.view` specifically - it holds invoices.admin,
-- invoices.process, invoices.view and reports.view. That matters because a customer holds `owner`
-- on their OWN account (ADR-013), so an account owner may read a tax invoice belonging to their own
-- LR and still cannot reach cost. The parent-LR policy from dom102 is what keeps them off anyone
-- else's document; this permission split is what keeps them off the carrier's costs.
--
-- If a later migration grants `documents.generate` to a role holding NONE of the seven, that seat
-- WOULD pass the route and be refused by the policy, and this assertion is what notices.
select is(
  (select coalesce(array_agg(distinct rp.role::text order by rp.role::text), array[]::text[])
     from public.role_permissions rp
    where rp.permission::text = 'documents.generate'
      and not exists (select 1 from public.role_permissions m
                       where m.role = rp.role
                         and m.permission::text = any (array['invoices.view','invoices.create','invoices.process',
                                                             'invoices.admin','costs.view','analytics.view','reports.view']))),
  array[]::text[],
  'GP-01: every role that may upload a document also holds a money permission, so no seat passes the route gate only to be refused by the policy. A role granted documents.generate without one would appear here');

select is(
  (select coalesce(array_agg(distinct rp.role::text order by rp.role::text), array[]::text[])
     from public.role_permissions rp
    where rp.permission::text = 'documents.generate'
      and not exists (select 1 from public.role_permissions m
                       where m.role = rp.role and m.permission::text = 'costs.view')),
  array['owner']::text[],
  'GP-01b: and of those six, `owner` alone lacks costs.view - which is what lets a customer, who holds owner on their own account (ADR-013), read their own tax invoice without reaching the carrier''s cost');

select is((select count(*)::int from pg_constraint where conrelid='public.lr_documents'::regclass
            and conname in ('lr_documents_byte_ceiling','lr_documents_content_type_allowed','lr_documents_uploaded_shape')), 3,
  'SH-07: AT-SVC-014''s three guards exist on the table: a size ceiling, a type allow-list and the uploaded shape');
select has_column('public', 'lr_documents', 'source_filename',
  'SH-09: an uploaded document has somewhere of its own to record the file it arrived as — migration 104, written because the upload path was putting it in device_id, which answers "which handset" and is asserted by the mobile suite');

select is((select count(*)::int from pg_constraint where conrelid='public.photo_upload_staging'::regclass
            and conname in ('photo_upload_staging_declared_ceiling','photo_upload_staging_buffer_ceiling')), 2,
  'SH-08: and two on the staging buffer, because a ceiling only on the finished row is spent after the memory it protects');

-- ════════════════════════════════════════ 2 · the positive case · the seat that may
select makerkit.authenticate_as('ih_ops');
select is((select count(*)::int from public.house_records), 1,
  'PO-01: the operations desk sees the carrier''s one LR');
select is((select count(*)::int from public.lr_documents), 3,
  'PO-02: and three of the four documents — its LR''s lorry receipt, POD and tax invoice');
select is((select convert_from(bytes,'UTF8') from public.lr_documents where kind='lr'), '<h1>LR 980001</h1>',
  'PO-03: with the real bytes of the lorry receipt, not a placeholder');
select is((select count(*)::int from public.lr_documents d join ih_ids i on i.id = d.id where i.kind='pod_photo'), 1,
  'PO-04: and reaching the POD by its exact id works, which is what makes the refusals below about the RULE and not about the query');

-- ════════════════════════════════════════ 3 · INHERITANCE FROM THE PARENT LR
-- The planted row: account IhLsp (the caller's own), parent LR IhRival's.
select is((select count(*)::int from public.lr_documents d join ih_ids i on i.id=d.id where i.kind='other'), 0,
  'IN-01: the operations desk cannot see a document filed against another carrier''s LR, even though the row''s account_id is its own');
select is((select count(*)::int from public.lr_documents d, ih_ids i
            where d.id = (select id from ih_ids where kind='other')), 0,
  'IN-02: naming that document by its exact id returns nothing — guessing the id is the attack, and it fails');
select is((select count(d.bytes)::int from public.lr_documents d
            where d.id = (select id from ih_ids where kind='other')), 0,
  'IN-03: and no bytes come out of it');
select is((select count(*)::int from public.house_records where lr_number='BLIS/MAA/26/980002'), 0,
  'IN-04: the caller cannot see that parent LR either — which is exactly why the document is refused');

set local role postgres;
select is((select count(*)::int from public.lr_documents d join ih_ids i on i.id=d.id where i.kind='other'), 1,
  'IN-05: and the row IS there — postgres, with RLS bypassed, still sees it. The refusal above is a policy decision, not an empty table');

-- ════════════════════════════════════════ 4 · INHERITANCE FROM THE INVOICE CHAIN
select makerkit.authenticate_as('ih_driver');
select is((select count(*)::int from public.house_records), 1,
  'MN-01: the driver CAN see the LR — the rule does not get narrower than the parent either');
select is((select count(*)::int from public.customer_invoices), 0,
  'MN-02: and cannot see the invoice row, which migration 064 already decided');
select is((select count(*)::int from public.lr_documents where kind='tax_invoice'), 0,
  'MN-03: so the printed copy of that invoice is refused too — the defect this migration exists for');
select is((select count(*)::int from public.lr_documents d
            where d.id = (select id from ih_ids where kind='tax_invoice')), 0,
  'MN-04: including by naming its exact id');
select is((select count(d.bytes)::int from public.lr_documents d
            where d.id = (select id from ih_ids where kind='tax_invoice')), 0,
  'MN-05: and no invoice bytes reach a handset');
select is((select count(*)::int from public.lr_documents where kind in ('lr','pod_photo')), 2,
  'MN-06: while the lorry receipt and the POD, which carry no money, are still his to read — he is carrying the load');
select is((select convert_from(bytes,'UTF8') from public.lr_documents where kind='lr'), '<h1>LR 980001</h1>',
  'MN-07: with real bytes, so MN-03 is a refusal of one KIND and not of the table');

select makerkit.authenticate_as('ih_money');
select is((select count(*)::int from public.customer_invoices), 1,
  'MN-08: the accounts seat sees the invoice');
select is((select count(*)::int from public.lr_documents where kind='tax_invoice'), 1,
  'MN-09: and therefore its printed copy — the two gates give the same answer to the same person');
select is((select convert_from(bytes,'UTF8') from public.lr_documents where kind='tax_invoice'),
          '<h1>IH/INV/26-27/00001 total 1180.00</h1>',
  'MN-10: with the real invoice bytes. The gate is about WHO, never about hiding the document from everyone');
select is((select count(*)::int from public.lr_documents), 3,
  'MN-11: and the planted document is still refused to the money seat as well — the two rules are independent, not alternatives');

-- ════════════════════════════════════════ 5 · the rival carrier, unchanged
select makerkit.authenticate_as('ih_rival');
select is((select count(*)::int from public.lr_documents), 0,
  'RV-01: the rival carrier reads no document of ours — the tenant rule that was already true stays true');
select is((select count(*)::int from public.house_records), 1,
  'RV-02: while still seeing its own LR, so RV-01 is isolation and not a broken session');
select is((select count(*)::int from public.lr_documents d
            where d.id = (select id from ih_ids where kind='other')), 0,
  'RV-03: and not even the document that names ITS OWN LR as parent, because that row belongs to our account');

-- ════════════════════════════════════════ 6 · the write side inherits too
select makerkit.authenticate_as('ih_ops');
select isnt((select id from ih_lrs where label='rival'), null,
  'WR-00: the rival LR''s id is in hand, so the two assertions below attempt a real row rather than inserting nothing from an empty select');
select throws_ok($$
  insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin)
  values ((select id from ih_lrs where label='account'), (select id from ih_lrs where label='rival'),
          'other', extensions.uuid_generate_v4(), 'application/pdf', 9, '\x255044462d312e3478'::bytea, 'uploaded') $$,
  '42501', null,
  'WR-01: filing a document against another carrier''s LR is refused on the way IN as well — otherwise "unreachable" would be true only of reads');

select lives_ok($$
  insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin)
  values ((select id from ih_lrs where label='account'), (select id from ih_lrs where label='own'),
          'pod_photo', extensions.uuid_generate_v4(), 'image/jpeg', 4, '\xffd8ffd9'::bytea, 'uploaded') $$,
  'WR-02: while filing one against its OWN LR still works — the write rule is inheritance, not a lock');

select makerkit.authenticate_as('ih_driver');
select throws_ok($$
  insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes,
                                   origin, generated_at, render_version)
  values ((select id from ih_lrs where label='account'), (select id from ih_lrs where label='own'),
          'tax_invoice', extensions.uuid_generate_v4(), 'text/html; charset=utf-8', 4, '\x3c68313e'::bytea,
          'generated', now(), 'trizel.document.render/1') $$,
  '42501', null,
  'WR-03: and a handset cannot WRITE a tax-invoice document either, which is how a rendered invoice would otherwise arrive in a table it may not read from');

-- ════════════════════════════════════════ 7 · AT-SVC-014's ceiling refuses
set local role postgres;
select throws_ok(
  format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
             values (%L::uuid, %L::uuid, 'other', extensions.uuid_generate_v4(), 'application/pdf', 20971521, repeat('x',20971521)::bytea) $q$,
         makerkit.get_account_id_by_slug('ihlsp'), (select id from public.house_records where lr_number='BLIS/MAA/26/980001')),
  '23514', null,
  'CE-01: 20 MiB plus one byte is refused by CHECK — the store had no ceiling of any kind before migration 103');
select lives_ok(
  format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
             values (%L::uuid, %L::uuid, 'other', extensions.uuid_generate_v4(), 'application/pdf', 20971520, repeat('x',20971520)::bytea) $q$,
         makerkit.get_account_id_by_slug('ihlsp'), (select id from public.house_records where lr_number='BLIS/MAA/26/980001')),
  'CE-02: and 20 MiB exactly is accepted, so the boundary is where it says it is and not one byte lower');
select throws_ok(
  format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
             values (%L::uuid, %L::uuid, 'other', extensions.uuid_generate_v4(), 'application/x-msdownload', 2, '\x4d5a'::bytea) $q$,
         makerkit.get_account_id_by_slug('ihlsp'), (select id from public.house_records where lr_number='BLIS/MAA/26/980001')),
  '23514', null,
  'CE-03: an executable is refused by content type');
select lives_ok(
  format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
             values (%L::uuid, %L::uuid, 'other', extensions.uuid_generate_v4(), 'IMAGE/JPEG', 4, '\xffd8ffd9'::bytea) $q$,
         makerkit.get_account_id_by_slug('ihlsp'), (select id from public.house_records where lr_number='BLIS/MAA/26/980001')),
  'CE-04: while IMAGE/JPEG is accepted — the allow-list normalises case and parameters, so a browser''s own header is not a refusal');
select throws_ok(
  format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, render_version)
             values (%L::uuid, %L::uuid, 'other', extensions.uuid_generate_v4(), 'application/pdf', 9, '\x255044462d312e3478'::bytea, 'uploaded', now(), 'trizel.document.render/1') $q$,
         makerkit.get_account_id_by_slug('ihlsp'), (select id from public.house_records where lr_number='BLIS/MAA/26/980001')),
  '23514', null,
  'CE-05: an UPLOADED document may not claim a render version — 037 constrained the generated shape and left this half unstated');
select throws_ok(
  format($q$ insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes)
             values (extensions.uuid_generate_v4(), %L::uuid, %L::uuid, 500000000) $q$,
         makerkit.get_account_id_by_slug('ihlsp'), (select id from public.house_records where lr_number='BLIS/MAA/26/980001')),
  '23514', null,
  'CE-06: a chunked upload DECLARING 500 MB is refused before its first chunk is stored, which is the only refusal that costs nothing');
select lives_ok(
  format($q$ insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes)
             values (extensions.uuid_generate_v4(), %L::uuid, %L::uuid, 214000) $q$,
         makerkit.get_account_id_by_slug('ihlsp'), (select id from public.house_records where lr_number='BLIS/MAA/26/980001')),
  'CE-07: while 214 KB — the size of the real POD photo the 22-Aug device walkthrough uploaded — is accepted');

-- ════════════════════════════════════════ 8 · the customer's door is UNCHANGED
-- doc_generated_documents.test.sql DR-05 asserts a customer session cannot read public.lr_documents
-- at all. It must still be true, and it must still be true for the RIGHT reason: not because the
-- table is empty, and not because the portal broke. Both halves are asserted here.
set local role postgres;
select makerkit.authenticate_as('ih_cust');
select ok((select (public.refresh_portal_projection(r.customer_relationship_id))->>'shipments' = '1'
             from public.portal_customer_relationships() r),
  'CU-01: the customer refreshes its own slice, exactly as a portal page load does');
select is((select count(*)::int from public.lr_documents), 0,
  'CU-02: and still cannot read public.lr_documents at all — DR-05''s property, restated against a table that holds four rows');
select is((select available from public.portal_documents where kind='lr'), true,
  'CU-03: while its own lorry receipt IS offered through the portal projection, so CU-02 is isolation and not a broken customer');
select is((select convert_from(bytes,'UTF8') from public.portal_document_bytes((select id from public.portal_documents where kind='lr'))),
  '<h1>LR 980001</h1>',
  'CU-04: and the SECURITY DEFINER door still hands over the real bytes — migration 102''s restrictive policies are scoped to `authenticated` precisely so this keeps working');
select is((select available from public.portal_documents where kind='pod'), true,
  'CU-05: the POD too, which is the path the delivery module has always used');

set local role postgres;
select is((select count(*)::int from public.lr_documents where account_id = makerkit.get_account_id_by_slug('ihlsp')), 7,
  'CU-06: and postgres counts every row the assertions above refused — three seeded, one planted, three written by WR-02/CE-02/CE-04');

select * from finish();
ROLLBACK;
