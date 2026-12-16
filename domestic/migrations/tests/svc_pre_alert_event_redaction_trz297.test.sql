-- ============================================================================
-- TRZ-297 · the one-off redaction of recipient addresses from stored PRE_ALERT_SENT payloads · pgTAP
-- ============================================================================
-- THE CLAIM. After 20260823200129_dom189_redact_pre_alert_event_recipients.sql, no stored PRE_ALERT_SENT event carries a recipient
-- address, every other byte of those events is as it was, no other event type is touched, a row that held no address is not even
-- rewritten, and a second run changes nothing.
--
-- HOW IT IS RUN. The migration has already run once, on an empty ledger, by the time this suite starts (it is one of the files applied
-- before the pgTAP step), which proves nothing about rows. So this suite plants events that look like the ones written before the
-- change, as postgres, and then runs THE MIGRATION FILE ITSELF (\ir, not a copy of its statement) inside the suite's transaction.
-- That is why a later edit of the statement is caught here and not only a copy of it.
--
-- WHICH ASSERTIONS DEPEND ON THE MIGRATION (measured: the suite was run with the \ir lines removed). RX-01, RX-02, RX-03 and RX-06 fail
-- without it; they measure what it changes. RX-00, RX-04, RX-05, RX-07, RX-08, RX-09 and RX-10 are CONTROLS: they pass with or without it,
-- and are there to show what it does NOT do (it does not rewrite a clean row, does not touch another event type, does not alter an id, a
-- type or a timestamp, does not add or drop a row, does not change on a second run).
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(11);

select tests.create_supabase_user('rx_owner', 'rx_owner@test.com');
set local role postgres;
select public.create_team_account('Rx Ops'::text, tests.get_supabase_uid('rx_owner'));

-- the planted events. recipients[] elements are shaped as the processor wrote them before the change: dispatch_id, channel, recipient,
-- role, status. ADDRESSES are made up (example.test).
insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload)
select makerkit.get_account_id_by_slug('rx-ops'), 'master_shipment', gen_random_uuid(), v.event_type, 'system', v.payload::jsonb
  from (values
    ('PRE_ALERT_SENT',  '{"pre_alert_id":"p1","reference":"PA/26/1","mawb_number":"MAWB-1","house_record_ids":["h1","h2"],"sent_at":"2026-11-01T10:00:00Z","recipients":[{"dispatch_id":"d1","channel":"email","recipient":"customer@example.test","role":"customer","status":"sent"},{"dispatch_id":"d2","channel":"email","recipient":"agent@example.test","role":"destination_agent","status":"failed"}]}'),
    ('PRE_ALERT_SENT',  '{"pre_alert_id":"p2","recipients":[{"dispatch_id":"d3","channel":"email","role":"customer","status":"sent"}]}'),
    ('PRE_ALERT_SENT',  '{"pre_alert_id":"p3","recipients":[]}'),
    ('PRE_ALERT_SENT',  '{"pre_alert_id":"p4"}'),
    ('PRE_ALERT_SENT',  '{"pre_alert_id":"p5","recipients":["raw",{"dispatch_id":"d4","recipient":"third@example.test","role":"customer"},{"dispatch_id":"d5","recipient":null,"role":"customer"}]}'),
    ('PRE_ALERT_SENT',  '{"pre_alert_id":"p6","recipients":"not an array"}'),
    ('PICKUP_COMPLETED','{"recipients":[{"recipient":"unrelated@example.test"}]}')
  ) as v(event_type, payload);

create temp table rx_before as
select e.id, e.payload->>'pre_alert_id' as tag, e.payload, e.event_type, e.occurred_at, e.ctid::text as ctid_before
  from public.domain_events e where e.account_id = makerkit.get_account_id_by_slug('rx-ops');
insert into rx_before select 0, 'total', '{}'::jsonb, '', now(), (select count(*)::text from public.domain_events);

select is((select count(*)::int from public.domain_events e, jsonb_array_elements(e.payload -> 'recipients') r
            where e.account_id = makerkit.get_account_id_by_slug('rx-ops') and e.event_type = 'PRE_ALERT_SENT'
              and jsonb_typeof(e.payload -> 'recipients') = 'array' and jsonb_typeof(r) = 'object' and r ? 'recipient'), 4,
  'RX-00: PREMISE: before the file runs, four stored PRE_ALERT_SENT recipient elements carry an address key (so the zero below is not an empty ledger)');

\ir ../../../apps/web/supabase/migrations/20260823200129_dom189_redact_pre_alert_event_recipients.sql

select is((select count(*)::int from public.domain_events e, jsonb_array_elements(e.payload -> 'recipients') r
            where e.event_type = 'PRE_ALERT_SENT' and jsonb_typeof(e.payload -> 'recipients') = 'array'
              and jsonb_typeof(r) = 'object' and r ? 'recipient'), 0,
  'RX-01: GATE: no stored PRE_ALERT_SENT event has a recipient key in any recipients[] element');
select is((select e.payload from public.domain_events e where e.id = (select id from rx_before where tag = 'p1')),
  '{"pre_alert_id":"p1","reference":"PA/26/1","mawb_number":"MAWB-1","house_record_ids":["h1","h2"],"sent_at":"2026-11-01T10:00:00Z","recipients":[{"dispatch_id":"d1","channel":"email","role":"customer","status":"sent"},{"dispatch_id":"d2","channel":"email","role":"destination_agent","status":"failed"}]}'::jsonb,
  'RX-02: GATE: the event keeps every other key and its recipients in order, each element with dispatch_id, channel, role and status, and nothing else is gone');
select is((select e.payload from public.domain_events e where e.id = (select id from rx_before where tag = 'p5')),
  '{"pre_alert_id":"p5","recipients":["raw",{"dispatch_id":"d4","role":"customer"},{"dispatch_id":"d5","role":"customer"}]}'::jsonb,
  'RX-03: GATE: a recipients array with a non-object element and an element whose address is null is redacted too, the other element untouched and the order kept');
select is((select count(*)::int from public.domain_events e join rx_before b on b.id = e.id
            where b.tag in ('p2', 'p3', 'p4', 'p6') and e.ctid::text = b.ctid_before and e.payload = b.payload), 4,
  'RX-04: CONTROL: the four PRE_ALERT_SENT rows that held no address (already clean, empty, no recipients key, not an array) are not rewritten at all (same row version, same payload)');
select is((select e.payload from public.domain_events e where e.id = (select id from rx_before where tag is null and event_type = 'PICKUP_COMPLETED')),
  '{"recipients":[{"recipient":"unrelated@example.test"}]}'::jsonb,
  'RX-05: CONTROL: and an event of ANOTHER type keeps its payload as it was, so the redaction is scoped to PRE_ALERT_SENT');
select is((select count(*)::int from public.domain_events e join rx_before b on b.id = e.id where e.ctid::text <> b.ctid_before), 2,
  'RX-06: GATE: exactly two rows were rewritten, the two PRE_ALERT_SENT events that carried an address (p1 and p5)');
select is((select count(*)::int from public.domain_events e join rx_before b on b.id = e.id
            where e.event_type = b.event_type and e.occurred_at = b.occurred_at and e.account_id = makerkit.get_account_id_by_slug('rx-ops')), 7,
  'RX-07: CONTROL: every planted event keeps its id, its type and its timestamp');
select is((select count(*)::text from public.domain_events), (select ctid_before from rx_before where tag = 'total'),
  'RX-08: CONTROL: no event was added or removed');

-- a second run changes nothing: the rows are the versions the first run left
create temp table rx_after_first as select e.id, e.ctid::text as c, e.payload from public.domain_events e where e.account_id = makerkit.get_account_id_by_slug('rx-ops');
\ir ../../../apps/web/supabase/migrations/20260823200129_dom189_redact_pre_alert_event_recipients.sql
select is((select count(*)::int from public.domain_events e join rx_after_first a on a.id = e.id where e.ctid::text <> a.c or e.payload <> a.payload), 0,
  'RX-09: CONTROL: running the file again rewrites nothing (idempotent)');
select is((select count(*)::int from pg_trigger t where t.tgrelid = 'public.domain_events'::regclass and not t.tgisinternal), 0,
  'RX-10: CONTROL: domain_events carries no trigger of its own, so nothing refused or altered the UPDATE the file makes (the header says so)');

select * from finish();
ROLLBACK;
