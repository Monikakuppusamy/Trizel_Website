\set ON_ERROR_STOP on
-- DEMO SEED · idempotent · run as superuser against a clean-room database.
-- One demo tenant ("Broekman Demo"), one other tenant (isolation proofs), field
-- users with server-resolved personas, customers, a master shipment, and six LRs
-- in the states the field modules expect. Data is INVENTED and Broekman-shaped.

-- REFUSE TO RE-SEED A DATABASE SEEDED BEFORE 22 OCT 2026, BEFORE ANYTHING CHANGES. The demo document series is now
-- BLI/{fy}/{seq6} and BLC/{fy}/{seq6} (16 characters, the GST limit; OTH/OTC for the other tenant); it was
-- BLIS/INV/{fy}/{seq5} and BLIS/CRN/{fy}/{seq5}. This file is idempotent for everything else, but it cannot rename an issued invoice
-- (sealed, dom121) or a credit note (sealed, dom134), so on a database that still holds the old numbers it used to half-apply: the
-- formats switched to the new series, then seed-demo-fin2.sql aborted, leaving old numbers, a new format and a counter never raised.
-- This check is the first statement, outside every transaction the seed opens, so a refusal changes nothing. The first line of the file
-- (\set ON_ERROR_STOP on) makes psql stop at it even when the caller forgot -v ON_ERROR_STOP=1: without it a manual
-- `psql -f scripts/seed-demo.sql` printed the refusal and carried on seeding.
do $$
begin
  if exists (select 1 from public.customer_invoices where invoice_number like 'BLIS/INV/%' or invoice_number like 'OTH/INV/%')
     or exists (select 1 from public.credit_notes where credit_note_number like 'BLIS/CRN/%' or credit_note_number like 'OTH/CRN/%') then
    raise exception 'seed-demo.sql: this database was seeded before the demo document series changed (it holds invoices or credit notes numbered BLIS/INV/..., BLIS/CRN/... or OTH/INV/...). Issued documents are sealed and cannot be renumbered, so the seed cannot upgrade it. Nothing was changed. Rebuild the demo database from empty instead (scripts/build-demo-db.sh).';
  end if;
end $$;

do $$
declare
  v_owner uuid; v_ravi uuid; v_anita uuid; v_suresh uuid; v_maya uuid; v_maya_owner uuid;
  v_team uuid; v_other uuid; v_cust1 uuid; v_cust2 uuid; v_ms1 uuid; v_ms2 uuid;
  v_driver uuid; v_vehicle uuid; v_maa uuid; v_del uuid; v_bom uuid; v_carrier uuid; v_carrier_6e uuid;
  v_lr uuid; v_book uuid;
  v_cust2_acct uuid;
  h text := encode(digest('pickup','sha256'),'hex');
begin
  -- users (personal accounts auto-created by the Makerkit trigger)
  v_owner  := coalesce((select id from auth.users where email='demo.owner@svaan.local'),  tests.create_supabase_user('demo_owner','demo.owner@svaan.local'));
  v_ravi   := coalesce((select id from auth.users where email='ravi@svaan.local'),   tests.create_supabase_user('ravi','ravi@svaan.local'));
  v_anita  := coalesce((select id from auth.users where email='anita@svaan.local'),  tests.create_supabase_user('anita','anita@svaan.local'));
  v_suresh := coalesce((select id from auth.users where email='suresh@svaan.local'), tests.create_supabase_user('suresh','suresh@svaan.local'));
  v_maya_owner := coalesce((select id from auth.users where email='other.owner@svaan.local'), tests.create_supabase_user('other_owner','other.owner@svaan.local'));
  v_maya   := coalesce((select id from auth.users where email='maya@svaan.local'),   tests.create_supabase_user('maya','maya@svaan.local'));

  -- team accounts
  if not exists (select 1 from public.accounts where slug='broekman-demo') then
    perform public.create_team_account('Broekman Demo'::text, v_owner);
  end if;
  v_team := (select id from public.accounts where slug='broekman-demo');
  if not exists (select 1 from public.accounts where slug='other-lsp-demo') then
    perform public.create_team_account('Other LSP Demo'::text, v_maya_owner);
  end if;
  v_other := (select id from public.accounts where slug='other-lsp-demo');

  -- TENANT PROVISIONING (migration 096). Both demo tenants are now created the way tenant two
  -- would be: one call to public.trz_provision_tenant(), which chains the five seed sets in the
  -- order their dependencies require - volumetric divisors (004), ops numbering and board
  -- thresholds (096), finance policy (011), the SAC catalogue (011) and the supplier letterhead
  -- placeholder (076). It replaces two seed_default_tenant_config() calls, which gave the demo
  -- divisors and nothing else. seed-demo-fin.sql's own calls to three of the five are now
  -- no-ops and are left in place deliberately, so that file still reads as self-contained.
  --
  -- Why here rather than in a lane file: the demo API REFUSES to compute a chargeable weight or
  -- to number an LR without these rows (ConfigService.getRequired), so every include below
  -- depends on them. This is the earliest point at which both accounts exist.
  --
  -- Runs as postgres, so auth.uid() is null and 096's tenant_settings.manage gate lets it
  -- through - the same coalesce migration 075's audit trigger makes, for the same reason: a
  -- seed is not a person.
  perform public.trz_provision_tenant(v_team);
  perform public.trz_provision_tenant(v_other);

  insert into public.accounts_memberships (user_id, account_id, account_role) values
    (v_owner, v_team, 'owner'), (v_ravi, v_team, 'member'), (v_anita, v_team, 'member'), (v_suresh, v_team, 'member'),
    (v_maya_owner, v_other, 'owner'), (v_maya, v_other, 'member')
  on conflict do nothing;

  -- server-resolved personas (+ demo credentials: ravi/pickup anita/airport suresh/deliver maya/other)
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash) values
    (v_team, v_ravi,   'driver',   'Ravi K',   'ravi',   encode(digest('pickup','sha256'),'hex')),
    (v_team, v_anita,  'airport',  'Anita S',  'anita',  encode(digest('airport','sha256'),'hex')),
    (v_team, v_suresh, 'delivery', 'Ilango R', 'suresh', encode(digest('deliver','sha256'),'hex')),
    (v_other, v_maya,  'delivery', 'Maya R',   'maya',   encode(digest('other','sha256'),'hex'))
  on conflict (demo_username) do nothing;

  -- customers. Each needs its OWN customer_account_id: customer_relationships is
  -- UNIQUE(lsp_account_id, customer_account_id), so inserting BOTH demo customers against the
  -- tenant's own id made the second one hit ON CONFLICT DO NOTHING and vanish, leaving four LRs
  -- with a null billing_customer_id. Root fix, found independently by the WEB-OPS and SVC lanes
  -- 22 Aug; seed-demo-svc.sql carries the same repair, which no-ops once this has run.
  insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
  values (v_team, v_team, 'Adyar Gearworks Pvt Ltd', 'DEMO-C1') on conflict do nothing;
  if not exists (select 1 from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C2') then
    v_cust2_acct := coalesce((select id from auth.users where email='customer.southern@svaan.local'),
                             tests.create_supabase_user('southern_cust','customer.southern@svaan.local'));
    insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
    values (v_team, v_cust2_acct, 'Southern Textiles', 'DEMO-C2');
  end if;
  v_cust1 := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C1');
  v_cust2 := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C2');

  -- reference ids
  v_maa := (select id from public.locations where location_code='MAA');
  v_del := (select id from public.locations where location_code='DEL');
  v_bom := (select id from public.locations where location_code='BOM');
  -- The carrier is chosen by its code, never "the first one alphabetically": that picked Air France
  -- for every seeded flight, and the carrier name prints on the board and in the pre-alert body.
  -- AI flights fly Air India and 6E flights IndiGo, as their numbers say. The platform's global
  -- carrier list holds neither, so they are added here, guarded on the code. Every other seed file
  -- picks its carrier from these two rows the same way.
  insert into public.carriers (carrier_code, carrier_name, description)
  select x.code, x.name, 'Indian domestic airline'
  from (values ('AI', 'Air India'), ('6E', 'IndiGo')) as x(code, name)
  where not exists (select 1 from public.carriers c where c.carrier_code = x.code);
  v_carrier    := (select id from public.carriers where carrier_code='AI');
  v_carrier_6e := (select id from public.carriers where carrier_code='6E');

  -- driver + vehicle
  insert into public.drivers (account_id, full_name, phone, user_id) select v_team, 'Ravi K', '+91-90000-00001', v_ravi
    where not exists (select 1 from public.drivers where account_id=v_team and user_id=v_ravi);
  v_driver := (select id from public.drivers where account_id=v_team and user_id=v_ravi);
  insert into public.vehicles (account_id, vehicle_number, vehicle_type) values (v_team, 'TN 09 BX 4412', 'LCV') on conflict do nothing;
  v_vehicle := (select id from public.vehicles where account_id=v_team and vehicle_number='TN 09 BX 4412');

  -- master shipments
  if not exists (select 1 from public.master_shipments where account_id=v_team and flight_number='AI-101') then
    insert into public.master_shipments (account_id, carrier_id, flight_number, origin_location_id, destination_location_id, mode, etd)
    values (v_team, v_carrier, 'AI-101', v_maa, v_del, 'air_a2a', now() + interval '6 hours');
  end if;
  v_ms1 := (select id from public.master_shipments where account_id=v_team and flight_number='AI-101');
  -- 23 Aug (TRZ-MAS, AT-OPS-011): the MAWB is NOT in this insert any more. Migration 090 refuses a
  -- master shipment created with one, because assigning a MAWB is what generates the pre-alert and
  -- a row inserted with a MAWB produces no event to generate it from. The assignment happens below,
  -- through public.trz_seed_assign_mawb, AFTER this file's LRs exist - which is the only ordering
  -- that lets the pre-alert name the LRs on the flight.
  if not exists (select 1 from public.master_shipments where account_id=v_team and flight_number='6E-332') then
    insert into public.master_shipments (account_id, carrier_id, flight_number, origin_location_id, destination_location_id, mode, etd)
    values (v_team, v_carrier_6e, '6E-332', v_maa, v_bom, 'air_d2d', now() - interval '20 hours');
  end if;
  v_ms2 := (select id from public.master_shipments where account_id=v_team and flight_number='6E-332');

  -- LRs across the field-actionable states (ASM-01/02/10)
  perform 1;
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignor_gstin,
      consignee_name, consignee_address, consignee_pin, mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, commodity, driver_id, vehicle_id)
  select v_team, 'BLIS/MAA/26/001001', v_ms1, v_cust1, 'Adyar Gearworks Pvt Ltd', 'Plot 14, Ambattur Industrial Estate, Chennai', '600058', '33AAAAA0000A1Z5',
      'Northern Assembly Works', 'Sector 63, Noida', '201301', 'air_a2a', 'prepaid', 'assigned', 'Tamil Nadu', 'Delhi', v_maa, v_del, 6, 184, 'Automotive components', v_driver, v_vehicle
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/001001');
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id, declared_pieces, gross_weight_declared, commodity, driver_id, vehicle_id)
  select v_team, 'BLIS/MAA/26/001002', v_ms1, v_cust2, 'Coastal Polymers', 'Sipcot Phase II, Hosur', '635109', 'Western Distribution Hub', 'Bhiwandi, Thane', '421302',
      'air_a2a', 'to_be_billed', 'assigned', 'Tamil Nadu', 'Maharashtra', v_maa, v_bom, 12, 340, 'Polymer granules', v_driver, v_vehicle
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/001002');
  -- third ASSIGNED house: the pickup-timestamp suite cases (captured_at vs explicit picked_up_at) each need an untouched fixture
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id, declared_pieces, gross_weight_declared, commodity, driver_id, vehicle_id)
  select v_team, 'BLIS/MAA/26/001003', v_ms1, v_cust2, 'Ambattur Fasteners', 'Ambattur Industrial Estate, Chennai', '600098', 'Gurgaon Auto Assemblies', 'Udyog Vihar, Gurugram', '122016',
      'air_a2a', 'prepaid', 'assigned', 'Tamil Nadu', 'Haryana', v_maa, v_del, 4, 72, 'Fasteners', v_driver, v_vehicle
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/001003');
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id, declared_pieces, gross_weight_declared, gross_weight_actual, commodity)
  select v_team, 'BLIS/MAA/26/000997', v_ms1, v_cust1, 'Precision Tools Co', 'Guindy, Chennai', '600032', 'Eastern Machine Works', 'Salt Lake, Kolkata', '700091',
      'air_a2a', 'prepaid', 'in_transit_airport', 'Tamil Nadu', 'West Bengal', v_maa, v_del, 3, 96, 97.5, 'Machine tools'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000997');
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id, declared_pieces, gross_weight_declared, gross_weight_actual, airport_weight, chargeable_weight, commodity)
  select v_team, 'BLIS/MAA/26/000998', v_ms1, v_cust2, 'Southern Textiles', 'Tiruppur', '641604', 'Capital Retail Group', 'Okhla Phase III, New Delhi', '110020',
      'air_a2a', 'prepaid', 'at_airport', 'Tamil Nadu', 'Delhi', v_maa, v_del, 20, 410, 412, 414, 466.7, 'Knitted garments'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000998');
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin, consignee_gstin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id, declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity)
  select v_team, 'BLIS/MAA/26/000990', v_ms2, v_cust1, 'Harbour Chemicals', 'Manali, Chennai', '600068', 'Deccan Labs', 'Jubilee Hills, Hyderabad', '500033', '36GGGGG6666G1Z5',
      'air_d2d', 'to_pay', 'out_for_delivery', 'Tamil Nadu', 'Telangana', v_maa, v_bom, 8, 152, 152, 154, 154, 'Laboratory reagents'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000990');
  -- TO PAY house under the MAWB-assigned master, out for delivery: the delivery-module walkthrough fixture (22 Aug)
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id, declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity)
  select v_team, 'BLIS/MAA/26/000991', v_ms2, v_cust1, 'Harbour Chemicals', 'Manali, Chennai', '600068', 'Bharat Pharma Labs', 'Andheri East, Mumbai', '400093',
      'air_d2d', 'to_pay', 'out_for_delivery', 'Tamil Nadu', 'Maharashtra', v_maa, v_bom, 5, 88, 88, 90, 90, 'Laboratory reagents'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000991');
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id, declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity, delivered_at, recipient_name)
  select v_team, 'BLIS/MAA/26/000985', v_ms2, v_cust2, 'Metro Engineering', 'Sriperumbudur', '602105', 'Garden City Motors', 'Whitefield, Bengaluru', '560066',
      'air_d2d', 'prepaid', 'delivered', 'Tamil Nadu', 'Karnataka', v_maa, v_bom, 2, 64, 64, 64, 64, 'Spare parts', now() - interval '3 hours', 'R Kumar'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000985');

  -- packages for each LR (one line each), so chargeable-weight logic has inputs
  insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm, packaging)
  select hr.account_id, hr.id, coalesce(hr.declared_pieces,1), 60, 40, 40, 'Carton' from public.house_records hr
  where hr.account_id=v_team and not exists (select 1 from public.lr_packages p where p.house_record_id=hr.id);

  -- an LR_CREATED event per LR so the change log is non-empty from the start
  for v_lr in select id from public.house_records where account_id=v_team loop
    if not exists (select 1 from public.domain_events where entity_id=v_lr and event_type='LR_CREATED') then
      insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload)
      values (v_team, 'lr', v_lr, 'LR_CREATED', 'system', '{"seed":true}'::jsonb);
    end if;
  end loop;

  -- ── the MAWB on 6E-332, through the command (TRZ-MAS, AT-OPS-011) ──────────────────────────
  -- One call replaces what used to be two columns in the insert above plus a repair block at the
  -- foot of this file: it writes the MAWB, MAWB_ASSIGNED at the master grain, and one
  -- PRE_ALERT_GENERATED per linked LR, each with its outbox row, exactly as a person typing it
  -- into the ops desk would. See MAWB + FLIGHT NUMBER ALLOCATION REGISTRY below.
  perform public.trz_seed_assign_mawb(v_team, v_ms2, '098-44556677', null, now() - interval '22 hours');

  -- the other tenant gets one LR, for isolation proofs
  insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, status, declared_pieces, gross_weight_declared)
  select v_other, 'OTH/BOM/26/000001', 'Other Co', 'Other Recipient', 'assigned', 1, 10
  where not exists (select 1 from public.house_records where account_id=v_other);

  -- LR NUMBER ALLOCATION REGISTRY. A lane seed may REFERENCE an LR another file created (adding
  -- charge lines, contacts, events), but only ONE file may CREATE a given number. Two creators means
  -- the first one wins and the second is silently skipped by its own idempotency guard, leaving the
  -- LR in the wrong lifecycle state. That happened 22 Aug: ops and fin both created 000980-000982,
  -- and five finance tests failed on a tree where each lane passed alone.
  --   000940-000949  fin   · dedicated invoicing fixtures (created here, referenced by its suite)
  --   000950-000959  com   · SUPERSEDED - see the 000960-000969 line below. Kept as the record of
  --                          the wave-2 collision; 000950-000955 is portal's and 000956-000959 is
  --                          svc's. Nothing may be claimed against this line.
  --   000970-000982  ops   · the control-tower lifecycle spread (000971 added 23 Aug: the ops
  --                          suite's own at_airport house, see LR MUTATION OWNERSHIP below)
  --   000950-000955  portal · the two portal customers' shipments (created in seed-demo-portal.sql)
  --   000985-001003  base  · this file; other lanes reference these, none re-creates them
  --   000960-000969  com    · rate-card fixtures, created ONLY inside rolled-back test transactions
  --                          (packages/domain/tests/rateCardService.integration.test.ts). Moved off
  --                          000950 at the wave-2 merge: COM and PORTAL both claimed that block from
  --                          the same "next free" line, and PORTAL's are real seeded rows.
  --   000956-000959  svc   · the notification lane's own fixtures, created in seed-demo-svc.sql
  --                          (claimed 23 Aug): 000956 the delivery LR it advances, 000957 the one
  --                          LR on its own Delhi master AI-717, which it reads a pre-alert from,
  --                          000958 the picked_up LR it advances with DepartForAirport (AT-DECA-007)
  --   000983-000984  doc   · TRZ-DOC's own fixture (claimed 23 Aug): 000983 is the LR its committing
  --                          suite ISSUES an invoice against, which advances the LR to `invoiced`.
  --                          Billed to DEMO-C2 (no portal) and on NO master, so it enters no portal
  --                          projection and generates no pre-alert. 000984 unused.
  --   001010-001024  rpt   · the reporting fixtures (created in seed-demo-rpt.sql, each carrying
  --                          SFR/RPT/<seq> in sfr_number). This block sits ABOVE the run-time range
  --                          described below, so seed-demo-rpt.sql ALSO advances the MAA counter to
  --                          1024 - it runs last, after seed-demo-ops.sql sets it to 1003. Without
  --                          that bump the ops suite's CreateDraftLR would issue 001010 a second
  --                          time as soon as a seventh such case is added, and the seeded row would
  --                          win. Claiming a block in the run-time range obliges you to move the
  --                          counter past it in the same file.
  --   001004-001009  fin2  · TRZ-FIN2's own AR fixtures (claimed 23 Aug): six LRs for DEMO-C7, five
  --                          of them invoiced into the reserved 009006-009010 block and carried through
  --                          the whole submission lifecycle. Created in seed-demo-fin2.sql. Below the
  --                          RUN-TIME range, so no counter moves.
  -- Next free block: NONE below 001024. Everything from
  -- 001025 up is issued at RUN time by the ops suite's CreateDraftLR cases, off the
  -- lr_number_sequences counter that seed-demo-ops.sql sets to 1003 and seed-demo-rpt.sql then
  -- advances to 1024. How far up they reach depends on how many such cases exist: a seeded number in
  -- that range would be handed out a second time the moment one is added, which is why a lane that
  -- claims a block inside the run-time range must move the counter past it in the same file.
  --
  -- LR MUTATION OWNERSHIP. The block registry above governs who may CREATE an LR number. It says
  -- nothing about who may ADVANCE one, and that is the gap the third instance of this family came
  -- through on 22 Aug: TRZ-WEB-OPS's suite ran DepartAirport on 000998 (at_airport -> departed,
  -- one-way) while the mobile suite needed the same LR at_airport for its three ConfirmAirlineWeight
  -- cases. Nothing collided at seed time - one file created it, exactly as the rule requires - and
  -- the two suites passed only because vitest interleaves files by default. Run them in file order
  -- (--no-file-parallelism, which the clean-room now does) and three mobile cases failed every time.
  -- So the companion rule, at the same standing as the block registry:
  --   A suite may READ any LR and assert a REJECTION against any LR. Only ONE suite may ADVANCE a
  --   given LR's lifecycle state, and it is the suite that owns the block the number came from.
  -- Who advances what today:
  --   000940-000949  packages/domain/tests/invoiceService.integration.test.ts   (rolls back)
  --   000950-000955  packages/demo-api/portal.integration.test.ts
  --   000960-000969  packages/domain/tests/rateCardService.integration.test.ts  (rolls back)
  --   000956-000959  packages/domain/tests/svcNotifications.integration.test.ts
  --   000970-000982  packages/demo-api/opsDesktop.integration.test.ts
  --   000985-001003  packages/demo-api/demoApi.integration.test.ts
  --   001010-001024  packages/domain/tests/rptReports.integration.test.ts (it advances no LIFECYCLE
  --                  state at all: it rewrites `commodity` on one of its own LRs to prove the
  --                  incremental projector, and reads everything else)
  --   001004-001009  packages/domain/tests/fin2ArAndCreditNotes.integration.test.ts (it creates its
  --                  OWN invoices and LRs inside a transaction it rolls back, and only READS the
  --                  seeded 001004-001009 states; nothing it does survives the test)
  --   000983-000984  packages/domain/tests/docRoutes.integration.test.ts
  -- TRZ-DOC also writes DOCUMENTS (public.lr_documents rows) for every LR in the tenant, through
  -- POST /doc/backfill. That is not a lifecycle advance and no LR changes state, but it does flip
  -- public.portal_documents.available for the portal's own shipments, so the portal suite's P3 block
  -- was rewritten on 23 Aug to assert the SHAPE of the panel (four kinds; each row either has bytes
  -- or has a reason) rather than the count of missing documents, which was only ever true before
  -- this lane existed.
  -- A suite that needs a state another suite's fixture happens to be in takes a NEW number from its
  -- own block rather than borrowing: borrowing is invisible until the scheduler stops hiding it.
  -- The rule runs BOTH ways. A suite must not depend on state another suite PRODUCES either, which
  -- is the same order-dependence mirrored: svc's routing case read a pre-alert for AI-101, a master
  -- the seed deliberately leaves without a MAWB because the mobile suite's AssignMAWB case is what
  -- puts one on it. Run svc first and that case failed. Fixed 23 Aug by giving svc its own Delhi
  -- master. If a suite needs a precondition, seed it in its own lane file; do not inherit it from
  -- whichever suite happens to run earlier.
  -- A DYNAMIC pick is not an exemption, it is the same borrowing with the number hidden. svc chose
  -- its delivery fixture as "the lowest-numbered out_for_delivery LR", which resolved to 000953 - a
  -- PORTAL row - and delivered it; the portal suite asserts that LR still reads "Out for delivery"
  -- on its journey screen, and failed whenever svc ran first. Fixed 23 Aug by claiming 000956-000959
  -- and pinning to 000956. If a suite must select rather than name its fixture, constrain the query
  -- to its own block.
  -- The two suites that rewrite nothing (fin, com) create their fixtures inside a transaction they
  -- roll back, which is stronger still and is the pattern to prefer when the suite talks to Postgres
  -- directly. The demo-API suites are black-box over HTTP - the server holds its own connections, so
  -- an uncommitted fixture would be invisible to it - and they seed instead.
  --
  -- ORDER-INDEPENDENT IS NOT CONCURRENCY-SAFE. With the above settled, the five committing suites
  -- pass in any ORDER (verified 23 Aug by running them in reverse). Four things still make them
  -- unsafe to run CONCURRENTLY, which is why every db-touching vitest invocation in
  -- scripts/cleanroom-verify.sh passes --no-file-parallelism. Each is safe serially because it opens
  -- and closes its window inside a single test; each breaks if another suite runs during it:
  --   · demoApi DELETES volumetric_divisor.AIR_A2A, and opsDesktop DELETES lr.number_format, each
  --     restoring in a finally. Anything pricing a shipment or numbering an LR in that window 500s.
  --   · opsDesktop creates two LRs back to back and asserts the second number is the first plus one.
  --     portal and comRoutes draw from the same lr_number_sequences counter.
  --   · svcNotifications counts pre_alerts/dispatches/events with NO account filter and asserts the
  --     totals are unchanged across a processor run. Any concurrent event moves them.
  --   · comRoutes activates a deliberately ambiguous rate card for DEMO-C1 air_a2a MAA-DEL and
  --     deactivates it at the end of the same test. rateCardService prices exactly that lane.
  -- Do not drop --no-file-parallelism from those invocations without dealing with all four. The RPT
  -- invocation (clean-room step 8d) passes it too and runs LAST: it rebuilds the reporting projection
  -- before it asserts, so a suite still advancing LRs alongside it would be reprojected mid-run.
  --
  -- MAWB + FLIGHT NUMBER ALLOCATION. master_shipments is UNIQUE(account_id, flight_number) and every lane
  -- file guards its insert with `if not exists`, so a flight number claimed twice does not error -
  -- the FIRST creator wins and the second's version is silently discarded, exactly as with LR
  -- numbers. One instance happened, harmless only because nothing asserted on it: fin originally
  -- reused ops's AI-505 (today's MAA-BLR board row, no MAWB) meaning to describe a DIFFERENT master
  -- (last month's, flown, MAWB 098-77001122). ops is included first, so fin's insert silently never
  -- ran and 000941/000942 sat on a flight that had not left rather than one that flew last month -
  -- no ATD/ATA, no MAWB, and so no PRE_ALERT_GENERATED from the cross-lane invariant below either.
  -- Fixed 23 Aug: fin now claims AI-406, its own. Who creates what:
  --   AI-101 · 6E-332          base   (AI-101 is seeded with NO MAWB on purpose: the mobile suite's
  --                                    AssignMAWB case is what assigns one, and asserts it is first)
  --   AI-202 · AI-505 · 6E-336 ops
  --   AI-717                   svc    (its own Delhi master, MAWB 098-30011122, claimed 23 Aug)
  --   AI-406 · 6E-7234         fin    (AI-406 claimed 23 Aug, replacing a silent collision with
  --                                    ops's AI-505 - see above)
  --   MAS-901 · MAS-902        mas    · NOT SEEDED. Created at RUN time by
  --                                     packages/domain/tests/masMasterShipments.integration.test.ts,
  --                                     which owns them and everything it puts on them.
  --   (none)                   rpt    · its air_a2a fixtures ride an EXISTING master that carries no
  --                                     MAWB, chosen at seed time. Assigning a MAWB is what generates
  --                                     a pre-alert, so a lane that invents a master with one hands
  --                                     the invariant at the end of this file a state to reason about
  --                                     that it did not create.
  --
  -- MAWB NUMBERS are a second shared namespace on the same row, with a partial unique index of their
  -- own (master_shipments_account_mawb_uniq). Claimed 23 Aug by TRZ-MAS, because until then they
  -- were four literals in four files with nothing saying so:
  --   098-44556677  6E-332   base  · assigned in this file, after its LRs exist
  --   098-44556600  6E-336   ops   · assigned at the foot of seed-demo-ops.sql
  --   098-30011122  AI-717   svc   · assigned at the foot of seed-demo-svc.sql
  --   098-77001122  AI-406   fin   · assigned in seed-demo-fin.sql, above its cost-line loop
  --   312-55667788  6E-7234  fin   · same call site
  --   098-12345678  AI-101   NOT SEEDED · the mobile suite assigns it at RUN time
  --                          (packages/demo-api/demoApi.integration.test.ts) and asserts it is the
  --                          first assignment, so no seed may put a MAWB on AI-101.
  --   098-99999999           NOT SEEDED · the mobile suite's "a different MAWB is refused" probe.
  --   098-10020001-02        NOT SEEDED · assigned at RUN time by
  --                          packages/domain/tests/masMasterShipments.integration.test.ts onto its
  --                          own MAS-901 / MAS-902. 098-10020003-09 are reserved to that suite;
  --                          098-10020010+ was used for the browser evidence in
  --                          docs/evidence/2026-08-23-master-shipments/.
  -- Next free seed block: 098-90000000 upward. And since 23 Aug a MAWB may not be INSERTED at all:
  -- migration 090 refuses it, and public.trz_seed_assign_mawb is the seed's way in. That is what
  -- makes the "A MAWB IMPLIES A PRE-ALERT" block at the foot of this file an ASSERTION rather than
  -- a repair - the state it used to fix is now unreachable.
  --
  -- CUSTOMER CODE + PO NUMBER ALLOCATION REGISTRY (added by TRZ-RPT, wave 3). A blanket PO carries a
  -- BALANCE, which makes it a shared namespace with STATE: `spend_authorisations` allows exactly ONE
  -- ACTIVE authorisation per customer, and packages/domain/tests/invoiceService.integration.test.ts
  -- asserts the exact opening balance of both FIN POs and then drives one of them to exhaustion. A
  -- second lane drawing on the same PO is therefore not a collision on a name but on a NUMBER, and it
  -- shows up only on the merged tree - seven FIN tests, 23 Aug. Bring your own customer and your own PO.
  --   DEMO-C1 Adyar Gearworks  [base]     · PO-SI-2026-014 Rs 20,000  [fin]
  --   DEMO-C2 Southern Textiles  [fin]      · PO-ST-2026-009 Rs 8,000   [fin]
  --   DEMO-C3 Coastal Polymers   [portal]   · PO-CP-2026-021            [doc]
  --   DEMO-C4 Kaveri Instruments [portal]   · (no PO)
  --   DEMO-C5 Palar Valley       [rpt]      · PO-BF-2026-021 Rs 20,000  [rpt]
  --   DEMO-C6 Salem Steel        [rpt]      · PO-SS-2026-007 Rs 8,000   [rpt]
  --   DEMO-C7 Nilgiri Precision  [fin2]     · PO-NP-2026-031 Rs 60,000  [fin2]  · has an ACCOUNT of
  --           its own and a portal login ('nilgiri'), because P4 has nothing to show a customer that
  --           cannot sign in. ar.credit_days is overridden to 45 for this customer, so due_date is a
  --           configured fact in the demo rather than the registry default.
  --   OTH-C1  Other Tenant Customer [base, the other LSP]
  --   DEMO-C8 Vellore Auto Components Pvt Ltd [cus, wave 8] · NOT created by any seed file. It is
  --           created THROUGH THE PRODUCT by packages/domain/tests/cusCustomers.integration.test.ts,
  --           which is the point of AT-COM-002: before wave 8 the only way a customer could exist
  --           was a seed script. That suite creates it idempotently (it reuses the row if it is
  --           already there) and restores its GST identity and its status before it ends, so the
  --           file is re-runnable on one database. Its counterparty account is allocated at run
  --           time by public.trz_provision_counterparty_account and takes no slug from anybody.
  -- DEMO-C5, DEMO-C6 and OTH-C1 deliberately keep NO GST identity: they are the fixture proving the
  -- tax-invoice generator refuses a recipient without a GSTIN (TRZ-GST, wave 7, which created no
  -- customer of its own).
  -- Next free: DEMO-C9. Each new customer needs an ACCOUNT of its own: customer_account_id is NOT
  -- NULL and UNIQUE per (lsp_account_id, customer_account_id). A lane may add a PO for a customer
  -- that has none (TRZ-DOC did, for DEMO-C3); it may not draw on one another lane's suite measures.
  --
  -- CUSTOMER MUTATION OWNERSHIP (added by TRZ-CUS, wave 8). The block registry above governs who may
  -- CREATE a customer code. Wave 8 is the first wave that can CHANGE a customer - rename it, correct
  -- its GST identity, deactivate it - so it needs the second half, on the same footing as LR
  -- MUTATION OWNERSHIP and ROLE MUTATION OWNERSHIP above and for the same reason: a suite that
  -- deactivates a customer another suite invoices breaks that suite somewhere else entirely.
  --   · packages/domain/tests/cusCustomers.integration.test.ts may mutate ONLY DEMO-C8, and puts its
  --     identity and status back in afterAll.
  --   · Every REFUSAL it probes is aimed at a customer it does not own on purpose (DEMO-C1's delete,
  --     DEMO-C1's code, DEMO-C1's GSTIN): a refusal that lands leaves no state to restore.
  --   · DEMO-C5 is READ by that suite as the no-GST-identity fixture. It is not written.
  --   · packages/demo-api/customerMaster.integration.test.ts (TRZ-031) creates ONE customer of its own, code
  --     TRZ031-<run suffix>, edits only that one, and removes it and its counterparty account in afterAll.
  --
  -- INVOICE NUMBER ALLOCATION REGISTRY (added by TRZ-RPT, wave 3). `public.next_invoice_seq()` is the
  -- RUNTIME allocator and is a shared namespace on exactly the same footing as the ones above. A SEED
  -- that CALLS it advances the counter in an order nobody controls, so seeds take a RESERVED BLOCK and
  -- never call the allocator. Since 22 Oct 2026 the series is <prefix>/{fy}/{seq6} (BLI/26-27/009001,
  -- 16 characters: the GST limit), and seed-demo-fin2.sql, the last file to seed an invoice, SETS the
  -- counter to the highest seeded value, so the next invoice issued continues after it:
  --   009001-009005 [26-27]  rpt     · seed fixtures (created in seed-demo-rpt.sql)
  --   009006-009010 [26-27]  fin2    · seed fixtures (created in seed-demo-fin2.sql)
  --   009011 onwards         runtime · issued by next_invoice_seq(); counter seeded at 9010
  -- Next free reserved block, for a seed that must add an invoice: take it from 009011 and raise the
  -- counter in seed-demo-fin2.sql (it is a greatest(), so a later higher value is never undone).
  --
  -- CREDIT NOTE NUMBER ALLOCATION REGISTRY (added by TRZ-FIN2, wave 5). public.next_credit_note_seq()
  -- (migration 017) is a SECOND runtime allocator on exactly the same footing as the invoice one, and
  -- deliberately a separate counter: sharing the invoice sequence would put gaps in the invoice
  -- series, which the GST consecutive-serial rule forbids. Same policy, same continuation rule:
  --   009001       [26-27]   fin2    · the one seeded credit note (created in seed-demo-fin2.sql)
  --   009002 onwards         runtime · issued by next_credit_note_seq(); counter seeded at 9001
  --
  -- PHONE ALLOCATION REGISTRY. field_personas has UNIQUE(account_id, phone) and four seed files
  -- hand out numbers, so a lane that picks a taken one fails the seed (it did, 22 Aug, twice).
  -- Claim the NEXT free number here when you add a persona, and say so in your own file:
  --   +919840012345 ravi (driver)  · +919840012346 anita (airport) · +919840012347 suresh (delivery)
  --   +919840012348 ops   [svc]    · +919840012349 priya  [ops]    · +919840012350 meena  [fin]
  --   +919000000001 maya (other tenant) · +919000000002 other_ops [svc, other tenant]
  --   +919840012351 kavitha [com, the commercial/pricing desk]
  --   TRZ-DOC claims none: documents are generated by the existing ops and finance seats (priya, meena).
  --   +919840012352 deepa  [plt, the management seat] · +919840012353 raghav [plt, the accounts seat]
  --   +919840012354 bala · +919840012355 nithya  [rol, the two seats that lane may re-seat]
  --   +919840012356 · +919840012357  [rol, RESERVED: an invited person who accepts becomes a member
  --                                   and, if they are a field seat, needs a number]
  --   +919840012358 selvam  [flt, the driver whose record and handset start disconnected]
  --   +919840012359 · +919840012360 · +919840012361  [flt, RESERVED: a driver given a handset
  --                                   through the Fleet screen needs a number, and the evidence
  --                                   walkthrough creates one]
  -- Next free: +919840012362.  (TRZ-PORTAL claims none: its two customer logins are WEB sessions
  -- Next free: +919840012358.  TRZ-CUS (wave 8) claims NONE: a customer is not a person with a
  -- handset, and the two seats its screens are proved against - deepa (management) and priya
  -- (operations) - already exist. (TRZ-PORTAL claims none: its two customer logins are WEB sessions
  -- under DEC-19, signed in by username + secret, so they take no number from this registry.
  -- TRZ-RPT claims none either: reports are read by the ops, finance and commercial seats that
  -- already exist, and which role may see which report is AT-PLT-014, not a seed's decision.)
  --
  -- DEMO_USERNAME ALLOCATION REGISTRY. field_personas has a GLOBAL unique on demo_username, so it
  -- is a shared namespace on the same footing as the two above.
  --   ravi · anita · suresh [base]  ·  maya · other_ops [base/svc, other tenant]
  --   ops [svc]  ·  priya [ops]  ·  meena [fin]  ·  kavitha [com]  ·  coastal · kaveri [portal]
  --   nilgiri [fin2, the DEMO-C7 portal login; a WEB session, so it takes no phone number either]
  --   deepa · raghav [plt, the management and accounts seats the demo never had]
  --   bala · nithya [rol, the two field hires that lane owns and may re-seat]
  --   selvam [flt, the driver record and the handset identity that start as two unlinked halves]
  --   TRZ-DOC claims none.
  --
  -- ROLE ASSIGNMENT REGISTRY (added by TRZ-PLT, wave 5). accounts_memberships.account_role is a
  -- shared namespace with STATE on exactly the same footing as the four above, and it had no
  -- registry until now: two files setting one person's role means the later include silently wins,
  -- which is the wave-1 `priya` defect in a different table. One file assigns a given person, and
  -- for every persona-bearing demo user that file is scripts/seed-demo-plt.sql:
  --   plt   ravi (lsp_driver) · anita (lsp_airport_staff) · suresh (lsp_delivery_staff)
  --         priya · ops · other_ops (lsp_operations_manager) · maya (lsp_delivery_staff)
  --         deepa (lsp_management) · raghav (lsp_accounts)   <- the two it creates
  --   fin   meena   (lsp_billing_specialist, created there and LEFT THERE: FIN's 37 tests assert
  --                  against that seat, and lsp_accounts is a new role beside it, not a rename)
  --   com   kavitha (lsp_account_manager)
  --   base  the two account owners (owner); portal's coastal/kaveri hold `owner` on their OWN
  --         accounts and no membership on the LSP's at all (ADR-013)
  --   rol   bala (lsp_driver) · nithya (lsp_airport_staff)   <- the two it creates
  --   flt   selvam (lsp_driver)                              <- the one it creates
  -- A lane may CREATE a person with a role. It may not RE-ASSIGN one another file created.
  --
  -- ROLE MUTATION OWNERSHIP (added by TRZ-ROL, wave 7). The registry above governs who may CREATE a
  -- person's role. TRZ-ROL is the first lane whose SUBJECT is changing one, so it needs the second
  -- half, on the same footing as LR MUTATION OWNERSHIP above and for the same reason: a suite that
  -- re-seats somebody another suite asserts against breaks that suite somewhere else entirely.
  --   · packages/domain/tests/rolNegativePaths.integration.test.ts may re-seat ONLY bala and
  --     nithya, and puts them back before it ends, so the file is re-runnable on one database.
  --   · Every REFUSAL it probes is aimed at a seat it does not own on purpose - a refusal that
  --     lands leaves no state to restore, and aiming refusals at other lanes' fixtures is the only
  --     safe way to prove the refusal is about the ROLE and not about the person.
  --
  -- DOCUMENT MUTATION OWNERSHIP (added by TRZ-DOC10, wave 10). public.lr_documents is a shared
  -- namespace with STATE for the same reason the three above are: packages/domain/tests/
  -- docRoutes.integration.test.ts asserts the exact SET of kinds held against an LR, and the portal
  -- projection advertises one document per kind per shipment. AT-SVC-014 added the first route that
  -- lets a document arrive without being generated, so the rule needs stating before a second lane
  -- uses it:
  --   · packages/domain/tests/docUpload.integration.test.ts may upload against BLIS/MAA/26/000983
  --     (TRZ-DOC's own block) and against the `lr` slot of ONE portal shipment, and it deletes every
  --     row it wrote in afterAll - through a direct pg connection, because `authenticated`
  --     deliberately holds no DELETE grant on the table and the suite does not ask for one. It
  --     asserts the deletion afterwards, so a failed cleanup fails the suite rather than the next one.
  --   · It ADVANCES no LR. An upload changes no shipment state, which is why it needs no entry in
  --     the LR MUTATION OWNERSHIP list above - only this one.
  --   · It runs LAST in scripts/cleanroom-verify.sh (step 8n). Any suite that COUNTS documents must
  --     run before it, because during it the count is temporarily higher by design.

  -- FLEET MUTATION OWNERSHIP (added by TRZ-FLT, wave 8). public.drivers and public.vehicles are
  -- shared namespaces WITH STATE - is_active decides whether /ops/pickers offers a row, and
  -- drivers.user_id decides which handset a lorry receipt belongs to. Same rule, third table:
  --   · packages/domain/tests/fltFleet.integration.test.ts may create, link, unlink, deactivate
  --     and reactivate ONLY the driver `Selvam R`, the persona `selvam` and the vehicle
  --     `TN 09 CF 7781`, and restores all three before it ends.
  --   · It touches NEITHER `Ravi K` (13 lorry receipts, 6 recorded events, and the seat two
  --     suites sign in as) nor `Murugan T` nor `bala` (ROL's) nor any vehicle another lane
  --     seeded. Deactivating a driver now also retires their handset identity, so a lane that
  --     deactivated somebody else's fixture would break that lane's SIGN-IN, not just its rows.
  -- DEC-19 demo sign-in: one mobile number per persona (E.164); production = Supabase phone auth
  update public.field_personas set phone='+919840012345' where demo_username='ravi'   and phone is null;
  update public.field_personas set phone='+919840012346' where demo_username='anita'  and phone is null;
  update public.field_personas set phone='+919840012347' where demo_username='suresh' and phone is null;
  update public.field_personas set phone='+919000000001' where demo_username='maya'   and phone is null;
  raise notice 'DEMO SEED: team=% other=% LRs=%', v_team, v_other, (select count(*) from public.house_records where account_id=v_team);
end $$;

-- WEB-OPS lane (the ops desktop): ops persona, ASM-10 numbering, board thresholds, three more
-- flights, the lifecycle LRs the commands act on, and the booking inbox. Own file, one include.
\ir seed-demo-ops.sql

-- SVC lane (notifications): ops personas, contacts, configs, tenant finance contact. Own file, included here so one command seeds everything.
\ir seed-demo-svc.sql
-- TRZ-FIN lane fixtures (go-live criterion 3: the invoice chain). Own file so the wave-1
-- lanes do not collide here; idempotent, and it re-derives its own ids.
\ir seed-demo-fin.sql
-- TRZ-COM lane fixtures (the rate catalogue: customer rate cards, the partner network and its
-- buy rates, and the commercial seat that maintains them). AFTER fin, because it reads the
-- DEMO-C2 customer and the charge-code catalogue that file establishes - and because fin's
-- charge-line loop prices every LR that has no lines, so a house record created before it would
-- be priced by the seed rather than by a rate card. This file creates no house record at all.
\ir seed-demo-com.sql

-- TRZ-PORTAL lane (go-live criterion 4: the customer portal). Two customers WITH ACCOUNTS OF THEIR
-- OWN, their shipments (000950-000955), one open and one converted portal booking, the POD bytes,
-- and the customer-safe projection built from all of it. Own file, one include.
\ir seed-demo-portal.sql

-- TRZ-DOC lane (the three document generators the portal had to apologise for). AFTER portal,
-- because it completes the PORTAL customers with what a printed tax invoice needs and could not
-- exist before their LRs do: recipient GSTIN/PAN, the sell-side charge lines fin's loop ran too
-- early to give them, and a blanket PO. Creates no LR number, no phone and no demo_username.
\ir seed-demo-doc.sql

-- TRZ-RPT lane (go-live criterion 5: the 13 reports). The invoices and PO drawdowns nothing else in
-- the seed creates — FIN generates both inside transactions that roll back — plus the fifteen priced
-- and costed LRs (001010-001024) behind them, and the reporting projection built from all of it.
-- LAST of the lane includes - after TRZ-DOC too, because DOC completes the portal customers with
-- sell-side charge lines and a blanket PO, and this file's Gross Profit and PO Utilisation figures
-- are built from whatever exists when it runs. It reads every earlier lane's fixtures and adds none
-- of its own to theirs. Own file, one include.
\ir seed-demo-rpt.sql

-- TRZ-FIN2 lane (go-live criterion 3's remainder: provision and AR tracking, credit notes, and the
-- customer's finance view). LAST, after RPT, for two reasons that both matter: it takes the LR block
-- BELOW the counter RPT advances, so it must not run before RPT sets it; and its own reporting rows
-- are projected by the RPT suite's rebuild, which reads whatever exists when it runs. Creates its own
-- customer (DEMO-C7, with an account and a portal login), its own blanket PO, six LRs, five invoices
-- in the reserved block, the submission lifecycle on all five, receipts through the real guard, and
-- one credit note that reverses an invoice in full. Own file, one include.
\ir seed-demo-fin2.sql

-- TRZ-PLT lane (the five domestic operational roles as REAL platform roles). GENUINELY last of the
-- lane includes: both it and TRZ-FIN2 asked to be last, and this one has to be, because it moves
-- every persona onto the role its job is and then asserts none is left resting on a demo value —
-- including `nilgiri`, which the FIN2 file above creates. Formerly described as LAST of the lane
-- includes, after RPT, because it MOVES seven existing people off the platform default `member`
-- and onto the role their job is; every earlier file creates its persona rows against whatever
-- role exists at the time. It also adds the two seats the demo has never had (management and
-- accounts) and asserts, before this file ends, that no active field persona is left resting on a
-- demo value rather than a platform role. Creates no LR, no flight, no customer, no PO, no invoice.
\ir seed-demo-plt.sql

-- TRZ-GST lane (AT-COM-001: the customer's GST identity as REAL columns). AFTER every lane include,
-- because it promotes what fin (DEMO-C1/C2), doc (DEMO-C3/C4) and fin2 (DEMO-C7) wrote into
-- customer_relationships.customer_data onto public.customer_tax_identities. Creates NOTHING of its
-- own - no customer, no LR, no phone, no invoice - so it claims nothing from the registries above.
-- Placed here rather than inside those files because a value written in two places drifts: they
-- remain the producer, this is the promoter, and the promotion is the same function migration
-- dom071 runs on a database that already exists.
\ir seed-demo-gst.sql
-- TRZ-ROL lane (role management and invitations, AT-PLT-013). AFTER seed-demo-plt.sql, and the
-- position is the claim: PLT's file ends by asserting that no active field persona rests on a demo
-- value rather than a platform role, so anything created after it must leave that true. This file
-- creates two field hires the ROL suite may move between seats without touching a seat any other
-- lane asserts against, and re-asserts the same drift invariant before it ends. Creates no LR, no
-- customer, no PO, no invoice; claims two phone numbers and two demo usernames.
\ir seed-demo-rol.sql
-- TRZ-FLT lane (driver and vehicle management, AT-OPS-015). AFTER seed-demo-rol.sql, and for the
-- same reason that file gives: PLT's include ends by asserting that no active field persona rests
-- on a demo value rather than a platform role, and this file creates a membership and a persona,
-- so it must leave that true - which it re-asserts before it ends. It creates one driver record,
-- one vehicle and one seat, DELIBERATELY leaving the driver record and the handset unlinked so the
-- Fleet screen can be shown joining them; that is the state dom093's census exists to find, planted
-- on a fixture this lane owns rather than repaired on one it does not. Creates no LR, no customer,
-- no PO, no invoice; claims four phone numbers and one demo username.
\ir seed-demo-flt.sql

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- A MAWB IMPLIES A PRE-ALERT. Runs LAST, after every lane file, because it is a cross-lane
-- invariant rather than any one lane's fixture: assigning a MAWB is what GENERATES the pre-alert,
-- so a master shipment that carries a MAWB with no MAWB_ASSIGNED event, or an LR on it with no
-- PRE_ALERT_GENERATED, is a state the running system cannot produce. SVC's DSR asserts it ("a row
-- with a MAWB carries a pre-alert reference"), and it broke twice on 22 Aug when a lane seeded a
-- MAWB directly: once for the ops 6E-336 fixture, once for the fin 000940 fixture.
--
-- UNTIL 23 AUGUST THIS BLOCK WAS A REPAIR. It went round after every lane file and wrote the
-- events those files' `insert ... mawb_number` had not, which meant the invariant was a convention
-- maintained at the end rather than a property of the write. TRZ-MAS (AT-OPS-011) made the write
-- itself impossible - migration 090 refuses any INSERT or UPDATE of master_shipments.mawb_number
-- that did not come through public.assign_mawb / public.trz_seed_assign_mawb - so every seeded
-- MAWB now arrives with its events already written, by the same function the ops desk calls.
--
-- WHAT IS LEFT IS THE CHECK, plus one thing that is genuinely a different state. The first half
-- tops up an LR that was LINKED to a MAWB-carrying master AFTER that master's assignment: the
-- LINKING, not the assigning, is what leaves it, and seven seeded LRs are in it on every build -
-- 000952, 000953, 000954 (portal), 000956, 000958 (svc), 000976, 000978 (ops), all put onto 6E-332 by
-- files included after this one. That is a real gap in LinkToMaster (packages/demo-api/routes/ops.ts
-- moves an LR onto a flight and emits LR_LINKED_TO_MASTER, but does not generate the pre-alert the
-- flight's MAWB implies) and it is named here rather than papered over; closing it is a decision
-- about that command, not about this seed. The second half RAISES: after migrations 089-090 a
-- master carrying a MAWB with no MAWB_ASSIGNED event is unreachable, so a build that produces one
-- has a defect somebody needs to see, not a repair somebody needs to run.
do $$
declare v_topup int; v_orphans int; v_lrs int; v_mawbs int;
begin
  -- (1) an LR linked after its master's MAWB was assigned. emit_domain_event, not a bare insert:
  -- the outbox row is what the processor drains, and an event without one is invisible to it.
  select count(*) into v_topup
    from public.house_records h
    join public.master_shipments m on m.id = h.master_shipment_id
   where m.mawb_number is not null
     and not exists (select 1 from public.domain_events e
                     where e.entity_id = h.id and e.event_type = 'PRE_ALERT_GENERATED');
  if v_topup > 0 then
    perform public.emit_domain_event(h.account_id, 'lr', h.id, 'PRE_ALERT_GENERATED',
              jsonb_build_object('mawb', m.mawb_number, 'linked_after_assignment', true),
              'system', null, extensions.uuid_generate_v4())
       from public.house_records h
       join public.master_shipments m on m.id = h.master_shipment_id
      where m.mawb_number is not null
        and not exists (select 1 from public.domain_events e
                        where e.entity_id = h.id and e.event_type = 'PRE_ALERT_GENERATED');
  end if;

  -- (2) THE ASSERTION. public.trz_mawb_without_event (migration 090) is the same question asked as
  -- a view, and it is what the master shipment screen reads.
  select count(*) into v_orphans from public.trz_mawb_without_event;
  if v_orphans > 0 then
    raise exception 'PRE-ALERT INVARIANT: % master shipment(s) carry a MAWB that no MAWB_ASSIGNED event explains. A seed must assign a MAWB with public.trz_seed_assign_mawb, never as a column.', v_orphans;
  end if;

  select count(*) into v_lrs from public.house_records h
    join public.master_shipments m on m.id = h.master_shipment_id where m.mawb_number is not null;
  select count(distinct e.entity_id) into v_mawbs from public.domain_events e
   where e.event_type = 'PRE_ALERT_GENERATED';
  raise notice 'PRE-ALERT INVARIANT: % LR(s) carry a MAWB, % have a pre-alert event, % topped up, % masters with a MAWB and no event',
    v_lrs, v_mawbs, v_topup, v_orphans;
end $$;
