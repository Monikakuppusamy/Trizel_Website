-- ============================================================================
-- Invoice decisions need invoices.approve · pgTAP
-- ============================================================================
-- THE CLAIMS. Approving, disputing and marking an invoice paid, rejecting or approving it through approval_status, and
-- undoing any of those, need public.can_approve_invoices (invoices.approve, invoices.admin or the owner):
--   GRD-01..02  the guard exists, is SECURITY INVOKER with an empty search_path, and fires before update.
--   VW-01..11   an invoice_viewer seat (invoices.view only) is refused each decision, by a direct update and by the
--               approve_invoice, reject_invoice and dispute_invoice functions, and nothing it tried changed; a change
--               that is not a decision (received to processing) still goes through.
--   PR-01..02   an invoice_processor seat (invoices.process, no invoices.approve) cannot approve, and may reopen a
--               disputed invoice.
--   AP-01..07   an invoice_approver seat approves, disputes, marks paid, and approves and rejects through the two
--               functions.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(22);

-- ── GRD · the guard ──
select is(
  (select count(*)::int from pg_trigger t
    where t.tgrelid = 'public.invoices'::regclass and not t.tgisinternal and t.tgname = 'guard_invoice_decision'
      and t.tgenabled = 'O' and (t.tgtype & 2) = 2 and (t.tgtype & 16) = 16),
  1, 'GRD-01: an enabled BEFORE UPDATE trigger guard_invoice_decision exists on public.invoices');
select ok(
  coalesce((select not p.prosecdef and p.proconfig @> array['search_path=""']
              from pg_proc p where p.oid = to_regprocedure('public.guard_invoice_decision()')), false),
  'GRD-02: guard_invoice_decision is SECURITY INVOKER with an empty search_path');

-- ── fixture: one shipper account, its owner, and a seat for each invoice role ──
select tests.create_supabase_user('idp_owner',     'idp_owner@test.com');
select tests.create_supabase_user('idp_viewer',    'idp_viewer@test.com');
select tests.create_supabase_user('idp_processor', 'idp_processor@test.com');
select tests.create_supabase_user('idp_approver',  'idp_approver@test.com');

set local role service_role;
select public.create_team_account('IdpShipper'::text, tests.get_supabase_uid('idp_owner'));
reset role;

select set_config('test.acc', makerkit.get_account_id_by_slug('idpshipper')::text, true);

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.acc')::uuid, tests.get_supabase_uid('idp_viewer'),    'invoice_viewer'),
  (current_setting('test.acc')::uuid, tests.get_supabase_uid('idp_processor'), 'invoice_processor'),
  (current_setting('test.acc')::uuid, tests.get_supabase_uid('idp_approver'),  'invoice_approver');

-- Written as the table owner, which the guard does not constrain. No line items, so nothing is unresolved.
insert into public.invoices (id, account_id, status, file_name, created_by) values
  ('1d900000-0000-4000-8000-000000000001', current_setting('test.acc')::uuid, 'validated', 'v1.pdf', tests.get_supabase_uid('idp_owner')),
  ('1d900000-0000-4000-8000-000000000002', current_setting('test.acc')::uuid, 'received',  'r1.pdf', tests.get_supabase_uid('idp_owner')),
  ('1d900000-0000-4000-8000-000000000003', current_setting('test.acc')::uuid, 'approved',  'a1.pdf', tests.get_supabase_uid('idp_owner')),
  ('1d900000-0000-4000-8000-000000000004', current_setting('test.acc')::uuid, 'disputed',  'd1.pdf', tests.get_supabase_uid('idp_owner')),
  ('1d900000-0000-4000-8000-000000000005', current_setting('test.acc')::uuid, 'validated', 'v2.pdf', tests.get_supabase_uid('idp_owner')),
  ('1d900000-0000-4000-8000-000000000006', current_setting('test.acc')::uuid, 'validated', 'v3.pdf', tests.get_supabase_uid('idp_owner')),
  ('1d900000-0000-4000-8000-000000000007', current_setting('test.acc')::uuid, 'received',  'r2.pdf', tests.get_supabase_uid('idp_owner'));

-- ── VW · a viewer is refused every decision ──
select makerkit.authenticate_as('idp_viewer');

select throws_ok($$ update public.invoices set status = 'approved' where id = '1d900000-0000-4000-8000-000000000001' $$,
  '42501', null, 'VW-01: a viewer cannot approve an invoice');
select throws_ok($$ update public.invoices set status = 'disputed' where id = '1d900000-0000-4000-8000-000000000002' $$,
  '42501', null, 'VW-02: nor dispute one');
select throws_ok($$ update public.invoices set status = 'paid' where id = '1d900000-0000-4000-8000-000000000003' $$,
  '42501', null, 'VW-03: nor mark one paid');
select throws_ok($$ update public.invoices set status = 'validated' where id = '1d900000-0000-4000-8000-000000000003' $$,
  '42501', null, 'VW-04: nor undo an approval');
select throws_ok($$ update public.invoices set approval_status = 'rejected', approved_by = auth.uid()
                    where id = '1d900000-0000-4000-8000-000000000002' $$,
  '42501', null, 'VW-05: nor reject one, or approve one, through approval_status');
select throws_ok($$ update public.invoices set status = 'processing' where id = '1d900000-0000-4000-8000-000000000004' $$,
  '42501', null, 'VW-06: nor reopen a disputed one');
select throws_ok($$ select public.approve_invoice('1d900000-0000-4000-8000-000000000005', 'ok', false) $$,
  'P0001', 'You do not have permission to approve invoices', 'VW-07: nor approve through approve_invoice');
select throws_ok($$ select public.reject_invoice('1d900000-0000-4000-8000-000000000005', 'no') $$,
  'P0001', 'You do not have permission to reject invoices', 'VW-08: nor reject through reject_invoice');
select throws_ok($$ select public.dispute_invoice('1d900000-0000-4000-8000-000000000005', 'no') $$,
  'P0001', 'Access denied: insufficient permissions to dispute invoices', 'VW-09: nor dispute through dispute_invoice');
select lives_ok($$ update public.invoices set status = 'processing' where id = '1d900000-0000-4000-8000-000000000007' $$,
  'VW-10: a change that is not a decision still goes through (received to processing)');

set local role postgres;
select is(
  (select array_agg(status::text || ':' || coalesce(approval_status, '-') order by id) from public.invoices
    where id in ('1d900000-0000-4000-8000-000000000001', '1d900000-0000-4000-8000-000000000002',
                 '1d900000-0000-4000-8000-000000000003', '1d900000-0000-4000-8000-000000000004',
                 '1d900000-0000-4000-8000-000000000005')),
  array['validated:pending', 'received:pending', 'approved:pending', 'disputed:pending', 'validated:pending'],
  'VW-11: nothing the viewer tried changed an invoice');

-- ── PR · a processor cannot approve, and may reopen a dispute ──
select makerkit.authenticate_as('idp_processor');
select throws_ok($$ update public.invoices set status = 'approved' where id = '1d900000-0000-4000-8000-000000000001' $$,
  '42501', null, 'PR-01: a processor (invoices.process, no invoices.approve) cannot approve');
select lives_ok($$ update public.invoices set status = 'processing' where id = '1d900000-0000-4000-8000-000000000004' $$,
  'PR-02: but may reopen a disputed invoice, as resolveDisputeAction allows');

-- ── AP · an approver makes each decision ──
select makerkit.authenticate_as('idp_approver');
select lives_ok($$ update public.invoices set status = 'approved' where id = '1d900000-0000-4000-8000-000000000001' $$,
  'AP-01: an approver approves an invoice');
select lives_ok($$ update public.invoices set status = 'paid' where id = '1d900000-0000-4000-8000-000000000003' $$,
  'AP-02: marks one paid');
select lives_ok($$ update public.invoices set status = 'disputed' where id = '1d900000-0000-4000-8000-000000000002' $$,
  'AP-03: disputes one');
select lives_ok($$ select public.approve_invoice('1d900000-0000-4000-8000-000000000005', 'ok', true) $$,
  'AP-04: approves through approve_invoice (with p_ignore_discrepancies; the false branch reads a column that does not exist, see the migration header)');
select lives_ok($$ select public.reject_invoice('1d900000-0000-4000-8000-000000000006', 'wrong lane') $$,
  'AP-05: rejects through reject_invoice');
select lives_ok($$ select public.dispute_invoice('1d900000-0000-4000-8000-000000000007', 'overcharged') $$,
  'AP-06: disputes through dispute_invoice');

set local role postgres;
select is(
  (select array_agg(status::text || ':' || coalesce(approval_status, '-') order by id) from public.invoices
    where id::text like '1d900000-%'),
  array['approved:pending', 'disputed:pending', 'paid:pending', 'processing:pending', 'validated:approved', 'validated:rejected', 'disputed:pending'],
  'AP-07: and each decision went in');

select * from finish();
ROLLBACK;
