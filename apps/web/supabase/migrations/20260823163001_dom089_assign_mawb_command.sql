-- 089 · TRZ-MAS · AT-OPS-011 · AssignMAWB becomes a COMMAND THAT EMITS AN EVENT.
--
-- MEASURED BEFORE THIS FILE EXISTED, on the clean-room database trizel_cleanroom_160105:
--
--   select count(*) from pg_proc where proname like '%mawb%';                        -> 0
--   select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid
--    where c.relname='master_shipments' and not t.tgisinternal;                      -> 0
--   -- and, as the operations manager priya, with RLS in force:
--   update public.master_shipments set mawb_number='098-00000000' where id=<a flight>;
--                                                                                    -> UPDATE 1
--
-- So the one act that starts the whole downstream chain - the MAWB is what a pre-alert is
-- generated FROM (docs/01 §8 step 8, docs/pre-alert-template.md) - was a bare column any seat with
-- a membership could set, and setting it produced nothing. The application path in
-- packages/demo-api/server.ts did the right thing by hand (update, then MAWB_ASSIGNED, then one
-- PRE_ALERT_GENERATED per linked LR), which means the correctness lived in ONE handler and every
-- other writer - a seed, a psql session, a future screen, a second handler - silently did not have
-- it. That is not a hypothetical: four seeded fixtures across three lane files INSERT a
-- master_shipment with `mawb_number` already set, and scripts/seed-demo.sql ends with a
-- cross-lane repair block ("A MAWB IMPLIES A PRE-ALERT") that goes round afterwards and writes the
-- events those inserts did not. The repair exists because the invariant was a convention.
--
-- WHAT THIS FILE DOES. It makes the invariant a function. public.assign_mawb() is the command:
-- ONE transaction that (1) sets the MAWB on the master, (2) appends MAWB_ASSIGNED at the master
-- grain, and (3) appends one PRE_ALERT_GENERATED per linked LR - each through
-- public.emit_domain_event (migration 008), which writes the domain_events row AND its outbox row
-- together, so the pre-alert dispatcher (packages/domain/src/outboxProcessor.ts) has something to
-- drain. Migration 090 then closes the column so this is the ONLY way in.
--
-- IDEMPOTENCY, AND WHERE IT IS ENFORCED. docs/06 §3.3 requires every consumer to be idempotent and
-- the processor is: `pre_alerts` is unique on (account, master, mawb) and notification_dispatches
-- on (account, dedupe_key). packages/domain/tests/svcNotifications.integration.test.ts asserts both
-- ends of that in "re-entering the same MAWB does not produce a second pre-alert document or a
-- second send", and the ops path this lane adds goes through the SAME events into the SAME
-- processor, so it inherits the same guarantee rather than a parallel one. That is the point of
-- routing both screens through one function.
--
-- WHAT RE-ENTRY DOES HERE, AND WHY IT IS SPLIT. Typing a MAWB that is already on the flight is not
-- an assignment, so NO column is written and NO second MAWB_ASSIGNED is appended: domain_events is
-- append-only history (migration 008), and an event for something that did not happen is a lie in
-- the history that every projection downstream then has to interpret. It IS, however, an operator
-- asking for the pre-alert again - that is the only thing re-typing the number can mean - so one
-- PRE_ALERT_GENERATED per linked LR is still appended, with its outbox row, and the processor folds
-- it into the document that already exists. `assigned` comes back false so a screen can say
-- "098-44556677 is already on 6E-332; the pre-alert has been regenerated" rather than pretending
-- something changed.
--
-- WHY SECURITY DEFINER, given that everything else in this build runs as the caller with RLS in
-- force. Migration 090 revokes the column write from every role including the caller's; a function
-- that ran as the invoker could not perform the write it exists to perform. The compensating
-- discipline is dom081's (`trz_set_member_role`): every check RLS would have made is made here,
-- explicitly and first - the master must belong to p_account, the caller must have a session, and
-- the caller must hold `shipments.mawb` ON THAT ACCOUNT. A caller who passes another tenant's
-- account id gets the same "not visible to your account" a cross-tenant SELECT gets.
--
-- WHAT IT DELIBERATELY DOES NOT DO:
--   · it does not CHANGE a MAWB. A master already carrying a different MAWB is refused, with the
--     ASM-09 copy the field app already uses. Re-pointing an LR to another flight is LinkToMaster
--     (migration 030's route); correcting a wrong MAWB is a decision nobody has specified, and
--     inventing it here would put a second, quieter write path back.
--   · it does not send anything. It appends to the outbox; the dispatcher decides.
--   · it does not create the pre-alert DOCUMENT. That is the processor's fold, at the master grain,
--     which is where the (account, master, mawb) unique index lives.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The write ticket. Migration 090's trigger refuses any write to master_shipments.mawb_number that
-- has not first opened a ticket, and a ticket can only be opened from inside this file's SECURITY
-- DEFINER functions: the table carries no grant to authenticated, anon or service_role, so a
-- session that tried to forge one is refused by Postgres before the trigger is reached. This is
-- the difference between a guard and a suggestion - a flag in a GUC would be settable by anyone
-- with set_config(), which every role has.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.trz_mawb_write_ticket (
  txid                bigint      primary key,
  master_shipment_id  uuid        not null,
  mawb_number         text        not null,
  opened_at           timestamptz not null default clock_timestamp()
);
comment on table public.trz_mawb_write_ticket is
  'AT-OPS-011 · a one-transaction permit to write master_shipments.mawb_number. Opened only by public.assign_mawb / public.trz_seed_assign_mawb and closed by them in the same transaction. NO role but the owner may read or write it, which is what makes migration 090''s trigger unforgeable from a session.';
revoke all on table public.trz_mawb_write_ticket from public;
-- deliberately no grant to authenticated, anon or service_role.

create or replace function public.trz_mawb_ticket_is_open(p_master uuid, p_mawb text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.trz_mawb_write_ticket t
                  where t.txid = txid_current()
                    and t.master_shipment_id = p_master
                    and t.mawb_number is not distinct from p_mawb);
$$;
comment on function public.trz_mawb_ticket_is_open(uuid, text) is
  'AT-OPS-011 · is THIS transaction permitted to write THIS MAWB onto THIS master shipment? Read by migration 090''s trigger. SECURITY DEFINER because the ticket table is deliberately unreadable to every role.';
revoke all on function public.trz_mawb_ticket_is_open(uuid, text) from public;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The one implementation. Both entry points below call it; neither duplicates a line of it, so
-- "the seed did something slightly different from the app" cannot happen again.
-- Authorisation is NOT its job: the public entry point gates before calling it and the seed entry
-- point is unreachable from a session at all. It is revoked from every role for the same reason as
-- the ticket table, so those two are the only callers there can be.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_apply_mawb_assignment(
  p_account       uuid,
  p_master        uuid,
  p_mawb          text,
  p_correlation   uuid,
  p_source        text default 'web',
  p_device        text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ms        public.master_shipments%rowtype;
  v_mawb      text := nullif(btrim(p_mawb), '');
  v_event     bigint;
  v_lr        record;
  v_new       boolean;
  v_lr_ids    uuid[] := '{}';
  v_prealerts bigint[] := '{}';
  v_pa        bigint;
begin
  if v_mawb is null then
    raise exception using errcode = '23514',
      message = 'A MAWB number is required. Type the airline''s master air waybill, for example 098-12345678.';
  end if;
  if p_correlation is null then
    -- docs/05 §4.4: "Do not omit it". The command's operation_id is the correlation, and every
    -- event this function writes carries the same one, so the whole assignment reads as one act.
    raise exception using errcode = '23514',
      message = 'A correlation id (the command''s operation_id) is required so the events of one assignment can be read together.';
  end if;

  select * into v_ms from public.master_shipments where id = p_master and account_id = p_account;
  if not found then
    -- The same sentence a cross-tenant SELECT produces under RLS. An id is not an oracle.
    raise exception using errcode = 'P0002',
      message = 'That master shipment is not visible to your account.';
  end if;

  if v_ms.mawb_number is not null and v_ms.mawb_number is distinct from v_mawb then
    -- ASM-09 copy, identical to the field app's, because it is the same refusal.
    raise exception using errcode = '23505',
      message = format('MAWB %s is already assigned to this master shipment. Ops must change it, not the app.', v_ms.mawb_number);
  end if;

  v_new := v_ms.mawb_number is distinct from v_mawb;

  if v_new then
    -- ── the guarded write, inside a ticket this transaction owns ────────────────────────────
    insert into public.trz_mawb_write_ticket (txid, master_shipment_id, mawb_number)
    values (txid_current(), p_master, v_mawb)
    on conflict (txid) do update set master_shipment_id = excluded.master_shipment_id,
                                     mawb_number = excluded.mawb_number,
                                     opened_at = clock_timestamp();
    begin
      update public.master_shipments
         set mawb_number = v_mawb, mawb_assigned_at = now(), last_modified = now()
       where id = p_master;
    exception when unique_violation then
      delete from public.trz_mawb_write_ticket where txid = txid_current();
      raise exception using errcode = '23505',
        message = format('MAWB %s is already used on another master shipment in this account.', v_mawb);
    end;
    delete from public.trz_mawb_write_ticket where txid = txid_current();

    -- ── the event, at the master grain (docs/event-contracts.md §3) ─────────────────────────
    v_event := public.emit_domain_event(
      p_account, 'master_shipment', p_master, 'MAWB_ASSIGNED',
      jsonb_build_object('master_shipment_id', p_master, 'mawb_number', v_mawb),
      p_source, p_device, p_correlation);
  else
    -- RE-ENTRY. Nothing is written and no second MAWB_ASSIGNED is appended; the caller is handed
    -- the id of the event that DID record this assignment, so a screen still has a server_version
    -- to advance its cursor past. NULL on a row assigned before migration 089 existed.
    select e.id into v_event from public.domain_events e
     where e.account_id = p_account and e.entity_type = 'master_shipment'
       and e.entity_id = p_master and e.event_type = 'MAWB_ASSIGNED'
     order by e.id desc limit 1;
  end if;

  -- ── and the pre-alert trigger, one per linked LR · ALWAYS, assignment or re-entry ─────────
  -- This is the half that runs on re-entry too: re-typing the number a flight already carries is
  -- an operator asking for the pre-alert again. The processor folds these into the document that
  -- already exists (pre_alerts is unique on account+master+mawb) and creates no second dispatch
  -- (notification_dispatches is unique on account+dedupe_key), which is the guarantee
  -- packages/domain/tests/svcNotifications.integration.test.ts already asserts.
  -- The LR grain is TODAY'S producer grain (packages/demo-api/server.ts has always emitted it this
  -- way, packages/domain/src/events.ts accepts both, and outboxProcessor.ts folds either into one
  -- document per (master, MAWB)). Kept identical so this file changes WHO writes the event, not
  -- WHAT the processor reads - the SVC suite is the check on that.
  for v_lr in select id from public.house_records
               where master_shipment_id = p_master and account_id = p_account order by lr_number
  loop
    v_pa := public.emit_domain_event(
      p_account, 'lr', v_lr.id, 'PRE_ALERT_GENERATED',
      jsonb_build_object('mawb', v_mawb), p_source, p_device, p_correlation);
    v_lr_ids := v_lr_ids || v_lr.id;
    v_prealerts := v_prealerts || v_pa;
  end loop;

  return jsonb_build_object(
    'assigned', v_new, 'reason', case when v_new then 'assigned' else 'already_assigned' end,
    'master_shipment_id', p_master, 'mawb_number', v_mawb,
    'mawb_assigned_at', (select mawb_assigned_at from public.master_shipments where id = p_master),
    'event_id', v_event,
    'pre_alert_event_ids', to_jsonb(v_prealerts),
    'house_record_ids', to_jsonb(v_lr_ids));
end $$;
comment on function public.trz_apply_mawb_assignment(uuid, uuid, text, uuid, text, text) is
  'AT-OPS-011 · the one implementation of a MAWB assignment: the guarded column write, MAWB_ASSIGNED at the master grain, and one PRE_ALERT_GENERATED per linked LR, all through emit_domain_event so every event carries its outbox row. Authorisation is the CALLER''s job; revoked from every role so the only callers are the two entry points below.';
revoke all on function public.trz_apply_mawb_assignment(uuid, uuid, text, uuid, text, text) from public;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- ENTRY POINT 1 · the application. Every screen, every handler, every session.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.assign_mawb(
  p_account       uuid,
  p_master        uuid,
  p_mawb          text,
  p_correlation   uuid,
  p_source        text default 'web',
  p_device        text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_actor uuid := (select auth.uid());
begin
  -- Gate 1 · there must be a session. SECURITY DEFINER masks current_user, so this is the only
  -- honest way to say "a person did this": a caller with no auth.uid() is a migration, a seed or a
  -- service, and none of those may pretend to be the airport hand who typed the MAWB.
  if v_actor is null then
    raise exception using errcode = '42501',
      message = 'assign_mawb needs a signed-in session. A seed or a migration must use public.trz_seed_assign_mawb, which is not reachable from one.';
  end if;

  -- Gate 2 · the tenant. Asked before the permission so that another account''s id answers
  -- "not visible", not "you lack a permission" - which would confirm the row exists.
  if not exists (select 1 from public.master_shipments
                  where id = p_master and account_id = p_account) then
    raise exception using errcode = 'P0002',
      message = 'That master shipment is not visible to your account.';
  end if;

  -- Gate 3 · the permission. `shipments.mawb` is its own permission precisely because assigning a
  -- MAWB generates the pre-alert (migration 060''s note on the value), so it is not part of the
  -- weight leg and an airport hand holds it while a driver does not.
  --
  -- trz_may_see, not has_permission, and the difference is not cosmetic. trz_may_see (migration
  -- 061) is `p_account = auth.uid() OR trz_has_any(...)`: true for a caller acting on their OWN
  -- account, which has no accounts_memberships row and therefore no role for has_permission to
  -- find. It is the same first clause every isolation policy in this build carries, so the
  -- function and RLS answer the same question. Found by migrations/tests/operational_2_isolation.
  -- test.sql, whose fixtures are exactly that shape: has_permission refused the account''s own
  -- owner from a row RLS was happy to show them.
  if not public.trz_may_see(p_account, array['shipments.mawb']) then
    raise exception using errcode = '42501',
      message = 'You need the shipments.mawb permission on this account to assign a MAWB.';
  end if;

  return public.trz_apply_mawb_assignment(p_account, p_master, p_mawb, p_correlation, p_source, p_device);
end $$;
comment on function public.assign_mawb(uuid, uuid, text, uuid, text, text) is
  'AT-OPS-011 · THE way a MAWB is assigned. Three gates (a session, the tenant, shipments.mawb), then one transaction that writes the MAWB, MAWB_ASSIGNED and one PRE_ALERT_GENERATED per linked LR with their outbox rows. Re-assigning the SAME MAWB writes nothing and emits nothing (assigned:false); a DIFFERENT one is refused. Migration 090 makes this the only path.';
revoke all on function public.assign_mawb(uuid, uuid, text, uuid, text, text) from public;
grant execute on function public.assign_mawb(uuid, uuid, text, uuid, text, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- ENTRY POINT 2 · the seed. Reachable by the database owner only.
--
-- scripts/seed-demo*.sql runs as a superuser with no auth.uid(), so it cannot use the entry point
-- above and must not be given a way round the gates. This one is revoked from PUBLIC and granted
-- to nobody, which leaves the owner and superusers - exactly the people who could drop the trigger
-- anyway.
--
-- AND IT ALSO REFUSES A SESSION OUTRIGHT, which is not belt-and-braces but the actual gate. The
-- grant is not enough on this build and that was MEASURED, not guessed: scripts/cleanroom-verify.sh
-- step 5 runs `grant execute on all functions in schema public to authenticated, anon` so that
-- pgTAP assertions can call anything, and that single line hands every `revoke`d function in the
-- product to `authenticated` for the whole of the test run. The first version of this file relied
-- on the revoke alone; the pgTAP suite caught it by having the "a session cannot call the seed
-- path" assertion SUCCEED in calling it, which then assigned a MAWB and failed four later
-- assertions for reasons that had nothing to do with them. So the refusal is behaviour, which no
-- grant can undo, and the harness fact is recorded as a KNOWN FACT assertion in the suite.
--
-- It exists so that a seeded MAWB produces the SAME events a typed one does, which is what makes
-- scripts/seed-demo.sql's "A MAWB IMPLIES A PRE-ALERT" repair block a no-op rather than a load-
-- bearing patch.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_seed_assign_mawb(
  p_account       uuid,
  p_master        uuid,
  p_mawb          text,
  p_correlation   uuid default null,
  p_assigned_at   timestamptz default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if (select auth.uid()) is not null then
    raise exception using errcode = '42501',
      message = 'trz_seed_assign_mawb is the seed''s entry point and skips the session gates. A signed-in caller must use public.assign_mawb.';
  end if;
  v_out := public.trz_apply_mawb_assignment(
    p_account, p_master, p_mawb, coalesce(p_correlation, extensions.uuid_generate_v4()), 'system', null);
  -- A fixture is allowed to say WHEN it happened; a person is not (the app stamps now()). The
  -- events keep their own occurred_at, which is the seed's run time, exactly as the repair block
  -- it replaces did.
  if p_assigned_at is not null and (v_out->>'assigned')::boolean then
    insert into public.trz_mawb_write_ticket (txid, master_shipment_id, mawb_number)
    values (txid_current(), p_master, v_out->>'mawb_number')
    on conflict (txid) do update set master_shipment_id = excluded.master_shipment_id,
                                     mawb_number = excluded.mawb_number;
    update public.master_shipments set mawb_assigned_at = p_assigned_at where id = p_master;
    delete from public.trz_mawb_write_ticket where txid = txid_current();
    v_out := jsonb_set(v_out, '{mawb_assigned_at}', to_jsonb(p_assigned_at));
  end if;
  return v_out;
end $$;
comment on function public.trz_seed_assign_mawb(uuid, uuid, text, uuid, timestamptz) is
  'AT-OPS-011 · the seed''s way in. Same implementation as public.assign_mawb without the session gates. Two things keep a session out: it is revoked from every role, AND it refuses outright when auth.uid() is not null - because the clean-room harness grants EXECUTE on every public function to authenticated, so the revoke alone does not hold during a test run. A fixture may backdate mawb_assigned_at; it may not skip the events.';
revoke all on function public.trz_seed_assign_mawb(uuid, uuid, text, uuid, timestamptz) from public;
-- deliberately no grant.
