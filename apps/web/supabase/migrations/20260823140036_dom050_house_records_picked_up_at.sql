-- Mobile/devices lane · 050 (first in the 050-059 range reserved by nerv/SESSIONS.md rule 5)
--
-- "Pickup confirmed with timestamp" (proposal row M1; docs/01 §8 step 4 "marks Picked Up
-- with timestamp"; docs/10 §3 "every command carries captured_at (device clock)").
-- house_records had no column for it, so the only record of WHEN a pickup happened was
-- domain_events.occurred_at on PICKUP_COMPLETED - the server's drain time, which for an
-- offline driver is minutes to hours after the capture. This column holds the instant the
-- driver confirmed, as the device reported it: coalesce(payload.picked_up_at, command
-- captured_at). Written only by the ConfirmPickup handler; null when a client sent neither
-- (never invented from now()).
--
-- Column add only. RLS (4 policies), grants and indexes on house_records are unchanged
-- and already cover the new column; lr_and_events.test.sql proves it round-trips verbatim.

alter table public.house_records add column if not exists picked_up_at timestamptz;

comment on column public.house_records.picked_up_at is
  'Instant the driver confirmed pickup, from the device (command captured_at or payload.picked_up_at). Not the sync time: that is domain_events.occurred_at. Null = the client supplied none.';
