-- 066 · TRZ-PLT · the notifiable-event catalogue the notification settings screen renders.
--
-- FOUND BY BUILDING THE SCREEN. My first version of public.trz_notification_settings hard-coded the
-- ten milestone names from the client's brief §18.1 (BOOKING_CONFIRMED, IN_TRANSIT_AIRPORT,
-- PO_BALANCE_LOW ...). The seeded configuration on the demo tenant uses the BUILD's canonical names
-- (packages/domain/src/events.ts EVENT_TYPES), which are different words for several of the same
-- milestones and include two the client's list has no row for. The result: the screen showed six
-- rows for events that cannot occur, and HID six configured rows that do - including
-- VEHICLE_NUMBER_NOTIFICATION, which REQ-OPS-12 asks for by name.
--
-- A settings screen that cannot show you a setting you have is worse than no screen. So the
-- catalogue is a table, the mapping from the client's wording to the canonical name is DATA, and
-- the function unions it with whatever is actually configured - so a configured event can never be
-- invisible, whether or not anybody thought to list it here.
--
-- The canonical names are the ones in packages/domain/src/events.ts. There is deliberately no
-- foreign key from notification_configs to this table: the event spine accepts events this
-- catalogue does not route (GP_RESTATED, for one, which must never be routed to anybody - see
-- AT-COM-014), and a FK would make adding an event a two-place change with the second place easy
-- to forget.

create table if not exists public.trz_notifiable_events (
  event_type   text primary key,
  client_label text,          -- the client's own §18.1 wording, null when the brief has no row for it
  our_label    text not null, -- what an operator sees
  client_ref   text,          -- where in the brief it comes from
  sort_order   int not null
);
comment on table public.trz_notifiable_events is
  'AT-SVC-010 · the milestones a customer can be notified about, mapped from the client brief §18.1 wording to the canonical event names in packages/domain/src/events.ts. No FK from notification_configs on purpose: the event spine carries events this catalogue does not route.';

insert into public.trz_notifiable_events (event_type, client_label, our_label, client_ref, sort_order) values
  ('LR_ASSIGNED',                 'Booking confirmed + vehicle assigned', 'Booking confirmed',          'scope brief §18.1 row 1', 1),
  ('VEHICLE_NUMBER_NOTIFICATION', 'Booking confirmed + vehicle assigned', 'Vehicle number sent',        'scope brief §18.1 row 1 · REQ-OPS-12 names this half separately', 2),
  ('PICKUP_COMPLETED',            'Pickup complete',                      'Pickup complete',            'scope brief §18.1 row 2', 3),
  ('TRUCK_DEPARTED',              'In transit to airport',                'In transit to airport',      'scope brief §18.1 row 3', 4),
  ('PRE_ALERT_GENERATED',         'MAWB assigned / pre-alert sent',       'MAWB assigned · pre-alert',  'scope brief §18.1 row 4', 5),
  ('PRE_ALERT_SENT',              'MAWB assigned / pre-alert sent',       'Pre-alert dispatched',       'scope brief §18.1 row 4 · one event per document, not per recipient (DEC-21)', 6),
  ('FLIGHT_DEPARTED',             'Departed',                             'Departed',                   'scope brief §18.1 row 5', 7),
  ('FLIGHT_ARRIVED',              'Arrived at destination',               'Arrived at destination',     'scope brief §18.1 row 6', 8),
  ('DELIVERY_COMPLETED',          'Delivered',                            'Delivered',                  'scope brief §18.1 row 7', 9),
  ('POD_CAPTURED',                null,                                   'POD photo captured',         'not on the client''s list; the build emits it and the demo tenant routes it', 10),
  ('POD_RECEIVED',                null,                                   'Signed POD in hand',         'not on the client''s list; the build emits it and the demo tenant routes it', 11),
  ('INVOICE_ISSUED',              'Invoice raised',                       'Invoice raised',             'scope brief §18.1 row 8 · docs/05 calls it INVOICE_GENERATED; the alias table maps it, and it fires on ISSUE, not on draft', 12),
  ('SPEND_THRESHOLD_REACHED',     'PO balance below threshold',           'PO balance below threshold', 'scope brief §18.1 row 9 · docs/05 calls it PO_THRESHOLD_REACHED', 13),
  ('SPEND_EXHAUSTED',             'PO exhausted',                         'PO exhausted',               'scope brief §18.1 row 10 · docs/05 calls it PO_EXHAUSTED', 14)
on conflict (event_type) do nothing;

alter table public.trz_notifiable_events enable row level security;
create policy "trz_notifiable_events_select_policy" on public.trz_notifiable_events for select to authenticated using (true);
grant select on table public.trz_notifiable_events to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The settings read, rebuilt on that catalogue UNION whatever is configured.
create or replace function public.trz_notification_settings(p_account uuid, p_customer uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare out jsonb;
begin
  if not public.trz_has_any(p_account, array['notifications.view','notifications.manage','notifications.dispatch']) then
    raise exception using errcode = '42501',
      message = 'You need notifications.view on this account to read notification settings.';
  end if;

  select jsonb_build_object(
    'settings_owner', public.trz_notification_settings_owner(p_account),
    'can_manage', public.trz_has_any(p_account, array['notifications.manage']),
    'customers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'customer_id', cr.id, 'customer_code', cr.customer_code, 'customer_name', cr.customer_name,
        'contacts', coalesce((
          select jsonb_agg(jsonb_build_object('id', cc.id, 'kind', cc.kind, 'name', cc.name,
                                              'email', cc.email, 'is_default', cc.is_default,
                                              'is_active', cc.is_active) order by cc.kind, cc.name)
            from public.customer_contacts cc
           where cc.account_id = p_account and cc.customer_id = cr.id), '[]'::jsonb),
        'configs', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'event_type', e.event_type,
                   'client_label', e.client_label,
                   'our_label', e.our_label,
                   'client_ref', e.client_ref,
                   'on_client_list', e.client_label is not null,
                   'channel', ch.channel,
                   'id', nc.id,
                   'enabled', coalesce(nc.enabled, false),
                   'configured', nc.id is not null,
                   'contact_ids', coalesce(nc.contact_ids, '{}'::uuid[]))
                 order by e.sort_order, ch.channel)
            from (
              -- the catalogue, UNION anything already configured for this customer that is not in
              -- it. The union is the part that matters: a configured event must never be invisible
              -- on the screen that claims to show the configuration.
              select t.event_type, t.client_label, t.our_label, t.client_ref, t.sort_order
                from public.trz_notifiable_events t
              union
              select c.event_type, null, c.event_type,
                     'configured on this account but not in the notifiable-event catalogue', 900
                from public.notification_configs c
               where c.account_id = p_account and c.customer_id = cr.id
                 and not exists (select 1 from public.trz_notifiable_events t2 where t2.event_type = c.event_type)
            ) e
           cross join (select unnest(enum_range(null::public.notification_channel)) as channel) ch
            left join public.notification_configs nc
              on nc.account_id = p_account and nc.customer_id = cr.id
             and nc.event_type = e.event_type and nc.channel = ch.channel), '[]'::jsonb)
      ) order by cr.customer_code)
        from public.customer_relationships cr
       where cr.lsp_account_id = p_account
         and (p_customer is null or cr.id = p_customer)), '[]'::jsonb),
    -- The client's brief §16.5 lists WhatsApp as a channel. The channel enum is `email | in_app`
    -- only (DEC-21: the WhatsApp Business API is 1A-excluded), so the screen shows it disabled with
    -- its reason rather than pretending it is a choice.
    'unavailable_channels', jsonb_build_array(
      jsonb_build_object('channel', 'whatsapp', 'reason',
        'The WhatsApp Business API is excluded from Phase 1A (client scope brief §22). Pre-alert text is generated for manual paste.'))
  ) into out;
  return out;
end $$;
comment on function public.trz_notification_settings(uuid, uuid) is
  'AT-SVC-010 · every notifiable event x channel per customer, configured or not, plus anything configured that the catalogue does not know about - so a setting can never be hidden by the screen that claims to show it.';
revoke all on function public.trz_notification_settings(uuid, uuid) from public;
grant execute on function public.trz_notification_settings(uuid, uuid) to authenticated, service_role;
