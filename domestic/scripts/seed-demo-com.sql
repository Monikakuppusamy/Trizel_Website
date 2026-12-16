-- TRZ-COM LANE DEMO SEED · included by scripts/seed-demo.sql (one `\ir` line, after the FIN one).
--
-- What it adds: the RATE CATALOGUE, and nothing else.
--   · two customer rate cards (one per demo customer, one per air service mode) with the lines
--     that make the precedence rules visible in real data: an exact-lane slab rate for MAA->DEL
--     alongside a wildcard per-kg fallback, a per-shipment pickup, a per-kg handling charge with
--     a minimum, and the Mathadi disbursement
--   · the partner network: one vendor of each of the four categories docs/01 §10 names, with
--     their contracted buy rates
--   · one commercial seat (kavitha) who is allowed to maintain them
--
-- WHAT IT DELIBERATELY DOES NOT ADD: house records. Wave 1 lost four merged clean-room runs to
-- seed files creating shipments other lanes then counted, and every LR this lane needs exists
-- only for the length of a test transaction (packages/domain/tests/rateCardService.integration
-- .test.ts creates BLIS/MAA/26/000960-000962 inside a transaction it rolls back). The catalogue
-- is inert for every other lane: five tables nobody else reads.
--
-- REGISTRY CLAIMS (see scripts/seed-demo.sql):
--   LR numbers  000960-000969  com   · created only inside rolled-back test transactions
--   phone       +919840012351  com   · kavitha, the commercial desk
--
-- Money is INTEGER PAISE. Rates below are INVENTED and Broekman-shaped; real Broekman rates are a
-- client obligation (docs/02 §7, R-11, NERV A-09) and arrive as a CSV import (AT-COM-018).
do $$
declare
  v_team uuid; v_other uuid; v_owner uuid; v_cust1 uuid; v_cust2 uuid;
  v_maa uuid; v_del uuid; v_bom uuid; v_carrier uuid;
  v_kavitha uuid;
  v_card1 uuid; v_card2 uuid; v_line uuid;
  v_air uuid; v_pickup uuid; v_delivery uuid; v_interbranch uuid; v_rate uuid;
begin
  v_team  := (select id from public.accounts where slug='broekman-demo');
  v_other := (select id from public.accounts where slug='other-lsp-demo');
  if v_team is null then
    raise exception 'seed-demo-com: the shared seed must run first (no broekman-demo account)';
  end if;
  v_owner   := (select primary_owner_user_id from public.accounts where id=v_team);
  v_cust1   := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C1');
  v_cust2   := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C2');
  v_maa     := (select id from public.locations where location_code='MAA');
  v_del     := (select id from public.locations where location_code='DEL');
  v_bom     := (select id from public.locations where location_code='BOM');
  v_carrier := (select id from public.carriers where carrier_code='AI');   -- the airline vendor flies Air India; seed-demo.sql adds the row
  if v_cust2 is null then
    raise exception 'seed-demo-com: DEMO-C2 is missing; seed-demo-fin.sql creates it and must run first';
  end if;

  -- ── The commercial seat. Its OWN person: the wave-1 post-mortem (docs/08, 22 Aug) is that two
  -- lanes inventing one user is how a role silently disappears behind ON CONFLICT DO NOTHING.
  -- lsp_account_manager is the role that actually carries rate_cards.create / rate_cards.edit /
  -- partners.manage on the platform's own role_permissions - the three permissions this lane's
  -- services demand for writing a card or a vendor. The membership is guarded on the MEMBERSHIP,
  -- not on the user, so a pre-existing user cannot leave the seat without its permissions.
  v_kavitha := coalesce((select id from auth.users where email='kavitha@svaan.local'),
                        tests.create_supabase_user('kavitha','kavitha@svaan.local'));
  if not exists (select 1 from public.accounts_memberships where user_id=v_kavitha and account_id=v_team) then
    insert into public.accounts_memberships (user_id, account_id, account_role) values (v_kavitha, v_team, 'lsp_account_manager');
  end if;
  -- Demo credentials kavitha/rates; phone +919840012351 (claimed in seed-demo.sql's registry).
  -- Guarded on the persona row itself; a phone already taken must FAIL here rather than be
  -- papered over, which is precisely how wave 1 lost a whole seed run without noticing.
  if not exists (select 1 from public.field_personas where account_id=v_team and demo_username='kavitha') then
    insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash, phone)
    values (v_team, v_kavitha, 'operations', 'Kavitha N', 'kavitha', encode(digest('rates','sha256'),'hex'), '+919840012351');
  end if;

  -- ─────────────────────────────────────────────────────────────────────────
  -- CARD 1 · Adyar Gearworks (DEMO-C1), airport-to-airport
  -- ─────────────────────────────────────────────────────────────────────────
  if not exists (select 1 from public.customer_rate_cards where account_id=v_team and card_code='RC-SI-2026-AIR') then
    insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode, effective_from, effective_to, approved_by, approved_at, notes, created_by)
    values (v_team, v_cust1, 'RC-SI-2026-AIR', 'Adyar Gearworks · domestic air A2A', 'air_a2a',
            current_date - 200, current_date + 165, v_owner, now() - interval '200 days',
            'Agreed rates. INVENTED demo data; real rates are a Broekman obligation (A-09).', v_owner);
  end if;
  v_card1 := (select id from public.customer_rate_cards where account_id=v_team and card_code='RC-SI-2026-AIR');

  -- FREIGHT · the exact lane MAA -> DEL, priced by IATA-style weight slabs.
  if not exists (select 1 from public.customer_rate_lines where rate_card_id=v_card1 and charge_code='FREIGHT' and origin_location_id=v_maa and destination_location_id=v_del) then
    insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, origin_location_id, destination_location_id, rate_basis, notes, created_by)
    values (v_team, v_card1, 'FREIGHT', v_maa, v_del, 'slab', 'Chennai to Delhi, agreed slabs', v_owner)
    returning id into v_line;
    insert into public.domestic_rate_weight_brackets (account_id, customer_rate_line_id, bracket_name, weight_from_kg, weight_to_kg, rate_paise, minimum_charge_paise) values
      (v_team, v_line, 'MIN',  0,   45,   9500, 150000),   -- under 45 kg: Rs 95.00/kg, minimum Rs 1,500.00
      (v_team, v_line, '+45',  45,  100,  7200, null),     -- Rs 72.00/kg
      (v_team, v_line, '+100', 100, 250,  6400, null),     -- Rs 64.00/kg
      (v_team, v_line, '+250', 250, null, 5900, null);     -- Rs 59.00/kg and above
  end if;

  -- FREIGHT · the wildcard fallback for every other lane on this card. Deliberately present so
  -- that "exact lane beats wildcard" is a rule you can see in the demo data, not only in a unit
  -- test: a MAA->DEL shipment prices from the slabs above, a MAA->BOM one from this line.
  if not exists (select 1 from public.customer_rate_lines where rate_card_id=v_card1 and charge_code='FREIGHT' and origin_location_id is null and destination_location_id is null) then
    insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, minimum_charge_paise, notes, created_by)
    values (v_team, v_card1, 'FREIGHT', 'per_kg', 8500, 200000, 'Any other lane: Rs 85.00/kg, minimum Rs 2,000.00', v_owner);
  end if;

  if not exists (select 1 from public.customer_rate_lines where rate_card_id=v_card1 and charge_code='PICKUP') then
    insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, notes, created_by)
    values (v_team, v_card1, 'PICKUP', 'per_shipment', 60000, 'Rs 600.00 per shipment, anywhere in Chennai', v_owner);
  end if;

  -- HANDLING · per kg but with a floor: the case where docs/01 §9 step 4's MAX() actually bites.
  if not exists (select 1 from public.customer_rate_lines where rate_card_id=v_card1 and charge_code='HANDLING') then
    insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, minimum_charge_paise, notes, created_by)
    values (v_team, v_card1, 'HANDLING', 'per_kg', 150, 35000, 'Rs 1.50/kg, minimum Rs 350.00', v_owner);
  end if;

  -- MATHADI · the disbursement. It is on the rate card because it is agreed, and it stays out of
  -- GP revenue because charge_tax_attributes says it is a disbursement (docs/01 §11, ADR-011).
  if not exists (select 1 from public.customer_rate_lines where rate_card_id=v_card1 and charge_code='MATHADI') then
    insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, notes, created_by)
    values (v_team, v_card1, 'MATHADI', 'per_shipment', 15000, 'Rs 150.00, paid on the customer''s behalf', v_owner);
  end if;

  -- ─────────────────────────────────────────────────────────────────────────
  -- CARD 2 · Southern Textiles (DEMO-C2), door-to-door
  -- ─────────────────────────────────────────────────────────────────────────
  if not exists (select 1 from public.customer_rate_cards where account_id=v_team and card_code='RC-ST-2026-D2D') then
    insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode, effective_from, effective_to, approved_by, approved_at, created_by)
    values (v_team, v_cust2, 'RC-ST-2026-D2D', 'Southern Textiles · domestic air D2D', 'air_d2d',
            current_date - 90, null, v_owner, now() - interval '90 days', v_owner);
  end if;
  v_card2 := (select id from public.customer_rate_cards where account_id=v_team and card_code='RC-ST-2026-D2D');

  if not exists (select 1 from public.customer_rate_lines where rate_card_id=v_card2 and charge_code='FREIGHT') then
    insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, minimum_charge_paise, notes, created_by)
    values (v_team, v_card2, 'FREIGHT', 'per_kg', 7800, 250000, 'Rs 78.00/kg, minimum Rs 2,500.00', v_owner);
  end if;
  if not exists (select 1 from public.customer_rate_lines where rate_card_id=v_card2 and charge_code='PICKUP') then
    insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, created_by)
    values (v_team, v_card2, 'PICKUP', 'per_shipment', 55000, v_owner);
  end if;
  if not exists (select 1 from public.customer_rate_lines where rate_card_id=v_card2 and charge_code='DELIVERY') then
    insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, created_by)
    values (v_team, v_card2, 'DELIVERY', 'per_shipment', 45000, v_owner);
  end if;

  -- ─────────────────────────────────────────────────────────────────────────
  -- PARTNER NETWORK · one vendor per docs/01 §10 category, with contracted buy rates.
  -- Buy rates are INTERNAL (CONF-07): nothing below may ever reach a customer-facing path.
  -- ─────────────────────────────────────────────────────────────────────────
  if not exists (select 1 from public.partner_vendors where account_id=v_team and vendor_code='AIRIND') then
    insert into public.partner_vendors (account_id, vendor_code, vendor_name, category, carrier_id, contact_email, created_by)
    values (v_team, 'AIRIND', 'National Air Cargo (per MAWB)', 'airline', v_carrier, 'cargo@airline-demo.local', v_owner);
  end if;
  v_air := (select id from public.partner_vendors where account_id=v_team and vendor_code='AIRIND');
  if not exists (select 1 from public.vendor_rates where vendor_id=v_air and cost_code='AIR_FREIGHT') then
    insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, effective_from, contract_reference, created_by)
    values (v_team, v_air, 'AIR_FREIGHT', 'slab', current_date - 180, 'CARGO-CONTRACT-2026-A', v_owner)
    returning id into v_rate;
    insert into public.domestic_rate_weight_brackets (account_id, vendor_rate_id, bracket_name, weight_from_kg, weight_to_kg, rate_paise, minimum_charge_paise) values
      (v_team, v_rate, 'MIN',  0,   45,   6000, 90000),
      (v_team, v_rate, '+45',  45,  100,  4600, null),
      (v_team, v_rate, '+100', 100, 250,  4100, null),
      (v_team, v_rate, '+250', 250, null, 3700, null);
  end if;

  if not exists (select 1 from public.partner_vendors where account_id=v_team and vendor_code='CCM') then
    insert into public.partner_vendors (account_id, vendor_code, vendor_name, category, contact_email, created_by)
    values (v_team, 'CCM', 'Chennai Cargo Movers', 'pickup_transport', 'ops@ccm-demo.local', v_owner);
  end if;
  v_pickup := (select id from public.partner_vendors where account_id=v_team and vendor_code='CCM');
  if not exists (select 1 from public.vendor_rates where vendor_id=v_pickup and cost_code='PICKUP_TRANSPORT') then
    insert into public.vendor_rates (account_id, vendor_id, cost_code, origin_location_id, rate_basis, rate_paise, effective_from, created_by)
    values (v_team, v_pickup, 'PICKUP_TRANSPORT', v_maa, 'per_shipment', 40000, current_date - 180, v_owner);
  end if;

  if not exists (select 1 from public.partner_vendors where account_id=v_team and vendor_code='MLM') then
    insert into public.partner_vendors (account_id, vendor_code, vendor_name, category, contact_email, created_by)
    values (v_team, 'MLM', 'Metro Last Mile', 'delivery_transport', 'dispatch@mlm-demo.local', v_owner);
  end if;
  v_delivery := (select id from public.partner_vendors where account_id=v_team and vendor_code='MLM');
  if not exists (select 1 from public.vendor_rates where vendor_id=v_delivery and cost_code='DELIVERY_TRANSPORT') then
    insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise, effective_from, created_by)
    values (v_team, v_delivery, 'DELIVERY_TRANSPORT', 'per_shipment', 45000, current_date - 180, v_owner);
  end if;

  -- The fourth category: interbranch. docs/01 §10 names it; the proposal does not (docs/15 row 4).
  if not exists (select 1 from public.partner_vendors where account_id=v_team and vendor_code='BLISIB') then
    insert into public.partner_vendors (account_id, vendor_code, vendor_name, category, created_by)
    values (v_team, 'BLISIB', 'BLIS interbranch (Hosur hub)', 'interbranch', v_owner);
  end if;
  v_interbranch := (select id from public.partner_vendors where account_id=v_team and vendor_code='BLISIB');
  if not exists (select 1 from public.vendor_rates where vendor_id=v_interbranch and cost_code='INTERBRANCH') then
    insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise, minimum_charge_paise, effective_from, created_by)
    values (v_team, v_interbranch, 'INTERBRANCH', 'per_kg', 800, 25000, current_date - 180, v_owner);
  end if;

  -- The OTHER tenant gets a card and a vendor of its own, so every isolation assertion is
  -- comparing "rows exist and are invisible" rather than "the table happens to be empty".
  if v_other is not null then
    if not exists (select 1 from public.customer_relationships where lsp_account_id=v_other and customer_code='OTH-C1') then
      insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
      values (v_other, v_other, 'Other Tenant Customer', 'OTH-C1');
    end if;
    if not exists (select 1 from public.customer_rate_cards where account_id=v_other and card_code='RC-OTH-2026') then
      insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode)
      select v_other, id, 'RC-OTH-2026', 'Other tenant card', 'air_a2a'
      from public.customer_relationships where lsp_account_id=v_other and customer_code='OTH-C1';
      insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise)
      select v_other, id, 'FREIGHT', 'per_kg', 9900 from public.customer_rate_cards where account_id=v_other and card_code='RC-OTH-2026';
    end if;
    if not exists (select 1 from public.partner_vendors where account_id=v_other and vendor_code='OTHAIR') then
      insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
      values (v_other, 'OTHAIR', 'Other tenant airline', 'airline');
      insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
      select v_other, id, 'AIR_FREIGHT', 'per_kg', 5000 from public.partner_vendors where account_id=v_other and vendor_code='OTHAIR';
    end if;
  end if;

  raise notice 'COM SEED: rate_cards=% rate_lines=% brackets=% vendors=% vendor_rates=%',
    (select count(*) from public.customer_rate_cards where account_id=v_team),
    (select count(*) from public.customer_rate_lines where account_id=v_team),
    (select count(*) from public.domestic_rate_weight_brackets where account_id=v_team),
    (select count(*) from public.partner_vendors where account_id=v_team),
    (select count(*) from public.vendor_rates where account_id=v_team);
end $$;
