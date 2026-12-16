-- 065 · TRZ-PLT · the server half of the admin surfaces: AT-PLTX-005, AT-WEBQ-013, AT-SVC-010.
--
-- The screens are packages/ui-harness/src/admin; the routes are packages/demo-api/routes/plt.ts.
-- This file is what they stand on, and it exists rather than the routes writing SQL directly for
-- one reason: two of the three surfaces write to tables whose ordinary policies are wider than the
-- act should be, and a function is where that gap is closed once instead of per caller.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · REFERENCE DATA · AT-PLTX-005 / AT-WEBQ-013
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The read. Airports, the cities and states derived from them, the charge codes with their SAC and
-- GST treatment, and the weight brackets. One function so the screen makes one call and the
-- permission is checked once.
--
-- Cities and states are DERIVED, not stored: migration 003 recorded that "no dedicated states or
-- regions reference table exists anywhere in the export; only a free-text state_province column on
-- public.locations". Inventing one here would be a table the platform does not have and the client
-- did not ask for; deriving is honest and the screen says so.
-- SECURITY INVOKER, deliberately. An earlier draft was DEFINER, which made it the only
-- SECURITY DEFINER function in the schema that reads a buy-side table (weight brackets carry
-- rate_paise for both the sell and the buy side) — the exact construct
-- migrations/tests/com_buyside_confidentiality.test.sql FN-01 exists to forbid, because a DEFINER
-- function is the one thing that bypasses RLS. As INVOKER it reads under the caller's own policies,
-- so migration 064's bracket read gate is what decides, and the permission check below is only
-- there to produce a sentence instead of an empty result.
create or replace function public.trz_reference_data(p_account uuid)
returns jsonb
language plpgsql
stable
security invoker
as $$
declare out jsonb;
begin
  if not public.trz_has_any(p_account, array['reference_data.view','reference_data.manage']) then
    raise exception using errcode = '42501',
      message = 'You need reference_data.view on this account to read the reference tables.';
  end if;

  select jsonb_build_object(
    'airports', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id, 'location_code', l.location_code, 'description', l.description,
               'city_name', l.city_name, 'state_province', l.state_province, 'is_active', l.is_active)
             order by l.location_code)
        from public.locations l
        join public.countries c on c.id = l.country_id
       where c.country_code = 'IN' and l.location_type = 'AIRPORT'), '[]'::jsonb),
    -- derived, deliberately: see the note above
    'states', coalesce((
      select jsonb_agg(distinct l.state_province order by l.state_province)
        from public.locations l join public.countries c on c.id = l.country_id
       where c.country_code = 'IN' and l.state_province is not null), '[]'::jsonb),
    -- Grouped by city, not one row per location: the platform's location list carries UN/LOCODE
    -- seaport rows as well as airports (INMAA and INNSA are both Chennai), so a flat list shows
    -- "Chennai" twice with no way to tell why. The codes that serve each city are what a reader
    -- actually wants, and they say which mode each one is.
    'cities', coalesce((
      select jsonb_agg(city order by city->>'city_name')
        from (select jsonb_build_object(
                       'city_name', l.city_name,
                       'state_province', min(l.state_province),
                       'location_codes', array_agg(distinct l.location_code order by l.location_code),
                       'airport_codes', coalesce(array_agg(distinct l.location_code)
                                                   filter (where l.location_type = 'AIRPORT'), array[]::text[])) as city
                from public.locations l join public.countries c on c.id = l.country_id
               where c.country_code = 'IN' and l.city_name is not null
               group by l.city_name) x), '[]'::jsonb),
    'charge_codes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'charge_code', a.charge_code, 'display_name', a.display_name,
               'sac_code', a.sac_code, 'gst_rate_pct', a.gst_rate_pct,
               'is_disbursement', a.is_disbursement, 'is_active', a.is_active, 'sort_order', a.sort_order)
             order by a.sort_order, a.charge_code)
        from public.charge_tax_attributes a where a.account_id = p_account), '[]'::jsonb),
    'weight_brackets', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'bracket_name', b.bracket_name,
               'weight_from_kg', b.weight_from_kg, 'weight_to_kg', b.weight_to_kg,
               'rate_paise', b.rate_paise, 'minimum_charge_paise', b.minimum_charge_paise,
               'is_active', b.is_active,
               'side', case when b.customer_rate_line_id is not null then 'sell' else 'buy' end)
             order by case when b.customer_rate_line_id is not null then 0 else 1 end, b.weight_from_kg)
        from public.domestic_rate_weight_brackets b where b.account_id = p_account), '[]'::jsonb),
    'can_manage', public.trz_has_any(p_account, array['reference_data.manage'])
  ) into out;
  return out;
end $$;
comment on function public.trz_reference_data(uuid) is
  'AT-PLTX-005 · the reference-data screen''s single read: domestic airports, the states and cities derived from them, charge codes with their SAC mapping, and weight brackets. Refuses without reference_data.view.';
grant execute on function public.trz_reference_data(uuid) to authenticated, service_role;

-- The write. public.locations is a PLATFORM GLOBAL table whose own policies allow ANY authenticated
-- user to insert, update or delete a row (migration 064 records why this module does not change
-- them). So the admin screen's writes come through here, where reference_data.manage is demanded
-- and the row is constrained to what this module is entitled to touch: an Indian AIRPORT.
create or replace function public.trz_upsert_domestic_airport(
  p_account uuid, p_code text, p_description text, p_city text, p_state text, p_active boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_country uuid; v_id uuid; v_created boolean := false;
begin
  if not public.trz_has_any(p_account, array['reference_data.manage']) then
    raise exception using errcode = '42501',
      message = 'You need reference_data.manage on this account to maintain the airport list.';
  end if;
  if p_code is null or p_code <> upper(p_code) or length(p_code) not between 3 and 10 then
    raise exception using errcode = '23514',
      message = format('%L is not an airport code: 3 to 10 characters, upper case (MAA, BLR, DEL).', p_code);
  end if;
  select id into v_country from public.countries where country_code = 'IN';
  if v_country is null then
    raise exception 'The country row for India is missing from public.countries; migration 003 seeds it.';
  end if;

  select id into v_id from public.locations where location_code = p_code;
  if v_id is null then
    insert into public.locations (location_code, description, location_type, city_name, state_province, country_id, is_active)
    values (p_code, p_description, 'AIRPORT'::public.location_type, p_city, p_state, v_country, coalesce(p_active, true))
    returning id into v_id;
    v_created := true;
  else
    -- A code that exists but is NOT an Indian airport belongs to another part of the platform.
    -- This module does not edit those, and says which one it found rather than silently refusing.
    if not exists (select 1 from public.locations l where l.id = v_id
                     and l.location_type = 'AIRPORT'::public.location_type and l.country_id = v_country) then
      raise exception using errcode = '42501',
        message = format('%L already exists on the shared location list and is not an Indian airport. The domestic module does not edit it.', p_code);
    end if;
    update public.locations
       set description = coalesce(p_description, description),
           city_name = coalesce(p_city, city_name),
           state_province = coalesce(p_state, state_province),
           is_active = coalesce(p_active, is_active),
           updated_at = now()
     where id = v_id;
  end if;
  return jsonb_build_object('id', v_id, 'location_code', p_code, 'created', v_created);
end $$;
comment on function public.trz_upsert_domestic_airport(uuid, text, text, text, text, boolean) is
  'AT-WEBQ-013 · the one door the admin screen writes an airport through. public.locations itself is globally writable by any authenticated user (a platform fact, not this module''s); this demands reference_data.manage and refuses to touch anything that is not an Indian airport row.';
revoke all on function public.trz_upsert_domestic_airport(uuid, text, text, text, text, boolean) from public;
grant execute on function public.trz_upsert_domestic_airport(uuid, text, text, text, text, boolean) to authenticated, service_role;

-- Charge codes are per account and their table already carries the four-policy template plus the
-- write gate migration 064 added, so this is INVOKER, not definer: the policy is the authority and
-- this function is only the shape. A caller without reference_data.manage gets a policy violation
-- from Postgres, which the route turns into a 403.
create or replace function public.trz_upsert_charge_code(
  p_account uuid, p_code text, p_display text, p_sac text, p_gst numeric,
  p_disbursement boolean default false, p_active boolean default true, p_sort int default 0)
returns public.charge_tax_attributes
language sql
security invoker
set search_path = ''
as $$
  insert into public.charge_tax_attributes
    (account_id, charge_code, display_name, sac_code, gst_rate_pct, is_disbursement, is_active, sort_order)
  values (p_account, upper(p_code), p_display, p_sac, p_gst, coalesce(p_disbursement,false), coalesce(p_active,true), coalesce(p_sort,0))
  on conflict (account_id, charge_code) do update
     set display_name = excluded.display_name, sac_code = excluded.sac_code,
         gst_rate_pct = excluded.gst_rate_pct, is_disbursement = excluded.is_disbursement,
         is_active = excluded.is_active, sort_order = excluded.sort_order, last_modified = now()
  returning *;
$$;
comment on function public.trz_upsert_charge_code(uuid, text, text, text, numeric, boolean, boolean, int) is
  'AT-PLTX-005 · a domestic charge code with its SAC and GST treatment. SECURITY INVOKER on purpose: migration 064''s write policy is the authority, so this cannot be used to get around it.';
grant execute on function public.trz_upsert_charge_code(uuid, text, text, text, numeric, boolean, boolean, int) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · NOTIFICATION SETTINGS · AT-SVC-010
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- docs/15 leaves customer-editable versus ops-managed OPEN, and DEC-23 records it as the last thing
-- the portal lane could not settle. This module settles it as OPS-MANAGED, and makes the reversal
-- one row rather than a rewrite.
--
-- WHY OPS-MANAGED. The client's brief describes the same configuration twice: §16.5 under Customer
-- Portal ("Configurable per customer") and §18.2 under the Notification Engine ("Per-customer
-- notification config"). It never says who holds the pen. Three facts decide it:
--   1. The recipients are rows in public.customer_contacts, an LSP-OWNED table. A customer editing
--      its own notification config would have to reach LSP-owned contact rows, which is the first
--      customer WRITE this system would ever have into LSP data.
--   2. ADR-013 / DEC-23: on the portal surface `authenticated` holds SELECT and NO write grant at
--      all, deliberately. Making this the exception would make that sentence untrue.
--   3. The destination agent (DEC-21) is a recipient the CUSTOMER must not be able to remove: it is
--      how the consignment is met at the other end, and it is Broekman's obligation, not theirs.
--
-- HOW TO REVERSE IT. Set tenant_config key `notifications.settings_owner` to 'customer_editable'
-- for that account. public.trz_set_notification_config below reads the key on every call and, when
-- it says customer_editable, ALSO accepts a customer principal acting on its own relationship —
-- the branch is written and tested, not a TODO. No migration, no deploy, no code change; the portal
-- screen that would use it is the only thing still missing, and it is P5, not this lane.
insert into public.tenant_config (account_id, key, value)
select a.id, 'notifications.settings_owner', '"ops_managed"'::jsonb
  from public.accounts a where a.is_personal_account = false
on conflict (account_id, key) do nothing;

create or replace function public.trz_notification_settings_owner(p_account uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value #>> '{}' from public.tenant_config
                    where account_id = p_account and key = 'notifications.settings_owner'),
                  'ops_managed');
$$;
comment on function public.trz_notification_settings_owner(uuid) is
  'AT-SVC-010 · who holds the pen on a customer''s notification settings: ops_managed (the decision) or customer_editable (the reversal). One tenant_config row, read on every write.';
grant execute on function public.trz_notification_settings_owner(uuid) to authenticated, service_role;

-- The screen's read: every event type the catalogue defines, crossed with the channels, showing the
-- config row where one exists and a blank where it does not — so an operator sees what is NOT
-- configured, which is the half a list of existing rows hides.
--
-- SUPERSEDED BY MIGRATION 066, which replaces this function body. It is left here rather than
-- deleted because it is what 066's header is about: this version hard-coded the client brief §18.1
-- milestone names, the seeded configuration uses the build's canonical names, and the difference
-- meant the screen showed six events that cannot occur and hid six that were configured. 066 makes
-- the catalogue a table and unions it with whatever is actually configured.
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
                   'event_type', e.event_type, 'channel', ch.channel,
                   'id', nc.id,
                   'enabled', coalesce(nc.enabled, false),
                   'configured', nc.id is not null,
                   'contact_ids', coalesce(nc.contact_ids, '{}'::uuid[]))
                 order by e.sort_order, ch.channel)
            from (select unnest(array[
                    'BOOKING_CONFIRMED','PICKUP_COMPLETED','IN_TRANSIT_AIRPORT','PRE_ALERT_GENERATED',
                    'FLIGHT_DEPARTED','FLIGHT_ARRIVED','DELIVERY_COMPLETED','INVOICE_ISSUED',
                    'PO_BALANCE_LOW','PO_EXHAUSTED']) as event_type,
                         generate_series(1,10) as sort_order) e
           cross join (select unnest(enum_range(null::public.notification_channel)) as channel) ch
            left join public.notification_configs nc
              on nc.account_id = p_account and nc.customer_id = cr.id
             and nc.event_type = e.event_type and nc.channel = ch.channel
           where e.sort_order = array_position(array[
                    'BOOKING_CONFIRMED','PICKUP_COMPLETED','IN_TRANSIT_AIRPORT','PRE_ALERT_GENERATED',
                    'FLIGHT_DEPARTED','FLIGHT_ARRIVED','DELIVERY_COMPLETED','INVOICE_ISSUED',
                    'PO_BALANCE_LOW','PO_EXHAUSTED'], e.event_type)), '[]'::jsonb)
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
  'AT-SVC-010 · every event type x channel per customer, configured or not, plus the contacts and the channel the client asked for that Phase 1A excludes.';
revoke all on function public.trz_notification_settings(uuid, uuid) from public;
grant execute on function public.trz_notification_settings(uuid, uuid) to authenticated, service_role;

-- The screen's write. SECURITY DEFINER because the customer_editable branch must be able to act for
-- a caller who holds NO membership on the LSP account at all; the branch it takes is decided by the
-- tenant_config key, and the ops branch re-asks trz_has_any rather than assuming.
create or replace function public.trz_set_notification_config(
  p_account uuid, p_customer uuid, p_event text, p_channel public.notification_channel,
  p_enabled boolean, p_contact_ids uuid[] default null)
returns public.notification_configs
language plpgsql
security definer
set search_path = ''
as $$
declare v_owner text; v_ok boolean := false; v_row public.notification_configs;
begin
  v_owner := public.trz_notification_settings_owner(p_account);

  -- ops-managed (the decision): the caller must hold notifications.manage on the LSP account.
  if public.trz_has_any(p_account, array['notifications.manage']) then
    v_ok := true;

  -- customer_editable (the reversal): the caller must hold a role on the CUSTOMER's own account,
  -- for this exact relationship. Same shape as the relationship check in migration 035.
  elsif v_owner = 'customer_editable' then
    v_ok := exists (select 1 from public.customer_relationships cr
                     where cr.id = p_customer and cr.lsp_account_id = p_account
                       and public.has_role_on_account(cr.customer_account_id));
  end if;

  if not v_ok then
    raise exception using errcode = '42501',
      message = case when v_owner = 'ops_managed'
        then 'Notification settings for this account are ops-managed: you need notifications.manage to change them. (tenant_config key notifications.settings_owner)'
        else 'You are not the customer this configuration belongs to.' end;
  end if;

  if not exists (select 1 from public.customer_relationships cr where cr.id = p_customer and cr.lsp_account_id = p_account) then
    raise exception using errcode = 'P0002', message = 'That customer is not on this account.';
  end if;

  -- A contact that belongs to another customer is a mis-route, not a preference.
  if p_contact_ids is not null and exists (
       select 1 from unnest(p_contact_ids) cid
        where not exists (select 1 from public.customer_contacts cc
                           where cc.id = cid and cc.account_id = p_account and cc.customer_id = p_customer)) then
    raise exception using errcode = '23514',
      message = 'One of those contacts does not belong to this customer on this account.';
  end if;

  insert into public.notification_configs (account_id, customer_id, event_type, channel, enabled, contact_ids)
  values (p_account, p_customer, p_event, p_channel, coalesce(p_enabled, true), coalesce(p_contact_ids, '{}'::uuid[]))
  on conflict (account_id, customer_id, event_type, channel) do update
     set enabled = excluded.enabled,
         contact_ids = case when p_contact_ids is null then public.notification_configs.contact_ids else excluded.contact_ids end,
         last_modified = now()
  returning * into v_row;
  return v_row;
end $$;
comment on function public.trz_set_notification_config(uuid, uuid, text, public.notification_channel, boolean, uuid[]) is
  'AT-SVC-010 · toggle one event x channel for one customer. Honours tenant_config notifications.settings_owner: ops_managed demands notifications.manage; customer_editable also accepts the customer acting on its own relationship. Reversing the decision is that one row.';
revoke all on function public.trz_set_notification_config(uuid, uuid, text, public.notification_channel, boolean, uuid[]) from public;
grant execute on function public.trz_set_notification_config(uuid, uuid, text, public.notification_channel, boolean, uuid[]) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · THE VENDOR NETWORK · AT-COM-006
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The list already exists at GET /com/vendors. What AT-COM-006 asks for and nothing serves is the
-- DETAIL: one vendor with its rates and, on each rate, the validity window. This view is buy-side,
-- so it is reachable only through migration 064's cost-visibility policy, and it is security_invoker
-- so that policy is the one that decides.
create or replace view public.trz_vendor_detail
with (security_invoker = true) as
  select v.id                as vendor_id,
         v.account_id,
         v.vendor_code, v.vendor_name, v.category, v.contact_email, v.contact_phone,
         v.gstin, v.is_active, v.notes,
         r.id                as rate_id,
         r.cost_code, r.mode, r.rate_basis, r.rate_paise, r.percent_bp, r.percent_of_cost_code,
         r.minimum_charge_paise, r.currency,
         r.effective_from, r.effective_to, r.is_active as rate_is_active, r.contract_reference,
         lo.location_code    as origin_code,
         ld.location_code    as destination_code,
         -- The window, evaluated. A screen that shows two dates makes the reader do the arithmetic;
         -- an expired rate that still looks active is how a shipment gets costed at last year's price.
         case
           when not r.is_active                                   then 'inactive'
           when r.effective_from > current_date                   then 'future'
           when r.effective_to is not null and r.effective_to < current_date then 'expired'
           else 'current'
         end as window_state,
         (select count(*)::int from public.domestic_rate_weight_brackets b where b.vendor_rate_id = r.id) as bracket_count
    from public.partner_vendors v
    left join public.vendor_rates r on r.vendor_id = v.id
    left join public.locations lo on lo.id = r.origin_location_id
    left join public.locations ld on ld.id = r.destination_location_id;
comment on view public.trz_vendor_detail is
  'AT-COM-006 · one row per vendor rate, with the validity window already evaluated (current / future / expired / inactive). BUY SIDE: reachable only through the cost-visibility policy in migration 064.';
grant select on public.trz_vendor_detail to authenticated, service_role;

-- Editing a validity window. INVOKER, so migration 064's vendor_rates write policy decides.
create or replace function public.trz_set_vendor_rate_window(
  p_account uuid, p_rate_id uuid, p_from date, p_to date, p_active boolean default null)
returns public.vendor_rates
language sql
security invoker
set search_path = ''
as $$
  update public.vendor_rates
     set effective_from = coalesce(p_from, effective_from),
         effective_to   = p_to,
         is_active      = coalesce(p_active, is_active),
         last_modified  = now()
   where id = p_rate_id and account_id = p_account
  returning *;
$$;
comment on function public.trz_set_vendor_rate_window(uuid, uuid, date, date, boolean) is
  'AT-COM-006 · move a buy rate''s validity window. p_to is passed through as given, including NULL, because "open ended" is a real answer and coalesce would make it unsettable.';
grant execute on function public.trz_set_vendor_rate_window(uuid, uuid, date, date, boolean) to authenticated, service_role;
