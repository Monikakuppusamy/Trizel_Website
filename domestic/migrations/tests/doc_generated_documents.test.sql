-- ============================================================================
-- TRZ-DOC · generated documents · migration 037
-- docs/15 A.3 row P3 · go-live criterion 4's document half
-- ============================================================================
-- Migration 037 makes three claims. This file tests all three, in both directions.
--
--   1 · a generated document is DISTINGUISHABLE from an uploaded one and cannot exist without
--       saying when and from which template it was rendered
--   2 · regenerating is an UPDATE on the same row, so nothing is orphaned and the customer's link
--       keeps working — which needs an UPDATE policy that is still scoped to the account
--   3 · public.portal_documents.available becomes true for lr / mawb / tax_invoice ONLY from bytes
--       that exist, whoever refreshes the projection, and an UPLOADED document outranks a
--       GENERATED one of the same kind
--
-- and the negative half of 3, which is the one that matters most: when there are still no bytes,
-- the customer is told something ACCURATE. Migration 035 said "the printable lorry receipt is not
-- produced by the platform yet", which stopped being true the moment this lane shipped.
--
-- Fixtures are this file's own (pgTAP runs at clean-room step 6, the demo seed at step 8).
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(55);

-- ── fixtures · one carrier, two of its customers, one shipment each ─────────
select tests.create_supabase_user('d_ops',    'd_ops@test.com');
select tests.create_supabase_user('d_cust_a', 'd_cust_a@test.com');
select tests.create_supabase_user('d_cust_b', 'd_cust_b@test.com');
set local role postgres;
select public.create_team_account('DocLsp'::text,   tests.get_supabase_uid('d_ops'));
select public.create_team_account('DocCustA'::text, tests.get_supabase_uid('d_cust_a'));
select public.create_team_account('DocCustB'::text, tests.get_supabase_uid('d_cust_b'));
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('d_ops'),    makerkit.get_account_id_by_slug('doclsp'),   'owner'),
       (tests.get_supabase_uid('d_cust_a'), makerkit.get_account_id_by_slug('doccusta'), 'owner'),
       (tests.get_supabase_uid('d_cust_b'), makerkit.get_account_id_by_slug('doccustb'), 'owner')
on conflict do nothing;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('doclsp'), makerkit.get_account_id_by_slug('doccusta'), 'Doc Cust A', 'DOC-A'),
       (makerkit.get_account_id_by_slug('doclsp'), makerkit.get_account_id_by_slug('doccustb'), 'Doc Cust B', 'DOC-B');

-- 23 Aug (TRZ-MAS, AT-OPS-011): the MAWB is no longer part of this insert. Migration 090 refuses a
-- master shipment created with one, because assigning a MAWB is what generates the pre-alert and a
-- row inserted with a MAWB has no event explaining it. The number arrives through the same seed
-- entry point scripts/seed-demo.sql uses, which writes MAWB_ASSIGNED and its outbox row. Placed
-- BEFORE this file's house_records on purpose: those come next, so no PRE_ALERT_GENERATED is
-- emitted and this suite's document assertions see exactly the rows they saw before.
insert into public.master_shipments (account_id, flight_number, origin_location_id, destination_location_id, etd, atd)
values (makerkit.get_account_id_by_slug('doclsp'), 'DC-700',
        (select id from public.locations where location_code='MAA'), (select id from public.locations where location_code='BOM'),
        now() - interval '11 hours', now() - interval '9 hours');
select public.trz_seed_assign_mawb(makerkit.get_account_id_by_slug('doclsp'),
  (select id from public.master_shipments where flight_number='DC-700'), '098-70000001', null, now() - interval '9 hours');

-- A's shipment rides the MAWB and has been delivered, so all four document kinds are in play
insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignee_name,
    mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight, delivered_at, recipient_name)
select makerkit.get_account_id_by_slug('doclsp'), 'BLIS/MAA/26/970001', ms.id, cr.id, 'A Consignor', 'A Consignee',
       'air_d2d', 'prepaid', 'delivered', 'Tamil Nadu', 'Maharashtra', 4, 120, 130, now() - interval '2 hours', 'A Recipient'
from public.master_shipments ms, public.customer_relationships cr
where ms.flight_number='DC-700' and cr.customer_code='DOC-A';

-- B's shipment has no flight and no documents at all: the accurate-apology fixture, and the row
-- every isolation assertion is made against.
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
    mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared)
select makerkit.get_account_id_by_slug('doclsp'), 'BLIS/MAA/26/970002', cr.id, 'B Consignor', 'B Consignee',
       'air_a2a', 'prepaid', 'assigned', 'Tamil Nadu', 'Delhi', 2, 60
from public.customer_relationships cr where cr.customer_code='DOC-B';

-- ════════════════════════════════════════════════ 1 · provenance and shape
select has_column('public', 'lr_documents', 'origin',            'ST-01: lr_documents.origin exists');
select has_column('public', 'lr_documents', 'generated_at',      'ST-02: lr_documents.generated_at exists');
select has_column('public', 'lr_documents', 'document_number',   'ST-03: lr_documents.document_number exists');
select has_column('public', 'lr_documents', 'render_version',    'ST-04: lr_documents.render_version exists');
select has_column('public', 'lr_documents', 'source_invoice_id', 'ST-05: lr_documents.source_invoice_id exists');

select is((select column_default from information_schema.columns
            where table_schema='public' and table_name='lr_documents' and column_name='origin'), '''uploaded''::text',
  'ST-06: existing documents (the POD photos) default to uploaded, so 037 reclassifies nothing');

select is((select count(*)::int from pg_constraint
            where conrelid='public.lr_documents'::regclass and conname='lr_documents_origin_check'), 1,
  'ST-07: origin is constrained to uploaded | generated');

select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='lr_documents'), 3,
  'ST-08: lr_documents has select, insert and update policies — and still no delete policy');
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema='public' and table_name='lr_documents' and grantee='authenticated' and privilege_type='UPDATE'), 1,
  'ST-09: authenticated may UPDATE, which is what makes regeneration replace rather than duplicate');
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema='public' and table_name='lr_documents' and grantee='authenticated' and privilege_type='DELETE'), 0,
  'ST-10: and still may not DELETE — a document is replaced, never quietly removed');

select is((select count(*)::int from pg_trigger t join pg_class c on c.oid=t.tgrelid
            where c.relname='portal_documents' and t.tgname='portal_documents_bind_bytes' and not t.tgisinternal), 1,
  'ST-11: the projection carries the binding trigger');
select ok((select p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='portal_document_bind_bytes'),
  'ST-12: the binding runs SECURITY DEFINER — it must read LSP-owned bytes for a customer-owned row');
select ok((select 'search_path=' = any(p.proconfig) or exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
             from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='portal_document_bind_bytes'),
  'ST-13: with search_path pinned, as every definer function in this schema is');

-- a generated document must be reproducible
select throws_ok($$
  insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin)
  select makerkit.get_account_id_by_slug('doclsp'), hr.id, 'lr', extensions.uuid_generate_v4(), 'text/html', 3, 'abc'::bytea, 'generated'
  from public.house_records hr where hr.lr_number='BLIS/MAA/26/970001' $$,
  '23514', null,
  'ST-14: a generated document with no generated_at and no render_version is refused by CHECK, not merely discouraged');

select lives_ok($$
  insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, render_version, document_number)
  select makerkit.get_account_id_by_slug('doclsp'), hr.id, 'lr', '11111111-1111-4111-8111-000000000001'::uuid,
         'text/html; charset=utf-8', 21, '<h1>LR 970001</h1>'::bytea, 'generated', now(), 'trizel.document.render/1', 'BLIS/MAA/26/970001'
  from public.house_records hr where hr.lr_number='BLIS/MAA/26/970001' $$,
  'ST-15: one that says when and from what is accepted');

-- ════════════════════════════════ 2 · regeneration replaces, and stays scoped
select lives_ok($$
  insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, render_version, document_number)
  select makerkit.get_account_id_by_slug('doclsp'), hr.id, 'lr', '11111111-1111-4111-8111-000000000001'::uuid,
         'text/html; charset=utf-8', 29, '<h1>LR 970001 corrected</h1>'::bytea, 'generated', now(), 'trizel.document.render/1', 'BLIS/MAA/26/970001'
  from public.house_records hr where hr.lr_number='BLIS/MAA/26/970001'
  on conflict (account_id, operation_id) do update set bytes = excluded.bytes, byte_size = excluded.byte_size, generated_at = now() $$,
  'RG-01: the same operation_id upserts');
select is((select count(*)::int from public.lr_documents where operation_id='11111111-1111-4111-8111-000000000001'::uuid), 1,
  'RG-02: and leaves ONE row, so the previous bytes are replaced rather than orphaned');
select is((select byte_size from public.lr_documents where operation_id='11111111-1111-4111-8111-000000000001'::uuid), 29,
  'RG-03: carrying the corrected content');

-- the MAWB record and an issued-invoice copy, so every kind is exercised
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, render_version, document_number)
select makerkit.get_account_id_by_slug('doclsp'), hr.id, 'mawb', '11111111-1111-4111-8111-000000000002'::uuid,
       'text/html; charset=utf-8', 24, '<h1>MAWB 098-70000001</h1>'::bytea, 'generated', now(), 'trizel.document.render/1', '098-70000001'
from public.house_records hr where hr.lr_number='BLIS/MAA/26/970001';

-- the POD, uploaded by the delivery module exactly as it is today
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
select makerkit.get_account_id_by_slug('doclsp'), hr.id, 'pod_photo', extensions.uuid_generate_v4(), 'image/jpeg', 4, '\xffd8ffd9'::bytea
from public.house_records hr where hr.lr_number='BLIS/MAA/26/970001';

-- ═══════════════════════════════════════════ 3 · the projection binds to bytes
-- A customer session cannot read public.lr_documents (that is the point), so the ids the assertions
-- compare against are captured HERE, as postgres, before anyone authenticates as a customer.
create temporary table doc_rows as
  select operation_id, id from public.lr_documents
   where operation_id in ('11111111-1111-4111-8111-000000000001'::uuid, '11111111-1111-4111-8111-000000000002'::uuid);
grant select on doc_rows to authenticated;

select makerkit.authenticate_as('d_cust_a');
select ok((select (public.refresh_portal_projection(r.customer_relationship_id))->>'shipments' = '1'
             from public.portal_customer_relationships() r),
  'PB-01: the customer refreshes its own slice, as a page load does');

select is((select count(*)::int from public.portal_documents), 4,
  'PB-02: all four kinds the proposal names are listed, as before');
select is((select count(*)::int from public.portal_documents where available), 3,
  'PB-03: three now have bytes — the lorry receipt, the air waybill record and the POD');

select is((select available from public.portal_documents where kind='lr'), true, 'PB-04: the lorry receipt is available');
select is((select content_type from public.portal_documents where kind='lr'), 'text/html; charset=utf-8',
  'PB-05: as an A4 print page, and the content type says so');
select is((select byte_size from public.portal_documents where kind='lr'), 29,
  'PB-06: with the byte size of the row it actually points at');
select is((select unavailable_reason from public.portal_documents where kind='lr'), null,
  'PB-07: and nothing left to apologise for');
select is((select source_document_id from public.portal_documents where kind='lr'),
          (select id from doc_rows where operation_id='11111111-1111-4111-8111-000000000001'::uuid),
  'PB-08: pointing at the exact lr_documents row, not merely at something of that kind');

select is((select available from public.portal_documents where kind='mawb'), true, 'PB-09: the air waybill record is available');
select is((select available from public.portal_documents where kind='pod'),  true, 'PB-10: the POD path is untouched by 037');

-- the negative half: an invoice nobody has raised
select is((select available from public.portal_documents where kind='tax_invoice'), false,
  'PB-11: an uninvoiced shipment has no tax invoice');
select alike((select unavailable_reason from public.portal_documents where kind='tax_invoice'), '%once the shipment has been invoiced%',
  'PB-12: and says so in the customer''s own terms');
select unalike((select unavailable_reason from public.portal_documents where kind='tax_invoice'), '%not produced by the platform%',
  'PB-13: never claiming the platform cannot produce one');

-- ── the customer's door, on a real generated document ──────────────────────
select is((select kind from public.portal_document_bytes((select id from public.portal_documents where kind='lr'))), 'lr',
  'DR-01: the customer opens their own lorry receipt through the door 035 built');
select is((select convert_from(bytes, 'UTF8') from public.portal_document_bytes((select id from public.portal_documents where kind='lr'))),
  '<h1>LR 970001 corrected</h1>',
  'DR-02: and gets the real bytes, not a placeholder');
select is((select byte_size from public.portal_document_bytes((select id from public.portal_documents where kind='lr'))), 29,
  'DR-03: with the size the projection advertised');
select throws_ok(
  format($q$ select * from public.portal_document_bytes(%L::uuid) $q$, (select id from public.portal_documents where kind='tax_invoice')),
  'P0002', null,
  'DR-04: a document with no bytes is refused, never served as an empty file');

select is((select count(*)::int from public.lr_documents), 0,
  'DR-05: and the customer still cannot read public.lr_documents at all');

-- ── the customer next door ─────────────────────────────────────────────────
set local role postgres;
-- Scoped to THIS file's own shipment. pgTAP runs at clean-room step 6, before the demo seed, so
-- public.portal_documents is empty then — but a developer running this file against an
-- already-seeded database must get the same result, and an unscoped capture would pick up the
-- seeded portal customers' rows and return more than one row here.
create temporary table doc_ids as
  select pd.id, pd.kind from public.portal_documents pd
    join public.portal_shipments ps on ps.id = pd.portal_shipment_id
   where ps.lr_number = 'BLIS/MAA/26/970001' and pd.kind in ('lr','mawb');
grant select on doc_ids to authenticated;
select makerkit.authenticate_as('d_cust_b');
select ok((select (public.refresh_portal_projection(r.customer_relationship_id))->>'shipments' = '1'
             from public.portal_customer_relationships() r),
  'NX-01: customer B has a projection of its own');
select is((select count(*)::int from public.portal_documents where available), 0,
  'NX-02: with nothing available — B''s shipment has no documents');
select alike((select unavailable_reason from public.portal_documents where kind='mawb'), '%once the shipment is on a flight%',
  'NX-03: and an air waybill that cannot exist yet says exactly that');
select alike((select unavailable_reason from public.portal_documents where kind='lr'), '%has not been generated yet%',
  'NX-04: while a lorry receipt, which CAN be produced, says it has not been — the 035 wording that stopped being true');
select throws_ok(
  format($q$ select * from public.portal_document_bytes(%L::uuid) $q$, (select id from doc_ids where kind='lr')),
  '42501', null,
  'NX-05: naming customer A''s document by its exact id is refused, not merely empty');
select is((select count(*)::int from public.portal_documents where portal_shipment_id in
            (select id from public.portal_shipments where lr_number='BLIS/MAA/26/970001')), 0,
  'NX-06: A''s documents are not in B''s read model at all');

-- ── an uploaded scan outranks the generated record ─────────────────────────
set local role postgres;
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, document_number)
select makerkit.get_account_id_by_slug('doclsp'), hr.id, 'mawb', '11111111-1111-4111-8111-000000000003'::uuid,
       'application/pdf', 9, '%PDF-1.4x'::bytea, 'uploaded', '098-70000001'
from public.house_records hr where hr.lr_number='BLIS/MAA/26/970001';
create temporary table scan_row as
  select id from public.lr_documents where operation_id='11111111-1111-4111-8111-000000000003'::uuid;
grant select on scan_row to authenticated;

select makerkit.authenticate_as('d_cust_a');
select ok((select (public.refresh_portal_projection(r.customer_relationship_id)) is not null
             from public.portal_customer_relationships() r), 'UP-01: refresh after the scan is uploaded');
select is((select content_type from public.portal_documents where kind='mawb'), 'application/pdf',
  'UP-02: the airline''s own copy replaces Trizel''s record the moment it exists');
select is((select byte_size from public.portal_documents where kind='mawb'), 9, 'UP-03: with the scan''s bytes behind it');
select is((select source_document_id from public.portal_documents where kind='mawb'),
          (select id from scan_row),
  'UP-04: pointing at the uploaded row, not the generated one');
select is((select content_type from public.portal_documents where kind='lr'), 'text/html; charset=utf-8',
  'UP-05: and the other kinds are unaffected by the preference');

set local role postgres;
delete from public.lr_documents where operation_id='11111111-1111-4111-8111-000000000003'::uuid;
select makerkit.authenticate_as('d_cust_a');
select ok((select (public.refresh_portal_projection(r.customer_relationship_id)) is not null
             from public.portal_customer_relationships() r), 'UP-06: refresh after the scan is withdrawn');
select is((select content_type from public.portal_documents where kind='mawb'), 'text/html; charset=utf-8',
  'UP-07: Trizel''s record comes back rather than the customer losing the document entirely');

-- ── withdrawing the generated document ─────────────────────────────────────
set local role postgres;
delete from public.lr_documents where operation_id='11111111-1111-4111-8111-000000000001'::uuid;
select makerkit.authenticate_as('d_cust_a');
select ok((select (public.refresh_portal_projection(r.customer_relationship_id)) is not null
             from public.portal_customer_relationships() r), 'WD-01: refresh after the receipt is removed');
select is((select available from public.portal_documents where kind='lr'), false,
  'WD-02: the projection follows the bytes down as well as up');
select alike((select unavailable_reason from public.portal_documents where kind='lr'), '%has not been generated yet%',
  'WD-03: with the accurate sentence back');
select is((select source_document_id from public.portal_documents where kind='lr'), null,
  'WD-04: and no dangling pointer left behind');

-- ── the binding is the ONLY way availability becomes true ──────────────────
set local role postgres;
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='portal_documents' and cmd in ('INSERT','UPDATE','ALL')), 0,
  'ON-01: nothing may write public.portal_documents through a policy — the projector and this trigger are the only writers');
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema='public' and table_name='portal_documents' and grantee='authenticated'
              and privilege_type in ('INSERT','UPDATE','DELETE')), 0,
  'ON-02: and authenticated holds no write grant on it either');

select * from finish();
ROLLBACK;
