-- ============================================================================
-- dom186 · the purchase-order drawdown ledger: who may draw and restore, and on what · pgTAP
-- ============================================================================
-- THE CLAIM. draw_down_spend_authorisation and reverse_spend_drawdown are SECURITY DEFINER (dom144), so the restrictive
-- outside-party policies of dom150 do not apply inside them. dom186 gives them their own checks:
--   OUT  an outside-party seat on the account (customer, vendor, partner, ...) is refused first, whatever permission its role carries,
--        and the refusal says nothing of the authorisation;
--   RV   a reversal names a credit note of the same account and invoice, used once, for no more than the note is for;
--   CM   the credit note is issued by the time the transaction commits, so a reversal cannot outlive a note that is deleted, cancelled,
--        left a draft or edited down; the seal on an issued note (dom134) and the reference from the ledger keep it that way after;
--   DR   a draw names an invoice of the account, of the authorisation's customer, once, for every caller;
--   AC   a draw row or a reverse row stands on an authorisation of its OWN account, whatever invoice or credit note it names;
--   GR   no role but the table owner and the two functions inserts into the ledger (service_role holds no INSERT), and the two commit
--        check functions are executable by public, anon or authenticated;
--   DC   the invoice is issued by the time the transaction commits, still the authorisation's customer's, and at least the drawn
--        amount on the tenant's basis, so a draw cannot outlive a draft that is re-pointed, cancelled or edited;
--
-- EVERY REFUSAL HAS A CONTROL: the seat that holds invoices.create and is not an outside party draws and reverses end to end through the
-- same functions (E2E), and each rule's cases name a statement that differs from a passing one in that rule only.
--
-- HOW THE CASES ARE READ. A call reports 'ok' or '<sqlstate>: <message>' (pc.try_as), so a case pins the error code AND the message: a
-- refusal by another rule that happens to share a code does not pass for this one. The commit-time check (CM) is exercised with
-- pc.scenario_as: it runs the steps, then SET CONSTRAINTS ALL IMMEDIATE (what COMMIT does to a deferred check), and always rolls the steps
-- back, so one scenario does not change what the next sees. 'P0001: pc_ok' means the steps and the check passed.
--
-- WHAT IS NOT HERE. The service-level proof that the application flow still works is the FIN2 and write-gate suites; the demo API runs
-- creditNoteService.issue through these functions in a real transaction (cleanroom-verify step 8f). The balances and events a draw
-- produces are fin_drawdown.test.sql.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(76);

select tests.create_supabase_user('pc_owner',   'pc_owner@test.com');
select tests.create_supabase_user('pc_bill',    'pc_bill@test.com');
select tests.create_supabase_user('pc_cust',    'pc_cust@test.com');
select tests.create_supabase_user('pc_vendor',  'pc_vendor@test.com');
select tests.create_supabase_user('pc_partner', 'pc_partner@test.com');
set local role postgres;

select public.create_team_account('Pc Lsp'::text,   tests.get_supabase_uid('pc_owner'));
select public.create_team_account('Pc Other'::text, tests.get_supabase_uid('pc_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('pc_owner'),   makerkit.get_account_id_by_slug('pc-lsp'), 'owner'),
  (tests.get_supabase_uid('pc_bill'),    makerkit.get_account_id_by_slug('pc-lsp'), 'lsp_billing_specialist'),
  (tests.get_supabase_uid('pc_cust'),    makerkit.get_account_id_by_slug('pc-lsp'), 'customer'),
  (tests.get_supabase_uid('pc_vendor'),  makerkit.get_account_id_by_slug('pc-lsp'), 'vendor'),
  (tests.get_supabase_uid('pc_partner'), makerkit.get_account_id_by_slug('pc-lsp'), 'partner')
on conflict (user_id, account_id) do nothing;
-- the platform matrix gives vendor and partner no invoices.create (customer has it). Give both the permission for this suite only, so that
-- what refuses them is the outside-party rule and not a missing permission; the insert is rolled back with everything else.
insert into public.role_permissions (role, permission) values ('vendor', 'invoices.create'), ('partner', 'invoices.create')
on conflict (role, permission) do nothing;

-- ── helpers (rolled back with the suite; not a migration) ──
create schema pc;
create or replace function pc.try(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;
create or replace function pc.try_as(p_seat text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform makerkit.authenticate_as(p_seat);
  v := pc.try(p_sql);
  execute 'set local role postgres';
  return v;
end $$;
create or replace function pc.val_as(p_seat text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform makerkit.authenticate_as(p_seat);
  execute p_sql into v;
  execute 'set local role postgres';
  return v;
end $$;
-- one statement as a database role (service_role), 'ok' (undone) or '<sqlstate>: <message>'
create or replace function pc.probe_role(p_role text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
    raise exception 'pc_ok';
  exception when others then
    v := case when sqlerrm = 'pc_ok' then 'ok' else sqlstate || ': ' || sqlerrm end;
  end;
  execute 'set local role postgres';
  return v;
end $$;
-- steps, then the commit-time check, then undo everything the steps did; p_seat null runs as the current role
create or replace function pc.scenario_as(p_seat text, p_steps text[]) returns text language plpgsql as $$
declare s text; v text;
begin
  if p_seat is not null then perform makerkit.authenticate_as(p_seat); end if;
  begin
    foreach s in array p_steps loop execute s; end loop;
    set constraints all immediate;
    raise exception 'pc_ok';
  exception when others then
    v := sqlstate || ': ' || sqlerrm;
  end;
  execute 'set local role postgres';
  return v;
end $$;
-- one statement as a seat; 'ok' when it ran (and is then undone), else '<sqlstate>: <message>'
create or replace function pc.probe_as(p_seat text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  if p_seat is not null then perform makerkit.authenticate_as(p_seat); end if;
  begin
    execute p_sql;
    raise exception 'pc_ok';
  exception when others then
    v := case when sqlerrm = 'pc_ok' then 'ok' else sqlstate || ': ' || sqlerrm end;
  end;
  execute 'set local role postgres';
  return v;
end $$;
grant usage on schema pc to authenticated;
grant execute on all functions in schema pc to authenticated;

-- ── fixtures ──
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code) values
  (makerkit.get_account_id_by_slug('pc-lsp'), tests.get_supabase_uid('pc_cust'), 'Pc Customer One', 'PC-1'),
  (makerkit.get_account_id_by_slug('pc-lsp'), tests.get_supabase_uid('pc_partner'), 'Pc Customer Two', 'PC-2');

insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('pc-lsp'), 'PC/MAA/26/90000' || g.n, cr.id, 'Pc Shipper', 'Pc Receiver',
       'air_a2a', 'to_be_billed', 'delivered', 'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr, generate_series(1, 3) as g(n) where cr.customer_code = 'PC-1';

-- invoices, every one born a draft (an issued invoice is sealed, dom121): I1, I3, I4 and I5 are customer one's, I2 is customer two's.
-- I1 carries the one line the credit notes credit and is issued by E2E after its draw; I5 is issued here and never draws. I4 carries a line and a link as well, so that the
-- scenarios of DC can issue it inside a transaction (the order invoiceService.issue follows: draw, then issue).
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at, notes)
select makerkit.get_account_id_by_slug('pc-lsp'), 'individual', 'draft', v.num, v.fy, v.dt, cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst',
       100000, 18000, 18000, 118000, v.iss, v.note
  from (values ('PC/INV/26-27/00001', '2026-27', current_date, now(), 'I1', 'PC-1'),
               (null, null, null::date, null::timestamptz, 'I2', 'PC-2'),
               (null, null, null::date, null::timestamptz, 'I3', 'PC-1'),
               (null, null, null::date, null::timestamptz, 'I4', 'PC-1'),
               ('PC/INV/26-27/00005', '2026-27', current_date, now(), 'I5', 'PC-1')) as v(num, fy, dt, iss, note, cust)
  join public.customer_relationships cr on cr.customer_code = v.cust;
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, 1, 'FREIGHT', 'FREIGHT', '996531', 1, 'SHIPMENT', 100000, 100000, false, 18, 18000, 118000
  from (values ('I1', 'PC/MAA/26/900001'), ('I4', 'PC/MAA/26/900002'), ('I5', 'PC/MAA/26/900003')) as v(inv, lr)
  join public.customer_invoices ci on ci.notes = v.inv join public.house_records hr on hr.lr_number = v.lr;
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id
  from (values ('I1', 'PC/MAA/26/900001'), ('I4', 'PC/MAA/26/900002'), ('I5', 'PC/MAA/26/900003')) as v(inv, lr)
  join public.customer_invoices ci on ci.notes = v.inv join public.house_records hr on hr.lr_number = v.lr;
-- I1 stays a draft: an invoice draws as it is issued (E2E issues it after its draw). I5 is an old issued invoice that never drew.
update public.customer_invoices set status = 'issued' where notes = 'I5';

-- credit notes, all drafts of 1180 unless said: cn1 (carries its line, and is the one the end to end issues), cn2 (reused by the
-- scenarios, always rolled back), cn4 (carries a line too: the scenario that issues it for less than it reversed), cn_big (236000),
-- cn_x (cancelled), all of I1; cn3 of I3; cn_oa on ANOTHER account naming I1
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'partial', 'rate_error', 'Pc', ci.origin_state, ci.destination_state,
       ci.place_of_supply, ci.gst_type, v.t, 0, v.t * 18 / 100, v.t * 18 / 100, v.t * 118 / 100, v.note
  from public.customer_invoices ci,
       (values ('I1', 'cn1', 1000), ('I1', 'cn2', 1000), ('I1', 'cn4', 1000), ('I1', 'cn_big', 200000), ('I1', 'cn_x', 1000), ('I3', 'cn3', 1000)) as v(inv, note, t)
 where ci.notes = v.inv;
insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select cn.account_id, cn.id, cil.id, cil.house_record_id, 1, cil.charge_code, cil.description, cil.sac_code, 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from public.credit_notes cn, public.customer_invoice_lines cil
 where cn.notes in ('cn1', 'cn4') and cil.customer_invoice_id = cn.customer_invoice_id and cil.line_no = 1;
update public.credit_notes set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Pc' where notes = 'cn_x';
-- a credit note of another account that names this account's invoice: the mirror trigger refuses to build it, so it is written with triggers off
set local session_replication_role = replica;
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('pc-other'), ci.id, ci.billing_customer_id, 'draft', 'partial', 'rate_error', 'Pc', ci.origin_state, ci.destination_state,
       ci.place_of_supply, ci.gst_type, 1000, 0, 180, 180, 1180, 'cn_oa'
  from public.customer_invoices ci where ci.notes = 'I1';
set local session_replication_role = origin;

-- the authorisation: 5000.00 rupees (500000 paise) for customer one, and PO-2, an expired second one for him that a scenario can switch on; and one on ANOTHER account that names customer one,
-- so that an invoice of this account named there is refused by the account rule alone (the customer matches)
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug(v.slug), cr.id, v.po, 5000.00, current_date - 30, current_date + 300, v.st::public.spend_authorisation_status, 80
  from public.customer_relationships cr, (values ('pc-lsp', 'PC-PO-1', 'active'), ('pc-lsp', 'PC-PO-2', 'expired'), ('pc-other', 'PC-PO-X', 'active')) as v(slug, po, st)
 where cr.customer_code = 'PC-1';

create temp table pc_ids on commit drop as
select makerkit.get_account_id_by_slug('pc-lsp')   as acct,
       makerkit.get_account_id_by_slug('pc-other') as other,
       (select id from public.spend_authorisations where po_number = 'PC-PO-1') as sa,
       (select id from public.spend_authorisations where po_number = 'PC-PO-X') as sa_x,
       (select id from public.spend_authorisations where po_number = 'PC-PO-2') as sa2,
       (select id from public.customer_invoices where notes = 'I1') as i1,
       (select id from public.customer_invoices where notes = 'I2') as i2,
       (select id from public.customer_invoices where notes = 'I3') as i3,
       (select id from public.customer_invoices where notes = 'I4') as i4,
       (select id from public.customer_invoices where notes = 'I5') as i5;
grant select on pc_ids to authenticated;
-- the credit notes by name, readable by every seat: a seat sees only its own account's notes, and the case that names another
-- account's note must reach the function with that note's id, not with the null a hidden row would give
create temp table pc_cn on commit drop as select notes, id from public.credit_notes;
grant select on pc_cn to authenticated;

-- the statement shapes: d(...) a draw, r(...) a reversal, with the invoice, the credit note and the amount as arguments
create or replace function pc.d(p_acct uuid, p_sa uuid, p_inv uuid, p_amt bigint) returns text language sql as $$
  select format('select public.draw_down_spend_authorisation(%L, %L, %L, %s)', p_acct, p_sa, p_inv, p_amt) $$;
create or replace function pc.r(p_inv uuid, p_cn text, p_amt bigint) returns text language sql as $$
  select format('select public.reverse_spend_drawdown(%L, (select sa from pc_ids), %L, %s, %s)',
                (select acct from pc_ids), p_inv, case when p_cn is null then 'null' else format('(select id from pc_cn where notes = %L)', p_cn) end, p_amt) $$;
grant execute on all functions in schema pc to authenticated;

select ok((select count(*) = 0 from public.spend_drawdown_ledger where account_id = (select acct from pc_ids)), 'FIX-01: the fixtures hold no ledger row, so every balance below is the suite''s own');

-- ═════════ E2E · the seat that issues still draws and reverses through the functions, and the commit-time check passes ═════════
select is(pc.val_as('pc_bill', 'select (public.draw_down_spend_authorisation((select acct from pc_ids), (select sa from pc_ids), (select i1 from pc_ids), 118000))->>''balance_after_paise'''),
  '382000', 'E2E-01: the billing specialist (invoices.create) draws the invoice''s 118000 on the authorisation: 500000 - 118000');
select is(pc.try_as('pc_bill', $$ update public.customer_invoices set status = 'issued' where notes = 'I1' $$), 'ok',
  'E2E-01b: and issues the invoice after the draw, as invoiceService.issue does (the next cases need I1 issued)');
select is(pc.val_as('pc_bill', 'select (public.reverse_spend_drawdown((select acct from pc_ids), (select sa from pc_ids), (select i1 from pc_ids), (select id from public.credit_notes where notes = ''cn1''), 1180))->>''balance_after_paise'''),
  '383180', 'E2E-02: and reverses 1180 of it on cn1, a credit note of that invoice that is still a draft');
select is(pc.scenario_as('pc_bill', array[
    $$ update public.credit_notes set status = 'issued', credit_note_number = 'PC/CRN/26-27/00001', financial_year = '2026-27',
              credit_note_date = current_date, issued_at = now() where notes = 'cn1' $$]),
  'P0001: pc_ok', 'E2E-03: the app flow: the note is issued in the same transaction, so the commit-time check passes');
select is(pc.try_as('pc_bill', $$ update public.credit_notes set status = 'issued', credit_note_number = 'PC/CRN/26-27/00001', financial_year = '2026-27',
              credit_note_date = current_date, issued_at = now() where notes = 'cn1' $$), 'ok',
  'E2E-04: cn1 is now issued for good (the next cases need it issued)');
select is((select count(*)::int from public.spend_drawdown_ledger where credit_note_id = (select id from public.credit_notes where notes = 'cn1') and direction = 'reverse'), 1,
  'E2E-05: and the ledger holds the one reverse row on it');
set constraints all immediate;
select pass('E2E-06: and the deferred check is satisfied by the end state: cn1 is issued and is for at least the 1180 reversed');
set constraints all deferred;

-- ═════════ OUT · an outside-party seat is refused first, and the refusal tells it nothing of the authorisation ═════════
select is(pc.val_as('pc_cust', 'select public.trz_may_see((select acct from pc_ids), array[''invoices.create'',''invoices.admin''])::text'), 'true',
  'OUT-00: control: the customer seat DOES hold invoices.create on the account, so the permission check alone would let it in');
select is(pc.val_as('pc_cust', 'select public.trz_is_outside_party((select acct from pc_ids))::text'), 'true',
  'OUT-01: and it is an outside party there, by the one definition dom150 uses');
select is(pc.try_as('pc_cust', pc.d((select acct from pc_ids), (select sa from pc_ids), (select i3 from pc_ids), 1000)),
  format('42501: draw_down_spend_authorisation: drawing down a spend authorisation needs invoices.create or invoices.admin on account %s', (select acct from pc_ids)),
  'OUT-02: a customer seat is refused the draw (42501), and the message holds nothing but the account it named: no PO number, no balance');
select is(pc.try_as('pc_cust', pc.r((select i1 from pc_ids), 'cn2', 100)),
  format('42501: reverse_spend_drawdown: reversing a drawdown needs invoices.create or invoices.admin on account %s', (select acct from pc_ids)),
  'OUT-03: and the reversal (a real draft credit note of the invoice, an amount the invoice has drawn): the same refusal, the same silence');
select is(pc.val_as('pc_vendor', 'select public.trz_may_see((select acct from pc_ids), array[''invoices.create''])::text'), 'true',
  'OUT-04: control: the vendor seat holds invoices.create in this suite (granted above), so only the outside-party rule can refuse it');
select is(pc.try_as('pc_vendor', pc.d((select acct from pc_ids), (select sa from pc_ids), (select i3 from pc_ids), 1000)),
  format('42501: draw_down_spend_authorisation: drawing down a spend authorisation needs invoices.create or invoices.admin on account %s', (select acct from pc_ids)),
  'OUT-05: a vendor seat is refused the draw');
select is(pc.try_as('pc_vendor', pc.r((select i1 from pc_ids), 'cn2', 100)),
  format('42501: reverse_spend_drawdown: reversing a drawdown needs invoices.create or invoices.admin on account %s', (select acct from pc_ids)),
  'OUT-06: and the reversal');
select is(pc.try_as('pc_partner', pc.d((select acct from pc_ids), (select sa from pc_ids), (select i3 from pc_ids), 1000)),
  format('42501: draw_down_spend_authorisation: drawing down a spend authorisation needs invoices.create or invoices.admin on account %s', (select acct from pc_ids)),
  'OUT-07: a partner seat is refused the draw');
select is(pc.try_as('pc_partner', pc.r((select i1 from pc_ids), 'cn2', 100)),
  format('42501: reverse_spend_drawdown: reversing a drawdown needs invoices.create or invoices.admin on account %s', (select acct from pc_ids)),
  'OUT-08: and the reversal');
select is((select count(*)::int from public.spend_drawdown_ledger where account_id = (select acct from pc_ids)), 2,
  'OUT-09: no refused call wrote a ledger row: the ledger still holds only the two rows E2E-01 and E2E-02 wrote');
select is(pc.probe_as('pc_bill', pc.d((select acct from pc_ids), (select sa from pc_ids), (select i3 from pc_ids), 1000)), 'ok',
  'OUT-10: control: the inside billing seat is admitted to the same draw, on the same authorisation and invoice, by the same functions');
select is(pc.probe_as('pc_bill', pc.r((select i1 from pc_ids), 'cn2', 100)), 'ok',
  'OUT-11: and to the same reversal');

-- ═════════ RV · a reversal stands on a real credit note ═════════
select is(pc.try_as('pc_bill', pc.r((select i1 from pc_ids), null, 100)),
  'FN002: reverse_spend_drawdown: a reversal must name the credit note it stands on',
  'RV-01: a reversal with no credit note is refused (FN002), the invoice having drawn more than enough');
select is(pc.try_as('pc_bill', pc.r((select i1 from pc_ids), 'cn3', 100)),
  format('FN002: reverse_spend_drawdown: credit note %s is not a draft or issued credit note of invoice %s on account %s',
    (select id from public.credit_notes where notes = 'cn3'), (select i1 from pc_ids), (select acct from pc_ids)),
  'RV-02: a credit note of ANOTHER INVOICE (cn3 is I3''s) is refused');
select is(pc.try_as('pc_bill', pc.r((select i1 from pc_ids), 'cn_oa', 100)),
  format('FN002: reverse_spend_drawdown: credit note %s is not a draft or issued credit note of invoice %s on account %s',
    (select id from public.credit_notes where notes = 'cn_oa'), (select i1 from pc_ids), (select acct from pc_ids)),
  'RV-03: a credit note of ANOTHER ACCOUNT that names this invoice (cn_oa) is refused: only the account differs from a passing call');
select is(pc.try_as('pc_bill', pc.r((select i1 from pc_ids), 'cn_x', 100)),
  format('FN002: reverse_spend_drawdown: credit note %s is not a draft or issued credit note of invoice %s on account %s',
    (select id from public.credit_notes where notes = 'cn_x'), (select i1 from pc_ids), (select acct from pc_ids)),
  'RV-04: a CANCELLED credit note of the invoice (sealed, it can never be issued) is refused');
select is(pc.try_as('pc_bill', pc.r((select i1 from pc_ids), 'cn1', 100)),
  format('FN005: reverse_spend_drawdown: credit note %s has already reversed a drawdown', (select id from public.credit_notes where notes = 'cn1')),
  'RV-05: a SECOND reversal on the same credit note (cn1, already reversed in E2E-02) is refused');
select is(pc.try_as('pc_bill', pc.r((select i1 from pc_ids), 'cn2', 1181)),
  format('FN005: reverse_spend_drawdown: 1181 paise is more than credit note %s is for (1180 paise)', (select id from public.credit_notes where notes = 'cn2')),
  'RV-06: a reversal ABOVE the credit note''s amount (1181 against 1180) is refused, though the invoice has 116820 paise still outstanding');
select is(pc.try_as('pc_bill', pc.r((select i1 from pc_ids), 'cn_big', 236000)),
  format('FN005: reverse_spend_drawdown: invoice %s has 116820 paise outstanding against PO PC-PO-1; 236000 paise cannot be reversed', (select i1 from pc_ids)),
  'RV-07: and the invoice cap still holds beside it: a credit note large enough (236000) is still bounded by what the invoice drew');
select is(pc.probe_as('pc_bill', pc.r((select i1 from pc_ids), 'cn2', 1180)), 'ok',
  'RV-08: control: the same call with a fresh credit note of the invoice, for exactly its amount, is admitted');
select throws_ok($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, credit_note_id, direction, amount_paise, balance_after_paise)
    select account_id, spend_authorisation_id, customer_invoice_id, credit_note_id, 'reverse', 1, 0 from public.spend_drawdown_ledger
     where direction = 'reverse' and credit_note_id = (select id from public.credit_notes where notes = 'cn1') $$,
  '23505', null, 'RV-09: under the function, the table refuses a second reverse row for one credit note (unique index), even to the table owner');
select throws_ok($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, credit_note_id, direction, amount_paise, balance_after_paise)
    select account_id, spend_authorisation_id, customer_invoice_id, null, 'reverse', 1, 0 from public.spend_drawdown_ledger where direction = 'draw' limit 1 $$,
  '23514', null, 'RV-10: and a new reverse row with no credit note (check constraint), even to the table owner');

-- ═════════ CM · the reversal does not outlive its credit note ═════════
select is(pc.scenario_as('pc_bill', array[pc.r((select i1 from pc_ids), 'cn2', 500)]),
  'FN005: spend_drawdown_ledger: a reversal of 500 paise on invoice ' || (select i1 from pc_ids) || ' must stand on an issued credit note of that invoice for at least that amount; credit note ' || (select id from public.credit_notes where notes = 'cn2') || ' does not',
  'CM-01: a reversal on a credit note that is left a DRAFT is refused when the transaction commits');
select is(pc.scenario_as('pc_bill', array[pc.r((select i1 from pc_ids), 'cn2', 500),
    $$ update public.credit_notes set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Pc' where notes = 'cn2' $$]),
  'FN005: spend_drawdown_ledger: a reversal of 500 paise on invoice ' || (select i1 from pc_ids) || ' must stand on an issued credit note of that invoice for at least that amount; credit note ' || (select id from public.credit_notes where notes = 'cn2') || ' does not',
  'CM-02: a reversal on a credit note that is then CANCELLED in the same transaction is refused at commit');
select is(pc.scenario_as('pc_bill', array[pc.r((select i1 from pc_ids), 'cn2', 500),
    $$ update public.credit_notes set taxable_paise = 100, igst_paise = 0, total_tax_paise = 0, grand_total_paise = 100 where notes = 'cn2' $$]),
  'FN005: spend_drawdown_ledger: a reversal of 500 paise on invoice ' || (select i1 from pc_ids) || ' must stand on an issued credit note of that invoice for at least that amount; credit note ' || (select id from public.credit_notes where notes = 'cn2') || ' does not',
  'CM-03: a reversal on a credit note whose amounts are then EDITED DOWN below it is refused at commit (a draft may be edited)');
select is(pc.scenario_as('pc_bill', array[pc.r((select i1 from pc_ids), 'cn4', 1180),
    $$ update public.credit_note_lines set taxable_paise = 500, igst_paise = 90, line_total_paise = 590
        where credit_note_id = (select id from pc_cn where notes = 'cn4') $$,
    $$ update public.credit_notes set taxable_paise = 500, igst_paise = 90, total_tax_paise = 90, grand_total_paise = 590 where notes = 'cn4' $$,
    $$ update public.credit_notes set status = 'issued', credit_note_number = 'PC/CRN/26-27/00004', financial_year = '2026-27',
              credit_note_date = current_date, issued_at = now() where notes = 'cn4' $$]),
  'FN005: spend_drawdown_ledger: a reversal of 1180 paise on invoice ' || (select i1 from pc_ids) || ' must stand on an issued credit note of that invoice for at least that amount; credit note ' || (select id from pc_cn where notes = 'cn4') || ' does not',
  'CM-04: a reversal on a credit note that is ISSUED for less than the reversal (its lines edited down to 590 while still a draft) is refused at commit');
select is(left(pc.scenario_as('pc_bill', array[pc.r((select i1 from pc_ids), 'cn2', 500),
    $$ delete from public.credit_notes where notes = 'cn2' $$]), 6), '23503:',
  'CM-05: a draft credit note that has a reverse row cannot be DELETED: the ledger references it (23503), at the statement, before any commit');
select is(pc.scenario_as('pc_bill', array[pc.r((select i1 from pc_ids), 'cn1', 100)]),
  format('FN005: reverse_spend_drawdown: credit note %s has already reversed a drawdown', (select id from public.credit_notes where notes = 'cn1')),
  'CM-06: scenario control: a scenario whose reversal is refused by the function reports the function''s refusal, not the commit check''s');
select is(left(pc.try_as('pc_bill', $$ delete from public.credit_notes where notes = 'cn1' $$), 6), 'FN016:',
  'CM-07: after the commit, an ISSUED credit note with a reverse row cannot be deleted either (sealed, dom134: FN016)');
select is(left(pc.try_as('pc_bill', $$ update public.credit_notes set status = 'cancelled' where notes = 'cn1' $$), 6), 'FN015:',
  'CM-08: or cancelled, or edited (FN015): so the reversal cannot be undone after the commit');
select is(pc.try_as('pc_bill', $$ delete from public.spend_drawdown_ledger $$), '42501: permission denied for table spend_drawdown_ledger',
  'CM-09: and the ledger row itself is append-only: no seat deletes it');

-- ═════════ DR · a draw names its invoice ═════════
select is(pc.try_as('pc_bill', format('select public.draw_down_spend_authorisation(%L, %L, null, 1000)', (select acct from pc_ids), (select sa from pc_ids))),
  'FN002: draw_down_spend_authorisation: a draw must name the invoice it is for',
  'DR-01: a draw with no invoice is refused for a signed-in seat (FN002), whatever the amount');
select is(pc.try_as('pc_owner', format('select public.draw_down_spend_authorisation(%L, %L, null, 1000)', (select acct from pc_ids), (select sa from pc_ids))),
  'FN002: draw_down_spend_authorisation: a draw must name the invoice it is for',
  'DR-02: and for the account owner (invoices.admin) too');
select is(pc.probe_as(null, format('select public.draw_down_spend_authorisation(%L, %L, null, 1000)', (select acct from pc_ids), (select sa from pc_ids))),
  'FN002: draw_down_spend_authorisation: a draw must name the invoice it is for',
  'DR-03: and for the table owner: no seed, fixture or application path draws without an invoice, so none is let through');
select is(pc.probe_role('service_role', format('select public.draw_down_spend_authorisation(%L, %L, null, 1000)', (select acct from pc_ids), (select sa from pc_ids))),
  'FN002: draw_down_spend_authorisation: a draw must name the invoice it is for',
  'DR-03b: and for the service role');
select is(pc.probe_role('service_role', pc.d((select acct from pc_ids), (select sa from pc_ids), (select i3 from pc_ids), 1000)), 'ok',
  'DR-03c: control: the service role draws with an invoice of the authorisation''s customer, as it did');
select is(pc.try_as('pc_bill', pc.d((select acct from pc_ids), (select sa from pc_ids), (select i2 from pc_ids), 1000)),
  format('FN002: draw_down_spend_authorisation: invoice %s is not an invoice of the customer this spend authorisation is for', (select i2 from pc_ids)),
  'DR-04: an invoice of ANOTHER CUSTOMER (I2 is customer two''s, the authorisation customer one''s) is refused');
select is(pc.scenario_as('pc_bill', array[pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 1000),
                                        pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 1000)]),
  format('FN005: draw_down_spend_authorisation: invoice %s has already drawn on a spend authorisation', (select i4 from pc_ids)),
  'DR-05: a SECOND draw for the same draft invoice on the same authorisation is refused');
select is(pc.scenario_as(null, array[pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 1000),
    $$ update public.spend_authorisations set status = 'expired' where po_number = 'PC-PO-1' and account_id = (select acct from pc_ids) $$,
    $$ update public.spend_authorisations set status = 'active' where po_number = 'PC-PO-2' and account_id = (select acct from pc_ids) $$,
    pc.d((select acct from pc_ids), (select sa2 from pc_ids), (select i4 from pc_ids), 1000)]),
  format('FN005: draw_down_spend_authorisation: invoice %s has already drawn on a spend authorisation', (select i4 from pc_ids)),
  'DR-05b: and a second draw for the same invoice on ANOTHER authorisation of the customer (PO-1 expired, PO-2 active) is refused');
select is(pc.try_as('pc_bill', pc.d((select acct from pc_ids), (select sa from pc_ids), (select i1 from pc_ids), 1000)),
  format('FN002: draw_down_spend_authorisation: invoice %s is issued; only a draft invoice draws on a spend authorisation', (select i1 from pc_ids)),
  'DR-05c: an invoice that is already ISSUED is refused a draw, though it drew on this authorisation (I1, E2E-01) and the customer matches');
select is(pc.scenario_as(null, array[
    $$ update public.spend_authorisations set status = 'expired' where po_number = 'PC-PO-1' and account_id = (select acct from pc_ids) $$,
    $$ update public.spend_authorisations set status = 'active' where po_number = 'PC-PO-2' and account_id = (select acct from pc_ids) $$,
    pc.d((select acct from pc_ids), (select sa2 from pc_ids), (select i1 from pc_ids), 118000)]),
  format('FN002: draw_down_spend_authorisation: invoice %s is issued; only a draft invoice draws on a spend authorisation', (select i1 from pc_ids)),
  'DR-05d: and so is a draw of that issued invoice on the customer''s other authorisation once the first is superseded (the invoice would otherwise draw twice)');
select is(pc.try_as('pc_bill', pc.d((select acct from pc_ids), (select sa from pc_ids), (select i5 from pc_ids), 118000)),
  format('FN002: draw_down_spend_authorisation: invoice %s is issued; only a draft invoice draws on a spend authorisation', (select i5 from pc_ids)),
  'DR-05e: an old ISSUED invoice that never drew (I5) is refused a draw for its full total');
select is(pc.try_as('pc_owner', pc.d((select other from pc_ids), (select sa_x from pc_ids), (select i1 from pc_ids), 1000)),
  format('FN002: draw_down_spend_authorisation: invoice %s is not on account %s', (select i1 from pc_ids), (select other from pc_ids)),
  'DR-06: an invoice of ANOTHER ACCOUNT, named with that account''s own authorisation (which names this customer): refused by the account rule alone');
select is(pc.probe_as('pc_bill', pc.d((select acct from pc_ids), (select sa from pc_ids), (select i3 from pc_ids), 1000)), 'ok',
  'DR-07: control: the same call with an invoice of the authorisation''s customer that has not drawn is admitted');
select throws_ok($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
    select account_id, spend_authorisation_id, customer_invoice_id, 'draw', 1, 0 from public.spend_drawdown_ledger
     where direction = 'draw' and customer_invoice_id = (select i1 from pc_ids) $$,
  '23505', null, 'DR-08: under the function, the table refuses a second draw row for one invoice on one authorisation (unique index), even to the table owner');
select throws_ok($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
    select account_id, (select sa2 from pc_ids), customer_invoice_id, 'draw', 1, 0 from public.spend_drawdown_ledger
     where direction = 'draw' and customer_invoice_id = (select i1 from pc_ids) $$,
  '23505', null, 'DR-08b: nor a second draw row for that invoice on ANOTHER authorisation (the index spans all of them), even to the table owner');
select is(pc.probe_role('service_role', format($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
    values (%L, %L, null, 'draw', 1000, 0) $$, (select acct from pc_ids), (select sa from pc_ids))),
  '42501: permission denied for table spend_drawdown_ledger',
  'DR-08c: the service role holds no INSERT on the ledger since dom186: a direct draw row is refused at the privilege, before any constraint');
select throws_ok(format($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
    values (%L, %L, null, 'draw', 1000, 0) $$, (select acct from pc_ids), (select sa from pc_ids)),
  '23514', null, 'DR-08e: a new draw row with no invoice is refused by the check constraint, even to the table owner');
select is(left(pc.scenario_as(null, array[
    $$ alter table public.spend_drawdown_ledger drop constraint spend_drawdown_ledger_draw_names_invoice $$,
    format($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
      values (%L, %L, null, 'draw', 1000, 0) $$, (select acct from pc_ids), (select sa from pc_ids))]), 6), 'FN005:',
  'DR-08d: and with that constraint out of the way the commit check still refuses a draw row with no invoice: it covers every draw row');
select is(public.spend_authorisation_balance_paise((select sa from pc_ids)), 500000 - 118000 + 1180::bigint,
  'DR-09: and the balance is exactly what the two admitted calls left (E2E-01 and E2E-02): no refused call and no control moved it');

-- ═════════ AC · a ledger row stands on an authorisation of its own account ═════════
-- Written directly, as the table owner, so that no function check stands in front: an ISSUED invoice (I5, which has not drawn) and an issued
-- credit note are named, the customer matches, and only the account of the authorisation differs from the control. PC-PO-X is on ANOTHER
-- account and names customer one, exactly as PC-PO-1 does on this one.
select is(pc.scenario_as(null, array[
    format($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
      values (%L, %L, %L, 'draw', 1000, 0) $$, (select acct from pc_ids), (select sa_x from pc_ids), (select i5 from pc_ids))]),
  format('FN005: spend_drawdown_ledger: a draw of 1000 paise by invoice %s must stand on an issued invoice of the authorisation''s customer for at least that amount; the invoice does not', (select i5 from pc_ids)),
  'AC-01: a draw row naming ANOTHER ACCOUNT''S authorisation (same customer, an issued invoice of this account) is refused at commit');
select is(pc.scenario_as(null, array[
    format($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
      values (%L, %L, %L, 'draw', 1000, 0) $$, (select acct from pc_ids), (select sa from pc_ids), (select i5 from pc_ids))]),
  'P0001: pc_ok', 'AC-02: control for AC-01: the same row on this account''s own authorisation passes');
select is(pc.scenario_as(null, array[
    format($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, credit_note_id, direction, amount_paise, balance_after_paise)
      values (%L, %L, %L, (select id from pc_cn where notes = 'cn2'), 'reverse', 500, 0) $$, (select acct from pc_ids), (select sa_x from pc_ids), (select i1 from pc_ids)),
    $$ set local session_replication_role = replica $$,
    $$ update public.credit_notes set status = 'issued', credit_note_number = 'PC/CRN/26-27/00015', financial_year = '2026-27',
              credit_note_date = current_date, issued_at = now() where notes = 'cn2' $$,
    $$ set local session_replication_role = origin $$]),
  'FN005: spend_drawdown_ledger: a reversal of 500 paise on invoice ' || (select i1 from pc_ids) || ' must stand on an issued credit note of that invoice for at least that amount; credit note ' || (select id from pc_cn where notes = 'cn2') || ' does not',
  'AC-03: a reverse row naming ANOTHER ACCOUNT''S authorisation (an issued credit note of this account''s invoice) is refused at commit');
select is(pc.scenario_as(null, array[
    format($$ insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, credit_note_id, direction, amount_paise, balance_after_paise)
      values (%L, %L, %L, (select id from pc_cn where notes = 'cn2'), 'reverse', 500, 0) $$, (select acct from pc_ids), (select sa from pc_ids), (select i1 from pc_ids)),
    $$ set local session_replication_role = replica $$,
    $$ update public.credit_notes set status = 'issued', credit_note_number = 'PC/CRN/26-27/00016', financial_year = '2026-27',
              credit_note_date = current_date, issued_at = now() where notes = 'cn2' $$,
    $$ set local session_replication_role = origin $$]),
  'P0001: pc_ok', 'AC-04: control for AC-03: the same row on this account''s own authorisation passes');

-- ═════════ GR · who may write the ledger and run the commit checks ═════════
select is(has_table_privilege('service_role', 'public.spend_drawdown_ledger', 'INSERT') or has_any_column_privilege('service_role', 'public.spend_drawdown_ledger', 'INSERT'), false,
  'GR-01: service_role holds no INSERT on the ledger, at table or column level (the two functions write it as their owner)');
-- service_role is not asserted here: GRANT-BRIDGE.sql ends by granting EXECUTE on every routine in the schema to service_role on purpose
-- (the platform's own default), after the migrations have run, so a clean-room database always shows it. dom186 revokes it from service_role
-- as well, and that holds where nothing re-grants it.
select is((select count(*)::int from unnest(array['public.spend_drawdown_ledger_check_reverse()', 'public.spend_drawdown_ledger_check_draw()']) f,
                                    unnest(array['public', 'anon', 'authenticated']) r
            where has_function_privilege(r, f, 'EXECUTE')), 0,
  'GR-02: neither commit-check function is executable by public, anon or authenticated (the triggers still fire: the CM, DC and AC cases)');

-- ═════════ DC · a draw does not outlive its invoice ═════════
-- the issue of I4, as invoiceService.issue does it: after the draw, in the same transaction
select is(pc.scenario_as('pc_bill', array[pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 118000),
    $$ update public.customer_invoices set status = 'issued', invoice_number = 'PC/INV/26-27/00004', financial_year = '2026-27',
              invoice_date = current_date, issued_at = now() where notes = 'I4' $$]),
  'P0001: pc_ok', 'DC-01: control, the app flow: a draw of the invoice''s grand total, then the invoice issued in the same transaction, passes the commit check');
select is(pc.scenario_as('pc_bill', array[pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 118000)]),
  format('FN005: spend_drawdown_ledger: a draw of 118000 paise by invoice %s must stand on an issued invoice of the authorisation''s customer for at least that amount; the invoice does not', (select i4 from pc_ids)),
  'DC-02: a draw on an invoice left a DRAFT is refused when the transaction commits');
select is(pc.scenario_as('pc_bill', array[pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 118000),
    $$ update public.customer_invoices set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Pc' where notes = 'I4' $$]),
  format('FN005: spend_drawdown_ledger: a draw of 118000 paise by invoice %s must stand on an issued invoice of the authorisation''s customer for at least that amount; the invoice does not', (select i4 from pc_ids)),
  'DC-03: a draw on an invoice that is then CANCELLED in the same transaction is refused at commit');
select is(pc.scenario_as('pc_bill', array[pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 118000),
    $$ update public.customer_invoices set billing_customer_id = (select id from public.customer_relationships where customer_code = 'PC-2') where notes = 'I4' $$,
    $$ update public.customer_invoices set status = 'issued', invoice_number = 'PC/INV/26-27/00004', financial_year = '2026-27',
              invoice_date = current_date, issued_at = now() where notes = 'I4' $$]),
  format('FN005: spend_drawdown_ledger: a draw of 118000 paise by invoice %s must stand on an issued invoice of the authorisation''s customer for at least that amount; the invoice does not', (select i4 from pc_ids)),
  'DC-04: a draw on an invoice that is then RE-POINTED to another customer and issued is refused at commit: it drained customer one''s authorisation for customer two');
select is(pc.scenario_as('pc_bill', array[pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 118001),
    $$ update public.customer_invoices set status = 'issued', invoice_number = 'PC/INV/26-27/00004', financial_year = '2026-27',
              invoice_date = current_date, issued_at = now() where notes = 'I4' $$]),
  format('FN005: spend_drawdown_ledger: a draw of 118001 paise by invoice %s must stand on an issued invoice of the authorisation''s customer for at least that amount; the invoice does not', (select i4 from pc_ids)),
  'DC-05: a draw of more than the invoice is for (118001 against 118000), on an invoice that is issued, is refused at commit');
select is(pc.scenario_as(null, array[
    $$ insert into public.tenant_config (account_id, key, value) values ((select acct from pc_ids), 'invoice.drawdown_basis', '"taxable_value"')
         on conflict (account_id, key) do update set value = '"taxable_value"' $$,
    pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 118000),
    $$ update public.customer_invoices set status = 'issued', invoice_number = 'PC/INV/26-27/00004', financial_year = '2026-27',
              invoice_date = current_date, issued_at = now() where notes = 'I4' $$]),
  format('FN005: spend_drawdown_ledger: a draw of 118000 paise by invoice %s must stand on an issued invoice of the authorisation''s customer for at least that amount; the invoice does not', (select i4 from pc_ids)),
  'DC-06: on a tenant whose invoices draw their TAXABLE value, a draw of the grand total (118000 against 100000) is refused at commit');
select is(pc.scenario_as(null, array[
    $$ insert into public.tenant_config (account_id, key, value) values ((select acct from pc_ids), 'invoice.drawdown_basis', '"taxable_value"')
         on conflict (account_id, key) do update set value = '"taxable_value"' $$,
    pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 100000),
    $$ update public.customer_invoices set status = 'issued', invoice_number = 'PC/INV/26-27/00004', financial_year = '2026-27',
              invoice_date = current_date, issued_at = now() where notes = 'I4' $$]),
  'P0001: pc_ok', 'DC-07: control: on that tenant a draw of the taxable value (100000) passes');
-- the account clause cannot be reached by an ordinary statement (an issued invoice cannot move), so the end state is written with triggers off
select is(pc.scenario_as(null, array[pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 1000),
    $$ set local session_replication_role = replica $$,
    $$ update public.customer_invoices set status = 'issued', invoice_number = 'PC/INV/26-27/00004', financial_year = '2026-27',
              invoice_date = current_date, issued_at = now(), account_id = (select other from pc_ids) where notes = 'I4' $$,
    $$ set local session_replication_role = origin $$]),
  format('FN005: spend_drawdown_ledger: a draw of 1000 paise by invoice %s must stand on an issued invoice of the authorisation''s customer for at least that amount; the invoice does not', (select i4 from pc_ids)),
  'DC-08: a draw whose invoice is issued on ANOTHER ACCOUNT by commit (written with triggers off, so only the account clause can refuse it) is refused');
select is(pc.scenario_as(null, array[pc.d((select acct from pc_ids), (select sa from pc_ids), (select i4 from pc_ids), 1000),
    $$ set local session_replication_role = replica $$,
    $$ update public.customer_invoices set status = 'issued', invoice_number = 'PC/INV/26-27/00004', financial_year = '2026-27',
              invoice_date = current_date, issued_at = now() where notes = 'I4' $$,
    $$ set local session_replication_role = origin $$]),
  'P0001: pc_ok', 'DC-09: control for DC-08: the same end state without the account moved passes');

-- ═════════ CM, continued · the credit note of a reverse row cannot be another invoice's or another account's at commit ═════════
-- The seal and the issue checks stop an ordinary statement reaching these end states (an issued note cannot move, and a note moved
-- before it is issued must pass the issue checks for ITS invoice), so they are written with triggers off. Only the clause named can refuse.
select is(pc.scenario_as(null, array[pc.r((select i1 from pc_ids), 'cn2', 500),
    $$ set local session_replication_role = replica $$,
    $$ update public.credit_notes set status = 'issued', credit_note_number = 'PC/CRN/26-27/00012', financial_year = '2026-27',
              credit_note_date = current_date, issued_at = now(), customer_invoice_id = (select i3 from pc_ids) where notes = 'cn2' $$,
    $$ set local session_replication_role = origin $$]),
  'FN005: spend_drawdown_ledger: a reversal of 500 paise on invoice ' || (select i1 from pc_ids) || ' must stand on an issued credit note of that invoice for at least that amount; credit note ' || (select id from pc_cn where notes = 'cn2') || ' does not',
  'CM-10: a reversal whose credit note is issued for ANOTHER INVOICE by commit (I3) is refused');
select is(pc.scenario_as(null, array[pc.r((select i1 from pc_ids), 'cn2', 500),
    $$ set local session_replication_role = replica $$,
    $$ update public.credit_notes set status = 'issued', credit_note_number = 'PC/CRN/26-27/00013', financial_year = '2026-27',
              credit_note_date = current_date, issued_at = now(), account_id = (select other from pc_ids) where notes = 'cn2' $$,
    $$ set local session_replication_role = origin $$]),
  'FN005: spend_drawdown_ledger: a reversal of 500 paise on invoice ' || (select i1 from pc_ids) || ' must stand on an issued credit note of that invoice for at least that amount; credit note ' || (select id from pc_cn where notes = 'cn2') || ' does not',
  'CM-11: a reversal whose credit note is issued on ANOTHER ACCOUNT by commit is refused');
select is(pc.scenario_as(null, array[pc.r((select i1 from pc_ids), 'cn2', 500),
    $$ set local session_replication_role = replica $$,
    $$ update public.credit_notes set status = 'issued', credit_note_number = 'PC/CRN/26-27/00014', financial_year = '2026-27',
              credit_note_date = current_date, issued_at = now() where notes = 'cn2' $$,
    $$ set local session_replication_role = origin $$]),
  'P0001: pc_ok', 'CM-12: control for CM-10 and CM-11: the same end state with the note on the same invoice and account passes');

select * from finish();
ROLLBACK;
