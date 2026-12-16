-- 061 · TRZ-PLT · AT-PLT-009 (the matrix) + AT-PLT-010 (the migration that seeds it) + AT-COM-017.
--
-- THE GAP THIS CLOSES. Until this migration, every persona in this system was a row in
-- public.field_personas — a table migration 010 labels "DEMO ONLY", slated for replacement by
-- Supabase Auth (T-1602). The five domestic operational roles the client's brief §21 names
-- (driver, airport team, delivery team, accounts, management) existed nowhere in
-- public.roles, so public.has_permission() could not answer a single question about them and every
-- lane that needed role-scoping had to draw a coarse line against a demo enum instead.
--
-- Measured before this ran, on trizel_cleanroom_095557: the driver `ravi` held the platform role
-- `member`, which carries vendors.view and rate_cards.view, and his authenticated session could
-- SELECT 4 vendor_rates, 122 lr_cost_lines and 8 customer_invoices. Nothing leaked only because no
-- ROUTE served him those rows. That is a coincidence of routing, not an authorisation model.
--
-- WHAT THIS IS NOT. It is not a parallel permission system. `public.roles`,
-- `public.role_permissions` and `public.has_permission(user, account, permission)` are the
-- platform's own, they already carry invoices.create and shipments.manage, and this file adds rows
-- to them. There is no new resolver, no new join, no second answer to "may this user do that".

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE FIVE ROLES
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- public.roles has UNIQUE(hierarchy_level), so a level is a claim like an LR number is.
-- Taken at the time of writing: 1 owner · 2 member · 4-7 invoice_* · 8 partner · 9 subcontractor
-- · 10 vendor · 11-15 lsp_* · 19-23 shipper_* · 24 customer.  Free: 3 · 16 · 17 · 18 · 25+.
--
-- Lower is more elevated (public.has_more_elevated_role compares these when one member changes
-- another's role). So:
--   16 lsp_management      · the most elevated LSP seat below the account manager band
--   17 lsp_accounts        · beside it, not under it: they answer to different questions
--   18                       LEFT FREE deliberately, for the ops/supervisor seat if the existing
--                            lsp_operations_manager (13) is ever split
--   25 lsp_driver · 26 lsp_airport_staff · 27 lsp_delivery_staff
--                          · the least elevated roles in the system, below every desk and every
--                            customer role, because a field handset must never be able to change
--                            anybody's membership.
insert into public.roles (name, hierarchy_level) values
  ('lsp_management',     16),
  ('lsp_accounts',       17),
  ('lsp_driver',         25),
  ('lsp_airport_staff',  26),
  ('lsp_delivery_staff', 27)
on conflict (name) do nothing;

-- A registry of what each role IS, in the client's own words, so the matrix can be read by someone
-- who has never opened this file. `persona` is the field_personas value this role projects to
-- (migration 062 makes that binding enforceable); null means the role has no field-app persona.
create table if not exists public.trz_domestic_roles (
  role_name     text primary key references public.roles(name) on delete cascade,
  display_name  text not null,
  client_source text not null,            -- where in the client's own brief this role comes from
  surface       text not null check (surface in ('mobile','desktop','both')),
  persona       public.field_persona,     -- the demo-API persona this role projects to
  sees_cost     boolean not null,         -- AT-PLT-009 asks for cost/GP visibility to be explicit
  sees_gp       boolean not null,
  sort_order    int not null
);
comment on table public.trz_domestic_roles is
  'AT-PLT-009 · the domestic operational roles, what the client called them, which surface they use, and whether the matrix grants them cost and GP visibility. The PERMISSIONS live in public.role_permissions like every other role''s; this table is the human-readable half.';

insert into public.trz_domestic_roles (role_name, display_name, client_source, surface, persona, sees_cost, sees_gp, sort_order) values
  ('lsp_management',         'Broekman Management',   'scope brief §21 · "Management reports, GP views, customer and route analytics"', 'desktop', null,      true,  true,  1),
  ('lsp_accounts',           'Broekman Accounts',     'scope brief §21 · "Invoicing, provision tracking, PO management, financial reports"', 'desktop', 'finance', true,  false, 2),
  ('lsp_operations_manager', 'Broekman Ops Team',     'scope brief §21 · "Shipment creation, LR management, pre-alert, notifications, reports"', 'both',    'operations', true, true, 3),
  ('lsp_driver',             'Driver',                'scope brief §21 + §17.2 · "LR pickup completion, weight and reference entry"', 'mobile',  'driver',   false, false, 4),
  ('lsp_airport_staff',      'Airport Team',          'scope brief §21 + §17.4 · "Actual weight, MAWB entry, truck arrival"', 'mobile',  'airport',  false, false, 5),
  ('lsp_delivery_staff',     'Delivery Team',         'scope brief §21 + §17.3 · "Delivery confirmation, POD capture"', 'mobile',  'delivery', false, false, 6)
on conflict (role_name) do nothing;

alter table public.trz_domestic_roles enable row level security;
-- Global reference, like public.roles itself: readable by any authenticated user, writable by none.
-- (public.roles carries no policy at all and grants only SELECT; this matches that shape but states
-- it as a policy so the isolation audit sees a rule rather than an absence.)
drop policy if exists "trz_domestic_roles_select_policy" on public.trz_domestic_roles;
create policy "trz_domestic_roles_select_policy" on public.trz_domestic_roles for select to authenticated using (true);
grant select on table public.trz_domestic_roles to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · THE MATRIX  (AT-PLT-009, seeded per AT-PLT-010)
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Read this as: role × permission. Every permission named here is a value on
-- public.app_permissions and is answered by public.has_permission().
--
-- THE FIVE FIELD LEG PERMISSIONS map to the command catalogue like this (registered as data in
-- migration 063, so this comment cannot drift silently):
--   shipments.pickup   ConfirmPickup · UpdateCustomerRefs · DepartForAirport
--   shipments.weigh    ConfirmAirportArrival · ConfirmAirlineWeight
--   shipments.mawb     AssignMAWB
--   shipments.flight   DepartAirport · ArriveDestination
--   shipments.deliver  DispatchForDelivery · ConfirmDelivery · CapturePOD · MarkPODReceived
--
-- WHAT MANAGEMENT DELIBERATELY DOES NOT GET: shipments.manage, invoices.create, rate_cards.edit.
-- The client's own description of the role is reporting and analytics, not operating. Management
-- CAN administer the tenant (roles/members/invites/settings/reference data/notifications), because
-- otherwise Broekman cannot run their own UAT — that is the point of this lane. Reversible: delete
-- the four rows, or add shipments.manage, and nothing else in the build changes.
insert into public.role_permissions (role, permission) values
  -- ── DRIVER · one leg, and the shipments he can see. No money of any kind. ──────────────────
  ('lsp_driver',            'shipments.view'),
  ('lsp_driver',            'shipments.pickup'),

  -- ── AIRPORT TEAM · weight, MAWB, and the flight moves they witness. ────────────────────────
  ('lsp_airport_staff',     'shipments.view'),
  ('lsp_airport_staff',     'shipments.weigh'),
  ('lsp_airport_staff',     'shipments.mawb'),
  ('lsp_airport_staff',     'shipments.flight'),

  -- ── DELIVERY TEAM · the last leg and the POD. ─────────────────────────────────────────────
  ('lsp_delivery_staff',    'shipments.view'),
  ('lsp_delivery_staff',    'shipments.deliver'),
  ('lsp_delivery_staff',    'documents.view'),        -- they hand over the lorry receipt at the door

  -- ── ACCOUNTS · invoicing, provision, PO, financial reports. Cost yes, GP no: docs/01 line 208
  --    reads "management sees aggregate, ops sees per-job, finance sees per-period", so the
  --    per-LR GP surface is not theirs. Reversible by adding analytics.view.
  ('lsp_accounts',          'shipments.view'),
  ('lsp_accounts',          'customers.view'),
  ('lsp_accounts',          'invoices.view'),
  ('lsp_accounts',          'invoices.create'),
  ('lsp_accounts',          'invoices.process'),
  ('lsp_accounts',          'purchase_orders.view'),
  ('lsp_accounts',          'purchase_orders.manage'),
  ('lsp_accounts',          'costs.view'),
  ('lsp_accounts',          'documents.view'),
  ('lsp_accounts',          'documents.generate'),
  ('lsp_accounts',          'notifications.view'),
  ('lsp_accounts',          'reports.view'),
  ('lsp_accounts',          'reports.export'),
  ('lsp_accounts',          'reference_data.view'),

  -- ── MANAGEMENT · reads everything about money, operates nothing, administers the tenant. ───
  ('lsp_management',        'shipments.view'),
  ('lsp_management',        'customers.view'),
  ('lsp_management',        'customers.manage'),
  ('lsp_management',        'invoices.view'),
  ('lsp_management',        'purchase_orders.view'),
  ('lsp_management',        'costs.view'),
  ('lsp_management',        'vendors.view'),
  ('lsp_management',        'rate_cards.view'),
  ('lsp_management',        'rate_cards.approve'),
  ('lsp_management',        'documents.view'),
  ('lsp_management',        'reports.view'),
  ('lsp_management',        'reports.export'),
  ('lsp_management',        'reports.rebuild'),
  ('lsp_management',        'analytics.view'),
  ('lsp_management',        'analytics.export'),
  ('lsp_management',        'reference_data.view'),
  ('lsp_management',        'reference_data.manage'),
  ('lsp_management',        'notifications.view'),
  ('lsp_management',        'notifications.manage'),
  ('lsp_management',        'roles.manage'),
  ('lsp_management',        'members.manage'),
  ('lsp_management',        'invites.manage'),
  ('lsp_management',        'settings.manage'),

  -- ── THE EXISTING LSP SEATS · the new permissions they must hold for the build they already run.
  -- Additive only: not one existing row is deleted, so no behaviour that passed today changes.
  -- The ops desk (lsp_operations_manager) already holds shipments.manage / rate_cards.edit /
  -- purchase_orders.manage; what it lacked was every permission invented after it.
  ('lsp_operations_manager','shipments.pickup'),
  ('lsp_operations_manager','shipments.weigh'),
  ('lsp_operations_manager','shipments.mawb'),
  ('lsp_operations_manager','shipments.flight'),
  ('lsp_operations_manager','shipments.deliver'),
  ('lsp_operations_manager','customers.view'),
  ('lsp_operations_manager','costs.view'),
  ('lsp_operations_manager','vendors.view'),
  -- NOT invoices.view. It was granted here in the first draft and TRZ-DOC's suite caught it: two
  -- assertions named "needs a finance permission, not merely sight of the shipment" and "is refused
  -- to an operations seat that holds no finance permission" both went green, because
  -- invoiceService.VIEW_PERMISSIONS is exactly {invoices.view, invoices.create, invoices.admin} and
  -- generating a tax invoice runs through it. The client's own §21 description of the ops role is
  -- shipment creation, LR management, pre-alert, notifications and reports - not invoicing. Ops
  -- still READS invoice rows through migration 064's money policy (analytics.view / reports.view),
  -- which the Invoice Submission and Outstanding reports need; that is a different question from
  -- whether they may drive the invoice service.
  ('lsp_operations_manager','documents.view'),
  ('lsp_operations_manager','documents.generate'),
  ('lsp_operations_manager','notifications.view'),
  ('lsp_operations_manager','notifications.manage'),
  ('lsp_operations_manager','notifications.dispatch'),
  ('lsp_operations_manager','reference_data.view'),
  ('lsp_operations_manager','reports.view'),
  ('lsp_operations_manager','reports.rebuild'),

  -- the account manager is the supervisor seat: everything the ops desk has, plus the commercial
  -- and administrative half (it already holds roles.manage, members.manage, partners.manage,
  -- rate_cards.approve and invoices.create).
  ('lsp_account_manager',   'shipments.pickup'),
  ('lsp_account_manager',   'shipments.weigh'),
  ('lsp_account_manager',   'shipments.mawb'),
  ('lsp_account_manager',   'shipments.flight'),
  ('lsp_account_manager',   'shipments.deliver'),
  ('lsp_account_manager',   'customers.view'),
  ('lsp_account_manager',   'customers.manage'),
  ('lsp_account_manager',   'costs.view'),
  ('lsp_account_manager',   'vendors.view'),
  ('lsp_account_manager',   'vendors.manage'),
  ('lsp_account_manager',   'rate_cards.manage'),
  ('lsp_account_manager',   'documents.view'),
  ('lsp_account_manager',   'documents.generate'),
  ('lsp_account_manager',   'notifications.view'),
  ('lsp_account_manager',   'notifications.manage'),
  ('lsp_account_manager',   'notifications.dispatch'),
  ('lsp_account_manager',   'reference_data.view'),
  ('lsp_account_manager',   'reference_data.manage'),
  ('lsp_account_manager',   'reports.view'),
  ('lsp_account_manager',   'reports.export'),
  ('lsp_account_manager',   'reports.rebuild'),

  -- the billing seat (the demo's `meena`) is the accounts role's platform ancestor; it keeps its
  -- own rows and gains the ones the invoice chain and the documents need.
  ('lsp_billing_specialist','customers.view'),
  ('lsp_billing_specialist','costs.view'),
  ('lsp_billing_specialist','documents.view'),
  ('lsp_billing_specialist','documents.generate'),
  ('lsp_billing_specialist','notifications.view'),
  ('lsp_billing_specialist','reference_data.view'),
  ('lsp_billing_specialist','reports.view'),
  ('lsp_billing_specialist','reports.export'),

  -- the legacy lsp_owner keeps parity with the account manager (it is kept "for compatibility" by
  -- the platform's own 20250708230000 migration and would otherwise silently become weaker).
  ('lsp_owner',             'shipments.pickup'),
  ('lsp_owner',             'shipments.weigh'),
  ('lsp_owner',             'shipments.mawb'),
  ('lsp_owner',             'shipments.flight'),
  ('lsp_owner',             'shipments.deliver'),
  ('lsp_owner',             'customers.view'),
  ('lsp_owner',             'customers.manage'),
  ('lsp_owner',             'costs.view'),
  ('lsp_owner',             'vendors.view'),
  ('lsp_owner',             'vendors.manage'),
  ('lsp_owner',             'documents.view'),
  ('lsp_owner',             'documents.generate'),
  ('lsp_owner',             'notifications.view'),
  ('lsp_owner',             'notifications.manage'),
  ('lsp_owner',             'notifications.dispatch'),
  ('lsp_owner',             'reference_data.view'),
  ('lsp_owner',             'reference_data.manage'),
  ('lsp_owner',             'reports.view'),
  ('lsp_owner',             'reports.export'),
  ('lsp_owner',             'reports.rebuild'),

  -- lsp_viewer stays read-only and stays out of the money: reports it may read, costs it may not.
  ('lsp_viewer',            'reports.view'),
  ('lsp_viewer',            'reference_data.view'),
  ('lsp_viewer',            'documents.view'),

  -- ── `owner` · the platform's account-owner role. Every permission invented after a role exists
  -- is a permission that role silently LOSES, and `owner` is the one seat that must never be
  -- unable to configure its own account. Found by running migrations/tests/svc_notifications.test.sql:
  -- five assertions failed because the OWNER of a fresh team account could no longer write a
  -- customer contact, the account having no notifications.manage. costs.view is deliberately NOT
  -- here: `owner` is what the portal's customer accounts hold on their own accounts (ADR-013), and
  -- AT-COM-017 requires costs.view to reach no customer-facing role.
  ('owner',                 'customers.view'),
  ('owner',                 'customers.manage'),
  ('owner',                 'documents.view'),
  ('owner',                 'documents.generate'),
  ('owner',                 'notifications.view'),
  ('owner',                 'notifications.manage'),
  ('owner',                 'notifications.dispatch'),
  ('owner',                 'reference_data.view'),
  ('owner',                 'reference_data.manage'),
  ('owner',                 'reports.rebuild'),
  ('owner',                 'shipments.pickup'),
  ('owner',                 'shipments.weigh'),
  ('owner',                 'shipments.mawb'),
  ('owner',                 'shipments.flight'),
  ('owner',                 'shipments.deliver')
on conflict (role, permission) do nothing;

-- AT-COM-017's negative half, asserted where it is decided rather than only in a test: costs.view
-- must reach no customer-facing role. If a later migration grants it to one, this raises at APPLY
-- time. (`customer`, `partner`, `subcontractor`, `vendor` and every `shipper_*` role are the roles
-- a party outside the LSP can hold; the three field roles are inside the LSP but must not see money
-- either, so they are checked here too.)
do $$
declare leaked text;
begin
  select string_agg(role, ', ' order by role) into leaked
    from public.role_permissions
   where permission::text = 'costs.view'
     and (role in ('customer','partner','subcontractor','vendor','member','owner',
                   'lsp_driver','lsp_airport_staff','lsp_delivery_staff')
          or role like 'shipper\_%');
  if leaked is not null then
    raise exception 'AT-COM-017: costs.view granted to a role that must never hold it: %', leaked;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · THE HELPER EVERY POLICY AND ROUTE ASKS THROUGH
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- public.has_permission takes ONE permission. Most real questions are "any of these", and asking it
-- as `has_permission(...) or has_permission(...) or ...` inside an RLS policy re-evaluates per row.
-- This is the set form, STABLE so the planner hoists it to an InitPlan, and SECURITY DEFINER so it
-- does not recurse into accounts_memberships' own policies.
create or replace function public.trz_has_any(p_account uuid, p_permissions text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.accounts_memberships m
      join public.role_permissions rp on rp.role = m.account_role
     where m.user_id = (select auth.uid())
       and m.account_id = p_account
       and rp.permission::text = any (p_permissions));
$$;
comment on function public.trz_has_any(uuid, text[]) is
  'AT-PLT-014 · "does the caller hold ANY of these permissions on this account". Same join public.has_permission uses; set form, STABLE, SECURITY DEFINER so an RLS policy evaluates it once per query rather than once per row.';
revoke all on function public.trz_has_any(uuid, text[]) from public;
grant execute on function public.trz_has_any(uuid, text[]) to authenticated, service_role;

-- The matrix as one relation, for the admin screen and for anyone asking "who can do what".
create or replace view public.trz_permission_matrix
with (security_invoker = true) as
  select r.name                as role_name,
         r.hierarchy_level,
         d.display_name,
         d.surface,
         d.persona,
         d.sees_cost,
         d.sees_gp,
         d.sort_order,
         coalesce(array_agg(rp.permission::text order by rp.permission::text)
                    filter (where rp.permission is not null), array[]::text[]) as permissions
    from public.roles r
    left join public.trz_domestic_roles d on d.role_name = r.name
    left join public.role_permissions rp  on rp.role = r.name
   group by r.name, r.hierarchy_level, d.display_name, d.surface, d.persona, d.sees_cost, d.sees_gp, d.sort_order;
comment on view public.trz_permission_matrix is
  'AT-PLT-009 · the signed-off matrix as it actually exists in public.role_permissions, not as a document describing it. security_invoker so it reads under the caller''s own grants.';
grant select on public.trz_permission_matrix to authenticated, service_role;

-- The RLS form of the same question. The four-policy template every SVaaN table carries is
--     using (account_id = (select auth.uid()) or public.has_role_on_account(account_id))
-- and that first clause is not decoration: a Makerkit PERSONAL account has id = user_id and no row
-- in accounts_memberships at all, so `has_permission` can never answer for one. Several existing
-- pgTAP suites (fin_drawdown, fin_isolation, spend_auth_isolation) use a personal account as the
-- tenant, and a restrictive policy asking only trz_has_any() locks their own owner out of their own
-- rows. Found by running them: 4 suites, 17 assertions.
-- So every policy in migration 064 asks THIS, which mirrors the template exactly.
create or replace function public.trz_may_see(p_account uuid, p_permissions text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_account = (select auth.uid())
      or public.trz_has_any(p_account, p_permissions);
$$;
comment on function public.trz_may_see(uuid, text[]) is
  'AT-PLT-014 · the RLS form of trz_has_any: true for a caller acting on their OWN personal account (which has no membership row and therefore no role), otherwise the permission question. Mirrors the first clause of the four-policy isolation template.';
revoke all on function public.trz_may_see(uuid, text[]) from public;
grant execute on function public.trz_may_see(uuid, text[]) to authenticated, service_role;
