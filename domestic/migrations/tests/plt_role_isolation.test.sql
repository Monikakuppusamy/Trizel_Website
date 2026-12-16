-- ============================================================================
-- dom113 · the sell side and the credentials · role isolation · pgTAP
-- ============================================================================
-- TWO HOLES, ONE ACCEPTANCE CRITERION EACH, both measured on 13 Oct 2026 on a freshly built and
-- seeded schema, signed in as the seeded driver `ravi` (platform role lsp_driver, two permissions):
--
--   HOLE 1   credit_notes 1 of 1 · invoice_receipts 3 of 3 · rpt_invoice_facts 12 of 12 · rpt_po_facts 6 of 6
--            (and, through them, three more tables and six report views: seven tables, not four)
--   HOLE 2   field_personas: 12 rows, 12 password hashes, 12 phone numbers, 12 usernames
--
-- SAME ACCOUNT, SAME ROWS, DIFFERENT ANSWER is plt_cost_visibility's standard and it is this file's:
-- the field seats are refused, and the desk seats on the same account read exactly what they read
-- before. A refusal proved against an empty table, or against a session that was simply broken,
-- proves nothing, so every refusal here sits beside a fixture that is real (FIX) and a seat that
-- still reads something it should (LOCK, CTRL).
--
-- WHAT THIS FILE DOES NOT CLAIM. The census over EVERY domestic relation that carries a money
-- column lives in packages/domain/tests/pltNegativePaths.integration.test.ts, where it can read the
-- migrations to know which relations are ours. Here the claim is the narrow, exact one: these
-- thirteen relations, the ten columns of field_personas, and the three functions dom113 re-defined.
-- The five functions that WRITE field_personas are exercised, unchanged, by
-- flt_fleet_management.test.sql and rol_membership_authority.test.sql, which is the evidence that
-- the new write gate did not break them.
--
-- Runs before the demo seed; every fixture below is its own.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(124);

-- Two helpers, both SECURITY INVOKER on purpose: they must run as the CALLER, under the caller's
-- own RLS and column privileges, or they would measure the helper and not the policy.
create function tests.ri_rows(p_rel text) returns bigint language plpgsql as $$
declare n bigint; begin execute format('select count(*) from public.%I', p_rel) into n; return n; end $$;
create function tests.ri_exec(p_sql text) returns bigint language plpgsql as $$
declare n bigint; begin execute p_sql; get diagnostics n = row_count; return n; end $$;

select tests.create_supabase_user('ri_owner',    'ri_owner@test.com');
select tests.create_supabase_user('ri_driver',   'ri_driver@test.com');
select tests.create_supabase_user('ri_airport',  'ri_airport@test.com');
select tests.create_supabase_user('ri_delivery', 'ri_delivery@test.com');
select tests.create_supabase_user('ri_accts',    'ri_accts@test.com');
select tests.create_supabase_user('ri_mgmt',     'ri_mgmt@test.com');
select tests.create_supabase_user('ri_ops',      'ri_ops@test.com');
select tests.create_supabase_user('ri_newhand',  'ri_newhand@test.com');
select tests.create_supabase_user('ri_other',    'ri_other@test.com');
select tests.create_supabase_user('ri_otherdrv', 'ri_otherdrv@test.com');
set local role postgres;

select public.create_team_account('RiTeam'::text,  tests.get_supabase_uid('ri_owner'));
select public.create_team_account('RiOther'::text, tests.get_supabase_uid('ri_other'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('ri_owner'),    makerkit.get_account_id_by_slug('riteam'),  'owner'),
  (tests.get_supabase_uid('ri_driver'),   makerkit.get_account_id_by_slug('riteam'),  'lsp_driver'),
  (tests.get_supabase_uid('ri_airport'),  makerkit.get_account_id_by_slug('riteam'),  'lsp_airport_staff'),
  (tests.get_supabase_uid('ri_delivery'), makerkit.get_account_id_by_slug('riteam'),  'lsp_delivery_staff'),
  (tests.get_supabase_uid('ri_accts'),    makerkit.get_account_id_by_slug('riteam'),  'lsp_accounts'),
  (tests.get_supabase_uid('ri_mgmt'),     makerkit.get_account_id_by_slug('riteam'),  'lsp_management'),
  (tests.get_supabase_uid('ri_ops'),      makerkit.get_account_id_by_slug('riteam'),  'lsp_operations_manager'),
  (tests.get_supabase_uid('ri_newhand'),  makerkit.get_account_id_by_slug('riteam'),  'lsp_driver'),
  (tests.get_supabase_uid('ri_other'),    makerkit.get_account_id_by_slug('riother'), 'owner'),
  (tests.get_supabase_uid('ri_otherdrv'), makerkit.get_account_id_by_slug('riother'), 'lsp_driver')
on conflict (user_id, account_id) do nothing;

-- ── fixtures · the handset identities, WITH credentials ──────────────────────────────────────
-- persona comes from dom062's own mapping, so the trigger that refuses a contradiction is satisfied
-- by construction rather than by a typed list. ri_newhand is seated as a driver and has NO persona
-- yet: the INSERT test below needs a seat a persona can legitimately be written for.
insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash, phone)
select m.account_id, m.user_id, public.trz_persona_for_role(m.account_role), v.display_name, v.uname,
       encode(digest(v.uname, 'sha256'), 'hex'), v.phone
  from (values ('ri_driver',   'Ri Driver',   'ri_u_driver',   '+919900001001'),
               ('ri_airport',  'Ri Airport',  'ri_u_airport',  '+919900001002'),
               ('ri_delivery', 'Ri Delivery', 'ri_u_delivery', '+919900001003'),
               ('ri_accts',    'Ri Accts',    'ri_u_accts',    '+919900001004'),
               ('ri_mgmt',     'Ri Mgmt',     'ri_u_mgmt',     '+919900001005'),
               ('ri_ops',      'Ri Ops',      'ri_u_ops',      '+919900001006')) v(ident, display_name, uname, phone)
  join public.accounts_memberships m
    on m.user_id = tests.get_supabase_uid(v.ident) and m.account_id = makerkit.get_account_id_by_slug('riteam');
insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash, phone)
values (makerkit.get_account_id_by_slug('riother'), tests.get_supabase_uid('ri_otherdrv'), 'driver',
        'Ri Other Driver', 'ri_u_otherdrv', encode(digest('ri_u_otherdrv', 'sha256'), 'hex'), '+919900002001');

-- the operational rows that make trz_fleet_drivers and the identity census have something to say
insert into public.drivers (account_id, full_name, phone, user_id)
       -- the lorry receipt prints a number that is NOT the handset's: census entry (d), in this tenant,
       -- and it stays true for the whole file (WR-17 gives ri_newhand a persona, which erases entry (a))
values (makerkit.get_account_id_by_slug('riteam'),  'Ri Driver Record',  '+919900001111', tests.get_supabase_uid('ri_driver')),
       -- bound to a login that has NO persona: census entry (a), in this tenant
       (makerkit.get_account_id_by_slug('riteam'),  'Ri Newhand Record', '+919900001099', tests.get_supabase_uid('ri_newhand')),
       -- the OTHER tenant's lorry receipt prints a different number from its handset: census entry (d),
       -- whose detail text embeds that tenant's handset number. This is what leaked.
       (makerkit.get_account_id_by_slug('riother'), 'Ri Other Record',   '+910000000001', tests.get_supabase_uid('ri_otherdrv'));

-- ── fixtures · one tenant with a real sell side ──────────────────────────────────────────────
select public.seed_default_finance_config(makerkit.get_account_id_by_slug('riteam'));
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('riteam'), tests.get_supabase_uid('ri_owner'), 'RI Customer', 'RI-1');
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
select makerkit.get_account_id_by_slug('riteam'), id, 'PO-RI-1', 10000.00, current_date - 30, current_date + 300, 80
  from public.customer_relationships where customer_code = 'RI-1';
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, status,
                                  origin_state, destination_state, chargeable_weight, pod_received_at)
select makerkit.get_account_id_by_slug('riteam'), 'BLIS/MAA/26/930001', id, 'RI Consignor', 'RI Consignee', 'pod_received',
       'Tamil Nadu', 'Karnataka', 100, now() - interval '2 days'
  from public.customer_relationships where customer_code = 'RI-1';
-- one ISSUED invoice: 100000 taxable + 5000 disbursement + 18000 IGST = 123000 paise. CONSOLIDATED,
-- because rpt_consolidated_invoice_report reads only those: with an individual invoice that view is empty
-- for everyone and its refusal below would prove nothing.
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise,
  grand_total_paise, spend_authorisation_id, po_reference, issued_at, period_start, period_end)
select makerkit.get_account_id_by_slug('riteam'), 'consolidated', 'draft', 'RI/INV/26-27/00001', '2026-27', current_date - 20, cr.id,
       'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 100000, 5000, 18000, 18000, 123000, sa.id, 'PO-RI-1', now() - interval '20 days',
       current_date - 40, current_date - 21
  from public.customer_relationships cr, public.spend_authorisations sa where cr.customer_code = 'RI-1' and sa.po_number = 'PO-RI-1';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', 1, 'SHIPMENT', 100000, 100000, false, 18, 18000, 118000
  from public.customer_invoices ci, public.house_records hr
 where ci.invoice_number = 'RI/INV/26-27/00001' and hr.lr_number = 'BLIS/MAA/26/930001';
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id from public.customer_invoices ci, public.house_records hr
 where ci.invoice_number = 'RI/INV/26-27/00001' and hr.lr_number = 'BLIS/MAA/26/930001';
-- ISSUED LAST (TRZ-179, dom121): an issued invoice is sealed, so the header above went in as a draft
-- carrying its number and date, took its line and link, and is issued here by the one update the
-- service uses. Inserting it already issued and then adding the line is the edit the seal refuses.
update public.customer_invoices set status = 'issued' where invoice_number = 'RI/INV/26-27/00001';
-- a receipt, written the way the finance seat writes one
select makerkit.authenticate_as('ri_accts');
insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select ci.account_id, ci.id, current_date - 3, 50000, 'neft', 'UTR/RI/1'
  from public.customer_invoices ci where ci.invoice_number = 'RI/INV/26-27/00001';
set local role postgres;
-- a partial credit note with its line
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'partial', 'rate_error', 'Freight re-rated',
       ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type, 40000, 0, 7200, 7200, 47200
  from public.customer_invoices ci where ci.invoice_number = 'RI/INV/26-27/00001';
insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no,
  charge_code, description, sac_code, quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select cn.account_id, cn.id, cil.id, cil.house_record_id, 1, cil.charge_code, cil.description, cil.sac_code,
       1, 'SHIPMENT', 40000, false, 18, 7200, 47200
  from public.credit_notes cn, public.customer_invoice_lines cil
 where cn.scope = 'partial' and cil.customer_invoice_id = cn.customer_invoice_id and cil.line_no = 1;
-- the reporting projection, built by the product's own refresh from the rows above
select is((select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('riteam')) ->> 'mode'), 'full',
  'FIX-00: the reporting projection was rebuilt from the fixture tenant by the product''s own function');

-- ── FIX · the fixtures are real, or nothing below proves anything ────────────────────────────
select cmp_ok(tests.ri_rows(t), '>', 0::bigint, 'FIX: ' || t || ' holds at least one row, so a zero below is a refusal and not an empty table')
  from unnest(array['credit_notes','credit_note_lines','invoice_receipts','provision_entries',
                    'rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts']) t;
select is((select count(*)::int from public.field_personas where account_id = makerkit.get_account_id_by_slug('riteam')), 6,
  'FIX-08: the fixture tenant has six handset identities');
select is((select count(*)::int from public.field_personas
            where account_id = makerkit.get_account_id_by_slug('riteam')
              and demo_secret_hash is not null and phone is not null and demo_username is not null), 6,
  'FIX-09: and every one of them carries a hash, a phone number and a username - there is a credential here to protect');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- HOLE 1 · the sell side
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- ── DRV · the driver, relation by relation ───────────────────────────────────────────────────
select makerkit.authenticate_as('ri_driver');
select is(tests.ri_rows(t), 0::bigint, 'DRV: a driver reads NO row of ' || t)
  from unnest(array['credit_notes','credit_note_lines','invoice_receipts','provision_entries',
                    'rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts',
                    'rpt_consolidated_invoice_report','rpt_customer_billing_report','rpt_customer_revenue_report',
                    'rpt_invoice_submission_report','rpt_outstanding_report','rpt_po_utilisation_report']) t;
-- ── the other two field seats, listing the offenders if there are any ────────────────────────
select makerkit.authenticate_as('ri_airport');
select is((select coalesce(string_agg(t, ', '), '') from unnest(array[
    'credit_notes','credit_note_lines','invoice_receipts','provision_entries','rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts',
    'rpt_consolidated_invoice_report','rpt_customer_billing_report','rpt_customer_revenue_report',
    'rpt_invoice_submission_report','rpt_outstanding_report','rpt_po_utilisation_report']) t where tests.ri_rows(t) > 0), '',
  'APT: airport staff reads none of the thirteen (the sentence lists the offenders if it does not)');
select makerkit.authenticate_as('ri_delivery');
select is((select coalesce(string_agg(t, ', '), '') from unnest(array[
    'credit_notes','credit_note_lines','invoice_receipts','provision_entries','rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts',
    'rpt_consolidated_invoice_report','rpt_customer_billing_report','rpt_customer_revenue_report',
    'rpt_invoice_submission_report','rpt_outstanding_report','rpt_po_utilisation_report']) t where tests.ri_rows(t) > 0), '',
  'DLV: delivery staff reads none of the thirteen');
-- ── LOCK · none of those refusals is a broken session ────────────────────────────────────────
select makerkit.authenticate_as('ri_driver');
select cmp_ok(tests.ri_rows('house_records'), '>', 0::bigint, 'LOCK-01: the driver still reads the SHIPMENT he works, so the zeros above are about the KIND of row');
select makerkit.authenticate_as('ri_airport');
select cmp_ok(tests.ri_rows('house_records'), '>', 0::bigint, 'LOCK-02: and so does airport staff');
select makerkit.authenticate_as('ri_delivery');
select cmp_ok(tests.ri_rows('house_records'), '>', 0::bigint, 'LOCK-03: and delivery staff');
-- ── CTRL · same account, same rows, desk seats unchanged ──────────────────────────────────────
select makerkit.authenticate_as('ri_accts');
select is((select coalesce(string_agg(t, ', '), '') from unnest(array[
    'credit_notes','credit_note_lines','invoice_receipts','provision_entries','rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts',
    'rpt_consolidated_invoice_report','rpt_customer_billing_report','rpt_customer_revenue_report',
    'rpt_invoice_submission_report','rpt_outstanding_report','rpt_po_utilisation_report']) t where tests.ri_rows(t) = 0), '',
  'CTRL-01: the accounts seat, on the same account and the same rows, still reads all thirteen - nothing the finance desk used was taken from it');
select makerkit.authenticate_as('ri_mgmt');
select is((select coalesce(string_agg(t, ', '), '') from unnest(array[
    'credit_notes','credit_note_lines','invoice_receipts','provision_entries','rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts',
    'rpt_consolidated_invoice_report','rpt_customer_billing_report','rpt_customer_revenue_report',
    'rpt_invoice_submission_report','rpt_outstanding_report','rpt_po_utilisation_report']) t where tests.ri_rows(t) = 0), '',
  'CTRL-02: management still reads all thirteen');
select makerkit.authenticate_as('ri_ops');
select is((select coalesce(string_agg(t, ', '), '') from unnest(array[
    'credit_notes','credit_note_lines','invoice_receipts','provision_entries','rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts',
    'rpt_consolidated_invoice_report','rpt_customer_billing_report','rpt_customer_revenue_report',
    'rpt_invoice_submission_report','rpt_outstanding_report','rpt_po_utilisation_report']) t where tests.ri_rows(t) = 0), '',
  'CTRL-03: and so does the operations desk (it clears the gates on costs.view, analytics.view and reports.view, exactly as it already cleared customer_invoices)');
-- ── XT · tenant isolation is untouched; the permission layer ANDs onto it ─────────────────────
select makerkit.authenticate_as('ri_other');
select is((select coalesce(string_agg(t, ', '), '') from unnest(array[
    'credit_notes','credit_note_lines','invoice_receipts','provision_entries','rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts',
    'rpt_consolidated_invoice_report','rpt_customer_billing_report','rpt_customer_revenue_report',
    'rpt_invoice_submission_report','rpt_outstanding_report','rpt_po_utilisation_report']) t where tests.ri_rows(t) > 0), '',
  'XT-01: the other tenant''s owner (who holds every permission, on THEIR account) reads none of it');

-- ── GATE · the shape of the fix, pinned so it cannot drift silently ──────────────────────────
set local role postgres;
select is((select count(*)::int from pg_policy p
            where p.polrelid = ('public.' || t)::regclass and not p.polpermissive and p.polcmd = 'r' and p.polname not like '%\_outside\_party\_%'
              and pg_get_expr(p.polqual, p.polrelid) like '%trz_may_see%'), 1,
  'GATE: ' || t || ' carries exactly one RESTRICTIVE select policy asking trz_may_see')
  from unnest(array['credit_notes','credit_note_lines','invoice_receipts','provision_entries',
                    'rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts']) t;
-- an invoice and its credit note are readable by the SAME people: the permission array is compared, not retyped
select is((select substring(pg_get_expr(p.polqual, p.polrelid) from 'ARRAY\[[^\]]*\]')
             from pg_policy p where p.polrelid = ('public.' || t)::regclass and not p.polpermissive and p.polcmd = 'r' and p.polname not like '%\_outside\_party\_%'),
          (select substring(pg_get_expr(p.polqual, p.polrelid) from 'ARRAY\[[^\]]*\]')
             from pg_policy p where p.polrelid = 'public.customer_invoices'::regclass and not p.polpermissive and p.polcmd = 'r' and p.polname not like '%\_outside\_party\_%'),
  'SET: ' || t || ' asks the same permissions as customer_invoices')
  from unnest(array['credit_notes','credit_note_lines','invoice_receipts','provision_entries',
                    'rpt_invoice_facts','rpt_invoice_lr_facts']) t;
select is((select substring(pg_get_expr(p.polqual, p.polrelid) from 'ARRAY\[[^\]]*\]')
             from pg_policy p where p.polrelid = 'public.rpt_po_facts'::regclass and not p.polpermissive and p.polcmd = 'r' and p.polname not like '%\_outside\_party\_%'),
          (select substring(pg_get_expr(p.polqual, p.polrelid) from 'ARRAY\[[^\]]*\]')
             from pg_policy p where p.polrelid = 'public.spend_authorisations'::regclass and not p.polpermissive and p.polcmd = 'r' and p.polname not like '%\_outside\_party\_%'),
  'SET-07: and rpt_po_facts asks the same permissions as spend_authorisations');
select ok((select coalesce(c.reloptions::text, '') like '%security_invoker=true%' from pg_class c where c.oid = ('public.' || v)::regclass),
  'VIEW: ' || v || ' is security_invoker, so it reads its facts table under the CALLER''s policies and closes with it')
  from unnest(array['rpt_consolidated_invoice_report','rpt_customer_billing_report','rpt_customer_revenue_report',
                    'rpt_invoice_submission_report','rpt_outstanding_report','rpt_po_utilisation_report']) v;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- HOLE 2 · field_personas
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- ── COL · what the catalogue says authenticated may do ───────────────────────────────────────
select is((select coalesce(string_agg(c, ','), '') from unnest(array['id','account_id','user_id','persona','display_name','is_active','created_at']) c
            where not has_column_privilege('authenticated', 'public.field_personas', c, 'select')), '',
  'COL-01: authenticated may select the seven columns an ordinary screen needs');
select ok(not has_column_privilege('authenticated', 'public.field_personas', 'demo_secret_hash', 'select'),
  'COL-02: and NOT demo_secret_hash - the unsalted sha256 of a dictionary word that sits in the seed files');
select ok(not has_column_privilege('authenticated', 'public.field_personas', 'phone', 'select'),
  'COL-03: and NOT phone - the only sign-in credential on the handset');
select ok(not has_column_privilege('authenticated', 'public.field_personas', 'demo_username', 'select'),
  'COL-04: and NOT demo_username');
select ok(not has_table_privilege('authenticated', 'public.field_personas', 'select'),
  'COL-05: there is no table-level SELECT left under the column grants (a table grant would cover every column again)');
select ok(not has_column_privilege('authenticated', 'public.field_personas', 'demo_secret_hash', 'insert')
      and not has_column_privilege('authenticated', 'public.field_personas', 'demo_secret_hash', 'update'),
  'COL-06: nobody can WRITE the hash through the API either, so no session can plant one it knows');
select ok(not has_column_privilege('authenticated', 'public.field_personas', 'demo_username', 'insert')
      and not has_column_privilege('authenticated', 'public.field_personas', 'demo_username', 'update'),
  'COL-07: nor the username');
select ok(not has_column_privilege('authenticated', 'public.field_personas', 'user_id', 'update')
      and not has_column_privilege('authenticated', 'public.field_personas', 'account_id', 'update'),
  'COL-08: nor re-point a handset identity at a different person or tenant');
select ok(not has_table_privilege('authenticated', 'public.field_personas', 'delete'),
  'COL-09: DELETE is not granted at all - dom081 and dom094 retire a persona, they never delete one');
select is((select coalesce(string_agg(c, ','), '') from unnest(array['account_id','user_id','persona','display_name','phone','is_active']) c
            where not has_column_privilege('authenticated', 'public.field_personas', c, 'insert')), '',
  'COL-10: the six columns trz_link_driver_login inserts are still insertable');
select is((select coalesce(string_agg(c, ','), '') from unnest(array['persona','display_name','phone','is_active']) c
            where not has_column_privilege('authenticated', 'public.field_personas', c, 'update')), '',
  'COL-11: and the four the writers update are still updatable');
select ok(has_table_privilege('service_role', 'public.field_personas', 'select')
      and has_table_privilege('service_role', 'public.field_personas', 'delete'),
  'COL-12: service_role is untouched');

-- ── RD · what each seat actually reads ───────────────────────────────────────────────────────
select makerkit.authenticate_as('ri_driver');
select is((select count(display_name)::int from public.field_personas), 6,
  'RD-01: a driver still reads his colleagues'' NAMES (six, this tenant only) - timelines and pickers depend on it');
select throws_ok($$ select count(demo_secret_hash) from public.field_personas $$, '42501', null,
  'RD-02: a driver cannot read a single password hash');
select throws_ok($$ select count(phone) from public.field_personas $$, '42501', null,
  'RD-03: nor a single phone number');
select throws_ok($$ select count(demo_username) from public.field_personas $$, '42501', null,
  'RD-04: nor a username');
select throws_ok($$ select * from public.field_personas $$, '42501', null,
  'RD-05: and `select *` is refused outright rather than quietly returning fewer columns');
select makerkit.authenticate_as('ri_mgmt');
select is((select count(display_name)::int from public.field_personas), 6, 'RD-06: management reads the names too');
select throws_ok($$ select count(demo_secret_hash) from public.field_personas $$, '42501', null,
  'RD-07: and is refused the hash as well - ideally NOBODY reads it through the API, administrators included');
select throws_ok($$ select count(phone) from public.field_personas $$, '42501', null,
  'RD-08: the administrator''s way to the handset number is the gated read below, not the table');
select throws_ok($$ select * from public.field_personas $$, '42501', null, 'RD-09: management is refused `select *` as well');
select is((select d.persona_phone from public.trz_fleet_drivers(makerkit.get_account_id_by_slug('riteam')) d where d.full_name = 'Ri Driver Record'),
  '+919900001001', 'RD-10: management still reads the handset number, through trz_fleet_drivers - someone can still ADMINISTER personas');
select is((select d.demo_username from public.trz_fleet_drivers(makerkit.get_account_id_by_slug('riteam')) d where d.full_name = 'Ri Driver Record'),
  'ri_u_driver', 'RD-11: and the username');
select makerkit.authenticate_as('ri_driver');
select throws_ok($$ select * from public.trz_fleet_drivers(makerkit.get_account_id_by_slug('riteam')) $$, '42501', null,
  'RD-12: while a driver is refused that read (reference_data.view or manage)');
set local role postgres;
select ok(pg_get_function_result('public.trz_fleet_drivers(uuid)'::regprocedure) !~* 'secret|hash',
  'RD-13: and that function has no hash column in its result at all');

-- ── WR · writes ──────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('ri_driver');
select is(tests.ri_exec($$ update public.field_personas set display_name = 'DRIVER WAS HERE' where display_name = 'Ri Airport' $$), 0::bigint,
  'WR-01: a driver changes NO colleague''s display name (the restrictive write gate filters the row out)');
select is(tests.ri_exec($$ update public.field_personas set phone = '+910000000009' where display_name = 'Ri Airport' $$), 0::bigint,
  'WR-02: nor repoints a colleague''s sign-in phone to a number he controls');
select is(tests.ri_exec($$ update public.field_personas set is_active = false where display_name = 'Ri Airport' $$), 0::bigint,
  'WR-03: nor deactivates one');
select throws_ok($$ update public.field_personas set demo_secret_hash = 'planted' where display_name = 'Ri Airport' $$, '42501', null,
  'WR-04: nor plants a password hash');
select throws_ok($$ insert into public.field_personas (account_id, user_id, persona, display_name)
                    values (makerkit.get_account_id_by_slug('riteam'), tests.get_supabase_uid('ri_newhand'), 'driver', 'Planted') $$, '42501', null,
  'WR-05: nor creates a handset identity (a restrictive WITH CHECK, not just a missing grant)');
select throws_ok($$ delete from public.field_personas where display_name = 'Ri Airport' $$, '42501', null,
  'WR-06: nor deletes one');
select makerkit.authenticate_as('ri_ops');
select is(tests.ri_exec($$ update public.field_personas set display_name = 'OPS WAS HERE' where display_name = 'Ri Airport' $$), 0::bigint,
  'WR-07: the operations desk holds neither members.manage nor roles.manage, so it changes none either');
select makerkit.authenticate_as('ri_other');
select is(tests.ri_exec($$ update public.field_personas set display_name = 'OTHER TENANT WAS HERE' where display_name = 'Ri Airport' $$), 0::bigint,
  'WR-08: and the other tenant''s owner, who DOES hold members.manage over there, reaches none of ours');
select is((select count(*)::int from public.field_personas where display_name like 'Ri %' and account_id = makerkit.get_account_id_by_slug('riteam')), 0,
  'WR-09: or reads any of them');
select makerkit.authenticate_as('ri_mgmt');
select is(tests.ri_exec($$ update public.field_personas set display_name = 'Ri Airport (edited)' where display_name = 'Ri Airport' $$), 1::bigint,
  'WR-10: management, which holds members.manage and roles.manage, can still change a colleague''s display name');
select is((select count(*)::int from public.field_personas where display_name = 'Ri Airport (edited)'), 1,
  'WR-11: and the change is real');
select is(tests.ri_exec($$ update public.field_personas set phone = '+919900001222' where display_name = 'Ri Airport (edited)' $$), 1::bigint,
  'WR-12: and can still change a handset number (the administrator''s job)');
select is(tests.ri_exec($$ update public.field_personas set is_active = false where display_name = 'Ri Airport (edited)' $$), 1::bigint,
  'WR-13: and retire an identity');
select throws_ok($$ update public.field_personas set demo_secret_hash = 'planted' where display_name = 'Ri Airport (edited)' $$, '42501', null,
  'WR-14: but not even management can write a hash');
select throws_ok($$ update public.field_personas set demo_username = 'taken_over' where display_name = 'Ri Airport (edited)' $$, '42501', null,
  'WR-15: or a username');
select throws_ok($$ update public.field_personas set user_id = tests.get_supabase_uid('ri_owner') where display_name = 'Ri Airport (edited)' $$, '42501', null,
  'WR-16: or re-point an identity at somebody else');
select lives_ok($$ insert into public.field_personas (account_id, user_id, persona, display_name, phone, is_active)
                   values (makerkit.get_account_id_by_slug('riteam'), tests.get_supabase_uid('ri_newhand'), 'driver', 'Ri Newhand', '+919900001099', true) $$,
  'WR-17: management can still create the handset identity of a person it has seated');
select is((select count(*)::int from public.field_personas where display_name = 'Ri Newhand'), 1, 'WR-18: and it exists');
select throws_ok($$ insert into public.field_personas (account_id, user_id, persona, display_name, demo_secret_hash)
                    values (makerkit.get_account_id_by_slug('riteam'), tests.get_supabase_uid('ri_owner'), 'operations', 'Ri Owner', 'planted') $$, '42501', null,
  'WR-19: but cannot create one with a hash of its own choosing');
select throws_ok($$ delete from public.field_personas where display_name = 'Ri Newhand' $$, '42501', null,
  'WR-20: and cannot delete one - there is no DELETE grant');

-- ── DEL · the restrictive delete policy is the floor under a future grant ────────────────────
set local role postgres;
grant delete on table public.field_personas to authenticated;
select makerkit.authenticate_as('ri_driver');
select is(tests.ri_exec($$ delete from public.field_personas where display_name = 'Ri Ops' $$), 0::bigint,
  'DEL-01: if DELETE were ever granted back, a driver would still delete nothing - the policy is the floor');
select makerkit.authenticate_as('ri_mgmt');
select is(tests.ri_exec($$ delete from public.field_personas where display_name = 'Ri Ops' $$), 1::bigint,
  'DEL-02: and management would still be able to');
set local role postgres;
revoke delete on table public.field_personas from authenticated;
select ok(not has_table_privilege('authenticated', 'public.field_personas', 'delete'), 'DEL-03: and the privilege is withdrawn again');

-- ── DRIFT · the second path ──────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('ri_driver');
select throws_ok($$ select * from public.trz_fleet_identity_drift(null) $$, '42501', null,
  'DRIFT-01: a driver asking for the census across every tenant is refused (before dom113 he was handed it)');
select throws_ok($$ select * from public.trz_fleet_identity_drift(makerkit.get_account_id_by_slug('riteam')) $$, '42501', null,
  'DRIFT-02: and refused his own tenant''s too (reference_data.view or manage)');
select makerkit.authenticate_as('ri_mgmt');
select throws_ok($$ select * from public.trz_fleet_identity_drift(null) $$, '42501', null,
  'DRIFT-03: management must NAME an account; "every tenant" is not a thing a signed-in session may ask for');
select cmp_ok((select count(*) from public.trz_fleet_identity_drift(makerkit.get_account_id_by_slug('riteam'))), '>=', 1::bigint,
  'DRIFT-04: for its own account it still gets the census (the login with no handset identity)');
select is((select count(*)::int from public.trz_fleet_identity_drift(makerkit.get_account_id_by_slug('riteam'))
            where account_id <> makerkit.get_account_id_by_slug('riteam')), 0,
  'DRIFT-05: and nothing from any other tenant');
select is((select count(*)::int from public.trz_fleet_identity_drift(makerkit.get_account_id_by_slug('riteam')) where detail like '%+919900002001%'), 0,
  'DRIFT-06: and no other tenant''s handset number appears in a single row it can read');
select makerkit.authenticate_as('ri_other');
select throws_ok($$ select * from public.trz_fleet_identity_drift(makerkit.get_account_id_by_slug('riteam')) $$, '42501', null,
  'DRIFT-07: the other tenant''s owner holds reference_data.manage over THERE and is refused our account');
-- ANONYMOUS is not "no end user". PostgREST serves it with a role claim and no sub, so auth.uid() is NULL for it as well, and hosted
-- Supabase's default privileges can leave anon able to reach public and EXECUTE the function. This build's harness gives anon neither,
-- which would make the assertion below pass for the wrong reason (permission denied is also 42501), so both are granted HERE, inside
-- the transaction that rolls back, and the message is matched: it must be the function's own refusal and not a privilege error.
set local role postgres;
grant usage on schema public to anon;
grant execute on function public.trz_fleet_identity_drift(uuid) to anon;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_like($$ select * from public.trz_fleet_identity_drift(null) $$, 'Name an account%',
  'DRIFT-08: an ANONYMOUS caller, given the access hosted defaults would give it, gets the function''s own refusal and not the all-tenant census');
-- a session with NO end user (the owner of the database, a migration, a seed) is not asked: that is how the seed counts the census
set local role postgres;
select set_config('request.jwt.claims', null, true);
select is((select count(distinct account_id)::int from public.trz_fleet_identity_drift(null)
            where account_id in (makerkit.get_account_id_by_slug('riteam'), makerkit.get_account_id_by_slug('riother'))), 2,
  'DRIFT-09: with no end user in the session the census across both tenants is still available, which is what seed-demo-flt.sql relies on');
select cmp_ok((select count(*) from public.trz_fleet_identity_drift(null) where detail like '%+919900002001%'), '=', 1::bigint,
  'DRIFT-10: and the other tenant''s handset number IS in that text - which is exactly what DRIFT-05 and DRIFT-06 keep from a signed-in caller');

-- ── ORA · the handset-number lookup is not an oracle ─────────────────────────────────────────
select makerkit.authenticate_as('ri_driver');
select throws_ok($$ select public.trz_assert_handset_number_free(makerkit.get_account_id_by_slug('riteam'), '+919900001005', null) $$, '42501', null,
  'ORA-01: a driver cannot use the handset-number check to learn who holds a number');
select makerkit.authenticate_as('ri_mgmt');
select throws_like($$ select public.trz_assert_handset_number_free(makerkit.get_account_id_by_slug('riteam'), '+919900001001', null) $$,
  '%Ri Driver%', 'ORA-02: management is still told, by name, that a number is taken - the sentence the fleet screen shows');
select lives_ok($$ select public.trz_assert_handset_number_free(makerkit.get_account_id_by_slug('riteam'), '+919900001777', null) $$,
  'ORA-03: and a free number passes');
select throws_ok($$ select public.trz_assert_handset_number_free(makerkit.get_account_id_by_slug('riother'), '+919900002001', null) $$, '42501', null,
  'ORA-04: and it cannot be pointed at another tenant');

-- ── COUPLE · the facts the design leans on, pinned by name ────────────────────────────────────
set local role postgres;
select is(public.trz_membership_admin_permissions(), array['members.manage','roles.manage']::text[],
  'COUPLE-01: "people management" is members.manage or roles.manage (dom080) - the write gate on field_personas is built from this very function');
select is((select count(*)::int from pg_policy p
            where p.polrelid = 'public.field_personas'::regclass and not p.polpermissive
              and pg_get_expr(coalesce(p.polqual, p.polwithcheck), p.polrelid) like '%trz_membership_admin_permissions%'), 3,
  'COUPLE-02: and the three restrictive write policies (insert, update, delete) all ask it');
select cmp_ok((select count(*) from public.role_permissions where permission::text = 'reference_data.manage'), '>=', 1::bigint,
  'COUPLE-03: some role holds reference_data.manage (the fleet writers'' own gate), so COUPLE-04 is not vacuous');
select is((select coalesce(string_agg(rp.role, ', ' order by rp.role), '') from public.role_permissions rp
            where rp.permission::text = 'reference_data.manage'
              and not exists (select 1 from public.role_permissions x where x.role = rp.role
                                 and x.permission::text = any (public.trz_membership_admin_permissions()))), '',
  'COUPLE-04: EVERY role holding reference_data.manage also holds a membership-admin permission. Four of the five writers are security INVOKER and write through the field_personas policies as the caller; if a role is ever given reference_data.manage alone, trz_update_driver and trz_set_driver_active would silently stop moving the handset row. THIS ASSERTION FAILS FIRST, naming the role.');
select is((select coalesce(array_agg(rp.role::text order by rp.role), array[]::text[]) from (select distinct role from public.role_permissions
            where permission::text = any (public.trz_membership_admin_permissions())) rp
            where public.trz_outside_party_role(rp.role)), array['shipper_account_manager']::text[],
  'COUPLE-05: the ONLY outside-party role holding a membership-admin permission is shipper_account_manager (dom080). The write gate asks the permission, not "is the caller inside", so this is the residual exposure, stated: no such seat exists on an operator''s account (ADR-013), and a new one appearing here fails this assertion');

-- ── BRIDGE · the test harness''s own grant bridge must not widen what dom113 narrowed ────────────
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema = 'public' and table_name = 'field_personas' and grantee = 'authenticated' and privilege_type = 'SELECT'), 0,
  'BRIDGE-01: no table-level SELECT for authenticated on field_personas after the harness''s bridge ran');
select is((select string_agg(column_name, ',' order by column_name) from information_schema.role_column_grants
            where table_schema = 'public' and table_name = 'field_personas' and grantee = 'authenticated' and privilege_type = 'SELECT'),
  'account_id,created_at,display_name,id,is_active,persona,user_id',
  'BRIDGE-02: the column-level SELECT grants are exactly the seven, so the bridge''s role_column_grants check has something to see');
-- BRIDGE-03 used to copy the bridge's selection clause here. That read relrowsecurity off a clean-room
-- database, which is exactly the thing this repository's house rule says not to trust, and it would have
-- passed vacuously had that flag been false. So this runs the REAL bridge file, inside this transaction, and
-- then asks what authenticated can do. If the bridge ever picked field_personas it would grant table-level
-- CRUD, and every assertion below would turn red.
set local role postgres;
\ir ../grants/GRANT-BRIDGE.sql
select ok(not has_table_privilege('authenticated', 'public.field_personas', 'select'),
  'BRIDGE-03: after the REAL GRANT-BRIDGE.sql ran again, authenticated still has no table-level SELECT on field_personas');
select ok(not has_table_privilege('authenticated', 'public.field_personas', 'insert')
      and not has_table_privilege('authenticated', 'public.field_personas', 'update')
      and not has_table_privilege('authenticated', 'public.field_personas', 'delete'),
  'BRIDGE-04: nor table-level INSERT, UPDATE or DELETE');
select ok(not has_column_privilege('authenticated', 'public.field_personas', 'phone', 'select')
      and not has_column_privilege('authenticated', 'public.field_personas', 'demo_username', 'select')
      and not has_column_privilege('authenticated', 'public.field_personas', 'demo_secret_hash', 'select'),
  'BRIDGE-05: and the three credential columns are still unreadable');

select * from finish();
ROLLBACK;
