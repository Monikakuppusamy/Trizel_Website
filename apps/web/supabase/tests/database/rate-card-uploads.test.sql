BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(48);

-- ============================================================
-- TRZ-356 · 20261116130000_rate_card_uploads.sql: who may record, read and update a rate-card upload.
--
--   * a member of the account, and an active vendor of it (through the vendor's team account), may record an
--     upload into it and its cards; someone with neither may not, and reads none of them;
--   * the uploader and the account's staff seats read an upload, its cards and its file; nobody else does: a second
--     vendor of the same host, and a guest seat on the host (customer, vendor, partner, subcontractor, shipper_*),
--     read nothing they did not upload themselves, in the tables and in the bucket;
--   * an update changes only the status columns: account, uploader, file and card payload cannot be rewritten;
--   * nobody deletes or truncates them; the bucket is private.
-- The whole file is one transaction and rolls back.
-- ============================================================

-- PART 1: STRUCTURE

select ok(
  (select bool_and(c.relrowsecurity) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relname in ('rate_card_uploads', 'rate_card_upload_items')),
  'RU-01: row level security is enabled on both tables');

select is(
  (select count(*)::int from (values ('anon'), ('authenticated')) r(role)
    cross join (values ('public.rate_card_uploads'), ('public.rate_card_upload_items')) t(tbl)
    where has_table_privilege(r.role, t.tbl, 'TRUNCATE') or has_table_privilege(r.role, t.tbl, 'DELETE')),
  0,
  'RU-02: neither anon nor authenticated may DELETE or TRUNCATE either table');

select is(
  (select array_agg(column_name::text order by column_name::text) from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'rate_card_uploads' and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  array['completed_at', 'failed_cards', 'last_error', 'status', 'succeeded_cards', 'total_cards', 'updated_at'],
  'RU-03: on rate_card_uploads, authenticated may UPDATE the status columns only');

select is(
  (select array_agg(column_name::text order by column_name::text) from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'rate_card_upload_items' and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  array['attempts', 'last_error', 'rate_card_id', 'status', 'updated_at'],
  'RU-04: on rate_card_upload_items, authenticated may UPDATE the status columns only');

select is((select public from storage.buckets where id = 'rate-card-uploads'), false,
  'RU-05: the rate-card-uploads bucket is private');

-- PART 2: FIXTURE · a shipper with a member, a vendor LSP with an active relationship, and an outsider

select tests.create_supabase_user('ru_shipper',  'ru-shipper@test.dev');
select tests.create_supabase_user('ru_member',   'ru-member@test.dev');
select tests.create_supabase_user('ru_vendor',   'ru-vendor@test.dev');
select tests.create_supabase_user('ru_outsider', 'ru-outsider@test.dev');

set local role service_role;
select public.create_team_account('RU Shipper', tests.get_supabase_uid('ru_shipper'), 'ru-shipper');
select public.create_team_account('RU Vendor LSP', tests.get_supabase_uid('ru_vendor'), 'ru-vendor-lsp');
select public.create_team_account('RU Outsider', tests.get_supabase_uid('ru_outsider'), 'ru-outsider');
set local role postgres;

insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('ru_member'), makerkit.get_account_id_by_slug('ru-shipper'), 'member');

insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name, vendor_status)
values (makerkit.get_account_id_by_slug('ru-shipper'), makerkit.get_account_id_by_slug('ru-vendor-lsp'), 'RU Vendor', 'active');

-- PART 3: WHO MAY RECORD AN UPLOAD INTO THE SHIPPER

select makerkit.authenticate_as('ru_member');
select lives_ok(
  $$ insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, total_cards)
     values ('ab000000-0000-4000-8000-000000000001', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'member.csv', 1) $$,
  'RU-06: a member of the shipper records an upload into it');
select lives_ok(
  $$ insert into public.rate_card_upload_items (upload_id, card_index, card_name, payload)
     values ('ab000000-0000-4000-8000-000000000001', 0, 'Card 0', '{"rateCardName":"Card 0"}') $$,
  'RU-07: and its cards');

select makerkit.authenticate_as('ru_vendor');
select lives_ok(
  $$ insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, total_cards)
     values ('ab000000-0000-4000-8000-000000000002', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'vendor.csv', 1) $$,
  'RU-08: an active vendor of the shipper, through its LSP team account, records an upload into it');
select is((select count(*)::int from public.rate_card_uploads where id = 'ab000000-0000-4000-8000-000000000002'), 1,
  'RU-09: and reads its own upload back');

select makerkit.authenticate_as('ru_outsider');
select throws_ok(
  $$ insert into public.rate_card_uploads (account_id, uploaded_by, file_name)
     values (makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'outsider.csv') $$,
  '42501', null,
  'RU-10: a user who is neither a member nor a vendor of the shipper may not record an upload into it');
select throws_ok(
  $$ insert into public.rate_card_uploads (account_id, uploaded_by, file_name)
     values (makerkit.get_account_id_by_slug('ru-outsider'), tests.get_supabase_uid('ru_member'), 'forged.csv') $$,
  '42501', null,
  'RU-11: nor record an upload in someone else''s name, even into its own account');
select is((select count(*)::int from public.rate_card_uploads), 0,
  'RU-12: and reads none of the shipper''s uploads');
select is((select count(*)::int from public.rate_card_upload_items), 0,
  'RU-13: nor their cards');

-- PART 4: UPDATES CHANGE STATUS ONLY

select makerkit.authenticate_as('ru_shipper');
select is((select count(*)::int from public.rate_card_uploads), 2,
  'RU-14: a member of the shipper reads every upload into it, its own and the vendor''s');
select lives_ok(
  $$ update public.rate_card_uploads set status = 'completed', succeeded_cards = 1
      where id = 'ab000000-0000-4000-8000-000000000001' $$,
  'RU-15: a member updates an upload''s status');
select throws_ok(
  $$ update public.rate_card_uploads set account_id = makerkit.get_account_id_by_slug('ru-vendor-lsp')
      where id = 'ab000000-0000-4000-8000-000000000001' $$,
  '42501', null,
  'RU-16: but cannot move an upload to another account');
select throws_ok(
  $$ update public.rate_card_upload_items set payload = '{"rateCardName":"Rewritten"}'
      where upload_id = 'ab000000-0000-4000-8000-000000000001' $$,
  '42501', null,
  'RU-17: nor rewrite a recorded card');

select makerkit.authenticate_as('ru_outsider');
update public.rate_card_uploads set status = 'failed';
set local role postgres;
select is((select count(*)::int from public.rate_card_uploads where status = 'failed'), 0,
  'RU-18: an outsider''s update changes no upload');

-- PART 5: A SECOND VENDOR AND THE GUEST SEATS ON THE SAME HOST READ NOTHING THAT IS NOT THEIR OWN

-- Test-database compensation, as invoices-storage-isolation.test.sql does it: a real Supabase project already has row
-- level security on storage.objects and table grants on it to authenticated and service_role, so there this block does
-- nothing. The clean-room shim carries neither. Rolled back with the transaction.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'storage.objects'::regclass) then
    alter table storage.objects enable row level security;
  end if;
  if not has_table_privilege('authenticated', 'storage.objects', 'select') then
    grant select, insert, update, delete on storage.objects to authenticated;
  end if;
end
$$;

-- the fixture: a second active vendor of the shipper (through its own team account), one guest seat per outside role
-- on the shipper account, and a staff seat of an LSP role
select tests.create_supabase_user('ru_vendor2',    'ru-vendor2@test.dev');
select tests.create_supabase_user('ru_g_vendor',   'ru-g-vendor@test.dev');
select tests.create_supabase_user('ru_g_customer', 'ru-g-customer@test.dev');
select tests.create_supabase_user('ru_g_partner',  'ru-g-partner@test.dev');
select tests.create_supabase_user('ru_g_subcon',   'ru-g-subcon@test.dev');
select tests.create_supabase_user('ru_g_shipfin',  'ru-g-shipfin@test.dev');
select tests.create_supabase_user('ru_ops',        'ru-ops@test.dev');

set local role service_role;
select public.create_team_account('RU Vendor2 LSP', tests.get_supabase_uid('ru_vendor2'), 'ru-vendor2-lsp');
set local role postgres;

insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name, vendor_status)
values (makerkit.get_account_id_by_slug('ru-shipper'), makerkit.get_account_id_by_slug('ru-vendor2-lsp'), 'RU Vendor 2', 'active');

insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('ru_g_vendor'),   makerkit.get_account_id_by_slug('ru-shipper'), 'vendor'),
       (tests.get_supabase_uid('ru_g_customer'), makerkit.get_account_id_by_slug('ru-shipper'), 'customer'),
       (tests.get_supabase_uid('ru_g_partner'),  makerkit.get_account_id_by_slug('ru-shipper'), 'partner'),
       (tests.get_supabase_uid('ru_g_subcon'),   makerkit.get_account_id_by_slug('ru-shipper'), 'subcontractor'),
       (tests.get_supabase_uid('ru_g_shipfin'),  makerkit.get_account_id_by_slug('ru-shipper'), 'shipper_finance_controller'),
       (tests.get_supabase_uid('ru_ops'),        makerkit.get_account_id_by_slug('ru-shipper'), 'lsp_operations_manager');

-- a card for the first vendor's upload, and an upload, a card and a file of the guest vendor seat's own
select makerkit.authenticate_as('ru_vendor');
insert into public.rate_card_upload_items (upload_id, card_index, card_name, payload)
values ('ab000000-0000-4000-8000-000000000002', 0, 'Vendor card', '{"rateCardName":"Vendor card"}');

select makerkit.authenticate_as('ru_g_vendor');
insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, total_cards)
values ('ab000000-0000-4000-8000-000000000003', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'guest.csv', 1);
insert into public.rate_card_upload_items (upload_id, card_index, card_name, payload)
values ('ab000000-0000-4000-8000-000000000003', 0, 'Guest card', '{"rateCardName":"Guest card"}');

-- one file per upload, owned by the user who put it there (the storage API stamps the owner)
set local role postgres;
insert into storage.objects (bucket_id, name, owner)
values ('rate-card-uploads', makerkit.get_account_id_by_slug('ru-shipper')::text || '/ab000000-0000-4000-8000-000000000001/member.csv', tests.get_supabase_uid('ru_member')),
       ('rate-card-uploads', makerkit.get_account_id_by_slug('ru-shipper')::text || '/ab000000-0000-4000-8000-000000000002/vendor.csv', tests.get_supabase_uid('ru_vendor')),
       ('rate-card-uploads', makerkit.get_account_id_by_slug('ru-shipper')::text || '/ab000000-0000-4000-8000-000000000003/guest.csv', tests.get_supabase_uid('ru_g_vendor'));

-- what a seat reads: uploads, cards, files
create function pg_temp.ru_reads() returns int[] language sql stable as $$
  select array[
    (select count(*)::int from public.rate_card_uploads),
    (select count(*)::int from public.rate_card_upload_items),
    (select count(*)::int from storage.objects where bucket_id = 'rate-card-uploads')];
$$;
grant execute on function pg_temp.ru_reads() to authenticated;

-- the second vendor
select makerkit.authenticate_as('ru_vendor2');
select is(pg_temp.ru_reads(), array[0, 0, 0],
  'RU-19: a second active vendor of the same shipper reads no upload, no card and no file of anyone else');

-- the guest seats
select makerkit.authenticate_as('ru_g_customer');
select is(pg_temp.ru_reads(), array[0, 0, 0], 'RU-20: a customer seat on the shipper reads no upload, no card and no file');
select makerkit.authenticate_as('ru_g_partner');
select is(pg_temp.ru_reads(), array[0, 0, 0], 'RU-21: a partner seat on the shipper reads no upload, no card and no file');
select makerkit.authenticate_as('ru_g_subcon');
select is(pg_temp.ru_reads(), array[0, 0, 0], 'RU-22: a subcontractor seat on the shipper reads no upload, no card and no file');
select makerkit.authenticate_as('ru_g_shipfin');
select is(pg_temp.ru_reads(), array[0, 0, 0], 'RU-23: a shipper_* seat on the shipper reads no upload, no card and no file');

-- a guest seat that uploaded still reads what it uploaded, and only that
select makerkit.authenticate_as('ru_g_vendor');
select is(
  (select array[(select count(*)::int from public.rate_card_uploads where file_name = 'guest.csv')]
       || pg_temp.ru_reads()),
  array[1, 1, 1, 1],
  'RU-24: a vendor seat on the shipper reads its own upload, its card and its file, and nothing of anyone else''s');

-- and it cannot change the status of anyone else's upload or card, or of a member's
select makerkit.authenticate_as('ru_g_customer');
update public.rate_card_uploads set status = 'failed';
update public.rate_card_upload_items set attempts = 99;
set local role postgres;
select is((select count(*)::int from public.rate_card_uploads where status = 'failed'), 0,
  'RU-25: a guest seat''s update changes no upload');
select is((select count(*)::int from public.rate_card_upload_items where attempts = 99), 0,
  'RU-26: nor any card');

-- the seats that should read: the account's owner, a member, and an LSP staff seat
select makerkit.authenticate_as('ru_shipper');
select is(pg_temp.ru_reads(), array[3, 3, 3], 'RU-27: the account''s owner reads every upload, card and file');
select makerkit.authenticate_as('ru_member');
select is(pg_temp.ru_reads(), array[3, 3, 3], 'RU-28: a member reads every upload, card and file');
select makerkit.authenticate_as('ru_ops');
select is(pg_temp.ru_reads(), array[3, 3, 3], 'RU-29: an LSP staff seat reads every upload, card and file');
select lives_ok(
  $$ update public.rate_card_uploads set status = 'completed' where id = 'ab000000-0000-4000-8000-000000000002' $$,
  'RU-30: and an LSP staff seat updates an upload''s status');
select is((select status from public.rate_card_uploads where id = 'ab000000-0000-4000-8000-000000000002'), 'completed',
  'RU-31: and the update took effect');

-- PART 6: THE UPDATE GRANT IS COLUMN-ONLY EVEN FOR THE UPLOADER, AND file_path BELONGS TO ITS OWN ACCOUNT AND UPLOAD
--
-- Stock Supabase gives each new public table ALL privileges for authenticated by default; the migration revokes them
-- before it grants the status columns. These run as the uploader on its own rows, which is where a table-level UPDATE
-- would let the row policies pass (their USING and WITH CHECK are true for the uploader).

select makerkit.authenticate_as('ru_vendor');
insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, total_cards)
values ('ab000000-0000-4000-8000-000000000004', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'vendor2.csv', 1);

select is(
  (select array[has_table_privilege('authenticated', 'public.rate_card_uploads', 'UPDATE'),
                has_table_privilege('authenticated', 'public.rate_card_upload_items', 'UPDATE'),
                has_table_privilege('authenticated', 'public.rate_card_uploads', 'DELETE'),
                has_table_privilege('authenticated', 'public.rate_card_upload_items', 'DELETE')]),
  array[false, false, false, false],
  'RU-32: authenticated holds no table-level UPDATE or DELETE on either table');

select throws_ok(
  $$ update public.rate_card_uploads set account_id = makerkit.get_account_id_by_slug('ru-vendor-lsp')
      where id = 'ab000000-0000-4000-8000-000000000004' $$,
  '42501', null,
  'RU-33: the uploader cannot move its own upload to another account');
select throws_ok(
  $$ update public.rate_card_uploads set context = '{"vendorAccountId":"x"}'::jsonb
      where id = 'ab000000-0000-4000-8000-000000000004' $$,
  '42501', null,
  'RU-34: nor rewrite its own upload''s context');
select throws_ok(
  $$ update public.rate_card_uploads set created_at = now() + interval '1 day'
      where id = 'ab000000-0000-4000-8000-000000000004' $$,
  '42501', null,
  'RU-35: nor change when it was created');
select throws_ok(
  $$ update public.rate_card_upload_items set payload = '{"rateCardName":"Rewritten"}'::jsonb
      where upload_id = 'ab000000-0000-4000-8000-000000000002' $$,
  '42501', null,
  'RU-36: the uploader cannot rewrite its own recorded card');
select throws_ok(
  $$ update public.rate_card_upload_items set upload_id = 'ab000000-0000-4000-8000-000000000004'
      where upload_id = 'ab000000-0000-4000-8000-000000000002' $$,
  '42501', null,
  'RU-37: nor move a card to another upload of its own');

-- a member who uploaded: the WITH CHECK also admits a staff seat, so only the grant stops a hand-over of the row
select makerkit.authenticate_as('ru_member');
select throws_ok(
  $$ update public.rate_card_uploads set uploaded_by = tests.get_supabase_uid('ru_vendor')
      where id = 'ab000000-0000-4000-8000-000000000001' $$,
  '42501', null,
  'RU-38: an uploader who is a member cannot hand its upload to another user');

-- file_path is always {account_id}/{id}/{file}
select makerkit.authenticate_as('ru_vendor');
select throws_ok(
  $$ insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, file_path)
     values ('ab000000-0000-4000-8000-000000000005', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'x.csv',
             makerkit.get_account_id_by_slug('ru-vendor-lsp')::text || '/ab000000-0000-4000-8000-000000000005/x.csv') $$,
  '23514', null,
  'RU-39: an upload cannot name a file under another account');
select throws_ok(
  $$ insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, file_path)
     values ('ab000000-0000-4000-8000-000000000005', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'x.csv',
             makerkit.get_account_id_by_slug('ru-shipper')::text || '/ab000000-0000-4000-8000-000000000001/x.csv') $$,
  '23514', null,
  'RU-40: nor under another upload');
select lives_ok(
  $$ insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, file_path)
     values ('ab000000-0000-4000-8000-000000000005', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'x.csv',
             makerkit.get_account_id_by_slug('ru-shipper')::text || '/ab000000-0000-4000-8000-000000000005/x.csv') $$,
  'RU-41: and the path of its own account and upload is accepted');

-- PART 7: AN UPLOADER WHOSE SEAT OR VENDOR RELATIONSHIP HAS ENDED WRITES NO STATUS ON ITS OLD UPLOADS (decided 17 Nov 2026)

set local role postgres;
select tests.create_supabase_user('ru_vendor3', 'ru-vendor3@test.dev');
set local role service_role;
select public.create_team_account('RU Vendor3 LSP', tests.get_supabase_uid('ru_vendor3'), 'ru-vendor3-lsp');
set local role postgres;
insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name, vendor_status)
values (makerkit.get_account_id_by_slug('ru-shipper'), makerkit.get_account_id_by_slug('ru-vendor3-lsp'), 'RU Vendor 3', 'active');

select makerkit.authenticate_as('ru_vendor3');
insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, total_cards)
values ('ab000000-0000-4000-8000-000000000006', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'vendor3.csv', 2);

-- an uploader that is still entitled to upload updates its upload's status and counters
select makerkit.authenticate_as('ru_vendor');
update public.rate_card_uploads set status = 'partial', succeeded_cards = 1, failed_cards = 1
 where id = 'ab000000-0000-4000-8000-000000000004';
set local role postgres;
select is(
  (select array[status, succeeded_cards::text, failed_cards::text] from public.rate_card_uploads where id = 'ab000000-0000-4000-8000-000000000004'),
  array['partial', '1', '1'],
  'RU-42: an uploader that is still an active vendor of the shipper updates its upload''s status and counters');

-- the vendor relationship ends (the row is removed), and so does the guest vendor seat's membership
delete from public.vendor_relationships where vendor_account_id = makerkit.get_account_id_by_slug('ru-vendor3-lsp');
delete from public.accounts_memberships
 where user_id = tests.get_supabase_uid('ru_g_vendor') and account_id = makerkit.get_account_id_by_slug('ru-shipper');

select makerkit.authenticate_as('ru_vendor3');
update public.rate_card_uploads set status = 'completed', succeeded_cards = 2, failed_cards = 0, last_error = null
 where id = 'ab000000-0000-4000-8000-000000000006';
select is((select count(*)::int from public.rate_card_uploads where id = 'ab000000-0000-4000-8000-000000000006'), 1,
  'RU-43: the former vendor still reads its own old upload');
set local role postgres;
select is(
  (select array[status, succeeded_cards::text, failed_cards::text] from public.rate_card_uploads where id = 'ab000000-0000-4000-8000-000000000006'),
  array['pending', '0', '0'],
  'RU-44: but its update of that upload''s status and counters changes nothing');

select makerkit.authenticate_as('ru_g_vendor');
update public.rate_card_uploads set status = 'completed', succeeded_cards = 1 where id = 'ab000000-0000-4000-8000-000000000003';
set local role postgres;
select is(
  (select array[status, succeeded_cards::text] from public.rate_card_uploads where id = 'ab000000-0000-4000-8000-000000000003'),
  array['pending', '0'],
  'RU-45: a guest vendor seat that was removed from the shipper changes nothing on its old upload either');

-- PART 8: A GUEST SEAT STILL SEATED UPDATES ITS OWN UPLOAD; A VENDOR WHOSE RELATIONSHIP IS SUSPENDED OR INACTIVE (NOT DELETED) DOES NOT

select makerkit.authenticate_as('ru_g_customer');
insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, total_cards)
values ('ab000000-0000-4000-8000-000000000007', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'guest-customer.csv', 1);
update public.rate_card_uploads set status = 'completed', succeeded_cards = 1 where id = 'ab000000-0000-4000-8000-000000000007';
set local role postgres;
select is(
  (select array[status, succeeded_cards::text] from public.rate_card_uploads where id = 'ab000000-0000-4000-8000-000000000007'),
  array['completed', '1'],
  'RU-46: a guest seat that is still seated updates the status and counters of its own upload');

select makerkit.authenticate_as('ru_vendor2');
insert into public.rate_card_uploads (id, account_id, uploaded_by, file_name, total_cards)
values ('ab000000-0000-4000-8000-000000000008', makerkit.get_account_id_by_slug('ru-shipper'), auth.uid(), 'vendor2.csv', 1);
set local role postgres;
update public.vendor_relationships set vendor_status = 'suspended'
 where vendor_account_id = makerkit.get_account_id_by_slug('ru-vendor2-lsp');
select makerkit.authenticate_as('ru_vendor2');
update public.rate_card_uploads set status = 'completed', succeeded_cards = 1 where id = 'ab000000-0000-4000-8000-000000000008';
set local role postgres;
select is(
  (select array[status, succeeded_cards::text] from public.rate_card_uploads where id = 'ab000000-0000-4000-8000-000000000008'),
  array['pending', '0'],
  'RU-47: a vendor whose relationship with the shipper is suspended changes nothing on its old upload');

update public.vendor_relationships set vendor_status = 'inactive'
 where vendor_account_id = makerkit.get_account_id_by_slug('ru-vendor-lsp');
select makerkit.authenticate_as('ru_vendor');
update public.rate_card_uploads set status = 'failed', failed_cards = 9 where id = 'ab000000-0000-4000-8000-000000000004';
set local role postgres;
select is(
  (select array[status, failed_cards::text] from public.rate_card_uploads where id = 'ab000000-0000-4000-8000-000000000004'),
  array['partial', '1'],
  'RU-48: nor does a vendor whose relationship is inactive');

select * from finish();
ROLLBACK;
