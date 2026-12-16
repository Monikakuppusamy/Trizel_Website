-- dom144 · TRZ-197 · 1A-FIN-016, 1A-IAM-015, GAP-S11 · a PO's ceiling is changed only by the seat that manages POs, and the
-- drawdown ledger is written only by the two functions that keep it.
--
-- THE RULE. A spend authorisation (a blanket PO) is the customer's spend ceiling, and purchase_orders.manage governs it
-- (spendAuthService.PERMISSION). Issuing an invoice draws it down and a credit note restores it, and those two acts belong
-- to the seat that issues (invoices.create or invoices.admin), through draw_down_spend_authorisation (dom014) and
-- reverse_spend_drawdown (dom017). Before this file both functions were SECURITY INVOKER, so dom122 had to admit the issuing
-- seat to UPDATE spend_authorisations and to INSERT into spend_drawdown_ledger directly, and nothing checked those rows:
-- fin_write_gates.test.sql SA-UP-06 and DL-IN-07 pinned the billing specialist as admitted to both.
--
-- THE DESIGN, CHOSEN AFTER READING THE FUNCTION BODIES AND THE LEDGER. The two functions become SECURITY DEFINER with their
-- own checks, and the direct privileges they needed are withdrawn. The alternative, triggers on the two tables, was weighed
-- and rejected: a trigger runs as the same seat whether the write comes from the function or from a direct statement, so it
-- cannot tell the two apart without trusting a session setting the caller can set too. A definer function can.
--
--   draw_down_spend_authorisation, reverse_spend_drawdown
--     * SECURITY DEFINER, search_path ''. Each checks, before it reads anything, that the caller holds invoices.create or
--       invoices.admin on the account (public.trz_may_see), the set invoiceService.CREATE_PERMISSIONS and
--       creditNoteService.CREATE_PERMISSIONS assert. An API caller (anon or authenticated) without it, or without a user
--       id at all, gets 42501: the check reads coalesce(trz_may_see(...), false), because trz_may_see is null when
--       auth.uid() is. The service role and owner sessions (the demo seeds, test fixtures) are admitted explicitly, by
--       current_setting('role'), which a SECURITY DEFINER body still reads as the caller's role.
--     * Each checks that the invoice it is given is on that account (FN002), and the reverse that the credit note, when
--       given, is a credit note of that invoice on that account. As definers they no longer have RLS to do that for them.
--     * The reverse's cap is now per authorisation: a reversal gives back at most what THIS invoice drew from THIS
--       authorisation (FN005). Before, it was the invoice's net draw across every authorisation, so an invoice that drew on
--       one PO could restore balance to another.
--     * Every other line of both bodies is dom014's and dom017's, unchanged: the row lock, the balance, the events, the
--       status flips at zero and back, the FN001, FN002, FN004 and FN005 refusals.
--   spend_authorisations_write_gate_update (dom122)
--     * now purchase_orders.manage only. The issuing seat no longer UPDATEs an authorisation itself: the flip to exhausted
--       and back happens inside the definer functions.
--   spend_drawdown_ledger
--     * INSERT is revoked from authenticated, so no seat writes a ledger row directly, in either direction, and only the
--       two functions do. It was already append-only (no UPDATE or DELETE privilege or policy, dom014 and dom122), and it is
--       now written by no seat at all, which is the same convention one command further: dom014's permissive INSERT policy
--       (tenant isolation) and dom122's INSERT gate are dropped, because with no privilege they decide nothing, and the
--       write-gate census (writeGates.integration.test.ts) reads an INSERT policy on this table as a promise that a seat may
--       insert. The SELECT policy is unchanged.
--
-- WHAT IS UNCHANGED. Issuing an invoice still draws the PO down, and a full or partial credit note still restores it, for
-- the same seats as before (invoiceService.issue and creditNoteService call the same two functions with the same arguments).
-- A seat holding purchase_orders.manage still creates, edits, supersedes and deletes authorisations directly.
-- invoice_net_drawn_paise stays SECURITY INVOKER: it only reads, and creditNoteService uses it for its own message.
--
-- REVERSE. Generated (domestic/scripts/generate-reverse.py). This file creates nothing of its own, so its per-file reverse
-- drops nothing: the two functions and the policies are dom014's, dom017's and dom122's, and come off with those files'
-- reverses; the INSERT privilege is not granted back (a reverse may be wrong only toward too little access). To return to
-- the state before this file on a live database: re-run dom014's and dom017's definitions of the two functions and dom122's
-- spend_authorisations_write_gate_update and spend_drawdown_ledger_write_gate_insert, dom014's spend_drawdown_ledger_insert_policy,
-- then `grant insert on public.spend_drawdown_ledger to authenticated`.

create or replace function public.draw_down_spend_authorisation(
  p_account_id uuid,
  p_spend_authorisation_id uuid,
  p_customer_invoice_id uuid,
  p_amount_paise bigint,
  p_correlation_id uuid default null,
  p_source text default 'web'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sa            public.spend_authorisations%rowtype;
  v_authorised    bigint;
  v_before        bigint;
  v_after         bigint;
  v_ledger_id     uuid;
  v_pct_before    numeric;
  v_pct_after     numeric;
  v_drawn_ev      bigint;
  v_threshold_ev  bigint;
  v_exhausted_ev  bigint;
  v_behaviour     text;
  v_trigger       jsonb;
begin
  -- TRZ-197 · this function runs as its owner, so it checks the caller itself, first, before it reads anything.
  -- An API caller (anon or authenticated) must hold the permission; trz_may_see is null with no auth.uid(), and coalesce
  -- makes that a refusal. The service role and owner sessions (seeds, fixtures) are admitted on purpose, not by accident.
  if current_setting('role', true) in ('anon', 'authenticated')
     and not coalesce(public.trz_may_see(p_account_id, array['invoices.create','invoices.admin']), false) then
    raise exception 'draw_down_spend_authorisation: drawing down a spend authorisation needs invoices.create or invoices.admin on account %', p_account_id
      using errcode = '42501';
  end if;
  if p_customer_invoice_id is not null
     and not exists (select 1 from public.customer_invoices ci where ci.id = p_customer_invoice_id and ci.account_id = p_account_id) then
    raise exception 'draw_down_spend_authorisation: invoice % is not on account %', p_customer_invoice_id, p_account_id
      using errcode = 'FN002';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'draw_down_spend_authorisation: amount must be a positive number of paise (got %)', p_amount_paise
      using errcode = 'FN004';
  end if;

  select * into v_sa from public.spend_authorisations
   where id = p_spend_authorisation_id and account_id = p_account_id
   for update;
  if not found then
    raise exception 'draw_down_spend_authorisation: spend authorisation % not visible on account %', p_spend_authorisation_id, p_account_id
      using errcode = 'FN002';
  end if;
  if v_sa.status <> 'active' then
    raise exception 'Spend authorisation % (PO %) is %; it cannot be drawn down. Billing is held until a new authorisation is entered (ASM-07).',
      v_sa.id, v_sa.po_number, v_sa.status
      using errcode = 'FN001';
  end if;

  v_authorised := round(v_sa.authorised_amount * 100)::bigint;
  v_before := public.spend_authorisation_balance_paise(v_sa.id);
  v_after  := v_before - p_amount_paise;

  insert into public.spend_drawdown_ledger
    (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise, correlation_id, created_by)
  values (p_account_id, v_sa.id, p_customer_invoice_id, 'draw', p_amount_paise, v_after, p_correlation_id, auth.uid())
  returning id into v_ledger_id;

  -- The invoice NUMBER is deliberately absent: it is assigned after this draw, because a draw
  -- that is refused must not burn a sequence number (Indian invoice numbering is gapless per FY).
  -- Consumers that want it join public.customer_invoices on invoice_id, which now exists.
  v_trigger := case when p_customer_invoice_id is null then null
                    else jsonb_build_object('invoice_id', p_customer_invoice_id) end;

  v_drawn_ev := public.emit_domain_event(p_account_id, 'spend_authorisation', v_sa.id, 'PO_CONSUMED',
    jsonb_build_object('spend_authorisation_id', v_sa.id, 'customer_id', v_sa.customer_id,
                       'po_number', v_sa.po_number, 'invoice_id', p_customer_invoice_id,
                       'amount', round(p_amount_paise / 100.0, 2),
                       'consumed_total', round((v_authorised - v_after) / 100.0, 2),
                       'remaining', round(v_after / 100.0, 2), 'currency', 'INR',
                       'amount_paise', p_amount_paise, 'balance_before_paise', v_before,
                       'balance_after_paise', v_after, 'ledger_id', v_ledger_id),
    p_source, null, p_correlation_id);

  -- consumption percentage before and after this draw; the alert fires on the crossing only
  v_pct_before := ((v_authorised - v_before)::numeric * 100) / v_authorised;
  v_pct_after  := ((v_authorised - v_after)::numeric * 100) / v_authorised;
  if v_pct_before < v_sa.alert_threshold_pct and v_pct_after >= v_sa.alert_threshold_pct then
    v_threshold_ev := public.emit_domain_event(p_account_id, 'spend_authorisation', v_sa.id, 'SPEND_THRESHOLD_REACHED',
      jsonb_build_object('spend_authorisation_id', v_sa.id, 'customer_id', v_sa.customer_id,
                         'po_number', v_sa.po_number,
                         'authorised_amount', round(v_authorised / 100.0, 2),
                         'consumed_amount', round((v_authorised - v_after) / 100.0, 2),
                         'consumed_pct', round(v_pct_after, 2),
                         'threshold_pct', v_sa.alert_threshold_pct, 'currency', 'INR',
                         'triggered_by', v_trigger,
                         'alert_threshold_pct', v_sa.alert_threshold_pct, 'balance_after_paise', v_after),
      p_source, null, p_correlation_id);
  end if;

  if v_after <= 0 then
    update public.spend_authorisations set status = 'exhausted', updated_at = now() where id = v_sa.id;
    -- ASM-07 label for the alert copy; the behaviour itself is enforced by invoiceService.issue().
    select coalesce((select value #>> '{}' from public.tenant_config
                      where account_id = p_account_id and key = 'po.exhaustion_behaviour'),
                    'continue_hold_billing') into v_behaviour;
    v_exhausted_ev := public.emit_domain_event(p_account_id, 'spend_authorisation', v_sa.id, 'SPEND_EXHAUSTED',
      jsonb_build_object('spend_authorisation_id', v_sa.id, 'customer_id', v_sa.customer_id,
                         'po_number', v_sa.po_number,
                         'authorised_amount', round(v_authorised / 100.0, 2),
                         'consumed_amount', round((v_authorised - v_after) / 100.0, 2),
                         'consumed_pct', round(v_pct_after, 2), 'currency', 'INR',
                         'behaviour', v_behaviour, 'triggered_by', v_trigger,
                         'balance_after_paise', v_after),
      p_source, null, p_correlation_id);
  end if;

  return jsonb_build_object(
    'ledger_id', v_ledger_id,
    'po_number', v_sa.po_number,
    'authorised_paise', v_authorised,
    'balance_before_paise', v_before,
    'balance_after_paise', v_after,
    'consumed_pct', round(v_pct_after, 2),
    'threshold_event_id', v_threshold_ev,
    'exhausted_event_id', v_exhausted_ev,
    'drawn_event_id', v_drawn_ev,
    'status_after', case when v_after <= 0 then 'exhausted' else 'active' end);
end $$;
comment on function public.draw_down_spend_authorisation(uuid, uuid, uuid, bigint, uuid, text) is
  'FIN-05 · ASM-05 drawdown at invoice issue. Appends the ledger row, emits PO_CONSUMED / SPEND_THRESHOLD_REACHED / SPEND_EXHAUSTED (docs/event-contracts.md payloads, customer_id included), flips status at zero. FN001 = refused (not active). TRZ-197 (dom144): SECURITY DEFINER; needs invoices.create or invoices.admin on the account, checked first.';
grant execute on function public.draw_down_spend_authorisation(uuid, uuid, uuid, bigint, uuid, text) to authenticated, service_role;

create or replace function public.reverse_spend_drawdown(
  p_account_id uuid,
  p_spend_authorisation_id uuid,
  p_customer_invoice_id uuid,
  p_credit_note_id uuid,
  p_amount_paise bigint,
  p_correlation_id uuid default null,
  p_source text default 'web'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sa          public.spend_authorisations%rowtype;
  v_authorised  bigint;
  v_drawn       bigint;
  v_before      bigint;
  v_after       bigint;
  v_ledger_id   uuid;
  v_reactivated boolean := false;
  v_blocked_by  uuid;
  v_event       bigint;
begin
  -- TRZ-197 · this function runs as its owner, so it checks the caller itself, first, before it reads anything.
  -- The permission is creditNoteService.CREATE_PERMISSIONS, the service that calls it. As in the draw, an API caller
  -- without the permission, or without a user id, is refused; the service role and owner sessions are admitted.
  if current_setting('role', true) in ('anon', 'authenticated')
     and not coalesce(public.trz_may_see(p_account_id, array['invoices.create','invoices.admin']), false) then
    raise exception 'reverse_spend_drawdown: reversing a drawdown needs invoices.create or invoices.admin on account %', p_account_id
      using errcode = '42501';
  end if;
  if not exists (select 1 from public.customer_invoices ci where ci.id = p_customer_invoice_id and ci.account_id = p_account_id) then
    raise exception 'reverse_spend_drawdown: invoice % is not on account %', p_customer_invoice_id, p_account_id
      using errcode = 'FN002';
  end if;
  if p_credit_note_id is not null
     and not exists (select 1 from public.credit_notes cn
                      where cn.id = p_credit_note_id and cn.account_id = p_account_id and cn.customer_invoice_id = p_customer_invoice_id) then
    raise exception 'reverse_spend_drawdown: credit note % is not a credit note of invoice % on account %', p_credit_note_id, p_customer_invoice_id, p_account_id
      using errcode = 'FN002';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'reverse_spend_drawdown: amount must be a positive number of paise (got %)', p_amount_paise
      using errcode = 'FN004';
  end if;

  select * into v_sa from public.spend_authorisations
   where id = p_spend_authorisation_id and account_id = p_account_id
   for update;
  if not found then
    raise exception 'reverse_spend_drawdown: spend authorisation % not visible on account %', p_spend_authorisation_id, p_account_id
      using errcode = 'FN002';
  end if;

  -- A reversal can never give back more than this invoice took FROM THIS AUTHORISATION. Without this cap the
  -- ledger's own balance becomes an opinion, and a credit note raised twice would inflate the PO. TRZ-197: counted
  -- per authorisation, so an invoice that drew on one PO cannot restore balance to another.
  v_drawn := coalesce((select sum(case l.direction when 'draw' then l.amount_paise else -l.amount_paise end)
                         from public.spend_drawdown_ledger l
                        where l.customer_invoice_id = p_customer_invoice_id
                          and l.spend_authorisation_id = v_sa.id), 0);
  if p_amount_paise > v_drawn then
    raise exception 'reverse_spend_drawdown: invoice % has % paise outstanding against PO %; % paise cannot be reversed',
      p_customer_invoice_id, v_drawn, v_sa.po_number, p_amount_paise
      using errcode = 'FN005';
  end if;

  v_authorised := round(v_sa.authorised_amount * 100)::bigint;
  v_before := public.spend_authorisation_balance_paise(v_sa.id);
  v_after  := v_before + p_amount_paise;

  insert into public.spend_drawdown_ledger
    (account_id, spend_authorisation_id, customer_invoice_id, credit_note_id, direction, amount_paise,
     balance_after_paise, correlation_id, created_by)
  values (p_account_id, v_sa.id, p_customer_invoice_id, p_credit_note_id, 'reverse', p_amount_paise,
          v_after, p_correlation_id, auth.uid())
  returning id into v_ledger_id;

  -- An authorisation that went `exhausted` comes back only if it can: one ACTIVE per customer is a
  -- unique index, and quietly violating it is worse than leaving the old PO exhausted and saying so.
  if v_sa.status = 'exhausted' and v_after > 0 then
    select sa2.id into v_blocked_by from public.spend_authorisations sa2
     where sa2.account_id = p_account_id and sa2.customer_id = v_sa.customer_id
       and sa2.status = 'active' and sa2.id <> v_sa.id limit 1;
    if v_blocked_by is null and v_sa.expiry_date >= (now() at time zone 'Asia/Kolkata')::date then
      update public.spend_authorisations set status = 'active', updated_at = now() where id = v_sa.id;
      v_reactivated := true;
    end if;
  end if;

  v_event := public.emit_domain_event(p_account_id, 'spend_authorisation', v_sa.id, 'PO_CREDIT_RESTORED',
    jsonb_build_object('spend_authorisation_id', v_sa.id, 'customer_id', v_sa.customer_id,
                       'po_number', v_sa.po_number, 'invoice_id', p_customer_invoice_id,
                       'credit_note_id', p_credit_note_id,
                       'amount', round(p_amount_paise / 100.0, 2),
                       'consumed_total', round((v_authorised - v_after) / 100.0, 2),
                       'remaining', round(v_after / 100.0, 2), 'currency', 'INR',
                       'amount_paise', p_amount_paise, 'balance_before_paise', v_before,
                       'balance_after_paise', v_after, 'ledger_id', v_ledger_id,
                       'reactivated', v_reactivated,
                       'still_exhausted_because', case when v_blocked_by is not null then v_blocked_by end),
    p_source, null, p_correlation_id);

  return jsonb_build_object(
    'ledger_id', v_ledger_id,
    'po_number', v_sa.po_number,
    'authorised_paise', v_authorised,
    'balance_before_paise', v_before,
    'balance_after_paise', v_after,
    'reversed_paise', p_amount_paise,
    'net_drawn_before_paise', v_drawn,
    'reactivated', v_reactivated,
    'blocked_by_active_authorisation', v_blocked_by,
    'restored_event_id', v_event,
    'status_after', (select status::text from public.spend_authorisations where id = v_sa.id));
end $$;
comment on function public.reverse_spend_drawdown(uuid, uuid, uuid, uuid, bigint, uuid, text) is
  'FIN-1B · the credit note''s effect on the blanket PO. Appends a `reverse` row (014), capped at what the invoice actually drew (FN005), and returns an exhausted authorisation to active only when the one-active-per-customer index permits it. TRZ-197 (dom144): SECURITY DEFINER; needs invoices.create or invoices.admin on the account, checked first; the cap is per authorisation.';
grant execute on function public.reverse_spend_drawdown(uuid, uuid, uuid, uuid, bigint, uuid, text) to authenticated, service_role;
revoke execute on function public.draw_down_spend_authorisation(uuid, uuid, uuid, bigint, uuid, text) from public, anon;
revoke execute on function public.reverse_spend_drawdown(uuid, uuid, uuid, uuid, bigint, uuid, text) from public, anon;

-- ── spend_authorisations: UPDATE is purchase_orders.manage only (was manage | invoices.create | invoices.admin, dom122) ──
drop policy if exists "spend_authorisations_write_gate_update" on public.spend_authorisations;
create policy "spend_authorisations_write_gate_update" on public.spend_authorisations
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['purchase_orders.manage'])))
  with check ((select public.trz_may_see(account_id, array['purchase_orders.manage'])));

-- ── spend_drawdown_ledger: no seat inserts directly; the two definer functions above write it ──
revoke insert on table public.spend_drawdown_ledger from authenticated;
drop policy if exists "spend_drawdown_ledger_write_gate_insert" on public.spend_drawdown_ledger;
drop policy if exists "spend_drawdown_ledger_insert_policy" on public.spend_drawdown_ledger;
