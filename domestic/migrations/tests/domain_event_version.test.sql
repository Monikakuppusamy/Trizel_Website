-- Migration 112 · the event envelope's schema version: domain_events.version and emit_domain_event(p_version), pgTAP
--
-- What this holds, and why each half is here:
--   structure     the column, its type, its default, its CHECK and its comment exist as the migration says.
--   ONE FUNCTION  a nine-argument create-or-replace without a drop leaves the eight-argument function behind,
--                 and then EVERY call with four to eight arguments fails with "function ... is not unique"
--                 (measured, not argued: dom112's header). Nothing else in the build would notice before a
--                 caller did, so the single overload is asserted here, by count.
--   every existing call shape still resolves and lands on version 1: four arguments, the six the pgTAP suites
--                 use, the eight dom089 uses, and a plain INSERT that never heard of the column (the seeds).
--   an explicit version is persisted, read back, and still comes with its outbox row in the same call.
--   a version of 0 or NULL is refused and leaves NO event behind.
--   the event and its outbox row are still ONE unit: when the outbox insert fails, no event is left.
--   append-only: an event version cannot be rewritten afterwards.
--
-- Each emit and its read-back are SEPARATE statements on purpose. A volatile function's insert is not
-- visible to the statement that called it, so `select version from domain_events where id = (select
-- emit_domain_event(...))` reads nothing. (The first draft of this file did exactly that and five
-- assertions failed for that reason, not for any defect in the migration.) Rows are found by a unique
-- event_type tag instead.
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(31);

select tests.create_supabase_user('ev_a', 'ev_a@test.com');
set local role postgres;

-- ── structure ──────────────────────────────────────────────────────────────────────────────────
select has_column('public', 'domain_events', 'version', 'V-01: domain_events.version exists');
select col_type_is('public', 'domain_events', 'version', 'integer', 'V-02: version is an integer');
select col_not_null('public', 'domain_events', 'version', 'V-03: version is NOT NULL: an event that does not say which shape it carries is the problem being solved');
select col_default_is('public', 'domain_events', 'version', 1, 'V-04: version defaults to 1, so every producer that never heard of it lands on the first shape');
select ok(exists(select 1 from pg_constraint where conrelid = 'public.domain_events'::regclass and contype = 'c'
                   and conname = 'domain_events_version_positive' and pg_get_constraintdef(oid) ilike '%version >= 1%'),
  'V-05: a CHECK holds version >= 1 (the log is append-only, so a bad one could never be corrected)');
select ok((select col_description('public.domain_events'::regclass,
                  (select attnum from pg_attribute where attrelid = 'public.domain_events'::regclass and attname = 'version'))) ilike '%schema version%payload%',
  'V-06: the column comment says what it is for: the schema version of the payload');

-- ── ONE emit_domain_event, with p_version, and not the eight-argument one beside it ────────────
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'emit_domain_event'), 1,
  'V-07: there is exactly ONE public.emit_domain_event (a second overload makes every existing call ambiguous)');
select has_function('public', 'emit_domain_event',
  array['uuid','text','uuid','text','jsonb','text','text','uuid','integer'],
  'V-08: the one function takes p_version as its ninth argument');
select hasnt_function('public', 'emit_domain_event',
  array['uuid','text','uuid','text','jsonb','text','text','uuid'],
  'V-09: the eight-argument form is gone, not left behind to be called by mistake');
select isnt_definer('public', 'emit_domain_event',
  array['uuid','text','uuid','text','jsonb','text','text','uuid','integer'],
  'V-10: still security INVOKER, so row level security on domain_events and outbox is what decides who may write');
select ok(has_function_privilege('authenticated', 'public.emit_domain_event(uuid,text,uuid,text,jsonb,text,text,uuid,integer)', 'EXECUTE')
      and has_function_privilege('service_role',  'public.emit_domain_event(uuid,text,uuid,text,jsonb,text,text,uuid,integer)', 'EXECUTE'),
  'V-11: authenticated and service_role can still execute it, as dom008 granted');
select ok(obj_description('public.emit_domain_event(uuid,text,uuid,text,jsonb,text,text,uuid,integer)'::regprocedure, 'pg_proc') ilike '%p_version%',
  'V-12: the function comment documents p_version');

-- ── a write that never heard of the column (the seeds, an older migration's INSERT) ────────────
insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload)
values (tests.get_supabase_uid('ev_a'), 'lr', extensions.uuid_generate_v4(), 'PGTAP_DIRECT_INSERT', 'system', '{}'::jsonb);
select is((select version from public.domain_events where event_type = 'PGTAP_DIRECT_INSERT'), 1,
  'V-13: a plain INSERT that does not name version lands on 1');
select throws_ok(
  format($q$ insert into public.domain_events (account_id, entity_type, entity_id, event_type, version) values (%L, 'lr', extensions.uuid_generate_v4(), 'PGTAP_DIRECT_ZERO', 0) $q$,
         tests.get_supabase_uid('ev_a')),
  '23514', null, 'V-14: the CHECK refuses version 0 even from a role that bypasses RLS');

-- ── every call shape that exists today still resolves, and lands on version 1 ──────────────────
select makerkit.authenticate_as('ev_a');
select ok((select public.emit_domain_event(tests.get_supabase_uid('ev_a'), 'lr', extensions.uuid_generate_v4(), 'PGTAP_FOUR_ARGS')) > 0,
  'V-15: the four-argument call resolves (no "is not unique")');
select is((select version from public.domain_events where event_type = 'PGTAP_FOUR_ARGS'), 1,
  'V-16: and the default is applied');
select ok((select public.emit_domain_event(tests.get_supabase_uid('ev_a'), 'lr', extensions.uuid_generate_v4(), 'PGTAP_SIX_ARGS', '{"via":"pgtap"}'::jsonb, 'web')) > 0,
  'V-17: the six-argument call the pgTAP suites make resolves');
select is((select version from public.domain_events where event_type = 'PGTAP_SIX_ARGS'), 1,
  'V-18: and lands on 1');
select ok((select public.emit_domain_event(tests.get_supabase_uid('ev_a'), 'lr', extensions.uuid_generate_v4(), 'PGTAP_EIGHT_ARGS',
                                           '{}'::jsonb, 'system', null, extensions.uuid_generate_v4())) > 0,
  'V-19: the eight-argument call dom089 makes resolves');
select is((select version from public.domain_events where event_type = 'PGTAP_EIGHT_ARGS'), 1,
  'V-20: and lands on 1');

-- ── an explicit version is persisted, read back, and keeps its outbox row ──────────────────────
select ok((select public.emit_domain_event(tests.get_supabase_uid('ev_a'), 'lr', extensions.uuid_generate_v4(), 'PGTAP_VERSION_FIVE',
                                           '{}'::jsonb, 'web', null, null, 5)) > 0,
  'V-21: an explicit ninth argument is accepted');
select is((select version from public.domain_events where event_type = 'PGTAP_VERSION_FIVE'), 5,
  'V-22: and is persisted and read back');
select ok((select public.emit_domain_event(p_account_id => tests.get_supabase_uid('ev_a'), p_entity_type => 'lr',
                                           p_entity_id => extensions.uuid_generate_v4(), p_event_type => 'PGTAP_VERSION_NINE', p_version => 9)) > 0,
  'V-23: p_version by name is accepted');
select is((select version from public.domain_events where event_type = 'PGTAP_VERSION_NINE'), 9,
  'V-24: and is persisted and read back');
select is((select count(*)::int from public.outbox o join public.domain_events e on e.id = o.event_id
            where e.event_type in ('PGTAP_VERSION_FIVE', 'PGTAP_VERSION_NINE')), 2,
  'V-25: each explicit-version event still comes with its outbox row, written by the same call');

-- ── a bad version is refused, and a refused call leaves nothing behind ─────────────────────────
select throws_ok(
  format($q$ select public.emit_domain_event(%L, 'lr', extensions.uuid_generate_v4(), 'PGTAP_VERSION_REFUSED', '{}'::jsonb, 'web', null, null, 0) $q$,
         tests.get_supabase_uid('ev_a')),
  '23514', null, 'V-26: version 0 is refused through the function');
select throws_ok(
  format($q$ select public.emit_domain_event(%L, 'lr', extensions.uuid_generate_v4(), 'PGTAP_VERSION_REFUSED', '{}'::jsonb, 'web', null, null, null) $q$,
         tests.get_supabase_uid('ev_a')),
  '23502', null, 'V-27: an explicit NULL version is refused, not quietly turned into 1');
select is((select count(*)::int from public.domain_events where event_type = 'PGTAP_VERSION_REFUSED'), 0,
  'V-28: the refused calls wrote no event (and an outbox row cannot exist without its event)');

-- ── the load-bearing property: the event and its outbox row are one unit ───────────────────────
-- Take INSERT on outbox away from authenticated, so the SECOND insert inside the function fails
-- after the FIRST has succeeded. If the two were ever separated (a trigger, a second call, a
-- deferred write) the event would be left behind. This is rolled back with the rest of the file.
set local role postgres;
revoke insert on table public.outbox from authenticated;
select makerkit.authenticate_as('ev_a');
select throws_ok(
  format($q$ select public.emit_domain_event(%L, 'lr', extensions.uuid_generate_v4(), 'PGTAP_ATOMIC', '{}'::jsonb, 'web', null, null, 2) $q$,
         tests.get_supabase_uid('ev_a')),
  '42501', null, 'V-29: when the outbox insert fails, the whole call fails');
select is((select count(*)::int from public.domain_events where event_type = 'PGTAP_ATOMIC'), 0,
  'V-30: and the event written a moment earlier in the same call is gone with it: both or neither');

-- ── append-only: an event version cannot be rewritten to match a newer shape ───────────────────
select throws_ok($q$ update public.domain_events set version = 2 where true $q$, '42501', null,
  'V-31: UPDATE of version is DENIED (no UPDATE grant): an event keeps the version it was written with');

select * from finish();
ROLLBACK;
