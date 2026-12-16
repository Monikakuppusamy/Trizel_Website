BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(17);

-- ============================================================
-- 20261127110000_notifications_shipper_staff_read.sql widens the read
-- and update gates on public.notifications for the invoice_* and
-- shipper_* roles and the plain member role (all shipper staff, as
-- today, Sai's choice), so that the read gate of
-- 20261127090000_restrict_notifications_read.sql keeps today's behaviour
-- on shipper accounts: the account-wide notices stay visible to those
-- seats. It changes NO permission: role_permissions is untouched, so
-- the domestic notification gates (which ask trz_may_see for the
-- notifications permissions) answer exactly as before for those roles.
-- If the migration is dropped, drop this file with it;
-- notifications-read-gate.test.sql does not depend on it.
--
-- Rows used (body markers start with 'nsv:'):
--   nsv:a-account   shipper account A, account-level (no user_id)
--   nsv:b-account   shipper account B, account-level
--   nsv:a-token     account A, addressed to the processor, link carries a dummy token
-- ============================================================

select is(
  (select count(*)::int from public.role_permissions
    where permission::text in ('notifications.view', 'notifications.manage', 'notifications.dispatch')
      and (role::text like 'invoice\_%' or role::text like 'shipper\_%'
           or role::text in ('member', 'customer', 'partner', 'subcontractor', 'lsp_viewer'))),
  0,
  'NSV-01: no invoice_*, shipper_*, member, customer, partner, subcontractor or lsp_viewer role holds any notifications permission (role_permissions is untouched)'
);

select is(
  (select array_agg(distinct role::text order by role::text) from public.role_permissions
    where permission::text in ('notifications.view', 'notifications.manage', 'notifications.dispatch')),
  array['lsp_account_manager', 'lsp_accounts', 'lsp_billing_specialist', 'lsp_management',
        'lsp_operations_manager', 'lsp_owner', 'owner'],
  'NSV-02: and the roles that hold one are exactly the seven that held one before'
);

select tests.create_supabase_user('nsv_a_owner',  'nsv_a_owner@test.com');
select tests.create_supabase_user('nsv_b_owner',  'nsv_b_owner@test.com');
select tests.create_supabase_user('nsv_processor', 'nsv_processor@test.com');
select tests.create_supabase_user('nsv_admin',     'nsv_admin@test.com');
select tests.create_supabase_user('nsv_shipper',   'nsv_shipper@test.com');
select tests.create_supabase_user('nsv_member',    'nsv_member@test.com');
select tests.create_supabase_user('nsv_partner',   'nsv_partner@test.com');
select tests.create_supabase_user('nsv_customer',  'nsv_customer@test.com');

set local role service_role;
select public.create_team_account('NsvShipperA'::text, tests.get_supabase_uid('nsv_a_owner'));
select public.create_team_account('NsvShipperB'::text, tests.get_supabase_uid('nsv_b_owner'));
reset role;

select set_config('test.a', makerkit.get_account_id_by_slug('nsvshippera')::text, true);
select set_config('test.b', makerkit.get_account_id_by_slug('nsvshipperb')::text, true);

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nsv_processor'), 'invoice_processor'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nsv_admin'),     'invoice_admin'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nsv_shipper'),   'shipper_finance_controller'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nsv_member'),    'member'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nsv_partner'),   'partner'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nsv_customer'),  'customer');

insert into public.notifications (account_id, user_id, body, title, link) values
  (current_setting('test.a')::uuid, null, 'nsv:a-account', 'Invoice validated', '/home/nsv/invoices'),
  (current_setting('test.b')::uuid, null, 'nsv:b-account', 'Tenant B notice',   '/home/nsv/invoices'),
  (current_setting('test.a')::uuid, tests.get_supabase_uid('nsv_processor'), 'nsv:a-token', 'Approval request',
     '/rate-cards/00000000-0000-0000-0000-000000000001/approve?token=dummy-nsv');

select makerkit.authenticate_as('nsv_processor');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nsv:%'), array[]::text[]),
  array['nsv:a-account', 'nsv:a-token'],
  'NSV-03: an invoice_processor reads its account''s account-wide notice and the row addressed to it, and nothing from account B'
);

select makerkit.authenticate_as('nsv_admin');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nsv:%'), array[]::text[]),
  array['nsv:a-account'],
  'NSV-04: an invoice_admin reads its account''s account-wide notice, and neither account B''s notice nor the token row addressed to someone else'
);

select makerkit.authenticate_as('nsv_shipper');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nsv:%'), array[]::text[]),
  array['nsv:a-account'],
  'NSV-05: a shipper_finance_controller reads its account''s account-wide notice and nothing else'
);

select is(
  (select count(*)::int from public.notifications where body = 'nsv:a-token'),
  0,
  'NSV-06: and the token row addressed to someone else stays hidden from it'
);

select makerkit.authenticate_as('nsv_member');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nsv:%'), array[]::text[]),
  array['nsv:a-account'],
  'NSV-07: the plain member role reads its account''s account-wide notice, and nothing else'
);

select makerkit.authenticate_as('nsv_partner');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nsv:%'), array[]::text[]),
  array[]::text[],
  'NSV-07b CONTROL: a partner seat, an outside party outside the shipper staff roles, reads no account-wide notice'
);

select makerkit.authenticate_as('nsv_customer');

select is(
  coalesce((select array_agg(body::text order by body::text) from public.notifications where body like 'nsv:%'), array[]::text[]),
  array[]::text[],
  'NSV-07c CONTROL: a customer seat reads no account-wide notice'
);

-- The domestic notification gates ask trz_may_see for these three permissions. The widening above must not change the answer.
select makerkit.authenticate_as('nsv_member');

select is(
  (select public.trz_may_see(current_setting('test.a')::uuid, array['notifications.view', 'notifications.manage', 'notifications.dispatch'])),
  false,
  'NSV-07d: trz_may_see for the notifications permissions is false for the plain member role (unchanged, so the domestic notification gates stay closed to it)'
);

select makerkit.authenticate_as('nsv_processor');

select is(
  (select public.trz_may_see(current_setting('test.a')::uuid, array['notifications.view', 'notifications.manage', 'notifications.dispatch'])),
  false,
  'NSV-07e: and false for an invoice_processor'
);

select makerkit.authenticate_as('nsv_a_owner');

select is(
  (select public.trz_may_see(current_setting('test.a')::uuid, array['notifications.view', 'notifications.manage', 'notifications.dispatch'])),
  true,
  'NSV-07f CONTROL: and true for the account owner, so the probe can answer true'
);

reset role;

select makerkit.authenticate_as('nsv_processor');

select lives_ok(
  $$ update public.notifications set dismissed = true where body = 'nsv:a-account' $$,
  'NSV-08: an invoice_processor can dismiss its account''s account-wide notice (the update gate accepts the same predicate)'
);

reset role;

select is(
  (select dismissed from public.notifications where body = 'nsv:a-account'),
  true,
  'NSV-09: and that dismissal took effect'
);

select makerkit.authenticate_as('nsv_processor');

select is(
  (select count(*)::int from public.notifications where body = 'nsv:b-account'),
  0,
  'NSV-10: a shipper-side seat reads nothing of another account''s account-wide notices'
);

select throws_ok(
  $$ insert into public.notifications (account_id, body, title)
     values (current_setting('test.a')::uuid, 'nsv:forged', 'forged') $$,
  '42501',
  null,
  'NSV-11: and a signed-in session still cannot insert a notification'
);

reset role;

select is(
  (select count(*)::int from public.notifications where body = 'nsv:forged'),
  0,
  'NSV-12: nothing was written'
);

select * from finish();

ROLLBACK;
