-- ============================================================================
-- AT-PLT-014 · permission-gated cost and GP visibility · pgTAP
-- ============================================================================
-- AT-PLT-014's acceptance criterion, verbatim: "A driver-role session selecting the gated surface
-- gets no cost/GP values while an accounts-role session on the same account does."
--
-- SAME ACCOUNT, SAME ROWS, DIFFERENT ANSWER. That is the whole assertion, and it is the one an
-- isolation test cannot make: every existing isolation suite proves tenant A cannot see tenant B.
-- This proves that inside ONE tenant, on ONE set of rows, the answer depends on the role - which is
-- the thing that did not exist in this build until migration 064.
--
-- Measured on 23 Aug before that migration, on a clean-room database with RLS in force: the driver
-- `ravi` read 4 vendor_rates, 122 lr_cost_lines and 8 customer_invoices, because a field seat was a
-- platform `member` and `member` carries vendors.view.
--
-- LOC-01/02/03 cover public.locations. This file used to RECORD that the table was globally writable by
-- any authenticated user, and to fail the day somebody closed it. dom143 (TRZ-098) closed it: a direct
-- write now needs is_super_admin(), and LOC-01 asserts that gate instead (plt_locations_write_gate.test.sql
-- has the full suite).
--
-- Runs before the demo seed; every fixture below is its own.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(33);

select tests.create_supabase_user('cv_owner',  'cv_owner@test.com');
select tests.create_supabase_user('cv_driver', 'cv_driver@test.com');
select tests.create_supabase_user('cv_accts',  'cv_accts@test.com');
select tests.create_supabase_user('cv_mgmt',   'cv_mgmt@test.com');
select tests.create_supabase_user('cv_other',  'cv_other@test.com');
set local role postgres;

select public.create_team_account('CvTeam'::text,   tests.get_supabase_uid('cv_owner'));
select public.create_team_account('CvOther'::text,  tests.get_supabase_uid('cv_other'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('cv_owner'),  makerkit.get_account_id_by_slug('cvteam'),  'owner'),
  (tests.get_supabase_uid('cv_driver'), makerkit.get_account_id_by_slug('cvteam'),  'lsp_driver'),
  (tests.get_supabase_uid('cv_accts'),  makerkit.get_account_id_by_slug('cvteam'),  'lsp_accounts'),
  (tests.get_supabase_uid('cv_mgmt'),   makerkit.get_account_id_by_slug('cvteam'),  'lsp_management'),
  (tests.get_supabase_uid('cv_other'),  makerkit.get_account_id_by_slug('cvother'), 'owner')
on conflict (user_id, account_id) do nothing;

-- ── fixtures · one shipment with a real sell side, a real buy side and a real invoice ────────
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('cvteam'), tests.get_supabase_uid('cv_owner'), 'CV Customer', 'CV-1');

insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
                                  status, origin_state, destination_state, chargeable_weight)
select makerkit.get_account_id_by_slug('cvteam'), 'BLIS/MAA/26/920001', id, 'CV Consignor', 'CV Consignee',
       'pod_received', 'Tamil Nadu', 'Karnataka', 100
  from public.customer_relationships where customer_code = 'CV-1';

insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code,
                                    is_disbursement, quantity, unit, rate_paise, amount_paise)
select makerkit.get_account_id_by_slug('cvteam'), id, 1, 'FREIGHT', 'Air freight', '996531',
       false, 100, 'KG', 9000, 900000
  from public.house_records where lr_number = 'BLIS/MAA/26/920001';

insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description,
                                  quantity, unit, rate_paise, amount_paise, vendor_name)
select makerkit.get_account_id_by_slug('cvteam'), id, 1, 'AIR_FREIGHT', 'Airline freight',
       100, 'KG', 5200, 520000, 'CV Airline'
  from public.house_records where lr_number = 'BLIS/MAA/26/920001';

insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
values (makerkit.get_account_id_by_slug('cvteam'), 'CVAIR', 'CV Airline', 'airline');
insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
select makerkit.get_account_id_by_slug('cvteam'), id, 'AIR_FREIGHT', 'per_kg', 5200
  from public.partner_vendors where vendor_code = 'CVAIR';

insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state,
                                      place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise,
                                      total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('cvteam'), 'individual', 'draft', id, 'Tamil Nadu', 'Karnataka',
       'Karnataka', 'igst', 900000, 0, 162000, 162000, 1062000
  from public.customer_relationships where customer_code = 'CV-1';

insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date)
select makerkit.get_account_id_by_slug('cvteam'), id, 'PO-CV-1', 100000, current_date, current_date + 60
  from public.customer_relationships where customer_code = 'CV-1';

-- ── 0 · the fixtures are real, or nothing below proves anything ─────────────────────────────
select is((select count(*)::int from public.lr_cost_lines where account_id = makerkit.get_account_id_by_slug('cvteam')), 1,
  'FIX-01: there IS a cost line on this account - an absence proved by an empty table is not a proof');
select is((select count(*)::int from public.vendor_rates where account_id = makerkit.get_account_id_by_slug('cvteam')), 1,
  'FIX-02: and a buy rate');
select is((select count(*)::int from public.customer_invoices where account_id = makerkit.get_account_id_by_slug('cvteam')), 1,
  'FIX-03: and an invoice');

-- ── 1 · THE DRIVER · the same rows, refused ────────────────────────────────────────────────
select makerkit.authenticate_as('cv_driver');
select is((select count(*)::int from public.lr_cost_lines),        0, 'DRV-01: a driver-role session reads NO cost line');
select is((select count(*)::int from public.vendor_rates),         0, 'DRV-02: no buy rate');
select is((select count(*)::int from public.partner_vendors),      0, 'DRV-03: no vendor - the buy side names who we buy from, and that is buy-side information too (docs/01 §10)');
select is((select count(*)::int from public.customer_invoices),    0, 'DRV-04: no invoice');
select is((select count(*)::int from public.lr_charge_lines),      0, 'DRV-05: not even the SELL side: what the customer is billed is not a driver''s business either');
select is((select count(*)::int from public.spend_authorisations), 0, 'DRV-06: no purchase order');
-- ...and the driver has NOT been locked out of the tenant. This is the assertion that stops the
-- whole file from being satisfiable by simply breaking his session.
select is((select count(*)::int from public.house_records), 1,
  'DRV-07: and he still sees the SHIPMENT - so the refusals above are about the KIND of row, not about a broken session');

-- ── 2 · THE ACCOUNTS SEAT · same account, same rows, allowed ───────────────────────────────
select makerkit.authenticate_as('cv_accts');
select is((select count(*)::int from public.lr_cost_lines),     1, 'ACC-01: the accounts seat reads the cost line - AT-PLT-014''s criterion, on the same account and the same row the driver was refused');
select is((select count(*)::int from public.customer_invoices), 1, 'ACC-02: and the invoice');
select is((select count(*)::int from public.lr_charge_lines),   1, 'ACC-03: and the charge line');
select is((select count(*)::int from public.spend_authorisations), 1, 'ACC-04: and the PO');
select is((select amount_paise from public.lr_cost_lines), 520000::bigint,
  'ACC-05: with the actual figure, not a masked one - this gates the ROW, so there is no half-visible cost anywhere');

-- ── 3 · MANAGEMENT · GP, which is the one the client asked about by name ───────────────────
select makerkit.authenticate_as('cv_mgmt');
select is((select count(*)::int from public.lr_cost_lines), 1, 'MGT-01: management reads cost');
select is((select count(*)::int from public.customer_invoices), 1, 'MGT-02: and invoices');
select is((select count(*)::int from public.partner_vendors), 1, 'MGT-03: and the vendor list');
select is((select count(*)::int from public.lr_charge_lines), 1, 'MGT-04: so both halves of gross profit are reachable by the seat the client says owns GP views');

-- ── 4 · CROSS-TENANT · unchanged, and re-proved rather than assumed ────────────────────────
select makerkit.authenticate_as('cv_other');
select is((select count(*)::int from public.lr_cost_lines), 0, 'XT-01: the other tenant''s owner reads none of it - the permission layer ANDs onto tenant isolation, it does not replace it');
select is((select count(*)::int from public.customer_invoices), 0, 'XT-02: no invoice');
select is((select count(*)::int from public.house_records), 0, 'XT-03: and no shipment either');

-- ── 5 · the write gates on the admin surfaces ──────────────────────────────────────────────
select makerkit.authenticate_as('cv_driver');
select throws_ok($$
  insert into public.charge_tax_attributes (account_id, charge_code, display_name, sac_code, gst_rate_pct)
  select id, 'DRIVERCODE', 'Invented by a handset', '996531', 18 from public.accounts where slug='cvteam' $$,
  '42501', null,
  'WR-01: a driver cannot invent a charge code (reference_data.manage)');
select throws_ok($$
  insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
  select id, 'DRIVERVEND', 'Invented by a handset', 'airline' from public.accounts where slug='cvteam' $$,
  '42501', null,
  'WR-02: nor a vendor (vendors.manage / partners.manage)');
select throws_ok($$
  insert into public.notification_configs (account_id, customer_id, event_type, channel)
  select a.id, cr.id, 'DELIVERY_COMPLETED', 'email'
    from public.accounts a, public.customer_relationships cr where a.slug='cvteam' and cr.customer_code='CV-1' $$,
  '42501', null,
  'WR-03: nor re-route a customer''s notifications (notifications.manage)');
select makerkit.authenticate_as('cv_mgmt');
select lives_ok($$
  insert into public.charge_tax_attributes (account_id, charge_code, display_name, sac_code, gst_rate_pct)
  select id, 'MGMTCODE', 'Added by management', '996531', 18 from public.accounts where slug='cvteam' $$,
  'WR-04: and management CAN, because it holds reference_data.manage - the refusals above are about the permission, not about the table being read-only');

-- ── 6 · public.locations, closed by dom143 (TRZ-098) ─────────────────────────────────────────
set local role postgres;
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='locations' and permissive='RESTRICTIVE'
              and cmd in ('INSERT','UPDATE','DELETE')
              and coalesce(with_check, '') || coalesce(qual, '') like '%is_super_admin()%'), 3,
  'LOC-01: public.locations, the airport list this module picks from, is written directly only by a super admin: dom143 (TRZ-098) adds a restrictive is_super_admin() gate for INSERT, UPDATE and DELETE. Until then this assertion recorded the table as writable by any authenticated user; it was changed deliberately when the hole was closed.');
select ok((select prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='trz_upsert_domestic_airport'),
  'LOC-02: and the one door this module does provide is SECURITY DEFINER with its own permission check, which is what lets an account''s staff add an airport now that direct writes to the table need a super admin');
select makerkit.authenticate_as('cv_driver');
select throws_ok($$
  select public.trz_upsert_domestic_airport((select id from public.accounts where slug='cvteam'),
                                            'ZZZ', 'Invented by a handset', 'Nowhere', 'Nowhere', true) $$,
  '42501', null,
  'LOC-03: a driver is refused by that door, as by the table itself since dom143');

-- ── 7 · THE CENSUS (AT-FIN-029) · lsp_accounts holds costs.view AND reports.view, not analytics.view ─
-- dom111's finding, reproved here against LIVE public.role_permissions rather than trusted from a
-- comment: dom064's OR-policy on rpt_shipment_facts already clears for lsp_accounts on reports.view
-- alone (or costs.view alone), so withholding analytics.view (dom061) changes nothing about which
-- ROWS this role reads. Grain, not row visibility, is what actually keeps lsp_accounts off the
-- per-LR GP surface - reportQuery.test.ts's assertGrainAllowed matrix asserts that half.
set local role postgres;
select ok((select exists(select 1 from public.role_permissions
             where role = 'lsp_accounts' and permission = 'costs.view'::public.app_permissions)),
  'CEN-01: lsp_accounts holds costs.view (dom061) - one of the two OR-arms dom064''s gate already clears on');
select ok((select exists(select 1 from public.role_permissions
             where role = 'lsp_accounts' and permission = 'reports.view'::public.app_permissions)),
  'CEN-02: and reports.view (dom061) - the other OR-arm, so either alone already satisfies the gate');
select ok(not (select exists(select 1 from public.role_permissions
             where role = 'lsp_accounts' and permission = 'analytics.view'::public.app_permissions)),
  'CEN-03: but NOT analytics.view - dom061''s deliberate withholding, which the CEN-01/02 grants above make inert at row-visibility (dom111)');
select makerkit.authenticate_as('cv_accts');
select ok((select public.trz_may_see(makerkit.get_account_id_by_slug('cvteam'),
             array['costs.view','analytics.view','reports.view'])),
  'CEN-04: so an lsp_accounts session clears dom064''s row-visibility gate anyway, missing permission and all - WHEN THIS TURNS FALSE, dom111''s census is stale and needs re-measuring against whatever changed it');

set local role postgres;
select * from finish();
ROLLBACK;
