BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(326);

-- ============================================================
-- Inbound mail (public.incoming_emails, public.email_attachments) and the read
-- side of public.shipment_email_imports are limited to the seats that handle it.
--
-- BEFORE. 20250710120000 gave each of the first two tables one permissive FOR ALL
-- policy on public.has_role_on_account(), true for ANY member whatever the role, so
-- a driver, airport, delivery or viewer seat, or a plain member, could read, edit and
-- delete the account's inbound mail and attachment rows. shipment_email_imports
-- (20260714120000) had a SELECT policy keyed the same way.
--
-- 20261127115000_restrict_inbound_mail_access.sql adds RESTRICTIVE policies (TO
-- authenticated, AND-ed with the permissive ones) through public.accounts_with_any_permission (a set function; system roles and a tenant's custom roles, compared with has_permission seat by seat below):
--   incoming_emails      SELECT and UPDATE by entity_type: invoice = invoices.process or
--                        invoices.admin, shipment = shipments.manage; INSERT and DELETE refused to everyone
--   incoming_emails      a BEFORE UPDATE trigger limits a signed-in update to ONE change: failed -> processing
--                        on an invoice mail (Retry), at most 3 per mail (retry_count, set by the trigger) and not within
--                        60 seconds of the last change; every other column and status transition is refused
--   email_attachments    SELECT follows the PARENT mail's test; INSERT, UPDATE and DELETE refused
--   shipment_email_imports  SELECT: shipments.manage
--
-- THE SEATS are the platform's real roles, on one tenant (A) plus a second tenant (B):
--   refused   im_drv lsp_driver, im_air lsp_airport_staff, im_dlv lsp_delivery_staff,
--             im_view lsp_viewer, im_mem member, im_iv invoice_viewer, im_appr invoice_approver
--   invoices  im_proc invoice_processor, im_adm invoice_admin, im_acct lsp_accounts
--   shipments im_ops lsp_operations_manager
--   both      im_owner owner (holds invoices.process and shipments.manage)
--   custom    im_cp a CUSTOM role holding invoices.process, im_cv a CUSTOM role holding only invoices.view,
--             im_off a SWITCHED-OFF (is_active false) custom role that holds invoices.process and shipments.manage
--   two-tenant im_x lsp_driver in A and invoice_processor in B
--
-- HOW TO READ THE RESULT. Every "refused seat" assertion, and every "does not read /
-- updates 0 / deletes 0 / cannot insert / cannot change" assertion, fails on the old policies;
-- every "still reads / still changes the status / still deletes" assertion is a positive control
-- that passes before and after, and is there to show the roles that handle inbound mail keep
-- working. IM-S8 (TRUNCATE) is a control that cannot fail on this harness. The service role (webhook, edge function, cron)
-- bypasses row level security and is asserted unchanged at the end.
--
-- Writes are counted with tests.im_try, which runs the statement as the signed-in seat in a
-- sub-transaction it then rolls back, and returns the rows it would change, or -1 when row
-- level security or a missing privilege refuses it. Table grants for authenticated and service_role come from the
-- clean room's GRANT-BRIDGE.sql (no migration grants them); a real Supabase project
-- supplies them through default privileges. The whole file rolls back.
-- ============================================================

-- ============================================================
-- PART 1: STRUCTURAL (the catalogue, which is what the migrations built)
-- These assertions read the SHAPE of the policies and the trigger. The expressions themselves are
-- proven by behaviour in PART 3, including the final block that adds a permissive policy admitting
-- everything and shows the restrictive gates still refuse.
-- ============================================================

select ok(
  (select count(*) = 3 and bool_and(c.relrowsecurity)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('incoming_emails', 'email_attachments', 'shipment_email_imports')),
  'IM-S1: row level security is enabled on incoming_emails, email_attachments and shipment_email_imports'
);

select ok(
  (select count(*) = 4
      and count(distinct cmd) = 4
      and bool_and(roles = '{authenticated}')
      and bool_and(case cmd
            when 'INSERT' then with_check = 'false'
            when 'DELETE' then qual = 'false'
            else (coalesce(qual, '') || coalesce(with_check, '')) ~ 'accounts_with_any_permission'
                 and (coalesce(qual, '') || coalesce(with_check, '')) ~ 'entity_type' end)
     from pg_policies
    where schemaname = 'public' and tablename = 'incoming_emails' and permissive = 'RESTRICTIVE'
      and cmd in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')),
  'IM-S2: incoming_emails has exactly one RESTRICTIVE policy per command, TO authenticated; INSERT is WITH CHECK false and DELETE is USING false, SELECT and UPDATE read accounts_with_any_permission and entity_type'
);

select ok(
  (select count(*) = 4
      and count(distinct cmd) = 4
      and bool_and(roles = '{authenticated}')
      and bool_and(case cmd
            when 'INSERT' then with_check = 'false'
            when 'UPDATE' then qual = 'false' and with_check = 'false'
            when 'DELETE' then qual = 'false'
            else qual ~ 'incoming_emails' and qual ~ 'accounts_with_any_permission' end)
     from pg_policies
    where schemaname = 'public' and tablename = 'email_attachments' and permissive = 'RESTRICTIVE'
      and cmd in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')),
  'IM-S3: email_attachments has exactly one RESTRICTIVE policy per command, TO authenticated; INSERT, UPDATE and DELETE are false, SELECT goes through the parent mail (shape only: PART 3 proves the expressions)'
);

select ok(
  (select count(*) = 1 and bool_and(cmd = 'SELECT' and roles = '{authenticated}' and qual ~ 'accounts_with_any_permission')
     from pg_policies
    where schemaname = 'public' and tablename = 'shipment_email_imports' and permissive = 'RESTRICTIVE'),
  'IM-S4: shipment_email_imports has exactly one RESTRICTIVE policy, SELECT, TO authenticated, reading accounts_with_any_permission'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename in ('incoming_emails', 'email_attachments') and permissive = 'PERMISSIVE'),
  4,
  'IM-S5: the four original permissive policies on incoming_emails and email_attachments are still there (nothing was widened or replaced)'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'shipment_email_imports' and permissive = 'PERMISSIVE'),
  2,
  'IM-S6: the two original permissive policies on shipment_email_imports are still there'
);

-- IM-S7 (effective access for anon) is in PART 3, after the fixture rows exist: against empty tables it could not fail.

-- CONTROL, NOT A TEST OF THE MIGRATION on this harness: nothing here ever granted TRUNCATE to anon or
-- authenticated (the grant bridge gives CRUD only), so this passes with or without the migration's
-- REVOKE and cannot fail. On a database that carries a Supabase project's default privileges (ALL to
-- anon and authenticated on a new public table) it fails before the migration and passes after; that
-- variant was run by hand against this file and is not part of the committed suite.
select ok(
  not has_table_privilege('anon', 'public.incoming_emails', 'TRUNCATE')
    and not has_table_privilege('authenticated', 'public.incoming_emails', 'TRUNCATE')
    and not has_table_privilege('anon', 'public.email_attachments', 'TRUNCATE')
    and not has_table_privilege('authenticated', 'public.email_attachments', 'TRUNCATE')
    and not has_table_privilege('anon', 'public.shipment_email_imports', 'TRUNCATE')
    and not has_table_privilege('authenticated', 'public.shipment_email_imports', 'TRUNCATE'),
  'IM-S8: CONTROL that cannot fail on this harness: neither anon nor authenticated holds TRUNCATE on the three tables'
);

select ok(
  exists (select 1
            from pg_trigger t
            join pg_proc p on p.oid = t.tgfoid
            join pg_namespace pn on pn.oid = p.pronamespace
           where t.tgrelid = 'public.incoming_emails'::regclass
             and t.tgname = 'incoming_emails_guard_signed_in_update'
             and not t.tgisinternal and t.tgenabled = 'O'
             and (t.tgtype & 1) = 1      -- FOR EACH ROW
             and (t.tgtype & 2) = 2      -- BEFORE
             and (t.tgtype & 16) = 16    -- UPDATE
             and pn.nspname = 'public' and not p.prosecdef
             and coalesce(p.proconfig, '{}') && array['search_path=""']),
  'IM-S9: the BEFORE UPDATE row trigger on incoming_emails exists, is enabled, SECURITY INVOKER with search_path pinned to empty'
);

select ok(
  coalesce(
    (select p.prosecdef and p.provolatile = 's'
            and coalesce(p.proconfig, '{}') && array['search_path=""']
            and not has_function_privilege('anon', p.oid, 'execute')
            and has_function_privilege('authenticated', p.oid, 'execute')
       from pg_proc p
      where p.oid = to_regprocedure('public.accounts_with_any_permission(text[])')),
    false),
  'IM-S10: accounts_with_any_permission is SECURITY DEFINER, STABLE, search_path pinned to empty, executable by authenticated and not by anon'
);

-- A SECURITY DEFINER function that wrote these tables would skip the update trigger's role test and
-- the policies. The known list is ONE function, public.email_attachment_object_readable (20261127120000),
-- which only READS them for the storage policies of the email-attachments bucket; it is pinned by
-- name, and the second assertion shows it contains no write. Adding another must be a reviewed
-- decision that edits this assertion. (A textual scan of function bodies: dynamic SQL that builds a
-- table name from pieces would not be seen.)
select is(
  (select count(*)::int
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.prosecdef
      and n.nspname not in ('pg_catalog', 'information_schema')
      and p.prosrc ~* '(incoming_emails|email_attachments|shipment_email_imports)'
      and not (n.nspname = 'public' and p.proname = 'email_attachment_object_readable')),
  0,
  'IM-S11: no SECURITY DEFINER function in any schema references incoming_emails, email_attachments or shipment_email_imports (known list: email_attachment_object_readable)'
);
select ok(
  (select p.prosrc !~* '\m(insert|update|delete|truncate)\M'
     from pg_proc p
    where p.oid = to_regprocedure('public.email_attachment_object_readable(text)')),
  'IM-S11b: the one known definer function only reads (no insert, update, delete or truncate in its body)'
);

select ok(
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'incoming_emails' and column_name = 'retry_count'
             and data_type = 'integer' and is_nullable = 'NO' and column_default = '0'),
  'IM-S12: incoming_emails.retry_count exists, integer, NOT NULL, default 0'
);

-- ============================================================
-- PART 2: FIXTURE
-- ============================================================

-- Runs the statement as the current (signed-in) role and returns the rows it would change, or
-- -1 when row level security or a missing privilege refuses it (SQLSTATE 42501). The statement is
-- rolled back in a sub-transaction, so a probe never changes what a later assertion sees: on the
-- old policies one seat's DELETE would otherwise empty the table for every seat after it, and
-- those later assertions would pass for the wrong reason.
create or replace function tests.im_try(p_sql text) returns int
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
  when sqlstate '54000' then return -2;   -- retry cap reached
  when sqlstate '55000' then return -3;   -- retry cooldown
end $$;
grant execute on function tests.im_try(text) to authenticated, service_role;

select tests.create_supabase_user('im_owner',  'im_owner@test.com');
select tests.create_supabase_user('im_b_owner', 'im_b_owner@test.com');
select tests.create_supabase_user('im_proc',   'im_proc@test.com');
select tests.create_supabase_user('im_adm',    'im_adm@test.com');
select tests.create_supabase_user('im_acct',   'im_acct@test.com');
select tests.create_supabase_user('im_ops',    'im_ops@test.com');
select tests.create_supabase_user('im_drv',    'im_drv@test.com');
select tests.create_supabase_user('im_air',    'im_air@test.com');
select tests.create_supabase_user('im_dlv',    'im_dlv@test.com');
select tests.create_supabase_user('im_view',   'im_view@test.com');
select tests.create_supabase_user('im_mem',    'im_mem@test.com');
select tests.create_supabase_user('im_iv',     'im_iv@test.com');
select tests.create_supabase_user('im_appr',   'im_appr@test.com');
select tests.create_supabase_user('im_cp',     'im_cp@test.com');
select tests.create_supabase_user('im_cv',     'im_cv@test.com');
select tests.create_supabase_user('im_off',    'im_off@test.com');
select tests.create_supabase_user('im_x',      'im_x@test.com');

set local role service_role;
select public.create_team_account('Im Tenant A'::text, tests.get_supabase_uid('im_owner'));
select public.create_team_account('Im Tenant B'::text, tests.get_supabase_uid('im_b_owner'));
reset role;

select set_config('test.a', makerkit.get_account_id_by_slug('im-tenant-a')::text, true);
select set_config('test.b', makerkit.get_account_id_by_slug('im-tenant-b')::text, true);

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_proc'),  'invoice_processor'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_adm'),   'invoice_admin'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_acct'),  'lsp_accounts'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_ops'),   'lsp_operations_manager'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_drv'),   'lsp_driver'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_air'),   'lsp_airport_staff'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_dlv'),   'lsp_delivery_staff'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_view'),  'lsp_viewer'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_mem'),   'member'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_iv'),    'invoice_viewer'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_appr'),  'invoice_approver');

-- Two CUSTOM roles on tenant A (the platform's account_custom_roles / account_role_permissions):
-- one holding invoices.process, one holding only invoices.view.
insert into public.roles (name, hierarchy_level) values ('im-cust-proc', 771), ('im-cust-view', 772), ('im-cust-off', 773);
insert into public.account_custom_roles (account_id, role_name, display_name) values
  (current_setting('test.a')::uuid, 'im-cust-proc', 'Im custom processor'),
  (current_setting('test.a')::uuid, 'im-cust-view', 'Im custom viewer');
-- A third custom role that is switched off (is_active false) and still holds invoices.process and
-- shipments.manage: has_custom_permission (dom180) counts active roles only, so it must grant nothing.
insert into public.account_custom_roles (account_id, role_name, display_name, is_active) values
  (current_setting('test.a')::uuid, 'im-cust-off', 'Im custom switched off', false);
insert into public.account_role_permissions (account_id, role_name, permission) values
  (current_setting('test.a')::uuid, 'im-cust-proc', 'invoices.process'),
  (current_setting('test.a')::uuid, 'im-cust-view', 'invoices.view'),
  (current_setting('test.a')::uuid, 'im-cust-off', 'invoices.process'),
  (current_setting('test.a')::uuid, 'im-cust-off', 'shipments.manage');
insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_cp'), 'im-cust-proc'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_cv'), 'im-cust-view'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_off'), 'im-cust-off');

-- One user in both tenants: a driver in A and an invoice_processor in B.
insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('im_x'), 'lsp_driver'),
  (current_setting('test.b')::uuid, tests.get_supabase_uid('im_x'), 'invoice_processor');

-- The mails. Shared rows (the ones refused seats attack and admitted seats read), then one
-- delete victim per admitted seat so a successful delete cannot starve a later assertion.
insert into public.incoming_emails (id, account_id, sender, recipient, subject, body_text, entity_type) values
  ('e1000000-0000-0000-0000-00000000000a', current_setting('test.a')::uuid, 'vendor@example.test', 'inv@a.test', 'A invoice', 'invoice body A', 'invoice'),
  ('e1000000-0000-0000-0000-0000000000a5', current_setting('test.a')::uuid, 'ops@example.test',    'shp@a.test', 'A shipment', 'shipment body A', 'shipment'),
  ('e1000000-0000-0000-0000-00000000000b', current_setting('test.b')::uuid, 'vendor@example.test', 'inv@b.test', 'B invoice', 'invoice body B', 'invoice'),
  ('e1000000-0000-0000-0000-0000000000b5', current_setting('test.b')::uuid, 'ops@example.test',    'shp@b.test', 'B shipment', 'shipment body B', 'shipment'),
  ('e2000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'victim 1', 'x', 'invoice'),
  ('e2000000-0000-0000-0000-000000000002', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'victim 2', 'x', 'invoice'),
  ('e2000000-0000-0000-0000-000000000003', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'victim 3', 'x', 'invoice'),
  ('e2000000-0000-0000-0000-000000000004', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'victim 4', 'x', 'invoice'),
  ('e2000000-0000-0000-0000-0000000000fe', current_setting('test.a')::uuid, 'v@example.test', 'shp@a.test', 'victim owner', 'x', 'shipment'),
  ('e2000000-0000-0000-0000-0000000000ff', current_setting('test.a')::uuid, 'v@example.test', 'shp@a.test', 'victim ops', 'x', 'shipment');

insert into public.incoming_emails (id, account_id, sender, recipient, subject, body_text, entity_type, status, updated_at) values
  ('e3000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'st pending',    'x', 'invoice',  'pending', now() - interval '1 hour'),
  ('e3000000-0000-0000-0000-000000000002', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'st processing', 'x', 'invoice',  'processing', now() - interval '1 hour'),
  ('e3000000-0000-0000-0000-000000000003', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'st processed',  'x', 'invoice',  'processed', now() - interval '1 hour'),
  ('e3000000-0000-0000-0000-000000000004', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'st failed',     'x', 'invoice',  'failed', now() - interval '1 hour'),
  ('e3000000-0000-0000-0000-000000000005', current_setting('test.a')::uuid, 'v@example.test', 'shp@a.test', 'st ship failed', 'x', 'shipment', 'failed', now() - interval '1 hour'),
  ('e3000000-0000-0000-0000-000000000006', current_setting('test.a')::uuid, 'v@example.test', 'shp@a.test', 'st ship pending','x', 'shipment', 'pending', now() - interval '1 hour'),
  ('e3000000-0000-0000-0000-00000000000b', current_setting('test.b')::uuid, 'v@example.test', 'inv@b.test', 'st b failed',    'x', 'invoice',  'failed', now() - interval '1 hour');

-- Retry limit fixtures: failed invoice mails in A with a given retry_count and age.
insert into public.incoming_emails (id, account_id, sender, recipient, subject, body_text, entity_type, status, retry_count, updated_at) values
  ('e4000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'rt count 0',   'x', 'invoice', 'failed', 0, now() - interval '1 hour'),
  ('e4000000-0000-0000-0000-000000000002', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'rt count 2',   'x', 'invoice', 'failed', 2, now() - interval '1 hour'),
  ('e4000000-0000-0000-0000-000000000003', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'rt count 3',   'x', 'invoice', 'failed', 3, now() - interval '1 hour'),
  ('e4000000-0000-0000-0000-000000000004', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'rt just now',  'x', 'invoice', 'failed', 0, now()),
  ('e4000000-0000-0000-0000-000000000005', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'rt 30s ago',   'x', 'invoice', 'failed', 0, now() - interval '30 seconds'),
  ('e4000000-0000-0000-0000-000000000006', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'rt 61s ago',   'x', 'invoice', 'failed', 0, now() - interval '61 seconds'),
  ('e4000000-0000-0000-0000-000000000007', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'rt real one',  'x', 'invoice', 'failed', 1, now() - interval '1 hour'),
  ('e4000000-0000-0000-0000-000000000008', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'rt no change', 'x', 'invoice', 'failed', 0, now() - interval '1 hour'),
  ('e4000000-0000-0000-0000-000000000009', current_setting('test.a')::uuid, 'v@example.test', 'inv@a.test', 'rt count 3 b', 'x', 'invoice', 'failed', 3, now() - interval '1 hour');

insert into public.email_attachments (id, incoming_email_id, file_name, mime_type, size_bytes, storage_path) values
  ('f1000000-0000-0000-0000-00000000000a', 'e1000000-0000-0000-0000-00000000000a',  'a.pdf',  'application/pdf', 10, current_setting('test.a') || '/a.pdf'),
  ('f1000000-0000-0000-0000-0000000000a5', 'e1000000-0000-0000-0000-0000000000a5', 'a.csv',  'text/csv',       10, current_setting('test.a') || '/a.csv'),
  ('f1000000-0000-0000-0000-00000000000b', 'e1000000-0000-0000-0000-00000000000b',  'b.pdf',  'application/pdf', 10, current_setting('test.b') || '/b.pdf'),
  ('f2000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-00000000000a',  'v1.pdf', 'application/pdf', 10, current_setting('test.a') || '/v1.pdf'),
  ('f2000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-00000000000a',  'v2.pdf', 'application/pdf', 10, current_setting('test.a') || '/v2.pdf'),
  ('f2000000-0000-0000-0000-000000000003', 'e1000000-0000-0000-0000-00000000000a',  'v3.pdf', 'application/pdf', 10, current_setting('test.a') || '/v3.pdf'),
  ('f2000000-0000-0000-0000-000000000004', 'e1000000-0000-0000-0000-00000000000a',  'v4.pdf', 'application/pdf', 10, current_setting('test.a') || '/v4.pdf');

insert into public.shipment_email_imports (id, account_id, incoming_email_id, sender) values
  ('d1000000-0000-0000-0000-00000000000a', current_setting('test.a')::uuid, 'e1000000-0000-0000-0000-0000000000a5', 'ops@example.test'),
  ('d1000000-0000-0000-0000-00000000000b', current_setting('test.b')::uuid, 'e1000000-0000-0000-0000-0000000000b5', 'ops@example.test');

-- ============================================================
-- PART 3: BEHAVIOUR, seat by seat
-- ============================================================

-- IM-S7: EFFECTIVE access for anon, measured on rows that exist. The original permissive policies
-- have no TO clause, so their roles are {public}, which includes anon: reading pg_policies for the
-- name 'anon' could not fail. What matters is what anon can actually do, so this runs as anon: no
-- row is readable and no write changes anything. The clean-room grant bridge gives anon nothing on
-- public, which would make every probe fail on privilege and pass for the wrong reason, so the
-- grants a Supabase project gives anon by default are added here (rolled back with the file) and
-- the row level security policies are what is measured.
grant execute on function tests.im_try(text) to anon;
grant usage on schema public to anon;
grant select, insert, update, delete on public.incoming_emails, public.email_attachments, public.shipment_email_imports to anon;
set local role anon;
select ok(
  (select max(r) <= 0 from (values
     (tests.im_try($q$select 1 from public.incoming_emails$q$)),
     (tests.im_try($q$select 1 from public.email_attachments$q$)),
     (tests.im_try($q$select 1 from public.shipment_email_imports$q$)),
     (tests.im_try($q$update public.incoming_emails set status = 'processing'$q$)),
     (tests.im_try($q$update public.email_attachments set file_name = 'tampered'$q$)),
     (tests.im_try($q$delete from public.incoming_emails$q$)),
     (tests.im_try($q$delete from public.email_attachments$q$)),
     (tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$))
   ) as t(r)),
  'IM-S7: anon reads no inbound mail, attachment or shipment import row, and its writes change nothing (effective access, measured on existing rows)'
);
reset role;

select makerkit.authenticate_as('im_drv');
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-01: im_drv (lsp_driver) reads 0 inbound mails'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-02: im_drv (lsp_driver) reads 0 attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-03: im_drv (lsp_driver) updates 0 inbound mails (not even the status)'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'tampered'$q$),
  0,
  'IM-04: im_drv (lsp_driver) updates 0 attachments'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-05: im_drv (lsp_driver) deletes 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-06: im_drv (lsp_driver) deletes 0 attachments'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-07: im_drv (lsp_driver) cannot insert an inbound mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  -1,
  'IM-08: im_drv (lsp_driver) cannot insert an attachment'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-09: im_drv (lsp_driver) reads 0 shipment import rows'
);
select makerkit.authenticate_as('im_air');
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-10: im_air (lsp_airport_staff) reads 0 inbound mails'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-11: im_air (lsp_airport_staff) reads 0 attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-12: im_air (lsp_airport_staff) updates 0 inbound mails (not even the status)'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'tampered'$q$),
  0,
  'IM-13: im_air (lsp_airport_staff) updates 0 attachments'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-14: im_air (lsp_airport_staff) deletes 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-15: im_air (lsp_airport_staff) deletes 0 attachments'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-16: im_air (lsp_airport_staff) cannot insert an inbound mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  -1,
  'IM-17: im_air (lsp_airport_staff) cannot insert an attachment'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-18: im_air (lsp_airport_staff) reads 0 shipment import rows'
);
select makerkit.authenticate_as('im_dlv');
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-19: im_dlv (lsp_delivery_staff) reads 0 inbound mails'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-20: im_dlv (lsp_delivery_staff) reads 0 attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-21: im_dlv (lsp_delivery_staff) updates 0 inbound mails (not even the status)'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'tampered'$q$),
  0,
  'IM-22: im_dlv (lsp_delivery_staff) updates 0 attachments'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-23: im_dlv (lsp_delivery_staff) deletes 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-24: im_dlv (lsp_delivery_staff) deletes 0 attachments'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-25: im_dlv (lsp_delivery_staff) cannot insert an inbound mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  -1,
  'IM-26: im_dlv (lsp_delivery_staff) cannot insert an attachment'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-27: im_dlv (lsp_delivery_staff) reads 0 shipment import rows'
);
select makerkit.authenticate_as('im_view');
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-28: im_view (lsp_viewer) reads 0 inbound mails'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-29: im_view (lsp_viewer) reads 0 attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-30: im_view (lsp_viewer) updates 0 inbound mails (not even the status)'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'tampered'$q$),
  0,
  'IM-31: im_view (lsp_viewer) updates 0 attachments'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-32: im_view (lsp_viewer) deletes 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-33: im_view (lsp_viewer) deletes 0 attachments'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-34: im_view (lsp_viewer) cannot insert an inbound mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  -1,
  'IM-35: im_view (lsp_viewer) cannot insert an attachment'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-36: im_view (lsp_viewer) reads 0 shipment import rows'
);
select makerkit.authenticate_as('im_mem');
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-37: im_mem (member) reads 0 inbound mails'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-38: im_mem (member) reads 0 attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-39: im_mem (member) updates 0 inbound mails (not even the status)'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'tampered'$q$),
  0,
  'IM-40: im_mem (member) updates 0 attachments'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-41: im_mem (member) deletes 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-42: im_mem (member) deletes 0 attachments'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-43: im_mem (member) cannot insert an inbound mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  -1,
  'IM-44: im_mem (member) cannot insert an attachment'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-45: im_mem (member) reads 0 shipment import rows'
);
select makerkit.authenticate_as('im_iv');
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-46: im_iv (invoice_viewer) reads 0 inbound mails'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-47: im_iv (invoice_viewer) reads 0 attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-48: im_iv (invoice_viewer) updates 0 inbound mails (not even the status)'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'tampered'$q$),
  0,
  'IM-49: im_iv (invoice_viewer) updates 0 attachments'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-50: im_iv (invoice_viewer) deletes 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-51: im_iv (invoice_viewer) deletes 0 attachments'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-52: im_iv (invoice_viewer) cannot insert an inbound mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  -1,
  'IM-53: im_iv (invoice_viewer) cannot insert an attachment'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-54: im_iv (invoice_viewer) reads 0 shipment import rows'
);
select makerkit.authenticate_as('im_appr');
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-55: im_appr (invoice_approver) reads 0 inbound mails'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-56: im_appr (invoice_approver) reads 0 attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-57: im_appr (invoice_approver) updates 0 inbound mails (not even the status)'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'tampered'$q$),
  0,
  'IM-58: im_appr (invoice_approver) updates 0 attachments'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-59: im_appr (invoice_approver) deletes 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-60: im_appr (invoice_approver) deletes 0 attachments'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-61: im_appr (invoice_approver) cannot insert an inbound mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  -1,
  'IM-62: im_appr (invoice_approver) cannot insert an attachment'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-63: im_appr (invoice_approver) reads 0 shipment import rows'
);
select makerkit.authenticate_as('im_proc');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-64: im_proc (invoice_processor) reads its account invoice mail'
);
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')),
  0,
  'IM-65: im_proc (invoice_processor) does not read shipment mail or another tenant mail'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-66: im_proc (invoice_processor) reads its invoice mail attachment'
);
select is(
  (select count(*)::int from public.email_attachments where id in ('f1000000-0000-0000-0000-0000000000a5','f1000000-0000-0000-0000-00000000000b')),
  0,
  'IM-67: im_proc (invoice_processor) does not read the shipment mail attachment or another tenant attachment'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-68: im_proc (invoice_processor) still retries a failed invoice mail (failed to processing)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-69: im_proc (invoice_processor) cannot set another status (pending to failed)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')$q$),
  0,
  'IM-70: im_proc (invoice_processor) changes the status of 0 shipment or other-tenant mails'
);
select is(
  tests.im_try($q$update public.incoming_emails set error_message = 'x' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-71: im_proc (invoice_processor) cannot change error_message of its mail (status only)'
);
select is(
  tests.im_try($q$update public.incoming_emails set sender = 'x@example.test' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-72: im_proc (invoice_processor) cannot change the sender of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set entity_type = 'shipment' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-73: im_proc (invoice_processor) cannot change entity_type of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set account_id = current_setting('test.b')::uuid where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-74: im_proc (invoice_processor) cannot move its mail to another account'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing', entity_type = 'shipment' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-75: im_proc (invoice_processor) cannot change entity_type together with status'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'ok.pdf' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-76: im_proc (invoice_processor) updates 0 attachment rows (no signed-in attachment update)'
);
select is(
  tests.im_try($q$update public.email_attachments set incoming_email_id = 'e1000000-0000-0000-0000-0000000000a5' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-77: im_proc (invoice_processor) cannot re-parent an attachment'
);
select is(
  tests.im_try($q$update public.email_attachments set storage_path = current_setting('test.b') || '/b.pdf' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-78: im_proc (invoice_processor) cannot point an attachment at another tenant object'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')$q$),
  0,
  'IM-79: im_proc (invoice_processor) deletes 0 shipment or other-tenant mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000b'$q$),
  0,
  'IM-80: im_proc (invoice_processor) deletes 0 attachments of another tenant'
);
select is(
  tests.im_try($q$delete from public.email_attachments where id = 'f2000000-0000-0000-0000-000000000002'$q$),
  0,
  'IM-81: im_proc (invoice_processor) deletes 0 (no signed-in delete) attachment rows'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id = 'e2000000-0000-0000-0000-000000000002'$q$),
  0,
  'IM-82: im_proc (invoice_processor) deletes 0 (no signed-in delete) mail of its account'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-83: im_proc (invoice_processor) cannot insert an invoice mail, even on its own account'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, current_setting('test.b') || '/b.pdf')$q$),
  -1,
  'IM-84: im_proc (invoice_processor) cannot insert an attachment naming another tenant object'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.b')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-85: im_proc (invoice_processor) cannot insert a mail into another tenant'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-86: im_proc (invoice_processor) reads 0 shipment import rows (no shipments.manage)'
);
select makerkit.authenticate_as('im_adm');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-87: im_adm (invoice_admin) reads its account invoice mail'
);
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')),
  0,
  'IM-88: im_adm (invoice_admin) does not read shipment mail or another tenant mail'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-89: im_adm (invoice_admin) reads its invoice mail attachment'
);
select is(
  (select count(*)::int from public.email_attachments where id in ('f1000000-0000-0000-0000-0000000000a5','f1000000-0000-0000-0000-00000000000b')),
  0,
  'IM-90: im_adm (invoice_admin) does not read the shipment mail attachment or another tenant attachment'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-91: im_adm (invoice_admin) still retries a failed invoice mail (failed to processing)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-92: im_adm (invoice_admin) cannot set another status (pending to failed)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')$q$),
  0,
  'IM-93: im_adm (invoice_admin) changes the status of 0 shipment or other-tenant mails'
);
select is(
  tests.im_try($q$update public.incoming_emails set error_message = 'x' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-94: im_adm (invoice_admin) cannot change error_message of its mail (status only)'
);
select is(
  tests.im_try($q$update public.incoming_emails set sender = 'x@example.test' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-95: im_adm (invoice_admin) cannot change the sender of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set entity_type = 'shipment' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-96: im_adm (invoice_admin) cannot change entity_type of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set account_id = current_setting('test.b')::uuid where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-97: im_adm (invoice_admin) cannot move its mail to another account'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing', entity_type = 'shipment' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-98: im_adm (invoice_admin) cannot change entity_type together with status'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'ok.pdf' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-99: im_adm (invoice_admin) updates 0 attachment rows (no signed-in attachment update)'
);
select is(
  tests.im_try($q$update public.email_attachments set incoming_email_id = 'e1000000-0000-0000-0000-0000000000a5' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-100: im_adm (invoice_admin) cannot re-parent an attachment'
);
select is(
  tests.im_try($q$update public.email_attachments set storage_path = current_setting('test.b') || '/b.pdf' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-101: im_adm (invoice_admin) cannot point an attachment at another tenant object'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')$q$),
  0,
  'IM-102: im_adm (invoice_admin) deletes 0 shipment or other-tenant mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000b'$q$),
  0,
  'IM-103: im_adm (invoice_admin) deletes 0 attachments of another tenant'
);
select is(
  tests.im_try($q$delete from public.email_attachments where id = 'f2000000-0000-0000-0000-000000000003'$q$),
  0,
  'IM-104: im_adm (invoice_admin) deletes 0 (no signed-in delete) attachment rows'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id = 'e2000000-0000-0000-0000-000000000003'$q$),
  0,
  'IM-105: im_adm (invoice_admin) deletes 0 (no signed-in delete) mail of its account'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-106: im_adm (invoice_admin) cannot insert an invoice mail, even on its own account'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, current_setting('test.b') || '/b.pdf')$q$),
  -1,
  'IM-107: im_adm (invoice_admin) cannot insert an attachment naming another tenant object'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.b')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-108: im_adm (invoice_admin) cannot insert a mail into another tenant'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-109: im_adm (invoice_admin) reads 0 shipment import rows (no shipments.manage)'
);
select makerkit.authenticate_as('im_acct');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-110: im_acct (lsp_accounts) reads its account invoice mail'
);
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')),
  0,
  'IM-111: im_acct (lsp_accounts) does not read shipment mail or another tenant mail'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-112: im_acct (lsp_accounts) reads its invoice mail attachment'
);
select is(
  (select count(*)::int from public.email_attachments where id in ('f1000000-0000-0000-0000-0000000000a5','f1000000-0000-0000-0000-00000000000b')),
  0,
  'IM-113: im_acct (lsp_accounts) does not read the shipment mail attachment or another tenant attachment'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-114: im_acct (lsp_accounts) still retries a failed invoice mail (failed to processing)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-115: im_acct (lsp_accounts) cannot set another status (pending to failed)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')$q$),
  0,
  'IM-116: im_acct (lsp_accounts) changes the status of 0 shipment or other-tenant mails'
);
select is(
  tests.im_try($q$update public.incoming_emails set error_message = 'x' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-117: im_acct (lsp_accounts) cannot change error_message of its mail (status only)'
);
select is(
  tests.im_try($q$update public.incoming_emails set sender = 'x@example.test' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-118: im_acct (lsp_accounts) cannot change the sender of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set entity_type = 'shipment' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-119: im_acct (lsp_accounts) cannot change entity_type of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set account_id = current_setting('test.b')::uuid where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-120: im_acct (lsp_accounts) cannot move its mail to another account'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing', entity_type = 'shipment' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-121: im_acct (lsp_accounts) cannot change entity_type together with status'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'ok.pdf' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-122: im_acct (lsp_accounts) updates 0 attachment rows (no signed-in attachment update)'
);
select is(
  tests.im_try($q$update public.email_attachments set incoming_email_id = 'e1000000-0000-0000-0000-0000000000a5' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-123: im_acct (lsp_accounts) cannot re-parent an attachment'
);
select is(
  tests.im_try($q$update public.email_attachments set storage_path = current_setting('test.b') || '/b.pdf' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-124: im_acct (lsp_accounts) cannot point an attachment at another tenant object'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')$q$),
  0,
  'IM-125: im_acct (lsp_accounts) deletes 0 shipment or other-tenant mails'
);
select is(
  tests.im_try($q$delete from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000b'$q$),
  0,
  'IM-126: im_acct (lsp_accounts) deletes 0 attachments of another tenant'
);
select is(
  tests.im_try($q$delete from public.email_attachments where id = 'f2000000-0000-0000-0000-000000000004'$q$),
  0,
  'IM-127: im_acct (lsp_accounts) deletes 0 (no signed-in delete) attachment rows'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id = 'e2000000-0000-0000-0000-000000000004'$q$),
  0,
  'IM-128: im_acct (lsp_accounts) deletes 0 (no signed-in delete) mail of its account'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-129: im_acct (lsp_accounts) cannot insert an invoice mail, even on its own account'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, current_setting('test.b') || '/b.pdf')$q$),
  -1,
  'IM-130: im_acct (lsp_accounts) cannot insert an attachment naming another tenant object'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.b')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-131: im_acct (lsp_accounts) cannot insert a mail into another tenant'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-132: im_acct (lsp_accounts) reads 0 shipment import rows (no shipments.manage)'
);
select makerkit.authenticate_as('im_owner');
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-0000000000a5')),
  2,
  'IM-133: im_owner (owner) reads its account invoice mail and shipment mail'
);
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')),
  0,
  'IM-134: im_owner (owner) does not read another tenant mail'
);
select is(
  (select count(*)::int from public.email_attachments where id in ('f1000000-0000-0000-0000-00000000000a','f1000000-0000-0000-0000-0000000000a5')),
  2,
  'IM-135: im_owner (owner) reads both attachments of its account'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000b'),
  0,
  'IM-136: im_owner (owner) does not read another tenant attachment'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-137: im_owner (owner) still retries a failed invoice mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000005'$q$),
  -1,
  'IM-138: im_owner (owner) cannot retry a failed shipment mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000006'$q$),
  -1,
  'IM-139: im_owner (owner) cannot set a pending shipment mail to processing'
);
select is(
  tests.im_try($q$update public.incoming_emails set error_message = 'x' where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-140: im_owner (owner) cannot change error_message of its mail (status only)'
);
select is(
  tests.im_try($q$update public.incoming_emails set sender = 'x@example.test' where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-141: im_owner (owner) cannot change the sender of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set entity_type = 'invoice' where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-142: im_owner (owner) cannot change entity_type of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set account_id = current_setting('test.b')::uuid where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-143: im_owner (owner) cannot move its mail to another account'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing', entity_type = 'invoice' where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-144: im_owner (owner) cannot change entity_type together with status'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'ok.pdf' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-145: im_owner (owner) updates 0 attachment rows'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id in ('e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')$q$),
  0,
  'IM-146: im_owner (owner) changes the status of 0 mails of another tenant'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')$q$),
  0,
  'IM-147: im_owner (owner) deletes 0 mails of another tenant'
);
select is(
  tests.im_try($q$delete from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000b'$q$),
  0,
  'IM-148: im_owner (owner) deletes 0 attachments of another tenant'
);
select is(
  tests.im_try($q$delete from public.email_attachments where id = 'f2000000-0000-0000-0000-000000000001'$q$),
  0,
  'IM-149: im_owner (owner) deletes 0 (no signed-in delete) an attachment row'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id in ('e2000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-0000000000fe')$q$),
  0,
  'IM-150: im_owner (owner) deletes 0 (no signed-in delete) invoice and shipment mail of its account'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-151: im_owner (owner) cannot insert an invoice mail'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject, entity_type, status) values (current_setting('test.a')::uuid, 'x@example.test', 'planted', 'shipment', 'processing')$q$),
  -1,
  'IM-152: im_owner (owner) cannot insert a shipment mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-0000000000a5', 'p.csv', 'text/csv', 1, current_setting('test.b') || '/b.pdf')$q$),
  -1,
  'IM-153: im_owner (owner) cannot insert an attachment naming another tenant object'
);
select is(
  (select count(*)::int from public.shipment_email_imports where id in ('d1000000-0000-0000-0000-00000000000a','d1000000-0000-0000-0000-00000000000b')),
  1,
  'IM-154: im_owner (owner) reads its own shipment import row and not another tenant'
);
select makerkit.authenticate_as('im_proc');
select is(
  tests.im_try($q$update public.incoming_emails set status = 'pending' where id = 'e3000000-0000-0000-0000-000000000001'$q$),
  1,
  'IM-155: im_proc (invoice_processor) status pending to pending on an invoice mail: same value, allowed'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000001'$q$),
  -1,
  'IM-156: im_proc (invoice_processor) status pending to processing on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processed' where id = 'e3000000-0000-0000-0000-000000000001'$q$),
  -1,
  'IM-157: im_proc (invoice_processor) status pending to processed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e3000000-0000-0000-0000-000000000001'$q$),
  -1,
  'IM-158: im_proc (invoice_processor) status pending to failed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'pending' where id = 'e3000000-0000-0000-0000-000000000002'$q$),
  -1,
  'IM-159: im_proc (invoice_processor) status processing to pending on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000002'$q$),
  1,
  'IM-160: im_proc (invoice_processor) status processing to processing on an invoice mail: same value, allowed'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processed' where id = 'e3000000-0000-0000-0000-000000000002'$q$),
  -1,
  'IM-161: im_proc (invoice_processor) status processing to processed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e3000000-0000-0000-0000-000000000002'$q$),
  -1,
  'IM-162: im_proc (invoice_processor) status processing to failed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'pending' where id = 'e3000000-0000-0000-0000-000000000003'$q$),
  -1,
  'IM-163: im_proc (invoice_processor) status processed to pending on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000003'$q$),
  -1,
  'IM-164: im_proc (invoice_processor) status processed to processing on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processed' where id = 'e3000000-0000-0000-0000-000000000003'$q$),
  1,
  'IM-165: im_proc (invoice_processor) status processed to processed on an invoice mail: same value, allowed'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e3000000-0000-0000-0000-000000000003'$q$),
  -1,
  'IM-166: im_proc (invoice_processor) status processed to failed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'pending' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  -1,
  'IM-167: im_proc (invoice_processor) status failed to pending on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-168: im_proc (invoice_processor) status failed to processing on an invoice mail: Retry, allowed'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processed' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  -1,
  'IM-169: im_proc (invoice_processor) status failed to processed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-170: im_proc (invoice_processor) status failed to failed on an invoice mail: same value, allowed'
);
select makerkit.authenticate_as('im_owner');
select is(
  tests.im_try($q$update public.incoming_emails set status = 'pending' where id = 'e3000000-0000-0000-0000-000000000001'$q$),
  1,
  'IM-171: im_owner (owner) status pending to pending on an invoice mail: same value, allowed'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000001'$q$),
  -1,
  'IM-172: im_owner (owner) status pending to processing on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processed' where id = 'e3000000-0000-0000-0000-000000000001'$q$),
  -1,
  'IM-173: im_owner (owner) status pending to processed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e3000000-0000-0000-0000-000000000001'$q$),
  -1,
  'IM-174: im_owner (owner) status pending to failed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'pending' where id = 'e3000000-0000-0000-0000-000000000002'$q$),
  -1,
  'IM-175: im_owner (owner) status processing to pending on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000002'$q$),
  1,
  'IM-176: im_owner (owner) status processing to processing on an invoice mail: same value, allowed'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processed' where id = 'e3000000-0000-0000-0000-000000000002'$q$),
  -1,
  'IM-177: im_owner (owner) status processing to processed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e3000000-0000-0000-0000-000000000002'$q$),
  -1,
  'IM-178: im_owner (owner) status processing to failed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'pending' where id = 'e3000000-0000-0000-0000-000000000003'$q$),
  -1,
  'IM-179: im_owner (owner) status processed to pending on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000003'$q$),
  -1,
  'IM-180: im_owner (owner) status processed to processing on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processed' where id = 'e3000000-0000-0000-0000-000000000003'$q$),
  1,
  'IM-181: im_owner (owner) status processed to processed on an invoice mail: same value, allowed'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e3000000-0000-0000-0000-000000000003'$q$),
  -1,
  'IM-182: im_owner (owner) status processed to failed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'pending' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  -1,
  'IM-183: im_owner (owner) status failed to pending on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-184: im_owner (owner) status failed to processing on an invoice mail: Retry, allowed'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processed' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  -1,
  'IM-185: im_owner (owner) status failed to processed on an invoice mail: refused'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'failed' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-186: im_owner (owner) status failed to failed on an invoice mail: same value, allowed'
);
select makerkit.authenticate_as('im_proc');
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e4000000-0000-0000-0000-000000000001'$q$),
  1,
  'IM-187: im_proc (invoice_processor) retries a failed mail with 0 retries used'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e4000000-0000-0000-0000-000000000002'$q$),
  1,
  'IM-188: im_proc (invoice_processor) retries a failed mail with 2 of 3 retries used (the third)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e4000000-0000-0000-0000-000000000003'$q$),
  -2,
  'IM-189: im_proc (invoice_processor) is refused a Retry on a mail that has used its 3 retries (SQLSTATE 54000)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e4000000-0000-0000-0000-000000000004'$q$),
  -3,
  'IM-190: im_proc (invoice_processor) is refused a Retry on a mail that changed just now (SQLSTATE 55000)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e4000000-0000-0000-0000-000000000005'$q$),
  -3,
  'IM-191: im_proc (invoice_processor) is refused a Retry on a mail that changed 30 seconds ago'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e4000000-0000-0000-0000-000000000006'$q$),
  1,
  'IM-192: im_proc (invoice_processor) may Retry a mail that changed 61 seconds ago'
);
select is(
  tests.im_try($q$update public.incoming_emails set retry_count = 0 where id = 'e4000000-0000-0000-0000-000000000003'$q$),
  -1,
  'IM-193: im_proc (invoice_processor) cannot reset retry_count'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing', retry_count = 0 where id = 'e4000000-0000-0000-0000-000000000003'$q$),
  -1,
  'IM-194: im_proc (invoice_processor) cannot reset retry_count while retrying'
);
select is(
  tests.im_try($q$update public.incoming_emails set retry_count = 99 where id = 'e4000000-0000-0000-0000-000000000001'$q$),
  -1,
  'IM-195: im_proc (invoice_processor) cannot set retry_count to any value'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing', retry_count = retry_count where id = 'e4000000-0000-0000-0000-000000000003'$q$),
  -2,
  'IM-196: im_proc (invoice_processor): naming retry_count unchanged does not bypass the cap'
);
update public.incoming_emails set status = 'processing' where id = 'e4000000-0000-0000-0000-000000000007';
update public.incoming_emails set status = 'failed' where id = 'e4000000-0000-0000-0000-000000000008';
select is(
  (select count(*)::int from public.incoming_emails where id = 'e4000000-0000-0000-0000-000000000007' and retry_count = 2 and status = 'processing'),
  1,
  'IM-197: im_proc (invoice_processor): a real Retry moved failed to processing and the trigger raised retry_count from 1 to 2'
);
select is(
  (select count(*)::int from public.incoming_emails where id = 'e4000000-0000-0000-0000-000000000008' and retry_count = 0 and status = 'failed'),
  1,
  'IM-198: im_proc (invoice_processor): an update that leaves the status alone does not count as a Retry'
);
select makerkit.authenticate_as('im_owner');
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e4000000-0000-0000-0000-000000000009'$q$),
  -2,
  'IM-199: im_owner (owner) is also refused a Retry beyond 3'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e4000000-0000-0000-0000-000000000001'$q$),
  1,
  'IM-200: im_owner (owner) may Retry within the limit'
);
reset role;
set local role service_role;
select is(
  tests.im_try($q$update public.incoming_emails set retry_count = 0, status = 'processing' where id = 'e4000000-0000-0000-0000-000000000003'$q$),
  1,
  'IM-201: service role can still reset retry_count and set any status (the trigger returns at once)'
);
reset role;
select makerkit.authenticate_as('im_drv');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-202: im_drv: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_air');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-203: im_air: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_dlv');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-204: im_dlv: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_view');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-205: im_view: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_mem');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-206: im_mem: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_iv');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-207: im_iv: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_appr');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-208: im_appr: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_proc');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-209: im_proc: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_adm');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-210: im_adm: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_acct');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-211: im_acct: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_owner');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-212: im_owner: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_ops');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-213: im_ops: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_cp');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-214: im_cp: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_cv');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-215: im_cv: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_x');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-216: im_x: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_b_owner');
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-217: im_b_owner: accounts_with_any_permission answers exactly as has_permission does, for both permission sets and both tenants'
);
select makerkit.authenticate_as('im_cp');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-218: im_cp (custom role with invoices.process) reads its account invoice mail'
);
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')),
  0,
  'IM-219: im_cp (custom role with invoices.process) does not read shipment mail or another tenant mail'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-220: im_cp (custom role with invoices.process) reads the invoice mail attachment'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-221: im_cp (custom role with invoices.process) still retries a failed invoice mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set error_message = 'x' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-222: im_cp (custom role with invoices.process) cannot change error_message'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id = 'e2000000-0000-0000-0000-000000000004'$q$),
  0,
  'IM-223: im_cp (custom role with invoices.process) deletes 0 (no signed-in delete) mail of its account'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-224: im_cp (custom role with invoices.process) cannot insert an inbound mail'
);
select makerkit.authenticate_as('im_cv');
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-225: im_cv (custom role with only invoices.view) reads 0 inbound mails'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-226: im_cv (custom role with only invoices.view) reads 0 attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-227: im_cv (custom role with only invoices.view) updates 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-228: im_cv (custom role with only invoices.view) deletes 0 inbound mails'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-229: im_cv (custom role with only invoices.view) cannot insert an inbound mail'
);
select makerkit.authenticate_as('im_off');
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-0000000000a5')),
  0,
  'IM-229a: im_off (switched-off custom role holding invoices.process) reads no inbound mail'
);
select is(
  (select count(*)::int from public.email_attachments where id in ('f1000000-0000-0000-0000-00000000000a','f1000000-0000-0000-0000-0000000000a5')),
  0,
  'IM-229b: im_off (switched-off custom role holding invoices.process) reads no attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  0,
  'IM-229c: im_off (switched-off custom role holding invoices.process) cannot retry a failed invoice mail'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id = 'e2000000-0000-0000-0000-000000000003'$q$),
  0,
  'IM-229d: im_off (switched-off custom role holding invoices.process) deletes no inbound mail'
);
select is(
  (select bool_and(
        (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
          = (public.has_permission((select auth.uid()), t.id, 'invoices.process'::public.app_permissions)
             or public.has_permission((select auth.uid()), t.id, 'invoices.admin'::public.app_permissions))
        and (t.id in (select public.accounts_with_any_permission(array['shipments.manage'])))
          = public.has_permission((select auth.uid()), t.id, 'shipments.manage'::public.app_permissions)
        and not (t.id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin','shipments.manage']))))
      from (values (current_setting('test.a')::uuid), (current_setting('test.b')::uuid)) as t(id)),
  true,
  'IM-229e: im_off: accounts_with_any_permission answers as has_permission does and names no account for a switched-off custom role'
);
-- A role that merely INHERITS authenticated (granted it) is still a signed-in session for the update
-- trigger: the claims stay those of im_proc, the statement runs as im_authx.
reset role;
create role im_authx nologin;
grant authenticated to im_authx;
select makerkit.authenticate_as('im_proc');
set local role im_authx;
select is(
  tests.im_try($q$update public.incoming_emails set error_message = 'x' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-229f: a role that inherits authenticated (as im_proc) cannot change error_message: the trigger counts it as signed in'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000004'$q$),
  1,
  'IM-229g: the same role can still Retry a failed invoice mail (positive control)'
);
reset role;
select makerkit.authenticate_as('im_x');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-00000000000b'),
  1,
  'IM-230: im_x (lsp_driver in A, invoice_processor in B) reads tenant B invoice mail'
);
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-0000000000b5')),
  0,
  'IM-231: im_x (lsp_driver in A, invoice_processor in B) reads none of tenant A mail and no B shipment mail'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000b'),
  1,
  'IM-232: im_x (lsp_driver in A, invoice_processor in B) reads tenant B attachment'
);
select is(
  (select count(*)::int from public.email_attachments where id in ('f1000000-0000-0000-0000-00000000000a','f1000000-0000-0000-0000-0000000000a5')),
  0,
  'IM-233: im_x (lsp_driver in A, invoice_processor in B) reads none of tenant A attachments'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-00000000000b'$q$),
  1,
  'IM-234: im_x (lsp_driver in A, invoice_processor in B) retries a failed tenant B invoice mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-0000000000a5')$q$),
  0,
  'IM-235: im_x (lsp_driver in A, invoice_processor in B) changes the status of 0 tenant A mails'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-0000000000a5')$q$),
  0,
  'IM-236: im_x (lsp_driver in A, invoice_processor in B) deletes 0 tenant A mails'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-237: im_x (lsp_driver in A, invoice_processor in B) cannot insert a mail into tenant A'
);
select makerkit.authenticate_as('im_ops');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-0000000000a5'),
  1,
  'IM-238: im_ops (lsp_operations_manager) reads its account shipment mail'
);
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')),
  0,
  'IM-239: im_ops (lsp_operations_manager) does not read invoice mail or another tenant mail'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-0000000000a5'),
  1,
  'IM-240: im_ops (lsp_operations_manager) reads the shipment mail attachment'
);
select is(
  (select count(*)::int from public.email_attachments where id in ('f1000000-0000-0000-0000-00000000000a','f1000000-0000-0000-0000-00000000000b')),
  0,
  'IM-241: im_ops (lsp_operations_manager) does not read the invoice mail attachment'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000005'$q$),
  -1,
  'IM-242: im_ops (lsp_operations_manager) cannot retry a failed shipment mail (no signed-in status change on shipment mail)'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e3000000-0000-0000-0000-000000000006'$q$),
  -1,
  'IM-243: im_ops (lsp_operations_manager) cannot set a pending shipment mail to processing'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-244: im_ops (lsp_operations_manager) changes the status of 0 invoice mails'
);
select is(
  tests.im_try($q$update public.incoming_emails set error_message = 'x' where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-245: im_ops (lsp_operations_manager) cannot change error_message of its mail (status only)'
);
select is(
  tests.im_try($q$update public.incoming_emails set sender = 'x@example.test' where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-246: im_ops (lsp_operations_manager) cannot change the sender of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set entity_type = 'invoice' where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-247: im_ops (lsp_operations_manager) cannot change entity_type of its mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set account_id = current_setting('test.b')::uuid where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-248: im_ops (lsp_operations_manager) cannot move its mail to another account'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing', entity_type = 'invoice' where id = 'e1000000-0000-0000-0000-0000000000a5'$q$),
  -1,
  'IM-249: im_ops (lsp_operations_manager) cannot change entity_type together with status'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id = 'e2000000-0000-0000-0000-0000000000ff'$q$),
  0,
  'IM-250: im_ops (lsp_operations_manager) deletes 0 (no signed-in delete) a shipment mail of its account'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-251: im_ops (lsp_operations_manager) deletes 0 invoice mails'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject, entity_type, status) values (current_setting('test.a')::uuid, 'x@example.test', 'planted', 'shipment', 'processing')$q$),
  -1,
  'IM-252: im_ops (lsp_operations_manager) cannot insert a shipment mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-0000000000a5', 'p.csv', 'text/csv', 1, current_setting('test.b') || '/b.pdf')$q$),
  -1,
  'IM-253: im_ops (lsp_operations_manager) cannot insert an attachment naming another tenant object'
);
select is(
  tests.im_try($q$update public.email_attachments set storage_path = current_setting('test.b') || '/b.pdf' where id = 'f1000000-0000-0000-0000-0000000000a5'$q$),
  0,
  'IM-254: im_ops (lsp_operations_manager) cannot point an attachment at another tenant object'
);
select is(
  (select count(*)::int from public.shipment_email_imports where id = 'd1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-255: im_ops (lsp_operations_manager) reads its shipment import row'
);
select is(
  (select count(*)::int from public.shipment_email_imports where id = 'd1000000-0000-0000-0000-00000000000b'),
  0,
  'IM-256: im_ops (lsp_operations_manager) does not read another tenant shipment import row'
);
select makerkit.authenticate_as('im_b_owner');
select is(
  (select count(*)::int from public.incoming_emails where true),
  3,
  'IM-257: tenant B owner reads exactly the three tenant B mails'
);
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-0000000000a5')),
  0,
  'IM-258: tenant B owner reads none of tenant A mails'
);
select is(
  (select count(*)::int from public.email_attachments where id in ('f1000000-0000-0000-0000-00000000000a','f1000000-0000-0000-0000-0000000000a5')),
  0,
  'IM-259: tenant B owner reads none of tenant A attachments'
);
select is(
  (select count(*)::int from public.shipment_email_imports where id = 'd1000000-0000-0000-0000-00000000000a'),
  0,
  'IM-260: tenant B owner reads none of tenant A shipment imports'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-0000000000a5')$q$),
  0,
  'IM-261: tenant B owner changes the status of 0 tenant A mails'
);
select is(
  tests.im_try($q$delete from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-0000000000a5')$q$),
  0,
  'IM-262: tenant B owner deletes 0 tenant A mails'
);
reset role;
set local role service_role;
select is(
  (select count(*)::int from public.incoming_emails where id in ('e1000000-0000-0000-0000-00000000000a','e1000000-0000-0000-0000-0000000000a5','e1000000-0000-0000-0000-00000000000b','e1000000-0000-0000-0000-0000000000b5')),
  4,
  'IM-263: service role (webhook, edge function, cron) still reads every mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  1,
  'IM-264: service role still updates the status of a mail'
);
select is(
  tests.im_try($q$update public.incoming_emails set error_message = 'x', entity_type = 'shipment' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  1,
  'IM-265: service role still updates any column of a mail (the trigger returns at once)'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  1,
  'IM-266: service role still inserts a mail'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  1,
  'IM-267: service role still inserts an attachment'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'ok.pdf' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  1,
  'IM-268: service role still updates an attachment row'
);
reset role;
create policy im_tmp_open_mail on public.incoming_emails as permissive for all to public using (true) with check (true);
create policy im_tmp_open_att on public.email_attachments as permissive for all to public using (true) with check (true);
create policy im_tmp_open_imp on public.shipment_email_imports as permissive for select to public using (true);
select makerkit.authenticate_as('im_drv');
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-269: im_drv (lsp_driver), with a policy that admits everything: still reads 0 attachments'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-270: im_drv (lsp_driver), with a policy that admits everything: still deletes 0 attachments'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'x'$q$),
  0,
  'IM-271: im_drv (lsp_driver), with a policy that admits everything: still updates 0 attachments'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  -1,
  'IM-272: im_drv (lsp_driver), with a policy that admits everything: still cannot insert an attachment'
);
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-273: im_drv (lsp_driver), with a policy that admits everything: still reads 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-274: im_drv (lsp_driver), with a policy that admits everything: still deletes 0 inbound mails'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-275: im_drv (lsp_driver), with a policy that admits everything: still updates 0 inbound mails'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-276: im_drv (lsp_driver), with a policy that admits everything: still cannot insert an inbound mail'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-277: im_drv (lsp_driver), with a policy that admits everything: still reads 0 shipment import rows'
);
select makerkit.authenticate_as('im_mem');
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-278: im_mem (member), with a policy that admits everything: still reads 0 attachments'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-279: im_mem (member), with a policy that admits everything: still deletes 0 attachments'
);
select is(
  tests.im_try($q$update public.email_attachments set file_name = 'x'$q$),
  0,
  'IM-280: im_mem (member), with a policy that admits everything: still updates 0 attachments'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, 'planted/p.pdf')$q$),
  -1,
  'IM-281: im_mem (member), with a policy that admits everything: still cannot insert an attachment'
);
select is(
  (select count(*)::int from public.incoming_emails where true),
  0,
  'IM-282: im_mem (member), with a policy that admits everything: still reads 0 inbound mails'
);
select is(
  tests.im_try($q$delete from public.incoming_emails$q$),
  0,
  'IM-283: im_mem (member), with a policy that admits everything: still deletes 0 inbound mails'
);
select is(
  tests.im_try($q$update public.incoming_emails set status = 'processing'$q$),
  0,
  'IM-284: im_mem (member), with a policy that admits everything: still updates 0 inbound mails'
);
select is(
  tests.im_try($q$insert into public.incoming_emails (account_id, sender, subject) values (current_setting('test.a')::uuid, 'x@example.test', 'planted')$q$),
  -1,
  'IM-285: im_mem (member), with a policy that admits everything: still cannot insert an inbound mail'
);
select is(
  (select count(*)::int from public.shipment_email_imports where true),
  0,
  'IM-286: im_mem (member), with a policy that admits everything: still reads 0 shipment import rows'
);
select makerkit.authenticate_as('im_proc');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-0000000000a5'),
  0,
  'IM-287: im_proc (invoice_processor), with a policy that admits everything: still does not read shipment mail'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-0000000000a5'),
  0,
  'IM-288: im_proc (invoice_processor), with a policy that admits everything: still does not read the shipment mail attachment'
);
select is(
  tests.im_try($q$delete from public.email_attachments where id = 'f1000000-0000-0000-0000-0000000000a5'$q$),
  0,
  'IM-289: im_proc (invoice_processor), with a policy that admits everything: still deletes 0 shipment attachments'
);
select is(
  tests.im_try($q$insert into public.email_attachments (incoming_email_id, file_name, mime_type, size_bytes, storage_path) values ('e1000000-0000-0000-0000-00000000000a', 'p.csv', 'text/csv', 1, current_setting('test.b') || '/b.pdf')$q$),
  -1,
  'IM-290: im_proc (invoice_processor), with a policy that admits everything: still cannot insert an attachment naming another tenant object'
);
select is(
  tests.im_try($q$update public.email_attachments set storage_path = current_setting('test.b') || '/b.pdf' where id = 'f1000000-0000-0000-0000-00000000000a'$q$),
  0,
  'IM-291: im_proc (invoice_processor), with a policy that admits everything: still cannot repoint an attachment'
);
select is(
  tests.im_try($q$update public.incoming_emails set entity_type = 'shipment' where id = 'e1000000-0000-0000-0000-00000000000a'$q$),
  -1,
  'IM-292: im_proc (invoice_processor), with a policy that admits everything: still cannot change entity_type (the trigger)'
);
select makerkit.authenticate_as('im_ops');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-00000000000a'),
  0,
  'IM-293: im_ops (lsp_operations_manager), with a policy that admits everything: still does not read invoice mail'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000a'),
  0,
  'IM-294: im_ops (lsp_operations_manager), with a policy that admits everything: still does not read the invoice mail attachment'
);
reset role;
drop policy incoming_emails_gate_select on public.incoming_emails;
select makerkit.authenticate_as('im_drv');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-295: im_drv (lsp_driver), parent SELECT gate removed: the parent mail is visible to it (so the next lines test the attachment gates alone)'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-296: im_drv (lsp_driver), parent SELECT gate removed: the attachment gate still refuses it every attachment'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-297: im_drv (lsp_driver), parent SELECT gate removed: the attachment gate still refuses every delete'
);
select makerkit.authenticate_as('im_mem');
select is(
  (select count(*)::int from public.incoming_emails where id = 'e1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-298: im_mem (member), parent SELECT gate removed: the parent mail is visible to it (so the next lines test the attachment gates alone)'
);
select is(
  (select count(*)::int from public.email_attachments where true),
  0,
  'IM-299: im_mem (member), parent SELECT gate removed: the attachment gate still refuses it every attachment'
);
select is(
  tests.im_try($q$delete from public.email_attachments$q$),
  0,
  'IM-300: im_mem (member), parent SELECT gate removed: the attachment gate still refuses every delete'
);
select makerkit.authenticate_as('im_proc');
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000a'),
  1,
  'IM-301: im_proc (invoice_processor), parent SELECT gate removed: the attachment gate admits the invoice attachment'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-0000000000a5'),
  0,
  'IM-302: im_proc (invoice_processor), parent SELECT gate removed: the attachment gate refuses the shipment attachment'
);
select makerkit.authenticate_as('im_ops');
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-0000000000a5'),
  1,
  'IM-303: im_ops (lsp_operations_manager), parent SELECT gate removed: the attachment gate admits the shipment attachment'
);
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000a'),
  0,
  'IM-304: im_ops (lsp_operations_manager), parent SELECT gate removed: the attachment gate refuses the invoice attachment'
);
select makerkit.authenticate_as('im_x');
select is(
  (select count(*)::int from public.email_attachments where id = 'f1000000-0000-0000-0000-00000000000b'),
  1,
  'IM-305: im_x (lsp_driver in A, invoice_processor in B), parent SELECT gate removed: the attachment gate admits tenant B attachment'
);
select is(
  (select count(*)::int from public.email_attachments where id in ('f1000000-0000-0000-0000-00000000000a','f1000000-0000-0000-0000-0000000000a5')),
  0,
  'IM-306: im_x (lsp_driver in A, invoice_processor in B), parent SELECT gate removed: the attachment gate refuses tenant A attachments'
);
reset role;

select * from finish();
ROLLBACK;
