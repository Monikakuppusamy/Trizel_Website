-- 022 · SVC-05 (AT-CRIT-006) the Daily Status Report rows + SVC-01 (AT-SVC-002) outbox append-only guard
--
-- dsr_rows · one row per LR, "auto-generated from the same live operational data" (docs/01 §16): customer,
-- mode, status, master, MAWB, flight, ETD/ETA, pieces, the four captured weights + chargeable, the last
-- event, and the latest pre-alert on the master. Zero separate data entry: every column is a projection
-- of tables the commands already write. The route `GET /svc/dsr?date=&customer=&mode=&status=`
-- (packages/demo-api/routes/svc.ts) filters it; date semantics live there.
-- SECURITY · security_invoker = true so the caller's RLS on house_records & co. applies through the view.
-- Without it a view owned by postgres would read every tenant's rows (a definer view = a leak). pgTAP
-- asserts the option is set. Postgres >= 15 (Homebrew 15.17 here, Supabase 17).
-- BOUNDARY · Q-04 (LR grain = DSR row grain) is ASM-01: the row is the LR as built.
-- Weights are shown as captured; which one bills is Q-06 (ASM-03 in the demo), not decided here.
-- RANGE ORDER · migrations apply in filename order, so this view may only project columns created
-- at or below 029. It deliberately does NOT carry house_records.picked_up_at, which migration 050
-- adds from the mobile/devices range (nerv/SESSIONS.md rule 5): referencing it here applies clean
-- on a database that already has 050 and FAILS from empty - which is exactly what the clean-room
-- caught. When the lane ranges are merged into one ordered set at landing, add picked_up_at back.

create or replace view public.dsr_rows with (security_invoker = true) as
select
  hr.account_id,
  hr.id                        as house_record_id,
  hr.lr_number,
  hr.status::text              as status,
  hr.mode::text                as mode,
  hr.payment_mode::text        as payment_mode,
  cr.id                        as customer_id,
  cr.customer_code,
  cr.customer_name,
  ms.id                        as master_shipment_id,
  ms.flight_number,
  ms.mawb_number,
  ms.mawb_assigned_at,
  ms.etd, ms.atd, ms.eta, ms.ata,
  lo.location_code             as origin_code,
  coalesce(lo.city_name, hr.origin_state)      as origin,
  ld.location_code             as destination_code,
  coalesce(ld.city_name, hr.destination_state) as destination,
  hr.consignor_name, hr.consignee_name, hr.commodity,
  hr.declared_pieces           as pieces,
  hr.gross_weight_declared     as declared_weight,
  hr.gross_weight_actual       as actual_weight,
  hr.airport_weight,
  hr.airline_confirmed_weight,
  hr.volumetric_weight,
  hr.chargeable_weight,
  hr.delivered_at, hr.pod_received_at, hr.recipient_name,
  ev.last_event_type,
  ev.last_event_at,
  pa.reference                 as pre_alert_reference,
  pa.status                    as pre_alert_status,
  pa.sent_at                   as pre_alert_sent_at,
  hr.created_at,
  -- the IST calendar day of the last activity (founder-facing times are IST; occurred_at is an instant)
  ((coalesce(ev.last_event_at, hr.last_modified)) at time zone 'Asia/Kolkata')::date as activity_date_ist
from public.house_records hr
left join public.customer_relationships cr on cr.id = hr.billing_customer_id
left join public.master_shipments ms on ms.id = hr.master_shipment_id
left join public.locations lo on lo.id = hr.origin_location_id
left join public.locations ld on ld.id = hr.destination_location_id
left join lateral (
  select e.event_type as last_event_type, e.occurred_at as last_event_at
  from public.domain_events e
  where e.account_id = hr.account_id and e.entity_type = 'lr' and e.entity_id = hr.id
  order by e.id desc limit 1
) ev on true
left join lateral (
  select p.reference, p.status, p.sent_at
  from public.pre_alerts p
  where p.account_id = hr.account_id and p.master_shipment_id = hr.master_shipment_id
  order by p.generated_at desc limit 1
) pa on true;

comment on view public.dsr_rows is
  'SVC-05 · Daily Status Report rows, a pure projection of house_records/master_shipments/domain_events/pre_alerts. security_invoker: RLS of the base tables applies to the caller.';
grant select on public.dsr_rows to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- outbox bookkeeping guard (AT-SVC-002). The outbox MUST accept UPDATE from the authenticated
-- processor seat (processed_at / attempts / last_error), so "append-only" cannot be enforced by
-- withholding UPDATE as domain_events does. Instead the identity columns are frozen by trigger:
-- an UPDATE that changes event_id or account_id is refused. DELETE has no grant and no policy.

create or replace function public.outbox_guard_identity()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.event_id is distinct from old.event_id or new.account_id is distinct from old.account_id then
    raise exception 'outbox rows are append-only: event_id/account_id cannot change (only processed_at, attempts, last_error may)'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists outbox_guard_identity_trg on public.outbox;
create trigger outbox_guard_identity_trg
  before update on public.outbox
  for each row execute function public.outbox_guard_identity();
