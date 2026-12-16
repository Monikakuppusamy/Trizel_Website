-- ============================================================================
-- dom084 · the cost gates exclude outside parties · pgTAP
-- ============================================================================
-- AT-PLT-014 proved that inside one tenant, on one set of rows, a DRIVER and an ACCOUNTS seat get
-- different answers. It did not ask whether a party on the OTHER SIDE of the transaction gets an
-- answer at all, and three wave-7 lanes each found, from a different direction, that it does.
--
-- The structural half below is the one that matters, and it is deliberately NOT written as
-- "the array equals ['costs.view','partners.manage']". An assertion shaped like that passes as
-- long as nobody edits the migration, and says nothing the day somebody grants `costs.view` to a
-- customer. What is actually being claimed is an INVARIANT:
--
--     no permission gating a cost or GP surface may be held by a party outside the LSP.
--
-- Written that way, the suite fails for either cause - a wider gate, or a wider grant - and it is
-- the second that this build has now been bitten by three times.
--
-- Measured on a built database on 23 Aug, before dom084: of the six permissions gating a cost or
-- GP surface, THREE were held by outside parties. `analytics.view` by customer, member, partner,
-- shipper_account_manager, shipper_auditor and shipper_finance_controller. `vendors.view` by
-- customer, member and three shipper_* seats. `vendors.manage` by two shipper_* seats.
--
-- Runs before the demo seed; every fixture below is its own.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(21);

-- ── the parties. "Outside" means the other side of the transaction from the LSP whose cost this
--    is: the customer buying the freight, the partner and vendor seats selling into it, the
--    shipper_* seats that represent a consignor, and the platform's generic `member`, which is
--    what an unassigned invitee becomes.
create temporary table cg_outside(role text) on commit drop;
insert into cg_outside(role) values
  ('customer'), ('partner'), ('vendor'), ('subcontractor'), ('member'),
  ('shipper_account_manager'), ('shipper_procurement_manager'),
  ('shipper_operations_coordinator'), ('shipper_auditor'), ('shipper_finance_controller');

-- ── the surfaces this migration gates, and nothing else. A surface added later without a row
--    here is not covered, which SURF-01 makes visible rather than leaving silent.
create temporary table cg_surface(policyname text, tablename text) on commit drop;
insert into cg_surface values
  ('lr_cost_lines_cost_visibility',     'lr_cost_lines'),
  ('vendor_rates_cost_visibility',      'vendor_rates'),
  ('partner_vendors_cost_visibility',   'partner_vendors'),
  ('rpt_cost_facts_cost_visibility',    'rpt_cost_facts'),
  ('rpt_shipment_facts_gp_visibility',  'rpt_shipment_facts');

-- ── every permission each gate actually names, read from the catalogue rather than the file, so
--    the suite reads what postgres enforces and not what the migration says it enforces.
create temporary view cg_gate_perm as
  select s.tablename,
         (regexp_matches(p.qual, '''([a-z_]+\.[a-z_]+)''::text', 'g'))[1] as permission
    from cg_surface s
    join pg_policies p on p.policyname = s.policyname and p.tablename = s.tablename;

-- SURF-01 · all five gates exist. If a policy were renamed or dropped, every assertion below
-- would pass vacuously against an empty set, which is the failure mode this catches first.
select is((select count(distinct tablename)::int from cg_gate_perm), 5,
          'SURF-01: all five cost/GP gates are present and readable from pg_policies');

-- SURF-02 · and each names at least one permission, so none is a gate that admits everyone.
select is((select count(*)::int from cg_gate_perm), 11,
          'SURF-02: the five gates name 11 permissions in total (2+2+2+3+2)');

-- ── INV-01..05 · THE INVARIANT, one assertion per surface.
select is(
  (select coalesce(string_agg(distinct gp.permission || ' held by ' || rp.role::text, '; '), '')
     from cg_gate_perm gp
     join public.role_permissions rp on rp.permission::text = gp.permission
     join cg_outside o on o.role = rp.role::text
    where gp.tablename = s.tablename),
  '',
  'INV: no permission gating public.' || s.tablename || ' is held by any outside party')
from cg_surface s order by s.tablename;

-- ── the behavioural half. Same account, same rows, different answer, for a party that is not
--    an employee of the LSP at all.
select tests.create_supabase_user('cg_owner',    'cg_owner@test.com');
select tests.create_supabase_user('cg_customer', 'cg_customer@test.com');
select tests.create_supabase_user('cg_member',   'cg_member@test.com');
select tests.create_supabase_user('cg_accts',    'cg_accts@test.com');
set local role postgres;

select public.create_team_account('CgLsp'::text, tests.get_supabase_uid('cg_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('cg_customer'), makerkit.get_account_id_by_slug('cglsp'), 'customer'),
  (tests.get_supabase_uid('cg_member'),   makerkit.get_account_id_by_slug('cglsp'), 'member'),
  (tests.get_supabase_uid('cg_accts'),    makerkit.get_account_id_by_slug('cglsp'), 'lsp_accounts')
on conflict do nothing;

-- A row on EVERY surface the reads below assert about. Without this, "reads 0" is true because
-- the table is empty, not because RLS refused - and the first deliberate break proved exactly
-- that: reverting dom084 turned READ-01 and READ-04 red and left READ-02, READ-03 and READ-05
-- green, because vendor_rates, rpt_shipment_facts and rpt_cost_facts had nothing in them. An
-- assertion that cannot go red is not an assertion.
insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
values (makerkit.get_account_id_by_slug('cglsp'), 'CGV1', 'Cost Gate Vendor', 'airline')
on conflict do nothing;

-- per_kg REQUIRES rate_paise and forbids the percent columns (vendor_rates_basis_shape).
insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
select makerkit.get_account_id_by_slug('cglsp'), v.id, 'AIR_FREIGHT', 'per_kg', 800
  from public.partner_vendors v
 where v.account_id = makerkit.get_account_id_by_slug('cglsp') and v.vendor_code = 'CGV1'
on conflict do nothing;

-- The projections carry no FK to the operational rows they summarise (they are a read model),
-- so a synthetic source id is enough to make the row real to RLS.
insert into public.rpt_cost_facts
  (account_id, source_lr_cost_line_id, source_house_record_id, lr_number, cost_code, report_date)
values (makerkit.get_account_id_by_slug('cglsp'),
        '00000000-0000-4000-8000-0000000c0571'::uuid,
        '00000000-0000-4000-8000-0000000c0572'::uuid,
        'CG/TEST/000001', 'AIR_FREIGHT', current_date)
on conflict do nothing;

insert into public.rpt_shipment_facts
  (account_id, source_house_record_id, lr_number, source_created_at, created_date_ist, mode,
   status, is_open, customer_invoice_refs, e_way_bill_numbers, pod_pending, revenue_paise,
   disbursement_paise, cost_paise, gross_profit_paise, charge_line_count, cost_line_count,
   is_invoiced, projected_at)
values (makerkit.get_account_id_by_slug('cglsp'),
        '00000000-0000-4000-8000-0000000c0572'::uuid, 'CG/TEST/000001',
        now(), current_date, 'air_a2a', 'delivered', false,
        array[]::text[], array[]::text[], false,
        4061950, 0, 2231820, 1830130, 1, 1, true, now())
on conflict do nothing;

-- READ-01..06 · the customer and the generic member read nothing; the accounts seat reads the row.
-- makerkit.authenticate_as, not tests.authenticate_as: only the makerkit helper sets the session
-- config the policies actually read. The basejump one leaves auth.uid() null, trz_may_see returns
-- NULL rather than false, the policy matches no row, and every "reads 0" assertion passes for the
-- WRONG REASON. The CONTROL below is the only thing that caught it.
select makerkit.authenticate_as('cg_customer');
select is((select count(*)::int from public.partner_vendors
            where account_id = makerkit.get_account_id_by_slug('cglsp')), 0,
          'READ-01: a customer principal reads 0 vendors of the LSP it buys from');
select is((select count(*)::int from public.vendor_rates
            where account_id = makerkit.get_account_id_by_slug('cglsp')), 0,
          'READ-02: and 0 vendor rates');
select is((select count(*)::int from public.rpt_shipment_facts
            where account_id = makerkit.get_account_id_by_slug('cglsp')), 0,
          'READ-03: and 0 shipment facts, which is where gross profit lives');

select makerkit.authenticate_as('cg_member');
select is((select count(*)::int from public.partner_vendors
            where account_id = makerkit.get_account_id_by_slug('cglsp')), 0,
          'READ-04: the platform generic `member` - what an unassigned invitee is - reads 0 vendors');
select is((select count(*)::int from public.rpt_cost_facts
            where account_id = makerkit.get_account_id_by_slug('cglsp')), 0,
          'READ-05: and 0 cost facts');

-- The control. Without this, READ-01..05 would pass just as well against an empty table, and the
-- suite would report a fix that had actually broken the product for everyone.
select makerkit.authenticate_as('cg_accts');
select is((select count(*)::int from public.partner_vendors
            where account_id = makerkit.get_account_id_by_slug('cglsp')), 1,
          'READ-06 CONTROL: the LSP accounts seat still reads the vendor, so the row exists and RLS is what differs');

-- ── GRANT-01..04 · the grant side of the invariant, stated as facts about the roles rather than
--    about the policies, so a future widening of a GRANT fails here even if no policy changes.
set local role postgres;
select is((select count(*)::int from public.role_permissions
            where role::text = 'customer' and permission::text = 'costs.view'), 0,
          'GRANT-01: the platform does not grant costs.view to `customer`');
select is((select count(*)::int from public.role_permissions
            where role::text = 'member' and permission::text = 'costs.view'), 0,
          'GRANT-02: nor to the generic `member`');
select is((select count(*)::int from public.role_permissions
            where role::text like 'shipper\_%' and permission::text = 'costs.view'), 0,
          'GRANT-03: nor to any shipper_* seat');
select is((select count(*)::int from public.role_permissions
            where role::text = 'partner' and permission::text in ('costs.view','reports.view')), 0,
          'GRANT-04: and `partner` holds neither costs.view nor reports.view, the two GP gates');

-- GRANT-05/06 · THE FIELD SEATS. AT-FIN-023 names four seats that must be refused cost: driver,
-- airport, delivery and customer. `customer` is GRANT-01 above; the three LSP field seats were
-- never asserted anywhere until 24-Aug, so three quarters of that acceptance rested on the
-- resemblance between them and `lsp_viewer`. Stated as a fact about the roles, per rule 16: the
-- seat is called `lsp_delivery_staff` and the name is not the boundary, the grant list is.
select is((select count(*)::int from public.role_permissions
            where role::text in ('lsp_driver','lsp_airport_staff','lsp_delivery_staff')
              and permission::text in ('costs.view','partners.manage')), 0,
          'GRANT-05: no LSP field seat - driver, airport or delivery - holds either cost permission');

-- And the closed set, so a role added later cannot join the cost-visible group unnoticed. This is
-- the assertion that fails when somebody widens the gate, which is the change that would hand a
-- field seat the fabricated 100% margin TRZ-MONEY was written to prevent.
-- WHEN A NEW ROLE IS GRANTED costs.view OR partners.manage, THIS ASSERTION FAILS - and the right
-- response is to decide whether that seat should see cost, then edit this list on purpose.
select is((select coalesce(array_agg(distinct role::text order by role::text), array[]::text[])
             from public.role_permissions
            where permission::text in ('costs.view','partners.manage')),
          array['lsp_account_manager','lsp_accounts','lsp_billing_specialist',
                'lsp_management','lsp_operations_manager','lsp_owner','owner']::text[],
          'GRANT-06: exactly seven roles hold a cost permission, and these are they');

-- ── RECORD-01/02 · what this migration deliberately did NOT close, asserted so it is a known
--    tested fact rather than an oversight. Deleting these means saying why.
select is((select count(*)::int from pg_policies
            where policyname = 'weight_brackets_visibility'
              and qual like '%vendors.view%'), 1,
          'RECORD-01: domestic_rate_weight_brackets still lists vendors.view - removing it changes nothing there (19 roles before and after) because reference_data.view already admits everyone it would exclude');
select is((select count(*)::int from public.role_permissions
            where role::text = 'customer' and permission::text = 'analytics.view'), 1,
          'RECORD-02: `customer` still HOLDS analytics.view - the platform grant is untouched; what changed is that no cost gate accepts it');

select * from finish();
ROLLBACK;
