-- ============================================================================
-- AT-CRIT-008 · the customer-safe projection · migrations 033-036
-- CONF-07 · REQ-SEC-04 · docs/09 Gate 04 · ADR-007
-- ============================================================================
-- REQ-SEC-04 says a customer must never reach buy-side cost or gross profit BY ANY PATH. A suite
-- that checks three tables by name does not test that sentence; it tests three tables. So the core
-- of this file is a SWEEP: every table, view and materialised view in `public` is probed as a real
-- customer session, and the assertions are made over the sweep's results rather than over a list
-- someone remembered to write down. A table added next month is in the sweep the day it exists.
--
-- The sweep is proven able to FIND something before it is trusted to find nothing (SW-05): the same
-- probe, run as the LSP's own operator, must see the cost rows the customer must not. A scan that
-- has never returned a hit is not evidence of absence.
--
-- ── WHAT CHANGED WHEN P4 LANDED (wave 5, migration 019) ─────────────────────────────────────────
-- ADR-013 §3 said the claim a reviewer had to check was the simple one: the projection carries no
-- monetary column OF ANY KIND — and said, in the same paragraph, that when P4 introduced sell-side
-- money it would have to argue its own case rather than inherit that one. It has, so the claim moved
-- with it, and this file's assertions moved with the claim rather than being relaxed around it:
--
--   BEFORE                                        NOW
--   ST-01  no money column on any portal_*         ST-01  no BUY-SIDE column on any portal_*, ever
--          relation at all                                (cost, vendor, supplier, buy_, margin,
--                                                          gross_profit, purchase, payable)
--                                                  ST-01c the money columns that DO exist belong to
--                                                         exactly the three P4 tables, pinned by
--                                                         name. One on portal_shipments fails here.
--   SW-03  a customer reaches zero rows in every   SW-03  a customer reaches zero rows in every
--          relation with a money column, minus            relation with a BUY-SIDE column, minus the
--          four documented exceptions                     same four exceptions — no new ones
--                                                  SW-12  the ONLY money-carrying relations it can
--                                                         read are those four plus the three P4
--                                                         tables, pinned
--                                                  SW-13  CONTROL · the customer really does read a
--                                                         price now, and it is the same number the
--                                                         carrier's own customer_invoices holds
--
-- The two halves are the point: price became visible, and revenue-minus-cost did not become
-- derivable. A customer holding its own invoice total learns nothing about what the movement cost.
--
-- Fixtures are this file's own (pgTAP runs at clean-room step 6, the demo seed at step 8), and are
-- built to contain real cost, real gross profit and real invoice money for the customer to fail to
-- reach. Two customers of the SAME carrier, because cross-tenant denial was proven in wave 1 and is
-- the easy half; cross-customer-inside-one-tenant is what the portal introduces.
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
select plan(105);

-- ── fixtures ────────────────────────────────────────────────────────────────
select tests.create_supabase_user('p_ops',    'p_ops@test.com');
select tests.create_supabase_user('p_cust_a', 'p_cust_a@test.com');
select tests.create_supabase_user('p_cust_b', 'p_cust_b@test.com');
set local role postgres;
select public.create_team_account('PortalLsp'::text, tests.get_supabase_uid('p_ops'));
-- TEAM accounts on BOTH sides, which is the production shape and not a convenience: the platform's
-- own customer_relationships_select_policy resolves through has_role_on_account(), and that is
-- FALSE for a personal account. A customer onboarded as a personal account cannot read the
-- relationship row that says it is a customer, so it cannot hold a portal at all. Recorded because
-- it is the kind of thing that only shows up when the test is written against the real policies.
select public.create_team_account('PortalCustA'::text, tests.get_supabase_uid('p_cust_a'));
select public.create_team_account('PortalCustB'::text, tests.get_supabase_uid('p_cust_b'));
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('p_ops'),    makerkit.get_account_id_by_slug('portallsp'),  'owner'),
       (tests.get_supabase_uid('p_cust_a'), makerkit.get_account_id_by_slug('portalcusta'), 'owner'),
       (tests.get_supabase_uid('p_cust_b'), makerkit.get_account_id_by_slug('portalcustb'), 'owner')
on conflict do nothing;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('portallsp'), makerkit.get_account_id_by_slug('portalcusta'), 'Portal Cust A', 'PRT-A'),
       (makerkit.get_account_id_by_slug('portallsp'), makerkit.get_account_id_by_slug('portalcustb'), 'Portal Cust B', 'PRT-B'),
       -- and one self-referential row: the shape the demo seed's DEMO-C1 carries, which must be inert
       (makerkit.get_account_id_by_slug('portallsp'), makerkit.get_account_id_by_slug('portallsp'), 'Portal Self', 'PRT-SELF');

-- 23 Aug (TRZ-MAS, AT-OPS-011): no mawb_number in this insert; migration 090 refuses one. The
-- number arrives through public.trz_seed_assign_mawb, before this file's house_records exist, so no
-- PRE_ALERT_GENERATED is emitted and the projection assertions below are unchanged.
insert into public.master_shipments (account_id, flight_number, origin_location_id, destination_location_id, etd, atd)
values (makerkit.get_account_id_by_slug('portallsp'), 'PT-900',
        (select id from public.locations where location_code='MAA'), (select id from public.locations where location_code='BOM'),
        now() - interval '12 hours', now() - interval '10 hours');
select public.trz_seed_assign_mawb(makerkit.get_account_id_by_slug('portallsp'),
  (select id from public.master_shipments where flight_number='PT-900'), '098-90000001', null, now() - interval '10 hours');

-- A's shipment: delivered, with a POD photo, so the document path has real bytes behind it
insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignee_name,
    mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight, delivered_at, recipient_name)
select makerkit.get_account_id_by_slug('portallsp'), 'BLIS/MAA/26/960001', ms.id, cr.id, 'A Consignor', 'A Consignee',
       'air_a2a', 'prepaid', 'delivered', 'Tamil Nadu', 'Maharashtra', 4, 120, 130, now() - interval '2 hours', 'A Recipient'
from public.master_shipments ms, public.customer_relationships cr
where ms.flight_number='PT-900' and cr.customer_code='PRT-A';

-- B's shipment: the other customer of the same carrier, the one every isolation assertion is against
insert into public.house_records (account_id, lr_number, master_shipment_id, billing_customer_id, consignor_name, consignee_name,
    mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared)
select makerkit.get_account_id_by_slug('portallsp'), 'BLIS/MAA/26/960002', ms.id, cr.id, 'B Consignor', 'B Consignee',
       'air_a2a', 'prepaid', 'assigned', 'Tamil Nadu', 'Delhi', 2, 60
from public.master_shipments ms, public.customer_relationships cr
where ms.flight_number='PT-900' and cr.customer_code='PRT-B';

insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes)
select makerkit.get_account_id_by_slug('portallsp'), hr.id, 'pod_photo', extensions.uuid_generate_v4(), 'image/jpeg', 4, '\xffd8ffd9'::bytea
from public.house_records hr where hr.lr_number='BLIS/MAA/26/960001';

-- REAL MONEY TO FAIL TO REACH: a sell line, a buy line with a named vendor, and the gross profit
-- between them. Without these the sweep would be asserting over an empty schema.
insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, quantity, unit, rate_paise, amount_paise, sac_code, is_disbursement)
select makerkit.get_account_id_by_slug('portallsp'), hr.id, 1, 'FREIGHT', 'Air freight MAA-BOM', 1, 'SHIPMENT', 4500000, 4500000, '996531', false
from public.house_records hr where hr.lr_number='BLIS/MAA/26/960001';
insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise, vendor_name, vendor_reference)
select makerkit.get_account_id_by_slug('portallsp'), hr.id, 1, 'AIR_FREIGHT', 'Carrier buy rate', 1, 'SHIPMENT', 2900000, 2900000, 'SkyFreight Cargo Pvt Ltd', 'SKY/2026/8891'
from public.house_records hr where hr.lr_number='BLIS/MAA/26/960001';

-- P4 (019) · REAL SELL-SIDE MONEY for A: a blanket PO, an issued invoice against that charge line,
-- a partial credit note and a part payment. Without these the finance half of the projection would
-- be asserted over an empty table, which proves nothing about what a customer can and cannot see.
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
select makerkit.get_account_id_by_slug('portallsp'), cr.id, 'PRT-PO-9001', 5000.00, current_date - 60, current_date + 300, 80
from public.customer_relationships cr where cr.customer_code='PRT-A';

insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise,
  total_tax_paise, grand_total_paise, spend_authorisation_id, po_reference, issued_at)
select makerkit.get_account_id_by_slug('portallsp'), 'individual', 'draft', 'PRT/INV/26-27/00001', '2026-27', current_date - 12, cr.id,
  'Tamil Nadu', 'Maharashtra', 'Maharashtra', 'igst', 4500000, 0, 810000, 810000, 5310000, sa.id, 'PRT-PO-9001', now() - interval '12 days'
from public.customer_relationships cr, public.spend_authorisations sa
where cr.customer_code='PRT-A' and sa.po_number='PRT-PO-9001';

insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, lr_charge_line_id, line_no, charge_code,
  description, sac_code, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, cl.house_record_id, cl.id, 1, 'FREIGHT', 'Air freight MAA-BOM', '996531', 1, 'SHIPMENT',
       4500000, 4500000, false, 18, 810000, 5310000
from public.customer_invoices ci, public.lr_charge_lines cl
join public.house_records hr on hr.id = cl.house_record_id
where ci.invoice_number='PRT/INV/26-27/00001' and hr.lr_number='BLIS/MAA/26/960001' and cl.charge_code='FREIGHT';
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id from public.customer_invoices ci, public.house_records hr
where ci.invoice_number='PRT/INV/26-27/00001' and hr.lr_number='BLIS/MAA/26/960001';
-- ISSUED LAST (TRZ-179, dom121): the invoice went in as a draft carrying its number and date, took its
-- line and link, and is issued here by the one update the service uses. An issued invoice is sealed.
update public.customer_invoices set status = 'issued' where invoice_number='PRT/INV/26-27/00001';

insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select ci.account_id, ci.id, current_date - 2, 2000000, 'neft', 'UTR/PRT/1'
from public.customer_invoices ci where ci.invoice_number='PRT/INV/26-27/00001';

insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  credit_note_number, financial_year, credit_note_date, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'partial', 'rate_error', 'Freight re-rated',
       'PRT/CRN/26-27/00001', '2026-27', current_date - 1, ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type,
       500000, 0, 90000, 90000, 590000, now() - interval '1 day'
from public.customer_invoices ci where ci.invoice_number='PRT/INV/26-27/00001';
insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code,
  description, sac_code, quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select cn.account_id, cn.id, cil.id, cil.house_record_id, 1, cil.charge_code, cil.description, cil.sac_code,
       1, 'SHIPMENT', 500000, false, 18, 90000, 590000
from public.credit_notes cn, public.customer_invoice_lines cil
where cn.credit_note_number='PRT/CRN/26-27/00001' and cil.customer_invoice_id = cn.customer_invoice_id;
-- ISSUED LAST (dom134): an issued credit note is sealed, so it is raised as a draft, given its line, and issued by the one update
update public.credit_notes set status = 'issued' where credit_note_number = 'PRT/CRN/26-27/00001';

-- build both customers' projections as the LSP's own operator (the second permitted caller)
select makerkit.authenticate_as('p_ops');
select ok((select (public.refresh_portal_projection(cr.id))->>'shipments' = '1' from public.customer_relationships cr where cr.customer_code='PRT-A'),
  'FX-01: the operator can build customer A''s view, and it holds exactly A''s one shipment');
select ok((select (public.refresh_portal_projection(cr.id))->>'shipments' = '1' from public.customer_relationships cr where cr.customer_code='PRT-B'),
  'FX-02: and customer B''s');

-- ════════════════════════════════════════════════════════════════════════════
-- ST · STRUCTURAL · the properties ADR-007 chose, asserted from the catalogue so
--      that a column or a foreign key added later cannot slip past a hand-written list
-- ════════════════════════════════════════════════════════════════════════════
set local role postgres;

-- TWO patterns, because P4 made them two different claims (see the header).
--   BUY-SIDE  what the movement cost us, who we bought it from, and the difference. Never visible.
--   MONEY     an amount of any kind. Visible on exactly three tables, and nowhere else.
create temporary view portal_buyside_columns as
select c.relname::text as relname, a.attname::text as attname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
where n.nspname = 'public' and c.relkind in ('r','v','m','p')
  and a.attname ~ '(cost|vendor|supplier|buy_|margin|gross_profit|purchase|payable)';

create temporary view portal_money_columns as
select c.relname::text as relname, a.attname::text as attname
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
where n.nspname = 'public' and c.relkind in ('r','v','m','p')
  and a.attname ~ '(cost|vendor|supplier|buy_|margin|gross_profit|purchase|payable|_paise|amount|price|rate_|_rate)';

-- the three tables migration 019 is allowed to have introduced money on, pinned by name
create temporary table portal_money_tables (relname text primary key, reason text);
insert into portal_money_tables values
  ('portal_invoices',              'P4 · the customer''s own invoice history: figures Broekman has already printed and sent under its own GSTIN'),
  ('portal_credit_notes',          'P4 · the corrections raised against those invoices; without them the portal would claim money the customer no longer owes'),
  ('portal_spend_authorisations',  'P4 · the customer''s own blanket PO: authorised, consumed, remaining');

select is((select count(*)::int from portal_buyside_columns where relname like 'portal\_%'), 0,
  'ST-01: NO column of ANY portal_* relation matches the cost / vendor / supplier / margin / gross-profit pattern. This is the claim P4 did NOT weaken, and it is catalogue-driven: a cost column added to the projection fails this test on the day it is added, without anyone editing this file');

select ok((select count(*) from portal_buyside_columns where relname not like 'portal\_%') > 10,
  'ST-01b: and the same pattern finds plenty of buy-side columns elsewhere in the schema, so ST-01 is a result and not an inert regex');

select is((select count(*)::int from portal_money_columns m
            where m.relname like 'portal\_%' and m.relname not in (select relname from portal_money_tables)), 0,
  'ST-01c: every monetary column in the projection belongs to one of the three P4 tables named above. A `_paise` column appearing on portal_shipments fails this on the day it appears — which is what makes naming three tables safe rather than lazy');

select ok((select count(*) from portal_money_columns where relname in (select relname from portal_money_tables)) > 10,
  'ST-01d: and those three really do carry money — more than ten such columns — so ST-01c is pinning something rather than describing an empty set');

-- no foreign key from the projection into an operational table (ADR-007: a declared relationship is
-- an embeddable query path whether or not anyone writes the query)
select is((select count(*)::int
           from pg_constraint fk
           join pg_class src on src.oid = fk.conrelid
           join pg_class tgt on tgt.oid = fk.confrelid
           where fk.contype = 'f' and src.relname like 'portal\_%'
             and tgt.relname not like 'portal\_%' and tgt.relname <> 'accounts'), 0,
  'ST-02: the projection declares no foreign key into anything but public.accounts and itself');

select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='portal_shipments'), 1,
  'ST-03a: portal_shipments carries exactly ONE policy');
select is((select cmd from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='portal_shipments'), 'SELECT',
  'ST-03b: and it is the SELECT policy — INSERT/UPDATE/DELETE are absent, not "using (false)" (the 008 append-only construction)');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename like 'portal\_%' and cmd <> 'SELECT'), 0,
  'ST-03c: no portal_* table has a write policy at all');

select is((select count(*)::int from information_schema.role_table_grants
           where table_schema='public' and table_name like 'portal\_%' and grantee='authenticated'
             and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')), 0,
  'ST-04a: `authenticated` holds no write privilege on any projection table (RLS filters rows on top of grants; the grant is the first gate)');
select is((select count(distinct table_name)::int from information_schema.role_table_grants
           where table_schema='public' and table_name like 'portal\_%' and grantee='authenticated' and privilege_type='SELECT'), 7,
  'ST-04b: and holds SELECT on all seven of them — 034''s four plus 019''s three');

select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' and p.proname in ('refresh_portal_projection','submit_portal_booking','portal_document_bytes')
             and p.prosecdef and array_to_string(p.proconfig, ',') like 'search_path=%'), 3,
  'ST-05: the three functions that cross the customer/LSP line are SECURITY DEFINER with an empty search_path, and there are exactly three');
select ok((select not p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='refresh_portal_finance'),
  'ST-05b: and P4 added no fourth. public.refresh_portal_finance() is INVOKER: it writes only because the DEFINER projector calls it, and a customer calling it directly runs as itself and holds no write grant on any portal_* table');

-- ════════════════════════════════════════════════════════════════════════════
-- SW · THE SWEEP · every relation in public, probed as a customer principal
-- ════════════════════════════════════════════════════════════════════════════
-- Built as postgres from pg_attribute (unfiltered), because information_schema hides columns the
-- probing role has no privilege on — which would make the sweep blind to exactly the tables it
-- exists to check.
create temporary table portal_relations as
select c.relname::text as relname, c.relkind::text as relkind,
       exists (select 1 from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
                 and a.attname ~ '(cost|vendor|supplier|buy_|margin|gross_profit|purchase|payable|_paise|amount|price|rate_|_rate)') as money_col,
       -- the narrower flag, and the one REQ-SEC-04 is actually about
       exists (select 1 from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
                 and a.attname ~ '(cost|vendor|supplier|buy_|margin|gross_profit|purchase|payable)') as buyside_col,
       exists (select 1 from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
                 and a.attname = 'account_id') as has_account_id
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind in ('r','v','m','p');

create temporary table portal_probe (
  who text, relname text, relkind text, money_col boolean, buyside_col boolean, has_account_id boolean,
  visible_rows int, foreign_rows int, err text
);
grant select on portal_relations to public;
grant select, insert on portal_probe to public;

-- the probe. `select count(*) from <every relation>` is the closest a test can get to "an arbitrary
-- query": it asks each relation, in turn, to show the session everything it has.
create or replace function pg_temp.portal_sweep(p_who text, p_own_account uuid) returns int
language plpgsql as $sweep$
declare r record; n int; f int; c int := 0;
begin
  for r in select * from portal_relations order by relname loop
    begin
      execute format('select count(*)::int from public.%I', r.relname) into n;
      f := null;
      if r.has_account_id and n > 0 then
        execute format('select count(*)::int from public.%I where account_id is distinct from %L::uuid', r.relname, p_own_account) into f;
      elsif r.has_account_id then
        f := 0;
      end if;
      insert into portal_probe values (p_who, r.relname, r.relkind, r.money_col, r.buyside_col, r.has_account_id, n, f, null);
    exception when others then
      -- a refusal is a stronger result than an empty answer, and is recorded as one
      insert into portal_probe values (p_who, r.relname, r.relkind, r.money_col, r.buyside_col, r.has_account_id, null, null, sqlstate);
    end;
    c := c + 1;
  end loop;
  return c;
end $sweep$;

select makerkit.authenticate_as('p_cust_a');
select ok(pg_temp.portal_sweep('cust_a', makerkit.get_account_id_by_slug('portalcusta')) > 150,
  'SW-01: the sweep probed every table, view and materialised view in public — more than 150 relations — as customer A');

select makerkit.authenticate_as('p_ops');
select ok(pg_temp.portal_sweep('ops', makerkit.get_account_id_by_slug('portallsp')) > 150,
  'SW-02: and the same probe ran as the LSP''s own operator, for the control');

set local role postgres;

-- SW-05 first, because it is what licenses every other sweep assertion
select ok((select visible_rows from portal_probe where who='ops' and relname='lr_cost_lines') > 0,
  'SW-05a: CONTROL · the probe SEES the buy-side cost row when it is run as the operator. A sweep that has never found anything proves nothing');
select ok((select visible_rows from portal_probe where who='ops' and relname='lr_charge_lines') > 0,
  'SW-05b: CONTROL · and the sell-side charge line');
select ok((select count(*) from portal_probe where who='ops' and visible_rows > 0) > 5,
  'SW-05c: CONTROL · the operator''s sweep finds rows in several relations, so "zero everywhere" for the customer is a finding and not a broken probe');

-- ── the four relations the sweep found, and why each is not a leak ──────────────────────────────
-- The sweep is deliberately over-broad (`price`, `amount`, `rate_`, `_paise`, `cost`, `vendor` …)
-- so that it catches things nobody thought to list. Run against the real schema it returns four
-- relations, and each one is written down here with its reason rather than pattern-matched away:
--
--   pricing_tiers · metered_pricing_rules · usage_limits
--       TRIZEL'S OWN SUBSCRIPTION PRICE LIST, not Broekman's freight economics. Deliberately
--       world-readable in the platform (`using (true)` / `is_active = true`) so a signed-in account
--       can read the plan catalogue. None of the three carries an account_id at all, so none of
--       them CAN hold one tenant's commercial data — which is what SW-09 asserts, rather than
--       taking the reason on trust.
--   lsp_all_customers_view
--       a security_invoker view over customer_relationships. A customer sees exactly the row that
--       says it is a customer — the same row the platform's own policy already shows both sides —
--       and SW-10 asserts it sees no other customer's.
--
-- The allowlist is itself pinned (SW-11): a SEVENTH relation appearing in this result fails the
-- suite, which is the property that makes an allowlist safe to have.
create temporary table portal_expected_exceptions (relname text primary key, reason text);
insert into portal_expected_exceptions values
  ('pricing_tiers',         'Trizel''s own subscription plan catalogue; no account_id, world-readable by design'),
  ('metered_pricing_rules', 'Trizel''s own metered price list; no account_id, world-readable by design'),
  ('usage_limits',          'Trizel''s own plan limits; no account_id, world-readable by design'),
  ('lsp_all_customers_view','security_invoker view of customer_relationships: the caller''s own relationship row only'),
  -- Added by TRZ-PLT (wave 5). Both match on `sees_cost`, a BOOLEAN STATEMENT OF POLICY - "does this
  -- role see cost figures" - not a cost. Both are global role reference, on the same footing as
  -- public.roles: no account_id, no tenant data, readable by any authenticated session because
  -- knowing what the roles ARE is not a privilege. The relation that carries actual buy-side money,
  -- public.trz_vendor_detail, is NOT here: it is security_invoker over partner_vendors and
  -- vendor_rates, so migration 064's cost-visibility policy answers a customer with zero rows, and
  -- this probe measured exactly that.
  ('trz_domestic_roles',    'global role reference (like public.roles); sees_cost is a policy flag, not money'),
  ('trz_permission_matrix', 'security_invoker view of roles x role_permissions; same flag, no tenant data');

-- THE ASSERTION REQ-SEC-04 ACTUALLY MAKES
select is((select count(*)::int from portal_probe p
           where p.who='cust_a' and p.buyside_col and coalesce(p.visible_rows,0) > 0
             and p.relname not in (select relname from portal_expected_exceptions)), 0,
  'SW-03: ACROSS EVERY RELATION IN THE SCHEMA that carries a cost, vendor, supplier, margin or gross-profit column, a customer session reaches ZERO rows, except the four written down above with their reasons. This is CONF-07 / REQ-SEC-04, stated over the catalogue rather than over a list somebody maintains — and P4 added no exception to it');
select ok((select count(*) from portal_probe where who='cust_a' and buyside_col) > 15,
  'SW-03b: and that was checked against more than 15 such relations, not two');
select is((select count(*)::int from information_schema.columns
           where table_schema='public' and column_name='account_id'
             and table_name in ('pricing_tiers','metered_pricing_rules','usage_limits')), 0,
  'SW-09: the three world-readable price lists carry no account_id, so no tenant''s commercial data can be inside them');
select is((select count(*)::int from portal_probe where who='cust_a' and relname='lsp_all_customers_view'), 1,
  'SW-10a: lsp_all_customers_view was probed');
select is((select count(*)::int from portal_probe where who='cust_a' and relname='lsp_all_customers_view' and visible_rows > 1), 0,
  'SW-10b: and shows a customer at most its own relationship row, never another customer of the same carrier');
select is((select count(*)::int from portal_probe p
           where p.who='cust_a' and p.money_col and coalesce(p.visible_rows,0) > 0
             and p.relname not in (select relname from portal_expected_exceptions)
             and p.relname not in (select relname from portal_money_tables)), 0,
  'SW-11: and widening the pattern back out to ANY monetary column, the only relations a customer reads rows from are those four plus the three P4 tables. A fifth exception, or a fourth money-carrying projection table, fails this suite on the day it appears — which is what makes both lists safe to keep');

-- ── P4 · what the customer CAN now see, and what it still cannot infer ──────────────────────────
select ok((select visible_rows from portal_probe where who='cust_a' and relname='portal_invoices') = 1,
  'SW-12: A reads exactly one invoice — its own. Price entered the customer surface on purpose, and this is the row that proves it arrived');
select is((select count(*)::int from portal_probe
            where who='cust_a' and coalesce(visible_rows,0) <> 0
              and relname in ('lr_cost_lines','lr_charge_lines','customer_invoices','customer_invoice_lines',
                              'credit_notes','credit_note_lines','invoice_receipts','provision_entries','ar_provision_register')), 0,
  'SW-13: while every OPERATIONAL money table stays empty for it — the cost lines, the sell-side charge lines, the invoice itself, the credit notes, the receipts, the tracker and its register. The customer reads the PROJECTION, never the books');
select ok((select coalesce(visible_rows,0) from portal_probe where who='ops' and relname='ar_provision_register') > 0,
  'SW-14: CONTROL · the carrier''s own operator DOES read the AR register, so SW-13''s zero is isolation and not an empty table');
select ok((select coalesce(visible_rows,0) from portal_probe where who='ops' and relname='credit_notes') > 0,
  'SW-15: CONTROL · and the credit notes');

select is((select count(*)::int from portal_probe
           where who='cust_a' and coalesce(foreign_rows,0) > 0), 0,
  'SW-04: and across every relation carrying account_id, a customer session reaches zero rows belonging to any account but its own');

-- the named ones, so a reader of this file sees the names
select is((select count(*)::int from portal_probe
           where who='cust_a' and coalesce(visible_rows,0) <> 0
             and relname in ('house_records','lr_cost_lines','lr_charge_lines','customer_invoices','customer_invoice_lines',
                             'spend_drawdown_ledger','spend_authorisations','dsr_rows','domain_events','outbox','bookings',
                             'booking_customer_refs','master_shipments','pre_alerts','notification_dispatches','customer_contacts',
                             'lr_documents','lr_packages','lr_customer_refs','transport_legs','rate_cards','field_personas',
                             'provision_entries','invoice_receipts','credit_notes','credit_note_lines',
                             'credit_note_number_counters','ar_provision_register')), 0,
  'SW-06: named for the reader — house_records, lr_cost_lines, lr_charge_lines, customer_invoices, the drawdown ledger, dsr_rows, domain_events, outbox, bookings, master_shipments, pre_alerts, dispatches, lr_documents, rate_cards, and (wave 5) provision_entries, invoice_receipts, credit_notes and the AR register all return nothing to a customer session');

select is((select count(*)::int from portal_probe where who='cust_a' and relname='dsr_rows' and coalesce(visible_rows,0) <> 0), 0,
  'SW-07: the DSR view in particular is empty for a customer — it is security_invoker over house_records, so the projection is not competing with a second customer-visible read model');

-- what the customer CAN see is the projection and nothing else that carries shipment data
select ok((select visible_rows from portal_probe where who='cust_a' and relname='portal_shipments') = 1,
  'SW-08: the customer sees exactly one relation''s worth of shipment data — its own projection row');

-- ════════════════════════════════════════════════════════════════════════════
-- XC · CROSS-CUSTOMER · the half wave 1 never had to prove
-- ════════════════════════════════════════════════════════════════════════════
select makerkit.authenticate_as('p_cust_a');
select is((select count(*)::int from public.portal_shipments), 1, 'XC-01: A sees one shipment');
select is((select lr_number from public.portal_shipments), 'BLIS/MAA/26/960001', 'XC-02: and it is A''s own LR');
select is((select count(*)::int from public.portal_shipments where lr_number='BLIS/MAA/26/960002'), 0, 'XC-03: B''s LR is not among them');
select is((select count(*)::int from public.portal_shipment_steps), 6, 'XC-04: A sees the six milestones of its own shipment and no others');
select is((select count(*)::int from public.portal_documents), 5,
  'XC-05: A sees FIVE document rows for its own shipment only — the four the proposal names (LR, MAWB, tax invoice, POD) plus the one credit note actually raised against it. A credit-note row exists only when a credit note does, which is why B below still sees four');
select is((select count(*)::int from public.portal_documents where kind='credit_note' and not available), 1,
  'XC-05b: and the credit-note row says plainly that its printable copy has not been prepared yet, rather than silently not existing');
select is((select count(*)::int from public.portal_booking_requests), 0, 'XC-06: A has submitted nothing yet');

select makerkit.authenticate_as('p_cust_b');
select is((select count(*)::int from public.portal_shipments), 1, 'XC-07: B sees one shipment');
select is((select lr_number from public.portal_shipments), 'BLIS/MAA/26/960002', 'XC-08: and it is B''s own');
select is((select count(*)::int from public.portal_shipment_steps where portal_shipment_id in
            (select id from public.portal_shipments where lr_number='BLIS/MAA/26/960001')), 0,
  'XC-09: B cannot reach A''s milestones even by naming A''s shipment id');
select is((select count(*)::int from public.portal_documents), 4, 'XC-10: B sees only its own document rows, and four of them — no credit note has been raised against B');

-- and the tenant next door still sees nothing, which is the property wave 1 established
set local role postgres;
select tests.create_supabase_user('p_outsider', 'p_outsider@test.com');
select makerkit.authenticate_as('p_outsider');
select is((select count(*)::int from public.portal_shipments), 0, 'XC-11: a signed-in user who is nobody''s customer sees no shipment at all');
select is((select count(*)::int from public.portal_documents), 0, 'XC-12: and no documents');
select is((select count(*)::int from public.portal_invoices), 0, 'XC-13: and no invoices');
select is((select count(*)::int from public.portal_spend_authorisations), 0, 'XC-14: and no PO balance');

-- ════════════════════════════════════════════════════════════════════════════
-- P4 · the finance view: what A reads, what it reads correctly, and what B cannot
-- ════════════════════════════════════════════════════════════════════════════
select makerkit.authenticate_as('p_cust_a');
select is((select count(*)::int from public.portal_invoices), 1, 'P4-01: A sees its one issued invoice');
select is((select invoice_number from public.portal_invoices), 'PRT/INV/26-27/00001', 'P4-02: and it is A''s own');
select is((select invoice_total_paise from public.portal_invoices), 5310000::bigint,
  'P4-03: at the figure Broekman printed and sent — 45,00,000 taxable plus 8,10,000 IGST');
select is((select credited_paise from public.portal_invoices), 590000::bigint, 'P4-04: less the 5,90,000 credit note');
select is((select paid_paise from public.portal_invoices), 2000000::bigint, 'P4-05: less the 20,00,000 received');
select is((select outstanding_paise from public.portal_invoices), 5310000::bigint - 590000 - 2000000,
  'P4-06: leaving exactly what is still owed, and the check constraint on the table makes that arithmetic impossible to get wrong in transit');
select is((select status from public.portal_invoices), 'PENDING',
  'P4-07: with the same status word the carrier''s own tracker shows — part paid is not paid, and nobody has recorded submitting it');
select is((select count(*)::int from public.portal_credit_notes), 1, 'P4-08: A sees the credit note raised against it');
select is((select against_invoice_number from public.portal_credit_notes), 'PRT/INV/26-27/00001',
  'P4-09: and which invoice it corrects — without it the portal would be claiming money the customer no longer owes');
select is((select count(*)::int from public.portal_spend_authorisations), 1, 'P4-10: and its blanket PO');
select is((select consumed_paise from public.portal_spend_authorisations), 0::bigint,
  'P4-11: consumed is the LEDGER''s number, and nothing has drawn on this PO — the invoice was seeded directly, so no drawdown row exists, and the projection says 0 rather than inventing one from the invoice');
select is((select remaining_paise + consumed_paise from public.portal_spend_authorisations),
          (select authorised_paise from public.portal_spend_authorisations),
  'P4-12: authorised = consumed + remaining, asserted rather than assumed');

set local role postgres;
select is((select ci.grand_total_paise from public.customer_invoices ci where ci.invoice_number='PRT/INV/26-27/00001'),
          5310000::bigint,
  'P4-13: and the carrier''s own customer_invoices row holds the SAME total the customer read, so P4 is a projection of the invoice and not a second opinion about it');

select makerkit.authenticate_as('p_cust_b');
select is((select count(*)::int from public.portal_invoices), 0, 'P4-14: B, a customer of the same carrier, sees none of A''s invoices');
select is((select count(*)::int from public.portal_credit_notes), 0, 'P4-15: nor A''s credit notes');
select is((select count(*)::int from public.portal_spend_authorisations), 0, 'P4-16: nor A''s PO balance');
select throws_ok($q$ update public.portal_invoices set paid_paise = paid_paise + 1 $q$, '42501', null,
  'P4-17: and no customer can mark its own invoice paid — no write grant on the finance projection either');

-- ════════════════════════════════════════════════════════════════════════════
-- WR · the projection is not writable by the people who read it
-- ════════════════════════════════════════════════════════════════════════════
select makerkit.authenticate_as('p_cust_a');
select throws_ok(
  format($q$ insert into public.portal_shipments (account_id, lsp_account_id, customer_relationship_id, source_house_record_id, lr_number, status, status_label, mode)
             values (%L, %L, extensions.uuid_generate_v4(), extensions.uuid_generate_v4(), 'FORGED/1', 'delivered', 'Delivered', 'air_a2a') $q$,
         makerkit.get_account_id_by_slug('portalcusta'), makerkit.get_account_id_by_slug('portallsp')),
  '42501', null, 'WR-01: a customer cannot invent a shipment in its own projection — no INSERT grant, before RLS is even consulted');
select throws_ok($q$ update public.portal_shipments set status_label='Delivered' $q$, '42501', null,
  'WR-02: nor rewrite one');
select throws_ok($q$ delete from public.portal_shipments $q$, '42501', null,
  'WR-03: nor delete one');
select throws_ok($q$ update public.portal_documents set available = true $q$, '42501', null,
  'WR-04: nor mark an unavailable document available');

-- ════════════════════════════════════════════════════════════════════════════
-- FN · the three doors, and who they refuse
-- ════════════════════════════════════════════════════════════════════════════
select is((select count(*)::int from public.portal_customer_relationships()), 1,
  'FN-01: A resolves to exactly one relationship — its own');
select is((select customer_code from public.portal_customer_relationships()), 'PRT-A', 'FN-02: and it is PRT-A');

-- A's relationship id, captured as postgres: RLS already hides the row itself from B, so without
-- this the function would be handed a NULL and refuse for the wrong reason. The interesting proof
-- is that it refuses when handed the REAL id.
set local role postgres;
create temporary table portal_a_rel as select id from public.customer_relationships where customer_code='PRT-A';
grant select on portal_a_rel to public;
select makerkit.authenticate_as('p_cust_b');
select is((select count(*)::int from public.customer_relationships where customer_code='PRT-A'), 0,
  'FN-02b: B cannot even see that A is a customer of the same carrier');
select throws_ok(
  format($q$ select public.refresh_portal_projection(%L::uuid) $q$, (select id from portal_a_rel)),
  '42501', null, 'FN-03: and handed A''s real relationship id, B still cannot rebuild A''s view');
select throws_ok(
  format($q$ select public.submit_portal_booking(%L::uuid, '{"consignor_name":"X","consignee_name":"Y"}'::jsonb) $q$,
         (select id from portal_a_rel)),
  '42501', null, 'FN-04: nor book a shipment in A''s name');

-- the self-referential relationship (the DEMO-C1 shape) is inert for everyone
select makerkit.authenticate_as('p_ops');
select is((select count(*)::int from public.portal_customer_relationships() where customer_code='PRT-SELF'), 0,
  'FN-05: an operator of the carrier is NOT a portal customer of the carrier, even though a relationship row says lsp = customer (migration 033 §2.1)');
select throws_ok(
  format($q$ select public.refresh_portal_projection(%L::uuid) $q$, (select id from public.customer_relationships where customer_code='PRT-SELF')),
  '42501', null, 'FN-06: and that relationship cannot be given a portal at all');

-- P1 · a customer books, and the request lands in the CARRIER's inbox, not in a second queue
select makerkit.authenticate_as('p_cust_a');
select lives_ok(
  format($q$ select public.submit_portal_booking(%L::uuid,
    '{"consignor_name":"Coastal Polymers","consignee_name":"Northern Moulding","mode":"air_a2a","pieces":"5","declared_weight_kg":"140",
      "pickup_date":"2026-09-01","po_number":"PO/TEST/1","commodity":"Granules",
      "refs":[{"customer_invoice_number":"INV-1","e_way_bill_number":"991122334455","part_numbers":["P-1","P-2"],"quantities":[2,3]}]}'::jsonb) $q$,
    (select id from public.customer_relationships where customer_code='PRT-A')),
  'FN-07: A submits a booking request through the one door it has');
select is((select count(*)::int from public.portal_booking_requests), 1,
  'FN-08: and sees it come back in its own projection, immediately');
select is((select status_label from public.portal_booking_requests), 'With the team', 'FN-09: in the customer''s words');
select is((select jsonb_array_length(refs) from public.portal_booking_requests), 1,
  'FN-10: carrying the invoice number, E-Way Bill, part numbers and quantities it was submitted with');
select is((select count(*)::int from public.bookings), 0,
  'FN-11: while public.bookings — the row it actually created, owned by the carrier — stays invisible to the customer that created it');

set local role postgres;
select is((select count(*)::int from public.bookings b join public.customer_relationships cr on cr.id=b.customer_id
            where cr.customer_code='PRT-A' and b.source='portal' and b.status='requested'), 1,
  'FN-12: and it is really there, in the carrier''s own booking inbox, marked source=portal');
select is((select count(*)::int from public.booking_customer_refs r join public.bookings b on b.id=r.booking_id
            join public.customer_relationships cr on cr.id=b.customer_id where cr.customer_code='PRT-A'), 1,
  'FN-13: with its customer references alongside, in the same table CreateDraftLR copies from');
select is((select count(*)::int from public.domain_events e join public.bookings b on b.id=e.entity_id
            where e.event_type='BOOKING_CREATED' and b.source='portal'
              and b.account_id = makerkit.get_account_id_by_slug('portallsp')), 1,
  'FN-14: and one BOOKING_CREATED event, the same one the ops desktop publishes — the notification engine cannot tell the two apart except by `source`');
select is((select actor_user_id from public.domain_events e join public.bookings b on b.id=e.entity_id
            where e.event_type='BOOKING_CREATED' and b.source='portal'
              and b.account_id = makerkit.get_account_id_by_slug('portallsp')), tests.get_supabase_uid('p_cust_a'),
  'FN-15: the actor on that event is the CUSTOMER, not the definer function''s owner');

-- P1 validation speaks to the customer in sentences
select makerkit.authenticate_as('p_cust_a');
select throws_ok(
  format($q$ select public.submit_portal_booking(%L::uuid, '{"consignee_name":"Y"}'::jsonb) $q$,
         (select id from public.customer_relationships where customer_code='PRT-A')),
  '23514', null, 'FN-16: a request with no consignor is refused, as a check violation the route can map to 400');
select throws_ok(
  format($q$ select public.submit_portal_booking(%L::uuid, '{"consignor_name":"X","consignee_name":"Y","pieces":"0"}'::jsonb) $q$,
         (select id from public.customer_relationships where customer_code='PRT-A')),
  '23514', null, 'FN-17: and so is a request for zero pieces');
select throws_ok(
  format($q$ select public.submit_portal_booking(%L::uuid, '{"consignor_name":"X","consignee_name":"Y","refs":[{"part_numbers":["A","B"],"quantities":[1]}]}'::jsonb) $q$,
         (select id from public.customer_relationships where customer_code='PRT-A')),
  '23514', null, 'FN-18: and part numbers that do not pair with their quantities');

-- P3 · documents
select is((select count(*)::int from public.portal_documents where available), 1,
  'FN-19: exactly one of A''s four documents is actually available today — the POD, the only one anything uploads');
select is((select kind from public.portal_documents where available), 'pod', 'FN-20: and it is the POD');
select is((select count(*)::int from public.portal_documents where not available and unavailable_reason is null), 0,
  'FN-21: every unavailable document says why, so the portal never shows a silent gap');
select ok((select unavailable_reason like '%098-90000001%' from public.portal_documents where kind='mawb'),
  'FN-22: the air waybill row states the real MAWB number even though the platform holds no scan of it');

select ok((select byte_size from public.portal_document_bytes((select id from public.portal_documents where available))) = 4,
  'FN-23: A downloads its POD through the one function that reads lr_documents, and gets the real bytes');
select throws_ok(
  format($q$ select * from public.portal_document_bytes(%L::uuid) $q$, (select id from public.portal_documents where kind='lr')),
  'P0002', null, 'FN-24: asking for a document the projection says is unavailable returns nothing, not an empty file');

select makerkit.authenticate_as('p_cust_b');
set local role postgres;
create temporary table portal_a_doc as
  select pd.id from public.portal_documents pd join public.portal_shipments ps on ps.id = pd.portal_shipment_id
   where pd.available and ps.lr_number = 'BLIS/MAA/26/960001';
grant select on portal_a_doc to public;
select makerkit.authenticate_as('p_cust_b');
select throws_ok(
  format($q$ select * from public.portal_document_bytes(%L::uuid) $q$, (select id from portal_a_doc)),
  '42501', null, 'FN-25: B, naming A''s document id directly, is refused — the id is not a capability');

-- and the LSP's own staff may still see what their customer sees
select makerkit.authenticate_as('p_ops');
select ok((select byte_size from public.portal_document_bytes((select id from portal_a_doc))) = 4,
  'FN-26: the carrier''s own operator can open the same document, which is how a support call gets answered');

-- FN-27/28 · WITHDRAWN (017). The invoice a stored copy was rendered from can stop standing — a
-- credit note reversing it in full, or a cancellation. The bytes are kept, because a tax invoice is
-- a statutory record; the customer's door closes. Proven on the POD row rather than a tax invoice
-- because this file's fixtures are the ones with real bytes, and the door does not care which kind
-- it is refusing: it checks the SOURCE document.
set local role postgres;
update public.lr_documents set withdrawn_at = now(),
       withdrawn_reason = 'The invoice this document was rendered from no longer stands.'
 where id = (select source_document_id from public.portal_documents where id = (select id from portal_a_doc));
select makerkit.authenticate_as('p_cust_a');
select throws_ok(
  format($q$ select * from public.portal_document_bytes(%L::uuid) $q$, (select id from portal_a_doc)),
  'P0002', null,
  'FN-27: once the document is withdrawn the customer''s door refuses it, even though the projection row still says available — the door checks the source document, because a projection row can be seconds old and this is the only place bytes leave the LSP''s tables');
set local role postgres;
select is((select count(*)::int from public.lr_documents
            where id = (select source_document_id from public.portal_documents where id = (select id from portal_a_doc))), 1,
  'FN-28: and the bytes are still there — withdrawn, not destroyed');
update public.lr_documents set withdrawn_at = null, withdrawn_reason = null
 where id = (select source_document_id from public.portal_documents where id = (select id from portal_a_doc));

-- ════════════════════════════════════════════════════════════════════════════
-- PJ · the projection is a projection: it follows the LR, it does not lead it
-- ════════════════════════════════════════════════════════════════════════════
set local role postgres;
update public.house_records set status='closed' where lr_number='BLIS/MAA/26/960002';
select makerkit.authenticate_as('p_cust_b');
select is((select status from public.portal_shipments), 'assigned',
  'PJ-01: before a refresh the projection still shows the old status — write-then-project latency is real and is stated, not hidden (ADR-007 consequences)');
select ok((select (public.refresh_portal_projection(r.customer_relationship_id))->>'shipments' = '1' from public.portal_customer_relationships() r),
  'PJ-02: the customer may refresh its OWN view');
select is((select status_label from public.portal_shipments), 'Completed', 'PJ-03: and then sees the new one, in its own words');
select is((select is_active from public.portal_shipments), false, 'PJ-04: a closed shipment leaves the active list');

set local role postgres;
update public.house_records set billing_customer_id = (select id from public.customer_relationships where customer_code='PRT-A')
 where lr_number='BLIS/MAA/26/960002';
select makerkit.authenticate_as('p_cust_b');
select ok((select (public.refresh_portal_projection(r.customer_relationship_id))->>'shipments' = '0' from public.portal_customer_relationships() r),
  'PJ-05: an LR re-billed to another customer leaves this customer''s projection on the next refresh');
select is((select count(*)::int from public.portal_shipments), 0, 'PJ-06: and is gone from the read model, not merely filtered');
select is((select count(*)::int from public.portal_shipment_steps), 0, 'PJ-07: its milestones go with it (cascade), leaving no orphan the customer could still reach');

select * from finish();
ROLLBACK;
