BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(29);

-- ============================================================
-- TRZ-559: public.shipper_lsp_connections reads as the signed-in
-- user, like every other view in public (docs/database/01-data-model.md,
-- "Views must use security_invoker=true").
--
-- 20261127170000_shipper_lsp_connections_reads_as_caller.sql sets
-- security_invoker on the view. A view that is not security_invoker is
-- checked against the policies underneath it as its owner, so the
-- policies never see the signed-in user.
--
-- Two kinds of assertion, because each catches what the other cannot:
--   PART 1 reads the catalogue. It fails the moment any later
--          migration drops and re-creates the view without the setting,
--          whatever the data looks like.
--   PART 2 reads the view as members of several tenants. It proves the
--          rule itself: a member of a tenant reads that tenant's
--          connections through the view, and a member of another tenant
--          reads none of them. It then reads the two functions the Vendors
--          list and the dashboard counts use, as staff and as outside seats.
--
-- This has to be a database test: the rule is enforced by the planner
-- against the session role, and a mocked client returns whatever it is
-- told to.
--
-- Fixture notes
--   * Tenants: shipper A and its vendor LSP 1; shipper B and its vendor
--     LSP 2; shipper C has no connection at all. A user who is a member
--     of shipper A and holds the customer role on LSP 3 gives A a
--     customer-type connection (the second branch of the view).
--   * Outside seats: a second user holds the customer role on LSP 1 and a
--     third holds the vendor role on shipper A. Two staff seats with other
--     roles than owner (shipper_account_manager on A, lsp_viewer on LSP 1)
--     show the functions still answer staff.
--   * The customer-type connection is backed by a portal grant
--     (trz_portal_grants) when that table exists, so the fixture holds with
--     a definition of the view that asks for the grant and with one that
--     does not.
--   * Every row is created inside this transaction and rolled back.
--   * The environment dependency is the one vendor-invitations-rls.test.sql
--     states: the behavioural reads need the table grants the clean-room
--     grant bridge, or a Supabase stack, provides.
-- ============================================================

-- ============================================================
-- PART 1: STRUCTURAL
-- ============================================================

select ok(
  exists (select 1
            from pg_class c
            join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public'
             and c.relname = 'shipper_lsp_connections'
             and c.relkind = 'v'),
  'SLC-01: public.shipper_lsp_connections exists and is a view'
);

select ok(
  coalesce(
    (select 'security_invoker=true' = any (c.reloptions)
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = 'shipper_lsp_connections'),
    false),
  'SLC-02: the view has security_invoker=true, so it reads as the signed-in user; a later re-creation that drops it fails here'
);

select ok(
  has_table_privilege('authenticated', 'public.shipper_lsp_connections', 'SELECT'),
  'SLC-03: authenticated still holds SELECT on the view'
);

-- The OID form via pg_roles, as vendor-invitations-rls.test.sql explains: the NAME form raises when a role is absent.
select ok(
  not coalesce(
    (select has_table_privilege(r.oid, 'public.shipper_lsp_connections', 'SELECT')
       from pg_roles r where r.rolname = 'anon'),
    false),
  'SLC-04: anon holds no SELECT on the view'
);

-- ============================================================
-- PART 2: BEHAVIOURAL
-- ============================================================

select tests.create_supabase_user('slc_ship_a',   'slc_ship_a@test.com');
select tests.create_supabase_user('slc_ship_b',   'slc_ship_b@test.com');
select tests.create_supabase_user('slc_ship_c',   'slc_ship_c@test.com');
select tests.create_supabase_user('slc_lsp_1',    'slc_lsp_1@test.com');
select tests.create_supabase_user('slc_lsp_2',    'slc_lsp_2@test.com');
select tests.create_supabase_user('slc_lsp_3',    'slc_lsp_3@test.com');
select tests.create_supabase_user('slc_customer', 'slc_customer@test.com');
select tests.create_supabase_user('slc_stranger', 'slc_stranger@test.com');
select tests.create_supabase_user('slc_cust_seat', 'slc_cust_seat@test.com');
select tests.create_supabase_user('slc_vendor_seat', 'slc_vendor_seat@test.com');
select tests.create_supabase_user('slc_ship_staff', 'slc_ship_staff@test.com');
select tests.create_supabase_user('slc_lsp_staff', 'slc_lsp_staff@test.com');

set local role service_role;

select public.create_team_account('SlcShipperA'::text, tests.get_supabase_uid('slc_ship_a'));
select public.create_team_account('SlcShipperB'::text, tests.get_supabase_uid('slc_ship_b'));
select public.create_team_account('SlcShipperC'::text, tests.get_supabase_uid('slc_ship_c'));
select public.create_team_account('SlcLsp1'::text,     tests.get_supabase_uid('slc_lsp_1'));
select public.create_team_account('SlcLsp2'::text,     tests.get_supabase_uid('slc_lsp_2'));
select public.create_team_account('SlcLsp3'::text,     tests.get_supabase_uid('slc_lsp_3'));

select set_config('test.ship_a', makerkit.get_account_id_by_slug('slcshippera')::text, true);
select set_config('test.ship_b', makerkit.get_account_id_by_slug('slcshipperb')::text, true);
select set_config('test.ship_c', makerkit.get_account_id_by_slug('slcshipperc')::text, true);
select set_config('test.lsp_1',  makerkit.get_account_id_by_slug('slclsp1')::text, true);
select set_config('test.lsp_2',  makerkit.get_account_id_by_slug('slclsp2')::text, true);
select set_config('test.lsp_3',  makerkit.get_account_id_by_slug('slclsp3')::text, true);

set local role postgres;

update public.accounts
   set account_type = 'lsp'
 where id in (current_setting('test.lsp_1')::uuid,
              current_setting('test.lsp_2')::uuid,
              current_setting('test.lsp_3')::uuid);

-- Vendor connections: A buys from LSP 1, B buys from LSP 2.
insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name, vendor_status)
values
  (current_setting('test.ship_a')::uuid, current_setting('test.lsp_1')::uuid, 'Slc Vendor One', 'active'),
  (current_setting('test.ship_b')::uuid, current_setting('test.lsp_2')::uuid, 'Slc Vendor Two', 'active');

-- Customer-type connection: a member of shipper A who holds the customer role on LSP 3.
insert into public.accounts_memberships (account_id, user_id, account_role)
values
  (current_setting('test.ship_a')::uuid, tests.get_supabase_uid('slc_customer'), 'member'),
  (current_setting('test.lsp_3')::uuid,  tests.get_supabase_uid('slc_customer'), 'customer');

-- The same connection as the portal sees it: a customer relationship of LSP 3 with shipper A, and the customer's
-- portal grant on it. Only where the portal grant table exists.
do $fixture$
begin
  if to_regclass('public.trz_portal_grants') is not null then
    insert into public.customer_relationships (id, lsp_account_id, customer_account_id, customer_name, customer_code)
    values ('e5000000-0000-0000-0000-000000000001'::uuid,
            current_setting('test.lsp_3')::uuid, current_setting('test.ship_a')::uuid, 'Slc Customer', 'SLC-C1')
    on conflict (lsp_account_id, customer_account_id) do nothing;

    insert into public.trz_portal_grants (kind, customer_relationship_id, user_id, status)
    select 'customer', cr.id, tests.get_supabase_uid('slc_customer'), 'active'
      from public.customer_relationships cr
     where cr.lsp_account_id = current_setting('test.lsp_3')::uuid
       and cr.customer_account_id = current_setting('test.ship_a')::uuid
       and not exists (select 1 from public.trz_portal_grants g
                        where g.customer_relationship_id = cr.id
                          and g.user_id = tests.get_supabase_uid('slc_customer')
                          and g.status = 'active');
  end if;
end
$fixture$;

-- Outside seats and other staff seats.
insert into public.accounts_memberships (account_id, user_id, account_role)
values
  (current_setting('test.lsp_1')::uuid,  tests.get_supabase_uid('slc_cust_seat'),   'customer'),
  (current_setting('test.ship_a')::uuid, tests.get_supabase_uid('slc_vendor_seat'), 'vendor'),
  (current_setting('test.ship_a')::uuid, tests.get_supabase_uid('slc_ship_staff'),  'shipper_account_manager'),
  (current_setting('test.lsp_1')::uuid,  tests.get_supabase_uid('slc_lsp_staff'),   'lsp_viewer');

-- Ground truth, read as the table owner so the policies do not apply: the view holds exactly the four connections
-- this fixture made for these tenants (the fourth is shipper A's connection to the vendor seat's own account, which the
-- platform creates when a vendor seat is added). Without this the reads below could pass against an empty view.
select is(
  (select count(*)::int
     from public.shipper_lsp_connections
    where shipper_id in (current_setting('test.ship_a')::uuid,
                         current_setting('test.ship_b')::uuid,
                         current_setting('test.ship_c')::uuid)),
  4,
  'SLC-05: as the owner, the view holds the four connections the fixture made (A to LSP 1, B to LSP 2, A to LSP 3, A to the vendor seat)'
);

-- ------------------------------------------------------------
-- A member of shipper A
-- ------------------------------------------------------------
select makerkit.authenticate_as('slc_ship_a');

select is(
  (select count(*)::int from public.shipper_lsp_connections
    where shipper_id = current_setting('test.ship_a')::uuid
      and lsp_id = current_setting('test.lsp_1')::uuid
      and connection_type = 'vendor'),
  1,
  'SLC-06: a member of shipper A reads shipper A''s connection to its vendor'
);

select is_empty(
  $$ select 1 from public.shipper_lsp_connections
      where shipper_id = current_setting('test.ship_b')::uuid $$,
  'SLC-07: a member of shipper A reads none of shipper B''s connections'
);

select is(
  (select count(*)::int from public.shipper_lsp_connections
    where shipper_id in (current_setting('test.ship_a')::uuid,
                         current_setting('test.ship_b')::uuid,
                         current_setting('test.ship_c')::uuid)
      and shipper_id <> current_setting('test.ship_a')::uuid),
  0,
  'SLC-08: every connection a member of shipper A reads names shipper A'
);

-- ------------------------------------------------------------
-- A member of shipper B: the second tenant, the mirror of the above
-- ------------------------------------------------------------
set local role postgres;
select makerkit.authenticate_as('slc_ship_b');

select is(
  (select count(*)::int from public.shipper_lsp_connections
    where shipper_id = current_setting('test.ship_b')::uuid
      and lsp_id = current_setting('test.lsp_2')::uuid),
  1,
  'SLC-09: a member of shipper B reads shipper B''s connection to its vendor'
);

select is_empty(
  $$ select 1 from public.shipper_lsp_connections
      where shipper_id = current_setting('test.ship_a')::uuid $$,
  'SLC-10: a member of shipper B reads none of shipper A''s connections'
);

-- ------------------------------------------------------------
-- A member of shipper C: a tenant with no connection reads none
-- ------------------------------------------------------------
set local role postgres;
select makerkit.authenticate_as('slc_ship_c');

select is_empty(
  $$ select 1 from public.shipper_lsp_connections
      where shipper_id in (current_setting('test.ship_a')::uuid,
                           current_setting('test.ship_b')::uuid,
                           current_setting('test.ship_c')::uuid) $$,
  'SLC-11: a member of a shipper with no connections reads no connection of any of the three shippers'
);

-- ------------------------------------------------------------
-- A user in no tenant of this fixture
-- ------------------------------------------------------------
set local role postgres;
select makerkit.authenticate_as('slc_stranger');

select is_empty(
  $$ select 1 from public.shipper_lsp_connections
      where shipper_id in (current_setting('test.ship_a')::uuid,
                           current_setting('test.ship_b')::uuid,
                           current_setting('test.ship_c')::uuid) $$,
  'SLC-12: a user who belongs to none of the tenants reads no connection of theirs'
);

-- ------------------------------------------------------------
-- The LSP side of a vendor connection
-- ------------------------------------------------------------
set local role postgres;
select makerkit.authenticate_as('slc_lsp_1');

select is(
  (select count(*)::int from public.shipper_lsp_connections
    where lsp_id = current_setting('test.lsp_1')::uuid
      and shipper_id = current_setting('test.ship_a')::uuid
      and connection_type = 'vendor'),
  1,
  'SLC-13: a member of LSP 1 reads LSP 1''s connection to shipper A'
);

select is_empty(
  $$ select 1 from public.shipper_lsp_connections
      where lsp_id = current_setting('test.lsp_2')::uuid $$,
  'SLC-14: a member of LSP 1 reads none of LSP 2''s connections'
);

set local role postgres;
select makerkit.authenticate_as('slc_lsp_2');

select is_empty(
  $$ select 1 from public.shipper_lsp_connections
      where lsp_id = current_setting('test.lsp_1')::uuid $$,
  'SLC-15: a member of LSP 2 reads none of LSP 1''s connections'
);

-- ------------------------------------------------------------
-- The customer-type connection belongs to the tenants it names
-- ------------------------------------------------------------
set local role postgres;
select makerkit.authenticate_as('slc_customer');

-- What this user reads of the customer-type connection through the view itself depends on the policy that shows a
-- portal grant to its holder, so it is asserted through the functions (SLC-19 and SLC-22) and here only that every
-- connection this user reads names one of the two tenants the user belongs to.
select is(
  (select count(*)::int from public.shipper_lsp_connections
    where shipper_id in (current_setting('test.ship_a')::uuid,
                         current_setting('test.ship_b')::uuid,
                         current_setting('test.ship_c')::uuid)
      and shipper_id <> current_setting('test.ship_a')::uuid
      and lsp_id <> current_setting('test.lsp_3')::uuid),
  0,
  'SLC-16: the member of shipper A who holds the customer role on LSP 3 reads no connection that names neither of them'
);

select is_empty(
  $$ select 1 from public.shipper_lsp_connections
      where shipper_id = current_setting('test.ship_b')::uuid $$,
  'SLC-17: that same user reads none of shipper B''s connections'
);

set local role postgres;
select makerkit.authenticate_as('slc_ship_b');

select is_empty(
  $$ select 1 from public.shipper_lsp_connections
      where lsp_id = current_setting('test.lsp_3')::uuid $$,
  'SLC-18: a member of shipper B reads no connection to LSP 3'
);

-- ------------------------------------------------------------
-- The readers that are not the view: get_shipper_lsp_connections()
-- and get_lsp_shipper_connections() are SECURITY DEFINER with their
-- own has_role_on_account() check. The shipper's Vendors list and
-- the dashboard counts read through them. Each must keep working for
-- a member of the account it is asked about and refuse everyone else.
-- ------------------------------------------------------------
set local role postgres;
select makerkit.authenticate_as('slc_ship_a');

select is(
  (select count(*)::int
     from public.get_shipper_lsp_connections(current_setting('test.ship_a')::uuid)),
  3,
  'SLC-19: get_shipper_lsp_connections returns all three of shipper A''s connections (two vendor, one customer) to a member of A'
);

select throws_ok(
  format('select * from public.get_shipper_lsp_connections(%L::uuid)', current_setting('test.ship_b')),
  'Access denied',
  'SLC-20: get_shipper_lsp_connections refuses a member of shipper A who asks for shipper B''s connections'
);

set local role postgres;
select makerkit.authenticate_as('slc_ship_b');

select is(
  (select count(*)::int
     from public.get_shipper_lsp_connections(current_setting('test.ship_b')::uuid)),
  1,
  'SLC-21: get_shipper_lsp_connections returns shipper B''s one connection to a member of B'
);

-- The LSP side: a member reads the connections of its own LSP account, the customer-type one included.
set local role postgres;
select makerkit.authenticate_as('slc_lsp_3');

select is(
  (select count(*)::int
     from public.get_lsp_shipper_connections(current_setting('test.lsp_3')::uuid)
    where shipper_id = current_setting('test.ship_a')::uuid
      and connection_type = 'customer'),
  1,
  'SLC-22: get_lsp_shipper_connections returns LSP 3''s customer-type connection to a member of LSP 3'
);

set local role postgres;
select makerkit.authenticate_as('slc_lsp_1');

select is(
  (select count(*)::int
     from public.get_lsp_shipper_connections(current_setting('test.lsp_1')::uuid)),
  1,
  'SLC-23: get_lsp_shipper_connections returns LSP 1''s one connection to a member of LSP 1'
);

select throws_ok(
  format('select * from public.get_lsp_shipper_connections(%L::uuid)', current_setting('test.lsp_3')),
  'Access denied',
  'SLC-24: get_lsp_shipper_connections refuses a member of LSP 1 who asks for LSP 3''s connections'
);

-- The OID form via pg_roles, as vendor-invitations-rls.test.sql explains: the NAME form raises when a role is absent.
select ok(
  has_function_privilege(
    (select oid from pg_roles where rolname = 'authenticated'),
    'public.get_lsp_shipper_connections(uuid)', 'EXECUTE')
  and not coalesce(
    (select has_function_privilege(r.oid, 'public.get_lsp_shipper_connections(uuid)', 'EXECUTE')
       from pg_roles r where r.rolname = 'anon'),
    false),
  'SLC-25: authenticated may execute get_lsp_shipper_connections and anon may not'
);

-- Staff seats with a role other than owner are answered.
set local role postgres;
select makerkit.authenticate_as('slc_ship_staff');

select is(
  (select count(*)::int
     from public.get_shipper_lsp_connections(current_setting('test.ship_a')::uuid)),
  3,
  'SLC-26: a shipper_account_manager seat on shipper A reads the connections through get_shipper_lsp_connections'
);

set local role postgres;
select makerkit.authenticate_as('slc_lsp_staff');

select is(
  (select count(*)::int
     from public.get_lsp_shipper_connections(current_setting('test.lsp_1')::uuid)),
  1,
  'SLC-27: an lsp_viewer seat on LSP 1 reads the connections through get_lsp_shipper_connections'
);

-- Outside seats are refused: holding a seat on an account as a customer or a vendor is not holding one of its own.
set local role postgres;
select makerkit.authenticate_as('slc_cust_seat');

select throws_ok(
  format('select * from public.get_lsp_shipper_connections(%L::uuid)', current_setting('test.lsp_1')),
  'Access denied',
  'SLC-28: a customer seat on LSP 1 is refused by get_lsp_shipper_connections'
);

set local role postgres;
select makerkit.authenticate_as('slc_vendor_seat');

select throws_ok(
  format('select * from public.get_shipper_lsp_connections(%L::uuid)', current_setting('test.ship_a')),
  'Access denied',
  'SLC-29: a vendor seat on shipper A is refused by get_shipper_lsp_connections'
);

-- ============================================================
-- DONE
-- ============================================================

select * from finish();

ROLLBACK;
