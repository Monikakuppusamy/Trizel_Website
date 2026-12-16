-- ============================================================================
-- dom186 · the drawdown functions run at READ COMMITTED only · pgTAP
-- ============================================================================
-- THE CLAIMS, for a signed-in caller in a REPEATABLE READ transaction (the whole suite runs in one).
--   RC   draw_down_spend_authorisation and reverse_spend_drawdown refuse it with FN018 and name the level. They take the authorisation's
--        row lock and then read the ledger; only at READ COMMITTED do those reads see what a concurrent session committed before the
--        lock was granted, so a stricter level would let the checks and the balance miss a concurrent draw or reversal.
--   ORD  The caller checks come first: an outside-party seat is refused with 42501 and is not told the level, and a seat without the
--        permission is refused the same way.
-- The same calls at READ COMMITTED are the cases of plt_po_drawdown_containment (E2E), which pass there. The reason for the rule at
-- real concurrency is the header of dom186; plt_custom_role_isolation.test.sql is the same shape for dom181.
-- ============================================================================
BEGIN ISOLATION LEVEL REPEATABLE READ;
create extension if not exists "basejump-supabase_test_helpers";

select plan(7);

select tests.create_supabase_user('rc_owner', 'rc_owner@test.com');
select tests.create_supabase_user('rc_bill',  'rc_bill@test.com');
select tests.create_supabase_user('rc_cust',  'rc_cust@test.com');
select tests.create_supabase_user('rc_view',  'rc_view@test.com');
set local role postgres;

select public.create_team_account('Rc Lsp'::text, tests.get_supabase_uid('rc_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rc_owner'), makerkit.get_account_id_by_slug('rc-lsp'), 'owner'),
  (tests.get_supabase_uid('rc_bill'),  makerkit.get_account_id_by_slug('rc-lsp'), 'lsp_billing_specialist'),
  (tests.get_supabase_uid('rc_cust'),  makerkit.get_account_id_by_slug('rc-lsp'), 'customer'),
  (tests.get_supabase_uid('rc_view'),  makerkit.get_account_id_by_slug('rc-lsp'), 'lsp_viewer')
on conflict (user_id, account_id) do nothing;

create schema rc;
create or replace function rc.try_as(p_seat text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform makerkit.authenticate_as(p_seat);
  begin
    execute p_sql;
    v := 'ok';
  exception when others then
    v := sqlstate || ': ' || sqlerrm;
  end;
  execute 'set local role postgres';
  return v;
end $$;
grant usage on schema rc to authenticated;
grant execute on all functions in schema rc to authenticated;

-- an invoice, a credit note and an authorisation that are all valid, so that the isolation level is the only thing that can refuse the calls
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('rc-lsp'), tests.get_supabase_uid('rc_cust'), 'Rc Customer', 'RC-1');
insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('rc-lsp'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 100000, 18000, 18000, 118000, 'RC-I1'
  from public.customer_relationships cr where cr.customer_code = 'RC-1';
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'partial', 'rate_error', 'Rc', ci.origin_state, ci.destination_state,
       ci.place_of_supply, ci.gst_type, 1000, 0, 180, 180, 1180, 'RC-CN1'
  from public.customer_invoices ci where ci.notes = 'RC-I1';
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('rc-lsp'), cr.id, 'RC-PO-1', 5000.00, current_date - 30, current_date + 300, 'active', 80
  from public.customer_relationships cr where cr.customer_code = 'RC-1';
create temp table rc_ids on commit drop as
select makerkit.get_account_id_by_slug('rc-lsp') as acct,
       (select id from public.spend_authorisations where po_number = 'RC-PO-1') as sa,
       (select id from public.customer_invoices where notes = 'RC-I1') as inv,
       (select id from public.credit_notes where notes = 'RC-CN1') as cn;
grant select on rc_ids to authenticated;

select is(current_setting('transaction_isolation'), 'repeatable read', 'RC-00: the premise: this suite runs at REPEATABLE READ');
select is(rc.try_as('rc_bill', 'select public.draw_down_spend_authorisation((select acct from rc_ids), (select sa from rc_ids), (select inv from rc_ids), 1000)'),
  'FN018: draw_down_spend_authorisation: a draw can only be made at READ COMMITTED, and this transaction runs at repeatable read; draw at READ COMMITTED',
  'RC-01: a draw by the billing seat is refused at REPEATABLE READ (FN018), the invoice, the authorisation and the seat all being valid');
select is(rc.try_as('rc_bill', 'select public.reverse_spend_drawdown((select acct from rc_ids), (select sa from rc_ids), (select inv from rc_ids), (select cn from rc_ids), 500)'),
  'FN018: reverse_spend_drawdown: a reversal can only be made at READ COMMITTED, and this transaction runs at repeatable read; reverse at READ COMMITTED',
  'RC-02: and so is a reversal');
select is(rc.try_as('rc_owner', 'select public.draw_down_spend_authorisation((select acct from rc_ids), (select sa from rc_ids), (select inv from rc_ids), 1000)'),
  'FN018: draw_down_spend_authorisation: a draw can only be made at READ COMMITTED, and this transaction runs at repeatable read; draw at READ COMMITTED',
  'RC-03: the account owner (invoices.admin) is bound too');
select is(left(rc.try_as('rc_cust', 'select public.draw_down_spend_authorisation((select acct from rc_ids), (select sa from rc_ids), (select inv from rc_ids), 1000)'), 6), '42501:',
  'ORD-01: an outside-party seat is refused by the caller check (42501), ahead of the level: it is not told which level the function wants');
select is(left(rc.try_as('rc_view', 'select public.reverse_spend_drawdown((select acct from rc_ids), (select sa from rc_ids), (select inv from rc_ids), (select cn from rc_ids), 500)'), 6), '42501:',
  'ORD-02: and a seat without the permission is refused by it too');
select is((select count(*)::int from public.spend_drawdown_ledger where account_id = (select acct from rc_ids)), 0,
  'RC-04: and no refused call wrote a ledger row');

select * from finish();
ROLLBACK;
