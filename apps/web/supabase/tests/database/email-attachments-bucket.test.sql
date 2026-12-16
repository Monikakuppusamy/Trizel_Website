BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select no_plan();

-- ============================================================
-- The attachment FILES of inbound mail (storage bucket 'email-attachments') follow the
-- same permission as the rows that describe them (public.incoming_emails and
-- public.email_attachments, gated by 20261127115000_restrict_inbound_mail_access.sql).
--
-- BEFORE. 20251129015738 gave storage.objects one FOR ALL policy keyed on
-- has_role_on_account() for the account folder, so ANY member of the account, whatever the
-- role, could list, download and delete the files.
--
-- 20261127120000_gate_email_attachments_bucket.sql replaces it: SELECT is allowed when the
-- attachment row naming the object is readable by the caller (so the row gate decides:
-- invoices.process or invoices.admin for invoice mail, shipments.manage for shipment mail,
-- custom roles included), and signed-in INSERT, UPDATE and DELETE are refused. The service
-- role (webhook, edge function, shipment cron) bypasses row level security.
--
-- HOW TO READ THE RESULT. Every "reads 0", "deletes 0" and "cannot ..." assertion for a
-- seat that held access before fails on the old policy (a member could read and delete); the
-- "still reads" assertions are positive controls. Objects are counted through
-- storage.objects with the seat signed in; writes through tests.bk_try, which runs the
-- statement in a sub-transaction it rolls back and returns the rows it would change, or -1
-- when row level security or a missing privilege refuses it.
-- ============================================================

-- Test-database compensation, as invoices-storage-isolation.test.sql: a real Supabase project
-- already has row level security on storage.objects and grants on it, so there this block does
-- nothing; the clean-room shim carries neither. Everything here rolls back with the transaction.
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

insert into storage.buckets (id, name, public) values
  ('email-attachments', 'email-attachments', false),
  ('bk-other', 'bk-other', false)
on conflict (id) do nothing;

-- ============================================================
-- PART 1: STRUCTURAL
-- ============================================================

select is(
  (select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'email_attachments_policy'),
  0,
  'BK-S1: the old FOR ALL policy email_attachments_policy is gone'
);

select ok(
  (select count(*) = 1 and bool_and(cmd = 'SELECT' and roles = '{authenticated}')
     from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname like 'email\_attachments\_objects%' and permissive = 'PERMISSIVE'),
  'BK-S2: exactly one PERMISSIVE policy on the bucket, SELECT, TO authenticated'
);

select ok(
  (select count(*) = 4 and count(distinct cmd) = 4 and bool_and(roles = '{authenticated}')
     from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname like 'email\_attachments\_objects%' and permissive = 'RESTRICTIVE'
      and cmd in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')),
  'BK-S3: one RESTRICTIVE policy per command on the bucket, TO authenticated'
);

-- Effective access, not the absence of a name: any policy of any kind that mentions the bucket
-- and applies to anon or to public (the role of a policy written without TO) would reach anon.
select ok(
  not exists (select 1 from pg_policies
               where schemaname = 'storage' and tablename = 'objects'
                 and (coalesce(qual, '') || coalesce(with_check, '')) like '%email-attachments%'
                 and (roles && array['anon', 'public']::name[])),
  'BK-S4: no policy that names the bucket applies to anon or public'
);

select ok(
  exists (select 1 from pg_indexes
           where schemaname = 'public' and tablename = 'email_attachments'
             and indexname = 'idx_email_attachments_storage_path'),
  'BK-S5: the storage_path lookup index exists'
);

select ok(
  coalesce(
    (select p.prosecdef and p.provolatile = 's'
            and coalesce(p.proconfig, '{}') && array['search_path=""']
            and has_function_privilege('authenticated', p.oid, 'execute')
            and not has_function_privilege('anon', p.oid, 'execute')
            and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0)
       from pg_proc p
      where p.oid = to_regprocedure('public.email_attachment_object_readable(text)')),
    false),
  'BK-S6: email_attachment_object_readable is SECURITY DEFINER, STABLE, search_path empty, executable by authenticated and not by anon or public'
);

-- ============================================================
-- PART 2: FIXTURE
-- ============================================================

create or replace function tests.bk_try(p_sql text) returns int
language plpgsql as $$
declare n int := 0;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    raise exception 'probe rolled back' using errcode = 'P0777';
  exception when sqlstate 'P0777' then
    null;
  end;
  return n;
exception
  when insufficient_privilege then return -1;
end $$;
grant execute on function tests.bk_try(text) to anon, authenticated, service_role;

select tests.create_supabase_user('bk_owner',   'bk_owner@test.com');
select tests.create_supabase_user('bk_b_owner', 'bk_b_owner@test.com');
select tests.create_supabase_user('bk_proc',    'bk_proc@test.com');
select tests.create_supabase_user('bk_ops',     'bk_ops@test.com');
select tests.create_supabase_user('bk_drv',     'bk_drv@test.com');
select tests.create_supabase_user('bk_mem',     'bk_mem@test.com');
select tests.create_supabase_user('bk_cp',      'bk_cp@test.com');
select tests.create_supabase_user('bk_off',     'bk_off@test.com');
select tests.create_supabase_user('bk_x',       'bk_x@test.com');

set local role service_role;
select public.create_team_account('Bk Tenant A'::text, tests.get_supabase_uid('bk_owner'));
select public.create_team_account('Bk Tenant B'::text, tests.get_supabase_uid('bk_b_owner'));
reset role;

select set_config('test.a', makerkit.get_account_id_by_slug('bk-tenant-a')::text, true);
select set_config('test.b', makerkit.get_account_id_by_slug('bk-tenant-b')::text, true);

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('bk_proc'), 'invoice_processor'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('bk_ops'),  'lsp_operations_manager'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('bk_drv'),  'lsp_driver'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('bk_mem'),  'member'),
  -- one user in both tenants: a driver in A, an invoice processor in B
  (current_setting('test.a')::uuid, tests.get_supabase_uid('bk_x'),    'lsp_driver'),
  (current_setting('test.b')::uuid, tests.get_supabase_uid('bk_x'),    'invoice_processor');

-- A custom role holding invoices.process, and one that is switched off.
insert into public.roles (name, hierarchy_level) values ('bk-cust-proc', 781), ('bk-cust-off', 782);
insert into public.account_custom_roles (account_id, role_name, display_name, is_active) values
  (current_setting('test.a')::uuid, 'bk-cust-proc', 'Bk custom processor', true),
  (current_setting('test.a')::uuid, 'bk-cust-off',  'Bk custom switched off', false);
insert into public.account_role_permissions (account_id, role_name, permission) values
  (current_setting('test.a')::uuid, 'bk-cust-proc', 'invoices.process'),
  (current_setting('test.a')::uuid, 'bk-cust-off',  'invoices.process'),
  (current_setting('test.a')::uuid, 'bk-cust-off',  'shipments.manage');
insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('bk_cp'),  'bk-cust-proc'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('bk_off'), 'bk-cust-off');

insert into public.incoming_emails (id, account_id, sender, recipient, subject, body_text, entity_type) values
  ('b1000000-0000-0000-0000-00000000000a', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'A invoice',  'x', 'invoice'),
  ('b1000000-0000-0000-0000-0000000000a5', current_setting('test.a')::uuid, 'v@example.test', 'shp@a.test', 'A shipment', 'x', 'shipment'),
  ('b1000000-0000-0000-0000-00000000000b', current_setting('test.b')::uuid, 'v@example.test', 'inv@b.test', 'B invoice',  'x', 'invoice');

insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values
  ('b1000000-0000-0000-0000-00000000000a',  'a.pdf', 'application/pdf', 10, current_setting('test.a') || '/b1000000-0000-0000-0000-00000000000a/a.pdf'),
  ('b1000000-0000-0000-0000-0000000000a5', 'a.csv', 'text/csv',        10, current_setting('test.a') || '/b1000000-0000-0000-0000-0000000000a5/a.csv'),
  ('b1000000-0000-0000-0000-00000000000b',  'b.pdf', 'application/pdf', 10, current_setting('test.b') || '/b1000000-0000-0000-0000-00000000000b/b.pdf'),
  -- a row (written by the service role in real life) that names another tenant's folder:
  -- the object must not become readable to the parent mail's account through it
  ('b1000000-0000-0000-0000-00000000000a',  'x.pdf', 'application/pdf', 10, current_setting('test.b') || '/b1000000-0000-0000-0000-00000000000b/b.pdf');

-- Objects, created as the storage service would (no RLS).
insert into storage.objects (bucket_id, name, metadata) values
  ('email-attachments', current_setting('test.a') || '/b1000000-0000-0000-0000-00000000000a/a.pdf',  '{"size": 10}'),
  ('email-attachments', current_setting('test.a') || '/b1000000-0000-0000-0000-0000000000a5/a.csv', '{"size": 10}'),
  ('email-attachments', current_setting('test.b') || '/b1000000-0000-0000-0000-00000000000b/b.pdf',  '{"size": 10}'),
  -- no attachment row names this one
  ('email-attachments', current_setting('test.a') || '/b1000000-0000-0000-0000-00000000000a/orphan.pdf', '{"size": 10}'),
  ('bk-other',          current_setting('test.a') || '/other.txt', '{"size": 10}');

-- ============================================================
-- PART 3: BEHAVIOUR
-- ============================================================

-- Count helper expressions are written out in each assertion.

select makerkit.authenticate_as('bk_owner');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name in (
     current_setting('test.a') || '/b1000000-0000-0000-0000-00000000000a/a.pdf',
     current_setting('test.a') || '/b1000000-0000-0000-0000-0000000000a5/a.csv')),
  2,
  'BK-01: bk_owner (owner) still reads the invoice and the shipment attachment file of its account'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name like current_setting('test.b') || '/%'),
  0,
  'BK-02: bk_owner reads no attachment file of another tenant, even through a row that names it'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name like '%/orphan.pdf'),
  0,
  'BK-03: bk_owner reads an object no attachment row names: 0'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'email-attachments'$q$),
  0,
  'BK-04: bk_owner deletes 0 attachment files (a permission holder cannot delete either)'
);
select is(
  tests.bk_try($q$update storage.objects set name = name || 'x' where bucket_id = 'email-attachments'$q$),
  0,
  'BK-05: bk_owner updates 0 attachment files'
);
select is(
  tests.bk_try($q$insert into storage.objects (bucket_id, name) values ('email-attachments', current_setting('test.a') || '/planted/p.pdf')$q$),
  -1,
  'BK-06: bk_owner cannot upload an attachment file'
);

select makerkit.authenticate_as('bk_proc');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-00000000000a/a.pdf'),
  1,
  'BK-07: bk_proc (invoice_processor) still reads the invoice attachment file'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-0000000000a5/a.csv'),
  0,
  'BK-08: bk_proc reads no shipment attachment file'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'email-attachments'$q$),
  0,
  'BK-09: bk_proc deletes 0 attachment files'
);
select is(
  tests.bk_try($q$insert into storage.objects (bucket_id, name) values ('email-attachments', current_setting('test.a') || '/planted/p.pdf')$q$),
  -1,
  'BK-10: bk_proc cannot upload an attachment file'
);

select makerkit.authenticate_as('bk_ops');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-0000000000a5/a.csv'),
  1,
  'BK-11: bk_ops (lsp_operations_manager) still reads the shipment attachment file'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-00000000000a/a.pdf'),
  0,
  'BK-12: bk_ops reads no invoice attachment file'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'email-attachments'$q$),
  0,
  'BK-13: bk_ops deletes 0 attachment files'
);

select makerkit.authenticate_as('bk_drv');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments'),
  0,
  'BK-14: bk_drv (lsp_driver) lists 0 attachment files'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'email-attachments'$q$),
  0,
  'BK-15: bk_drv deletes 0 attachment files'
);
select is(
  tests.bk_try($q$update storage.objects set name = name || 'x' where bucket_id = 'email-attachments'$q$),
  0,
  'BK-16: bk_drv updates 0 attachment files'
);
select is(
  tests.bk_try($q$insert into storage.objects (bucket_id, name) values ('email-attachments', current_setting('test.a') || '/planted/p.pdf')$q$),
  -1,
  'BK-17: bk_drv cannot upload an attachment file'
);

select makerkit.authenticate_as('bk_mem');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments'),
  0,
  'BK-18: bk_mem (member) lists 0 attachment files'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'email-attachments'$q$),
  0,
  'BK-19: bk_mem deletes 0 attachment files'
);

select makerkit.authenticate_as('bk_cp');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-00000000000a/a.pdf'),
  1,
  'BK-20: bk_cp (custom role with invoices.process) reads the invoice attachment file'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-0000000000a5/a.csv'),
  0,
  'BK-21: bk_cp reads no shipment attachment file'
);

select makerkit.authenticate_as('bk_off');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments'),
  0,
  'BK-22: bk_off (switched-off custom role holding invoices.process and shipments.manage) lists 0 attachment files'
);

select makerkit.authenticate_as('bk_x');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.b') || '/b1000000-0000-0000-0000-00000000000b/b.pdf'),
  1,
  'BK-23: bk_x (lsp_driver in A, invoice_processor in B) reads the tenant B attachment file'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name like current_setting('test.a') || '/%'),
  0,
  'BK-24: bk_x reads none of the tenant A attachment files'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'email-attachments'$q$),
  0,
  'BK-25: bk_x deletes 0 attachment files in either tenant'
);

select makerkit.authenticate_as('bk_b_owner');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name like current_setting('test.a') || '/%'),
  0,
  'BK-26: the tenant B owner reads none of the tenant A attachment files'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-00000000000a/a.pdf'),
  0,
  'BK-27: the tenant B owner cannot read a tenant A file by name'
);

-- anon: no access of any kind (0 rows or a refused privilege, both mean no access)
reset role;
set local role anon;
select ok(
  tests.bk_try($q$select 1 from storage.objects where bucket_id = 'email-attachments'$q$) <= 0,
  'BK-28: anon lists no attachment file'
);

-- the service role (webhook, edge function, shipment cron) is unaffected
reset role;
set local role service_role;
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments'),
  4,
  'BK-29: the service role still reads every attachment file, including the one no row names'
);
select is(
  tests.bk_try($q$insert into storage.objects (bucket_id, name) values ('email-attachments', current_setting('test.a') || '/new/n.pdf')$q$),
  1,
  'BK-30: the service role still uploads an attachment file'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'email-attachments'$q$),
  4,
  'BK-31: the service role still deletes attachment files'
);
reset role;

-- A policy that admits everything (what an unseen production policy could be) must not widen
-- anything: the restrictive policies still decide.
create policy bk_tmp_open on storage.objects as permissive for all to public using (true) with check (true);

select makerkit.authenticate_as('bk_drv');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments'),
  0,
  'BK-32: bk_drv, with a policy that admits everything: still lists 0 attachment files'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'email-attachments'$q$),
  0,
  'BK-33: bk_drv, with a policy that admits everything: still deletes 0 attachment files'
);
select is(
  tests.bk_try($q$insert into storage.objects (bucket_id, name) values ('email-attachments', current_setting('test.a') || '/planted/p.pdf')$q$),
  -1,
  'BK-34: bk_drv, with a policy that admits everything: still cannot upload an attachment file'
);
select makerkit.authenticate_as('bk_proc');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-0000000000a5/a.csv'),
  0,
  'BK-35: bk_proc, with a policy that admits everything: still reads no shipment attachment file'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'email-attachments'$q$),
  0,
  'BK-36: bk_proc, with a policy that admits everything: still deletes 0 attachment files'
);
select is(
  tests.bk_try($q$update storage.objects set name = name || 'x' where bucket_id = 'email-attachments'$q$),
  0,
  'BK-37: bk_proc, with a policy that admits everything: still updates 0 attachment files'
);
-- the same permissive policy DOES admit another bucket, which the restrictive policies leave alone
select is(
  (select count(*)::int from storage.objects where bucket_id = 'bk-other'),
  1,
  'BK-38: another bucket is untouched: bk_proc reads its object under the permissive policy'
);
select is(
  tests.bk_try($q$delete from storage.objects where bucket_id = 'bk-other'$q$),
  1,
  'BK-39: another bucket is untouched: bk_proc deletes its object under the permissive policy'
);
select is(
  tests.bk_try($q$insert into storage.objects (bucket_id, name) values ('bk-other', current_setting('test.a') || '/new.txt')$q$),
  1,
  'BK-40: another bucket is untouched: bk_proc inserts into it under the permissive policy'
);
reset role;
drop policy bk_tmp_open on storage.objects;

-- No table grant is needed for a storage read. The restrictive SELECT policy runs for a signed-in
-- read of EVERY bucket, so if it read the two tables directly, a database where authenticated lacks
-- SELECT on them would break every storage read. Revoke it here (the clean room cannot say what
-- production grants) and show that another bucket still reads, and that this bucket's rule holds.
revoke select on public.email_attachments, public.incoming_emails from authenticated;
create policy bk_other_read on storage.objects as permissive for select to authenticated using (bucket_id = 'bk-other');

select makerkit.authenticate_as('bk_proc');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'bk-other'),
  1,
  'BK-41: with SELECT on email_attachments and incoming_emails revoked from authenticated, bk_proc still reads an object in another bucket'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-00000000000a/a.pdf'),
  1,
  'BK-42: with those grants revoked, bk_proc still reads the invoice attachment file (the helper needs no table privilege)'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments' and name = current_setting('test.a') || '/b1000000-0000-0000-0000-0000000000a5/a.csv'),
  0,
  'BK-43: with those grants revoked, bk_proc still reads no shipment attachment file'
);
select makerkit.authenticate_as('bk_drv');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'email-attachments'),
  0,
  'BK-44: with those grants revoked, bk_drv still lists 0 attachment files'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'bk-other'),
  1,
  'BK-45: with those grants revoked, bk_drv still reads an object in another bucket'
);
reset role;

select * from finish();
ROLLBACK;
