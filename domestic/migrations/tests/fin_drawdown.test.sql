-- ============================================================================
-- Migration 014 · draw_down_spend_authorisation: ledger, events, threshold, exhaustion, refusal
-- ============================================================================
-- ASM-05: an issued invoice consumes the PO. A 1,000 rupee authorisation (100,000 paise) with
-- the default 80% alert threshold is drawn four times as the authenticated owner:
--   500.00 -> 50%  (no alert)        350.00 -> 85%  (SPEND_THRESHOLD_REACHED, once)
--    50.00 -> 90%  (no second alert) 200.00 -> -100.00 (SPEND_EXHAUSTED, status exhausted)
-- then a fifth draw is refused with FN001, and the other account cannot touch it at all.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(31);

select tests.create_supabase_user('dd_a', 'dd_a@test.com');
select tests.create_supabase_user('dd_b', 'dd_b@test.com');
set local role postgres;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('dd_a'), tests.get_supabase_uid('dd_a'), 'Drawdown Cust', 'PGT-DD');
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
select tests.get_supabase_uid('dd_a'), id, 'PO-DD-1', 1000.00, current_date, current_date + 30, 80 from public.customer_relationships where customer_code='PGT-DD';
select set_config('test.sa', (select id::text from public.spend_authorisations where po_number='PO-DD-1'), true);
-- since dom186 a signed-in caller names the invoice a draw is for, and an invoice draws on an authorisation once: one draft invoice of the
-- authorisation's customer for each of the four draws, and a fifth for the draws that are refused
insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select tests.get_supabase_uid('dd_a'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 1000, 0, 0, 1000, 'dd-i' || n
  from public.customer_relationships cr, generate_series(1, 5) as g(n) where cr.customer_code = 'PGT-DD';
select set_config('test.i' || n, (select id::text from public.customer_invoices where notes = 'dd-i' || n), true) from generate_series(1, 5) as g(n);

select is(public.spend_authorisation_balance_paise(current_setting('test.sa')::uuid), 100000::bigint, 'BAL-00: balance starts at the authorised amount in paise');

-- as the owner
select makerkit.authenticate_as('dd_a');

select set_config('test.r1', public.draw_down_spend_authorisation(tests.get_supabase_uid('dd_a'), current_setting('test.sa')::uuid, current_setting('test.i1')::uuid, 50000, null, 'web')::text, true);
select is((current_setting('test.r1')::jsonb ->> 'balance_after_paise')::bigint, 50000::bigint, 'DRAW-01: 500.00 drawn -> balance 500.00');
select is(current_setting('test.r1')::jsonb ->> 'status_after', 'active', 'DRAW-02: still active');
select is((current_setting('test.r1')::jsonb ->> 'consumed_pct')::numeric, 50.00, 'DRAW-03: consumed 50%');
select is(current_setting('test.r1')::jsonb -> 'threshold_event_id', 'null'::jsonb, 'DRAW-04: no threshold event below 80%');
select is((select count(*)::int from public.domain_events where event_type='PO_CONSUMED'), 1, 'EV-01: PO_CONSUMED emitted for the draw (docs/event-contracts.md name)');
select is((select payload->>'customer_id' from public.domain_events where event_type='PO_CONSUMED'),
  (select customer_id::text from public.spend_authorisations where id=current_setting('test.sa')::uuid),
  'EV-01b: PO_CONSUMED carries customer_id · the engine routes by customer');
select is((select (payload->>'remaining')::numeric from public.domain_events where event_type='PO_CONSUMED'), 500.00,
  'EV-01c: PO_CONSUMED states remaining in INR (contract money is INR with currency stated)');
select is((select count(*)::int from public.spend_drawdown_ledger), 1, 'LEDGER-01: one ledger row');

select set_config('test.r2', public.draw_down_spend_authorisation(tests.get_supabase_uid('dd_a'), current_setting('test.sa')::uuid, current_setting('test.i2')::uuid, 35000, null, 'web')::text, true);
select is((current_setting('test.r2')::jsonb ->> 'balance_after_paise')::bigint, 15000::bigint, 'DRAW-05: 350.00 more -> balance 150.00');
select isnt(current_setting('test.r2')::jsonb -> 'threshold_event_id', 'null'::jsonb, 'DRAW-06: crossing 80% emits SPEND_THRESHOLD_REACHED');
select is((select count(*)::int from public.domain_events where event_type='SPEND_THRESHOLD_REACHED'), 1, 'EV-02: exactly one SPEND_THRESHOLD_REACHED so far');
select is((select (payload->>'consumed_pct')::numeric from public.domain_events where event_type='SPEND_THRESHOLD_REACHED'), 85.00, 'EV-03: the alert payload carries consumed_pct = 85');
select is((select (payload->>'threshold_pct')::int from public.domain_events where event_type='SPEND_THRESHOLD_REACHED'), 80, 'EV-04: and the threshold it crossed');
select is((select payload->>'customer_id' from public.domain_events where event_type='SPEND_THRESHOLD_REACHED'),
  (select customer_id::text from public.spend_authorisations where id=current_setting('test.sa')::uuid),
  'EV-04b: SPEND_THRESHOLD_REACHED carries customer_id · without it the finance-contact alert is written as skipped');
select is((select (payload->>'consumed_amount')::numeric from public.domain_events where event_type='SPEND_THRESHOLD_REACHED'), 850.00,
  'EV-04c: and the consumed amount in INR');

select set_config('test.r3', public.draw_down_spend_authorisation(tests.get_supabase_uid('dd_a'), current_setting('test.sa')::uuid, current_setting('test.i3')::uuid, 5000, null, 'web')::text, true);
select is((current_setting('test.r3')::jsonb ->> 'balance_after_paise')::bigint, 10000::bigint, 'DRAW-07: 50.00 more -> balance 100.00');
select is((select count(*)::int from public.domain_events where event_type='SPEND_THRESHOLD_REACHED'), 1, 'EV-05: no second alert once already above the threshold');

select set_config('test.r4', public.draw_down_spend_authorisation(tests.get_supabase_uid('dd_a'), current_setting('test.sa')::uuid, current_setting('test.i4')::uuid, 20000, null, 'web')::text, true);
select is((current_setting('test.r4')::jsonb ->> 'balance_after_paise')::bigint, (-10000)::bigint, 'DRAW-08: 200.00 more -> balance -100.00 (the invoice that overshoots is still drawn)');
select is(current_setting('test.r4')::jsonb ->> 'status_after', 'exhausted', 'DRAW-09: status flips to exhausted at zero or below');
select is((select status::text from public.spend_authorisations where id=current_setting('test.sa')::uuid), 'exhausted', 'DRAW-10: the row says exhausted');
select is((select count(*)::int from public.domain_events where event_type='SPEND_EXHAUSTED'), 1, 'EV-06: SPEND_EXHAUSTED emitted once');
select is((select payload->>'customer_id' from public.domain_events where event_type='SPEND_EXHAUSTED'),
  (select customer_id::text from public.spend_authorisations where id=current_setting('test.sa')::uuid),
  'EV-06b: SPEND_EXHAUSTED carries customer_id');
select is((select payload->>'behaviour' from public.domain_events where event_type='SPEND_EXHAUSTED'), 'continue_hold_billing',
  'EV-06c: and the ASM-07 behaviour label the alert copy needs');
select ok((select count(*)::int from public.domain_events
            where event_type in ('PO_CONSUMED','SPEND_THRESHOLD_REACHED','SPEND_EXHAUSTED') and payload->>'po_number' is null) = 0,
  'EV-07: every spend event carries po_number');
select is(public.spend_authorisation_balance_paise(current_setting('test.sa')::uuid), (-10000)::bigint, 'BAL-01: the derived balance agrees with the ledger');
select is((select count(*)::int from public.spend_drawdown_ledger where direction='draw'), 4, 'LEDGER-02: four draw rows, no stored balance needed');

select throws_ok(
  format($q$ select public.draw_down_spend_authorisation(%L, %L, %L, 100, null, 'web') $q$, tests.get_supabase_uid('dd_a'), current_setting('test.sa'), current_setting('test.i5')),
  'FN001', null, 'REFUSE-01: an exhausted authorisation refuses further drawdown (billing held, ASM-07)');
select throws_ok(
  format($q$ select public.draw_down_spend_authorisation(%L, %L, %L, 0, null, 'web') $q$, tests.get_supabase_uid('dd_a'), current_setting('test.sa'), current_setting('test.i5')),
  'FN004', null, 'REFUSE-02: a non-positive amount is refused');

-- the other account: since dom144 (TRZ-197) the function runs as its owner and checks the caller first, so another account is
-- refused by that check (42501) before it can look the authorisation up. Until dom144 the refusal was FN002, because RLS hid the row.
select makerkit.authenticate_as('dd_b');
select throws_ok(
  format($q$ select public.draw_down_spend_authorisation(%L, %L, null, 100, null, 'web') $q$, tests.get_supabase_uid('dd_a'), current_setting('test.sa')),
  '42501', null, 'NEG-01: another account cannot draw down this authorisation');
select is((select count(*)::int from public.spend_drawdown_ledger), 0, 'NEG-02: another account sees zero ledger rows');

select * from finish();
ROLLBACK;
