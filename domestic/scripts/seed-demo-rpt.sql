-- TRZ-RPT LANE DEMO SEED · included by scripts/seed-demo.sql (one `\ir` line, per nerv/SESSIONS.md).
--
-- What go-live criterion 5 needs that nothing else in the seed provides: INVOICES. Before this file
-- the demo database held 0 rows in customer_invoices and 0 in spend_drawdown_ledger — the FIN lane
-- generates both inside test transactions that roll back — so five of the thirteen reports
-- (Invoice Submission, Outstanding, Customer Billing, Consolidated Invoice, PO Utilisation) had
-- nothing to report on. This file creates fifteen LRs, priced and costed, and the seven invoices
-- and two drawdown runs that make those five reports show real arithmetic.
--
-- ── WHAT THIS FILE CREATES (registered in scripts/seed-demo.sql, same commit) ─────────────────────
--   LR numbers      BLIS/MAA/26/001010 … 001024   (15, contiguous, ABOVE the run-time range, so
--                   this file also advances the MAA counter to 1024; each carries SFR/RPT/<seq> in
--                   sfr_number - a real-shaped customer reference that also identifies this file's
--                   rows, rather than a bare test marker an operator would see on a demo screen)
--   Invoice numbers BLI/26-27/009001 … 009005  (5 issued; the draft and the cancelled draft
--                                                  carry no number, which is what the schema means)
--   Customers       DEMO-C5 Palar Valley Forgings · DEMO-C6 Salem Steel Traders, each with an
--                   account of its own and its own blanket PO (PO-BF-2026-021, PO-SS-2026-007).
--                   NOT DEMO-C1/C2: the FIN suite asserts the exact opening balance of BOTH their
--                   POs and then deliberately drives one to exhaustion, so a second lane drawing on
--                   them turns seven of its tests red on the MERGED tree only. Two creators for one
--                   balance is the wave-1 defect with different nouns.
--   Phones          none. Demo usernames: none. This lane adds no persona: reports are read by the
--                   ops, finance and commercial seats that already exist, and role-scoped report
--                   visibility is AT-PLT-014 (D-GIT-gated), not this lane's to decide.
--
-- ── WHY THE INVOICE NUMBERS ARE A RESERVED BLOCK AND NOT next_invoice_seq() ───────────────────────
-- `public.next_invoice_seq(account, financial_year)` is the RUNTIME allocator, and it is a shared
-- namespace exactly like the LR numbers and the phones. A seed that draws from it advances the
-- counter in an order nobody controls, so this file takes a reserved block (BLI/26-27/009001-009005),
-- never calls the allocator, and leaves the counter alone: seed-demo-fin2.sql, the last file to seed
-- an invoice, sets the counter to the highest seeded value (see the registry in seed-demo.sql).
--
-- ── ONE CREATOR PER IDENTIFIER ────────────────────────────────────────────────────────────────────
-- This file CREATES the 15 LRs above and REFERENCES everything else (customers, POs, charge codes,
-- vendors, masters, locations). It never uses `on conflict do nothing` to survive a clash: if the
-- claimed LR block already exists and was not written by this file, it RAISES, because a collision
-- that becomes a silent wrong state is what cost wave 1 four merged runs.
--
-- ── WHAT IT DELIBERATELY DOES NOT DO ──────────────────────────────────────────────────────────────
-- • No new master shipment and no MAWB. Assigning a MAWB is what generates a pre-alert, and the
--   cross-lane invariant at the end of seed-demo.sql would then have to reason about this file's
--   rows. Where a flight is useful the LRs ride an EXISTING master that carries no MAWB.
-- • No INVOICE_ISSUED domain event. Emitting one puts a row in the outbox, and SVC's processor would
--   dispatch an invoice notice to the customer for a fixture. The invoices here are historical
--   fixtures, not invoices being issued now. The projector's incremental path is proven instead in
--   packages/domain/tests/rptReports.integration.test.ts, on an event created inside the test.
-- • The drawdowns DO go through the real public.draw_down_spend_authorisation(), because a ledger
--   row the system could not have produced is the "MAWB with no pre-alert" mistake in another
--   costume. That function emits PO_CONSUMED (which the SVC processor leaves unrouted) and, on the
--   crossing draw, one SPEND_THRESHOLD_REACHED — which is the alert the proposal §3.5 promises, so
--   it is a state the running system produces and should.
--
-- Every figure here is INVENTED and Broekman-shaped (docs/14). Money is integer paise.

do $$
declare
  v_team      uuid;
  v_owner     uuid;
  v_cust1     uuid;      -- DEMO-C1, referenced only
  v_cust2     uuid;      -- DEMO-C2, referenced only
  v_cust5     uuid;      -- DEMO-C5, created here
  v_cust6     uuid;      -- DEMO-C6, created here
  v_maa       uuid;
  v_blr       uuid;
  v_del       uuid;
  v_bom       uuid;
  v_hyd       uuid;
  v_ccu       uuid;
  v_cok       uuid;
  v_ms        uuid;
  v_vend_air  uuid;
  v_vend_pick uuid;
  v_vend_del  uuid;
  v_f         record;
  v_hr        uuid;
  v_dest      uuid;
  v_cust      uuid;
  v_lr_no     text;
  v_when      timestamptz;

  -- invoice build
  v_inv       uuid;
  v_g         record;
  v_line      record;
  v_line_no   int;
  v_taxable   bigint;
  v_disb      bigint;
  v_cgst      bigint;
  v_sgst      bigint;
  v_igst      bigint;
  v_tax       bigint;
  v_line_tax  bigint;
  v_sa1       uuid;
  v_sa2       uuid;
  v_res       jsonb;
begin
  v_team := (select id from public.accounts where slug = 'broekman-demo');
  if v_team is null then
    raise exception 'seed-demo-rpt: the shared seed must run first (no broekman-demo account)';
  end if;
  v_owner := (select primary_owner_user_id from public.accounts where id = v_team);

  -- ── idempotency, and the collision check the post-mortems demand ────────────────────────────────
  if exists (select 1 from public.house_records
              where account_id = v_team and lr_number = 'BLIS/MAA/26/001010') then
    if exists (select 1 from public.house_records
                where account_id = v_team and lr_number = 'BLIS/MAA/26/001010' and sfr_number like 'SFR/RPT/%') then
      raise notice 'RPT SEED: already applied (BLIS/MAA/26/001010 carries its SFR/RPT/ marker); nothing to do';
      return;
    end if;
    raise exception 'seed-demo-rpt: LR block 001010-001024 is registered to this file but BLIS/MAA/26/001010 was created by something else. Two creators for one identifier - fix the registry in scripts/seed-demo.sql, do not paper over it.';
  end if;

  v_cust1 := (select id from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C1');
  v_cust2 := (select id from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C2');
  if v_cust1 is null or v_cust2 is null then
    raise exception 'seed-demo-rpt: DEMO-C1/DEMO-C2 must exist (seed-demo-fin.sql creates DEMO-C2)';
  end if;

  -- ── this lane's own two customers, each with an account of its own (customer_account_id is NOT
  -- NULL and UNIQUE per LSP) and its own blanket PO. See the header: FIN's suite owns the balance
  -- of DEMO-C1's and DEMO-C2's POs down to the paisa, so this lane brings its own.
  if not exists (select 1 from public.accounts where slug = 'palar-valley-demo') then
    perform public.create_team_account('Palar Valley Demo'::text, v_owner);
  end if;
  if not exists (select 1 from public.accounts where slug = 'salem-steel-demo') then
    perform public.create_team_account('Salem Steel Demo'::text, v_owner);
  end if;
  insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
  select v_team, (select id from public.accounts where slug = 'palar-valley-demo'), 'Palar Valley Forgings', 'DEMO-C5'
  where not exists (select 1 from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C5');
  insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
  select v_team, (select id from public.accounts where slug = 'salem-steel-demo'), 'Salem Steel Traders', 'DEMO-C6'
  where not exists (select 1 from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C6');
  v_cust5 := (select id from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C5');
  v_cust6 := (select id from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C6');

  insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
  select v_team, v_cust5, 'PO-BF-2026-021', 20000.00, (now() - interval '120 days')::date, (now() + interval '245 days')::date, 80
  where not exists (select 1 from public.spend_authorisations where account_id = v_team and po_number = 'PO-BF-2026-021');
  insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
  select v_team, v_cust6, 'PO-SS-2026-007', 8000.00, (now() - interval '60 days')::date, (now() + interval '305 days')::date, 80
  where not exists (select 1 from public.spend_authorisations where account_id = v_team and po_number = 'PO-SS-2026-007');

  v_maa := (select id from public.locations where location_code = 'MAA');
  v_blr := (select id from public.locations where location_code = 'BLR');
  v_del := (select id from public.locations where location_code = 'DEL');
  v_bom := (select id from public.locations where location_code = 'BOM');
  v_hyd := (select id from public.locations where location_code = 'HYD');
  v_ccu := (select id from public.locations where location_code = 'CCU');
  v_cok := (select id from public.locations where location_code = 'COK');

  -- an existing master WITHOUT a MAWB, so the pre-alert invariant at the end of seed-demo.sql has
  -- nothing to say about these rows (see the header)
  v_ms := (select id from public.master_shipments
            where account_id = v_team and mawb_number is null order by flight_number limit 1);

  v_vend_air  := (select id from public.partner_vendors where account_id = v_team and vendor_code = 'AIRIND');
  v_vend_pick := (select id from public.partner_vendors where account_id = v_team and vendor_code = 'CCM');
  v_vend_del  := (select id from public.partner_vendors where account_id = v_team and vendor_code = 'MLM');

  -- ═════════════════════════════════════════════════════════════════════════════════════════════
  -- THE FIFTEEN LRs
  --
  -- Chosen so that every one of the thirteen reports has something true to say:
  --   001010-001014  DEMO-C5 · MAA→BLR · inter-state (IGST) · last month → the consolidated invoice
  --   001015-001017  DEMO-C5 · within Tamil Nadu (CGST+SGST) · this month → the second consolidated
  --   001018/19/20   DEMO-C6 · three individual invoices aged 8 / 75 / 95 days → all four ageing brackets
  --   001021/001022  DEMO-C6 · delivered with no POD → the POD Pending report has real rows.
  --                  Both are at least 2 days old on purpose: delivery is lr_date + 30 h, so a
  --                  1-day-old LR is DELIVERED IN THE FUTURE and the report showed -6 hours
  --                  pending. pgTAP asserts hours_pending >= 0 rather than the projector
  --                  clamping a bad fixture out of sight.
  --   001023         DEMO-C5 · a DRAFT invoice → submission status PENDING
  --   001024         DEMO-C6 · a CANCELLED draft → excluded from every financial total
  -- ═════════════════════════════════════════════════════════════════════════════════════════════
  for v_f in
    select * from (values
      -- seq,  cust, dest_code, dest_state,    mode,      status,        lr_days_ago, pieces, kg,   freight, pickup, handling, mathadi, cost_air, cost_pick, cost_del
      ('001010','C5','BLR','Karnataka',   'air_d2d','pod_received', 40, 12, 340.0, 150000, 15000, 10000,  5000,  90000, 10000, 12000),
      ('001011','C5','BLR','Karnataka',   'air_d2d','pod_received', 39,  8, 210.5, 150000, 15000, 10000,  5000,  90000, 10000, 12000),
      ('001012','C5','BLR','Karnataka',   'air_d2d','pod_received', 38, 15, 415.0, 150000, 15000, 10000,  5000,  90000, 10000, 12000),
      ('001013','C5','BLR','Karnataka',   'air_a2a','pod_received', 37,  6, 128.0, 150000, 15000, 10000,  5000,  90000, 10000,     0),
      ('001014','C5','BLR','Karnataka',   'air_d2d','pod_received', 36, 20, 560.0, 150000, 15000, 10000,  5000,  90000, 10000, 12000),
      ('001015','C5',null ,'Tamil Nadu',  'air_d2d','pod_received', 20,  9, 240.0, 150000, 15000, 10000,  5000,  90000, 10000, 12000),
      ('001016','C5',null ,'Tamil Nadu',  'air_d2d','pod_received', 19,  7, 180.0, 150000, 15000, 10000,  5000,  90000, 10000, 12000),
      ('001017','C5',null ,'Tamil Nadu',  'air_d2d','pod_received', 18, 11, 305.0, 150000, 15000, 10000,  5000,  90000, 10000, 12000),
      ('001018','C6','DEL','Delhi',       'air_a2a','pod_received', 10,  4,  96.0,  80000, 12000,  8000,  4000,  52000,  8000,     0),
      ('001019','C6','DEL','Delhi',       'air_a2a','pod_received', 80,  5, 120.0,  80000, 12000,  8000,  4000,  52000,  8000,     0),
      ('001020','C6','BOM','Maharashtra', 'air_d2d','pod_received',100,  6, 155.0,  80000, 12000,  8000,  4000,  52000,  8000,  9000),
      ('001021','C6','HYD','Telangana',   'air_d2d','delivered',     3, 10, 275.0,  90000, 12000,  8000,     0,  58000,  8000,  9000),
      ('001022','C6','HYD','Telangana',   'air_d2d','delivered',     2,  3,  72.0,  90000, 12000,  8000,     0,  58000,  8000,  9000),
      ('001023','C5','CCU','West Bengal', 'air_a2a','pod_received',  5, 14, 390.0, 120000, 12000,  8000,     0,  74000,  8000,     0),
      ('001024','C6','COK','Kerala',      'air_d2d','pod_received',  7,  2,  48.0,  70000, 10000,  6000,     0,  44000,  6000,  7000)
    ) as t(seq, cust, dest_code, dest_state, mode, status, lr_days_ago, pieces, kg,
           freight, pickup, handling, mathadi, cost_air, cost_pick, cost_del)
  loop
    v_lr_no := 'BLIS/MAA/26/' || v_f.seq;
    v_cust  := case v_f.cust when 'C5' then v_cust5 else v_cust6 end;
    v_dest  := case v_f.dest_code
                 when 'BLR' then v_blr when 'DEL' then v_del when 'BOM' then v_bom
                 when 'HYD' then v_hyd when 'CCU' then v_ccu when 'COK' then v_cok else null end;
    v_when  := now() - (v_f.lr_days_ago || ' days')::interval;

    insert into public.house_records (
      account_id, lr_number, master_shipment_id, billing_customer_id,
      consignor_name, consignor_address, consignee_name, consignee_address,
      mode, payment_mode, status,
      origin_location_id, origin_state, destination_location_id, destination_state,
      declared_pieces, gross_weight_declared, gross_weight_actual, chargeable_weight,
      commodity, sfr_number, lr_date, pickup_date,
      picked_up_at, delivered_at, pod_received_at, recipient_name,
      created_at, last_modified)
    values (
      v_team, v_lr_no,
      case when v_f.mode = 'air_a2a' then v_ms else null end,
      v_cust,
      case v_f.cust when 'C5' then 'Palar Valley Forgings' else 'Salem Steel Traders' end,
      'Plot 14, Ambattur Industrial Estate, Chennai 600058',
      case v_f.dest_state
        when 'Karnataka'   then 'Nandi Precision Works'
        when 'Delhi'       then 'Yamuna Traders'
        when 'Maharashtra' then 'Konkan Distributors'
        when 'Telangana'   then 'Deccan Machine Tools'
        when 'West Bengal' then 'Hooghly Supply Co'
        when 'Kerala'      then 'Backwater Components'
        else 'Kaveri Engineering Works' end,
      'Consignee address on file',
      v_f.mode::public.transport_mode, 'to_be_billed'::public.payment_mode, v_f.status::public.lr_status,
      v_maa, 'Tamil Nadu', v_dest, v_f.dest_state,
      v_f.pieces, v_f.kg, v_f.kg, v_f.kg,
      'Engineering components', 'SFR/RPT/' || v_f.seq,
      (v_when at time zone 'Asia/Kolkata')::date,
      (v_when at time zone 'Asia/Kolkata')::date,
      v_when + interval '4 hours',
      case when v_f.status in ('delivered','pod_received') then v_when + interval '1 day 6 hours' end,
      case when v_f.status = 'pod_received' then v_when + interval '1 day 9 hours' end,
      case when v_f.status in ('delivered','pod_received') then 'Receiving desk' end,
      v_when, v_when)
    returning id into v_hr;

    insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm, packaging)
    values (v_team, v_hr, v_f.pieces, 60, 40, 40, 'Carton');

    insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number, e_way_bill_number, captured_at)
    values (v_team, v_hr, 'CI/' || v_f.seq, '3316' || v_f.seq || '77', v_when + interval '4 hours');

    insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload, occurred_at)
    values (v_team, 'lr', v_hr, 'LR_CREATED', 'system',
            jsonb_build_object('seed', true, 'lane', 'rpt', 'lr_number', v_lr_no), v_when);

    -- ── sell side: the charge lines the reports sum into revenue ──────────────────────────────
    v_line_no := 0;
    for v_line in
      select * from (values
        ('FREIGHT',  'Air freight',            v_f.freight),
        ('PICKUP',   'Pickup transport',       v_f.pickup),
        ('HANDLING', 'Terminal handling',      v_f.handling),
        ('MATHADI',  'Mathadi (disbursement)', v_f.mathadi)
      ) as c(code, descr, amount)
      where c.amount > 0
    loop
      v_line_no := v_line_no + 1;
      insert into public.lr_charge_lines (
        account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement,
        quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source, created_at, last_modified)
      select v_team, v_hr, v_line_no, v_line.code, v_line.descr, a.sac_code, a.is_disbursement,
             1, 'SHIPMENT', v_line.amount, v_line.amount, false, 'seed:rpt', v_when, v_when
      from public.charge_tax_attributes a
      where a.account_id = v_team and a.charge_code = v_line.code;
    end loop;

    -- ── buy side: the cost lines the Transporter Cost report groups by vendor ─────────────────
    v_line_no := 0;
    for v_line in
      select * from (values
        ('AIR_FREIGHT',        'Airline freight',    v_f.cost_air,  v_vend_air),
        ('PICKUP_TRANSPORT',   'Pickup vehicle',     v_f.cost_pick, v_vend_pick),
        ('DELIVERY_TRANSPORT', 'Last-mile delivery', v_f.cost_del,  v_vend_del)
      ) as c(code, descr, amount, vendor)
      where c.amount > 0
    loop
      v_line_no := v_line_no + 1;
      insert into public.lr_cost_lines (
        account_id, house_record_id, line_no, cost_code, description,
        quantity, unit, rate_paise, amount_paise, vendor_id, vendor_name, vendor_reference,
        incurred_on, is_auto_rated, rate_source, created_at, last_modified)
      values (v_team, v_hr, v_line_no, v_line.code, v_line.descr,
              1, 'SHIPMENT', v_line.amount, v_line.amount, v_line.vendor,
              (select vendor_name from public.partner_vendors where id = v_line.vendor),
              'VB/' || v_f.seq || '/' || v_line_no,
              (v_when at time zone 'Asia/Kolkata')::date, false, 'seed:rpt', v_when, v_when);
    end loop;
  end loop;

  -- ═════════════════════════════════════════════════════════════════════════════════════════════
  -- THE SEVEN INVOICES
  --
  -- Built by summing the charge lines that were just written, so the invoice can never disagree
  -- with the LR it bills. GST follows packages/domain/src/gst.ts: 18 % by charge code from
  -- charge_tax_attributes, split CGST/SGST when origin state = destination state and IGST when it
  -- is not, with the odd paisa landing on SGST. Disbursements carry 0 % and no SAC.
  -- ═════════════════════════════════════════════════════════════════════════════════════════════
  for v_g in
    select * from (values
      -- key,   kind,           cust, dest_state,   status,     inv_no,                  inv_days_ago, period_from_days, period_to_days, lrs
      ('CONS-A','consolidated','C5','Karnataka',  'issued',   'BLI/26-27/009001', 35, 45, 31, array['001010','001011','001012','001013','001014']),
      ('CONS-B','consolidated','C5','Tamil Nadu', 'issued',   'BLI/26-27/009002', 15, 22, 16, array['001015','001016','001017']),
      ('IND-1', 'individual',  'C6','Delhi',      'issued',   'BLI/26-27/009003',  8, null, null, array['001018']),
      ('IND-2', 'individual',  'C6','Delhi',      'issued',   'BLI/26-27/009004', 75, null, null, array['001019']),
      ('IND-3', 'individual',  'C6','Maharashtra','issued',   'BLI/26-27/009005', 95, null, null, array['001020']),
      ('DRAFT', 'individual',  'C5','West Bengal','draft',    null,                    4, null, null, array['001023']),
      ('CANX',  'individual',  'C6','Kerala',     'cancelled',null,                    6, null, null, array['001024'])
    ) as g(key, kind, cust, dest_state, status, inv_no, inv_days_ago, period_from_days, period_to_days, lrs)
  loop
    v_when := now() - (v_g.inv_days_ago || ' days')::interval;
    v_cust := case v_g.cust when 'C5' then v_cust5 else v_cust6 end;

    -- BORN A DRAFT, ISSUED LAST (TRZ-179, dom121). An issued invoice is sealed in the database, so a
    -- fixture that means to be issued is inserted as a draft here, given its lines, links and totals
    -- below, and issued by ONE update in the drawdown loop further down, which is the order
    -- invoiceService.issue() follows. The number, date and issued_at ride on the draft (the
    -- issued-shape check only binds an issued row), so the finished row is the row this seed always left.
    insert into public.customer_invoices (
      account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
      period_start, period_end, origin_state, destination_state, place_of_supply, gst_type,
      spend_authorisation_id, po_reference, currency,
      taxable_paise, disbursement_paise, cgst_paise, sgst_paise, igst_paise,
      total_tax_paise, grand_total_paise, notes,
      issued_at, cancelled_at, cancel_reason, created_at, last_modified)
    values (
      v_team, v_g.kind::public.invoice_type,
      (case when v_g.status = 'issued' then 'draft' else v_g.status end)::public.customer_invoice_status,
      v_g.inv_no,
      case when v_g.status = 'issued' then '2026-27' end,
      case when v_g.status = 'issued' then (v_when at time zone 'Asia/Kolkata')::date end,
      v_cust,
      case when v_g.period_from_days is not null then public.rpt_ist_date(now() - (v_g.period_from_days || ' days')::interval) end,
      case when v_g.period_to_days   is not null then public.rpt_ist_date(now() - (v_g.period_to_days || ' days')::interval) end,
      'Tamil Nadu', v_g.dest_state, v_g.dest_state,
      case when v_g.dest_state = 'Tamil Nadu' then 'cgst_sgst' else 'igst' end::public.gst_type,
      null, null, 'INR',
      0, 0, 0, 0, 0, 0, 0,
      'RPT lane fixture · invented, Broekman-shaped (docs/14)',
      case when v_g.status = 'issued' then v_when end,
      case when v_g.status = 'cancelled' then v_when end,
      case when v_g.status = 'cancelled' then 'Superseded by a corrected booking' end,
      v_when, v_when)
    returning id into v_inv;

    v_taxable := 0; v_disb := 0; v_cgst := 0; v_sgst := 0; v_igst := 0;
    v_line_no := 0;

    for v_line in
      select cl.id as charge_line_id, cl.house_record_id, cl.charge_code, cl.description, cl.sac_code,
             cl.is_disbursement, cl.quantity, cl.unit, cl.rate_paise, cl.amount_paise,
             coalesce(a.gst_rate_pct, 0) as gst_rate_pct, hr.lr_number
      from public.lr_charge_lines cl
      join public.house_records hr on hr.id = cl.house_record_id
      left join public.charge_tax_attributes a
             on a.account_id = cl.account_id and a.charge_code = cl.charge_code
      where cl.account_id = v_team
        and hr.lr_number = any (select 'BLIS/MAA/26/' || x from unnest(v_g.lrs) x)
      order by hr.lr_number, cl.line_no
    loop
      v_line_no := v_line_no + 1;
      -- the tax on THIS line, then the CGST/SGST split with the odd paisa on SGST (gst.ts)
      v_line_tax := case when v_line.is_disbursement then 0
                         else round(v_line.amount_paise * v_line.gst_rate_pct / 100.0)::bigint end;
      insert into public.customer_invoice_lines (
        account_id, customer_invoice_id, house_record_id, lr_charge_line_id, line_no,
        charge_code, description, sac_code, quantity, unit, rate_paise, taxable_paise,
        is_disbursement, gst_rate_pct, cgst_paise, sgst_paise, igst_paise, line_total_paise, created_at)
      values (
        v_team, v_inv, v_line.house_record_id, v_line.charge_line_id, v_line_no,
        v_line.charge_code, v_line.description || ' · ' || v_line.lr_number, v_line.sac_code,
        v_line.quantity, v_line.unit, v_line.rate_paise, v_line.amount_paise,
        v_line.is_disbursement,
        case when v_line.is_disbursement then 0 else v_line.gst_rate_pct end,
        case when v_g.dest_state = 'Tamil Nadu' then v_line_tax / 2 else 0 end,
        case when v_g.dest_state = 'Tamil Nadu' then v_line_tax - (v_line_tax / 2) else 0 end,
        case when v_g.dest_state = 'Tamil Nadu' then 0 else v_line_tax end,
        v_line.amount_paise + v_line_tax,
        v_when);

      if v_line.is_disbursement then
        v_disb := v_disb + v_line.amount_paise;
      else
        v_taxable := v_taxable + v_line.amount_paise;
        if v_g.dest_state = 'Tamil Nadu' then
          v_cgst := v_cgst + (v_line_tax / 2);
          v_sgst := v_sgst + (v_line_tax - (v_line_tax / 2));
        else
          v_igst := v_igst + v_line_tax;
        end if;
      end if;

      insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id, created_at)
      select v_team, v_inv, v_line.house_record_id, v_when
      where not exists (select 1 from public.invoice_lr_links l
                         where l.customer_invoice_id = v_inv and l.house_record_id = v_line.house_record_id);
    end loop;

    v_tax := v_cgst + v_sgst + v_igst;
    update public.customer_invoices set
      taxable_paise = v_taxable, disbursement_paise = v_disb,
      cgst_paise = v_cgst, sgst_paise = v_sgst, igst_paise = v_igst,
      total_tax_paise = v_tax, grand_total_paise = v_taxable + v_disb + v_tax,
      last_modified = v_when
    where id = v_inv;

    -- an issued invoice moves its LRs to `invoiced`, which is what the lifecycle means
    if v_g.status = 'issued' then
      update public.house_records hr set status = 'invoiced', last_modified = v_when
      from public.invoice_lr_links l
      where l.customer_invoice_id = v_inv and hr.id = l.house_record_id and hr.status = 'pod_received';
    end if;

    raise notice 'RPT SEED: invoice % (%) % LR(s) taxable=% tax=% disb=% total=%',
      coalesce(v_g.inv_no, '(no number: ' || v_g.status || ')'), v_g.kind,
      (select count(*) from public.invoice_lr_links where customer_invoice_id = v_inv),
      v_taxable, v_tax, v_disb, v_taxable + v_disb + v_tax;
  end loop;

  -- ═════════════════════════════════════════════════════════════════════════════════════════════
  -- THE DRAWDOWNS · through the real FIN-05 function, so the ledger holds only states the running
  -- system produces. DEMO-C5's PO crosses its 80 % alert threshold on the second draw (the alert
  -- the proposal §3.5 promises); DEMO-C6's sits at about 46 %, so the PO Utilisation report shows
  -- one PO over its threshold and one under, which is the only way to see that the flag works.
  -- These are THIS LANE'S POs. FIN's two are left at their full opening balance, which is what its
  -- suite asserts to the paisa before it exercises the exhaustion path.
  -- ═════════════════════════════════════════════════════════════════════════════════════════════
  v_sa1 := (select id from public.spend_authorisations where account_id = v_team and po_number = 'PO-BF-2026-021');
  v_sa2 := (select id from public.spend_authorisations where account_id = v_team and po_number = 'PO-SS-2026-007');

  -- THE ISSUE. The five invoices above are still drafts (they carry their number and date, which the
  -- issued-shape check does not ask of a draft). Each is drawn against its PO, if it has one, and then
  -- issued by one update that also records the PO: the order invoiceService.issue() follows, and the
  -- only one in which the sealed row (dom121) is never edited after it is issued. An invoice with no
  -- PO is issued all the same, with both PO columns null, as it was left before.
  for v_g in
    select ci.id as invoice_id, ci.invoice_number, ci.grand_total_paise, ci.billing_customer_id, ci.issued_at
    from public.customer_invoices ci
    where ci.account_id = v_team and ci.status = 'draft'
      and ci.invoice_number like 'BLI/26-27/0090%'
    order by ci.invoice_number
  loop
    declare v_sa uuid;
    begin
      v_sa := case when v_g.billing_customer_id = v_cust5 then v_sa1 else v_sa2 end;
      if v_sa is not null then
        v_res := public.draw_down_spend_authorisation(v_team, v_sa, v_g.invoice_id, v_g.grand_total_paise, null, 'system');
        raise notice 'RPT SEED: drawdown % against % -> consumed %%%',
          v_g.invoice_number, v_res->>'po_number', v_res->>'consumed_pct';
      end if;
      update public.customer_invoices set status = 'issued', spend_authorisation_id = v_sa,
             po_reference = (select po_number from public.spend_authorisations where id = v_sa)
       where id = v_g.invoice_id;
    end;
  end loop;

  -- ── ADVANCE THE MAA COUNTER PAST THIS FILE'S BLOCK ──────────────────────────────────────────────
  -- seed-demo-ops.sql sets the (account, MAA, yy) counter to 1003, so the ops suite's CreateDraftLR
  -- cases issue 001004, 001005, ... at RUN time. This file seeds 001010-001024, which sits inside
  -- that range: as soon as a seventh CreateDraftLR case exists, next_lr_number() would hand out
  -- 001010 a second time and the command would fail on the unique index - or worse, an operator in
  -- a demo would. Claiming a block inside a run-time range obliges you to move the counter past it,
  -- in the same file that claimed it. `greatest` so this can never move a counter BACKWARDS if
  -- another lane has already pushed it further.
  update public.lr_number_sequences
     set last_seq = greatest(last_seq, 1024), updated_at = now()
   where account_id = v_team and branch_code = 'MAA' and year_yy = to_char(current_date, 'YY');
  if not found then
    insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq)
    values (v_team, 'MAA', to_char(current_date, 'YY'), 1024);
  end if;

  raise notice 'RPT SEED: % LRs, % charge lines, % cost lines, % invoices, % drawdowns, MAA counter now %',
    (select count(*) from public.house_records where account_id = v_team and sfr_number like 'SFR/RPT/%'),
    (select count(*) from public.lr_charge_lines where account_id = v_team and rate_source = 'seed:rpt'),
    (select count(*) from public.lr_cost_lines where account_id = v_team and rate_source = 'seed:rpt'),
    (select count(*) from public.customer_invoices where account_id = v_team),
    (select count(*) from public.spend_drawdown_ledger where account_id = v_team),
    (select last_seq from public.lr_number_sequences
      where account_id = v_team and branch_code = 'MAA' and year_yy = to_char(current_date, 'YY'));
end $$;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- BUILD THE REPORTING PROJECTION for both demo tenants, so the reports have rows the moment the
-- seed finishes. Deliberately a FULL refresh rather than an event replay: the projection must be
-- correct for rows the seed wrote directly (which emitted no event), and a full rebuild is the only
-- honest way to establish that baseline. The cursor it leaves behind is intentionally BEHIND the
-- events the cross-lane pre-alert invariant writes after this file, which is exactly the lag the
-- incremental pass exists to close - and what
-- packages/domain/tests/rptReports.integration.test.ts proves it does.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
do $$
declare v_a uuid; v_r jsonb;
begin
  for v_a in select id from public.accounts where slug in ('broekman-demo', 'other-lsp-demo') loop
    v_r := public.rpt_refresh_reporting_projection(v_a);
    raise notice 'RPT PROJECTION: % -> %', v_a, v_r;
  end loop;
end $$;
