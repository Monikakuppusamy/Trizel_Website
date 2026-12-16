-- DEMO SEED · TRZ-FIN2 · provision and AR tracking, credit notes, and the customer finance view
--
-- Included from scripts/seed-demo.sql by ONE `\ir` line, LAST of the lane includes (after RPT).
-- Idempotent; run as superuser against a clean-room database.
--
-- ── WHY THIS FILE CREATES ITS OWN CUSTOMER AND ITS OWN LRs ───────────────────────────────────────
-- Everything this lane exists to show is a STATE OF AN INVOICE — submitted, couriered, part paid,
-- settled, reversed — and states of an invoice are states of the LR it billed. Recording them on
-- another lane's fixtures would advance LRs this file does not own, which is exactly what
-- nerv/SESSIONS.md rule 11 forbids: TRZ-RPT's suite asserts that every one of its issued invoices is
-- outstanding in full, and a receipt seeded against one of them would turn that red on the merged
-- tree only. So: a customer of its own, six LRs of its own, a blanket PO of its own, five invoices
-- of its own in the reserved number block, and not one row written to anything another lane created.
--
-- ── WHAT THIS FILE CLAIMS (the registries in seed-demo.sql, claimed in the same commit) ───────────
--   LR numbers      BLIS/MAA/26/001004 … 001009   CREATED here, the whole of the free 001004-001009
--                   block. Below the RUN-TIME range (which starts at 001025), so no counter moves.
--   Customer        DEMO-C7 Nilgiri Precision Pvt Ltd, with an ACCOUNT of its own (it is a PORTAL
--                   customer: P4 has nothing to show a customer that cannot sign in).
--   PO number       PO-NP-2026-031, Rs 60,000. Its OWN authorisation: FIN's and RPT's suites assert
--                   exact balances on theirs, and a second lane drawing on the same PO is a
--                   collision on a NUMBER, not on a name (the wave-3 lesson, seven FIN tests).
--   Invoice numbers BLI/26-27/009006 … 009010, from the reserved high block 009006-009099.
--   Credit notes    BLC/26-27/009001. A NEW namespace (public.next_credit_note_seq, migration
--                   017); seeds take a reserved block for the same reason invoices do and never call
--                   the allocator. Since 22 Oct 2026 this file ends by setting the 2026-27 counters to
--                   the highest seeded number (invoices 9010, credit notes 9001), so the runtime
--                   allocator continues at 009011 / 009002; the suites that assert literal numbers
--                   (invoiceService.integration, finSeedContract.integration) assert exactly those.
--   demo_username   'nilgiri'.  Phones: NONE — a portal login is a WEB session (DEC-19), exactly as
--                   TRZ-PORTAL's two customers.
--   Masters         NONE. Every LR here is air_d2d and rides no master, so this file cannot change
--                   how many pre-alerts exist or who receives them (the wave-1 invariant at the
--                   bottom of seed-demo.sql has nothing to say about these rows).
--
-- ── WHAT IS HAND-BUILT AND WHAT GOES THROUGH THE REAL CODE ───────────────────────────────────────
-- The same split TRZ-RPT used, for the same reason. DATA is hand-built (invoice headers and lines,
-- the credit note header and lines) because a seed cannot call TypeScript. BEHAVIOUR goes through
-- the real database functions:
--     public.draw_down_spend_authorisation()   the drawdowns
--     public.reverse_spend_drawdown()          the credit note's effect on the PO
--     public.withdraw_invoice_documents()      the stored copy a full reversal pulls
--     public.invoice_receipts                  every receipt, through its own guard trigger
-- so a ledger row, a withdrawal or a receipt in this demo is one the running system would produce.
-- The provision entries are not written here at all: migration 018's trigger creates one for every
-- invoice the moment it is issued, whatever issued it, which is the property being demonstrated.

do $$
declare
  v_team uuid; v_c7 uuid; v_c7_acct uuid; v_c7_user uuid;
  v_maa uuid; v_blr uuid; v_sa uuid;
  v_f record; v_g record; v_line record;
  v_hr uuid; v_inv uuid; v_cn uuid;
  v_when timestamptz; v_lr_no text; v_line_no int;
  v_taxable bigint; v_disb bigint; v_cgst bigint; v_sgst bigint; v_igst bigint; v_tax bigint;
  v_line_tax bigint; v_intra boolean;
  v_res jsonb; v_withdrawn int;
  v_inv_map jsonb := '{}'::jsonb;
begin
  v_team := (select id from public.accounts where slug = 'broekman-demo');
  v_maa  := (select id from public.locations where location_code = 'MAA');
  v_blr  := (select id from public.locations where location_code = 'BLR');
  if v_team is null then raise notice 'FIN2 SEED: no demo tenant, skipping'; return; end if;
  if exists (select 1 from public.customer_invoices where account_id = v_team and invoice_number = 'BLI/26-27/009006') then
    raise notice 'FIN2 SEED: already seeded, skipping';
    return;
  end if;

  /* ── the customer, with an account of its own (a portal principal) ────────────────────────────
     Same shape as TRZ-PORTAL's two: a TEAM account on the customer side, because the platform's
     customer_relationships_select_policy resolves through has_role_on_account(), which is FALSE for
     a personal account (ADR-013 §2.2). A personal-account customer cannot read the row that says it
     is a customer and so has no portal at all. */
  v_c7_user := coalesce((select id from auth.users where email = 'portal.nilgiri@svaan.local'),
                        tests.create_supabase_user('portal_nilgiri', 'portal.nilgiri@svaan.local'));
  if not exists (select 1 from public.accounts where slug = 'nilgiri-precision') then
    perform public.create_team_account('Nilgiri Precision'::text, v_c7_user);
  end if;
  v_c7_acct := (select id from public.accounts where slug = 'nilgiri-precision');
  insert into public.accounts_memberships (user_id, account_id, account_role)
  values (v_c7_user, v_c7_acct, 'owner') on conflict do nothing;

  -- Guard on the RELATIONSHIP, not on the user (rule 10: guarding on the wrong thing is how a lane
  -- silently loses the thing it meant to create).
  if not exists (select 1 from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C7') then
    insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code,
                                               primary_contact_name, primary_contact_email, customer_data)
    values (v_team, v_c7_acct, 'Nilgiri Precision Pvt Ltd', 'DEMO-C7', 'Meenakshi Rao', 'meenakshi@nilgiriprecision.example',
            jsonb_build_object('gstin', '33AAACN7777N1ZR', 'pan', 'AAACN7777N',
                               'billing_address', 'Survey 88, Ranipet SIPCOT, Ranipet',
                               'city', 'Ranipet', 'pin', '632403', 'state', 'Tamil Nadu'));
  end if;
  v_c7 := (select id from public.customer_relationships where lsp_account_id = v_team and customer_code = 'DEMO-C7');

  -- demo sign-in. NOT `on conflict do nothing`: demo_username is a GLOBAL namespace and a collision
  -- must be an error rather than a silently missing login.
  if exists (select 1 from public.field_personas where demo_username = 'nilgiri' and user_id <> v_c7_user) then
    raise exception 'demo_username nilgiri is already held by another seed file. Claim a free one in the registry in seed-demo.sql.';
  end if;
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash)
  select v_c7_acct, v_c7_user, 'customer', 'Nilgiri Precision', 'nilgiri', encode(digest('nilgiri', 'sha256'), 'hex')
  where not exists (select 1 from public.field_personas where demo_username = 'nilgiri');

  -- credit terms for this customer, so due_date is a configured fact and not a constant
  insert into public.tenant_config (account_id, key, value)
  values (v_team, 'customer:' || v_c7::text || ':ar.credit_days', '45'::jsonb)
  on conflict (account_id, key) do nothing;

  /* ── the blanket PO ─────────────────────────────────────────────────────────────────────────── */
  insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount,
                                           effective_date, expiry_date, alert_threshold_pct)
  select v_team, v_c7, 'PO-NP-2026-031', 60000.00,
         (now() at time zone 'Asia/Kolkata')::date - 120, (now() at time zone 'Asia/Kolkata')::date + 245, 80
  where not exists (select 1 from public.spend_authorisations where account_id = v_team and po_number = 'PO-NP-2026-031');
  v_sa := (select id from public.spend_authorisations where account_id = v_team and po_number = 'PO-NP-2026-031');

  /* ═══════════════════════════════════════════════════════════════════════════════════════════════
     THE SIX LRs · 001004-001009
       001004  → invoice 009006, SUBMITTED               45 days old, IGST (MAA→BLR)
       001005  → invoice 009007, COURIERED               20 days old, IGST
       001006  → invoice 009008, PAID in full            10 days old, IGST
       001007  → invoice 009009, SUBMITTED + part paid   15 days old, CGST+SGST (within Tamil Nadu)
       001008  → invoice 009010, reversed in full        30 days old, IGST  → CREDITED
       001009  → no invoice at all, so the portal has a shipment with nothing owed on it
     ══════════════════════════════════════════════════════════════════════════════════════════════ */
  for v_f in
    select * from (values
      -- seq, dest_state,  days_ago, pieces, kg,    freight, pickup, handling, mathadi
      ('001004','Karnataka',  47, 6, 165.0, 110000, 12000,  8000, 4000),
      ('001005','Karnataka',  22, 4,  98.0,  95000, 12000,  8000, 4000),
      ('001006','Karnataka',  12, 9, 240.0, 130000, 12000,  8000,    0),
      ('001007','Tamil Nadu', 17, 5, 120.0,  70000, 10000,  6000, 3000),
      ('001008','Karnataka',  32, 7, 190.0, 105000, 12000,  8000,    0),
      ('001009','Karnataka',   4, 3,  64.0,  60000, 10000,  6000,    0)
    ) as t(seq, dest_state, days_ago, pieces, kg, freight, pickup, handling, mathadi)
  loop
    v_lr_no := 'BLIS/MAA/26/' || v_f.seq;
    v_when  := now() - (v_f.days_ago || ' days')::interval;
    v_intra := v_f.dest_state = 'Tamil Nadu';

    insert into public.house_records (
      account_id, lr_number, billing_customer_id,
      consignor_name, consignor_address, consignee_name, consignee_address,
      mode, payment_mode, status,
      origin_location_id, origin_state, destination_location_id, destination_state,
      declared_pieces, gross_weight_declared, gross_weight_actual, chargeable_weight,
      commodity, sfr_number, lr_date, pickup_date,
      picked_up_at, delivered_at, pod_received_at, recipient_name, created_at, last_modified)
    values (
      v_team, v_lr_no, v_c7,
      'Nilgiri Precision Pvt Ltd', 'Survey 88, Ranipet SIPCOT, Ranipet 632403',
      case when v_intra then 'Coimbatore Gearworks' else 'Whitefield Assembly Ltd' end,
      case when v_intra then 'Ganapathy, Coimbatore 641006' else 'ITPL Main Road, Bengaluru 560066' end,
      'air_d2d'::public.transport_mode, 'to_be_billed'::public.payment_mode, 'pod_received'::public.lr_status,
      v_maa, 'Tamil Nadu', case when v_intra then null else v_blr end, v_f.dest_state,
      v_f.pieces, v_f.kg, v_f.kg, v_f.kg,
      'Precision machined parts', 'SFR/FIN2/' || v_f.seq,
      (v_when at time zone 'Asia/Kolkata')::date, (v_when at time zone 'Asia/Kolkata')::date,
      v_when + interval '4 hours', v_when + interval '1 day 6 hours', v_when + interval '1 day 9 hours',
      'Stores desk', v_when, v_when)
    returning id into v_hr;

    insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm, packaging)
    values (v_team, v_hr, v_f.pieces, 50, 40, 35, 'Carton');
    insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number, e_way_bill_number, captured_at)
    values (v_team, v_hr, 'NP/' || v_f.seq, '3316' || v_f.seq || '44', v_when + interval '4 hours');
    insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload, occurred_at)
    values (v_team, 'lr', v_hr, 'LR_CREATED', 'system',
            jsonb_build_object('seed', true, 'lane', 'fin2', 'lr_number', v_lr_no), v_when);

    -- sell side. MATHADI is the disbursement (0 % GST, no SAC) that keeps the tax summary honest.
    v_line_no := 0;
    for v_line in
      select * from (values
        ('FREIGHT',  'Air freight',      v_f.freight),
        ('PICKUP',   'Pickup transport', v_f.pickup),
        ('HANDLING', 'Terminal handling',v_f.handling),
        ('MATHADI',  'Mathadi levy',     v_f.mathadi)
      ) as c(code, descr, amount)
    loop
      continue when v_line.amount = 0;
      v_line_no := v_line_no + 1;
      insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description,
                                          quantity, unit, rate_paise, amount_paise, sac_code, is_disbursement, created_at)
      select v_team, v_hr, v_line_no, v_line.code, v_line.descr, 1, 'SHIPMENT', v_line.amount, v_line.amount,
             a.sac_code, a.is_disbursement, v_when
        from public.charge_tax_attributes a
       where a.account_id = v_team and a.charge_code = v_line.code;
    end loop;

    raise notice 'FIN2 SEED: LR % (% -> %) % charge line(s)', v_lr_no, 'Tamil Nadu', v_f.dest_state, v_line_no;
  end loop;

  /* ═══════════════════════════════════════════════════════════════════════════════════════════════
     THE FIVE INVOICES · totals summed from the charge lines just written, so an invoice can never
     disagree with the LR it bills. GST follows packages/domain/src/gst.ts: the rate per charge code
     from charge_tax_attributes, CGST/SGST when origin state = destination state and IGST when not,
     the odd paisa on SGST, disbursements at 0 % with no SAC.
     ══════════════════════════════════════════════════════════════════════════════════════════════ */
  for v_g in
    select * from (values
      ('BLI/26-27/009006', '001004', 'Karnataka',  45),
      ('BLI/26-27/009007', '001005', 'Karnataka',  20),
      ('BLI/26-27/009008', '001006', 'Karnataka',  10),
      ('BLI/26-27/009009', '001007', 'Tamil Nadu', 15),
      ('BLI/26-27/009010', '001008', 'Karnataka',  30)
    ) as g(inv_no, lr_seq, dest_state, days_ago)
  loop
    v_when  := now() - (v_g.days_ago || ' days')::interval;
    v_intra := v_g.dest_state = 'Tamil Nadu';
    v_hr    := (select id from public.house_records where account_id = v_team and lr_number = 'BLIS/MAA/26/' || v_g.lr_seq);

    -- BORN A DRAFT, ISSUED LAST (TRZ-179, dom121). An issued invoice is sealed in the database: its
    -- amounts, its lines and its row cannot be edited or added to once status is 'issued'. This
    -- fixture used to insert the header already issued with zero amounts and then fill in the lines
    -- and the totals, which is exactly the edit the seal now refuses. It follows the order
    -- invoiceService.issue() follows instead: build the draft, draw the PO down, then ONE update
    -- that issues it. The number, date and issued_at ride on the draft (the issued-shape check only
    -- binds an issued row), so the row the seed leaves behind is the row it always left.
    insert into public.customer_invoices (
      account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
      origin_state, destination_state, place_of_supply, gst_type, currency,
      taxable_paise, disbursement_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise, grand_total_paise,
      notes, issued_at, created_at, last_modified)
    values (
      v_team, 'individual'::public.invoice_type, 'draft'::public.customer_invoice_status,
      v_g.inv_no, '2026-27', (v_when at time zone 'Asia/Kolkata')::date, v_c7,
      'Tamil Nadu', v_g.dest_state, v_g.dest_state,
      case when v_intra then 'cgst_sgst' else 'igst' end::public.gst_type, 'INR',
      0, 0, 0, 0, 0, 0, 0,
      'FIN2 lane fixture · invented, Broekman-shaped (docs/14)',
      v_when, v_when, v_when)
    returning id into v_inv;
    v_inv_map := v_inv_map || jsonb_build_object(v_g.inv_no, v_inv::text);

    v_taxable := 0; v_disb := 0; v_cgst := 0; v_sgst := 0; v_igst := 0; v_line_no := 0;
    for v_line in
      select cl.id as charge_line_id, cl.house_record_id, cl.charge_code, cl.description, cl.sac_code,
             cl.is_disbursement, cl.quantity, cl.unit, cl.rate_paise, cl.amount_paise,
             coalesce(a.gst_rate_pct, 0) as gst_rate_pct, hr.lr_number
        from public.lr_charge_lines cl
        join public.house_records hr on hr.id = cl.house_record_id
        left join public.charge_tax_attributes a on a.account_id = cl.account_id and a.charge_code = cl.charge_code
       where cl.account_id = v_team and cl.house_record_id = v_hr
       order by cl.line_no
    loop
      v_line_no := v_line_no + 1;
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
        v_line.is_disbursement, case when v_line.is_disbursement then 0 else v_line.gst_rate_pct end,
        case when v_intra then v_line_tax / 2 else 0 end,
        case when v_intra then v_line_tax - (v_line_tax / 2) else 0 end,
        case when v_intra then 0 else v_line_tax end,
        v_line.amount_paise + v_line_tax, v_when);

      if v_line.is_disbursement then v_disb := v_disb + v_line.amount_paise;
      else
        v_taxable := v_taxable + v_line.amount_paise;
        if v_intra then
          v_cgst := v_cgst + (v_line_tax / 2);
          v_sgst := v_sgst + (v_line_tax - (v_line_tax / 2));
        else v_igst := v_igst + v_line_tax; end if;
      end if;
    end loop;

    insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id, created_at)
    values (v_team, v_inv, v_hr, v_when);

    v_tax := v_cgst + v_sgst + v_igst;
    update public.customer_invoices set
      taxable_paise = v_taxable, disbursement_paise = v_disb,
      cgst_paise = v_cgst, sgst_paise = v_sgst, igst_paise = v_igst,
      total_tax_paise = v_tax, grand_total_paise = v_taxable + v_disb + v_tax, last_modified = v_when
    where id = v_inv;
    update public.house_records set status = 'invoiced', last_modified = v_when where id = v_hr;

    -- the drawdown, through the REAL function, so the ledger row is one the system would produce
    v_res := public.draw_down_spend_authorisation(
      v_team, v_sa, v_inv, v_taxable + v_disb + v_tax, null, 'system');
    -- the issue itself: the one UPDATE that turns the draft into a sealed document. It fires
    -- provision_entry_for_issued_invoice (dom018), as the original insert-as-issued did.
    update public.customer_invoices set status = 'issued', spend_authorisation_id = v_sa, po_reference = 'PO-NP-2026-031'
     where id = v_inv;

    raise notice 'FIN2 SEED: invoice % taxable=% tax=% disb=% total=% · PO remaining %',
      v_g.inv_no, v_taxable, v_tax, v_disb, v_taxable + v_disb + v_tax, v_res->>'balance_after_paise';
  end loop;

  /* ═══════════════════════════════════════════════════════════════════════════════════════════════
     THE SUBMISSION LIFECYCLE · migration 018's trigger has already created one `pending` provision
     entry per issued invoice. These four UPDATEs are the acts an operator performs, and between
     them they make every value of the client's §15.1 vocabulary reachable in the demo.
     ══════════════════════════════════════════════════════════════════════════════════════════════ */
  -- 009006 · submitted, nothing received: the ordinary state of an ageing invoice
  update public.provision_entries pe set submission_state = 'submitted',
         submission_date = (now() at time zone 'Asia/Kolkata')::date - 43,
         submission_reference = 'NP-AP/2026/1187', last_modified = now()
    from public.customer_invoices ci
   where ci.id = pe.customer_invoice_id and ci.invoice_number = 'BLI/26-27/009006';

  -- 009007 · submitted then couriered, with the docket an operator actually chases
  update public.provision_entries pe set submission_state = 'couriered',
         submission_date = (now() at time zone 'Asia/Kolkata')::date - 19,
         courier_date    = (now() at time zone 'Asia/Kolkata')::date - 17,
         courier_vendor = 'Professional Couriers', courier_reference = 'PC/CHN/884120', last_modified = now()
    from public.customer_invoices ci
   where ci.id = pe.customer_invoice_id and ci.invoice_number = 'BLI/26-27/009007';

  -- 009008 · submitted, then paid in full → PAID is derived, never set
  update public.provision_entries pe set submission_state = 'submitted',
         submission_date = (now() at time zone 'Asia/Kolkata')::date - 9,
         submission_reference = 'NP-AP/2026/1204', last_modified = now()
    from public.customer_invoices ci
   where ci.id = pe.customer_invoice_id and ci.invoice_number = 'BLI/26-27/009008';

  -- 009009 · submitted, and part paid → still SUBMITTED, and outstanding for the rest
  update public.provision_entries pe set submission_state = 'submitted',
         submission_date = (now() at time zone 'Asia/Kolkata')::date - 14,
         submission_reference = 'NP-AP/2026/1195',
         notes = 'Customer disputes the terminal handling line; part payment released pending a credit note.',
         last_modified = now()
    from public.customer_invoices ci
   where ci.id = pe.customer_invoice_id and ci.invoice_number = 'BLI/26-27/009009';

  /* ── the receipts, through the real guard trigger (FN010/FN011) ─────────────────────────────── */
  -- 009008 paid in full, in two instalments, because "partial payment is representable" is the claim
  insert into public.invoice_receipts (account_id, customer_invoice_id, direction, receipt_date, amount_paise, method, reference, remarks)
  select v_team, ci.id, 'receipt', (now() at time zone 'Asia/Kolkata')::date - 4,
         (ci.grand_total_paise * 6) / 10, 'neft', 'UTR/NP/2026/44118', 'First instalment'
    from public.customer_invoices ci where ci.account_id = v_team and ci.invoice_number = 'BLI/26-27/009008';
  insert into public.invoice_receipts (account_id, customer_invoice_id, direction, receipt_date, amount_paise, method, reference, remarks)
  select v_team, ci.id, 'receipt', (now() at time zone 'Asia/Kolkata')::date - 1,
         ci.grand_total_paise - public.invoice_paid_paise(ci.id), 'neft', 'UTR/NP/2026/44902', 'Balance'
    from public.customer_invoices ci where ci.account_id = v_team and ci.invoice_number = 'BLI/26-27/009008';

  -- 009009 part paid: 40 %, so it ages on the 60 % that is still owed
  insert into public.invoice_receipts (account_id, customer_invoice_id, direction, receipt_date, amount_paise, method, reference, remarks)
  select v_team, ci.id, 'receipt', (now() at time zone 'Asia/Kolkata')::date - 6,
         (ci.grand_total_paise * 4) / 10, 'rtgs', 'UTR/NP/2026/44510', 'Part payment against disputed invoice'
    from public.customer_invoices ci where ci.account_id = v_team and ci.invoice_number = 'BLI/26-27/009009';

  /* ═══════════════════════════════════════════════════════════════════════════════════════════════
     THE CREDIT NOTE · 009010 reversed in full.
     Header and lines hand-built (a seed cannot call TypeScript); the BEHAVIOUR — the ledger
     reversal, the document withdrawal, the release of the LR link — goes through the real functions
     and the real triggers, exactly as the drawdowns above do. The tax is the tax that was charged:
     each line credits at the gst_rate_pct its invoice line carried, and migration 017's FN007
     trigger refuses the header if its GST does not mirror the invoice's.
     ══════════════════════════════════════════════════════════════════════════════════════════════ */
  v_inv := (v_inv_map->>'BLI/26-27/009010')::uuid;
  v_when := now() - interval '3 days';

  insert into public.credit_notes (
    account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
    origin_state, destination_state, place_of_supply, gst_type, currency,
    taxable_paise, disbursement_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise, grand_total_paise,
    notes, created_at, last_modified)
  select v_team, ci.id, v_c7, 'draft', 'full', 'service_not_rendered',
         'Consignment returned undelivered at the consignee''s instruction; the movement was not performed.',
         ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type, 'INR',
         ci.taxable_paise, ci.disbursement_paise, ci.cgst_paise, ci.sgst_paise, ci.igst_paise,
         ci.total_tax_paise, ci.grand_total_paise,
         'FIN2 lane fixture · invented, Broekman-shaped (docs/14)', v_when, v_when
    from public.customer_invoices ci where ci.id = v_inv
  returning id into v_cn;

  insert into public.credit_note_lines (
    account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description,
    sac_code, quantity, unit, taxable_paise, is_disbursement, gst_rate_pct,
    cgst_paise, sgst_paise, igst_paise, line_total_paise, created_at)
  select v_team, v_cn, cil.id, cil.house_record_id, cil.line_no, cil.charge_code, cil.description,
         cil.sac_code, cil.quantity, cil.unit, cil.taxable_paise, cil.is_disbursement, cil.gst_rate_pct,
         cil.cgst_paise, cil.sgst_paise, cil.igst_paise, cil.line_total_paise, v_when
    from public.customer_invoice_lines cil where cil.customer_invoice_id = v_inv order by cil.line_no;

  -- the PO gets its balance back, through the append-only ledger and capped at what 009010 drew
  v_res := public.reverse_spend_drawdown(v_team, v_sa, v_inv, v_cn,
             (select grand_total_paise from public.credit_notes where id = v_cn), null, 'system');

  -- the stored copy stops being reachable; the LR link is RELEASED, not deleted, so the invoice
  -- keeps the record of what it billed and the shipment is billable again
  v_withdrawn := public.withdraw_invoice_documents(v_team, v_inv,
    'Invoice BLI/26-27/009010 was reversed in full by credit note BLC/26-27/009001.');
  update public.invoice_lr_links set released_at = v_when,
         release_reason = 'Reversed in full by credit note BLC/26-27/009001.'
   where customer_invoice_id = v_inv and released_at is null;
  update public.house_records hr set status = 'pod_received', last_modified = v_when
    from public.invoice_lr_links l
   where l.customer_invoice_id = v_inv and hr.id = l.house_record_id and hr.status = 'invoiced';

  update public.credit_notes set status = 'issued', credit_note_number = 'BLC/26-27/009001',
         financial_year = '2026-27', credit_note_date = (v_when at time zone 'Asia/Kolkata')::date,
         spend_authorisation_id = v_sa, po_reference = 'PO-NP-2026-031',
         drawdown_reversed_paise = (v_res->>'reversed_paise')::bigint,
         documents_withdrawn = v_withdrawn, issued_at = v_when, last_modified = v_when
   where id = v_cn;

  raise notice 'FIN2 SEED: credit note BLC/26-27/009001 reversed % paise, PO balance now %, % document(s) withdrawn',
    v_res->>'reversed_paise', v_res->>'balance_after_paise', v_withdrawn;

  /* ── THE COUNTERS CONTINUE AFTER THE HIGHEST SEEDED NUMBER (22 Oct 2026) ─────────────────────────
     Seeds still never CALL the allocators (the reserved-block policy in seed-demo.sql), but the series
     is one series: the next invoice a user issues for this tenant in 2026-27 must be BLI/26-27/009011,
     and the next credit note BLC/26-27/009002, not 000001 beside a seeded 009001. greatest() so a re-run,
     or a database whose counter is already further on, is never moved backwards. */
  insert into public.invoice_number_counters (account_id, financial_year, last_seq)
    values (v_team, '2026-27', 9010)
    on conflict (account_id, financial_year) do update set last_seq = greatest(public.invoice_number_counters.last_seq, excluded.last_seq), last_modified = now();
  insert into public.credit_note_number_counters (account_id, financial_year, last_seq)
    values (v_team, '2026-27', 9001)
    on conflict (account_id, financial_year) do update set last_seq = greatest(public.credit_note_number_counters.last_seq, excluded.last_seq), last_modified = now();

  /* ── the customer's portal view, built from all of it ─────────────────────────────────────────
     refresh_portal_projection() checks the CALLER against the relationship (035) and the seed runs
     as superuser with no auth.uid() at all, so it would refuse — correctly. Same borrow
     seed-demo-portal.sql uses: the customer's identity for the length of that one call, which is
     what the portal itself does on every request. set_config(..., true) is transaction-local and
     unwinds with this block. */
  perform set_config('request.jwt.claims', json_build_object('sub', v_c7_user, 'role', 'authenticated')::text, true);
  perform public.refresh_portal_projection(v_c7);
  perform set_config('request.jwt.claims', '', true);

  /* ── and the reporting projection, because this file runs AFTER seed-demo-rpt.sql ─────────────
     RPT's own seed rebuilds the projection at the end of its file; every row created here came
     after that, so without this call the thirteen reports would describe a tenant that stopped
     five invoices ago. Deliberately a FULL refresh, the same one RPT uses, rather than projecting
     the rows this file happens to know about: the projection must be able to rebuild from the
     operational tables alone. */
  perform public.rpt_refresh_reporting_projection(v_team);

  raise notice 'FIN2 SEED: % LR(s), % invoice(s), % provision entr(ies), % receipt(s), % credit note(s), portal: % invoice(s) % PO(s)',
    (select count(*) from public.house_records where account_id = v_team and lr_number like 'BLIS/MAA/26/00100%'),
    (select count(*) from public.customer_invoices where account_id = v_team and billing_customer_id = v_c7),
    (select count(*) from public.provision_entries where account_id = v_team and billing_customer_id = v_c7),
    (select count(*) from public.invoice_receipts where account_id = v_team),
    (select count(*) from public.credit_notes where account_id = v_team),
    (select count(*) from public.portal_invoices where account_id = v_c7_acct),
    (select count(*) from public.portal_spend_authorisations where account_id = v_c7_acct);
end $$;
