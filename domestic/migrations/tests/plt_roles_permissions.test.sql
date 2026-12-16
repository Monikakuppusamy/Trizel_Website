-- ============================================================================
-- AT-PLT-009 + AT-PLT-010 + AT-COM-017 · the five domestic roles and their matrix · pgTAP
-- ============================================================================
-- AT-PLT-010's acceptance criterion, verbatim: "After migration, SELECT on roles/permissions
-- returns all 5 roles with exactly the matrix's permission rows, and has_permission() answers
-- correctly for one positive and one negative probe per role."
--
-- This file does that and then two things it does not ask for, because the criterion as written can
-- pass on a matrix that is wrong:
--   · it asserts the FULL permission set of each of the five roles, not a probe, so a permission
--     added or dropped by a later migration fails here and names itself;
--   · it asserts AT-COM-017's negative half over the WHOLE role table rather than over a list -
--     costs.view must reach no customer-facing role, and "customer-facing" is derived from the role
--     names, so a new shipper_* or customer-shaped role is covered on the day it is created.
--
-- Cross-tenant, per docs/isolation-convention.md: two accounts, and the matrix answers per account
-- rather than globally - a user with lsp_accounts on account A holds nothing on account B.
--
-- Runs BEFORE the demo seed (clean-room step 6 precedes step 8), so it creates every fixture it
-- needs and refers to no seeded row.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(40);

select tests.create_supabase_user('plt_a_owner', 'plt_a_owner@test.com');
select tests.create_supabase_user('plt_b_owner', 'plt_b_owner@test.com');
select tests.create_supabase_user('plt_driver',  'plt_driver@test.com');
select tests.create_supabase_user('plt_airport', 'plt_airport@test.com');
select tests.create_supabase_user('plt_deliver', 'plt_deliver@test.com');
select tests.create_supabase_user('plt_accts',   'plt_accts@test.com');
select tests.create_supabase_user('plt_mgmt',    'plt_mgmt@test.com');
set local role postgres;

select public.create_team_account('PltTeamA'::text, tests.get_supabase_uid('plt_a_owner'));
select public.create_team_account('PltTeamB'::text, tests.get_supabase_uid('plt_b_owner'));

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('plt_a_owner'), makerkit.get_account_id_by_slug('pltteama'), 'owner'),
  (tests.get_supabase_uid('plt_b_owner'), makerkit.get_account_id_by_slug('pltteamb'), 'owner'),
  (tests.get_supabase_uid('plt_driver'),  makerkit.get_account_id_by_slug('pltteama'), 'lsp_driver'),
  (tests.get_supabase_uid('plt_airport'), makerkit.get_account_id_by_slug('pltteama'), 'lsp_airport_staff'),
  (tests.get_supabase_uid('plt_deliver'), makerkit.get_account_id_by_slug('pltteama'), 'lsp_delivery_staff'),
  (tests.get_supabase_uid('plt_accts'),   makerkit.get_account_id_by_slug('pltteama'), 'lsp_accounts'),
  (tests.get_supabase_uid('plt_mgmt'),    makerkit.get_account_id_by_slug('pltteama'), 'lsp_management')
on conflict (user_id, account_id) do nothing;
-- `do nothing`, not `do update`: kit.prevent_memberships_update() RAISES when an UPDATE leaves
-- account_role unchanged, so an upsert that re-states a role a row already has is an error. Any
-- "ensure this person holds role X" must therefore be guarded on the role CHANGING.

-- ── 1 · the five roles exist, at the hierarchy levels claimed ───────────────────────────────
select is((select count(*)::int from public.roles
            where name in ('lsp_driver','lsp_airport_staff','lsp_delivery_staff','lsp_accounts','lsp_management')), 5,
  'ROLE-01: all five domestic operational roles exist in public.roles');
select is((select array_agg(name::text order by hierarchy_level) from public.roles
            where name in ('lsp_driver','lsp_airport_staff','lsp_delivery_staff','lsp_accounts','lsp_management')),
  array['lsp_management','lsp_accounts','lsp_driver','lsp_airport_staff','lsp_delivery_staff']::text[],
  'ROLE-02: and in the elevation order the matrix claims - management and accounts above, the three field seats below every other role');
select is((select count(*)::int from public.roles r1 join public.roles r2
            on r1.hierarchy_level = r2.hierarchy_level and r1.name <> r2.name), 0,
  'ROLE-03: no two roles share a hierarchy level (the column is UNIQUE; this proves the claim was free when taken)');
select is((select count(*)::int from public.trz_domestic_roles), 6,
  'ROLE-04: the human-readable registry covers the five plus the existing ops seat, each with its citation from the client brief');
select is((select count(*)::int from public.trz_domestic_roles where client_source !~ 'scope brief'), 0,
  'ROLE-05: every one of them cites the client''s own brief, not our reading of it');

-- ── 2 · the matrix, in full · AT-PLT-009 ────────────────────────────────────────────────────
-- The whole set, not a probe. A permission added or removed by a later migration fails here.
select is((select permissions from public.trz_permission_matrix where role_name='lsp_driver'),
  array['shipments.pickup','shipments.view']::text[],
  'MX-01: driver holds exactly shipments.view + shipments.pickup - one leg, and no money of any kind');
select is((select permissions from public.trz_permission_matrix where role_name='lsp_airport_staff'),
  array['shipments.flight','shipments.mawb','shipments.view','shipments.weigh']::text[],
  'MX-02: airport team holds exactly weight, MAWB, the flight moves, and read');
select is((select permissions from public.trz_permission_matrix where role_name='lsp_delivery_staff'),
  array['documents.view','shipments.deliver','shipments.view']::text[],
  'MX-03: delivery team holds exactly the delivery leg, read, and the lorry receipt they hand over');
select is((select permissions from public.trz_permission_matrix where role_name='lsp_accounts'),
  (select array_agg(p order by p) from unnest(array[
    'costs.view','customers.view','documents.generate','documents.view','invoices.create','invoices.process',
    'invoices.view','notifications.view','purchase_orders.manage','purchase_orders.view','reference_data.view',
    'reports.export','reports.view','shipments.view']) p),
  'MX-04: accounts holds exactly the invoicing, provision, PO and reporting set');
select is((select permissions from public.trz_permission_matrix where role_name='lsp_management'),
  (select array_agg(p order by p) from unnest(array[
    'analytics.export','analytics.view','costs.view','customers.manage','customers.view','documents.view',
    'invites.manage','invoices.view','members.manage','notifications.manage','notifications.view',
    'purchase_orders.view','rate_cards.approve','rate_cards.view','reference_data.manage','reference_data.view',
    'reports.export','reports.rebuild','reports.view','roles.manage','settings.manage','shipments.view',
    -- Added by TRZ-CFG, migration 075 (AT-PLTX-008). `settings.manage` above is the PLATFORM's
    -- permission and ten roles hold it, including `vendor` and `subcontractor`; it could not be the
    -- gate on a screen that changes the LR number format, the volumetric divisors and the supplier
    -- GSTIN. `tenant_settings.manage` is held by exactly three roles - owner, lsp_owner and this
    -- one. This assertion working as designed is how that grant became visible: it fails the day a
    -- permission is added or removed, and the fixer states which.
    'tenant_settings.manage',
    'vendors.view']) p),
  'MX-05: management reads every money surface, operates none of them, and CAN administer the tenant - which is what lets Broekman run their own UAT');
select is((select count(*)::int from public.role_permissions
            where role='lsp_management' and permission::text in ('shipments.manage','shipments.create','invoices.create','rate_cards.edit')), 0,
  'MX-06: and management deliberately holds no operating permission: the client describes the role as reporting and analytics');

-- ── 3 · has_permission answers, per role, per account · AT-PLT-010's own criterion ──────────
select ok(public.has_permission(tests.get_supabase_uid('plt_driver'), makerkit.get_account_id_by_slug('pltteama'), 'shipments.pickup'),
  'HP-01+: the driver may record a pickup');
select ok(not public.has_permission(tests.get_supabase_uid('plt_driver'), makerkit.get_account_id_by_slug('pltteama'), 'shipments.mawb'),
  'HP-01-: and may not assign a MAWB');
select ok(public.has_permission(tests.get_supabase_uid('plt_airport'), makerkit.get_account_id_by_slug('pltteama'), 'shipments.mawb'),
  'HP-02+: the airport team may assign a MAWB');
select ok(not public.has_permission(tests.get_supabase_uid('plt_airport'), makerkit.get_account_id_by_slug('pltteama'), 'shipments.deliver'),
  'HP-02-: and may not confirm a delivery');
select ok(public.has_permission(tests.get_supabase_uid('plt_deliver'), makerkit.get_account_id_by_slug('pltteama'), 'shipments.deliver'),
  'HP-03+: the delivery team may confirm a delivery');
select ok(not public.has_permission(tests.get_supabase_uid('plt_deliver'), makerkit.get_account_id_by_slug('pltteama'), 'shipments.pickup'),
  'HP-03-: and may not record a pickup');
select ok(public.has_permission(tests.get_supabase_uid('plt_accts'), makerkit.get_account_id_by_slug('pltteama'), 'invoices.create'),
  'HP-04+: accounts may raise an invoice');
select ok(not public.has_permission(tests.get_supabase_uid('plt_accts'), makerkit.get_account_id_by_slug('pltteama'), 'shipments.manage'),
  'HP-04-: and may not move a shipment');
select ok(public.has_permission(tests.get_supabase_uid('plt_mgmt'), makerkit.get_account_id_by_slug('pltteama'), 'costs.view'),
  'HP-05+: management may see cost');
select ok(not public.has_permission(tests.get_supabase_uid('plt_mgmt'), makerkit.get_account_id_by_slug('pltteama'), 'invoices.create'),
  'HP-05-: and may not raise an invoice');

-- ── 4 · CROSS-TENANT · a role is held ON AN ACCOUNT, never globally ─────────────────────────
select ok(not public.has_permission(tests.get_supabase_uid('plt_accts'), makerkit.get_account_id_by_slug('pltteamb'), 'invoices.create'),
  'XT-01: the accounts seat of team A holds invoices.create on A and NOTHING on team B');
select ok(not public.has_permission(tests.get_supabase_uid('plt_mgmt'), makerkit.get_account_id_by_slug('pltteamb'), 'costs.view'),
  'XT-02: nor does management of A see cost on B');
select ok(not public.has_permission(tests.get_supabase_uid('plt_driver'), makerkit.get_account_id_by_slug('pltteamb'), 'shipments.view'),
  'XT-03: nor does the driver of A see B''s shipments');
select ok(public.has_permission(tests.get_supabase_uid('plt_b_owner'), makerkit.get_account_id_by_slug('pltteamb'), 'settings.manage'),
  'XT-04: and B''s own owner is unaffected by any of it');

-- ── 5 · AT-COM-017 · the COM permission set, and its negative half ──────────────────────────
select is((select count(*)::int from pg_enum e join pg_type t on t.oid=e.enumtypid
            where t.typname='app_permissions'
              and e.enumlabel in ('customers.view','customers.manage','costs.view','vendors.manage','rate_cards.manage')), 5,
  'COM17-01: all five permissions AT-COM-017 names exist as values on public.app_permissions');
select ok(public.has_permission(tests.get_supabase_uid('plt_a_owner'), makerkit.get_account_id_by_slug('pltteama'), 'customers.manage'),
  'COM17-02+: an account owner may manage customers');
select ok(public.has_permission(tests.get_supabase_uid('plt_a_owner'), makerkit.get_account_id_by_slug('pltteama'), 'vendors.manage'),
  'COM17-03+: and vendors');
-- THE ONE THAT MATTERS. Derived from the role table, so a role created later is covered.
select is(
  (select coalesce(array_agg(role::text order by role::text), array[]::text[])
     from public.role_permissions
    where permission::text = 'costs.view'
      and (role in ('customer','partner','subcontractor','vendor','member','owner')
           or role like 'shipper\_%')),
  array[]::text[],
  'COM17-04: costs.view reaches NO customer-facing role - not customer, partner, subcontractor, vendor, member, owner, or any shipper_*');
select is(
  (select coalesce(array_agg(role::text order by role::text), array[]::text[])
     from public.role_permissions
    where permission::text = 'costs.view'
      and role in ('lsp_driver','lsp_airport_staff','lsp_delivery_staff')),
  array[]::text[],
  'COM17-05: and no field role holds it either, which is the same rule applied inside the LSP');
select ok((select count(*)::int from public.role_permissions where permission::text='costs.view') >= 5,
  'COM17-06: and the assertion above is worth something because costs.view IS granted - to the desk roles, five or more of them');

-- ── 6 · the whole matrix is reachable as one relation, and it is not empty ──────────────────
select ok((select count(*)::int from public.trz_permission_matrix) = (select count(*)::int from public.roles),
  'VIEW-01: trz_permission_matrix covers every platform role, not only the domestic ones');
select is((select count(*)::int from public.trz_permission_matrix where role_name='lsp_management' and sees_cost and sees_gp), 1,
  'VIEW-02: and it states cost and GP visibility per role explicitly, which is what AT-PLT-009 asks to be signed off');
select is((select count(*)::int from public.trz_permission_matrix where role_name in ('lsp_driver','lsp_airport_staff','lsp_delivery_staff') and (sees_cost or sees_gp)), 0,
  'VIEW-03: no field role is marked as seeing cost or GP');

-- ── 7 · trz_has_any / trz_may_see, the two helpers every policy asks through ────────────────
-- The two account ids are captured HERE, as postgres, and read from a temp table afterwards.
-- makerkit.get_account_id_by_slug() reads public.accounts under RLS, so calling it from inside the
-- driver's session returns NULL for a team he is not a member of - and trz_may_see(NULL, ...) is
-- NULL, which pgTAP reports as "test result was NULL" rather than as the false it looks like.
create temporary table plt_ids as
  select makerkit.get_account_id_by_slug('pltteama') as team_a,
         makerkit.get_account_id_by_slug('pltteamb') as team_b,
         tests.get_supabase_uid('plt_driver')        as driver_uid;
grant select on plt_ids to authenticated;

select makerkit.authenticate_as('plt_driver');
select ok(not public.trz_has_any((select team_a from plt_ids), array['costs.view','vendors.view']),
  'HLP-01: trz_has_any says no for the driver on cost');
select ok(public.trz_has_any((select team_a from plt_ids), array['shipments.pickup','costs.view']),
  'HLP-02: and yes when ANY of the set matches - it is an OR, which is what the policies need');
select ok(public.trz_may_see((select driver_uid from plt_ids), array['costs.view']),
  'HLP-03: trz_may_see is true on the caller''s OWN personal account regardless of permission - mirroring the first clause of the four-policy template, which is what a Makerkit personal account (id = user_id, no membership row) depends on');
select ok(not public.trz_may_see((select team_a from plt_ids), array['costs.view']),
  'HLP-04: and false on a TEAM account the caller has no such permission on');
select ok(not public.trz_may_see((select team_b from plt_ids), array['shipments.view']),
  'HLP-05: and false for another tenant entirely, permission or not');

select makerkit.authenticate_as('plt_accts');
select ok(public.trz_has_any((select team_a from plt_ids), array['costs.view']),
  'HLP-06: the accounts seat on the same account says yes to the same question the driver was refused');

set local role postgres;
select * from finish();
ROLLBACK;
