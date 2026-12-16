-- Migrations 008 + 009 + 050 · LR spine isolation + append-only events + the pickup timestamp column, pgTAP
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(15);

select tests.create_supabase_user('lr_a', 'lr_a@test.com');
select tests.create_supabase_user('lr_b', 'lr_b@test.com');
set local role postgres;

-- structural
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='house_records'), 4, 'ST-01: house_records has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='domain_events'), 2,
  'ST-02: domain_events has exactly SELECT+INSERT policies (append-only by absence of UPDATE/DELETE)');
select has_column('public', 'house_records', 'picked_up_at', 'M050-01: house_records.picked_up_at exists');
select col_type_is('public', 'house_records', 'picked_up_at', 'timestamp with time zone', 'M050-02: picked_up_at is timestamptz (an instant, not a local wall-clock)');

insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, declared_pieces, gross_weight_declared)
values (tests.get_supabase_uid('lr_a'), 'BLIS/MAA/26/900001', 'PgTap Consignor', 'PgTap Consignee', 3, 120);

select is((select status::text from public.house_records where lr_number='BLIS/MAA/26/900001'), 'draft', 'LR-01: a new LR starts in draft');

-- owner: emit an event through the function, as an authenticated session
select makerkit.authenticate_as('lr_a');
select ok((select public.emit_domain_event(tests.get_supabase_uid('lr_a'), 'lr',
  (select id from public.house_records where lr_number='BLIS/MAA/26/900001'), 'LR_CREATED', '{"via":"pgtap"}'::jsonb, 'web')) > 0,
  'EV-01: emit_domain_event writes an event as the authenticated owner');
select is((select count(*)::int from public.outbox where processed_at is null), 1, 'EV-02: the outbox row rides in the same call');
select is((select actor_user_id from public.domain_events limit 1), tests.get_supabase_uid('lr_a'), 'EV-03: actor is auth.uid(), not a client-supplied value');

-- append-only: the owner cannot UPDATE or DELETE an event (no policy exists -> RLS denies)
select throws_ok($q$ update public.domain_events set payload='{}'::jsonb where true $q$, '42501', null,
  'EV-04: UPDATE on domain_events is DENIED outright (no UPDATE grant, no policy): append-only');
select throws_ok($q$ delete from public.domain_events where true $q$, '42501', null,
  'EV-05: DELETE on domain_events is DENIED outright (no DELETE grant, no policy): append-only');

select is((select count(*)::int from public.house_records), 1, 'POS-01: owner sees the LR');

-- the pickup timestamp is the CLIENT's capture instant, stored verbatim (migration 050).
-- An offline driver confirmed at 06:30 IST yesterday; the command drains now. The row must say 06:30 IST.
update public.house_records set picked_up_at = '2026-08-21T06:30:00+05:30'::timestamptz where lr_number='BLIS/MAA/26/900001';
select is((select picked_up_at from public.house_records where lr_number='BLIS/MAA/26/900001'),
  '2026-08-21T01:00:00Z'::timestamptz,
  'M050-03: a client-supplied picked_up_at round-trips as the same instant (06:30 IST = 01:00 UTC), not now()');

-- other account sees nothing, cannot forge
select makerkit.authenticate_as('lr_b');
select is((select count(*)::int from public.house_records), 0, 'NEG-01: other account sees zero LRs');
select is((select count(*)::int from public.domain_events), 0, 'NEG-02: other account sees zero events');
select throws_ok(
  format($q$ insert into public.house_records (account_id, lr_number, consignor_name, consignee_name) values (%L, 'FORGED', 'x', 'y') $q$,
         tests.get_supabase_uid('lr_a')),
  '42501', 'new row violates row-level security policy for table "house_records"',
  'NEG-03: cannot create an LR in another account');

select * from finish();
ROLLBACK;
