-- ============================================================================
-- Migrations 020-022 · SVC lane · customer_contacts, notification_configs, pre_alerts,
-- notification_dispatches, dsr_rows + AT-SVC-002 (domain_events/outbox isolation and append-only)
-- ============================================================================
-- Fixtures run as postgres (service-side setup); assertions run as the two authenticated users.
-- TEAM accounts, not personal ones: the platform's customer_relationships policies resolve through
-- accounts_memberships (has_role_on_account is FALSE for a personal account), and the processor seat
-- must be able to read the customer rows it routes by - exactly the production shape.
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(38);

select tests.create_supabase_user('svc_a', 'svc_a@test.com');
select tests.create_supabase_user('svc_b', 'svc_b@test.com');
set local role postgres;
select public.create_team_account('SvcTeamA'::text, tests.get_supabase_uid('svc_a'));
select public.create_team_account('SvcTeamB'::text, tests.get_supabase_uid('svc_b'));
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('svc_a'), makerkit.get_account_id_by_slug('svcteama'), 'owner'),
       (tests.get_supabase_uid('svc_b'), makerkit.get_account_id_by_slug('svcteamb'), 'owner')
on conflict do nothing;

-- structural
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='customer_contacts'), 4, 'ST-01: customer_contacts has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='notification_configs'), 4, 'ST-02: notification_configs has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='pre_alerts'), 4, 'ST-03: pre_alerts has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='notification_dispatches'), 4, 'ST-04: notification_dispatches has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='outbox'), 3,
  'ST-05: outbox has SELECT+INSERT+UPDATE only: no DELETE policy exists (append-only by absence)');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='domain_events'), 2,
  'ST-06: domain_events has SELECT+INSERT only');
select ok((select 'security_invoker=true' = any(reloptions) from pg_class where relname='dsr_rows' and relkind='v'),
  'ST-07: dsr_rows is a security_invoker view (base-table RLS applies to the caller, never a definer leak)');
select has_trigger('public', 'outbox', 'outbox_guard_identity_trg', 'ST-08: outbox identity guard trigger exists');

-- fixtures for account A (svc_a's personal account)
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('svcteama'), makerkit.get_account_id_by_slug('svcteama'), 'Svc Cust', 'SVC-1');

insert into public.customer_contacts (account_id, customer_id, kind, name, email, is_default)
select makerkit.get_account_id_by_slug('svcteama'), id, 'ops', 'Ops Contact A', 'ops.a@test.local', true from public.customer_relationships where customer_code='SVC-1';
insert into public.customer_contacts (account_id, customer_id, kind, name, email, is_default)
select makerkit.get_account_id_by_slug('svcteama'), id, 'finance', 'Finance A', 'finance.a@test.local', true from public.customer_relationships where customer_code='SVC-1';
insert into public.customer_contacts (account_id, customer_id, kind, name, email, location_id)
select makerkit.get_account_id_by_slug('svcteama'), id, 'destination_agent', 'BOM Agent', 'agent.bom@test.local', (select id from public.locations where location_code='BOM')
from public.customer_relationships where customer_code='SVC-1';

insert into public.notification_configs (account_id, customer_id, event_type, channel, contact_ids)
select makerkit.get_account_id_by_slug('svcteama'), cr.id, 'PRE_ALERT_GENERATED', 'email', array(select id from public.customer_contacts where customer_id=cr.id)
from public.customer_relationships cr where cr.customer_code='SVC-1';

-- 23 Aug (TRZ-MAS, AT-OPS-011): no mawb_number in this insert; migration 090 refuses one. The
-- assignment is a command now, so it writes MAWB_ASSIGNED and its own outbox row - which EV-02
-- below counts, and which is why that assertion moved from 1 to 2.
insert into public.master_shipments (account_id, flight_number, destination_location_id)
values (makerkit.get_account_id_by_slug('svcteama'), 'AI-555', (select id from public.locations where location_code='BOM'));
select public.trz_seed_assign_mawb(makerkit.get_account_id_by_slug('svcteama'),
  (select id from public.master_shipments where flight_number='AI-555'), '098-55550001');

insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignee_name, declared_pieces, gross_weight_declared)
select makerkit.get_account_id_by_slug('svcteama'), 'BLIS/MAA/26/950001', ms.id, cr.id, 'PgTap Consignor', 'PgTap Consignee', 3, 120
from public.master_shipments ms, public.customer_relationships cr where ms.mawb_number='098-55550001' and cr.customer_code='SVC-1';

-- ── account A, as the authenticated member (the processor seat is an authenticated session, never service-role)
select makerkit.authenticate_as('svc_a');

select ok((select public.emit_domain_event(makerkit.get_account_id_by_slug('svcteama'), 'lr',
  (select id from public.house_records where lr_number='BLIS/MAA/26/950001'), 'PRE_ALERT_GENERATED',
  '{"mawb":"098-55550001"}'::jsonb, 'web', null, extensions.uuid_generate_v4())) > 0,
  'EV-01: emit_domain_event writes PRE_ALERT_GENERATED as the authenticated member');
-- TWO, since 23 Aug: one from the MAWB assignment in the fixture above (which is a command now, and
-- writes MAWB_ASSIGNED with its outbox row) and one from the call just made. The claim is unchanged
-- and is now made as a DELTA rather than as a total, so it stays true whatever else the fixture does.
select is((select count(*)::int from public.outbox where processed_at is null), 2,
  'EV-02: the outbox row rides in the same call, unprocessed - two now, because assigning the fixture''s MAWB is itself a command that enqueues one');
select is((select count(*)::int from public.outbox o join public.domain_events e on e.id=o.event_id
            where e.event_type='MAWB_ASSIGNED' and o.processed_at is null), 1,
  'EV-03: and exactly one of them is the MAWB assignment the fixture made through public.trz_seed_assign_mawb - a seeded MAWB now reaches the dispatcher the same way a typed one does');

select lives_ok($q$
  insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, house_record_ids, source_event_ids, rendered_subject, rendered_body)
  select makerkit.get_account_id_by_slug('svcteama'), ms.id, '098-55550001', 'PA/26/000001',
         array(select id from public.house_records where lr_number='BLIS/MAA/26/950001'),
         array(select id from public.domain_events where event_type='PRE_ALERT_GENERATED'), 'subj', 'body'
  from public.master_shipments ms where ms.mawb_number='098-55550001' $q$,
  'PA-01: the processor seat can create the pre-alert document');
select throws_ok($q$
  insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
  select makerkit.get_account_id_by_slug('svcteama'), ms.id, '098-55550001', 'PA/26/000002', 's', 'b'
  from public.master_shipments ms where ms.mawb_number='098-55550001' $q$,
  '23505', null, 'RULE-01: a second pre-alert for the same master + MAWB is refused (one document per MAWB assignment)');

select lives_ok($q$
  insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, customer_id, master_shipment_id, pre_alert_id, contact_id,
    channel, recipient, recipient_name, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
  select makerkit.get_account_id_by_slug('svcteama'), e.id, e.id, e.event_type, e.entity_type, e.entity_id, cr.id, pa.master_shipment_id, pa.id, ct.id,
    'email', ct.email, ct.name, 'customer', 'pre_alert', 'pre_alert:' || pa.id || ':email:' || ct.email, 'subj', 'body'
  from public.domain_events e, public.pre_alerts pa, public.customer_relationships cr, public.customer_contacts ct
  where e.event_type='PRE_ALERT_GENERATED' and cr.customer_code='SVC-1' and ct.kind='ops' $q$,
  'DP-01: the processor seat can create a dispatch row against the outbox row');
select throws_ok($q$
  insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
  select makerkit.get_account_id_by_slug('svcteama'), e.id, e.id, e.event_type, e.entity_type, e.entity_id, 'email', 'ops.a@test.local', 'customer', 'pre_alert',
    (select dedupe_key from public.notification_dispatches limit 1), 's', 'b'
  from public.domain_events e where e.event_type='PRE_ALERT_GENERATED' $q$,
  '23505', null, 'RULE-02: a duplicate dedupe_key is refused (idempotent dispatch, docs/06 §3.3)');
select throws_ok($q$
  insert into public.customer_contacts (account_id, customer_id, kind, name, email, is_default)
  select makerkit.get_account_id_by_slug('svcteama'), id, 'ops', 'Second Default', 'ops2.a@test.local', true from public.customer_relationships where customer_code='SVC-1' $q$,
  '23505', null, 'RULE-03: one default contact per customer per kind');

select is((select count(*)::int from public.customer_contacts), 3, 'POS-01: member sees the three contacts');
select is((select count(*)::int from public.notification_configs), 1, 'POS-02: member sees the config');
select is((select count(*)::int from public.pre_alerts), 1, 'POS-03: member sees the pre-alert');
select is((select count(*)::int from public.notification_dispatches), 1, 'POS-04: member sees the dispatch');
select is((select mawb_number || '|' || pre_alert_reference from public.dsr_rows where lr_number='BLIS/MAA/26/950001'), '098-55550001|PA/26/000001',
  'POS-05: dsr_rows projects the LR with its MAWB and latest pre-alert reference, zero separate entry');

-- append-only (AT-SVC-002)
select throws_ok($q$ update public.domain_events set payload='{}'::jsonb where true $q$, '42501', null,
  'AO-01: UPDATE on domain_events is denied to authenticated (no grant, no policy)');
select throws_ok($q$ delete from public.domain_events where true $q$, '42501', null,
  'AO-02: DELETE on domain_events is denied to authenticated');
select throws_ok($q$ delete from public.outbox where true $q$, '42501', null,
  'AO-03: DELETE on outbox is denied to authenticated');
select lives_ok($q$ update public.outbox set processed_at = now(), attempts = attempts + 1 where processed_at is null $q$,
  'AO-04: the processor seat CAN mark its own outbox rows processed (bookkeeping columns only)');
select throws_ok($q$ update public.outbox set account_id = makerkit.get_account_id_by_slug('svcteamb') where true $q$, '23514', null,
  'AO-05: an UPDATE that rewrites outbox identity (account_id) is refused by the guard trigger');
select throws_ok(
  format($q$ insert into public.domain_events (account_id, entity_type, entity_id, event_type) values (%L, 'lr', extensions.uuid_generate_v4(), 'LR_CREATED') $q$,
         makerkit.get_account_id_by_slug('svcteamb')),
  '42501', null, 'AO-06: INSERT of an event under a foreign account_id is rejected');
select throws_ok(
  format($q$ insert into public.outbox (event_id, account_id) select max(id), %L from public.domain_events $q$, makerkit.get_account_id_by_slug('svcteamb')),
  '42501', null, 'AO-07: INSERT of an outbox row under a foreign account_id is rejected');

-- ── account B sees nothing and cannot write in
select makerkit.authenticate_as('svc_b');
select is((select count(*)::int from public.customer_contacts), 0,        'NEG-01: other account sees zero contacts');
select is((select count(*)::int from public.notification_configs), 0,     'NEG-02: other account sees zero configs');
select is((select count(*)::int from public.pre_alerts), 0,               'NEG-03: other account sees zero pre-alerts');
select is((select count(*)::int from public.notification_dispatches), 0,  'NEG-04: other account sees zero dispatches');
select is((select count(*)::int from public.outbox), 0,                   'NEG-05: other account sees zero outbox rows');
select is((select count(*)::int from public.domain_events), 0,            'NEG-06: other account sees zero events');
select is((select count(*)::int from public.dsr_rows), 0,                 'NEG-07: other account sees zero DSR rows through the security_invoker view');
select throws_ok(
  format($q$ insert into public.customer_contacts (account_id, customer_id, kind, name, email) values (%L, %L, 'ops', 'Forged', 'forged@test.local') $q$,
         makerkit.get_account_id_by_slug('svcteama'), (select id from public.customer_relationships where customer_code='SVC-1')),
  '42501', null, 'NEG-08: cannot create a contact in another account');
select throws_ok(
  format($q$ insert into public.notification_configs (account_id, customer_id, event_type, channel) values (%L, %L, 'DELIVERY_COMPLETED', 'email') $q$,
         makerkit.get_account_id_by_slug('svcteama'), (select id from public.customer_relationships where customer_code='SVC-1')),
  '42501', null, 'NEG-09: cannot create a notification config in another account');
select throws_ok(
  format($q$ insert into public.outbox (event_id, account_id) values (1, %L) $q$, makerkit.get_account_id_by_slug('svcteama')),
  '42501', null, 'NEG-10: cannot forge an outbox row for another account');

select * from finish();
ROLLBACK;
