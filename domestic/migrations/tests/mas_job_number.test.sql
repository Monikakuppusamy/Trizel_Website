-- ============================================================================
-- dom139 · TRZ-271 · 1A-LR-023 · OQ-018 · the job number on the master shipment · pgTAP
-- ============================================================================
-- THE CLAIM (TRZ-271 "Done when"): every new master shipment gets a job number from a per-tenant counter, unique within
-- the tenant even when two masters are created at the same time, in the agreed format; it never changes once issued; it
-- is never printed as the customer's reference; and this suite fails when the uniqueness rule is removed.
--
--   S    the shape: the counter table, the NOT NULL column, the UNIQUE index (the rule), RLS, the gates, TRUNCATE revoked
--   IS   issuing: a seat holding shipments.manage creates masters and gets JOB/{yy}/000001, 000002 ...; a second tenant
--        has its own series; a tenant's job.number_format is honoured
--   FM   the formatter pads to six and never truncates: 999999, 1000000 and 1234567 render in full
--   SUP  a seat cannot supply its own number; the owner (a data migration) can, and the counter then skips that number
--   UQ   THE UNIQUENESS RULE: a duplicate within a tenant is refused (23505) however it arrives; across tenants it is not.
--        Drop master_shipments_account_job_number_uniq and S-03, S-04 and UQ-01 fail.
--   IM   the number never changes once issued, for every role including the owner; other columns still change
--   GT   the write gates: a seat without shipments.manage cannot issue a number or move the counter
--   ISO  tenant isolation: a seat of tenant A cannot read, issue from or create in tenant B
--   CU   nothing a customer reads carries the job number: no portal table has the column
--   CC   CONCURRENCY, for real: two connections (dblink) create masters on one tenant at the same moment. The second
--        provably WAITS while the first holds its transaction open, and then gets the next number. Run twice: once for
--        the first number of a year (no counter row yet, the ON CONFLICT path) and once for a series that exists.
--
-- WHY THE CC GROUP COMMITS. A second connection cannot see this transaction, so the race runs on a tenant the dblink
-- connections create and commit themselves (a user; its personal account, which kit.setup_new_user creates, is the
-- tenant), and the group deletes it again at the end. A stray one from an aborted run is deleted at the start, so the
-- suite can be re-run on the same database.
--
-- THE SEATS (platform roles): jn_owner owner of both tenants · jn_ops lsp_operations_manager (shipments.manage) on A ·
-- jn_view lsp_viewer on A · jn_drv lsp_driver on A · jn_ops_b lsp_operations_manager on B.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
create extension if not exists dblink with schema extensions;
\ir ../testlib/write_gate.sql

select plan(49);

select tests.create_supabase_user('jn_owner', 'jn_owner@test.com');
select tests.create_supabase_user('jn_ops',   'jn_ops@test.com');
select tests.create_supabase_user('jn_view',  'jn_view@test.com');
select tests.create_supabase_user('jn_drv',   'jn_drv@test.com');
select tests.create_supabase_user('jn_ops_b', 'jn_ops_b@test.com');
set local role postgres;

select public.create_team_account('Jn A'::text, tests.get_supabase_uid('jn_owner'));
select public.create_team_account('Jn B'::text, tests.get_supabase_uid('jn_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('jn_ops'),   makerkit.get_account_id_by_slug('jn-a'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('jn_view'),  makerkit.get_account_id_by_slug('jn-a'), 'lsp_viewer'),
  (tests.get_supabase_uid('jn_drv'),   makerkit.get_account_id_by_slug('jn-a'), 'lsp_driver'),
  (tests.get_supabase_uid('jn_ops_b'), makerkit.get_account_id_by_slug('jn-b'), 'lsp_operations_manager')
on conflict (user_id, account_id) do nothing;

-- ═════════ S · the shape ═════════
select has_table('public', 'job_number_counters', 'S-01: the per-tenant job number counter exists');
select col_not_null('public', 'master_shipments', 'job_number', 'S-02: master_shipments.job_number is NOT NULL: no master exists without one');
select index_is_unique('public', 'master_shipments', 'master_shipments_account_job_number_uniq',
  'S-03: THE UNIQUENESS RULE: master_shipments_account_job_number_uniq exists and is unique');
select is((select pg_get_indexdef(i.indexrelid) like '%(account_id, job_number)%'
             from pg_index i join pg_class c on c.oid = i.indexrelid
            where c.relname = 'master_shipments_account_job_number_uniq'),
          true, 'S-04: the rule is per tenant: the unique index is on (account_id, job_number)');
select is((select relrowsecurity from pg_class where oid = 'public.job_number_counters'::regclass), true,
  'S-05: row level security is on for job_number_counters');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename = 'job_number_counters' and permissive = 'RESTRICTIVE'
              and policyname like 'job_number_counters_write_gate_%'
              and (coalesce(qual, '') || coalesce(with_check, '')) like '%shipments.manage%'), 3,
  'S-06: three restrictive write gates (insert, update, delete), each on shipments.manage');
select is(has_table_privilege('authenticated', 'public.job_number_counters', 'TRUNCATE'), false,
  'S-07: authenticated holds no TRUNCATE on job_number_counters (isolation-convention 2.3)');

-- ═════════ IS · issuing ═════════
select makerkit.authenticate_as('jn_ops');
insert into public.master_shipments (account_id, flight_number) values (makerkit.get_account_id_by_slug('jn-a'), 'JN-A1');
insert into public.master_shipments (account_id, flight_number) values (makerkit.get_account_id_by_slug('jn-a'), 'JN-A2');
set local role postgres;
select is((select job_number from public.master_shipments where flight_number = 'JN-A1'),
          'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000001',
  'IS-01: the first master the ops desk creates gets JOB/{yy}/000001 (the agreed placeholder format, IST year)');
select is((select job_number from public.master_shipments where flight_number = 'JN-A2'),
          'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000002',
  'IS-02: the next master gets the next number of the tenant''s series');
select is((select last_seq from public.job_number_counters
            where account_id = makerkit.get_account_id_by_slug('jn-a') and year_yy = to_char(now() at time zone 'Asia/Kolkata', 'YY')), 2,
  'IS-03: the tenant''s counter for the year stands at 2');

select makerkit.authenticate_as('jn_ops_b');
insert into public.master_shipments (account_id, flight_number) values (makerkit.get_account_id_by_slug('jn-b'), 'JN-B1');
set local role postgres;
select is((select job_number from public.master_shipments where flight_number = 'JN-B1'),
          'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000001',
  'IS-04: a second tenant has its own series: its first master is also 000001');

insert into public.tenant_config (account_id, key, value)
values (makerkit.get_account_id_by_slug('jn-b'), 'job.number_format', '"BRK-{yy}-{seq}"'::jsonb);
select makerkit.authenticate_as('jn_ops_b');
insert into public.master_shipments (account_id, flight_number) values (makerkit.get_account_id_by_slug('jn-b'), 'JN-B2');
set local role postgres;
select is((select job_number from public.master_shipments where flight_number = 'JN-B2'),
          'BRK-' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '-2',
  'IS-05: the tenant''s job.number_format is honoured; the series carries on (seq 2)');
select throws_ok(
  $$select public.next_job_number(makerkit.get_account_id_by_slug('jn-b'), 'BRK-{yy}', '26')$$,
  'P0001', null, 'IS-06: a format without a {seq} token is refused (every number would collide)');

-- ═════════ FM · the formatter pads, it never truncates (the TypeScript mirror agrees) ═════════
select is(public.format_job_number('JOB/{yy}/{seq6}', '26', 999999), 'JOB/26/999999',
  'FM-01: the widest sequence that fits the pad renders in full');
select is(public.format_job_number('JOB/{yy}/{seq6}', '26', 1000000), 'JOB/26/1000000',
  'FM-02: sequence 1,000,000 is wider than the pad and is NOT truncated to 100000 (lpad would have)');
select is(public.format_job_number('JOB/{yy}/{seq6}', '27', 1234567), 'JOB/27/1234567',
  'FM-03: sequence 1,234,567 renders in full, the value opsConfig.test.ts expects of formatJobNumber');

-- ═════════ SUP · a seat cannot supply the number; a data migration can ═════════
select makerkit.authenticate_as('jn_ops');
select throws_ok(
  $$insert into public.master_shipments (account_id, flight_number, job_number) values (makerkit.get_account_id_by_slug('jn-a'), 'JN-SUP', 'MINE-1')$$,
  '42501', null, 'SUP-01: a signed-in seat cannot supply its own job number');
set local role postgres;
select lives_ok(
  format($$insert into public.master_shipments (account_id, flight_number, job_number) values (%L, 'JN-LEGACY', %L)$$,
         makerkit.get_account_id_by_slug('jn-a'), 'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000003'),
  'SUP-02: the owner (a data migration carrying a legacy number) may supply one');
select makerkit.authenticate_as('jn_ops');
insert into public.master_shipments (account_id, flight_number) values (makerkit.get_account_id_by_slug('jn-a'), 'JN-A4');
set local role postgres;
select is((select job_number from public.master_shipments where flight_number = 'JN-A4'),
          'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000004',
  'SUP-03: the counter skips a number already on a master of the tenant (000003 was supplied)');

-- ═════════ UQ · the uniqueness rule ═════════
select throws_ok(
  format($$insert into public.master_shipments (account_id, flight_number, job_number) values (%L, 'JN-DUP', %L)$$,
         makerkit.get_account_id_by_slug('jn-a'), 'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000001'),
  '23505', null, 'UQ-01: two masters of one tenant can never share a job number, even when the number is supplied');
select lives_ok(
  format($$insert into public.master_shipments (account_id, flight_number, job_number) values (%L, 'JN-B-SAME', %L)$$,
         makerkit.get_account_id_by_slug('jn-b'), 'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000002'),
  'UQ-02: the rule is per tenant: tenant B may hold a number tenant A holds');
select is((select count(distinct job_number)::int = count(*)::int from public.master_shipments
            where account_id = makerkit.get_account_id_by_slug('jn-a')), true,
  'UQ-03: every master of tenant A carries a different job number');

-- ═════════ IM · never changes once issued ═════════
select makerkit.authenticate_as('jn_ops');
select throws_ok(
  $$update public.master_shipments set job_number = 'JOB/99/999999' where flight_number = 'JN-A1'$$,
  '42501', null, 'IM-01: the ops desk cannot change a job number');
set local role postgres;
select throws_ok(
  $$update public.master_shipments set job_number = 'JOB/99/999999' where flight_number = 'JN-A1'$$,
  '42501', null, 'IM-02: neither can the owner: the number never changes once issued, for every role');
select makerkit.authenticate_as('jn_ops');
select lives_ok(
  $$update public.master_shipments set flight_number = 'JN-A1X' where flight_number = 'JN-A1'$$,
  'IM-03: the master''s other fields still change');
set local role postgres;
select is((select job_number from public.master_shipments where flight_number = 'JN-A1X'),
          'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000001',
  'IM-04: and its job number is the one it was issued');

-- ═════════ GT · the write gates ═════════
select makerkit.authenticate_as('jn_view');
select throws_ok(
  $$insert into public.master_shipments (account_id, flight_number) values (makerkit.get_account_id_by_slug('jn-a'), 'JN-VIEW')$$,
  '42501', null, 'GT-01: a read-only seat (lsp_viewer) cannot create a master, so it is never issued a number');
select throws_ok(
  $$select public.next_job_number(makerkit.get_account_id_by_slug('jn-a'))$$,
  '42501', null, 'GT-02: a read-only seat cannot issue a job number by calling the allocator directly');
select is((select count(*)::int from public.job_number_counters), 1,
  'GT-03: the read-only seat reads the tenant''s counter, so its refusals below are the write gate and not the visibility gate');
select is(trz_wg.try($$update public.job_number_counters set last_seq = 0$$), 'rows:0',
  'GT-04: a read-only seat cannot reset the counter (0 rows)');
select is(trz_wg.try($$delete from public.job_number_counters$$), 'rows:0',
  'GT-05: a read-only seat cannot delete the counter (0 rows)');
set local role postgres;
select makerkit.authenticate_as('jn_drv');
select throws_ok(
  $$select public.next_job_number(makerkit.get_account_id_by_slug('jn-a'))$$,
  '42501', null, 'GT-06: a driver (lsp_driver) cannot issue a job number');
set local role postgres;
select makerkit.authenticate_as('jn_ops');
select is((select public.next_job_number(makerkit.get_account_id_by_slug('jn-a'), 'GT/{seq}', '99')), 'GT/1',
  'GT-07: the ops desk (shipments.manage) is admitted: the control beside every refusal above');
select is(trz_wg.try($$update public.job_number_counters set updated_at = now() where year_yy = '99'$$), 'rows:1',
  'GT-08: the ops desk may update the counter (1 row)');
set local role postgres;

-- ═════════ ISO · tenant isolation ═════════
-- Tenant B's id is read HERE, as the owner: a seat of tenant A cannot resolve B's slug at all, so a lookup inside the
-- probes would hand them NULL and test nothing about B.
select makerkit.get_account_id_by_slug('jn-b') as jn_b \gset
select makerkit.authenticate_as('jn_ops');
select is((select count(*)::int from public.job_number_counters where account_id = :'jn_b'::uuid), 0,
  'ISO-01: a seat of tenant A reads none of tenant B''s counters');
select is((select count(*)::int from public.master_shipments where account_id = :'jn_b'::uuid), 0,
  'ISO-02: and none of tenant B''s masters or their job numbers');
select throws_ok(
  format($$select public.next_job_number(%L::uuid)$$, :'jn_b'),
  '42501', null, 'ISO-03: a seat of tenant A cannot move tenant B''s series');
select throws_ok(
  format($$insert into public.master_shipments (account_id, flight_number) values (%L::uuid, 'JN-ISO')$$, :'jn_b'),
  '42501', null, 'ISO-04: nor create a master in tenant B');
set local role postgres;
select is((select last_seq from public.job_number_counters
            where account_id = makerkit.get_account_id_by_slug('jn-b') and year_yy = to_char(now() at time zone 'Asia/Kolkata', 'YY')), 2,
  'ISO-05: tenant B''s counter is where B''s own masters left it');

-- ═════════ CU · nothing a customer reads carries the job number ═════════
select is((select count(*)::int from information_schema.columns
            where table_schema = 'public' and table_name like 'portal\_%' and column_name = 'job_number'), 0,
  'CU-01: no portal table (what a customer reads) has a job_number column');

-- ═════════ CC · concurrency, two real connections ═════════
-- Back to the session's own role: dblink only connects without a password for a superuser, and `postgres` is not one on
-- a Supabase image. The connections reach this database as that role over the local socket, which the clean room trusts. A host that
-- does not (a local Supabase container wants a password) sets trz.dblink_conninfo for the session first.
reset role;
select extensions.dblink_connect('jn_c1', coalesce(nullif(current_setting('trz.dblink_conninfo', true), ''),
                                                   format('dbname=%s user=%s', current_database(), session_user)));
select extensions.dblink_connect('jn_c2', coalesce(nullif(current_setting('trz.dblink_conninfo', true), ''),
                                                   format('dbname=%s user=%s', current_database(), session_user)));
-- a stray tenant from an aborted run goes first, then the race tenant is created and committed
select extensions.dblink_exec('jn_c1', $$delete from auth.users where id = '00000000-0000-4000-8000-00000c0de271'$$);
select extensions.dblink_exec('jn_c1',
  $$insert into auth.users (id, instance_id, aud, role, email)
    values ('00000000-0000-4000-8000-00000c0de271', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'jn_race@test.com')$$);
select is((select count(*)::int from public.accounts where id = '00000000-0000-4000-8000-00000c0de271'), 1,
  'CC-00: the race tenant exists and is committed, so both connections see it');

-- round 1: the first number of the year (no counter row yet)
select extensions.dblink_exec('jn_c1', 'begin');
select extensions.dblink_exec('jn_c1',
  $$insert into public.master_shipments (account_id, flight_number) values ('00000000-0000-4000-8000-00000c0de271', 'RACE-1')$$);
select extensions.dblink_send_query('jn_c2',
  $$insert into public.master_shipments (account_id, flight_number) values ('00000000-0000-4000-8000-00000c0de271', 'RACE-2') returning job_number$$);
select pg_sleep(0.5);
select is(extensions.dblink_is_busy('jn_c2'), 1,
  'CC-01: while the first connection holds its new master uncommitted, the second connection''s insert WAITS (first number of the year)');
select extensions.dblink_exec('jn_c1', 'commit');
select job_number as race_2 from extensions.dblink_get_result('jn_c2') as t(job_number text) \gset
select * from extensions.dblink_get_result('jn_c2') as t(job_number text);
select is((select job_number from public.master_shipments where flight_number = 'RACE-1'),
          'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000001', 'CC-02: the first connection got 000001');
select is(:'race_2', 'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000002',
  'CC-03: the second connection, released, got 000002 and not the same number');

-- round 2: a series that exists
select extensions.dblink_exec('jn_c1', 'begin');
select extensions.dblink_exec('jn_c1',
  $$insert into public.master_shipments (account_id, flight_number) values ('00000000-0000-4000-8000-00000c0de271', 'RACE-3')$$);
select extensions.dblink_send_query('jn_c2',
  $$insert into public.master_shipments (account_id, flight_number) values ('00000000-0000-4000-8000-00000c0de271', 'RACE-4') returning job_number$$);
select pg_sleep(0.5);
select is(extensions.dblink_is_busy('jn_c2'), 1,
  'CC-04: the same wait when the series already exists');
select extensions.dblink_exec('jn_c1', 'commit');
select job_number as race_4 from extensions.dblink_get_result('jn_c2') as t(job_number text) \gset
select * from extensions.dblink_get_result('jn_c2') as t(job_number text);
select is((select job_number from public.master_shipments where flight_number = 'RACE-3'),
          'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000003', 'CC-05: the first connection got 000003');
select is(:'race_4', 'JOB/' || to_char(now() at time zone 'Asia/Kolkata', 'YY') || '/000004',
  'CC-06: the second got 000004');
select is((select count(distinct job_number)::int from public.master_shipments where account_id = '00000000-0000-4000-8000-00000c0de271'), 4,
  'CC-07: four masters created two at a time, four different job numbers');

-- the race tenant goes again (its masters and counter cascade with the account)
select extensions.dblink_exec('jn_c1', $$delete from auth.users where id = '00000000-0000-4000-8000-00000c0de271'$$);
select extensions.dblink_disconnect('jn_c1');
select extensions.dblink_disconnect('jn_c2');
select is((select count(*)::int from public.job_number_counters where account_id = '00000000-0000-4000-8000-00000c0de271'), 0,
  'CC-08: the race tenant is gone, counter and all');

select * from finish();
ROLLBACK;
