-- DEMO SEED · WEB-OPS lane (the ops desktop) · idempotent · included from seed-demo.sql via \ir.
--
-- Adds to the Broekman demo tenant: the operations persona the desktop signs in as, the ASM-10 LR
-- number format and the three board thresholds in tenant_config, an LR-number counter that carries
-- on from the numbers the shared seed already used, three more flights, the lifecycle LRs the ops
-- commands act on (at_airport, departed, arrived, delivered-without-POD, invoiced), and a booking
-- inbox with four requested bookings and their customer references.
--
-- Every LR here is in the 000970-000982 block this lane claims in seed-demo.sql's registry, and the
-- ops suite advances ONLY LRs from that block: see the LR MUTATION OWNERSHIP note in that file.
--
-- Two of the LRs are deliberately wrong in a way the board must notice: 000970 and 000973 carry an
-- airline weight well away from the CFS weight, and 000977 has been delivered for three days with no
-- POD. They are the fixtures behind the "Needs a decision" rail.
--
-- All data is INVENTED and Broekman-shaped. Every insert is guarded, so re-running changes nothing.
do $$
declare
  v_team uuid; v_other uuid; v_cust1 uuid; v_cust2 uuid; v_carrier uuid; v_carrier_6e uuid;
  v_maa uuid; v_del uuid; v_bom uuid; v_blr uuid; v_hyd uuid; v_ccu uuid;
  v_ms2 uuid; v_ms3 uuid; v_ms4 uuid; v_ms5 uuid;
  v_priya uuid; v_driver uuid; v_vehicle uuid; v_bk1 uuid; v_bk2 uuid; v_bk3 uuid; v_bk4 uuid;
begin
  v_team  := (select id from public.accounts where slug='broekman-demo');
  v_other := (select id from public.accounts where slug='other-lsp-demo');
  if v_team is null or v_other is null then raise exception 'seed-demo.sql must run first (tenants missing)'; end if;
  v_cust1 := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C1');
  v_cust2 := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C2');
  if v_cust2 is null then raise exception 'DEMO-C2 missing: seed-demo.sql customer block did not run'; end if;
  v_carrier    := (select id from public.carriers where carrier_code='AI');   -- AI flights; seed-demo.sql adds the row
  v_carrier_6e := (select id from public.carriers where carrier_code='6E');   -- 6E flights
  v_maa := (select id from public.locations where location_code='MAA');
  v_del := (select id from public.locations where location_code='DEL');
  v_bom := (select id from public.locations where location_code='BOM');
  v_ms2 := (select id from public.master_shipments where account_id=v_team and flight_number='6E-332');
  v_driver  := (select id from public.drivers where account_id=v_team order by created_at limit 1);
  v_vehicle := (select id from public.vehicles where account_id=v_team and vehicle_number='TN 09 BX 4412');


  -- Ops persona for the desktop (demo sign-in priya/ops); the persona is resolved server-side, as
  -- for the field ones. The phone must be unique per account (051's field_personas_account_phone_uq)
  -- and seed-demo-svc.sql takes +919840012348 for its own operations persona, so this one is ...349.
  v_priya := coalesce((select id from auth.users where email='priya@svaan.local'), tests.create_supabase_user('priya','priya@svaan.local'));
  insert into public.accounts_memberships (user_id, account_id, account_role) values (v_priya, v_team, 'member') on conflict do nothing;
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash, phone)
  values (v_team, v_priya, 'operations', 'Priya N', 'priya', encode(digest('ops','sha256'),'hex'), '+919840012349')
  on conflict (demo_username) do nothing;

  -- tenant configuration the desktop reads (packages/domain/src/opsConfig.ts): the ASM-10 number format is
  -- REQUIRED (CreateDraftLR refuses to number an LR without it); the three board thresholds have defaults.
  -- Since migration 096 the three thresholds and a TENANT-NEUTRAL '{branch}/{yy}/{seq6}' arrive from
  -- public.trz_provision_tenant(), called in seed-demo.sql before this file is included, so these
  -- three no-op and are kept because they say what the desk reads.
  insert into public.tenant_config (account_id, key, value) values
    (v_team, 'ops.exceptions.weight_variance_pct',  '5'::jsonb),
    (v_team, 'ops.exceptions.pod_pending_hours',    '48'::jsonb),
    (v_team, 'ops.exceptions.booking_waiting_hours','4'::jsonb)
  on conflict (account_id, key) do nothing;
  -- The LR SERIES IS TENANT DATA, and DO UPDATE says so. 'BLIS' is Broekman's own prefix: before
  -- migration 096 it was the product default in packages/domain/src/opsConfig.ts and every tenant
  -- inherited it. It is now stated here, for this tenant, and overrides the neutral default that
  -- provisioning wrote a moment ago. The other tenant states its own. ASM-10 is unchanged: the
  -- FORMAT is still assumed and still blocked on AT-OPS-016, but it is now one tenant's assumption
  -- rather than everybody's default.
  insert into public.tenant_config (account_id, key, value) values
    (v_team,  'lr.number_format', '"BLIS/{branch}/{yy}/{seq6}"'::jsonb),
    (v_other, 'lr.number_format', '"OTH/{branch}/{yy}/{seq6}"'::jsonb)
  on conflict (account_id, key) do update set value = excluded.value;
  -- the MAA counter continues after the seeded numbers (001003), so the first desktop LR is 001004
  insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq)
  values (v_team, 'MAA', to_char(current_date, 'YY'), 1003) on conflict do nothing;

  -- a second driver and two more vehicles, so "Assign driver" on the desktop is a real choice
  insert into public.drivers (account_id, full_name, phone, licence_number)
  select v_team, 'Murugan T', '+91-90000-00002', 'TN0920260002'
  where not exists (select 1 from public.drivers where account_id=v_team and full_name='Murugan T');
  insert into public.vehicles (account_id, vehicle_number, vehicle_type) values
    (v_team, 'TN 09 CZ 7781', 'Tempo'), (v_team, 'TN 11 AK 2290', 'LCV') on conflict do nothing;

  v_blr := (select id from public.locations where location_code='BLR');
  v_hyd := (select id from public.locations where location_code='HYD');
  v_ccu := (select id from public.locations where location_code='CCU');

  -- three more flights: today's AI-505 MAA-BLR and AI-202 MAA-HYD (board rows), and last week's 6E-336 MAA-BOM
  -- (flown, MAWB assigned) that carries the delivered / POD / invoiced history
  if not exists (select 1 from public.master_shipments where account_id=v_team and flight_number='AI-505') then
    insert into public.master_shipments (account_id, carrier_id, flight_number, origin_location_id, destination_location_id, mode, etd, eta)
    values (v_team, v_carrier, 'AI-505', v_maa, v_blr, 'air_a2a', now() + interval '3 hours', now() + interval '4 hours 10 minutes');
  end if;
  v_ms3 := (select id from public.master_shipments where account_id=v_team and flight_number='AI-505');
  if not exists (select 1 from public.master_shipments where account_id=v_team and flight_number='AI-202') then
    insert into public.master_shipments (account_id, carrier_id, flight_number, origin_location_id, destination_location_id, mode, etd, eta)
    values (v_team, v_carrier, 'AI-202', v_maa, v_hyd, 'air_a2a', now() + interval '1 hour', now() + interval '2 hours 15 minutes');
  end if;
  v_ms4 := (select id from public.master_shipments where account_id=v_team and flight_number='AI-202');
  -- 23 Aug (TRZ-MAS, AT-OPS-011): no mawb_number here. Migration 090 refuses it, and the
  -- assignment moved to the foot of this file where the LRs it generates a pre-alert for exist.
  if not exists (select 1 from public.master_shipments where account_id=v_team and flight_number='6E-336') then
    insert into public.master_shipments (account_id, carrier_id, flight_number, origin_location_id, destination_location_id, mode, etd, atd, eta, ata)
    values (v_team, v_carrier_6e, '6E-336', v_maa, v_bom, 'air_d2d', now() - interval '7 days', now() - interval '7 days', now() - interval '7 days' + interval '2 hours', now() - interval '7 days' + interval '2 hours');
  end if;
  v_ms5 := (select id from public.master_shipments where account_id=v_team and flight_number='6E-336');
  -- yesterday's 6E-332 has flown: ATD/ATA recorded (one of its houses is still only "departed": the desk's backlog)
  update public.master_shipments set atd = coalesce(atd, now() - interval '19 hours'), eta = coalesce(eta, now() - interval '17 hours'), ata = coalesce(ata, now() - interval '17 hours')
  where id = v_ms2;

  -- lifecycle fixtures the ops commands and the board need (ASM-01/02/10); all Broekman-shaped, all invented
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin,
      consignee_name, consignee_address, consignee_pin, mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airport_weight, airline_confirmed_weight, chargeable_weight, commodity, driver_id, vehicle_id,
      picked_up_at, delivered_at, recipient_name, pod_received_at, lr_date)
  select v_team, x.lr, x.ms::uuid, x.cust::uuid, x.cr_name, x.cr_addr, x.cr_pin, x.ce_name, x.ce_addr, x.ce_pin, x.mode::public.transport_mode, x.pay::public.payment_mode,
      x.st::public.lr_status, 'Tamil Nadu', x.dst_state, v_maa, x.dst_loc::uuid, x.pieces::int, x.declared::numeric, x.actual::numeric, x.airport::numeric, x.airline::numeric,
      x.chargeable::numeric, x.commodity, x.drv::uuid, x.veh::uuid, x.picked::timestamptz, x.delivered::timestamptz, x.recipient, x.pod::timestamptz, x.lr_date::date
  from (values
    -- today's AI-505 MAA-BLR: two at the airport (000973 carries an airline-vs-CFS variance of 25%), one still on the truck
    ('BLIS/MAA/26/000970', v_ms3, v_cust1, 'Adyar Gearworks Pvt Ltd', 'Plot 14, Ambattur Industrial Estate, Chennai', '600058', 'Garden City Motors', 'Whitefield, Bengaluru', '560066', 'air_a2a', 'prepaid', 'at_airport', 'Karnataka', v_blr, 10, 118, 119, 100, 120, 120, 'Automotive components', v_driver, v_vehicle, now() - interval '5 hours', null, null, null, current_date),
    ('BLIS/MAA/26/000972', v_ms3, v_cust2, 'Coastal Polymers', 'Sipcot Phase II, Hosur', '635109', 'Peenya Plastics', 'Peenya Industrial Area, Bengaluru', '560058', 'air_a2a', 'to_be_billed', 'picked_up', 'Karnataka', v_blr, 6, 96, 96, null, null, 96, 'Polymer granules', v_driver, v_vehicle, now() - interval '2 hours', null, null, null, current_date),
    ('BLIS/MAA/26/000973', v_ms3, v_cust1, 'Precision Tools Co', 'Guindy, Chennai', '600032', 'Electronic City Works', 'Electronic City, Bengaluru', '560100', 'air_a2a', 'prepaid', 'at_airport', 'Karnataka', v_blr, 4, 118, 119, 120, 150, 150, 'Machine tools', v_driver, v_vehicle, now() - interval '6 hours', null, null, null, current_date),
    ('BLIS/MAA/26/000980', v_ms3, v_cust2, 'Ambattur Fasteners', 'Ambattur Industrial Estate, Chennai', '600098', 'Bengaluru Auto Assemblies', 'Hosur Road, Bengaluru', '560068', 'air_a2a', 'prepaid', 'at_airport', 'Karnataka', v_blr, 5, 80, 81, 82, 82, 82, 'Fasteners', v_driver, v_vehicle, now() - interval '4 hours', null, null, null, current_date),
    -- today's AI-202 MAA-HYD: one at the airport, one still on the truck (the flight-level Departed fan-out fixture)
    ('BLIS/MAA/26/000981', v_ms4, v_cust1, 'Adyar Gearworks Pvt Ltd', 'Plot 14, Ambattur Industrial Estate, Chennai', '600058', 'Deccan Assembly Works', 'Shamshabad, Hyderabad', '501218', 'air_a2a', 'prepaid', 'at_airport', 'Telangana', v_hyd, 7, 140, 141, 142, 142, 142, 'Automotive components', v_driver, v_vehicle, now() - interval '3 hours', null, null, null, current_date),
    ('BLIS/MAA/26/000982', v_ms4, v_cust2, 'Southern Textiles', 'Tiruppur', '641604', 'Hyderabad Garment Mart', 'Begumpet, Hyderabad', '500016', 'air_a2a', 'prepaid', 'picked_up', 'Telangana', v_hyd, 9, 150, 151, null, null, 151, 'Knitted garments', v_driver, v_vehicle, now() - interval '1 hour', null, null, null, current_date),
    -- 000971 · a SECOND at_airport house on AI-202, and the only thing it is for: the ops suite's
    -- closing case, where the AIRPORT persona (not ops) runs DepartAirport. It used to borrow the
    -- mobile suite's 000998 for that, which departed the LR the mobile suite needs at_airport for
    -- its three ConfirmAirlineWeight cases; the two suites passed only because vitest interleaved
    -- them. This one belongs to the ops suite alone. It stays at_airport through every earlier case:
    -- AI-202 is only ever moved at LR grain here (000981), never as a flight, so nothing sweeps it
    -- up. Airline weight EQUALS the CFS weight on purpose - a variance would put it on the board's
    -- exception rail and change the counts the board cases assert.
    ('BLIS/MAA/26/000971', v_ms4, v_cust2, 'Metro Engineering', 'Sriperumbudur', '602105', 'Hyderabad Tool Room', 'Balanagar, Hyderabad', '500037', 'air_a2a', 'prepaid', 'at_airport', 'Telangana', v_hyd, 3, 54, 55, 56, 56, 56, 'Spare parts', v_driver, v_vehicle, now() - interval '3 hours', null, null, null, current_date),
    -- yesterday's 6E-332 MAA-BOM (flown): one arrived awaiting dispatch, one the desk never marked arrived
    ('BLIS/MAA/26/000976', v_ms2, v_cust2, 'Southern Textiles', 'Tiruppur', '641604', 'Western Garments Hub', 'Bhiwandi, Thane', '421302', 'air_d2d', 'prepaid', 'arrived', 'Maharashtra', v_bom, 12, 240, 241, 242, 242, 242, 'Knitted garments', v_driver, v_vehicle, now() - interval '22 hours', null, null, null, current_date - 1),
    ('BLIS/MAA/26/000978', v_ms2, v_cust2, 'Coastal Polymers', 'Sipcot Phase II, Hosur', '635109', 'Western Distribution Hub', 'Bhiwandi, Thane', '421302', 'air_d2d', 'to_be_billed', 'departed', 'Maharashtra', v_bom, 9, 200, 201, 202, 202, 202, 'Polymer granules', v_driver, v_vehicle, now() - interval '23 hours', null, null, null, current_date - 1),
    -- last week's 6E-336 MAA-BOM: delivered without a POD (exception), POD received (waiting on Finance), two invoiced (ready to close)
    ('BLIS/MAA/26/000977', v_ms5, v_cust1, 'Precision Tools Co', 'Guindy, Chennai', '600032', 'Mumbai Machine Works', 'Andheri East, Mumbai', '400059', 'air_d2d', 'prepaid', 'delivered', 'Maharashtra', v_bom, 2, 30, 30, 31, 31, 31, 'Machine tools', null, null, now() - interval '7 days', now() - interval '3 days', 'A Shah', null, current_date - 7),
    ('BLIS/MAA/26/000975', v_ms5, v_cust2, 'Metro Engineering', 'Sriperumbudur', '602105', 'Thane Auto Parts', 'Wagle Estate, Thane', '400604', 'air_d2d', 'prepaid', 'pod_received', 'Maharashtra', v_bom, 3, 45, 45, 46, 46, 46, 'Spare parts', null, null, now() - interval '7 days', now() - interval '2 days', 'S Patil', now() - interval '1 day', current_date - 7),
    ('BLIS/MAA/26/000974', v_ms5, v_cust1, 'Harbour Chemicals', 'Manali, Chennai', '600068', 'Bharat Pharma Labs', 'Andheri East, Mumbai', '400093', 'air_d2d', 'to_pay', 'invoiced', 'Maharashtra', v_bom, 5, 88, 88, 90, 90, 90, 'Laboratory reagents', null, null, now() - interval '7 days', now() - interval '5 days', 'Dr Meera Iyer', now() - interval '4 days', current_date - 7),
    ('BLIS/MAA/26/000979', v_ms5, v_cust1, 'Harbour Chemicals', 'Manali, Chennai', '600068', 'Bharat Pharma Labs', 'Andheri East, Mumbai', '400093', 'air_d2d', 'to_pay', 'invoiced', 'Maharashtra', v_bom, 4, 60, 60, 61, 61, 61, 'Laboratory reagents', null, null, now() - interval '7 days', now() - interval '6 days', 'R Nair', now() - interval '5 days', current_date - 7)
  ) as x(lr, ms, cust, cr_name, cr_addr, cr_pin, ce_name, ce_addr, ce_pin, mode, pay, st, dst_state, dst_loc, pieces, declared, actual, airport, airline, chargeable, commodity, drv, veh, picked, delivered, recipient, pod, lr_date)
  where not exists (select 1 from public.house_records h where h.account_id=v_team and h.lr_number=x.lr);

  -- the booking inbox: one from the portal three hours ago, one captured by ops just now, one waiting since the morning,
  -- and (below) the Bengaluru one that can join AI-505
  insert into public.bookings (account_id, customer_id, source, mode, payment_mode, origin_location_id, destination_location_id, origin_state, destination_state,
      consignor_name, consignor_address, consignor_pin, consignor_gstin, consignee_name, consignee_address, consignee_pin, consignee_gstin,
      pieces, declared_weight_kg, commodity, pickup_date, po_number, requested_at, notes)
  select v_team, v_cust1, 'portal', 'air_a2a', 'prepaid', v_maa, v_del, 'Tamil Nadu', 'Delhi',
      'Adyar Gearworks Pvt Ltd', 'Plot 14, Ambattur Industrial Estate, Chennai', '600058', '33AAAAA0000A1Z5', 'Northern Assembly Works', 'Sector 63, Noida', '201301', '09BBBBB1111B1Z7',
      8, 210, 'Automotive components', current_date + 1, 'BRK-PO-2026-014', now() - interval '3 hours', 'Two pallets. Forklift available at the gate until 17:00.'
  where not exists (select 1 from public.bookings b where b.account_id=v_team and b.po_number='BRK-PO-2026-014');
  v_bk1 := (select id from public.bookings where account_id=v_team and po_number='BRK-PO-2026-014');
  insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
  select v_team, v_bk1, 'SI/2026/0871', '821234567001', array['ZF-4471','ZF-4472'], array[40,80]
  where not exists (select 1 from public.booking_customer_refs r where r.booking_id=v_bk1);

  insert into public.bookings (account_id, customer_id, source, mode, payment_mode, origin_location_id, destination_location_id, origin_state, destination_state,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      pieces, declared_weight_kg, commodity, pickup_date, po_number, requested_at, notes)
  select v_team, v_cust2, 'ops', 'air_d2d', 'to_be_billed', v_maa, v_bom, 'Tamil Nadu', 'Maharashtra',
      'Southern Textiles', 'Tiruppur', '641604', 'Western Garments Hub', 'Bhiwandi, Thane', '421302',
      15, 380, 'Knitted garments', current_date + 1, 'ST-PO-0092', now() - interval '30 minutes', 'Phoned in by Mr Kannan. Door delivery before noon.'
  where not exists (select 1 from public.bookings b where b.account_id=v_team and b.po_number='ST-PO-0092');
  v_bk2 := (select id from public.bookings where account_id=v_team and po_number='ST-PO-0092');
  insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
  select v_team, v_bk2, 'ST/26/1188', '831234567002', array['KG-TEE-M','KG-TEE-L'], array[600,400]
  where not exists (select 1 from public.booking_customer_refs r where r.booking_id=v_bk2);

  insert into public.bookings (account_id, customer_id, source, mode, payment_mode, origin_location_id, destination_location_id, origin_state, destination_state,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      pieces, declared_weight_kg, commodity, pickup_date, po_number, requested_at)
  select v_team, v_cust1, 'portal', 'air_a2a', 'prepaid', v_maa, v_ccu, 'Tamil Nadu', 'West Bengal',
      'Precision Tools Co', 'Guindy, Chennai', '600032', 'Eastern Machine Works', 'Salt Lake, Kolkata', '700091',
      3, 96, 'Machine tools', current_date, 'PT-PO-2026-031', now() - interval '6 hours'
  where not exists (select 1 from public.bookings b where b.account_id=v_team and b.po_number='PT-PO-2026-031');
  v_bk3 := (select id from public.bookings where account_id=v_team and po_number='PT-PO-2026-031');
  insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number)
  select v_team, v_bk3, 'PT/26/0402', '841234567003'
  where not exists (select 1 from public.booking_customer_refs r where r.booking_id=v_bk3);

  -- The one booking that can join today's AI-505: Chennai to Bengaluru, airport-to-airport, for
  -- DEMO-C1, whose air A2A card prices any lane, so the LR it converts into shows a gross profit.
  -- The three above go to Delhi, Mumbai and Kolkata, which left the walkthrough's "convert a booking
  -- and put it on AI-505" step with nothing to convert. No suite converts it: it is left requested.
  insert into public.bookings (account_id, customer_id, source, mode, payment_mode, origin_location_id, destination_location_id, origin_state, destination_state,
      consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      pieces, declared_weight_kg, commodity, pickup_date, po_number, requested_at, notes)
  select v_team, v_cust1, 'portal', 'air_a2a', 'prepaid', v_maa, v_blr, 'Tamil Nadu', 'Karnataka',
      'Perungudi Switchgear Works', 'Plot 7, Perungudi Industrial Estate, Chennai', '600096', 'Bommasandra Control Panels', 'Bommasandra Industrial Area, Bengaluru', '560099',
      4, 64, 'Switchgear panels', current_date, 'PS-PO-2026-118', now() - interval '40 minutes', 'Ready at the dock from 11:00. Crated, keep upright.'
  where not exists (select 1 from public.bookings b where b.account_id=v_team and b.po_number='PS-PO-2026-118');
  v_bk4 := (select id from public.bookings where account_id=v_team and po_number='PS-PO-2026-118');
  insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number)
  select v_team, v_bk4, 'PSW/26/0315', '851234567004'
  where not exists (select 1 from public.booking_customer_refs r where r.booking_id=v_bk4);

  -- 6E-336 flew last week WITH a MAWB, and a MAWB assignment is what generates a pre-alert
  -- (docs/01 §7: "MAWB finalisation is an event, not a field update"). This used to be the number
  -- in the insert above plus twenty lines here that wrote the PRE_ALERT_GENERATED events and their
  -- outbox rows by hand, because seeding the number without its event left four LRs showing a MAWB
  -- and no pre-alert on the DSR - the "wrong-and-quiet" state docs/06 §8 warns about, and the one
  -- nerv/SESSIONS.md rule 10 records from the wave-1 merge.
  --
  -- 23 Aug (TRZ-MAS, AT-OPS-011): it is one call now. public.trz_seed_assign_mawb runs the SAME
  -- implementation public.assign_mawb does for a person at the ops desk, so the fixture cannot
  -- drift from the product: the MAWB, MAWB_ASSIGNED at the master grain, one PRE_ALERT_GENERATED
  -- per linked LR, and an outbox row for every one of them. Placed HERE, after the house_records
  -- inserts above, because a pre-alert names the LRs on the flight.
  perform public.trz_seed_assign_mawb(v_team, v_ms5, '098-44556600', null, now() - interval '7 days 2 hours');

  -- One LR_CREATED per fixture LR, as the shared seed does for its own: an LR that exists with no
  -- creation event has an empty timeline on the detail screen, which reads as a defect rather than
  -- as fixture data. Emitted directly (not through emit_domain_event) because the seed runs as
  -- superuser with no auth.uid(); the actor is deliberately null and the source is 'system'.
  insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload)
  select v_team, 'lr', h.id, 'LR_CREATED', 'system',
         jsonb_build_object('lr_number', h.lr_number, 'seed', true)
  from public.house_records h
  where h.account_id = v_team
    and not exists (select 1 from public.domain_events e where e.entity_id = h.id and e.event_type = 'LR_CREATED');

  raise notice 'WEB-OPS SEED: LRs=% bookings=% counter=%',
    (select count(*) from public.house_records where account_id=v_team),
    (select count(*) from public.bookings where account_id=v_team),
    (select last_seq from public.lr_number_sequences where account_id=v_team and branch_code='MAA' and year_yy=to_char(current_date,'YY'));
end $$;
