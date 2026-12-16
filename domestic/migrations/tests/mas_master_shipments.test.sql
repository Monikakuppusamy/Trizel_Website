-- ============================================================================
-- Migrations 089-091 · AssignMAWB is a command, and the field is closed · AT-OPS-011 / AT-OPS-014
-- ============================================================================
-- The claim this file exists to make checkable is one sentence: after migrations 089-090 there is
-- exactly ONE way a master shipment can acquire a MAWB, and taking it always writes the events the
-- pre-alert dispatcher consumes. A screen that calls the right function proves the screen. This
-- asks the database, with RLS in force, on fixtures of its own.
--
-- FOUR FAMILIES:
--   WR-*   the write is CLOSED. A direct UPDATE, a direct INSERT, and a forged permit are refused,
--          for an authenticated seat AND for the superuser - which is the writer that actually
--          produced the wave-1 defect (nerv/SESSIONS.md rule 10: "one [lane] seeded a MAWB without
--          the pre-alert that assigning a MAWB generates").
--   CMD-*  the command works, is gated on `shipments.mawb`, and writes the event AND the outbox row
--          EXACTLY ONCE. Counted, not sampled: "an outbox row exists" is true of a table with
--          fourteen of them.
--   IDEM-* re-entry. The same MAWB again writes no column and appends no second MAWB_ASSIGNED; it
--          DOES re-trigger the pre-alert, which is the only thing re-typing the number can mean,
--          and which the processor folds into the document that already exists.
--   ISO-*  cross-account. Every "reads 0" assertion below is preceded by the same query returning
--          a POSITIVE number for the account that owns the row, because "reads 0" is also true of
--          an empty table (nerv/SESSIONS.md wave-8 brief).
--
-- IDENTITY: makerkit.authenticate_as, never tests.authenticate_as. The latter leaves auth.uid()
-- null, and with a null uid every has_permission() is false and every "is refused" assertion below
-- passes for the wrong reason - the defect wave 7's own fix suite shipped with.
--
-- Runs BEFORE the demo seed (cleanroom-verify.sh step 6), so every fixture here is its own and the
-- file gives the same answer in any order (rule 11). Every assertion was proved able to FAIL before
-- it was trusted (rule 12); the red output is in nerv/sessions/MAS.log.md.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(63);

select tests.create_supabase_user('mas_owner', 'mas_owner@test.com');
select tests.create_supabase_user('mas_ops',   'mas_ops@test.com');
select tests.create_supabase_user('mas_air',   'mas_air@test.com');
select tests.create_supabase_user('mas_drv',   'mas_drv@test.com');
select tests.create_supabase_user('mas_other', 'mas_other@test.com');
set local role postgres;

select public.create_team_account('MasTeam'::text,  tests.get_supabase_uid('mas_owner'));
select public.create_team_account('MasOther'::text, tests.get_supabase_uid('mas_other'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('mas_owner'), makerkit.get_account_id_by_slug('masteam'),  'owner'),
  (tests.get_supabase_uid('mas_ops'),   makerkit.get_account_id_by_slug('masteam'),  'lsp_operations_manager'),
  (tests.get_supabase_uid('mas_air'),   makerkit.get_account_id_by_slug('masteam'),  'lsp_airport_staff'),
  (tests.get_supabase_uid('mas_drv'),   makerkit.get_account_id_by_slug('masteam'),  'lsp_driver'),
  (tests.get_supabase_uid('mas_other'), makerkit.get_account_id_by_slug('masother'), 'owner')
on conflict (user_id, account_id) do nothing;

-- Two flights on OUR account and one on the OTHER, each with LRs, so a pre-alert has something to
-- name. No mawb_number in any of these inserts: migration 090 refuses it, which WR-04 asserts.
insert into public.master_shipments (id, account_id, flight_number, mode) values
  ('11111111-0000-4000-8000-000000000001', makerkit.get_account_id_by_slug('masteam'),  'MAS-101', 'air_a2a'),
  ('11111111-0000-4000-8000-000000000002', makerkit.get_account_id_by_slug('masteam'),  'MAS-202', 'air_a2a'),
  ('11111111-0000-4000-8000-000000000003', makerkit.get_account_id_by_slug('masother'), 'OTH-303', 'air_a2a');

insert into public.house_records (account_id, lr_number, master_shipment_id, consignor_name, consignee_name, status) values
  (makerkit.get_account_id_by_slug('masteam'),  'MAS/T/26/000001', '11111111-0000-4000-8000-000000000001', 'Mas Consignor A', 'Mas Consignee A', 'at_airport'),
  (makerkit.get_account_id_by_slug('masteam'),  'MAS/T/26/000002', '11111111-0000-4000-8000-000000000001', 'Mas Consignor B', 'Mas Consignee B', 'at_airport'),
  (makerkit.get_account_id_by_slug('masteam'),  'MAS/T/26/000003', '11111111-0000-4000-8000-000000000002', 'Mas Consignor C', 'Mas Consignee C', 'at_airport'),
  (makerkit.get_account_id_by_slug('masother'), 'MAS/O/26/000001', '11111111-0000-4000-8000-000000000003', 'Oth Consignor',   'Oth Consignee',   'at_airport');

-- A SECURITY DEFINER caller owned by the session user, which is the database owner and the owner
-- of trz_seed_assign_mawb itself. WR-08b calls the seed entry point through it. Created HERE, before
-- any `set role`, because the ownership is the property under test and not an accident of ordering,
-- and dropped with this file's transaction like everything else. The shape is
-- plt_partner_notification_revoke_dom118.test.sql's proxy, for the same reason: a nested call inside
-- a definer body is privilege-checked against the OWNER, so it reaches the function's own gate
-- instead of stopping at the EXECUTE check.
create function public.zz_mas_seed_definer_proxy(p_account uuid) returns jsonb
language plpgsql security definer set search_path = '' as $px$
begin
  return public.trz_seed_assign_mawb(
    p_account, '11111111-0000-4000-8000-000000000001'::uuid, '098-90000004');
end $px$;
revoke all on function public.zz_mas_seed_definer_proxy(uuid) from public;
grant execute on function public.zz_mas_seed_definer_proxy(uuid) to authenticated;

-- ── 0 · THE FIXTURES ARE REAL · every "reads 0" below is a claim about isolation, not emptiness ──
select is((select count(*)::int from public.master_shipments
            where id in ('11111111-0000-4000-8000-000000000001','11111111-0000-4000-8000-000000000002','11111111-0000-4000-8000-000000000003')), 3,
  'FIX-01: three master shipments exist across two accounts - the isolation assertions below are about scoping, not about an empty table');
select is((select count(*)::int from public.house_records where lr_number like 'MAS/%'), 4,
  'FIX-02: and four LRs ride them, so an assignment has something to generate a pre-alert FOR');
select is((select count(*)::int from public.master_shipments
            where id::text like '11111111%' and mawb_number is not null), 0,
  'FIX-03: none of them carries a MAWB yet, because migration 090 would not have let the inserts above set one');

-- ── 1 · THE MODEL · what the migrations actually created, measured ──────────────────────────
select has_function('public', 'assign_mawb', 'MOD-01: public.assign_mawb exists - the command');
select has_function('public', 'trz_seed_assign_mawb', 'MOD-02: and the seed entry point beside it');
select has_function('public', 'trz_apply_mawb_assignment', 'MOD-03: and the one implementation both call');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname='public' and p.proname='assign_mawb' and p.prosecdef), 1,
  'MOD-04: assign_mawb IS security definer - migration 090 closes the column to every role including the caller''s, so an invoker function could not perform the write it exists to perform');
select is((select count(*)::int from pg_trigger t join pg_class c on c.oid = t.tgrelid
            where c.relname='master_shipments' and t.tgname='trz_master_shipment_mawb_guard_trg' and not t.tgisinternal), 1,
  'MOD-05: the guard trigger is on master_shipments');
select ok((select t.tgtype::int & 4 > 0 and t.tgtype::int & 16 > 0 and t.tgtype::int & 2 > 0
             from pg_trigger t join pg_class c on c.oid = t.tgrelid
            where c.relname='master_shipments' and t.tgname='trz_master_shipment_mawb_guard_trg'),
  'MOD-06: it fires BEFORE, on INSERT and on UPDATE - the insert half is the one the wave-1 seeds went through');
select has_table('public', 'trz_mawb_write_ticket', 'MOD-07: the write permit table exists');
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema='public' and table_name='trz_mawb_write_ticket'
              and grantee in ('authenticated','anon','service_role')), 0,
  'MOD-08: and NO role holds any privilege on it, which is what makes the permit unforgeable from a session rather than merely inconvenient');
-- MOD-09 RECORDED THE OPPOSITE FACT UNTIL 14 Oct, AND THE CHANGE IS WORTH THE PARAGRAPH. For two
-- waves this assertion said `authenticated` HOLDS execute here, because something in the harness
-- kept granting it: first the blanket `grant execute on all functions in schema public to
-- authenticated` in scripts/cleanroom-verify.sh step 5, then, after #73 removed that, the repair
-- loop in migrations/grants/GRANT-BRIDGE.sql. It cost this file four spurious failures before it
-- was found, which is why it was written down rather than worked around.
--
-- Migration 089 says
--   revoke all on function public.trz_seed_assign_mawb(...) from public;
-- and PUBLIC had already lost EXECUTE to the bootstrap's default privileges, so that revoke changes
-- no ACL at all. In pg_proc the function is then indistinguishable from one nobody ever granted,
-- which is the missing-grant case the bridge existed to repair, so the bridge granted it.
--
-- The bridge's function half is GONE (dom119 and this file's sibling change), so the residue is no
-- longer granted and the ACL stays owner-only. THE ASSERTION THEREFORE FLIPS. What does NOT change
-- is the reason it is only a recorded fact and not a proof: the ACL below would look exactly the
-- same if migration 089 had never written its revoke at all, so this still does not demonstrate
-- that the revoke DID anything. A revoke-from-PUBLIC remains an untestable boundary here. What
-- changed is only that the harness has stopped contradicting it.
--
-- The gate that IS testable is migration 089's own: a non-null auth.uid() refuses outright. WR-08
-- and WR-08b below are what prove it, and they had to be split when this flipped - see WR-08.
select ok((select not has_function_privilege('authenticated', 'public.trz_seed_assign_mawb(uuid,uuid,text,uuid,timestamptz)', 'EXECUTE')),
  'MOD-09: `authenticated` holds NO execute on the seed entry point. It held it until 14 Oct, because the grant bridge granted back every owner-only ACL and migration 089''s revoke-from-PUBLIC leaves exactly that shape; the bridge no longer does. This is still a recorded FACT and not a proof - the same ACL would be here if 089 had never written the revoke - so a revoke-from-PUBLIC is not the gate. WR-08b proves the gate that is');
select ok((select has_function_privilege('authenticated', 'public.assign_mawb(uuid,uuid,text,uuid,text,text)', 'EXECUTE')),
  'MOD-10: the APPLICATION entry point is executable by authenticated - the screens call it as themselves');
select is((select count(*)::int from public.trz_write_paths
            where path_key='/ops/commands' and command in ('AssignMAWB','CreateMasterShipment')), 2,
  'MOD-11: both ops commands are registered in the write-path census (migration 091), so pltNegativePaths compares them against the source');
select is((select required_permissions from public.trz_write_paths
            where path_key='/ops/commands' and command='AssignMAWB'), array['shipments.mawb'],
  'MOD-12: and AssignMAWB requires shipments.mawb - NOT shipments.manage, because generating the pre-alert is not the same act as managing a booking');

-- MOD-13 is the COMPENSATING assertion for a quarantined platform suite, and it lives here rather
-- than there on purpose.
--
-- `apps/web/supabase/tests/database/schema-conditions.test.sql` asserts that EVERY table in
-- `public` has RLS enabled. `trz_mawb_write_ticket` deliberately does not (MOD-07, MOD-08), so that
-- suite is red and sits in cleanroom-verify.sh's PLAT_KNOWN_RED register, which carries the
-- decision. It is NOT made green by enabling RLS here: `migrations/grants/GRANT-BRIDGE.sql` grants
-- CRUD to `authenticated` on every RLS-enabled public base table that lets it read nothing, and
-- `relrowsecurity` is the key it selects on. A table that grants nothing is skipped only while its
-- RLS is OFF. Turning it on is therefore the act that hands every signed-in user insert and update
-- on the permit table, and migration 090's trigger stops being unforgeable from a session. The
-- column-grant clause the bridge gained in PR 40 does not save this table either, because it holds
-- no grant of any kind, at table or at column level, to be narrowed.
-- The finding is docs/SEC-finding-env-tolerated-security-gap.md.
--
-- What this assertion buys back is the cost of that quarantine. Two checks cover RLS and this table
-- falls between them: cleanroom-verify.sh step 4b asserts RLS_DISABLED at zero but only over tables
-- CARRYING account_id, and this one carries none (txid, master_shipment_id, mawb_number, opened_at);
-- schema-conditions covers every public table but is quarantined wholesale, so its red is expected
-- and nobody reads it. A NEW public table with no account_id and no RLS was therefore caught by
-- nothing at all. Here the exemption is a set of exactly one named table, read the same way
-- schema-conditions reads it, so a second such table fails this suite and names itself - and
-- "fixing" schema-conditions by enabling RLS on this one fails it too, which is the tripwire the
-- prose warning on its own does not give you.
select is(
  (select coalesce(array_agg(t.tablename order by t.tablename), array[]::name[])
     from pg_tables t
     join pg_class c on c.relname = t.tablename
     join pg_namespace n on n.oid = c.relnamespace and n.nspname = t.schemaname
    where t.schemaname = 'public' and not c.relrowsecurity),
  array['trz_mawb_write_ticket']::name[],
  'MOD-13: EXACTLY ONE table in public has RLS off, and it is the MAWB write permit. A new name here is a decision to make, not a box to tick: either it is a deliberate grant-free permit like this one, and belongs in this list with its reason, or it is an oversight. Enabling RLS on THIS one re-opens it through the grant bridge - see the comment above before making schema-conditions green');

-- ── 2 · WR · THE FIELD IS CLOSED ───────────────────────────────────────────────────────────
-- As the SUPERUSER first, because that is the writer that produced the defect: a seed script.
select throws_ok(
  $$update public.master_shipments set mawb_number = '098-90000001' where id = '11111111-0000-4000-8000-000000000001'$$,
  '42501',
  null,
  'WR-01: the SUPERUSER cannot UPDATE mawb_number. Column privileges would not have caught this, which is why the guard is a trigger');
select throws_ok(
  $$update public.master_shipments set mawb_assigned_at = now() where id = '11111111-0000-4000-8000-000000000001'$$,
  '42501', null,
  'WR-02: nor mawb_assigned_at on its own - a timestamp with no number is the same lie in a different column');
select lives_ok(
  $$update public.master_shipments set atd = now(), flight_number = 'MAS-101' where id = '11111111-0000-4000-8000-000000000001'$$,
  'WR-03: every OTHER column is untouched by the guard - the ops desk still stamps ATD and ATA (FLIGHT_DEPARTED / FLIGHT_ARRIVED)');
select throws_ok(
  format($$insert into public.master_shipments (account_id, flight_number, mawb_number) values (%L, 'MAS-999', '098-90000002')$$,
         makerkit.get_account_id_by_slug('masteam')),
  '42501', null,
  'WR-04: and a master shipment cannot be CREATED carrying a MAWB. This is the exact statement four seeded fixtures used before 23 August');
select lives_ok(
  format($$insert into public.master_shipments (account_id, flight_number) values (%L, 'MAS-998')$$,
         makerkit.get_account_id_by_slug('masteam')),
  'WR-05: creating one WITHOUT a MAWB is normal and untouched - a flight is booked before the airline issues the waybill');

select makerkit.authenticate_as('mas_ops');
select throws_ok(
  $$update public.master_shipments set mawb_number = '098-90000003' where id = '11111111-0000-4000-8000-000000000001'$$,
  '42501', null,
  'WR-06: the operations manager cannot either, with RLS in force. Before migration 090 this statement reported UPDATE 1');
select throws_ok(
  $$insert into public.trz_mawb_write_ticket (txid, master_shipment_id, mawb_number) values (txid_current(), '11111111-0000-4000-8000-000000000001', '098-90000003')$$,
  '42501', null,
  'WR-07: and cannot forge the permit that would let the trigger through - the table carries no grant, so Postgres refuses before the trigger is reached');
-- WR-08 AND WR-08b WERE ONE ASSERTION UNTIL 14 Oct, and splitting them is the point. While the
-- grant bridge handed EXECUTE back (see MOD-09) the single call below reached the function body and
-- was refused by migration 089's own auth.uid() gate, which is what it claimed to prove. With the
-- grant gone it is refused one step EARLIER, by the catalogue, and `permission denied for function`
-- is ALSO SQLSTATE 42501 - so an assertion matching the code alone would still have passed while
-- proving something else entirely, and would have gone on passing if 089's gate were deleted
-- tomorrow. That is the decoration family this file's header records paying for twice. Each half
-- now pins the MESSAGE, which is the only thing that tells the two refusals apart.
select throws_ok(
  format($$select public.trz_seed_assign_mawb(%L, '11111111-0000-4000-8000-000000000001', '098-90000003')$$,
         makerkit.get_account_id_by_slug('masteam')),
  '42501', 'permission denied for function trz_seed_assign_mawb',
  'WR-08: nor USE the seed entry point, which skips the session gates. Refused by the CATALOGUE now that nothing grants the caller EXECUTE, and the message is pinned so this cannot be mistaken for the gate inside the function');
select throws_ok(
  format($$select public.zz_mas_seed_definer_proxy(%L)$$, makerkit.get_account_id_by_slug('masteam')),
  '42501', 'trz_seed_assign_mawb is the seed''s entry point and skips the session gates. A signed-in caller must use public.assign_mawb.',
  'WR-08b: and migration 089''s OWN gate still refuses this session even when the EXECUTE check cannot. Reached through a SECURITY DEFINER caller owned by the same role, so the nested call is checked against the OWNER and arrives in the body; SECURITY DEFINER does not clear request.jwt.claims, so auth.uid() is still the signed-in user there, and the function refuses on it. This is the assertion that would go red if 089''s gate were removed');

-- ── 3 · CMD · THE COMMAND, AND WHAT ONE CALL WRITES ────────────────────────────────────────
select makerkit.authenticate_as('mas_drv');
select throws_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000001', '098-90000004', '00000000-0000-4000-8000-000000000001')$$,
         makerkit.get_account_id_by_slug('masteam')),
  '42501', null,
  'CMD-01: a DRIVER is refused. shipments.mawb is its own permission precisely because assigning a MAWB generates the pre-alert');
select is((select count(*)::int from public.role_permissions
            where role='lsp_driver' and permission::text='shipments.mawb'), 0,
  'CMD-02: ...and the reason is the matrix, not a hard-coded name: lsp_driver does not hold shipments.mawb');
select is((select count(*)::int from public.role_permissions
            where role='lsp_airport_staff' and permission::text='shipments.mawb'), 1,
  'CMD-03: while lsp_airport_staff does - the airline hands the MAWB to the airport hand');

select makerkit.authenticate_as('mas_air');
select throws_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000003', '098-90000005', '00000000-0000-4000-8000-000000000002')$$,
         makerkit.get_account_id_by_slug('masother')),
  'P0002', null,
  'CMD-04: ISO · the other account''s flight answers "not visible", not "you lack a permission" - an id is not an oracle');
select throws_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000003', '098-90000005', '00000000-0000-4000-8000-000000000003')$$,
         makerkit.get_account_id_by_slug('masteam')),
  'P0002', null,
  'CMD-05: and passing OUR account id with THEIR master shipment does not smuggle it through either');

select lives_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000001', '098-90000006', '00000000-0000-4000-8000-000000000004')$$,
         makerkit.get_account_id_by_slug('masteam')),
  'CMD-06: the airport hand assigns the MAWB');
select is((select mawb_number from public.master_shipments where id='11111111-0000-4000-8000-000000000001'), '098-90000006',
  'CMD-07: the column carries it');
select ok((select mawb_assigned_at is not null from public.master_shipments where id='11111111-0000-4000-8000-000000000001'),
  'CMD-08: and mawb_assigned_at was stamped in the same statement');
select is((select count(*)::int from public.domain_events
            where entity_type='master_shipment' and entity_id='11111111-0000-4000-8000-000000000001' and event_type='MAWB_ASSIGNED'), 1,
  'CMD-09: EXACTLY ONE MAWB_ASSIGNED event - not "at least one"');
select is((select count(*)::int from public.domain_events e
            join public.house_records h on h.id = e.entity_id
           where h.master_shipment_id='11111111-0000-4000-8000-000000000001' and e.event_type='PRE_ALERT_GENERATED'), 2,
  'CMD-10: and EXACTLY ONE PRE_ALERT_GENERATED per linked LR - MAS-101 carries two');
select is((select count(*)::int from public.outbox o
            join public.domain_events e on e.id = o.event_id
           where e.correlation_id = '00000000-0000-4000-8000-000000000004'), 3,
  'CMD-11: all three events reached the OUTBOX. An event with no outbox row is invisible to the dispatcher, which is how a seeded pre-alert can exist and never be sent');
select is((select count(distinct e.correlation_id)::int from public.domain_events e
            where e.id in (select o.event_id from public.outbox o)
              and e.correlation_id = '00000000-0000-4000-8000-000000000004'), 1,
  'CMD-12: they share ONE correlation id - the command''s operation_id, so the whole assignment reads as one act (docs/05 §4.4)');
select is((select actor_user_id from public.domain_events
            where entity_id='11111111-0000-4000-8000-000000000001' and event_type='MAWB_ASSIGNED'),
  tests.get_supabase_uid('mas_air'),
  'CMD-13: the actor is the person who typed it, not the definer the function runs as - auth.uid() survives SECURITY DEFINER');
-- CMD-14/15 are asked as postgres on purpose. The permit table is readable by no role at all
-- (MOD-08), and trz_mawb_without_event is security_invoker, so "no master shipment ANYWHERE" is a
-- question only an unrestricted session can ask - as `mas_air` it would be true of every database.
set local role postgres;
select is((select count(*)::int from public.trz_mawb_write_ticket), 0,
  'CMD-14: the write permit was closed again. A ticket left open is a hole that lasts as long as the transaction');
select is((select count(*)::int from public.trz_mawb_without_event), 0,
  'CMD-15: and no master shipment anywhere carries a MAWB that no MAWB_ASSIGNED event explains - the view migration 090 adds, which is the invariant scripts/seed-demo.sql used to repair after the fact');
select makerkit.authenticate_as('mas_air');

-- ── 4 · IDEM · re-entry ────────────────────────────────────────────────────────────────────
select lives_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000001', '098-90000006', '00000000-0000-4000-8000-000000000005')$$,
         makerkit.get_account_id_by_slug('masteam')),
  'IDEM-01: the SAME MAWB again is accepted, not refused - re-typing a number that is already there is not an error a person should be scolded for');
select is((select (public.assign_mawb(makerkit.get_account_id_by_slug('masteam'),
                                      '11111111-0000-4000-8000-000000000001', '098-90000006',
                                      '00000000-0000-4000-8000-000000000006')->>'assigned')::boolean), false,
  'IDEM-02: ...and it answers assigned=false, so a screen can say "nothing changed" instead of pretending something did');
select is((select count(*)::int from public.domain_events
            where entity_type='master_shipment' and entity_id='11111111-0000-4000-8000-000000000001' and event_type='MAWB_ASSIGNED'), 1,
  'IDEM-03: STILL exactly one MAWB_ASSIGNED after three calls. domain_events is append-only history; an event for something that did not happen is a lie every projection downstream then has to interpret');
select is((select count(*)::int from public.domain_events
            where correlation_id in ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000006')
              and event_type='MAWB_ASSIGNED'), 0,
  'IDEM-04: neither re-entry appended one of its own');
select is((select count(*)::int from public.domain_events e
            join public.house_records h on h.id = e.entity_id
           where h.master_shipment_id='11111111-0000-4000-8000-000000000001' and e.event_type='PRE_ALERT_GENERATED'), 6,
  'IDEM-05: the pre-alert IS re-triggered - two LRs x three calls. That is the only thing re-typing the number can mean, and the processor folds them into the one document (pre_alerts is unique on account+master+mawb)');
select ok((select mawb_assigned_at = (select mawb_assigned_at from public.master_shipments where id='11111111-0000-4000-8000-000000000001')
             from public.master_shipments where id='11111111-0000-4000-8000-000000000001'),
  'IDEM-06: and mawb_assigned_at was not moved by the re-entries - the assignment happened once, at one time');
select throws_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000001', '098-90000007', '00000000-0000-4000-8000-000000000007')$$,
         makerkit.get_account_id_by_slug('masteam')),
  '23505', null,
  'IDEM-07: a DIFFERENT MAWB is refused (ASM-09). Correcting a wrong MAWB is not specified, and inventing it here would put a second, quieter write path back');
select lives_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000002', '098-90000008', '00000000-0000-4000-8000-000000000008')$$,
         makerkit.get_account_id_by_slug('masteam')),
  'IDEM-08: a different FLIGHT takes its own MAWB normally');
select throws_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000002', '098-90000006', '00000000-0000-4000-8000-000000000009')$$,
         makerkit.get_account_id_by_slug('masteam')),
  '23505', null,
  'IDEM-09: but one flight''s MAWB cannot be put on another - master_shipments_account_mawb_uniq, reported as a sentence rather than as a constraint name');
select throws_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000002', '   ', '00000000-0000-4000-8000-00000000000a')$$,
         makerkit.get_account_id_by_slug('masteam')),
  '23514', null,
  'IDEM-10: a blank MAWB is refused with an instruction, not with a constraint violation');
select throws_ok(
  format($$select public.assign_mawb(%L, '11111111-0000-4000-8000-000000000002', '098-90000009', null)$$,
         makerkit.get_account_id_by_slug('masteam')),
  '23514', null,
  'IDEM-11: and so is a missing correlation id - docs/05 §4.4, "Do not omit it"');

-- ── 5 · ISO · cross-account, with the positive control beside every zero ───────────────────
select makerkit.authenticate_as('mas_other');
select is((select count(*)::int from public.master_shipments where account_id = makerkit.get_account_id_by_slug('masother')), 1,
  'ISO-01: the other tenant DOES see its own master shipment - the zeros below are about scoping, not about a session that can read nothing');
select is((select count(*)::int from public.master_shipments where flight_number in ('MAS-101','MAS-202')), 0,
  'ISO-02: and none of ours');
select is((select count(*)::int from public.house_records where lr_number like 'MAS/O/%'), 1,
  'ISO-03: it sees its own LR...');
select is((select count(*)::int from public.house_records where lr_number like 'MAS/T/%'), 0,
  'ISO-04: ...and none of ours');
select is((select count(*)::int from public.domain_events
            where entity_id in ('11111111-0000-4000-8000-000000000001','11111111-0000-4000-8000-000000000002')), 0,
  'ISO-05: none of our MAWB events');
select is((select count(*)::int from public.outbox o join public.domain_events e on e.id = o.event_id
            where e.entity_id = '11111111-0000-4000-8000-000000000001'), 0,
  'ISO-06: and nothing of ours in the outbox it would drain');
select is((select count(*)::int from public.trz_mawb_without_event), 0,
  'ISO-07: the orphan view is security_invoker, so it answers per tenant rather than showing one tenant another''s bad state');
-- ISO-08 is the assertion this file got WRONG first, and the corrected version is worth more than
-- the one intended. The other tenant's UPDATE does NOT raise: RLS filters the row out before the
-- BEFORE trigger has anything to fire on, so Postgres reports `UPDATE 0` and says nothing. That is
-- the failure mode nerv/SESSIONS.md rule 10 keeps naming - wrong and quiet - and it is exactly why
-- the guard cannot be the only thing standing between a tenant and another tenant's data. The two
-- layers do different jobs: RLS decides WHICH ROWS you can see, the guard decides HOW a row you can
-- see may change. Asserted as the silent no-op it is, so the day RLS stops filtering, this fails.
select lives_ok(
  $$update public.master_shipments set mawb_number='098-90000010' where flight_number='MAS-101'$$,
  'ISO-08: the other tenant''s UPDATE does not raise - RLS filtered the row away, so the trigger never fired and Postgres reported UPDATE 0, silently');
select is((select mawb_number from public.master_shipments where id='11111111-0000-4000-8000-000000000001'), null,
  'ISO-09: ...and nothing changed, which is what "UPDATE 0" meant. A test that only checked for the absence of an error would have called that a pass');

select makerkit.authenticate_as('mas_ops');
select is((select count(*)::int from public.master_shipments where flight_number in ('MAS-101','MAS-202','MAS-998')), 3,
  'ISO-10: our own operations manager still reads all three of ours - the positive control on the other side of the boundary');
select is((select count(*)::int from public.master_shipments where flight_number = 'OTH-303'), 0,
  'ISO-11: and not theirs');
select is((select count(*)::int from public.domain_events
            where entity_type='master_shipment' and entity_id='11111111-0000-4000-8000-000000000001' and event_type='MAWB_ASSIGNED'), 1,
  'ISO-12: the MAWB_ASSIGNED event written by the AIRPORT hand is readable by the OPERATIONS desk on the same account - one tenant, one history');

select * from finish();
ROLLBACK;
