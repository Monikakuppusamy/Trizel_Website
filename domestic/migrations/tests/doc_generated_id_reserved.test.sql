-- ============================================================================
-- dom173 · TRZ-203 · a version-5 operation id on lr_documents belongs to the generated document it names · pgTAP
-- ============================================================================
-- THE CLAIM. A generated document's operation id is a version-5 UUID computed from what it is a document OF (documentOperationId: the
-- kind and the house record, and a credit note's own number). dom173 makes that id the document's alone: a row of public.lr_documents may
-- hold a version-5 operation id only if it is a generated row AND the id is exactly the one its own kind, house record and number compute.
-- So no seat, and no other writer, can put a row of its own at the id a document will be stored at. Before, the application's photo route
-- and a direct INSERT (kinds other, lr, mawb, signature, and pod_photo for the seven roles dom130 admits) could, and every later store of
-- that document was refused until someone with database access moved the row.
--
-- WHAT IS PROVED, in six groups.
--   GN  the documents the application really stores are admitted, at the ids it really computes: lr, mawb, tax_invoice and credit_note,
--       the statement store() runs for a regeneration, and a generated row at an id that is not version 5 (every older fixture).
--   SQ  everything else at such an id is refused with 23514 and the constraint's name: a row of any other kind, a row of the right kind
--       for another house record, an UPLOADED row at the document's own id, a credit note with no number or another number, the same id
--       spelled with upper case, braces or no hyphens (all of which Postgres reads as one uuid), by a seat and by the table owner, on
--       INSERT and on UPDATE (a re-key onto the id, a re-kind of a stored document, a renumbered credit note).
--   OK  ids a client chooses are untouched: random version-4 ids of every kind, the shape the handset makes, a delivery seat's photo.
--   LG  what a NOT VALID constraint does to a row that already breaks the rule: the state a database is in if someone adds the rule NOT
--       VALID by hand over such a row (the migration file never leaves it: it adds the constraint with every row checked or not at all,
--       and its header says not to leave one standing, which is what this group shows the reason for). The row stays, every UPDATE of it
--       is refused until it is given another operation id (the remedy of ADR-014 decision 3), and the constraint validates once it has
--       been. That the FILE stops over such a row, with what message and leaving what behind, is measured in
--       documentService.integration.test.ts and docRoutes.integration.test.ts.
--   SH  the shape: the namespace, the credit note branch and IS NOT DISTINCT FROM, which is what keeps a NULL from passing.
--   RE  the migration FILE itself, run again over the constraint it left: it applies, leaves one validated constraint, and the rule is in
--       force afterwards. It is safe to run twice.
--
-- THE NULL TRAP. A CHECK passes when its expression is NULL. A credit note with no document_number makes the computed id NULL, and a plain
-- equality against it is NULL, so the row would be admitted at a version-5 id of its choosing. SQ-09 is that case, and SH-02 pins the
-- operator that closes it.
--
-- ORDER OF REFUSALS. Row level security is evaluated before a CHECK, so a seat the dom130 or dom102 gates refuse still gets 42501 and
-- never reaches this rule; the seats below are ones those gates admit, which is what makes 23514 the answer they get.
--
-- Everything is this file's own, in one transaction, rolled back. LR numbers come from the 86xxxx pgTAP-only range. The LG group drops
-- and re-adds the constraint INSIDE the transaction, so nothing outside it ever sees the constraint absent.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(43);

select tests.create_supabase_user('rs_owner',    'rs_owner@test.com');
select tests.create_supabase_user('rs_driver',   'rs_driver@test.com');
select tests.create_supabase_user('rs_delivery', 'rs_delivery@test.com');
select tests.create_supabase_user('rs_money',    'rs_money@test.com');
set local role postgres;
select public.create_team_account('Rs Reserve'::text, tests.get_supabase_uid('rs_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rs_driver'),   makerkit.get_account_id_by_slug('rs-reserve'), 'lsp_driver'),
  (tests.get_supabase_uid('rs_delivery'), makerkit.get_account_id_by_slug('rs-reserve'), 'lsp_delivery_staff'),
  (tests.get_supabase_uid('rs_money'),    makerkit.get_account_id_by_slug('rs-reserve'), 'lsp_accounts')
on conflict do nothing;

-- two lorry receipts: lr1 is where genuine documents are stored, lr2 is where squatters are aimed
insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status,
    origin_state, destination_state, declared_pieces, gross_weight_declared)
select makerkit.get_account_id_by_slug('rs-reserve'), n, 'Rs Consignor', 'Rs Consignee', 'air_d2d', 'prepaid', 'delivered',
       'Tamil Nadu', 'Karnataka', 1, 1
  from (values ('RS/MAA/26/860201'), ('RS/MAA/26/860202')) as t(n);

-- every id is computed here exactly as documentOperationId computes it: uuidv5 over the fixed namespace of "kind:house record" (a credit
-- note adds ":" and its own number)
create temporary table rs_ids as
select a.id as account_id, h1.id as lr1, h2.id as lr2,
       extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'lr:'          || h1.id::text) as op1_lr,
       extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'mawb:'        || h1.id::text) as op1_mawb,
       extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'tax_invoice:' || h1.id::text) as op1_tax,
       extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'credit_note:' || h1.id::text || ':RS/CN/1') as op1_cn,
       extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'lr:'          || h2.id::text) as op2_lr,
       extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'mawb:'        || h2.id::text) as op2_mawb,
       extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'tax_invoice:' || h2.id::text) as op2_tax,
       extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23'::uuid, 'credit_note:' || h2.id::text || ':RS/CN/2') as op2_cn
  from public.accounts a
  join public.house_records h1 on h1.account_id = a.id and h1.lr_number = 'RS/MAA/26/860201'
  join public.house_records h2 on h2.account_id = a.id and h2.lr_number = 'RS/MAA/26/860202'
 where a.id = makerkit.get_account_id_by_slug('rs-reserve');
grant select on rs_ids to authenticated;

-- ═════════ FIX · the fixtures are real, or nothing below proves anything ═════════
select is((select count(*)::int from pg_constraint
            where conrelid = 'public.lr_documents'::regclass and conname = 'lr_documents_generated_id_reserved' and contype = 'c'), 1,
  'FIX-01: public.lr_documents carries one CHECK constraint named lr_documents_generated_id_reserved');
select is((select convalidated from pg_constraint
            where conrelid = 'public.lr_documents'::regclass and conname = 'lr_documents_generated_id_reserved'), true,
  'FIX-02: and it is validated, because no row of this build already breaks it (a database that has one cannot take dom173 at all until that row is re-keyed; LG shows what a constraint added NOT VALID by hand does)');
select is((select count(*)::int from public.accounts_memberships where account_id = makerkit.get_account_id_by_slug('rs-reserve')), 4,
  'FIX-03: four seats, one role each: owner, lsp_driver, lsp_delivery_staff, lsp_accounts');
select is((select substr(op1_lr::text, 15, 1) || substr(extensions.uuid_generate_v4()::text, 15, 1) from rs_ids), '54',
  'FIX-04: the version digit is the 15th character of the text form: 5 for a computed id and 4 for a random one, which is what the constraint reads');

-- ═════════ SH · the shape of the constraint ═════════
select is((select pg_get_constraintdef(oid) like '%7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23%'
             from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = 'lr_documents_generated_id_reserved'), true,
  'SH-01: it computes the id with the namespace documentService.ts fixes forever (DOC_NAMESPACE)');
select is((select pg_get_constraintdef(oid) ~* 'not \(operation_id is distinct from'
             from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = 'lr_documents_generated_id_reserved'), true,
  'SH-02: the comparison is IS NOT DISTINCT FROM (Postgres stores it as NOT (a IS DISTINCT FROM b)), so a NULL computed id, a credit note with no number, is a refusal and not a pass');
select is((select pg_get_constraintdef(oid) like '%credit_note:%'
             from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = 'lr_documents_generated_id_reserved'), true,
  'SH-03: it has the credit note branch, whose id also carries the credit note''s own number');

-- ═════════ GN · what the application really stores is admitted ═════════
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, document_number, render_version)
                   select account_id, lr1, 'lr', op1_lr, 'text/html; charset=utf-8', 4, '\x3c68313e'::bytea, 'generated', now(), 'RS/MAA/26/860201', 'trizel.document.render/1' from rs_ids $$,
  'GN-01: a generated lorry receipt at documentOperationId(lr, house record) is admitted');
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, document_number, render_version)
                   select account_id, lr1, 'mawb', op1_mawb, 'text/html; charset=utf-8', 4, '\x3c68313e'::bytea, 'generated', now(), '098-00000001', 'trizel.document.render/1' from rs_ids $$,
  'GN-02: and a generated air waybill copy at documentOperationId(mawb, house record)');
select makerkit.authenticate_as('rs_money');
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, document_number, render_version)
                   select account_id, lr1, 'tax_invoice', op1_tax, 'text/html; charset=utf-8', 4, '\x3c68313e'::bytea, 'generated', now(), 'RS/INV/1', 'trizel.document.render/1' from rs_ids $$,
  'GN-03: and a generated tax invoice, filed by a seat that holds a money permission, at documentOperationId(tax_invoice, house record)');
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, document_number, render_version)
                   select account_id, lr1, 'credit_note', op1_cn, 'text/html; charset=utf-8', 4, '\x3c68313e'::bytea, 'generated', now(), 'RS/CN/1', 'trizel.document.render/1' from rs_ids $$,
  'GN-04: and a generated credit note at the id that also carries its own number');
select makerkit.authenticate_as('rs_driver');
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, document_number, render_version)
                   select account_id, lr1, 'lr', op1_lr, 'text/html; charset=utf-8', 9, '\x3c68313e3c2f68313e'::bytea, 'generated', now(), 'RS/MAA/26/860201', 'trizel.document.render/1' from rs_ids
                   on conflict (account_id, operation_id) do update set byte_size = excluded.byte_size, bytes = excluded.bytes, generated_at = now()
                   where lr_documents.kind = excluded.kind and lr_documents.house_record_id = excluded.house_record_id $$,
  'GN-05: the statement documentService.store() runs for a regeneration, as a driver (who renders lorry receipts), is admitted');
set local role postgres;
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, document_number, render_version)
                   select account_id, lr1, 'other', '22222222-2222-4222-8222-0000000000aa'::uuid, 'text/html; charset=utf-8', 4, '\x3c68313e'::bytea, 'generated', now(), 'RS/FIXTURE', 'trizel.document.render/1' from rs_ids $$,
  'GN-06: a generated row at an id that is not version 5 is admitted, as every older fixture and seed has it');

-- ═════════ SQ · everything else at such an id is refused ═════════
select throws_ok(format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                            select account_id, lr2, %L, op2_tax, 4, '\xffd8ffd9'::bytea from rs_ids $q$, 'pod_photo'),
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-01: a pod_photo at the id a tax invoice will be stored at is refused, by the table owner too');
select throws_ok(format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                            select account_id, lr2, %L, op2_tax, 4, '\xffd8ffd9'::bytea from rs_ids $q$, 'signature'),
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-02: a signature, the same');
select throws_ok(format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                            select account_id, lr2, %L, op2_tax, 4, '\xffd8ffd9'::bytea from rs_ids $q$, 'other'),
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-03: a document of kind other, the same');
select throws_ok(format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                            select account_id, lr2, %L, op2_tax, 4, '\xffd8ffd9'::bytea from rs_ids $q$, 'lr'),
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-04: a lorry receipt of its own at the tax invoice''s id, the same');
select throws_ok(format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                            select account_id, lr2, %L, op2_tax, 4, '\xffd8ffd9'::bytea from rs_ids $q$, 'mawb'),
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-05: an air waybill copy of its own at the tax invoice''s id, the same');
select throws_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes, origin, generated_at, render_version)
                    select account_id, lr2, 'other', op2_tax, 4, '\xffd8ffd9'::bytea, 'generated', now(), 'trizel.document.render/1' from rs_ids $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-06: a row that CLAIMS to be generated does not get through by saying so: its id is not the one its kind and house record compute');
select throws_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes, origin, generated_at, document_number, render_version)
                    select account_id, lr1, 'tax_invoice', op2_tax, 4, '\xffd8ffd9'::bytea, 'generated', now(), 'RS/INV/2', 'trizel.document.render/1' from rs_ids $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-07: the right kind at the right id but filed against ANOTHER lorry receipt is refused: the id names one house record');
select throws_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                    select account_id, lr2, 'lr', op2_lr, 4, '\xffd8ffd9'::bytea from rs_ids $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-08: an UPLOADED row of the right kind and house record at the document''s own id is refused too: a version-5 id is a generated row''s');
select throws_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes, origin, generated_at, render_version)
                    select account_id, lr2, 'credit_note', op2_cn, 4, '\xffd8ffd9'::bytea, 'generated', now(), 'trizel.document.render/1' from rs_ids $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-09: a credit note with NO number cannot take the credit note id: the NULL does not pass');
select throws_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes, origin, generated_at, document_number, render_version)
                    select account_id, lr2, 'credit_note', op2_cn, 4, '\xffd8ffd9'::bytea, 'generated', now(), 'RS/CN/OTHER', 'trizel.document.render/1' from rs_ids $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-10: and a credit note under another number cannot either');
select throws_ok(format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                            select account_id, lr2, 'other', %L::uuid, 4, '\xffd8ffd9'::bytea from rs_ids $q$, upper((select op2_tax::text from rs_ids))),
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-11: the same id in upper case is the same uuid and is refused');
select throws_ok(format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                            select account_id, lr2, 'other', %L::uuid, 4, '\xffd8ffd9'::bytea from rs_ids $q$, '{' || (select op2_tax::text from rs_ids) || '}'),
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-12: in braces, the same');
select throws_ok(format($q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                            select account_id, lr2, 'other', %L::uuid, 4, '\xffd8ffd9'::bytea from rs_ids $q$, replace((select op2_tax::text from rs_ids), '-', '')),
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-13: with the hyphens left out, the same');
select makerkit.authenticate_as('rs_delivery');
select throws_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                    select account_id, lr2, 'pod_photo', op2_lr, 4, '\xffd8ffd9'::bytea from rs_ids $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-14: delivery staff, whom dom130 ADMITS for a pod_photo (shipments.deliver), are refused at a lorry receipt''s id: this is what the photo route did');
select makerkit.authenticate_as('rs_driver');
select throws_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                    select account_id, lr2, 'other', op2_tax, 4, '\xffd8ffd9'::bytea from rs_ids $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-15: a driver, whom nothing in the policies refuses for a document of kind other, is refused at a tax invoice''s id');
set local role postgres;
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes, uploaded_by)
select account_id, lr2, 'other', '33333333-3333-4333-8333-0000000000bb'::uuid, 4, '\xffd8ffd9'::bytea, tests.get_supabase_uid('rs_driver') from rs_ids;
select makerkit.authenticate_as('rs_driver');
select throws_ok($$ update public.lr_documents set operation_id = (select op2_tax from rs_ids)
                     where operation_id = '33333333-3333-4333-8333-0000000000bb'::uuid $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-16: a seat cannot re-key a row of its own onto a document''s id by UPDATE either');
set local role postgres;
select throws_ok($$ update public.lr_documents set kind = 'other' where operation_id = (select op1_lr from rs_ids) $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-17: a stored generated document cannot be re-kinded: its id would no longer be the one its kind computes');
select throws_ok($$ update public.lr_documents set document_number = 'RS/CN/CHANGED' where operation_id = (select op1_cn from rs_ids) $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'SQ-18: nor can a stored credit note be renumbered');

-- ═════════ OK · ids a client chooses are untouched ═════════
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                   select account_id, lr2, k, extensions.uuid_generate_v4(), 4, '\xffd8ffd9'::bytea
                     from rs_ids, unnest(array['pod_photo','signature','other','lr','mawb']) as k $$,
  'OK-01: random version-4 ids are admitted for every kind a client files');
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                   select account_id, lr2, 'pod_photo', 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'::uuid, 4, '\xffd8ffd9'::bytea from rs_ids $$,
  'OK-02: and the shape the handset makes (queue.ts uuid(): version 4, variant 8 to b)');
select makerkit.authenticate_as('rs_delivery');
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                   select account_id, lr2, 'pod_photo', 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e'::uuid, 4, '\xffd8ffd9'::bytea from rs_ids $$,
  'OK-03: a delivery seat files its proof of delivery at its own id exactly as before');
set local role postgres;

-- ═════════ LG · what a NOT VALID constraint, added by hand over a row that already breaks the rule, does ═════════
create temporary table rs_def as
  select pg_get_constraintdef(oid) as def from pg_constraint
   where conrelid = 'public.lr_documents'::regclass and conname = 'lr_documents_generated_id_reserved';
alter table public.lr_documents drop constraint if exists lr_documents_generated_id_reserved;
-- the state a row filed ahead of its document leaves behind: a pod_photo at an air waybill copy's id (a slot no SQ case aimed at)
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
select account_id, lr2, 'pod_photo', op2_mawb, 4, '\xffd8ffd9'::bytea from rs_ids;
select lives_ok($$ do $x$ begin
                     execute format('alter table public.lr_documents add constraint lr_documents_generated_id_reserved %s not valid', (select def from rs_def));
                   end $x$ $$,
  'LG-01: the rule can be added NOT VALID by hand over a row that already breaks it: the row stays and nothing new may');
select is((select convalidated from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = 'lr_documents_generated_id_reserved'), false,
  'LG-02: the constraint says so: it is not validated');
select throws_ok($$ update public.lr_documents set byte_size = byte_size where operation_id = (select op2_mawb from rs_ids) $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'LG-03: every UPDATE of that row is refused until it is given another operation id, whatever column the statement names');
select lives_ok($$ update public.lr_documents set operation_id = extensions.uuid_generate_v4() where operation_id = (select op2_mawb from rs_ids) $$,
  'LG-04: the remedy ADR-014 decision 3 gives (a fresh operation id) is admitted, and keeps the row as evidence');
select lives_ok($$ alter table public.lr_documents validate constraint lr_documents_generated_id_reserved $$,
  'LG-05: and the constraint then validates');
select is((select convalidated from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = 'lr_documents_generated_id_reserved'), true,
  'LG-06: validated again');

-- ═════════ RE · the migration file itself, run again ═════════
-- The LG group copied the constraint's definition out of the catalogue. This runs the file, over the constraint it left and over a table
-- that holds no row which breaks it (LG-04 gave the last one another operation id). That it STOPS over a row that does is measured in
-- documentService.integration.test.ts, and with real psql in docRoutes.integration.test.ts.
\ir ../../../apps/web/supabase/migrations/20260823200113_dom173_reserve_generated_document_ids.sql
select is((select count(*)::int || ' ' || bool_and(convalidated)::text from pg_constraint where conrelid = 'public.lr_documents'::regclass and conname = 'lr_documents_generated_id_reserved'), '1 true',
  'RE-01: run again, the file applies and leaves one validated constraint: it is safe to run twice');
select lives_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, origin, generated_at, document_number, render_version)
                   select account_id, lr2, 'lr', op2_lr, 'text/html; charset=utf-8', 4, '\x3c68313e'::bytea, 'generated', now(), 'RS/MAA/26/860202', 'trizel.document.render/1' from rs_ids $$,
  'RE-02: a generated document is still admitted at its own id after the re-run');
select throws_ok($$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
                    select account_id, lr2, 'other', op2_tax, 4, '\xffd8ffd9'::bytea from rs_ids $$,
  '23514', 'new row for relation "lr_documents" violates check constraint "lr_documents_generated_id_reserved"',
  'RE-03: and the rule is in force after the re-run');

select * from finish();
ROLLBACK;
