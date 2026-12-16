-- ============================================================================================
-- domestic web permissions: every permission the web checks is held by someone who can be seated,
-- and no outside party holds the right to administer membership
-- ============================================================================================
-- apps/web/lib/permissions.ts names the permissions the product checks in code (PERMISSIONS). A
-- permission nobody inside the account can hold is a screen that refuses everyone, and it fails as
-- a "permissions problem", not as a defect. A membership-administration permission held by a party
-- outside the account is the opposite failure. Both are properties of seeded rows: has_permission
-- answers from public.role_permissions for the platform roles and from public.account_role_permissions
-- for an account's own custom roles, so any later INSERT into either can change them without touching
-- a line of code, which is why they are asserted here rather than trusted.
--
-- THE LIST BELOW IS A MIRROR of PERMISSIONS, and apps/web/lib/__tests__/web-permission-census-matches.test.ts
-- fails if the two disagree in either direction. Keep the values between the two marker lines.
--
-- WHAT "INSIDE THE ACCOUNT'S FAMILY" MEANS HERE. The repository already decides who is outside an
-- account: public.trz_outside_party_grant_refused (dom135, over public.trz_outside_party_role,
-- dom080) says whether a role may be granted on a given account. This file never restates that set.
-- It asks the helper about two real fixture accounts, one operator (lsp) and one shipper, so the
-- answer is the one the invitation and role-change paths give.
--
--  1. Every listed name is a member of public.app_permissions, so the list cannot rot into
--     strings the database has never heard of.
--  2. Every listed permission is held by at least one role that may be seated on an operator
--     account, not counting the owner-level seats: `owner`, which is seeded with every permission,
--     and `lsp_owner`, the platform's legacy owner seat that dom061 keeps at parity with the account
--     manager. Counting either would make this claim true of almost any matrix. The permissions
--     reserved to owner-level seats on purpose are named in census_owner_reserved below, each
--     with its reason, and must be held by an owner-level seat; a new owner-only permission fails
--     here until someone names it.
--  3. No role that is an outside party on EVERY kind of account (refused on the shipper account as
--     well as the operator one) holds invites.manage, members.manage or roles.manage, with a check
--     that this set is not empty, so the zero cannot be vacuous.
--  4. No custom role row in public.account_role_permissions whose role name the helper refuses on
--     that row's own account carries invites.manage, members.manage or roles.manage. A planted row
--     in the same transaction proves the query finds one, because a clean room usually has no
--     custom roles and a zero over no rows proves nothing on its own.
--  5. A diag line per permission lists the roles holding it, marking the outside parties and the
--     roles an operator account refuses, so a reviewer can read the matrix the claims are about.
--
-- NOT PROVEN BY THIS FILE. It reads the role matrix and the custom role rows present when it runs,
-- not production, and it does not exercise the route or action that checks each permission.
-- Custom roles and their permissions are created at run time by the holders of an account's
-- roles.manage; whatever they create later is outside what a census of seeded data can prove.
-- Security state is never read off a clean room.
-- ============================================================================================

begin;
select plan(9);

create temp table census_web_permissions (permission text primary key) on commit drop;
insert into census_web_permissions (permission) values
-- census:permissions:begin
  ('invites.manage'),
  ('members.manage'),
  ('roles.manage'),
  ('settings.manage'),
  ('billing.manage'),
  ('invoices.view'),
  ('invoices.process'),
  ('invoices.approve'),
  ('invoices.admin'),
  ('rate_cards.view'),
  ('rate_cards.manage'),
  ('rate_cards.approve'),
  ('vendors.view'),
  ('vendors.manage'),
  ('partners.manage'),
  ('shipments.view'),
  ('shipments.manage'),
  ('shipments.admin'),
  ('purchase_orders.view'),
  ('purchase_orders.manage')
-- census:permissions:end
;

-- The owner-level seats claim 2 does not count, and the permissions reserved to them on purpose.
create temp table census_owner_level (role text primary key) on commit drop;
insert into census_owner_level (role) values ('owner'), ('lsp_owner');
create temp table census_owner_reserved (permission text primary key, reason text not null) on commit drop;
insert into census_owner_reserved (permission, reason) values
  ('shipments.admin', 'removing a container is owner or admin only, mirroring its delete policy');

-- Two accounts, rolled back: the helper's answer depends on the account's kind.
select tests.create_supabase_user('wpc_owner', 'wpc_owner@test.com');
set local role postgres;
select public.create_team_account('WpcLsp'::text, tests.get_supabase_uid('wpc_owner'));
select public.create_team_account('WpcShp'::text, tests.get_supabase_uid('wpc_owner'));
update public.accounts set account_type = 'lsp'     where slug = 'wpclsp';
update public.accounts set account_type = 'shipper' where slug = 'wpcshp';

create temp table census_family on commit drop as
select r.name as role,
       not public.trz_outside_party_grant_refused(makerkit.get_account_id_by_slug('wpclsp'), r.name) as on_operator,
       not public.trz_outside_party_grant_refused(makerkit.get_account_id_by_slug('wpcshp'), r.name) as on_shipper
from public.roles r;

-- ── 1 · the list names real permissions ──────────────────────────────────────────────────────
select is(
  (select coalesce(array_agg(c.permission order by c.permission), '{}')
     from census_web_permissions c
    where c.permission not in (select unnest(enum_range(null::public.app_permissions))::text)),
  '{}'::text[],
  'every permission the web checks is a member of public.app_permissions'
);

-- ── 2 · every web permission is held inside an operator account's family ─────────────────────
select is(
  (select coalesce(array_agg(c.permission order by c.permission), '{}')
     from census_web_permissions c
    where c.permission not in (select permission from census_owner_reserved)
      and not exists (
      select 1 from public.role_permissions rp
        join census_family f on f.role = rp.role
       where rp.permission::text = c.permission
         and f.on_operator
         and rp.role not in (select role from census_owner_level))),
  '{}'::text[],
  'every permission the web checks, save the named owner-reserved ones, is held by a role an operator account may seat below owner level'
);

select is(
  (select coalesce(array_agg(o.permission order by o.permission), '{}')
     from census_owner_reserved o
    where o.permission not in (select permission from census_web_permissions)
       or not exists (
      select 1 from public.role_permissions rp
       where rp.permission::text = o.permission
         and rp.role in (select role from census_owner_level))),
  '{}'::text[],
  'each owner-reserved permission is one the web checks, and an owner-level seat holds it'
);

-- ── 3 · outside parties do not administer membership ─────────────────────────────────────────
-- the control first: the helper does refuse some roles on both kinds of account, and the roles it
-- refuses on a shipper account are a subset of those it refuses on an operator account
select ok(
  (select count(*) from census_family where not on_operator and not on_shipper) >= 1,
  'some roles are outside parties on every kind of account, so the next assertion is not vacuous'
);
select is(
  (select count(*)::int from census_family where on_operator and not on_shipper),
  0,
  'no role is seatable on an operator account yet refused on a shipper account'
);

select is(
  (select coalesce(array_agg(rp.role || ' holds ' || rp.permission::text order by rp.role, rp.permission::text), '{}')
     from public.role_permissions rp
     join census_family f on f.role = rp.role
    where not f.on_operator and not f.on_shipper
      and rp.permission::text in ('invites.manage', 'members.manage', 'roles.manage')),
  '{}'::text[],
  'no role that is an outside party on every kind of account holds invites.manage, members.manage or roles.manage'
);

-- the same claim with a role named, so a change to the helper that empties the set above cannot
-- pass it silently: customer is the outside party ADR-013 is about
select is(
  (select count(*)::int from public.role_permissions
    where role = 'customer'
      and permission::text in ('invites.manage', 'members.manage', 'roles.manage')),
  0,
  'customer holds none of invites.manage, members.manage, roles.manage'
);

-- ── 4 · custom roles do not hand outside parties membership administration ───────────────────
-- has_permission also answers from an account's custom roles. A row counts when the helper refuses
-- its role name on that row's own account.
create temp view census_custom_admin as
select arp.account_id, arp.role_name, arp.permission::text as permission
  from public.account_role_permissions arp
 where public.trz_outside_party_grant_refused(arp.account_id, arp.role_name)
   and arp.permission::text in ('invites.manage', 'members.manage', 'roles.manage');

select diag(format('custom role permission rows on this database: %s', count(*)))
  from public.account_role_permissions;

select is(
  (select coalesce(array_agg(role_name || ' holds ' || permission order by role_name, permission), '{}')
     from census_custom_admin),
  '{}'::text[],
  'no custom role named for an outside party on its account carries invites.manage, members.manage or roles.manage'
);

-- the control: a planted custom role with an outside-party name is found by the same query
insert into public.account_custom_roles (account_id, role_name, display_name)
values (makerkit.get_account_id_by_slug('wpclsp'), 'customer', 'Census control');
insert into public.account_role_permissions (account_id, role_name, permission)
values (makerkit.get_account_id_by_slug('wpclsp'), 'customer', 'invites.manage');
select is(
  (select array_agg(role_name || ' holds ' || permission) from census_custom_admin),
  array['customer holds invites.manage'],
  'and the same query finds a planted one, so the zero above is not the query seeing nothing'
);

-- ── 5 · the matrix, for the reader ───────────────────────────────────────────────────────────
select diag(format('%s: %s', c.permission,
  coalesce((select string_agg(rp.role || case when not f.on_operator and not f.on_shipper then ' (outside party)'
                                               when not f.on_operator then ' (refused on an operator account)'
                                               else '' end,
                              ', ' order by rp.role)
              from public.role_permissions rp
              join census_family f on f.role = rp.role
             where rp.permission::text = c.permission), 'NO ROLE')))
from census_web_permissions c
order by c.permission;

select * from finish();
rollback;
