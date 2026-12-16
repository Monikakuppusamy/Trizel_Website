-- FIN LANE DEMO SEED · included by scripts/seed-demo.sql (one `\ir` line at the end of it).
--
-- Everything go-live criterion 3 needs on top of the shared seed: the finance configuration and
-- supplier block, the docs/01 §13.2 SAC catalogue, sell and buy lines on every demo LR, three
-- POD-received LRs chosen to exercise both GST paths, two blanket POs, and the finance seat.
-- Idempotent throughout (`where not exists` / `on conflict do nothing`), so re-running the seed
-- adds nothing. Kept in its own file so the three wave-1 lanes do not collide in one seed
-- (nerv/SESSIONS.md rule 1); it re-derives its own ids rather than sharing the caller's variables.
--
-- Data is INVENTED and Broekman-shaped. The supplier GSTIN/PAN/CIN below are placeholders: real
-- identifiers are founder-supplied before any demo that shows an invoice.
do $$
declare
  v_owner uuid; v_team uuid; v_other uuid; v_cust1 uuid; v_cust2 uuid;
  v_maa uuid; v_blr uuid; v_carrier uuid; v_carrier_6e uuid; v_ms3 uuid; v_ms4 uuid;
  v_meena uuid; v_hr record; v_lr uuid;
begin
  v_team  := (select id from public.accounts where slug='broekman-demo');
  v_other := (select id from public.accounts where slug='other-lsp-demo');
  if v_team is null then
    raise exception 'seed-demo-fin: the shared seed must run first (no broekman-demo account)';
  end if;
  v_owner   := (select primary_owner_user_id from public.accounts where id=v_team);
  v_maa     := (select id from public.locations where location_code='MAA');
  v_blr     := (select id from public.locations where location_code='BLR');
  v_carrier    := (select id from public.carriers where carrier_code='AI');   -- AI flights; seed-demo.sql adds the row
  v_carrier_6e := (select id from public.carriers where carrier_code='6E');   -- 6E flights

  -- ── The second demo customer, which the shared seed has never actually created ──
  -- The shared seed's DEMO-C2 insert has never created a row. customer_relationships is
  -- UNIQUE(lsp_account_id, customer_account_id) and both demo customers point at the LSP account
  -- itself, so the second insert is silently dropped by ON CONFLICT DO NOTHING - leaving v_cust2
  -- null and four LRs (000985, 000998, 001002, 001003) with no billing customer, which cannot be
  -- invoiced. Southern Textiles gets its own account, which is what customer_account_id means.
  if not exists (select 1 from public.accounts where slug='southern-textiles-demo') then
    perform public.create_team_account('Southern Textiles Demo'::text, v_owner);
  end if;
  insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
  select v_team, (select id from public.accounts where slug='southern-textiles-demo'), 'Southern Textiles', 'DEMO-C2'
  where not exists (select 1 from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C2');
  v_cust1 := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C1');
  v_cust2 := (select id from public.customer_relationships where lsp_account_id=v_team and customer_code='DEMO-C2');

  -- Backfill for databases seeded before the DEMO-C2 fix above: those four LRs were written with
  -- a null billing customer and cannot be invoiced. No-op on a fresh build.
  update public.house_records set billing_customer_id = v_cust2, last_modified = now()
   where account_id = v_team and billing_customer_id is null
     and lr_number in ('BLIS/MAA/26/000985','BLIS/MAA/26/000998','BLIS/MAA/26/001002','BLIS/MAA/26/001003');

  -- ── FIN lane fixtures (criterion 3: invoice from LR data with correct GST). Three POD-received
  -- LRs the field suite never touches: one intra-state (TN -> TN, CGST+SGST) and a same-customer
  -- pair to Karnataka (IGST) whose POD dates fall in the PREVIOUS calendar month, for the
  -- consolidated invoice (ASM-06 calendar_month). Invented, Broekman-shaped.
  --
  -- The master this pair flies on used to be named AI-505, which collides with ops's own AI-505
  -- (seed-demo-ops.sql, today's MAA-BLR board row, no MAWB) - included BEFORE this file, so its
  -- `if not exists` wins and this insert silently never ran. 000941/000942 ended up on ops's AI-505
  -- instead of a flown-last-month, MAWB-assigned master as intended: no ATD/ATA, no MAWB, and so no
  -- PRE_ALERT_GENERATED event from the cross-lane invariant at the foot of seed-demo.sql either. No
  -- test asserted on any of that, which is exactly why it went unnoticed rather than why it was
  -- harmless - see FLIGHT NUMBER ALLOCATION below. Renamed to AI-406, a number no other lane claims.
  v_blr := (select id from public.locations where location_code='BLR');
  if not exists (select 1 from public.master_shipments where account_id=v_team and flight_number='AI-406') then
    -- 23 Aug (TRZ-MAS, AT-OPS-011): no mawb_number here; migration 090 refuses an insert carrying
    -- one. Both MAWBs are assigned below, through the command, once this file's LRs exist.
    insert into public.master_shipments (account_id, carrier_id, flight_number, origin_location_id, destination_location_id, mode, etd, atd, eta, ata)
    values (v_team, v_carrier, 'AI-406', v_maa, v_blr, 'air_d2d', date_trunc('month', now()) - interval '1 month' + interval '2 days 8 hours',
            date_trunc('month', now()) - interval '1 month' + interval '2 days 8 hours 20 minutes', date_trunc('month', now()) - interval '1 month' + interval '2 days 9 hours 30 minutes',
            date_trunc('month', now()) - interval '1 month' + interval '2 days 9 hours 25 minutes');
  end if;
  v_ms3 := (select id from public.master_shipments where account_id=v_team and flight_number='AI-406');
  if not exists (select 1 from public.master_shipments where account_id=v_team and flight_number='6E-7234') then
    insert into public.master_shipments (account_id, carrier_id, flight_number, origin_location_id, destination_location_id, mode, etd, atd, eta, ata)
    values (v_team, v_carrier_6e, '6E-7234', v_maa, null, 'air_d2d', now() - interval '3 days 6 hours', now() - interval '3 days 5 hours 50 minutes',
            now() - interval '3 days 4 hours 40 minutes', now() - interval '3 days 4 hours 45 minutes');
  end if;
  v_ms4 := (select id from public.master_shipments where account_id=v_team and flight_number='6E-7234');
  -- intra-state: Chennai -> Madurai, Tamil Nadu both ends (CGST 9% + SGST 9%)
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignor_gstin,
      consignee_name, consignee_address, consignee_pin, consignee_gstin, mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity, picked_up_at, delivered_at, recipient_name, pod_received_at)
  select v_team, 'BLIS/MAA/26/000940', v_ms4, v_cust1, 'Adyar Gearworks Pvt Ltd', 'Plot 14, Ambattur Industrial Estate, Chennai', '600058', '33AAAAA0000A1Z5',
      'Pandian Auto Components', 'Kappalur Industrial Estate, Madurai', '625008', '33BBBBB1111B1Z8', 'air_d2d', 'to_be_billed', 'pod_received', 'Tamil Nadu', 'Tamil Nadu', v_maa, null,
      3, 48, 48, 48, 48, 'Automotive components', now() - interval '3 days 10 hours', now() - interval '2 days 2 hours', 'S Pandian', now() - interval '1 day 20 hours'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000940');
  -- the consolidated pair: same customer, same route (TN -> Karnataka), POD received last month
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignor_gstin,
      consignee_name, consignee_address, consignee_pin, consignee_gstin, mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity, sfr_number, picked_up_at, delivered_at, recipient_name, pod_received_at)
  select v_team, 'BLIS/MAA/26/000941', v_ms3, v_cust1, 'Adyar Gearworks Pvt Ltd', 'Plot 14, Ambattur Industrial Estate, Chennai', '600058', '33AAAAA0000A1Z5',
      'Garden City Motors', 'Whitefield, Bengaluru', '560066', '29CCCCC2222C1Z6', 'air_d2d', 'to_be_billed', 'pod_received', 'Tamil Nadu', 'Karnataka', v_maa, v_blr,
      10, 118, 120, 120, 120, 'Automotive components', 'SFR-26-0417',
      date_trunc('month', now()) - interval '1 month' + interval '1 day 9 hours', date_trunc('month', now()) - interval '1 month' + interval '3 days 11 hours', 'K Venkatesh',
      date_trunc('month', now()) - interval '1 month' + interval '3 days 16 hours'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000941');
  insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignor_address, consignor_pin, consignor_gstin,
      consignee_name, consignee_address, consignee_pin, consignee_gstin, mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, airline_confirmed_weight, chargeable_weight, commodity, picked_up_at, delivered_at, recipient_name, pod_received_at)
  select v_team, 'BLIS/MAA/26/000942', v_ms3, v_cust1, 'Adyar Gearworks Pvt Ltd', 'Plot 14, Ambattur Industrial Estate, Chennai', '600058', '33AAAAA0000A1Z5',
      'Garden City Motors', 'Whitefield, Bengaluru', '560066', '29CCCCC2222C1Z6', 'air_d2d', 'to_be_billed', 'pod_received', 'Tamil Nadu', 'Karnataka', v_maa, v_blr,
      6, 80, 80, 80, 80, 'Automotive components',
      date_trunc('month', now()) - interval '1 month' + interval '1 day 9 hours', date_trunc('month', now()) - interval '1 month' + interval '6 days 12 hours', 'K Venkatesh',
      date_trunc('month', now()) - interval '1 month' + interval '6 days 17 hours'
  where not exists (select 1 from public.house_records where account_id=v_team and lr_number='BLIS/MAA/26/000942');
  -- customer references the driver captured at pickup (printed on the invoice: docs/01 §14)
  insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
  select v_team, hr.id, 'SI/2026/' || right(hr.lr_number, 4), '4' || right(hr.lr_number, 4) || '8812345', '{}', '{}'
  from public.house_records hr where hr.account_id=v_team and hr.lr_number in ('BLIS/MAA/26/000940','BLIS/MAA/26/000941','BLIS/MAA/26/000942')
    and not exists (select 1 from public.lr_customer_refs r where r.house_record_id=hr.id);


  -- packages and an LR_CREATED event for the LRs added above, matching what the shared seed does
  -- for its own (it has already run by the time this file is included)
  insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm, packaging)
  select hr.account_id, hr.id, coalesce(hr.declared_pieces,1), 60, 40, 40, 'Carton' from public.house_records hr
  where hr.account_id=v_team and not exists (select 1 from public.lr_packages p where p.house_record_id=hr.id);
  for v_lr in select id from public.house_records where account_id=v_team loop
    if not exists (select 1 from public.domain_events where entity_id=v_lr and event_type='LR_CREATED') then
      insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload)
      values (v_team, 'lr', v_lr, 'LR_CREATED', 'system', '{"seed":true}'::jsonb);
    end if;
  end loop;

  -- ── the two MAWBs, through the command (TRZ-MAS, AT-OPS-011) ───────────────────────────────
  -- Here, and not in the two inserts above, for one reason: assigning a MAWB generates a pre-alert
  -- and a pre-alert names the LRs on the flight, so it can only be done once 000940-000942 exist.
  -- It must also stay ABOVE the cost-line loop below, which reads master_shipments.mawb_number
  -- into lr_cost_lines.vendor_reference ("Airline (per MAWB)").
  perform public.trz_seed_assign_mawb(v_team, v_ms3, '098-77001122', null,
    date_trunc('month', now()) - interval '1 month' + interval '2 days 5 hours');
  perform public.trz_seed_assign_mawb(v_team, v_ms4, '312-55667788', null, now() - interval '3 days 9 hours');

  -- Finance config (migration 011): GST default rate, invoice numbering, ASM-04..08 values. Idempotent.
  -- Since migration 096 these two are no-ops: seed-demo.sql provisions both tenants through
  -- public.trz_provision_tenant() before this file is included. Kept so this file still reads as
  -- self-contained, and so it keeps failing loudly if the provisioning call is ever removed.
  perform public.seed_default_finance_config(v_team);
  perform public.seed_default_finance_config(v_other);
  -- THE DOCUMENT SERIES IS TENANT DATA, and DO UPDATE says so. 'BLIS' is Broekman's own series.
  -- Until migration 096 it was the shipped default in two places - the TypeScript registry
  -- (packages/domain/src/finConfig.ts) and, worse because it lands in the database and gets
  -- printed on a tax invoice, seed_default_finance_config itself. A second tenant provisioned
  -- today was issuing invoices numbered BLIS/INV/… under its own GSTIN. The product default is
  -- now 'INV/{fy}/{seq5}' / 'CRN/{fy}/{seq5}'; Broekman's prefix is this tenant's row.
  --
  -- 22 Oct 2026 · THE GST LIMIT. CGST Rule 46(b) and the e-invoice portal allow a document number of at
  -- most SIXTEEN characters (letters, digits, "/" and "-"). The first series here, BLIS/INV/{fy}/{seq5},
  -- rendered 20 (BLIS/INV/26-27/09009), the other tenant's 19, and nothing checked. Both series are now
  -- <prefix>/{fy}/{seq6}: BLI/26-27/000001 is 16 characters, the longest a six-digit pad can render, and
  -- invoice.number_format / credit_note.number_format refuse anything longer on write
  -- (packages/domain/src/finConfig.ts).
  --
  -- The OTHER tenant deliberately gets its own prefix rather than Broekman's: it is the demo's
  -- tenant two, and it existing on the neutral default would hide exactly the defect this closes.
  insert into public.tenant_config (account_id, key, value) values
    (v_team,  'invoice.number_format',     '"BLI/{fy}/{seq6}"'::jsonb),
    (v_team,  'credit_note.number_format', '"BLC/{fy}/{seq6}"'::jsonb),
    (v_other, 'invoice.number_format',     '"OTH/{fy}/{seq6}"'::jsonb),
    (v_other, 'credit_note.number_format', '"OTC/{fy}/{seq6}"'::jsonb)
  on conflict (account_id, key) do update set value = excluded.value;
  -- OQ-061 (decided): Broekman keeps receivables, receipts and ageing in CargoWise One, so Trizel's desks hide
  -- them for this tenant. The other demo tenant keeps them in Trizel. The key is read by the screens; no API
  -- behaviour changes (receipts still work, the tests rely on it).
  insert into public.tenant_config (account_id, key, value) values
    (v_team,  'finance.receivables_in_trizel', 'false'::jsonb),
    (v_other, 'finance.receivables_in_trizel', 'true'::jsonb)
  on conflict (account_id, key) do update set value = excluded.value;
  -- The supplier block of the tax invoice (docs/01 §14 mandatory content). INVENTED identifiers.
  --
  -- 23 Aug · TRZ-CFG (AT-PLTX-008). These were ten literal INSERTs here, and that was the whole
  -- of the supplier identity in the product: a demo seed, on one account, on one branch. A second
  -- tenant received divisors (seed_default_tenant_config, migration 004) and finance policy
  -- (seed_default_finance_config, migration 011) because those are FUNCTIONS shipped in
  -- migrations - and received nothing at all for the block that goes at the top of every document
  -- it prints. Migration 076 makes it a function like the other two.
  --
  -- The VALUES are byte-identical to the ten that were here: still invented, still Broekman-shaped,
  -- and now accompanied by two rows the literals could not carry - supplier.identifiers_verified
  -- (false) and supplier.identity_placeholder, the marker that lets a document tell a placeholder
  -- from a real registration. docs/14 ASM-11 is the swap point.
  --
  -- The OTHER tenant is seeded too, deliberately: it is the demo's tenant two, and a tenant two
  -- that cannot print its own letterhead is the thing this lane exists to end. It gets the same
  -- placeholder and therefore the same red banner, which is the correct day-one state.
  perform public.seed_default_supplier_identity(v_team);
  perform public.seed_default_supplier_identity(v_other);
  -- docs/01 §13.2 SAC map at the account's configured rate
  perform public.seed_default_charge_tax_attributes(v_team);
  perform public.seed_default_charge_tax_attributes(v_other);
  -- recipient block: GSTIN / PAN / billing address live in customer_relationships.customer_data
  update public.customer_relationships set customer_data = customer_data || jsonb_build_object(
      'gstin', '33AAACS1111S1Z2', 'pan', 'AAACS1111S', 'billing_address', 'Plot 14, Ambattur Industrial Estate', 'city', 'Chennai', 'pin', '600058',
      'state', 'Tamil Nadu', 'finance_contact_email', 'accounts@sample-industries.local', 'invoice_format', 'consolidated')
    where id = v_cust1 and customer_data->>'gstin' is null;
  update public.customer_relationships set customer_data = customer_data || jsonb_build_object(
      'gstin', '33AAAFS2222T1Z1', 'pan', 'AAAFS2222T', 'billing_address', '48 Avinashi Road', 'city', 'Tiruppur', 'pin', '641604',
      'state', 'Tamil Nadu', 'finance_contact_email', 'accounts@southern-textiles.local', 'invoice_format', 'individual')
    where id = v_cust2 and customer_data->>'gstin' is null;

  -- Sell-side charge lines for every demo LR: freight per kg on the chargeable weight (declared
  -- weight until the airline confirms), pickup, handling, and the Mathadi disbursement. Buy-side
  -- cost lines: airline freight, pickup and delivery transporters. Guarded: an LR that already
  -- carries lines is left alone.
  for v_hr in select hr.id, hr.destination_state, hr.master_shipment_id, coalesce(hr.chargeable_weight, hr.gross_weight_declared, 1) as kg
             from public.house_records hr where hr.account_id=v_team
               and not exists (select 1 from public.lr_charge_lines c where c.house_record_id=hr.id) loop
    insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
    select v_team, v_hr.id, 1, a.charge_code, 'Air freight (' || v_hr.kg || ' kg chargeable)', a.sac_code, a.is_disbursement, v_hr.kg, 'KG',
           case v_hr.destination_state when 'Tamil Nadu' then 4200 when 'Karnataka' then 7200 when 'Telangana' then 6900 when 'Maharashtra' then 7800
                                       when 'West Bengal' then 9200 else 8500 end,
           round(v_hr.kg * case v_hr.destination_state when 'Tamil Nadu' then 4200 when 'Karnataka' then 7200 when 'Telangana' then 6900 when 'Maharashtra' then 7800
                                                       when 'West Bengal' then 9200 else 8500 end),
           true, 'seed:rate-per-kg'
    from public.charge_tax_attributes a where a.account_id=v_team and a.charge_code='FREIGHT';
    insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
    select v_team, v_hr.id, 2, a.charge_code, 'Pickup from consignor', a.sac_code, a.is_disbursement, 1, 'SHIPMENT', 60000, 60000, true, 'seed:flat'
    from public.charge_tax_attributes a where a.account_id=v_team and a.charge_code='PICKUP';
    insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
    select v_team, v_hr.id, 3, a.charge_code, 'Terminal handling', a.sac_code, a.is_disbursement, 1, 'SHIPMENT', 35000, 35000, true, 'seed:flat'
    from public.charge_tax_attributes a where a.account_id=v_team and a.charge_code='HANDLING';
    insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
    select v_team, v_hr.id, 4, a.charge_code, 'Mathadi charges (paid on customer''s behalf)', a.sac_code, a.is_disbursement, 1, 'SHIPMENT', 15000, 15000, false, 'seed:disbursement'
    from public.charge_tax_attributes a where a.account_id=v_team and a.charge_code='MATHADI';
    insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise, carrier_id, vendor_name, vendor_reference)
    values (v_team, v_hr.id, 1, 'AIR_FREIGHT', 'Airline freight', v_hr.kg, 'KG', 4600, round(v_hr.kg * 4600),
            (select carrier_id from public.master_shipments where id=v_hr.master_shipment_id), 'Airline (per MAWB)',
            (select mawb_number from public.master_shipments where id=v_hr.master_shipment_id));
    insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise, vendor_name)
    values (v_team, v_hr.id, 2, 'PICKUP_TRANSPORT', 'Pickup transporter', 1, 'SHIPMENT', 40000, 40000, 'Chennai Cargo Movers');
    insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise, vendor_name)
    values (v_team, v_hr.id, 3, 'DELIVERY_TRANSPORT', 'Delivery transporter', 1, 'SHIPMENT', 45000, 45000, 'Metro Last Mile');
  end loop;

  -- Blanket PO (spend authorisation, docs/01 §12) for Adyar Gearworks: 20,000 rupees, alert at 80%.
  -- The seeded consolidated pair (000941 + 000942) draws 19,534.00 on issue, crossing the threshold.
  insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
  select v_team, v_cust1, 'PO-SI-2026-014', 20000.00, current_date - 120, current_date + 245, 80
  where not exists (select 1 from public.spend_authorisations where account_id=v_team and po_number='PO-SI-2026-014');
  -- Southern Textiles: 8,000 rupees, alert at 80%. LR 000985 (Karnataka, IGST) invoices at
  -- 6,708.44, which is 83.86% of it: one SPEND_THRESHOLD_REACHED, no exhaustion.
  insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
  select v_team, v_cust2, 'PO-ST-2026-009', 8000.00, current_date - 60, current_date + 300, 80
  where not exists (select 1 from public.spend_authorisations where account_id=v_team and po_number='PO-ST-2026-009');

  -- The finance seat is its OWN person. Meena issues invoices; Priya (seed-demo-ops.sql) runs
  -- operations. They were one user until 22 Aug, when both wave-1 lanes independently seeded
  -- meena@svaan.local: the ops seed runs first and makes her a plain 'member', this file's
  -- membership insert then hit ON CONFLICT DO NOTHING and was silently skipped, so she never
  -- received lsp_billing_specialist and never held invoices.create. 15 of 17 finance tests failed
  -- on a merged tree where each lane passed alone. Two seats, two identities.
  -- lsp_billing_specialist holds invoices.create (platform role_permissions); persona 'finance'
  -- (011) gets no field commands. Demo credentials meena/invoice; phone +919840012350 (see the
  -- allocation registry in seed-demo.sql: +919840012348 is svc's 'ops' desk, ...349 is priya).
  v_meena := coalesce((select id from auth.users where email='meena@svaan.local'), tests.create_supabase_user('meena','meena@svaan.local'));
  insert into public.accounts_memberships (user_id, account_id, account_role) values (v_meena, v_team, 'lsp_billing_specialist') on conflict do nothing;
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash, phone)
  values (v_team, v_meena, 'finance', 'Meena R', 'meena', encode(digest('invoice','sha256'),'hex'), '+919840012350')
  on conflict (demo_username) do nothing;

  raise notice 'FIN SEED: charge_lines=% cost_lines=% spend_authorisations=% customers=%',
    (select count(*) from public.lr_charge_lines where account_id=v_team),
    (select count(*) from public.lr_cost_lines where account_id=v_team),
    (select count(*) from public.spend_authorisations where account_id=v_team),
    (select count(*) from public.customer_relationships where lsp_account_id=v_team);
end $$;
