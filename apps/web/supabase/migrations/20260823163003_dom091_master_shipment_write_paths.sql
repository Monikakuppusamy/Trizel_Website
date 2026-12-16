-- 091 · TRZ-MAS · AT-OPS-014 · the master shipment surface, registered.
--
-- Migration 063 made public.trz_write_paths the census that
-- packages/domain/tests/pltNegativePaths.integration.test.ts compares SOURCE against, in both
-- directions: a route packages/demo-api serves that is not here fails, and a row here for a route
-- nobody serves fails too. Two GET paths and two commands ship with this lane, so four rows.
--
-- path_key holds EXACTLY what the scanner emits. `/ops/masters` is a literal comparison against
-- url.pathname; `re:/ops/masters/` is the inline-regex form
-- (/^\/ops\/masters\/[0-9a-f-]{36}$/.test(url.pathname)), the shape migration 063's note calls
-- "the fourth form" and the scanner learned in wave 5.
--
-- THE PERMISSION ON AssignMAWB IS THE POINT OF THIS ROW. `shipments.mawb` already exists
-- (migration 060) and already gates the FIELD command of the same name, precisely because
-- assigning a MAWB is what generates the pre-alert. The ops desktop now offers the same act, so it
-- carries the same permission and the same three personas - not `shipments.manage`, which every
-- booking and LR command uses and which the operations desk holds for reasons that have nothing to
-- do with airlines. The suite's "for every command, the personas the running code allows are
-- exactly the roles the matrix allows" is what holds these two rows to each other.

insert into public.trz_write_paths (path_key, method, command, surface, audience, is_write, required_permissions, personas_today, note) values

('/ops/masters', 'GET', '', 'ops_desktop', 'staff', false, '{shipments.view}', '{}',
  'AT-OPS-014 · the master shipment list: every flight, its MAWB or the absence of one, the LRs riding it, and whether a pre-alert went out. Until this lane the entity a MAWB attaches to had no list at all.'),

('re:/ops/masters/', 'GET', '', 'ops_desktop', 'staff', false, '{shipments.view}', '{}',
  'AT-OPS-014 · one master shipment: the flight, its linked LRs with their states, its pre-alert and dispatches, and the event timeline. Matched by an inline regex literal in ops.ts, the same shape as re:/ops/lrs/.'),

('/ops/commands', 'POST', 'CreateMasterShipment', 'ops_desktop', 'staff', true, '{shipments.manage}', '{operations,supervisor}',
  'AT-OPS-014 · the desk books a flight: carrier, flight number, route and schedule. Deliberately NO mawb argument - migration 090 refuses an insert carrying one, because a MAWB with no event is the state the wave-1 merge produced four times.'),

('/ops/commands', 'POST', 'AssignMAWB', 'ops_desktop', 'staff', true, '{shipments.mawb}', '{airport,operations,supervisor}',
  'AT-OPS-011 · the desk assigns the MAWB, through public.assign_mawb: one transaction writing the MAWB, MAWB_ASSIGNED and one PRE_ALERT_GENERATED per linked LR with their outbox rows. Same permission and same three personas as the field command of the same name, because it is the same act from a different screen. Re-entering the same MAWB writes nothing.')

on conflict do nothing;

-- Computed, not typed: the count is derived from what the inserts above actually left behind
-- (nerv/SESSIONS.md rule 14). A row that failed its CHECK constraints would be silently absent
-- otherwise, and the census would then fail two lanes later for a reason nobody could see.
do $$
declare n int;
begin
  select count(*) into n from public.trz_write_paths
   where path_key in ('/ops/masters', 're:/ops/masters/')
      or (path_key = '/ops/commands' and command in ('CreateMasterShipment', 'AssignMAWB'));
  if n <> 4 then
    raise exception 'AT-OPS-014: expected 4 registered master shipment paths, found %', n;
  end if;
end $$;
