-- ============================================================================
-- Migrations 040-043 · TRZ-RPT lane · the reporting projection, its projector, the thirteen
-- reports the proposal names, and the guard that keeps a report off an operational table.
-- ============================================================================
-- Two tenants, A and B, each with its own shipment, invoice, PO and cost line. Every assertion that
-- matters is asked TWICE: once as the tenant that owns the row, and once as the tenant that must not
-- see it. Go-live criterion 5 is "all 13 reports generating correctly from live data"; a report that
-- generates correctly for the wrong tenant is not correct.
--
-- Fixtures are created as postgres (service-side setup); every assertion runs as an authenticated
-- user. TEAM accounts, not personal ones: customer_relationships resolves through
-- accounts_memberships, so a personal account reads nothing (has_role_on_account is false).
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(122);

select tests.create_supabase_user('rpt_a', 'rpt_a@test.com');
select tests.create_supabase_user('rpt_b', 'rpt_b@test.com');
set local role postgres;
select public.create_team_account('RptTeamA'::text, tests.get_supabase_uid('rpt_a'));
select public.create_team_account('RptTeamB'::text, tests.get_supabase_uid('rpt_b'));
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('rpt_a'), makerkit.get_account_id_by_slug('rptteama'), 'owner'),
       (tests.get_supabase_uid('rpt_b'), makerkit.get_account_id_by_slug('rptteamb'), 'owner')
on conflict do nothing;

-- ────────────────────────────────────────────────────────────────────────────
-- STRUCTURAL · the isolation convention, verbatim, on every projection table
-- ────────────────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='rpt_shipment_facts'), 4,
  'ST-01: rpt_shipment_facts has the four policies docs/isolation-convention.md §2 requires');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='rpt_invoice_facts'), 4,
  'ST-02: rpt_invoice_facts has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='rpt_invoice_lr_facts'), 4,
  'ST-03: rpt_invoice_lr_facts has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='rpt_cost_facts'), 4,
  'ST-04: rpt_cost_facts has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='rpt_po_facts'), 4,
  'ST-05: rpt_po_facts has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='rpt_projection_state'), 4,
  'ST-06: rpt_projection_state has 4 policies');
select ok((select bool_and(relrowsecurity) from pg_class where relname in
    ('rpt_shipment_facts','rpt_invoice_facts','rpt_invoice_lr_facts','rpt_cost_facts','rpt_po_facts','rpt_projection_state')),
  'ST-07: RLS is enabled on every projection table');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='rpt_report_catalogue'), 1,
  'ST-08: the catalogue is software metadata: readable by everyone, writable by nobody (SELECT policy only)');
select is((select count(*)::int from public.rpt_report_catalogue), 13,
  'ST-09: the catalogue holds exactly the thirteen reports the proposal names');
select is((select count(*)::int from public.rpt_report_catalogue where category='operational'), 5,
  'ST-10: five operational (Booking, DSR, Shipment, POD Pending, Invoice Submission)');
select is((select count(*)::int from public.rpt_report_catalogue where category='financial'), 3,
  'ST-11: three financial (Outstanding, Customer Billing, Consolidated Invoice)');
select is((select count(*)::int from public.rpt_report_catalogue where category='management'), 5,
  'ST-12: five management (Shipment Profile, Gross Profit, Customer Revenue, Transporter Cost, PO Utilisation)');
select ok((select bool_and(t = any (rc.measure_columns))
           from public.rpt_report_catalogue rc, unnest(rc.total_columns) t),
  'ST-13: every total column is a measure column - a footer cannot add up a column the table does not render');
select ok((select bool_and('date_range' = any (filters)) from public.rpt_report_catalogue),
  'ST-14: all thirteen accept the shared date-range filter');
select is((select count(*)::int from public.rpt_report_catalogue rc, unnest(rc.measure_columns) m
            where not exists (select 1 from pg_attribute a
                               where a.attrelid = ('public.' || rc.view_name)::regclass and a.attname = m
                                 and a.attnum > 0 and not a.attisdropped)), 0,
  'ST-15: every measure column the catalogue names is a real column of its report''s view (dom133 added three to the catalogue; a name the view lacks would render as an empty column)');
select is((select (array_agg(a.attname::text order by a.attnum))[array_length(array_agg(a.attname), 1)]
             from pg_attribute a where a.attrelid = 'public.rpt_customer_revenue_report'::regclass and a.attnum > 0 and not a.attisdropped),
          'credited_revenue_paise',
  'ST-16a: Customer Revenue gained credited_revenue_paise at the END (dom133): CREATE OR REPLACE VIEW only appends, so every existing column kept its name and position');
select ok((select count(*) = 2 from pg_attribute a
            where a.attrelid = 'public.rpt_customer_revenue_report'::regclass and a.attnum > 0 and not a.attisdropped
              and a.attname in ('revenue_paise', 'billed_paise')),
  'ST-16b: and revenue_paise and billed_paise are still there under the same names, so the UI keeps working');
select is((select (array_agg(a.attname::text order by a.attnum))[array_length(array_agg(a.attname), 1)]
             from pg_attribute a where a.attrelid = 'public.rpt_customer_billing_report'::regclass and a.attnum > 0 and not a.attisdropped),
          'credit_balance_paise',
  'ST-17: Customer Billing gained credit_balance_paise at the END (dom133), beside outstanding_paise which is unchanged');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.rpt_invoice_facts'::regclass and conname = 'rpt_invoice_facts_credit_balance_tie'),
  'ST-18: the projected credit balance is held to paid + credited - total by a CHECK, like outstanding');

-- every report view carries security_invoker, or it is a definer view and a cross-tenant leak
select ok((select 'security_invoker=true' = any(reloptions) from pg_class where relname=rc.view_name and relkind='v'),
          'ST-SI ' || rc.report_key || ': ' || rc.view_name || ' is a security_invoker view')
from public.rpt_report_catalogue rc order by rc.sort_order;

-- ────────────────────────────────────────────────────────────────────────────
-- THE TOUCHING-GUARD (AT-WEBQ-010) · layer 1, structural
-- ────────────────────────────────────────────────────────────────────────────
select is((select count(*)::int from public.rpt_report_guard_violations()), 0,
  'GD-01: not one of the thirteen reports reads anything outside public.rpt_*');
select ok((select count(*) > 0 from public.rpt_report_dependencies()),
  'GD-02: the dependency walk actually finds dependencies (a guard that scans nothing always passes)');

select ok((select bool_and(d.is_projection) from public.rpt_report_dependencies() d where d.report_key = rc.report_key),
          'GD-DEP ' || rc.report_key || ': reads only projection relations')
from public.rpt_report_catalogue rc order by rc.sort_order;

-- ────────────────────────────────────────────────────────────────────────────
-- THE TOUCHING-GUARD · layer 2, query-level
-- ────────────────────────────────────────────────────────────────────────────
select lives_ok($$ select public.rpt_assert_projection_only('select * from public.rpt_dsr_report') $$,
  'GD-03: a genuine report query passes the probe');
select throws_ok($$ select public.rpt_assert_projection_only('select lr_number from public.house_records') $$,
  'RPT10', null, 'GD-04: reading house_records is refused with the offending relation named');
select throws_ok($$ select public.rpt_assert_projection_only(
    'select r.lr_number from public.rpt_dsr_report r join public.dsr_rows d on d.lr_number = r.lr_number') $$,
  'RPT10', null, 'GD-05: joining SVC''s operational dsr_rows view is refused - the walk is transitive, not one level deep');
select throws_ok($$ select public.rpt_assert_projection_only('update public.rpt_po_facts set po_number = po_number') $$,
  'RPT02', null, 'GD-06: only a SELECT may be a report query');
select throws_ok($$ select public.rpt_assert_projection_only('select 1; select 2') $$,
  'RPT02', null, 'GD-07: a report query is ONE statement');

-- ────────────────────────────────────────────────────────────────────────────
-- FIXTURES · one shipment, one invoice, one PO and one cost line per tenant
-- ────────────────────────────────────────────────────────────────────────────
set local role postgres;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('rptteama'), makerkit.get_account_id_by_slug('rptteama'), 'Rpt Cust A', 'RPT-A1'),
       (makerkit.get_account_id_by_slug('rptteamb'), makerkit.get_account_id_by_slug('rptteamb'), 'Rpt Cust B', 'RPT-B1');

-- A's LR travels on a flight that already has a MAWB, so the master-shipment roll-up (AT-FIN-026)
-- has a real, non-null master_shipment_id/mawb_number to reconcile against. Migration 090 refuses
-- a master shipment created with a MAWB already on it, so the MAWB arrives through the same seed
-- entry point scripts/seed-demo.sql uses (public.trz_seed_assign_mawb), the same pattern
-- doc_generated_documents.test.sql and svc_notifications.test.sql already follow.
insert into public.master_shipments (id, account_id, flight_number, mode)
values ('11111111-1111-1111-1111-111111111101'::uuid, makerkit.get_account_id_by_slug('rptteama'), 'RPT-FLT-1', 'air');
select public.trz_seed_assign_mawb(makerkit.get_account_id_by_slug('rptteama'),
  '11111111-1111-1111-1111-111111111101'::uuid, '098-77001122', null, now() - interval '35 hours');

insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
                                  mode, payment_mode, status, origin_location_id, origin_state,
                                  destination_location_id, destination_state, declared_pieces,
                                  gross_weight_declared, chargeable_weight, delivered_at, lr_date,
                                  master_shipment_id)
select makerkit.get_account_id_by_slug('rptteama'), 'BLIS/MAA/26/970001', cr.id, 'A Consignor', 'A Consignee',
       'air_d2d', 'to_be_billed', 'delivered',
       (select id from public.locations where location_code='MAA'), 'Tamil Nadu',
       (select id from public.locations where location_code='BLR'), 'Karnataka',
       4, 100, 100, now() - interval '30 hours', (now() - interval '2 days')::date,
       '11111111-1111-1111-1111-111111111101'::uuid
from public.customer_relationships cr where cr.customer_code='RPT-A1';

insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
                                  mode, payment_mode, status, origin_location_id, origin_state,
                                  destination_location_id, destination_state, declared_pieces,
                                  gross_weight_declared, chargeable_weight, lr_date)
select makerkit.get_account_id_by_slug('rptteamb'), 'OTH/BOM/26/970001', cr.id, 'B Consignor', 'B Consignee',
       'air_a2a', 'to_be_billed', 'pod_received',
       (select id from public.locations where location_code='BOM'), 'Maharashtra',
       (select id from public.locations where location_code='DEL'), 'Delhi',
       2, 50, 50, (now() - interval '2 days')::date
from public.customer_relationships cr where cr.customer_code='RPT-B1';

-- sell and buy on A's LR, so gross profit is a real subtraction and not a seeded number
insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code,
                                    is_disbursement, rate_paise, amount_paise)
select hr.account_id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', false, 200000, 200000
from public.house_records hr where hr.lr_number='BLIS/MAA/26/970001';
insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code,
                                    is_disbursement, rate_paise, amount_paise)
select hr.account_id, hr.id, 2, 'MATHADI', 'Mathadi', null, true, 7000, 7000
from public.house_records hr where hr.lr_number='BLIS/MAA/26/970001';
insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description,
                                  rate_paise, amount_paise, vendor_name)
select hr.account_id, hr.id, 1, 'AIR_FREIGHT', 'Airline', 125000, 125000, 'Pgtap Airline'
from public.house_records hr where hr.lr_number='BLIS/MAA/26/970001';

-- an issued invoice on A's LR. ISSUED LAST (TRZ-179, dom121): an issued invoice is sealed, so the
-- header goes in as a draft carrying its number and date, takes its link and line, and is issued by the
-- one update the service uses, below.
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date,
                                      billing_customer_id, origin_state, destination_state, place_of_supply,
                                      gst_type, taxable_paise, disbursement_paise, igst_paise,
                                      total_tax_paise, grand_total_paise, issued_at)
select makerkit.get_account_id_by_slug('rptteama'), 'individual', 'draft', 'RPTTAP/26-27/00001', '2026-27',
       (now() - interval '40 days')::date, cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst',
       200000, 7000, 36000, 36000, 243000, now() - interval '40 days'
from public.customer_relationships cr where cr.customer_code='RPT-A1';
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id from public.customer_invoices ci, public.house_records hr
where ci.invoice_number='RPTTAP/26-27/00001' and hr.lr_number='BLIS/MAA/26/970001';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code,
                                           description, sac_code, rate_paise, taxable_paise, is_disbursement,
                                           gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', 200000, 200000, false, 18, 36000, 236000
from public.customer_invoices ci, public.house_records hr
where ci.invoice_number='RPTTAP/26-27/00001' and hr.lr_number='BLIS/MAA/26/970001';
-- (the invoice stays a draft until it has drawn the PO below: since dom186 an invoice draws as it is issued, and is issued after the draw)

-- a blanket PO for each tenant, drawn down only on A's
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
select makerkit.get_account_id_by_slug('rptteama'), cr.id, 'PO-RPTTAP-A', 10000.00, (now() - interval '90 days')::date, (now() + interval '275 days')::date, 80
from public.customer_relationships cr where cr.customer_code='RPT-A1';
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
select makerkit.get_account_id_by_slug('rptteamb'), cr.id, 'PO-RPTTAP-B', 5000.00, (now() - interval '90 days')::date, (now() + interval '275 days')::date, 80
from public.customer_relationships cr where cr.customer_code='RPT-B1';

-- ────────────────────────────────────────────────────────────────────────────
-- TENANT A · project, then read
-- ────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('rpt_a');

select ok((select public.draw_down_spend_authorisation(
             makerkit.get_account_id_by_slug('rptteama'),
             (select id from public.spend_authorisations where po_number='PO-RPTTAP-A'),
             (select id from public.customer_invoices where invoice_number='RPTTAP/26-27/00001'),
             243000, null, 'web')) ? 'ledger_id',
  'PJ-00: the drawdown goes through the real FIN-05 function, so the ledger holds a producible state');
update public.customer_invoices set status = 'issued' where invoice_number='RPTTAP/26-27/00001';

select ok((select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rptteama')))
            ->> 'mode' = 'full',
  'PJ-01: tenant A can rebuild its own projection as an ordinary authenticated session (no service role)');
select is((select count(*)::int from public.rpt_shipment_facts), 1, 'PJ-02: A sees exactly its own one shipment fact');
select is((select count(*)::int from public.rpt_invoice_facts), 1, 'PJ-03: A sees its one invoice fact');
select is((select count(*)::int from public.rpt_invoice_lr_facts), 1, 'PJ-04: A sees its one (invoice, LR) fact');
select is((select count(*)::int from public.rpt_cost_facts), 1, 'PJ-05: A sees its one cost fact');
select is((select count(*)::int from public.rpt_po_facts), 1, 'PJ-06: A sees its one PO fact');

-- the arithmetic, against numbers written by hand above and never by the query under test
select is((select revenue_paise from public.rpt_shipment_facts), 200000::bigint,
  'AR-01: revenue is the non-disbursement charge lines only (200000; the 7000 Mathadi is excluded, docs/01 §11)');
select is((select disbursement_paise from public.rpt_shipment_facts), 7000::bigint,
  'AR-02: the disbursement is carried, not discarded');
select is((select cost_paise from public.rpt_shipment_facts), 125000::bigint, 'AR-03: cost is the buy lines');
select is((select gross_profit_paise from public.rpt_shipment_facts), 75000::bigint,
  'AR-04: GP = 200000 - 125000 = 75000');
select is((select gross_profit_pct from public.rpt_shipment_facts), 37.5000::numeric,
  'AR-05: GP% = 37.5 (grossProfit.ts, computed on revenue excluding the disbursement)');
select ok((select gross_profit_paise = revenue_paise - cost_paise from public.rpt_shipment_facts),
  'AR-06: the projection''s own CHECK holds on a real row');
select is((select credited_revenue_paise from public.rpt_shipment_facts), 0::bigint,
  'AR-07: no credit note touches this LR, so its revenue is the charge lines exactly as before dom133 and nothing is netted');
select ok((select credited_taxable_paise = 0 and credit_balance_paise = 0 from public.rpt_invoice_facts),
  'AR-08: and its invoice has credited no taxable value and holds no customer credit balance');

-- dom098 · the four roll-ups beyond month, each date_trunc's own answer, not a derived guess
select is((select period_day from public.rpt_shipment_facts), date_trunc('day', (now() - interval '2 days'))::date,
  'AR-15: period_day is date_trunc(day, lr_date)');
select is((select period_week from public.rpt_shipment_facts), date_trunc('week', (now() - interval '2 days'))::date,
  'AR-16: period_week is date_trunc(week, lr_date)');
select is((select period_quarter from public.rpt_shipment_facts), date_trunc('quarter', (now() - interval '2 days'))::date,
  'AR-17: period_quarter is date_trunc(quarter, lr_date)');
select is((select period_year from public.rpt_shipment_facts), date_trunc('year', (now() - interval '2 days'))::date,
  'AR-18: period_year is date_trunc(year, lr_date)');
select ok((select period_month = date_trunc('month', (now() - interval '2 days'))::date from public.rpt_shipment_facts),
  'AR-19: period_month is untouched by dom098 - still date_trunc(month, lr_date)');

select ok((select pod_pending from public.rpt_shipment_facts),
  'AR-07: delivered with no POD is POD-pending');
select ok((select bool_and(hours_pending >= 0) from public.rpt_pod_pending_report),
  'AR-08: no POD-pending row is waiting a NEGATIVE number of hours (a fixture delivered in the future once showed -6)');
select is((select outstanding_paise from public.rpt_invoice_facts), 243000::bigint,
  'AR-09: an issued invoice with no payment record is outstanding in full');
select is((select ageing_bucket from public.rpt_invoice_facts), '31-60',
  'AR-10: an invoice dated 40 days ago falls in the 31-60 bracket');
-- Wave 5 (TRZ-FIN2) built FIN-10, and this assertion changed with it rather than being deleted.
-- It used to read SUBMITTED, because `issued` was the only input the derivation had. The tracker
-- now separates the invoice's state from the ACT of submitting it, and this fixture issues an
-- invoice and records nothing further — so the honest answer is PENDING: raised, not yet submitted.
-- AR-11b is the half that was previously impossible: recording the act moves it, and recording
-- payment moves it again, without anybody being able to type the status in.
select is((select submission_status from public.rpt_invoice_facts), 'PENDING',
  'AR-11: an invoice that has been issued and not yet submitted reads PENDING — issuing is not submitting, which is the distinction the old derivation could not make');
select is((select public.provision_submission_status('issued', 'couriered', 243000, 0, 0)), 'COURIERED',
  'AR-11b: COURIERED is reachable now, from the recorded act in public.provision_entries (018)');
select is((select public.provision_submission_status('issued', 'submitted', 243000, 0, 243000)), 'PAID',
  'AR-11c: and PAID, from receipts covering the balance. Both were unreachable when this file was written');
select is((select consumed_paise from public.rpt_po_facts), 243000::bigint,
  'AR-12: PO consumed is the sum of the append-only ledger, not a stored balance');
select ok((select p.remaining_paise = public.spend_authorisation_balance_paise(p.source_spend_authorisation_id)
           from public.rpt_po_facts p),
  'AR-13: the PO report and spend_authorisation_balance_paise() cannot disagree');
select ok((select not threshold_reached from public.rpt_po_facts),
  'AR-14: 243000 of 1000000 is 24.3%, below the 80% alert threshold');

-- AT-FIN-026 · the master-shipment roll-up columns pass through rpt_gross_profit_report unchanged
select is((select master_shipment_id from public.rpt_gross_profit_report where lr_number='BLIS/MAA/26/970001'),
  '11111111-1111-1111-1111-111111111101'::uuid,
  'AR-20: master_shipment_id on the gross-profit row is the flight the LR actually travelled on');
select is((select mawb_number from public.rpt_gross_profit_report where lr_number='BLIS/MAA/26/970001'),
  '098-77001122',
  'AR-21: mawb_number on the gross-profit row is the MAWB assigned to that flight');

-- ────────────────────────────────────────────────────────────────────────────
-- AT-WEBQ-009 · the incremental pass consumes domain_events from the cursor
-- ────────────────────────────────────────────────────────────────────────────
select is((select count(*)::int from public.rpt_booking_report where lr_number='BLIS/MAA/26/970002'), 0,
  'EV-01: the second LR is not in the booking register yet');
select ok((select public.emit_domain_event(makerkit.get_account_id_by_slug('rptteama'), 'lr',
    (select id from public.house_records where lr_number='BLIS/MAA/26/970001'), 'DELIVERY_COMPLETED',
    '{"pgtap":true}'::jsonb, 'web')) > 0,
  'EV-02: an event lands on the spine');

set local role postgres;
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
                                  mode, payment_mode, status, declared_pieces, gross_weight_declared, lr_date)
select makerkit.get_account_id_by_slug('rptteama'), 'BLIS/MAA/26/970002', cr.id, 'A Consignor 2', 'A Consignee 2',
       'road', 'to_be_billed', 'draft', 1, 10, (now())::date
from public.customer_relationships cr where cr.customer_code='RPT-A1';
select makerkit.authenticate_as('rpt_a');

select ok((select public.emit_domain_event(makerkit.get_account_id_by_slug('rptteama'), 'lr',
    (select id from public.house_records where lr_number='BLIS/MAA/26/970002'), 'LR_CREATED',
    '{"pgtap":true}'::jsonb, 'web')) > 0,
  'EV-03: the new LR emits LR_CREATED');
select ok((select public.rpt_consume_events(makerkit.get_account_id_by_slug('rptteama'), 1000))
            ->> 'mode' = 'incremental',
  'EV-04: the incremental pass runs from the cursor the full rebuild left behind');
select is((select count(*)::int from public.rpt_booking_report where lr_number='BLIS/MAA/26/970002'), 1,
  'EV-05: AT-WEBQ-009 acceptance - inserting an LR domain event produces the booking-register row');
select is((select count(*)::int from public.rpt_shipment_facts), 2, 'EV-06: two shipment facts now, still only A''s');
select ok((select (public.rpt_consume_events(makerkit.get_account_id_by_slug('rptteama'), 1000))->>'events' = '0'),
  'EV-07: a second pass consumes nothing - the cursor advanced, so events are not replayed forever');

-- ────────────────────────────────────────────────────────────────────────────
-- TENANT B · the cross-tenant proof, one assertion per report
-- Every one of the thirteen must show B exactly B's rows and none of A's.
-- ────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('rpt_b');
select ok((select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rptteamb')))
            ->> 'mode' = 'full',
  'XT-00: B rebuilds its own projection');

select is((select count(*)::int from public.rpt_shipment_facts where account_id = makerkit.get_account_id_by_slug('rptteama')), 0,
  'XT-01: A''s shipment facts are invisible to B');
select is((select count(*)::int from public.rpt_invoice_facts where account_id = makerkit.get_account_id_by_slug('rptteama')), 0,
  'XT-02: A''s invoice facts are invisible to B');
select is((select count(*)::int from public.rpt_invoice_lr_facts where account_id = makerkit.get_account_id_by_slug('rptteama')), 0,
  'XT-03: A''s (invoice, LR) facts are invisible to B');
select is((select count(*)::int from public.rpt_cost_facts where account_id = makerkit.get_account_id_by_slug('rptteama')), 0,
  'XT-04: A''s COST facts are invisible to B (buy side, CONF-07)');
select is((select count(*)::int from public.rpt_po_facts where account_id = makerkit.get_account_id_by_slug('rptteama')), 0,
  'XT-05: A''s PO facts are invisible to B');
select is((select count(*)::int from public.rpt_projection_state where account_id = makerkit.get_account_id_by_slug('rptteama')), 0,
  'XT-06: even the projector cursor is tenant-scoped');

select is((select count(*)::int from public.rpt_booking_report where lr_number like 'BLIS/%'), 0,
  'XT-R01 booking: none of A''s LRs');
select is((select count(*)::int from public.rpt_dsr_report where lr_number like 'BLIS/%'), 0,
  'XT-R02 dsr: none of A''s LRs');
select is((select count(*)::int from public.rpt_shipment_report where lr_number like 'BLIS/%'), 0,
  'XT-R03 shipment: none of A''s LRs');
select is((select count(*)::int from public.rpt_pod_pending_report), 0,
  'XT-R04 pod_pending: A''s delivered-without-POD LR does not appear for B');
select is((select count(*)::int from public.rpt_invoice_submission_report), 0,
  'XT-R05 invoice_submission: A''s invoice does not appear for B');
select is((select count(*)::int from public.rpt_outstanding_report), 0,
  'XT-R06 outstanding: A''s receivable does not appear for B');
select is((select count(*)::int from public.rpt_customer_billing_report), 0,
  'XT-R07 customer_billing: A''s billing month does not appear for B');
select is((select count(*)::int from public.rpt_consolidated_invoice_report), 0,
  'XT-R08 consolidated_invoice: nothing of A''s');
select is((select count(*)::int from public.rpt_shipment_profile_report where customer_code = 'RPT-A1'), 0,
  'XT-R09 shipment_profile: A''s customer does not appear for B');
select is((select count(*)::int from public.rpt_gross_profit_report where customer_code = 'RPT-A1'), 0,
  'XT-R10 gross_profit: A''s revenue and cost are invisible to B (the report B DOES see is its own LR)');
select is((select count(*)::int from public.rpt_gross_profit_report where master_shipment_id = '11111111-1111-1111-1111-111111111101'::uuid), 0,
  'XT-R14 gross_profit: A''s master_shipment_id is invisible to B (AT-FIN-026)');
select is((select count(*)::int from public.rpt_gross_profit_report where mawb_number = '098-77001122'), 0,
  'XT-R15 gross_profit: A''s mawb_number is invisible to B (AT-FIN-026)');
select is((select count(*)::int from public.rpt_customer_revenue_report), 0,
  'XT-R11 customer_revenue: A''s revenue does not appear for B');
select is((select count(*)::int from public.rpt_transporter_cost_report), 0,
  'XT-R12 transporter_cost: A''s vendor spend does not appear for B');
select is((select count(*)::int from public.rpt_po_utilisation_report where po_number = 'PO-RPTTAP-A'), 0,
  'XT-R13 po_utilisation: A''s PO does not appear for B');

-- and B genuinely does see its OWN rows: a test that passes because everything is empty proves nothing
select is((select count(*)::int from public.rpt_booking_report), 1,
  'XT-07: B sees exactly its own one LR in the booking register (the zero-rows assertions above are not vacuous)');
select is((select count(*)::int from public.rpt_po_utilisation_report where po_number='PO-RPTTAP-B'), 1,
  'XT-08: B sees its own PO');
select is((select count(*)::int from public.rpt_report_catalogue), 13,
  'XT-09: the catalogue itself is shared software metadata, identical for both tenants');

-- B's own LR carries no charge line at all, which is the zero-revenue case grossProfit.ts is explicit about
select ok((select gross_profit_pct is null from public.rpt_gross_profit_report where lr_number='OTH/BOM/26/970001'),
  'XT-R10b: GP%% at zero revenue is NULL in the report too, never 0 and never Infinity (grossProfit.ts)');

-- dom098 · the four new roll-ups are exactly as tenant-isolated as period_month
select is((select count(*)::int from public.rpt_gross_profit_report
             where period_day = date_trunc('day', (now() - interval '2 days'))::date and lr_number like 'BLIS/%'), 0,
  'XT-R10c: filtering by A''s period_day bucket while authenticated as B still returns none of A''s rows');
select ok((select period_day is not null and period_week is not null
             and period_quarter is not null and period_year is not null
           from public.rpt_gross_profit_report where lr_number = 'OTH/BOM/26/970001'),
  'XT-R10d: B''s own report row carries all four new roll-ups, not nulls (the isolation check above is not vacuous)');

-- B's own LR has never been assigned to a flight: master_shipment_id/mawb_number are NULL, an
-- explicit "unassigned" bucket rather than a row the roll-up silently drops (AT-FIN-026)
select ok((select master_shipment_id is null and mawb_number is null
           from public.rpt_gross_profit_report where lr_number='OTH/BOM/26/970001'),
  'XT-R10e: an LR not yet assigned to a flight carries NULL master_shipment_id/mawb_number, not a dropped row');

-- A projector call for an account the caller holds no role on is REFUSED, not quietly ignored. Silence
-- is the docs/03 §8 failure mode; an operator who mistypes an account id must be told, not handed an
-- empty rebuild that looks like it worked.
select throws_ok($$ select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rptteama')) $$,
  '42501', null,
  'XT-10: B asking to project A''s account is refused by RLS - loudly, not as a silent no-op');
select is((select count(*)::int from public.rpt_shipment_facts where account_id = makerkit.get_account_id_by_slug('rptteama')), 0,
  'XT-11: and A''s rows are still invisible afterwards');

select * from finish();
ROLLBACK;
