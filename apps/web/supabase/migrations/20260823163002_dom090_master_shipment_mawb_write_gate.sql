-- 090 · TRZ-MAS · AT-OPS-011 · the MAWB stops being a field anybody can set.
--
-- Migration 089 added the command. On its own that is a NEW path, not a CLOSED one: the column was
-- still writable, so "assign a MAWB" had two implementations - the good one and `update ... set
-- mawb_number`. The second is not hypothetical. It is what four seeded fixtures do
-- (scripts/seed-demo.sql:87, seed-demo-ops.sql:85, seed-demo-fin.sql:63 and :70,
-- seed-demo-svc.sql:127), it is why scripts/seed-demo.sql ends with a repair block that writes the
-- pre-alert events those inserts did not, and it is the defect nerv/SESSIONS.md rule 10 records
-- from the wave-1 merge: "one [lane] seeded a MAWB without the pre-alert that assigning a MAWB
-- generates". The clean-room found four LRs on the DSR in that state.
--
-- After this file, `mawb_number` and `mawb_assigned_at` may be written by exactly one thing:
-- public.trz_apply_mawb_assignment, through the ticket migration 089 defines. Everything else -
-- an UPDATE from a signed-in session, an UPDATE from psql as the superuser, an INSERT that carries
-- a MAWB, a service_role write - is refused with a sentence naming the command to use instead.
--
-- WHY A TRIGGER AND NOT COLUMN PRIVILEGES. `revoke update on master_shipments from authenticated;
-- grant update (<every other column>) ...` would refuse the same UPDATE, one step earlier, with
-- Postgres's own message. It was rejected for two reasons, and the second is the deciding one:
--   1. the grant list would have to be RE-TYPED every time a lane adds a column to this table, and
--      a lane that added one without noticing would find its own writes failing for a reason that
--      has nothing to do with MAWBs. A rule that goes stale when somebody else does their job is a
--      trap (nerv/SESSIONS.md rule 14, one level up).
--   2. it does not stop a SUPERUSER, and a superuser seed is precisely the writer that produced
--      the wave-1 defect. A trigger fires for every role, including the owner. The only ways past
--      it are `alter table ... disable trigger` and `session_replication_role = replica`, both of
--      which need ownership or superuser and both of which are a deliberate act, not an accident.
--
-- WHY NOT AN RLS POLICY. RLS is row-level. `as restrictive for update` can say who may update a
-- master shipment; it cannot say which COLUMN of it, so the ops desk would lose atd/ata (the
-- FLIGHT_DEPARTED and FLIGHT_ARRIVED writes in packages/demo-api/routes/ops.ts) along with the
-- MAWB. The question here is about one field, so the guard is about one field.

create or replace function public.trz_master_shipment_mawb_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hint constant text :=
    'Assign a MAWB with public.assign_mawb(account_id, master_shipment_id, mawb, operation_id) - '
    'the command that also appends MAWB_ASSIGNED and the pre-alert events, in the same transaction. '
    'A seed uses public.trz_seed_assign_mawb.';
begin
  if tg_op = 'INSERT' then
    -- A master shipment is CREATED as a flight, and acquires its MAWB later - which is the real
    -- sequence too (docs/01 §8: the flight is booked, the LRs are linked, the airline issues the
    -- MAWB). Allowing it here would mean an insert could carry a MAWB with no event, and there is
    -- nothing to attach an event to until the row exists.
    if new.mawb_number is null and new.mawb_assigned_at is null then
      return new;
    end if;
    raise exception using errcode = '42501',
      message = 'A master shipment cannot be created with a MAWB already on it.',
      hint = v_hint;
  end if;

  -- UPDATE. Every other column is free: the ops desk stamps atd/ata, the flight number and the
  -- schedule change, and none of that generates a pre-alert.
  if new.mawb_number is not distinct from old.mawb_number
     and new.mawb_assigned_at is not distinct from old.mawb_assigned_at then
    return new;
  end if;

  if public.trz_mawb_ticket_is_open(new.id, new.mawb_number) then
    return new;
  end if;

  raise exception using errcode = '42501',
    message = format('master_shipments.mawb_number is not a field. %s',
                     case when old.mawb_number is null
                          then 'Assigning a MAWB is what generates the pre-alert, so it is a command.'
                          else format('%s already carries MAWB %s.', coalesce(old.flight_number, 'This flight'), old.mawb_number) end),
    hint = v_hint;
end $$;
comment on function public.trz_master_shipment_mawb_guard() is
  'AT-OPS-011 · refuses any write to master_shipments.mawb_number / mawb_assigned_at that did not come through public.assign_mawb (or the seed entry point), for EVERY role including the owner. The permit is migration 089''s trz_mawb_write_ticket, which no session can forge because the table carries no grant.';
revoke all on function public.trz_master_shipment_mawb_guard() from public;

drop trigger if exists trz_master_shipment_mawb_guard_trg on public.master_shipments;
create trigger trz_master_shipment_mawb_guard_trg
  before insert or update on public.master_shipments
  for each row execute function public.trz_master_shipment_mawb_guard();

comment on table public.master_shipments is
  'AT-OPS-002 · one flight movement. mawb_number and mawb_assigned_at are NOT fields: they are written only by public.assign_mawb, which appends MAWB_ASSIGNED and one PRE_ALERT_GENERATED per linked LR with their outbox rows in the same transaction (AT-OPS-011, migrations 089-090). LR linkage is Q-05-gated and NOT modelled here.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The verdict, computable. "Is there a master shipment carrying a MAWB with no MAWB_ASSIGNED
-- event?" was a claim maintained by a repair block at the end of the seed. It is now a question
-- anyone can ask, and after this file the answer is structurally zero - which is what
-- migrations/tests/mas_master_shipments.test.sql and the master shipment screen both read.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace view public.trz_mawb_without_event
with (security_invoker = true) as
  select ms.id as master_shipment_id, ms.account_id, ms.flight_number, ms.mawb_number, ms.mawb_assigned_at,
         (select count(*) from public.house_records h where h.master_shipment_id = ms.id) as linked_lrs,
         (select count(*) from public.domain_events e
           where e.entity_type = 'master_shipment' and e.entity_id = ms.id and e.event_type = 'MAWB_ASSIGNED') as mawb_assigned_events,
         (select count(*) from public.domain_events e
           join public.house_records h on h.id = e.entity_id
          where h.master_shipment_id = ms.id and e.event_type = 'PRE_ALERT_GENERATED') as pre_alert_events
    from public.master_shipments ms
   where ms.mawb_number is not null
     and not exists (select 1 from public.domain_events e
                      where e.entity_type = 'master_shipment' and e.entity_id = ms.id
                        and e.event_type = 'MAWB_ASSIGNED');
comment on view public.trz_mawb_without_event is
  'AT-OPS-011 · every master shipment carrying a MAWB that no MAWB_ASSIGNED event explains. Rows here are states the running system cannot produce; before migrations 089-090 the demo had four of them, repaired after the fact by a block at the end of scripts/seed-demo.sql. security_invoker, so it answers per tenant under RLS.';
grant select on public.trz_mawb_without_event to authenticated, service_role;
