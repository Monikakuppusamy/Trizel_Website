-- DEMO SEED · SVC lane (notifications) · idempotent · included from seed-demo.sql via \ir.
-- Adds to the two demo tenants: an operations persona (runs the outbox processor, reads the DSR),
-- customer contacts (ops, finance, and the Mumbai-lane destination agent), the per-customer
-- notification configuration of docs/01 §19, the tenant finance contact for PO alerts, and this
-- lane's own fixtures: the delivery LR 000956, the picked_up LR 000958 (AT-DECA-007), and the
-- Delhi master AI-717 with its LR 000957, all from the 000956-000959 block it claims.
-- Every address is @svaan.local (non-routable); no adapter in this build sends anything anyway.
do $$
declare
  v_team uuid; v_other uuid; v_bom uuid; v_ops uuid; v_other_ops uuid; v_c2_acct uuid;
  r record; c_ops uuid; c_fin uuid; c_agent uuid; c_agent_blr uuid; v_blr uuid;
  v_maa uuid; v_del uuid; v_ms2 uuid; v_msdel uuid; v_cust1 uuid; v_carrier uuid;
begin
  v_team  := (select id from public.accounts where slug='broekman-demo');
  v_other := (select id from public.accounts where slug='other-lsp-demo');
  v_bom   := (select id from public.locations where location_code='BOM');
  v_maa   := (select id from public.locations where location_code='MAA');
  v_del   := (select id from public.locations where location_code='DEL');
  v_blr   := (select id from public.locations where location_code='BLR');
  v_ms2   := (select id from public.master_shipments where account_id=v_team and flight_number='6E-332');
  v_carrier := (select id from public.carriers where carrier_code='AI');   -- AI-717; seed-demo.sql adds the row
  if v_team is null or v_other is null then raise exception 'seed-demo.sql must run first (tenants missing)'; end if;

  -- operations personas (DEMO credentials ops/control · other_ops/control)
  v_ops := coalesce((select id from auth.users where email='ops@svaan.local'), tests.create_supabase_user('ops','ops@svaan.local'));
  v_other_ops := coalesce((select id from auth.users where email='other.ops@svaan.local'), tests.create_supabase_user('other_ops','other.ops@svaan.local'));
  insert into public.accounts_memberships (user_id, account_id, account_role) values (v_ops, v_team, 'member'), (v_other_ops, v_other, 'member') on conflict do nothing;
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash, phone) values
    (v_team,  v_ops,       'operations', 'Ops Desk',       'ops',       encode(digest('control','sha256'),'hex'), '+919840012348'),
    (v_other, v_other_ops, 'operations', 'Other Ops Desk', 'other_ops', encode(digest('control','sha256'),'hex'), '+919000000002')
  on conflict (demo_username) do nothing;

  -- REPAIR of a pre-existing seed-demo.sql defect (found by the SVC lane, 22 Aug): DEMO-C2 never
  -- existed. customer_relationships is UNIQUE(lsp_account_id, customer_account_id) and BOTH demo
  -- customers were inserted with customer_account_id = the tenant itself, so the second insert hit
  -- ON CONFLICT DO NOTHING and vanished; four LRs were left with billing_customer_id NULL.
  -- Southern Textiles gets its own customer account here and the orphaned LRs are re-pointed.
  -- The root fix belongs in seed-demo.sql itself; kept here so this file stays the only SVC hunk.
  if not exists (select 1 from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C2') then
    v_c2_acct := coalesce((select id from auth.users where email='customer.southern@svaan.local'),
                          tests.create_supabase_user('southern_cust','customer.southern@svaan.local'));
    insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
    values (v_team, v_c2_acct, 'Southern Textiles', 'DEMO-C2');
  end if;
  update public.house_records hr
     set billing_customer_id = (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C2')
   where hr.account_id = v_team and hr.billing_customer_id is null
     and hr.lr_number in ('BLIS/MAA/26/001002','BLIS/MAA/26/001003','BLIS/MAA/26/000998','BLIS/MAA/26/000985');

  -- contacts + configs for each demo customer (DEMO-C1 Adyar Gearworks, DEMO-C2 Southern Textiles)
  for r in select id, customer_code from public.customer_relationships where lsp_account_id=v_team and customer_code in ('DEMO-C1','DEMO-C2') loop
    insert into public.customer_contacts (account_id, customer_id, kind, name, email, phone, is_default)
    select v_team, r.id, 'ops', case r.customer_code when 'DEMO-C1' then 'Anand Krishnan' else 'Karthik Raman' end,
           case r.customer_code when 'DEMO-C1' then 'ops.adyar@svaan.local' else 'ops.southern@svaan.local' end, '+919800000010', true
    where not exists (select 1 from public.customer_contacts where customer_id=r.id and kind='ops');
    insert into public.customer_contacts (account_id, customer_id, kind, name, email, is_default)
    select v_team, r.id, 'finance', case r.customer_code when 'DEMO-C1' then 'Accounts Payable · Adyar Gearworks' else 'Finance · Southern Textiles' end,
           case r.customer_code when 'DEMO-C1' then 'ap.adyar@svaan.local' else 'finance.southern@svaan.local' end, true
    where not exists (select 1 from public.customer_contacts where customer_id=r.id and kind='finance');
    -- the Mumbai-lane destination agent (proposal row 9 recipient); the same agent serves both customers,
    -- so one pre-alert per MAWB reaches them once (dispatch dedupe on recipient). AI-101 goes to DEL:
    -- no agent is configured there, so a DEL pre-alert goes to the customer only (visible in the demo).
    insert into public.customer_contacts (account_id, customer_id, kind, name, email, location_id)
    select v_team, r.id, 'destination_agent', 'Bombay Cargo Agents · BOM', 'prealert.bom@svaan.local', v_bom
    where not exists (select 1 from public.customer_contacts where customer_id=r.id and kind='destination_agent');
    -- and the Bengaluru-lane agent, so a MAA-BLR pre-alert (AI-505, the walkthrough's flight) goes to
    -- the customer AND the agent meeting it, as the run sheet says. Lane routing keeps it off every
    -- other destination (outboxProcessor: an agent whose location is not the master's destination is
    -- skipped), so the BOM and DEL cases below are unchanged. Pre-alerts only, not TRUCK_DEPARTED.
    insert into public.customer_contacts (account_id, customer_id, kind, name, email, location_id)
    select v_team, r.id, 'destination_agent', 'Garden City Cargo Agents · BLR', 'prealert.blr@svaan.local', v_blr
    where not exists (select 1 from public.customer_contacts where customer_id=r.id and kind='destination_agent' and location_id=v_blr);

    c_ops   := (select id from public.customer_contacts where customer_id=r.id and kind='ops' and is_default);
    c_fin   := (select id from public.customer_contacts where customer_id=r.id and kind='finance' and is_default);
    c_agent := (select id from public.customer_contacts where customer_id=r.id and kind='destination_agent' and location_id=v_bom limit 1);
    c_agent_blr := (select id from public.customer_contacts where customer_id=r.id and kind='destination_agent' and location_id=v_blr limit 1);

    -- docs/01 §19 · per customer: event, channel, contacts
    insert into public.notification_configs (account_id, customer_id, event_type, channel, contact_ids) values
      (v_team, r.id, 'PRE_ALERT_GENERATED',         'email',  array[c_ops, c_agent, c_agent_blr]),
      (v_team, r.id, 'LR_ASSIGNED',                 'email',  array[c_ops]),
      (v_team, r.id, 'LR_ASSIGNED',                 'in_app', array[c_ops]),
      (v_team, r.id, 'VEHICLE_NUMBER_NOTIFICATION', 'email',  array[c_ops]),
      (v_team, r.id, 'PICKUP_COMPLETED',            'email',  array[c_ops]),
      (v_team, r.id, 'PICKUP_COMPLETED',            'in_app', array[c_ops]),
      (v_team, r.id, 'DELIVERY_COMPLETED',          'email',  array[c_ops]),
      (v_team, r.id, 'DELIVERY_COMPLETED',          'in_app', array[c_ops]),
      (v_team, r.id, 'POD_CAPTURED',                'in_app', array[c_ops]),
      (v_team, r.id, 'POD_RECEIVED',                'email',  array[c_ops]),
      (v_team, r.id, 'TRUCK_DEPARTED',               'in_app', array[c_ops, c_agent]),
      (v_team, r.id, 'INVOICE_ISSUED',              'email',  array[c_fin]),
      (v_team, r.id, 'SPEND_THRESHOLD_REACHED',     'email',  array[c_fin]),
      (v_team, r.id, 'SPEND_EXHAUSTED',             'email',  array[c_fin])
    on conflict (account_id, customer_id, event_type, channel) do nothing;
  end loop;

  -- This lane's OWN delivery fixture, from the 000956-000959 block it claims in seed-demo.sql's
  -- registry. svcNotifications.integration.test.ts runs ConfirmDelivery on it to produce a
  -- DELIVERY_COMPLETED milestone, so the LR it picks must be one no other suite asserts about.
  -- Until 23 Aug the suite took "the lowest-numbered out_for_delivery LR" instead, which resolved
  -- to 000953 - a PORTAL row - and delivered it; the portal suite asserts that very LR still reads
  -- "Out for delivery" on its journey screen, and failed whenever SVC ran first. Nothing collided
  -- at seed time, so only the clean-room's suite ORDER was holding it up. Pinned to a number of its
  -- own now, with the properties the suite actually needs, stated so they are not lost:
  --   · out_for_delivery, so ConfirmDelivery is a legal transition
  --   · billed to DEMO-C1, which has enabled DELIVERY_COMPLETED configs (email + in_app)
  --   · on 6E-332, which carries a MAWB, so the cross-lane pre-alert invariant at the foot of
  --     seed-demo.sql gives it a PRE_ALERT_GENERATED event and the /svc/dispatches?lr= case finds
  --     a pre_alert row alongside its milestone one
  --   · airport_weight left null, so it raises no weight-variance exception on the ops board and
  --     the board cases' counts do not move
  v_cust1 := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C1');
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity, lr_date)
  select v_team, 'BLIS/MAA/26/000956', v_ms2, v_cust1, 'Harbour Chemicals', 'Manali, Chennai', '600068',
      'Konkan Diagnostics', 'Vashi, Navi Mumbai', '400703', 'air_d2d', 'to_pay', 'out_for_delivery',
      'Tamil Nadu', 'Maharashtra', v_maa, v_bom, 6, 104, 104, 106, 106, 'Laboratory reagents', current_date - 1
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000956');

  -- 000958 · this lane's OWN picked_up fixture (same 000956-000959 block), for AT-DECA-007's
  -- svcNotifications case: DepartForAirport only accepts a picked_up LR (ops.ts), so the milestone
  -- test needs a fixture at that exact status rather than reusing 000956/000957's later ones. On
  -- 6E-332, same master as 000956, so the rendered TRUCK_DEPARTED notification carries a flight
  -- number too (docs/01 §19 acceptance: "renders with the LR and the flight on it").
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity, lr_date)
  select v_team, 'BLIS/MAA/26/000958', v_ms2, v_cust1, 'Harbour Chemicals', 'Manali, Chennai', '600068',
      'Konkan Diagnostics', 'Vashi, Navi Mumbai', '400703', 'air_d2d', 'to_pay', 'picked_up',
      'Tamil Nadu', 'Maharashtra', v_maa, v_bom, 3, 58, 58, 60, 60, 'Laboratory reagents', current_date
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000958');

  -- A DELHI master carrying a MAWB, and one LR on it, both this lane's own. The routing case
  -- ("the Mumbai destination agent is not sent the Delhi master's pre-alert") needs a MAWB'd master
  -- flying somewhere no destination_agent contact is configured - the agent above is BOM-only - and
  -- every OTHER seeded master with a MAWB flies to BOM. So the suite used AI-101, the base/mobile
  -- master, which is seeded WITHOUT a MAWB: the only thing that gives it one is the mobile suite's
  -- AssignMAWB case. Run svc before that suite and the pre-alert does not exist yet:
  --   × routes by lane · the Delhi master was dispatched too: expected 0 to be greater than 0
  -- Same family as a fixture collision, mirrored - reading state another suite produces rather than
  -- writing state another suite reads. svc cannot simply assign AI-101 a MAWB itself either: the
  -- mobile suite asserts that its OWN assignment is the first one and that a second, different
  -- number is refused. So the lane brings its own Delhi flight, flown last week, MAWB already on it,
  -- and the MAWB is assigned below, once 000957 exists.
  --
  -- 23 Aug (TRZ-MAS, AT-OPS-011): this insert used to carry mawb_number, and the sentence here used
  -- to end "and the cross-lane pre-alert invariant at the foot of seed-demo.sql supplies the event".
  -- Migration 090 refuses a master created with a MAWB, and the invariant block is no longer where
  -- the event comes from: public.trz_seed_assign_mawb below writes it, the same way the ops desk
  -- would. The reasoning above is unchanged - this lane still brings its own Delhi flight rather
  -- than assigning one the mobile suite asserts about.
  if not exists (select 1 from public.master_shipments where account_id=v_team and flight_number='AI-717') then
    insert into public.master_shipments (account_id, carrier_id, flight_number, origin_location_id, destination_location_id,
        mode, etd, atd, eta, ata)
    values (v_team, v_carrier, 'AI-717', v_maa, v_del, 'air_d2d', now() - interval '6 days', now() - interval '6 days' + interval '15 minutes',
            now() - interval '6 days' + interval '2 hours 45 minutes', now() - interval '6 days' + interval '2 hours 40 minutes');
  end if;
  v_msdel := (select id from public.master_shipments where account_id=v_team and flight_number='AI-717');

  -- 000957 · the one LR on it, so the master has a pre-alert to route. pod_received with the POD in
  -- hand, so it raises no board exception; airline weight equals the CFS weight for the same reason.
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airport_weight, airline_confirmed_weight,
      chargeable_weight, commodity, delivered_at, recipient_name, pod_received_at, lr_date)
  select v_team, 'BLIS/MAA/26/000957', v_msdel, v_cust1, 'Adyar Gearworks Pvt Ltd', 'Plot 14, Ambattur Industrial Estate, Chennai', '600058',
      'Okhla Instrument Works', 'Okhla Phase II, New Delhi', '110020', 'air_d2d', 'prepaid', 'pod_received',
      'Tamil Nadu', 'Delhi', v_maa, v_del, 4, 72, 72, 74, 74, 74, 'Automotive components',
      now() - interval '5 days', 'N Sharma', now() - interval '4 days', current_date - 6
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000957');

  -- ops's LR_CREATED loop already ran (seed-demo-ops.sql is included before this file), so these LRs
  -- need their own creation events or their timelines read empty on the detail screen. Same shape.
  insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload)
  select v_team, 'lr', h.id, 'LR_CREATED', 'system', jsonb_build_object('lr_number', h.lr_number, 'seed', true)
  from public.house_records h
  where h.account_id = v_team and h.lr_number in ('BLIS/MAA/26/000956','BLIS/MAA/26/000957','BLIS/MAA/26/000958')
    and not exists (select 1 from public.domain_events e where e.entity_id = h.id and e.event_type = 'LR_CREATED');

  -- ── AI-717's MAWB, through the command (TRZ-MAS, AT-OPS-011) ───────────────────────────────
  -- After 000957 exists, so the pre-alert this generates names the LR the lane's suite reads it for.
  perform public.trz_seed_assign_mawb(v_team, v_msdel, '098-30011122', null, now() - interval '6 days 3 hours');

  -- PO threshold alerts go to Broekman's own finance desk AND the customer's finance contact (proposal row 6)
  insert into public.tenant_config (account_id, key, value)
  values (v_team, 'notifications.tenant_finance_contact', '{"name":"Broekman Finance Desk (demo)","email":"finance.desk@svaan.local"}'::jsonb)
  on conflict (account_id, key) do nothing;

  raise notice 'DEMO SEED SVC: contacts=% configs=%',
    (select count(*) from public.customer_contacts where account_id=v_team),
    (select count(*) from public.notification_configs where account_id=v_team);
end $$;
