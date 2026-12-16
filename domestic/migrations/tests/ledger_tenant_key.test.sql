-- ============================================================================
-- TRZ-173 · dom120 · the command ledger is keyed by (account_id, operation_id)
-- ============================================================================
-- processed_operations (dom005) and photo_upload_staging (dom010) were keyed by operation_id
-- ALONE, and lr_documents (dom010) carried a UNIQUE on operation_id alone, across every tenant.
-- A command or photo drained under the wrong tenant therefore consumed the operation_id for the
-- rightful tenant, whose retry was then an HTTP 500 on the primary key for ever (the demo API's
-- replay lookup is RLS-scoped and cannot see the other tenant's row, so it tries the insert).
--
-- This file is the SCHEMA half of the proof, in both directions: the keys have the intended shape,
-- two tenants can hold one operation_id, one tenant still cannot hold it twice, and the row level
-- security that scopes these tables is unchanged by the re-key. The BEHAVIOURAL half, through the
-- real API with two different people and with one person at two companies, is
-- packages/demo-api/ledgerTenantKey.integration.test.ts.
--
-- Fixtures are this file's own and the whole file rolls back.
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(27);

select tests.create_supabase_user('lk_a', 'lk_a@test.com');
select tests.create_supabase_user('lk_b', 'lk_b@test.com');
set local role postgres;
select public.create_team_account('LkTeamA'::text, tests.get_supabase_uid('lk_a'));
select public.create_team_account('LkTeamB'::text, tests.get_supabase_uid('lk_b'));
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('lk_a'), makerkit.get_account_id_by_slug('lkteama'), 'owner'),
       (tests.get_supabase_uid('lk_b'), makerkit.get_account_id_by_slug('lkteamb'), 'owner')
on conflict do nothing;

-- One id shared by both tenants, the two accounts, and one parent LR each (lr_documents needs one).
create temporary table lk as
select '00000000-0000-4000-8000-000000000173'::uuid as op,
       makerkit.get_account_id_by_slug('lkteama') as a,
       makerkit.get_account_id_by_slug('lkteamb') as b;
grant select on lk to authenticated;

insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status,
    origin_state, destination_state, declared_pieces, gross_weight_declared)
select acc, lr, 'Lk Consignor', 'Lk Consignee', 'air_d2d', 'prepaid', 'delivered', 'Tamil Nadu', 'Maharashtra', 1, 1
  from (select a as acc, 'TRZ173/A/000001' as lr from lk union all select b, 'TRZ173/B/000001' from lk) t;

-- ── 1 · the keys have the intended shape ──────────────────────────────────────────────────────
select is((select array_agg(a.attname::text order by k.ord)
             from pg_constraint c
             cross join lateral unnest(c.conkey) with ordinality as k(attnum, ord)
             join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
            where c.conrelid = 'public.processed_operations'::regclass and c.contype = 'p'),
  array['account_id', 'operation_id'],
  'SK-01: processed_operations is keyed (account_id, operation_id), account_id leading');

select is((select array_agg(a.attname::text order by k.ord)
             from pg_constraint c
             cross join lateral unnest(c.conkey) with ordinality as k(attnum, ord)
             join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
            where c.conrelid = 'public.photo_upload_staging'::regclass and c.contype = 'p'),
  array['account_id', 'operation_id'],
  'SK-02: photo_upload_staging is keyed (account_id, operation_id), account_id leading');

select is((select array_agg(a.attname::text order by k.ord)
             from pg_constraint c
             cross join lateral unnest(c.conkey) with ordinality as k(attnum, ord)
             join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
            where c.conrelid = 'public.lr_documents'::regclass and c.contype = 'u'),
  array['account_id', 'operation_id'],
  'SK-03: the only UNIQUE constraint on lr_documents is (account_id, operation_id)');

select is((select count(*)::int
             from pg_index i
            where i.indrelid in ('public.processed_operations'::regclass, 'public.photo_upload_staging'::regclass, 'public.lr_documents'::regclass)
              and i.indisunique and i.indnatts = 1
              and i.indkey[0] = (select a.attnum from pg_attribute a where a.attrelid = i.indrelid and a.attname = 'operation_id')),
  0,
  'SK-04: no unique index on any of the three tables is keyed on operation_id ALONE, constraint-backed or not');

select is((select count(*)::int from pg_class
            where oid in ('public.processed_operations'::regclass, 'public.photo_upload_staging'::regclass, 'public.lr_documents'::regclass)
              and relrowsecurity),
  3,
  'SK-05: row level security is still enabled on all three tables');

-- ── 2 · two tenants can hold one operation_id; one tenant still cannot hold it twice ─────────
select lives_ok(
  $q$ insert into public.processed_operations (operation_id, account_id, command_type, result)
      select op, a, 'CapturePOD', '{"result":"ACCEPTED","server_version":1}'::jsonb from lk $q$,
  'KY-01: tenant A files a ledger row under the shared operation_id');
select lives_ok(
  $q$ insert into public.processed_operations (operation_id, account_id, command_type, result)
      select op, b, 'CapturePOD', '{"result":"REJECTED","reason":"This LR is not visible to your account."}'::jsonb from lk $q$,
  'KY-02: tenant B files its own row under the SAME operation_id (this was the HTTP 500)');
select throws_ok(
  $q$ insert into public.processed_operations (operation_id, account_id, command_type, result)
      select op, a, 'CapturePOD', '{"result":"ACCEPTED"}'::jsonb from lk $q$,
  '23505', 'duplicate key value violates unique constraint "processed_operations_pkey"',
  'KY-03: the SAME tenant still cannot file the same operation_id twice, so idempotency is intact');

select lives_ok(
  $q$ insert into public.photo_upload_staging (operation_id, account_id, total_bytes) select op, a, 54 from lk $q$,
  'KY-04: tenant A stages a photo under the shared operation_id');
select lives_ok(
  $q$ insert into public.photo_upload_staging (operation_id, account_id, total_bytes) select op, b, 54 from lk $q$,
  'KY-05: tenant B stages its own copy under the SAME operation_id (this stranded the photo)');
select throws_ok(
  $q$ insert into public.photo_upload_staging (operation_id, account_id, total_bytes) select op, a, 54 from lk $q$,
  '23505', 'duplicate key value violates unique constraint "photo_upload_staging_pkey"',
  'KY-06: the SAME tenant still cannot stage one operation_id twice');

select lives_ok(
  $q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
      select lk.a, hr.id, 'pod_photo', lk.op, 'image/jpeg', 4, '\xffd8ffd9'::bytea
        from lk join public.house_records hr on hr.account_id = lk.a and hr.lr_number = 'TRZ173/A/000001' $q$,
  'KY-07: tenant A completes a document under the shared operation_id');
select lives_ok(
  $q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
      select lk.b, hr.id, 'pod_photo', lk.op, 'image/jpeg', 4, '\xffd8ffd9'::bytea
        from lk join public.house_records hr on hr.account_id = lk.b and hr.lr_number = 'TRZ173/B/000001' $q$,
  'KY-08: tenant B completes its own under the SAME operation_id');
select throws_ok(
  $q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
      select lk.a, hr.id, 'pod_photo', lk.op, 'image/jpeg', 4, '\xffd8ffd9'::bytea
        from lk join public.house_records hr on hr.account_id = lk.a and hr.lr_number = 'TRZ173/A/000001' $q$,
  '23505', 'duplicate key value violates unique constraint "lr_documents_account_operation_uq"',
  'KY-09: the SAME tenant still cannot complete one operation_id twice');

-- The upsert the document service issues (packages/domain/src/documentService.ts store()) names the
-- key in its ON CONFLICT clause. Naming the old single-column key would be 42P10 now.
select lives_ok(
  $q$ insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
      select lk.a, hr.id, 'pod_photo', lk.op, 'image/jpeg', 6, '\xffd8aaffd9'::bytea
        from lk join public.house_records hr on hr.account_id = lk.a and hr.lr_number = 'TRZ173/A/000001'
      on conflict (account_id, operation_id) do update set byte_size = excluded.byte_size, bytes = excluded.bytes $q$,
  'KY-10: an upsert on (account_id, operation_id) is accepted');
select is((select count(*)::int from public.lr_documents d, lk where d.operation_id = lk.op), 2,
  'KY-11: and it replaced tenant A''s row in place: still one row per tenant for the shared id');
select is((select d.byte_size from public.lr_documents d, lk where d.operation_id = lk.op and d.account_id = lk.a), 6,
  'KY-12: carrying the new content');

-- ── 3 · row level security is unchanged: each tenant sees its own rows and only those ────────
select makerkit.authenticate_as('lk_a');
select is((select count(*)::int from public.processed_operations o, lk where o.operation_id = lk.op), 1,
  'RL-01: tenant A, asking for the shared operation_id with no account predicate, sees ONE ledger row');
select is((select o.result ->> 'result' from public.processed_operations o, lk where o.account_id = lk.a and o.operation_id = lk.op), 'ACCEPTED',
  'RL-02: read by the pair it is stored under, A gets A''s result');
select is((select count(*)::int from public.processed_operations o, lk where o.account_id = lk.b and o.operation_id = lk.op), 0,
  'RL-03: and naming B''s account returns nothing, so the other tenant''s row is unreachable');
select throws_ok(
  $q$ insert into public.processed_operations (operation_id, account_id, command_type, result)
      select extensions.uuid_generate_v4(), b, 'CapturePOD', '{}'::jsonb from lk $q$,
  '42501', 'new row violates row-level security policy for table "processed_operations"',
  'RL-04: A cannot file a ledger row under B''s account');
select is((select count(*)::int from public.photo_upload_staging s, lk where s.operation_id = lk.op), 1,
  'RL-05: A sees one staging row for the shared id, its own');
select is((select count(*)::int from public.lr_documents d, lk where d.operation_id = lk.op), 1,
  'RL-06: A sees one document for the shared id, its own');

select makerkit.authenticate_as('lk_b');
select is((select o.result ->> 'result' from public.processed_operations o, lk where o.account_id = lk.b and o.operation_id = lk.op), 'REJECTED',
  'RL-07: B reads B''s own result for the same operation_id, not A''s');
select is((select count(*)::int from public.processed_operations o, lk where o.account_id = lk.a and o.operation_id = lk.op), 0,
  'RL-08: and cannot reach A''s row by naming A''s account');
select is((select count(*)::int from public.photo_upload_staging s, lk where s.account_id = lk.a and s.operation_id = lk.op), 0,
  'RL-09: nor A''s staged photo');
select is((select count(*)::int from public.lr_documents d, lk where d.account_id = lk.a and d.operation_id = lk.op), 0,
  'RL-10: nor A''s document');

select * from finish();
ROLLBACK;
