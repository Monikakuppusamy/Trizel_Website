BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(66);

-- ============================================================
-- public.notifications: account-level rows are readable only by
-- roles that hold a notifications permission.
--
-- Before 20261127090000_restrict_notifications_read.sql, the
-- notifications_select policy let any non-vendor member of an
-- account read every account-level row (title and body included).
-- That reached field seats (lsp_driver, lsp_airport_staff,
-- lsp_delivery_staff), lsp_viewer and the plain member role.
--
-- The migration adds a RESTRICTIVE select policy
-- (notifications_read_gate) and a RESTRICTIVE update policy
-- (notifications_update_gate) with the same predicate: a row is
-- reachable if it is addressed to the caller (user_id), sits on
-- the caller's personal account, or the caller holds
-- notifications.view, notifications.manage or notifications.dispatch
-- on the row's account. It also replaces the allow-all INSERT
-- policy with a restrictive deny and revokes EXECUTE on
-- get_unread_notifications_count.
--
-- A row whose link mentions a token (the approval functions put the
-- approver's token in it) is reachable only by the person it is
-- addressed to, even for the seven roles. The links in this file hold
-- dummy values, never a real token.
--
-- Assertions marked CONTROL pass with or without the migration (a
-- fixture premise, the role table, a writer that bypasses RLS, or a
-- seat that was already excluded). They guard the test's own
-- assumptions and are not evidence that the policy works; the
-- unmarked ones are the evidence and each fails under at least one
-- mutation of the policy (see the run notes).
--
-- Rows used (all body markers start with 'nrg:' so seeded data
-- cannot interfere):
--   nrg:a-account      tenant A, account-level (no user_id)
--   nrg:a-to-driver    tenant A, addressed to the driver
--   nrg:a-to-member    tenant A, addressed to the partner seat (nrg_member)
--   nrg:b-account      tenant B, account-level
--   nrg:driver-personal  the driver's own personal account
--   nrg:b-to-driver    tenant B, addressed to the driver (a user_id row
--                      from a tenant the driver does not belong to)
--   nrg:a-to-approver  tenant A, addressed to the approver, ordinary link
--   nrg:a-token-*      tenant A, addressed to the approver, link carries
--                      a dummy token in four spellings (lower, UPPER,
--                      '&token=', encoded 'token%3D')
--
-- Seats that hold a notifications permission (measured on
-- role_permissions): owner, lsp_owner, lsp_account_manager,
-- lsp_operations_manager, lsp_management, lsp_accounts,
-- lsp_billing_specialist. Roles outside that list (customer, partner...)
-- lose the account-level rows too; that is a product decision recorded
-- with the migration. The invoice_* and shipper_* roles and the platform
-- member role keep them through a separate migration that widens the two
-- gates (20261127110000_notifications_shipper_staff_read.sql, tested in
-- notifications-shipper-staff-read.test.sql), so this file uses no invoice_*,
-- shipper_* or member seat (nrg_member holds the partner role): it must give the same answers with or without that file.
--
-- ENVIRONMENT NOTE. The behavioural part needs the table grants the
-- clean room's GRANT-BRIDGE.sql or a real Supabase stack supply.
-- ============================================================

-- ============================================================
-- PART 1: STRUCTURAL
-- ============================================================

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'notifications'
      and policyname = 'notifications_read_gate'
      and cmd = 'SELECT' and permissive = 'RESTRICTIVE'
      and roles = '{authenticated}'
      and qual like '%user_id%'
      and qual like '%has_permission%'
      and qual not like '%trz_%'
      and qual like '%notifications.view%'
      and qual like '%notifications.manage%'
      and qual like '%notifications.dispatch%'
      and qual like '%token%'
      and qual not like '%analytics%'
      and qual not like '%settings.manage%'),
  1,
  'NR-01: notifications_read_gate is a RESTRICTIVE SELECT policy for authenticated whose expression is user_id OR (no token in the link AND (personal account OR has_permission) over exactly the notifications triple), written with platform helpers only (REG-05)'
);

select is(
  (select array_agg(distinct role::text order by role::text) from public.role_permissions
    where permission::text in ('notifications.view', 'notifications.manage', 'notifications.dispatch')
      and role::text not like 'invoice\_%' and role::text not like 'shipper\_%' and role::text <> 'member'),
  array['lsp_account_manager', 'lsp_accounts', 'lsp_billing_specialist', 'lsp_management',
        'lsp_operations_manager', 'lsp_owner', 'owner'],
  'NR-02 CONTROL: outside the invoice_*, shipper_* and member roles (given notifications.view by their own migration), exactly seven roles hold a notifications permission'
);

select is(
  (select count(*)::int from public.role_permissions
    where role in ('lsp_driver', 'lsp_airport_staff', 'lsp_delivery_staff', 'lsp_viewer', 'partner')
      and permission::text in ('notifications.view', 'notifications.manage', 'notifications.dispatch')),
  0,
  'NR-03 CONTROL: the field seats, lsp_viewer and the partner role hold no notifications permission'
);

-- ============================================================
-- PART 2: FIXTURES
-- Tenant A: one seat per role under test. Tenant B: an owner.
-- ============================================================

select tests.create_supabase_user('nrg_a_owner',   'nrg_a_owner@test.com');
select tests.create_supabase_user('nrg_b_owner',   'nrg_b_owner@test.com');
select tests.create_supabase_user('nrg_driver',    'nrg_driver@test.com');
select tests.create_supabase_user('nrg_airport',   'nrg_airport@test.com');
select tests.create_supabase_user('nrg_delivery',  'nrg_delivery@test.com');
select tests.create_supabase_user('nrg_viewer',    'nrg_viewer@test.com');
select tests.create_supabase_user('nrg_member',    'nrg_member@test.com');
select tests.create_supabase_user('nrg_lsp_owner', 'nrg_lsp_owner@test.com');
select tests.create_supabase_user('nrg_acct_mgr',  'nrg_acct_mgr@test.com');
select tests.create_supabase_user('nrg_ops_mgr',   'nrg_ops_mgr@test.com');
select tests.create_supabase_user('nrg_mgmt',      'nrg_mgmt@test.com');
select tests.create_supabase_user('nrg_accounts',  'nrg_accounts@test.com');
select tests.create_supabase_user('nrg_billing',   'nrg_billing@test.com');
select tests.create_supabase_user('nrg_vendor',    'nrg_vendor@test.com');
select tests.create_supabase_user('nrg_approver',  'nrg_approver@test.com');

set local role service_role;
select public.create_team_account('NrgTenantA'::text, tests.get_supabase_uid('nrg_a_owner'));
select public.create_team_account('NrgTenantB'::text, tests.get_supabase_uid('nrg_b_owner'));
reset role;

select set_config('test.a', makerkit.get_account_id_by_slug('nrgtenanta')::text, true);
select set_config('test.b', makerkit.get_account_id_by_slug('nrgtenantb')::text, true);

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_driver'),    'lsp_driver'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_airport'),   'lsp_airport_staff'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_delivery'),  'lsp_delivery_staff'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_viewer'),    'lsp_viewer'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_member'),    'partner'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_lsp_owner'), 'lsp_owner'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_acct_mgr'),  'lsp_account_manager'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_ops_mgr'),   'lsp_operations_manager'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_mgmt'),      'lsp_management'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_accounts'),  'lsp_accounts'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_billing'),   'lsp_billing_specialist'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_vendor'),    'vendor'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_approver'),  'customer');

select is(
  (select count(*)::int from public.accounts_memberships
    where account_id = current_setting('test.a')::uuid),
  14,
  'NR-04 CONTROL: tenant A has fourteen seats (its owner plus thirteen seated by the fixture)'
);

-- A SECURITY DEFINER writer, standing in for the approval and rate-card functions that insert notifications.
create function public.nrg_definer_insert(p_account uuid)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (account_id, body, title)
  values (p_account, 'nrg:a-definer', 'nrg definer');
$$;
grant execute on function public.nrg_definer_insert(uuid) to authenticated;

-- An invoker-rights probe: UPDATE ... WHERE ... RETURNING, run under the caller's own policies, and how many rows it matched.
create function public.nrg_update_count(p_body text)
returns int language plpgsql security invoker set search_path = public as $$
declare v_id bigint; v_n int;
begin
  update public.notifications set dismissed = true where body = p_body returning id into v_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
grant execute on function public.nrg_update_count(text) to authenticated;

-- An invoker-rights probe: an UNFILTERED UPDATE (no WHERE, no RETURNING), run under the caller's own policies.
create function public.nrg_update_all()
returns int language plpgsql security invoker set search_path = public as $$
declare v_n int;
begin
  update public.notifications set dismissed = true;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
grant execute on function public.nrg_update_all() to authenticated;

-- Service session writes the account-level row. The ordinary writer is the server's admin client.
set local role service_role;
select lives_ok(
  $$ insert into public.notifications (account_id, body, title)
     values (current_setting('test.a')::uuid, 'nrg:a-account', 'Rate card approved') $$,
  'NR-05 CONTROL: a service session can still insert an account-level notification (service sessions are not subject to the policy)'
);
reset role;

insert into public.notifications (account_id, user_id, body, title) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_driver'), 'nrg:a-to-driver', 'Addressed to the driver'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_member'), 'nrg:a-to-member', 'Addressed to the member'),
  (current_setting('test.b')::uuid, null,                                 'nrg:b-account',   'Tenant B notice'),
  (current_setting('test.b')::uuid, tests.get_supabase_uid('nrg_driver'), 'nrg:b-to-driver', 'Tenant B, addressed to the driver'),
  (tests.get_supabase_uid('nrg_driver'), null,                            'nrg:driver-personal', 'On the driver''s personal account');

insert into public.notifications (account_id, user_id, body, title, link) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_approver'), 'nrg:a-to-approver',  'Ordinary notice to the approver', '/home/nrg/rate-cards'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_approver'), 'nrg:a-token-lower',  'Approval request', '/rate-cards/00000000-0000-0000-0000-000000000001/approve?token=dummy-lower'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_approver'), 'nrg:a-token-upper',  'Approval request', '/rate-cards/00000000-0000-0000-0000-000000000001/approve?TOKEN=dummy-upper'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_approver'), 'nrg:a-token-amp',    'Approval request', '/rate-cards/00000000-0000-0000-0000-000000000001/approve?a=1&token=dummy-amp'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_approver'), 'nrg:a-token-enc',    'Approval request', '/rate-cards/00000000-0000-0000-0000-000000000001/approve?token%3Ddummy-enc');

-- ============================================================
-- PART 3: SEATS WITHOUT A NOTIFICATIONS PERMISSION
-- ============================================================

select makerkit.authenticate_as('nrg_driver');

select is(
  (select count(*)::int from public.notifications where body = 'nrg:a-account'),
  0,
  'NR-06: a driver cannot read tenant A''s account-level notification'
);

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-to-driver', 'nrg:b-to-driver', 'nrg:driver-personal'],
  'NR-07: the driver reads only the rows addressed to them (one of them from a tenant they do not belong to) and the row on their own personal account'
);

select makerkit.authenticate_as('nrg_airport');

select is(
  (select count(*)::int from public.notifications where body = 'nrg:a-account'),
  0,
  'NR-08: an airport seat cannot read tenant A''s account-level notification'
);

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array[]::text[],
  'NR-09: an airport seat reads no notification at all'
);

select makerkit.authenticate_as('nrg_delivery');

select is(
  (select count(*)::int from public.notifications where body = 'nrg:a-account'),
  0,
  'NR-10: a delivery seat cannot read tenant A''s account-level notification'
);

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array[]::text[],
  'NR-11: a delivery seat reads no notification at all'
);

select makerkit.authenticate_as('nrg_viewer');

select is(
  (select count(*)::int from public.notifications where body = 'nrg:a-account'),
  0,
  'NR-12: an lsp_viewer cannot read tenant A''s account-level notification'
);

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array[]::text[],
  'NR-13: an lsp_viewer reads no notification at all'
);

select makerkit.authenticate_as('nrg_member');

select is(
  (select count(*)::int from public.notifications where body = 'nrg:a-account'),
  0,
  'NR-14: a partner seat cannot read tenant A''s account-level notification'
);

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-to-member'],
  'NR-15: the partner seat still reads the row addressed to them, and nothing else'
);

-- NR-16 and NR-17 cover the FILTERED path only: an UPDATE whose WHERE or
-- RETURNING refers to row columns needs SELECT rights, so the select gate
-- applies and the row is not found. They say nothing about an UNFILTERED
-- UPDATE, which needs no SELECT right and is the case the update gate
-- exists for; that is covered by NR-28 to NR-35 below.
select is(
  public.nrg_update_count('nrg:a-account'),
  0,
  'NR-16: the partner seat cannot update the account-level row through a filtered UPDATE ... RETURNING'
);

select makerkit.authenticate_as('nrg_driver');

select is(
  public.nrg_update_count('nrg:a-account'),
  0,
  'NR-17: the driver cannot update the account-level row through a filtered UPDATE ... RETURNING'
);

-- A SECURITY DEFINER writer still works for a seat that cannot read the table.
select lives_ok(
  $$ select public.nrg_definer_insert(current_setting('test.a')::uuid) $$,
  'NR-18 CONTROL: a SECURITY DEFINER function owned by a superuser still inserts a notification when called by a driver (it bypasses RLS, so no policy change can fail this)'
);

reset role;

select is(
  (select count(*)::int from public.notifications where body = 'nrg:a-definer'),
  1,
  'NR-19 CONTROL: and the row it inserted is there'
);

-- ============================================================
-- PART 4: SEATS WITH A NOTIFICATIONS PERMISSION
-- Each reads tenant A's account-level rows (the service-written
-- one, the SECURITY DEFINER-written one and the two addressed
-- rows) and never tenant B's or the driver's personal row.
-- ============================================================

select makerkit.authenticate_as('nrg_a_owner');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-account', 'nrg:a-definer', 'nrg:a-to-approver', 'nrg:a-to-driver', 'nrg:a-to-member'],
  'NR-20: tenant A''s owner reads tenant A''s rows and none of tenant B''s'
);

select makerkit.authenticate_as('nrg_lsp_owner');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-account', 'nrg:a-definer', 'nrg:a-to-approver', 'nrg:a-to-driver', 'nrg:a-to-member'],
  'NR-21: an lsp_owner still reads tenant A''s rows'
);

select makerkit.authenticate_as('nrg_acct_mgr');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-account', 'nrg:a-definer', 'nrg:a-to-approver', 'nrg:a-to-driver', 'nrg:a-to-member'],
  'NR-22: an lsp_account_manager still reads tenant A''s rows'
);

select makerkit.authenticate_as('nrg_ops_mgr');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-account', 'nrg:a-definer', 'nrg:a-to-approver', 'nrg:a-to-driver', 'nrg:a-to-member'],
  'NR-23: an lsp_operations_manager still reads tenant A''s rows'
);

select makerkit.authenticate_as('nrg_mgmt');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-account', 'nrg:a-definer', 'nrg:a-to-approver', 'nrg:a-to-driver', 'nrg:a-to-member'],
  'NR-24: an lsp_management seat still reads tenant A''s rows'
);

select makerkit.authenticate_as('nrg_accounts');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-account', 'nrg:a-definer', 'nrg:a-to-approver', 'nrg:a-to-driver', 'nrg:a-to-member'],
  'NR-25: an lsp_accounts seat still reads tenant A''s rows'
);

select makerkit.authenticate_as('nrg_billing');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-account', 'nrg:a-definer', 'nrg:a-to-approver', 'nrg:a-to-driver', 'nrg:a-to-member'],
  'NR-26: an lsp_billing_specialist still reads tenant A''s rows'
);

-- ============================================================
-- PART 5: ANOTHER TENANT
-- ============================================================

select makerkit.authenticate_as('nrg_b_owner');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:b-account', 'nrg:b-to-driver'],
  'NR-27: tenant B''s owner reads only tenant B''s rows, none of tenant A''s'
);

-- ============================================================
-- PART 6: THE SAME GATE ON UPDATE (unfiltered UPDATE)
-- An UPDATE with no WHERE and no RETURNING needs no SELECT right.
-- Each probe runs the unfiltered UPDATE as the seat, then reads the
-- dismissed flags back as the table owner and resets them.
-- ============================================================

select makerkit.authenticate_as('nrg_airport');
select public.nrg_update_all();
reset role;

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%' and dismissed), array[]::text[]),
  array[]::text[],
  'NR-28: an airport seat''s unfiltered UPDATE dismisses nothing'
);

select makerkit.authenticate_as('nrg_vendor');
select public.nrg_update_all();
reset role;

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%' and dismissed), array[]::text[]),
  array[]::text[],
  'NR-29: a vendor seat''s unfiltered UPDATE dismisses nothing'
);

select makerkit.authenticate_as('nrg_driver');
select public.nrg_update_all();
reset role;

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%' and dismissed), array[]::text[]),
  array['nrg:a-to-driver', 'nrg:b-to-driver', 'nrg:driver-personal'],
  'NR-30: a driver''s unfiltered UPDATE dismisses only the rows addressed to the driver or on their personal account; the owner''s and the partner seat''s rows stay undismissed'
);
update public.notifications set dismissed = false where body like 'nrg:%';

select makerkit.authenticate_as('nrg_member');
select public.nrg_update_all();
reset role;

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%' and dismissed), array[]::text[]),
  array['nrg:a-to-member'],
  'NR-31: the partner seat''s unfiltered UPDATE dismisses only the row addressed to them'
);
update public.notifications set dismissed = false where body like 'nrg:%';

select makerkit.authenticate_as('nrg_a_owner');

select is(
  public.nrg_update_count('nrg:a-account'),
  1,
  'NR-32: tenant A''s owner can still dismiss an account-level row by id (the bell''s path)'
);
reset role;
update public.notifications set dismissed = false where body like 'nrg:%';

select makerkit.authenticate_as('nrg_billing');

select is(
  public.nrg_update_count('nrg:a-account'),
  1,
  'NR-33: an lsp_billing_specialist (notifications.view only) can still dismiss an account-level row by id'
);
reset role;
update public.notifications set dismissed = false where body like 'nrg:%';

select makerkit.authenticate_as('nrg_driver');

select is(
  public.nrg_update_count('nrg:a-to-driver'),
  1,
  'NR-34: a driver can still dismiss a row addressed to them by id'
);
reset role;
update public.notifications set dismissed = false where body like 'nrg:%';

select makerkit.authenticate_as('nrg_b_owner');
select public.nrg_update_all();
reset role;

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%' and dismissed), array[]::text[]),
  array['nrg:b-account', 'nrg:b-to-driver'],
  'NR-35: tenant B''s owner''s unfiltered UPDATE touches only tenant B''s rows, none of tenant A''s'
);
update public.notifications set dismissed = false where body like 'nrg:%';

-- ============================================================
-- PART 7: INSERT FROM A USER SESSION, AND THE UNUSED COUNT FUNCTION
-- This build gives authenticated no INSERT grant, which would hide
-- the policy. The grant is added inside the transaction (rolled back
-- at the end) so the POLICY is what is tested.
-- ============================================================

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'notifications' and cmd = 'INSERT'
      and policyname = 'notifications_insert_denied' and permissive = 'RESTRICTIVE'
      and with_check = 'false'),
  1,
  'NR-36: notifications_insert_denied is a RESTRICTIVE INSERT policy with WITH CHECK (false)'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'notifications'
      and cmd in ('INSERT', 'ALL') and permissive = 'PERMISSIVE'),
  0,
  'NR-37: no permissive INSERT or ALL policy remains on notifications'
);

grant insert on table public.notifications to authenticated;
create policy nrg_hand_made_insert on public.notifications for insert to authenticated with check (true);

select makerkit.authenticate_as('nrg_a_owner');

select throws_ok(
  $$ insert into public.notifications (account_id, body) values (current_setting('test.a')::uuid, 'nrg:forged-by-owner') $$,
  '42501',
  null,
  'NR-38: even with the INSERT grant and a hand-made allow-all policy, tenant A''s owner cannot insert from a user session'
);

select makerkit.authenticate_as('nrg_driver');

select throws_ok(
  $$ insert into public.notifications (account_id, user_id, body) values (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_driver'), 'nrg:forged-by-driver') $$,
  '42501',
  null,
  'NR-39: and a driver cannot insert from a user session either'
);

reset role;

select is(
  (select count(*)::int from public.notifications where body like 'nrg:forged%'),
  0,
  'NR-40: no forged row exists'
);

select is(
  array[has_function_privilege('anon', 'public.get_unread_notifications_count(uuid)', 'execute'),
        has_function_privilege('authenticated', 'public.get_unread_notifications_count(uuid)', 'execute'),
        has_function_privilege('service_role', 'public.get_unread_notifications_count(uuid)', 'execute')],
  array[false, false, true],
  'NR-41: get_unread_notifications_count is no longer executable by anon or authenticated, and still is by service_role'
);

-- A vendor seat was already kept out of account-level rows by notifications_select; this is a control that the gate does not change that.
select makerkit.authenticate_as('nrg_vendor');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array[]::text[],
  'NR-42 CONTROL: a vendor seat reads no notification (already true before the migration)'
);

-- ============================================================
-- PART 8: ROWS THAT CARRY A TOKEN IN THEIR LINK
-- Four rows addressed to the approver, one per spelling of the token
-- in the link, plus one ordinary row to the same approver. The seven
-- roles read the ordinary row (the arrays above) and none of the token
-- rows. The approver (customer, which holds rate_cards.approve but no notifications permission)
-- reads and dismisses their own.
-- ============================================================

select makerkit.authenticate_as('nrg_approver');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-to-approver', 'nrg:a-token-amp', 'nrg:a-token-enc', 'nrg:a-token-lower', 'nrg:a-token-upper'],
  'NR-43: the named approver reads their own ordinary row and all four token rows, and nothing else'
);

select is(
  public.nrg_update_count('nrg:a-token-lower'),
  1,
  'NR-44: the named approver can dismiss their own token row by id'
);
reset role;
update public.notifications set dismissed = false where body like 'nrg:%';

select makerkit.authenticate_as('nrg_approver');
select public.nrg_update_all();
reset role;

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%' and dismissed), array[]::text[]),
  array['nrg:a-to-approver', 'nrg:a-token-amp', 'nrg:a-token-enc', 'nrg:a-token-lower', 'nrg:a-token-upper'],
  'NR-45: the approver''s unfiltered UPDATE dismisses exactly their own five rows and none of anyone else''s'
);
update public.notifications set dismissed = false where body like 'nrg:%';

select makerkit.authenticate_as('nrg_a_owner');

select is(
  (select count(*)::int from public.notifications where body like 'nrg:a-token%'),
  0,
  'NR-46: tenant A''s owner reads none of the token rows addressed to the approver'
);

select is(
  public.nrg_update_count('nrg:a-token-lower'),
  0,
  'NR-47: and cannot dismiss a token row by id'
);

select public.nrg_update_all();
reset role;

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:a-token%' and dismissed), array[]::text[]),
  array[]::text[],
  'NR-48: and the owner''s unfiltered UPDATE touches none of the four token rows'
);
update public.notifications set dismissed = false where body like 'nrg:%';

select makerkit.authenticate_as('nrg_billing');

select is(
  (select count(*)::int from public.notifications where body like 'nrg:a-token%'),
  0,
  'NR-49: an lsp_billing_specialist reads none of the token rows addressed to the approver'
);

select public.nrg_update_all();
reset role;

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:a-token%' and dismissed), array[]::text[]),
  array[]::text[],
  'NR-50: and the billing specialist''s unfiltered UPDATE touches none of the four token rows'
);
update public.notifications set dismissed = false where body like 'nrg:%';

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'notifications'
      and policyname = 'notifications_update_gate'
      and cmd = 'UPDATE' and permissive = 'RESTRICTIVE'
      and qual like '%user_id%' and qual like '%has_permission%' and qual not like '%trz_%' and qual like '%token%'
      and with_check like '%user_id%' and with_check like '%has_permission%' and with_check not like '%trz_%' and with_check like '%token%'),
  1,
  'NR-51: notifications_update_gate carries the same expression, token rule included, in USING and WITH CHECK'
);

-- ============================================================
-- PART 9: THE EXISTING "ONLY dismissed MAY CHANGE" TRIGGER, AND THE SECOND COUNT FUNCTION
-- The update gate decides WHICH rows a seat may update; the trigger
-- kit.update_notification_dismissed_status (20221215192558) decides
-- WHICH COLUMNS. Without it an addressee could re-point a row at another
-- account or user, or rewrite its link. These are controls on that
-- existing behaviour, not on this migration.
-- ============================================================

select is(
  (select count(*)::int from pg_trigger t
    where t.tgrelid = 'public.notifications'::regclass
      and t.tgname = 'update_notification_dismissed_status'
      and t.tgenabled = 'O'
      and (t.tgtype & 2) = 2
      and (t.tgtype & 16) = 16
      and t.tgfoid = 'kit.update_notification_dismissed_status()'::regprocedure),
  1,
  'NR-52 CONTROL: the BEFORE UPDATE trigger update_notification_dismissed_status exists and is enabled'
);

select makerkit.authenticate_as('nrg_driver');

select throws_ok(
  $$ update public.notifications set account_id = current_setting('test.b')::uuid where body = 'nrg:a-to-driver' $$,
  'P0001',
  'UPDATE of columns other than "dismissed" is forbidden',
  'NR-53 CONTROL: an addressee cannot re-point their row at another account'
);

select throws_ok(
  $$ update public.notifications set user_id = tests.get_supabase_uid('nrg_member') where body = 'nrg:a-to-driver' $$,
  'P0001',
  'UPDATE of columns other than "dismissed" is forbidden',
  'NR-54 CONTROL: an addressee cannot re-address their row to another user'
);

select throws_ok(
  $$ update public.notifications set link = '/elsewhere' where body = 'nrg:a-to-driver' $$,
  'P0001',
  'UPDATE of columns other than "dismissed" is forbidden',
  'NR-55 CONTROL: an addressee cannot rewrite the link of their row'
);

reset role;

select is(
  (select array[account_id::text, user_id::text, link]
     from public.notifications where body = 'nrg:a-to-driver'),
  array[current_setting('test.a'), tests.get_supabase_uid('nrg_driver')::text, null::text],
  'NR-56 CONTROL: and the row is unchanged afterwards (account, addressee and link)'
);

select is(
  array[has_function_privilege('anon', 'public.get_pending_approvals_count(uuid)', 'execute'),
        has_function_privilege('authenticated', 'public.get_pending_approvals_count(uuid)', 'execute'),
        has_function_privilege('service_role', 'public.get_pending_approvals_count(uuid)', 'execute')],
  array[false, false, true],
  'NR-57: get_pending_approvals_count is no longer executable by anon or authenticated, and still is by service_role'
);

-- ============================================================
-- PART 10: TENANT CUSTOM ROLES
-- The gate asks public.has_permission, which counts system roles
-- (public.role_permissions) and an ACTIVE row of
-- public.account_custom_roles carrying the permission in
-- public.account_role_permissions (through public.has_custom_permission).
-- Two seats on tenant A: one on an active custom role that holds
-- notifications.view, one on a switched-off custom role that holds it too.
-- ============================================================

select tests.create_supabase_user('nrg_cust_on',  'nrg_cust_on@test.com');
select tests.create_supabase_user('nrg_cust_off', 'nrg_cust_off@test.com');

reset role;

-- A seat's account_role is a foreign key to public.roles(name), so the custom role names are registered there as well.
-- hierarchy_level is UNIQUE on public.roles (20221215192558_schema.sql) and must stay below 1000 (dom174), so each role takes its own level; 901 and 902
-- are above every level the migrations seed (1 to 27).
insert into public.roles (name, hierarchy_level) values ('nrg_custom_on', 901), ('nrg_custom_off', 902);

insert into public.account_custom_roles (account_id, role_name, display_name, is_active) values
  (current_setting('test.a')::uuid, 'nrg_custom_on',  'Nrg custom on',  true),
  (current_setting('test.a')::uuid, 'nrg_custom_off', 'Nrg custom off', false);

insert into public.account_role_permissions (account_id, role_name, permission) values
  (current_setting('test.a')::uuid, 'nrg_custom_on',  'notifications.view'),
  (current_setting('test.a')::uuid, 'nrg_custom_off', 'notifications.view');

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_cust_on'),  'nrg_custom_on'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nrg_cust_off'), 'nrg_custom_off');

select is(
  (select array_agg(r.role_name::text || ':' || r.is_active::text order by r.role_name::text)
     from public.account_custom_roles r where r.account_id = current_setting('test.a')::uuid),
  array['nrg_custom_off:false', 'nrg_custom_on:true'],
  'NR-58 CONTROL: tenant A has one active and one switched-off custom role, both holding notifications.view (and neither is a system role, so role_permissions alone cannot see them)'
);

select makerkit.authenticate_as('nrg_cust_on');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-account', 'nrg:a-definer', 'nrg:a-to-approver', 'nrg:a-to-driver', 'nrg:a-to-member'],
  'NR-59: a seat on an ACTIVE custom role holding notifications.view reads tenant A''s account-level rows, and none of tenant B''s or the driver''s personal row'
);

select is(
  (select count(*)::int from public.notifications where body like 'nrg:a-token%'),
  0,
  'NR-60: and still reads none of the token rows addressed to the approver'
);

select is(
  public.nrg_update_count('nrg:a-account'),
  1,
  'NR-61: and can dismiss an account-level row by id'
);

reset role;
update public.notifications set dismissed = false where body like 'nrg:%';

select makerkit.authenticate_as('nrg_cust_off');

select is(
  (select count(*)::int from public.notifications where body like 'nrg:%'),
  0,
  'NR-62: a seat on a SWITCHED-OFF custom role holding notifications.view reads no notification at all'
);

select is(
  public.nrg_update_count('nrg:a-account'),
  0,
  'NR-63: and cannot dismiss an account-level row'
);

reset role;

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'notifications'
      and policyname in ('notifications_read_gate', 'notifications_update_gate', 'notifications_insert_denied')
      and (coalesce(qual, '') || coalesce(with_check, '')) like '%trz_%'),
  0,
  'NR-64: none of the three notification gates calls a domestic trz_* helper, so REG-05''s table list does not need notifications and a domestic reverse cannot drop them'
);

-- ============================================================
-- PART 11: THE OWNER CLAUSE
-- The owner role holds the notifications triple in role_permissions only
-- because a domestic migration inserted it, and the domestic reverse
-- deletes those pairs. The gate also lets the owner role on the account
-- read account-wide rows whatever role_permissions holds. Here the
-- owner's and lsp_owner's notifications pairs are deleted (rolled back
-- with the test), standing in for a reverse.
-- ============================================================

delete from public.role_permissions
 where role in ('owner', 'lsp_owner')
   and permission::text in ('notifications.view', 'notifications.manage', 'notifications.dispatch');

select makerkit.authenticate_as('nrg_a_owner');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array['nrg:a-account', 'nrg:a-definer', 'nrg:a-to-approver', 'nrg:a-to-driver', 'nrg:a-to-member'],
  'NR-65: with the owner role holding no notifications permission in role_permissions, the account owner still reads tenant A''s account-level rows (and no token row)'
);

select makerkit.authenticate_as('nrg_lsp_owner');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nrg:%'), array[]::text[]),
  array[]::text[],
  'NR-66 CONTROL: an lsp_owner seat, with the same permissions deleted, reads none: the clause is the owner role only'
);

reset role;

-- ============================================================
-- DONE
-- ============================================================

select * from finish();

ROLLBACK;
