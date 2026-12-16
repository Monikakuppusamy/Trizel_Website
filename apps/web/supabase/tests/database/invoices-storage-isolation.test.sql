begin;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select no_plan();

/*
 * -------------------------------------------------------
 * Tenant isolation of the `invoices` storage bucket.
 *
 * Object path written by the application (upload-actions.ts):
 *   {account_id}/{yyyy-mm-dd}/{timestamp}-{random}.{ext}
 *
 * What this suite pins:
 *   - a user of tenant B can neither read, overwrite, delete nor plant an
 *     object under tenant A's prefix;
 *   - tenant A's own seats keep exactly the access the application needs,
 *     each by the permission the application already asserts:
 *       read   invoices.view
 *       write  invoices.process   (the gate in uploadInvoiceFilesAction)
 *       delete invoices.process / approve / admin / owner (can_manage_invoices)
 *     For UPDATE and DELETE Postgres also applies the SELECT policy whenever
 *     the WHERE clause reads a column, so effective update = process AND view
 *     and effective delete = can_manage_invoices AND view. The update and
 *     delete assertions count affected rows with RETURNING, so they show the
 *     combined effect; the without-RETURNING case follows from the Postgres
 *     rule and is not tested separately.
 *   - an LSP user linked to A through vendor_relationships and an invoice
 *     row has NO end-user access to A's objects (the application never reads
 *     the original file as an LSP user; process-invoice reads it with the
 *     service role);
 *   - an object whose first path segment is not an account id (legacy
 *     layout) is reachable by no end user through storage, and pointing an
 *     invoices row of your own at somebody else's path does not unlock a
 *     DIRECT storage read (the claim row is created as the table owner: with
 *     the invoices.file_path guard installed an end user cannot create such a
 *     row at all, so the assertion models a legacy or service-role-written
 *     row, and the suite is valid with and without the guard);
 *   - the service role is unaffected (edge functions rely on it).
 *
 * What this suite does NOT cover: the confused-deputy route. The service-role
 * edge functions (process-invoice, process-pending-invoices) and
 * retryProcessingAction download whatever invoices.file_path names, and any
 * member can rewrite file_path. That route is OPEN and NOT fixed by the
 * migration this suite covers; a companion change is being prepared and must
 * land with it. See the migration header for the full open list.
 * -------------------------------------------------------
 */

-- Test-database compensation. A real Supabase project already has row level
-- security on storage.objects and table grants on it to authenticated and
-- service_role, so there this block does nothing. The clean-room shim carries
-- neither, which is why storage.test.sql is a known red there.
-- What production needs beyond that is EXECUTE on
-- kit.get_storage_path_account_id for authenticated (the shipment-documents
-- migration grants it). USAGE on schema kit is not needed: a policy calls the
-- function by OID. Everything below is rolled back with the transaction.
--
-- What this harness cannot model: no bucketid_objname unique index (so upsert /
-- ON CONFLICT is untestable here), no storage triggers, no storage.prefixes,
-- and not the storage API's real query shapes. The assertions approximate them, nothing more.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'storage.objects'::regclass) then
    alter table storage.objects enable row level security;
  end if;

  if not has_table_privilege('authenticated', 'storage.objects', 'select') then
    grant select, insert, update, delete on storage.objects to authenticated;
  end if;

  if not has_table_privilege('service_role', 'storage.objects', 'select') then
    grant select, insert, update, delete on storage.objects to service_role;
  end if;
end
$$;

insert into storage.buckets (id, name, public)
values ('invoices', 'invoices', false)
on conflict (id) do nothing;

-- Seats -----------------------------------------------------------------
select tests.create_supabase_user('inv_a_owner',     'inv_a_owner@test.com');
select tests.create_supabase_user('inv_a_auditor',   'inv_a_auditor@test.com');
select tests.create_supabase_user('inv_a_processor', 'inv_a_processor@test.com');
select tests.create_supabase_user('inv_a_approver',  'inv_a_approver@test.com');
select tests.create_supabase_user('inv_a_nobody',    'inv_a_nobody@test.com');
select tests.create_supabase_user('inv_b_owner',     'inv_b_owner@test.com');
select tests.create_supabase_user('inv_lsp_owner',   'inv_lsp_owner@test.com');

set local role service_role;

select public.create_team_account('Inv Shipper A', tests.get_supabase_uid('inv_a_owner'));
select public.create_team_account('Inv Shipper B', tests.get_supabase_uid('inv_b_owner'));
select public.create_team_account('Inv Lsp',       tests.get_supabase_uid('inv_lsp_owner'));

set local role postgres;

select set_config('test.acc_a',   (select id::text from public.accounts where name = 'Inv Shipper A'), true);
select set_config('test.acc_b',   (select id::text from public.accounts where name = 'Inv Shipper B'), true);
select set_config('test.acc_lsp', (select id::text from public.accounts where name = 'Inv Lsp'), true);

-- Extra seats on A, each holding a different invoices permission set.
insert into public.accounts_memberships (user_id, account_id, account_role)
values
  (tests.get_supabase_uid('inv_a_auditor'),   current_setting('test.acc_a')::uuid, 'shipper_auditor'),
  (tests.get_supabase_uid('inv_a_processor'), current_setting('test.acc_a')::uuid, 'invoice_processor'),
  (tests.get_supabase_uid('inv_a_approver'),  current_setting('test.acc_a')::uuid, 'invoice_approver'),
  (tests.get_supabase_uid('inv_a_nobody'),    current_setting('test.acc_a')::uuid, 'shipper_procurement_manager');

-- The LSP is a legitimate vendor of A: an active vendor_relationships row and
-- an invoice of A that names the LSP as its vendor.
insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name, vendor_status)
values (current_setting('test.acc_a')::uuid, current_setting('test.acc_lsp')::uuid, 'Inv Lsp', 'active');

insert into public.invoices (account_id, vendor_account_id, file_name, file_path, status)
values (
  current_setting('test.acc_a')::uuid,
  current_setting('test.acc_lsp')::uuid,
  'a-1.pdf',
  current_setting('test.acc_a') || '/2026-10-21/a-1.pdf',
  'received'
);

-- Objects, created as the storage service would (no RLS) ------------------
insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
values
  ('invoices', current_setting('test.acc_a') || '/2026-10-21/a-1.pdf', tests.get_supabase_uid('inv_a_owner'), tests.get_supabase_uid('inv_a_owner')::text, '{"size": 100}'),
  ('invoices', current_setting('test.acc_a') || '/2026-10-21/a-del-owner.pdf', tests.get_supabase_uid('inv_a_owner'), tests.get_supabase_uid('inv_a_owner')::text, '{"size": 100}'),
  ('invoices', current_setting('test.acc_a') || '/2026-10-21/a-del-processor.pdf', tests.get_supabase_uid('inv_a_owner'), tests.get_supabase_uid('inv_a_owner')::text, '{"size": 100}'),
  ('invoices', current_setting('test.acc_a') || '/2026-10-21/a-del-approver.pdf', tests.get_supabase_uid('inv_a_owner'), tests.get_supabase_uid('inv_a_owner')::text, '{"size": 100}'),
  -- one victim per attacker, so a delete that works for the first attacker
  -- cannot make the next attacker's assertion pass vacuously
  ('invoices', current_setting('test.acc_a') || '/2026-10-21/a-victim-b.pdf', tests.get_supabase_uid('inv_a_owner'), tests.get_supabase_uid('inv_a_owner')::text, '{"size": 100}'),
  ('invoices', current_setting('test.acc_a') || '/2026-10-21/a-victim-auditor.pdf', tests.get_supabase_uid('inv_a_owner'), tests.get_supabase_uid('inv_a_owner')::text, '{"size": 100}'),
  ('invoices', current_setting('test.acc_a') || '/2026-10-21/a-victim-lsp.pdf', tests.get_supabase_uid('inv_a_owner'), tests.get_supabase_uid('inv_a_owner')::text, '{"size": 100}'),
  ('invoices', current_setting('test.acc_b') || '/2026-10-21/b-1.pdf', tests.get_supabase_uid('inv_b_owner'), tests.get_supabase_uid('inv_b_owner')::text, '{"size": 100}'),
  -- legacy layout: first segment is not an account id
  ('invoices', 'legacy/old-invoice.pdf', tests.get_supabase_uid('inv_a_owner'), tests.get_supabase_uid('inv_a_owner')::text, '{"size": 100}');

-- =======================================================================
-- Tenant B against tenant A
-- =======================================================================
select makerkit.authenticate_as('inv_b_owner');

select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-1.pdf' $$,
  'B cannot read A''s invoice object by name'
);

select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name like current_setting('test.acc_a') || '/%' $$,
  'B cannot list A''s invoice objects'
);

select results_eq(
  $$ select name from storage.objects where bucket_id = 'invoices' order by name $$,
  $$ select current_setting('test.acc_b') || '/2026-10-21/b-1.pdf' $$,
  'B sees exactly one invoice object in the whole bucket: its own'
);

select is_empty(
  $$ with u as (
       update storage.objects set metadata = '{"size": 1, "tampered": true}'
       where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-1.pdf'
       returning 1
     ) select * from u $$,
  'B cannot overwrite A''s invoice object'
);

select is_empty(
  $$ with d as (
       delete from storage.objects
       where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-victim-b.pdf'
       returning 1
     ) select * from d $$,
  'B cannot delete A''s invoice object'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', current_setting('test.acc_a') || '/2026-10-21/planted-by-b.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'B cannot plant an object under A''s account prefix'
);

select throws_ok(
  $$ update storage.objects set name = current_setting('test.acc_a') || '/2026-10-21/moved-by-b.pdf'
     where bucket_id = 'invoices' and name = current_setting('test.acc_b') || '/2026-10-21/b-1.pdf' $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'B cannot rename its own object into A''s account prefix'
);

select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', current_setting('test.acc_b') || '/2026-10-21/b-2.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  'B can upload under its own account prefix'
);

-- A claim row: an invoices row of B whose file_path names A's object. The
-- policy decides from the path, never from a row B can write, so this unlocks
-- nothing on a direct storage read. (It does not stop the service-role edge
-- functions from downloading that path; see the header.)
-- The row is created as the table owner, not as B. That models a pre-existing
-- row or one written by the service role, and it keeps this test valid both
-- with and without the invoices.file_path guard (migration
-- 20261021130000_invoices_file_path_account_guard.sql): with the guard installed
-- an end-user session cannot create such a row at all and the guard exempts
-- every role other than authenticated and anon.
set local role postgres;

select lives_ok(
  $$ insert into public.invoices (account_id, file_name, file_path, status)
     values (current_setting('test.acc_b')::uuid, 'claim.pdf', current_setting('test.acc_a') || '/2026-10-21/a-1.pdf', 'received') $$,
  'a claim row of B that names A''s object path exists (written by the table owner; fixture for the next assertion)'
);

select makerkit.authenticate_as('inv_b_owner');

select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-1.pdf' $$,
  'B still cannot read A''s object directly after naming its path on an invoice row of B'
);

-- =======================================================================
-- Tenant A, owner seat
-- =======================================================================
select makerkit.authenticate_as('inv_a_owner');

select results_eq(
  $$ select count(*)::int from storage.objects where bucket_id = 'invoices' and name like current_setting('test.acc_a') || '/%' $$,
  $$ values (7) $$,
  'A''s owner reads all seven of A''s invoice objects'
);

select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name like current_setting('test.acc_b') || '/%' $$,
  'A''s owner cannot read B''s invoice objects'
);

select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', current_setting('test.acc_a') || '/2026-10-21/a-2.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  'A''s owner can upload under A''s account prefix'
);

select isnt_empty(
  $$ with u as (
       update storage.objects set metadata = '{"size": 200}'
       where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-2.pdf'
       returning 1
     ) select * from u $$,
  'A''s owner can update an object under A''s prefix'
);

select isnt_empty(
  $$ with d as (
       delete from storage.objects
       where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-del-owner.pdf'
       returning 1
     ) select * from d $$,
  'A''s owner can delete an object under A''s prefix'
);

-- Legacy layout: no end user, not even the account owner who uploaded it.
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name = 'legacy/old-invoice.pdf' $$,
  'an object with no account-id first segment is not readable by an end user, even its uploader'
);

select is_empty(
  $$ with d as (delete from storage.objects where bucket_id = 'invoices' and name = 'legacy/old-invoice.pdf' returning 1) select * from d $$,
  'an object with no account-id first segment is not deletable by an end user'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', 'no-account-prefix.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'an upload with no account-id first segment is refused'
);

-- =======================================================================
-- Tenant A, read-only seat (shipper_auditor: invoices.view only)
-- =======================================================================
select makerkit.authenticate_as('inv_a_auditor');

select isnt_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-1.pdf' $$,
  'a view-only seat on A can read A''s invoice object'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', current_setting('test.acc_a') || '/2026-10-21/auditor.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'a view-only seat on A cannot upload (the application requires invoices.process)'
);

select is_empty(
  $$ with u as (
       update storage.objects set metadata = '{"size": 3}'
       where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-1.pdf'
       returning 1
     ) select * from u $$,
  'a view-only seat on A cannot update'
);

select is_empty(
  $$ with d as (
       delete from storage.objects
       where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-victim-auditor.pdf'
       returning 1
     ) select * from d $$,
  'a view-only seat on A cannot delete'
);

-- =======================================================================
-- Tenant A, processor seat (invoice_processor: view + process)
-- =======================================================================
select makerkit.authenticate_as('inv_a_processor');

select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', current_setting('test.acc_a') || '/2026-10-21/processor.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  'a processor seat on A can upload'
);

-- Postgres applies the SELECT policy to INSERT ... RETURNING (whether the
-- storage API reads the row back was not verified), so an uploader who is read
-- back needs view as well as process.
select isnt_empty(
  $$ with i as (
       insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
       values ('invoices', current_setting('test.acc_a') || '/2026-10-21/processor-returning.pdf', auth.uid(), auth.uid()::text, '{"size": 1}')
       returning id
     ) select * from i $$,
  'a processor seat on A can upload and read the new row back (INSERT ... RETURNING)'
);

select isnt_empty(
  $$ with d as (
       delete from storage.objects
       where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-del-processor.pdf'
       returning 1
     ) select * from d $$,
  'a processor seat on A can delete'
);

-- =======================================================================
-- Tenant A, approver seat (invoice_approver: view + approve, no process)
-- =======================================================================
select makerkit.authenticate_as('inv_a_approver');

select isnt_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-1.pdf' $$,
  'an approver seat on A can read'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', current_setting('test.acc_a') || '/2026-10-21/approver.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'an approver seat on A cannot upload (no invoices.process)'
);

-- can_manage_invoices() covers approve, and the invoices TABLE lets any member
-- delete the row, so the file goes with it rather than being orphaned.
select isnt_empty(
  $$ with d as (
       delete from storage.objects
       where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-del-approver.pdf'
       returning 1
     ) select * from d $$,
  'an approver seat on A can delete the file of an invoice it can manage'
);

-- =======================================================================
-- Tenant A, seat with no invoices permission at all
-- =======================================================================
select makerkit.authenticate_as('inv_a_nobody');

select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name like current_setting('test.acc_a') || '/%' $$,
  'a seat on A with no invoices permission reads nothing'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', current_setting('test.acc_a') || '/2026-10-21/nobody.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'a seat on A with no invoices permission cannot upload'
);

-- =======================================================================
-- LSP linked to A (vendor_relationships row + invoice naming it as vendor).
-- The application never reads the original file as the LSP user, so the
-- legitimate LSP path needs no storage access to A's objects.
-- =======================================================================
select makerkit.authenticate_as('inv_lsp_owner');

select isnt_empty(
  $$ select 1 from public.invoices where file_path = current_setting('test.acc_a') || '/2026-10-21/a-1.pdf' $$,
  'fixture check: the LSP can see A''s invoice row through the vendor path (the data path the application uses)'
);

select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name like current_setting('test.acc_a') || '/%' $$,
  'the linked LSP has no end-user read of A''s invoice files'
);

select is_empty(
  $$ with d as (
       delete from storage.objects
       where bucket_id = 'invoices' and name = current_setting('test.acc_a') || '/2026-10-21/a-victim-lsp.pdf'
       returning 1
     ) select * from d $$,
  'the linked LSP cannot delete A''s invoice files'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', current_setting('test.acc_a') || '/2026-10-21/planted-by-lsp.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'the linked LSP cannot plant an object under A''s prefix'
);

select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id, metadata)
     values ('invoices', current_setting('test.acc_lsp') || '/2026-10-21/lsp-own.pdf', auth.uid(), auth.uid()::text, '{"size": 1}') $$,
  'the LSP can still upload under its own account prefix'
);

-- =======================================================================
-- Service role (edge functions: process-invoice, process-pending-invoices)
-- =======================================================================
set local role service_role;

select isnt_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name = 'legacy/old-invoice.pdf' $$,
  'the service role still reads every object, including legacy layout'
);

select results_eq(
  $$ select count(*)::int from storage.objects where bucket_id = 'invoices' and name like current_setting('test.acc_a') || '/%' $$,
  $$ values (7) $$,
  'the service role sees A''s seven remaining objects: the three victims survived, none was planted'
);

set local role postgres;

select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'invoices' and name like '%planted-by%' $$,
  'no planted object exists'
);

select * from finish();

rollback;
