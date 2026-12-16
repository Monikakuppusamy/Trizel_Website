-- TRZ-DOC lane fixtures · what a printed document needs that no other seed file could supply.
--
-- This file CREATES no LR number, no phone number and no demo_username. It claims nothing from the
-- three allocation registries in seed-demo.sql; it only references rows the base, fin and portal
-- files already created. (Registry note added in the same commit as this file, per wave 3's rule.)
--
-- It exists because of an ORDERING fact that only shows up once documents are real:
--
--   scripts/seed-demo-fin.sql prices every LR that has no charge lines — and it runs BEFORE
--   scripts/seed-demo-portal.sql creates the portal customers' LRs (000950-000955). So on a
--   freshly seeded database the six shipments belonging to the two customers who actually HAVE a
--   portal are the only ones in the tenant with no money on them at all: 0 charge lines, no
--   customer_data, no blanket PO. DEMO-C3 could therefore never be invoiced, which means the
--   portal's "Available once the shipment has been invoiced" was not a state that would ever
--   change for the customer it was shown to.
--
-- Rather than move another lane's include (fin must stay ahead of com, which prices from the rate
-- catalogue), this file completes the portal customers with the same shapes fin uses, AFTER the
-- portal file has created them. Three things:
--
--   1 · GST identity for DEMO-C3 and DEMO-C4 (customer_data: gstin, pan, billing address, state).
--       A tax invoice without a recipient GSTIN is not a tax invoice.
--   2 · Sell-side charge lines on 000950-000955, the same four-line shape fin gives every other LR.
--       BUY-SIDE COST LINES ARE DELIBERATELY NOT SEEDED HERE: this lane's documents have no field
--       for a cost, and a fixture that exists only to be excluded is a fixture that can leak.
--   3 · A blanket PO for DEMO-C3, so an invoice raised against a portal shipment carries the PO
--       reference the proposal promises on every invoice.
--   4 · ONE LR OF ITS OWN, BLIS/MAA/26/000983, from the block this lane claims (000983-000984).
--       Rendering a tax invoice means ISSUING one, and issuing ADVANCES the LR to `invoiced`. Under
--       the LR MUTATION OWNERSHIP rule in seed-demo.sql only the suite that owns the block may
--       advance a number, so packages/domain/tests/docRoutes.integration.test.ts (which commits)
--       does that on 000983 and never on a portal LR. It is billed to DEMO-C2, which has no portal,
--       and rides NO master shipment, so it adds nothing to any portal projection and generates no
--       pre-alert: this fixture exists to be invoiced and for no other reason.
--
-- NOT SEEDED: any generated document. Documents are produced by packages/domain/src/documentService.ts
-- through the /doc routes, and seeding bytes here would mean two producers of one artifact — the
-- pattern that cost wave 1 and wave 2 five merge runs. `POST /doc/backfill` renders them for a whole
-- tenant in one call.
--
-- DEMO-C3 ships Tamil Nadu → Maharashtra, so its invoice is an IGST one; the fin fixtures are
-- intra-state CGST+SGST. Between them the two halves of docs/01 §13.1 both have a rendered document.

do $$
declare
  v_team uuid;
  v_c2 uuid; v_c3 uuid; v_c4 uuid;
  v_lr983 uuid;
  v_hr record;
begin
  select id into v_team from public.accounts where slug = 'broekman-demo';
  if v_team is null then raise notice 'DOC SEED: no demo tenant, skipping'; return; end if;

  select id into v_c2 from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C2';
  select id into v_c3 from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C3';
  select id into v_c4 from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C4';
  if v_c3 is null then raise notice 'DOC SEED: portal customers absent, skipping'; return; end if;

  /* ── 1 · the recipient block of a tax invoice ──────────────────────────────
     Same shape seed-demo-fin.sql gives DEMO-C1/C2. Guarded on the FIELD being absent rather than on
     the customer existing: guarding on the wrong thing is how a lane silently loses a value (docs/08,
     22 Aug). INVENTED identifiers, like every other party in this demo. */
  update public.customer_relationships set customer_data = customer_data || jsonb_build_object(
      'gstin', '33AAACC3333C1ZP', 'pan', 'AAACC3333C',
      'billing_address', 'Sipcot Industrial Complex, Phase II, Hosur',
      'city', 'Hosur', 'pin', '635109', 'state', 'Tamil Nadu',
      'invoice_format', 'individual', 'finance_contact_email', 'accounts@coastalpolymers.example')
    where id = v_c3 and customer_data->>'gstin' is null;

  update public.customer_relationships set customer_data = customer_data || jsonb_build_object(
      'gstin', '29AAACK4444K1ZQ', 'pan', 'AAACK4444K',
      'billing_address', 'Plot 42, Peenya Industrial Area, Phase I, Bengaluru',
      'city', 'Bengaluru', 'pin', '560058', 'state', 'Karnataka',
      'invoice_format', 'individual', 'finance_contact_email', 'accounts@kaveriinstruments.example')
    where id = v_c4 and customer_data->>'gstin' is null;

  /* ── 1b · this lane's own LR · BLIS/MAA/26/000983 ─────────────────────────
     Block 000983-000984, claimed in the registry in seed-demo.sql in this same commit. DEMO-C2 (no
     portal), no master shipment (so no MAWB, no pre-alert, nothing for another lane's suite to
     count). pod_received, which is what invoice.trigger (ASM-06) requires. */
  insert into public.house_records (account_id, lr_number, billing_customer_id,
      consignor_name, consignor_address, consignor_pin, consignor_gstin,
      consignee_name, consignee_address, consignee_pin,
      mode, payment_mode, status, origin_state, destination_state,
      origin_location_id, destination_location_id,
      declared_pieces, gross_weight_declared, gross_weight_actual, chargeable_weight, commodity,
      lr_date, pickup_date, picked_up_at, delivered_at, recipient_name, pod_received_at)
  select v_team, 'BLIS/MAA/26/000983', v_c2,
      'Southern Textiles', '48 Avinashi Road, Tiruppur', '641604', '33AAAFS2222T1Z1',
      'Deccan Apparel Stores', 'Begumpet, Hyderabad', '500016',
      'air_d2d', 'to_be_billed', 'pod_received', 'Tamil Nadu', 'Telangana',
      (select id from public.locations where location_code = 'MAA'),
      (select id from public.locations where location_code = 'HYD'),
      5, 96, 96, 96, 'Knitted garments',
      current_date - 3, current_date - 3, now() - interval '70 hours', now() - interval '46 hours',
      'K Rajan', now() - interval '44 hours'
  where not exists (select 1 from public.house_records where account_id = v_team and lr_number = 'BLIS/MAA/26/000983');

  select id into v_lr983 from public.house_records where account_id = v_team and lr_number = 'BLIS/MAA/26/000983';

  insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm, packaging)
  select v_team, v_lr983, 5, 60, 40, 35, 'Carton'
  where not exists (select 1 from public.lr_packages where house_record_id = v_lr983);

  insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
  select v_team, v_lr983, 'ST/INV/26-27/1180', '441122340011', array['ST-KNT-8801'], array[5]
  where not exists (select 1 from public.lr_customer_refs where house_record_id = v_lr983);

  -- the lifecycle a pod_received LR would have emitted, events only and no outbox rows (the same
  -- reasoning seed-demo-portal.sql states: giving these outbox rows would notify a customer today
  -- about a pickup that happened three days ago).
  insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload, occurred_at)
  select v_team, 'lr', v_lr983, e.event_type, 'system', jsonb_build_object('seed', true), e.occurred_at
  from (values
    ('LR_CREATED',         now() - interval '76 hours'),
    ('PICKUP_COMPLETED',   now() - interval '70 hours'),
    ('AIRPORT_RECEIVED',   now() - interval '68 hours'),
    ('DELIVERY_STARTED',   now() - interval '50 hours'),
    ('DELIVERY_COMPLETED', now() - interval '46 hours'),
    ('POD_CAPTURED',       now() - interval '44 hours')
  ) as e(event_type, occurred_at)
  where not exists (select 1 from public.domain_events d
                    where d.entity_id = v_lr983 and d.event_type = e.event_type and d.payload ? 'seed');

  /* ── 2 · sell-side charge lines on the portal LRs ──────────────────────────
     Guarded per LR on "this LR has no charge lines", exactly as fin's loop is, so running both in
     either order can never double-price a shipment. Rate source is labelled 'seed:doc-fixture' so a
     line put here is distinguishable from one the rate catalogue resolved (COM's rate_source
     provenance, migration 016). Amounts satisfy lr_charge_lines_override_logged by construction:
     amount = round(quantity × rate). */
  for v_hr in
    select hr.id, hr.destination_state, coalesce(hr.chargeable_weight, hr.gross_weight_declared, 1) as kg
      from public.house_records hr
     where hr.account_id = v_team
       and (hr.billing_customer_id in (v_c3, v_c4) or hr.id = v_lr983)
       and not exists (select 1 from public.lr_charge_lines c where c.house_record_id = hr.id)
  loop
    insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description,
                                        sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
    select v_team, v_hr.id, 1, a.charge_code, 'Air freight (' || v_hr.kg || ' kg chargeable)', a.sac_code, a.is_disbursement,
           v_hr.kg, 'KG',
           case v_hr.destination_state when 'Tamil Nadu' then 4200 when 'Karnataka' then 7200 when 'Telangana' then 6900
                                       when 'Maharashtra' then 7800 when 'West Bengal' then 9200 else 8500 end,
           round(v_hr.kg * case v_hr.destination_state when 'Tamil Nadu' then 4200 when 'Karnataka' then 7200 when 'Telangana' then 6900
                                                       when 'Maharashtra' then 7800 when 'West Bengal' then 9200 else 8500 end),
           true, 'seed:doc-fixture'
      from public.charge_tax_attributes a where a.account_id = v_team and a.charge_code = 'FREIGHT';

    insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description,
                                        sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
    select v_team, v_hr.id, 2, a.charge_code, 'Pickup from consignor', a.sac_code, a.is_disbursement, 1, 'SHIPMENT', 60000, 60000, true, 'seed:doc-fixture'
      from public.charge_tax_attributes a where a.account_id = v_team and a.charge_code = 'PICKUP';

    insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description,
                                        sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
    select v_team, v_hr.id, 3, a.charge_code, 'Terminal handling', a.sac_code, a.is_disbursement, 1, 'SHIPMENT', 35000, 35000, true, 'seed:doc-fixture'
      from public.charge_tax_attributes a where a.account_id = v_team and a.charge_code = 'HANDLING';

    -- The disbursement line: 0% GST, no SAC, reimbursed at cost. It is on the demo LRs because the
    -- rendered invoice has to show that a disbursement prints DIFFERENTLY from a taxed line.
    insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description,
                                        sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
    select v_team, v_hr.id, 4, a.charge_code, 'Mathadi charges (paid on customer''s behalf)', a.sac_code, a.is_disbursement, 1, 'SHIPMENT', 15000, 15000, false, 'seed:doc-fixture'
      from public.charge_tax_attributes a where a.account_id = v_team and a.charge_code = 'MATHADI';
  end loop;

  /* ── 2b · the customer's own paperwork numbers ────────────────────────────
     docs/01 §6.2 section 4 is a headline of the proposal's first module — customer invoice numbers,
     part numbers, quantities and E-Way Bill numbers, typed by hand in Phase 1A. seed-demo-portal.sql
     put them on 000950 only, so every other portal shipment printed that section empty. Referencing
     LRs another file created; creating no LR. */
  insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
  select v_team, hr.id, r.inv, r.ewb, r.parts, r.qty
    from public.house_records hr
    join (values
      ('BLIS/MAA/26/000952', 'CP/INV/26-27/0914', '441122334455', array['CP-RES-4410','CP-RES-4412'], array[6, 5]),
      ('BLIS/MAA/26/000953', 'CP/INV/26-27/0919', '441122336677', array['CP-RES-4415'], array[6]),
      ('BLIS/MAA/26/000954', 'CP/INV/26-27/0921', '441122338899', array['CP-RES-4418','CP-PLY-2201'], array[2, 1])
    ) as r(lr, inv, ewb, parts, qty) on r.lr = hr.lr_number
   where hr.account_id = v_team
     and not exists (select 1 from public.lr_customer_refs x where x.house_record_id = hr.id);

  /* ── 3 · a blanket PO for the portal customer ──────────────────────────────
     30,000 rupees, alert at 80%. The proposal promises the PO number on every invoice; without an
     authorisation on file the rendered invoice would print "no spend authorisation on file", which
     is the honest output but not the one the demo needs to show. */
  insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
  select v_team, v_c3, 'PO-CP-2026-021', 30000.00, current_date - 40, current_date + 320, 80
  where not exists (select 1 from public.spend_authorisations where account_id = v_team and po_number = 'PO-CP-2026-021');

  raise notice 'DOC SEED: portal-customer charge lines=% · POs for DEMO-C3=% · recipient GSTIN set=%',
    (select count(*) from public.lr_charge_lines c join public.house_records h on h.id = c.house_record_id
      where h.billing_customer_id in (v_c3, v_c4) or h.id = v_lr983),
    (select count(*) from public.spend_authorisations where account_id = v_team and customer_id = v_c3),
    (select count(*) from public.customer_relationships where id in (v_c3, v_c4) and customer_data->>'gstin' is not null);
  raise notice 'DOC SEED: customer references on portal LRs=%',
    (select count(*) from public.lr_customer_refs c join public.house_records h on h.id = c.house_record_id
      where h.billing_customer_id = v_c3);
end $$;
