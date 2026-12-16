-- DEMO SEED · TRZ-PORTAL · the customer side of the demo tenant
--
-- Included from scripts/seed-demo.sql by ONE `\ir` line, after the base tenant exists.
-- Idempotent; run as superuser against a clean-room database.
--
-- ── WHAT THIS FILE CLAIMS (nerv/SESSIONS.md rule 10, and the registries in seed-demo.sql) ────────
--   LR numbers   BLIS/MAA/26/000950 … 000955   CREATED here, from the free block 000950-000969.
--                Registry updated in seed-demo.sql in this same commit; next free is 000956.
--   Phones       NONE. Portal sign-in is a WEB session (DEC-19: web users keep email + MFA on
--                landing), so this lane takes no number from the phone registry and cannot collide
--                with one. The demo API signs these two in by username + secret.
--   demo_username  'coastal', 'kaveri'.  (Taken so far: ravi, anita, suresh, maya, ops, priya,
--                meena, other_ops. field_personas has a GLOBAL unique on this column, so it is a
--                shared namespace exactly like the phone one.)
--   Masters      NONE created. The portal LRs ride the masters the base seed already created, so
--                this file cannot change how many pre-alert documents exist or who receives them.
--   Customers    DEMO-C3, DEMO-C4. Each has an account OF ITS OWN, which DEMO-C1 does not: the base
--                seed gave DEMO-C1 customer_account_id = the LSP's own account. That row is inert
--                for the portal by construction (migration 033 §2.1) and is left exactly as it is.
--
-- ── WHY TWO CUSTOMERS ────────────────────────────────────────────────────────────────────────────
-- One is not enough to prove anything. DEMO-C4 exists so every isolation assertion has a real other
-- customer of the SAME carrier to be denied: cross-TENANT denial was already proven in wave 1, and
-- it is the easy half. Cross-CUSTOMER-within-one-tenant is the half the portal introduces.

do $$
declare
  v_team uuid; v_c3_user uuid; v_c4_user uuid; v_c3 uuid; v_c4 uuid; v_c3_acct uuid; v_c4_acct uuid;
  v_maa uuid; v_del uuid; v_bom uuid; v_ms_mawb uuid;
  v_lr950 uuid; v_lr951 uuid; v_lr952 uuid; v_lr953 uuid; v_lr954 uuid; v_lr955 uuid;
  v_book_open uuid; v_book_done uuid;
  r record; c_ops uuid; c_fin uuid; c_agent uuid;
  -- a 1x1 JPEG. Real bytes, so "the customer downloads the POD" is a download and not a claim.
  v_jpeg bytea := decode(
    '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a'
    'HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA'
    'AAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
begin
  v_team := (select id from public.accounts where slug='broekman-demo');
  v_maa  := (select id from public.locations where location_code='MAA');
  v_del  := (select id from public.locations where location_code='DEL');
  v_bom  := (select id from public.locations where location_code='BOM');
  -- the master the base seed already gave a MAWB (6E-332). Referenced, never re-created.
  v_ms_mawb := (select id from public.master_shipments where account_id=v_team and flight_number='6E-332');

  /* ── the two customer principals ──────────────────────────────────────────
     A customer principal is the CUSTOMER side of a customer_relationships row (migration 033).
     Each customer gets a TEAM account of its own, which is the production shape and not a
     convenience: the platform's own customer_relationships_select_policy resolves through
     has_role_on_account(), and that is FALSE for a personal account. A customer onboarded as a
     personal account cannot read the row that says it is a customer, so it cannot resolve a
     carrier, so it cannot submit a booking request. Found by running the portal against the real
     policies; written up as ADR-012 §2.2. */
  v_c3_user := coalesce((select id from auth.users where email='portal.coastal@svaan.local'),
                        tests.create_supabase_user('portal_coastal','portal.coastal@svaan.local'));
  v_c4_user := coalesce((select id from auth.users where email='portal.kaveri@svaan.local'),
                        tests.create_supabase_user('portal_kaveri','portal.kaveri@svaan.local'));
  if not exists (select 1 from public.accounts where slug='coastal-polymers') then
    perform public.create_team_account('Coastal Polymers'::text, v_c3_user);
  end if;
  if not exists (select 1 from public.accounts where slug='kaveri-instruments') then
    perform public.create_team_account('Kaveri Instruments'::text, v_c4_user);
  end if;
  v_c3_acct := (select id from public.accounts where slug='coastal-polymers');
  v_c4_acct := (select id from public.accounts where slug='kaveri-instruments');
  insert into public.accounts_memberships (user_id, account_id, account_role)
  values (v_c3_user, v_c3_acct, 'owner'), (v_c4_user, v_c4_acct, 'owner')
  on conflict do nothing;

  -- Guard on the RELATIONSHIP, not on the user: guarding on the wrong thing is how wave 1 lost a
  -- role to `on conflict do nothing` four times (nerv/SESSIONS.md rule 10).
  if not exists (select 1 from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C3') then
    insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code, primary_contact_name, primary_contact_email)
    values (v_team, v_c3_acct, 'Coastal Polymers Pvt Ltd', 'DEMO-C3', 'Latha Narayanan', 'latha@coastalpolymers.example');
  end if;
  if not exists (select 1 from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C4') then
    insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code, primary_contact_name, primary_contact_email)
    values (v_team, v_c4_acct, 'Kaveri Instruments Pvt Ltd', 'DEMO-C4', 'Arun Prasad', 'arun@kaveriinstruments.example');
  end if;
  v_c3 := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C3');
  v_c4 := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C4');

  -- DEMO sign-in only. persona 'customer' exists so /auth/login can issue a session whose
  -- account_id is the CUSTOMER'S account; the authorisation that matters comes from which account
  -- that is, never from the persona string.
  -- NOT `on conflict do nothing`: demo_username is a global namespace, and a collision must be an
  -- error rather than a silently missing login (nerv/SESSIONS.md rule 10, four times over).
  if exists (select 1 from public.field_personas where demo_username in ('coastal','kaveri') and user_id not in (v_c3_user, v_c4_user)) then
    raise exception 'demo_username coastal/kaveri is already held by another seed file. Claim a free one in the registry in seed-demo.sql.';
  end if;
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash)
  select v_c3_acct, v_c3_user, 'customer', 'Latha Narayanan · Coastal Polymers', 'coastal', encode(digest('portal','sha256'),'hex')
  where not exists (select 1 from public.field_personas where demo_username='coastal');
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash)
  select v_c4_acct, v_c4_user, 'customer', 'Arun Prasad · Kaveri Instruments', 'kaveri', encode(digest('portal','sha256'),'hex')
  where not exists (select 1 from public.field_personas where demo_username='kaveri');

  /* ── booking requests ─────────────────────────────────────────────────────
     One still with the team, one already accepted and converted into 000950. Both carry
     source='portal' so the ops inbox shows where they came from. */
  if not exists (select 1 from public.bookings where account_id=v_team and customer_id=v_c3 and notes='Portal request · monthly resin despatch') then
    insert into public.bookings (account_id, customer_id, source, status, mode, payment_mode, origin_location_id, destination_location_id,
        origin_state, destination_state, consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
        pieces, declared_weight_kg, commodity, pickup_date, po_number, notes)
    values (v_team, v_c3, 'portal', 'requested', 'air_a2a', 'prepaid', v_maa, v_del, 'Tamil Nadu', 'Delhi',
        'Coastal Polymers Pvt Ltd', 'Sipcot Phase II, Hosur', '635109', 'Northern Moulding Works', 'Sector 63, Noida', '201301',
        9, 265, 'Polymer granules', current_date + 1, 'PO/CP/2026/0441', 'Portal request · monthly resin despatch');
  end if;
  v_book_open := (select id from public.bookings where account_id=v_team and customer_id=v_c3 and notes='Portal request · monthly resin despatch');

  if not exists (select 1 from public.bookings where account_id=v_team and customer_id=v_c3 and notes='Portal request · converted to BLIS/MAA/26/000950') then
    insert into public.bookings (account_id, customer_id, source, status, mode, payment_mode, origin_location_id, destination_location_id,
        origin_state, destination_state, consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
        pieces, declared_weight_kg, commodity, pickup_date, po_number, notes, requested_at, converted_at)
    values (v_team, v_c3, 'portal', 'converted', 'air_a2a', 'prepaid', v_maa, v_del, 'Tamil Nadu', 'Delhi',
        'Coastal Polymers Pvt Ltd', 'Sipcot Phase II, Hosur', '635109', 'Northern Moulding Works', 'Sector 63, Noida', '201301',
        4, 118, 'Polymer granules', current_date, 'PO/CP/2026/0441', 'Portal request · converted to BLIS/MAA/26/000950',
        now() - interval '30 hours', now() - interval '28 hours');
  end if;
  v_book_done := (select id from public.bookings where account_id=v_team and customer_id=v_c3 and notes='Portal request · converted to BLIS/MAA/26/000950');

  -- the customer's own references on the open request (P1: invoice numbers, E-Way Bills, part
  -- numbers and quantities). Same shape as lr_customer_refs so CreateDraftLR copies them 1:1.
  insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
  select v_team, v_book_open, 'CP/INV/26-27/0912', '441122334455', array['CP-RES-4410','CP-RES-4412'], array[6,3]
  where not exists (select 1 from public.booking_customer_refs where booking_id=v_book_open);

  /* ── the LRs · 000950-000955, created ONLY here ───────────────────────────
     000950-000954 belong to DEMO-C3 and spread across the lifecycle so the journey screen has a
     done / now / next of every shape. 000955 belongs to DEMO-C4 and exists to be denied. */
  insert into public.house_records (account_id, lr_number, booking_id, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, commodity, lr_date, pickup_date)
  select v_team, 'BLIS/MAA/26/000950', v_book_done, null, v_c3,
      'Coastal Polymers Pvt Ltd', 'Sipcot Phase II, Hosur', '635109', 'Northern Moulding Works', 'Sector 63, Noida', '201301',
      'air_a2a', 'prepaid', 'draft', 'Tamil Nadu', 'Delhi', v_maa, v_del, 4, 118, 'Polymer granules', current_date, current_date
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000950');

  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, commodity, lr_date, pickup_date)
  select v_team, 'BLIS/MAA/26/000951', null, v_c3,
      'Coastal Polymers Pvt Ltd', 'Sipcot Phase II, Hosur', '635109', 'Northern Moulding Works', 'Sector 63, Noida', '201301',
      'air_a2a', 'prepaid', 'assigned', 'Tamil Nadu', 'Delhi', v_maa, v_del, 7, 203, 'Polymer granules', current_date, current_date
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000951');

  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airport_weight, chargeable_weight, commodity, lr_date, pickup_date, picked_up_at)
  select v_team, 'BLIS/MAA/26/000952', v_ms_mawb, v_c3,
      'Coastal Polymers Pvt Ltd', 'Sipcot Phase II, Hosur', '635109', 'Western Moulding Co', 'Bhiwandi, Thane', '421302',
      'air_a2a', 'prepaid', 'at_airport', 'Tamil Nadu', 'Maharashtra', v_maa, v_bom, 11, 318, 320, 322, 341.2, 'Polymer granules',
      current_date - 1, current_date - 1, now() - interval '9 hours'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000952');

  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity, lr_date, pickup_date, picked_up_at)
  select v_team, 'BLIS/MAA/26/000953', v_ms_mawb, v_c3,
      'Coastal Polymers Pvt Ltd', 'Sipcot Phase II, Hosur', '635109', 'Deccan Moulding Works', 'Andheri East, Mumbai', '400093',
      'air_d2d', 'prepaid', 'out_for_delivery', 'Tamil Nadu', 'Maharashtra', v_maa, v_bom, 6, 141, 142, 143, 143, 'Polymer granules',
      current_date - 2, current_date - 2, now() - interval '31 hours'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000953');

  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity,
      lr_date, pickup_date, picked_up_at, delivered_at, recipient_name, pod_received_at)
  select v_team, 'BLIS/MAA/26/000954', v_ms_mawb, v_c3,
      'Coastal Polymers Pvt Ltd', 'Sipcot Phase II, Hosur', '635109', 'Konkan Packaging', 'Taloja MIDC, Navi Mumbai', '410208',
      'air_d2d', 'prepaid', 'pod_received', 'Tamil Nadu', 'Maharashtra', v_maa, v_bom, 3, 74, 74, 75, 75, 'Polymer granules',
      current_date - 1, current_date - 1, now() - interval '25 hours', now() - interval '4 hours', 'S Bhosale', now() - interval '2 hours'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000954');

  -- the other customer of the SAME carrier. Every isolation assertion is against this row.
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, commodity, lr_date, pickup_date)
  select v_team, 'BLIS/MAA/26/000955', null, v_c4,
      'Kaveri Instruments Pvt Ltd', 'Peenya Industrial Area, Bengaluru', '560058', 'Yamuna Bench Instruments', 'Okhla Phase III, New Delhi', '110020',
      'air_a2a', 'prepaid', 'assigned', 'Karnataka', 'Delhi', v_maa, v_del, 2, 46, 'Measuring instruments', current_date, current_date
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000955');

  select id into v_lr950 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000950';
  select id into v_lr951 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000951';
  select id into v_lr952 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000952';
  select id into v_lr953 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000953';
  select id into v_lr954 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000954';
  select id into v_lr955 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000955';

  -- one package line per LR, so weights have inputs
  insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm, packaging)
  select hr.account_id, hr.id, coalesce(hr.declared_pieces,1), 55, 45, 40, 'Carton'
  from public.house_records hr
  where hr.account_id=v_team and hr.lr_number between 'BLIS/MAA/26/000950' and 'BLIS/MAA/26/000955'
    and not exists (select 1 from public.lr_packages p where p.house_record_id=hr.id);

  -- the customer's references carried onto the converted LR, exactly as CreateDraftLR copies them
  insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
  select v_team, v_lr950, 'CP/INV/26-27/0908', '441122330099', array['CP-RES-4410'], array[4]
  where not exists (select 1 from public.lr_customer_refs where house_record_id=v_lr950);

  /* ── the journey behind the milestones ────────────────────────────────────
     domain_events ONLY, with no outbox row, deliberately: these are the history a running system
     would already have emitted and already have notified on. Giving them outbox rows would make
     the notification processor send a customer today the pickup message it would have sent three
     days ago. The pre-alert invariant at the end of seed-demo.sql is the one place a seeded event
     DOES get an outbox row, because the DSR asserts on it.
     source='system', actor null: the seed runs as superuser and has no auth.uid() to claim. */
  insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload, occurred_at)
  select v_team, 'lr', e.entity_id, e.event_type, 'system', jsonb_build_object('seed', true), e.occurred_at
  from (values
    (v_lr950, 'LR_CREATED',         now() - interval '28 hours'),
    (v_lr951, 'LR_CREATED',         now() - interval '20 hours'),
    (v_lr951, 'LR_ASSIGNED',        now() - interval '19 hours'),
    (v_lr952, 'LR_CREATED',         now() - interval '34 hours'),
    (v_lr952, 'PICKUP_COMPLETED',   now() - interval '9 hours'),
    (v_lr952, 'AIRPORT_RECEIVED',   now() - interval '7 hours'),
    (v_lr953, 'LR_CREATED',         now() - interval '58 hours'),
    (v_lr953, 'PICKUP_COMPLETED',   now() - interval '31 hours'),
    (v_lr953, 'AIRPORT_RECEIVED',   now() - interval '29 hours'),
    (v_lr953, 'DELIVERY_STARTED',   now() - interval '4 hours'),
    -- 000954 flies on 6E-332, and the journey's "In the air" is that flight's ATD (now - 19 h,
    -- seed-demo-ops.sql). Its own steps sit either side of it so the customer reads them in order.
    (v_lr954, 'LR_CREATED',         now() - interval '28 hours'),
    (v_lr954, 'PICKUP_COMPLETED',   now() - interval '25 hours'),
    (v_lr954, 'AIRPORT_RECEIVED',   now() - interval '23 hours'),
    (v_lr954, 'DELIVERY_STARTED',   now() - interval '6 hours'),
    (v_lr954, 'DELIVERY_COMPLETED', now() - interval '4 hours'),
    (v_lr954, 'POD_CAPTURED',       now() - interval '3 hours'),
    (v_lr955, 'LR_CREATED',         now() - interval '6 hours'),
    (v_lr955, 'LR_ASSIGNED',        now() - interval '5 hours')
  ) as e(entity_id, event_type, occurred_at)
  where not exists (select 1 from public.domain_events d
                    where d.entity_id = e.entity_id and d.event_type = e.event_type and d.payload ? 'seed');

  /* ── the one document that genuinely exists · the POD photo on 000954 ─────
     Real JPEG bytes in the real table the delivery module writes to, so P3's download is a
     download. lr_documents.operation_id is unique (it is the CapturePOD idempotency key); a fixed
     uuid here keeps the seed idempotent. */
  insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes, captured_at)
  select v_team, v_lr954, 'pod_photo', '9d1f7a20-9c54-4a54-b000-000000000954'::uuid, 'image/jpeg', length(v_jpeg), v_jpeg, now() - interval '3 hours'
  where not exists (select 1 from public.lr_documents where operation_id='9d1f7a20-9c54-4a54-b000-000000000954'::uuid);

  /* ── notification contacts and configs ────────────────────────────────────
     Mirrors what seed-demo-svc.sql gives DEMO-C1 and DEMO-C2, because a customer with a portal is
     a customer with contacts, and because the SVC suite picks the FIRST out_for_delivery LR by
     lr_number in the whole tenant: 000953 sorts before 000990, so from the moment this file exists
     the delivery-milestone test routes through THIS customer. A portal customer with no
     notification config would have silently turned that test red on the merged tree — rule 10, and
     the reason this block is here rather than in the SVC seed.
     DEMO-C3's destination agent is the SAME Mumbai agent DEMO-C1 and DEMO-C2 use (its LRs ride the
     same BOM master), so dispatch dedupe on recipient keeps one agent copy per MAWB. DEMO-C4 gets
     no destination agent at all: its lane is DEL, where the demo deliberately has none. */
  for r in select id, customer_code from public.customer_relationships
            where lsp_account_id=v_team and customer_code in ('DEMO-C3','DEMO-C4') loop
    insert into public.customer_contacts (account_id, customer_id, kind, name, email, phone, is_default)
    select v_team, r.id, 'ops',
           case r.customer_code when 'DEMO-C3' then 'Latha Narayanan' else 'Arun Prasad' end,
           case r.customer_code when 'DEMO-C3' then 'ops.coastal@svaan.local' else 'ops.kaveri@svaan.local' end,
           '+919800000030', true
    where not exists (select 1 from public.customer_contacts where customer_id=r.id and kind='ops');
    insert into public.customer_contacts (account_id, customer_id, kind, name, email, is_default)
    select v_team, r.id, 'finance',
           case r.customer_code when 'DEMO-C3' then 'Accounts · Coastal Polymers' else 'Accounts · Kaveri Instruments' end,
           case r.customer_code when 'DEMO-C3' then 'ap.coastal@svaan.local' else 'ap.kaveri@svaan.local' end, true
    where not exists (select 1 from public.customer_contacts where customer_id=r.id and kind='finance');
    if r.customer_code = 'DEMO-C3' then
      insert into public.customer_contacts (account_id, customer_id, kind, name, email, location_id)
      select v_team, r.id, 'destination_agent', 'Bombay Cargo Agents · BOM', 'prealert.bom@svaan.local', v_bom
      where not exists (select 1 from public.customer_contacts where customer_id=r.id and kind='destination_agent');
    end if;

    c_ops   := (select id from public.customer_contacts where customer_id=r.id and kind='ops' and is_default);
    c_fin   := (select id from public.customer_contacts where customer_id=r.id and kind='finance' and is_default);
    c_agent := (select id from public.customer_contacts where customer_id=r.id and kind='destination_agent' limit 1);

    insert into public.notification_configs (account_id, customer_id, event_type, channel, contact_ids) values
      (v_team, r.id, 'PRE_ALERT_GENERATED',         'email',  array_remove(array[c_ops, c_agent], null)),
      (v_team, r.id, 'LR_ASSIGNED',                 'email',  array[c_ops]),
      (v_team, r.id, 'VEHICLE_NUMBER_NOTIFICATION', 'email',  array[c_ops]),
      (v_team, r.id, 'PICKUP_COMPLETED',            'email',  array[c_ops]),
      (v_team, r.id, 'DELIVERY_COMPLETED',          'email',  array[c_ops]),
      (v_team, r.id, 'DELIVERY_COMPLETED',          'in_app', array[c_ops]),
      (v_team, r.id, 'POD_RECEIVED',                'email',  array[c_ops]),
      (v_team, r.id, 'INVOICE_ISSUED',              'email',  array[c_fin])
    on conflict (account_id, customer_id, event_type, channel) do nothing;
  end loop;

  /* ── build the projection ─────────────────────────────────────────────────
     refresh_portal_projection() checks the CALLER against the relationship (migration 035) and the
     seed runs as superuser with no auth.uid() at all, so it would refuse — correctly. The seed
     therefore borrows each customer's identity for the length of that one call, which is the same
     thing the portal does on every request. set_config(..., true) is transaction-local and unwinds
     with this block; nothing after it sees the claim. */
  perform set_config('request.jwt.claims', json_build_object('sub', v_c3_user, 'role', 'authenticated')::text, true);
  perform public.refresh_portal_projection(v_c3);
  perform set_config('request.jwt.claims', json_build_object('sub', v_c4_user, 'role', 'authenticated')::text, true);
  perform public.refresh_portal_projection(v_c4);
  perform set_config('request.jwt.claims', '', true);

  raise notice 'PORTAL SEED: customers C3=% C4=% · LRs 000950-000955 · portal_shipments=% · booking requests=%',
    v_c3, v_c4,
    (select count(*) from public.portal_shipments),
    (select count(*) from public.portal_booking_requests);
end $$;
