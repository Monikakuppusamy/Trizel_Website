-- 014 · FIN-05 · spend drawdown ledger (docs/01 §12, docs/05 §6.2 Migration 4)
--
-- APPEND-ONLY. A financial control: rows are never updated or deleted, so the table gets
-- SELECT and INSERT policies only (the documented exception in docs/isolation-convention.md §2,
-- same as domain_events). Corrections are new rows with direction = 'reverse' (credit notes,
-- FIN-1B). The balance is derived: authorised - sum(draw) + sum(reverse). balance_after_paise
-- on each row is the snapshot the statement prints, never the source of truth.
--
-- ASM-05 (docs/14): an invoice ISSUED consumes the authorisation. The trigger is the config
-- key po.consumption_trigger = invoice_issued; the service refuses any other value rather
-- than guessing 'accepted' or 'paid' (Q-08).
--
-- Events (emit_domain_event, same transaction), published against docs/event-contracts.md
-- (TRZ-SVC, the wave-1 catalogue). Every payload carries customer_id: the notification engine
-- resolves recipients by customer, and without it the spend alert to the customer's finance
-- contact cannot be addressed and is written as a `skipped` dispatch. Contract money fields are
-- INR numbers with currency stated; the exact *_paise integers ride alongside (payloads are open).
--   PO_CONSUMED               every draw
--   SPEND_THRESHOLD_REACHED   the draw that takes consumption from below alert_threshold_pct to at/above it
--   SPEND_EXHAUSTED           the draw that takes the balance to zero or below; status -> exhausted
-- An exhausted (or expired/superseded) authorisation refuses further draws with SQLSTATE FN001.
-- ASM-07: operations continue, billing is held: the refusal stops the INVOICE, not the shipment.

create table if not exists public.spend_drawdown_ledger (
  id                      uuid primary key default extensions.uuid_generate_v4(),
  account_id              uuid not null references public.accounts(id) on delete cascade,
  spend_authorisation_id  uuid not null references public.spend_authorisations(id),
  customer_invoice_id     uuid references public.customer_invoices(id),
  direction               text not null default 'draw' check (direction in ('draw','reverse')),
  amount_paise            bigint not null check (amount_paise > 0),
  balance_after_paise     bigint not null,
  correlation_id          uuid,
  created_by              uuid references auth.users(id),
  created_at              timestamptz not null default now()
);
comment on table public.spend_drawdown_ledger is
  'FIN-05 · append-only drawdown ledger of spend authorisations (blanket POs). Balance = authorised - draws + reversals; balance_after_paise is a printed snapshot.';
create index if not exists spend_drawdown_ledger_account_auth_idx on public.spend_drawdown_ledger (account_id, spend_authorisation_id, created_at);
create index if not exists spend_drawdown_ledger_account_invoice_idx on public.spend_drawdown_ledger (account_id, customer_invoice_id);

alter table public.spend_drawdown_ledger enable row level security;
create policy "spend_drawdown_ledger_select_policy" on public.spend_drawdown_ledger
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "spend_drawdown_ledger_insert_policy" on public.spend_drawdown_ledger
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
-- deliberately NO update/delete policies and NO update/delete grants: append-only
grant select, insert on table public.spend_drawdown_ledger to authenticated, service_role;

-- Derived balance, in paise, visible only through RLS (security invoker).
create or replace function public.spend_authorisation_balance_paise(p_spend_authorisation_id uuid)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select round(sa.authorised_amount * 100)::bigint
       - coalesce((select sum(case l.direction when 'draw' then l.amount_paise else -l.amount_paise end)
                   from public.spend_drawdown_ledger l where l.spend_authorisation_id = sa.id), 0)
  from public.spend_authorisations sa where sa.id = p_spend_authorisation_id
$$;
grant execute on function public.spend_authorisation_balance_paise(uuid) to authenticated, service_role;

-- The drawdown. Locks the authorisation row, appends the ledger row, emits the events, flips
-- the status at exhaustion. Returns the outcome as jsonb for the caller to record.
create or replace function public.draw_down_spend_authorisation(
  p_account_id uuid,
  p_spend_authorisation_id uuid,
  p_customer_invoice_id uuid,
  p_amount_paise bigint,
  p_correlation_id uuid default null,
  p_source text default 'web'
) returns jsonb
language plpgsql
security invoker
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
  'FIN-05 · ASM-05 drawdown at invoice issue. Appends the ledger row, emits PO_CONSUMED / SPEND_THRESHOLD_REACHED / SPEND_EXHAUSTED (docs/event-contracts.md payloads, customer_id included), flips status at zero. FN001 = refused (not active).';
grant execute on function public.draw_down_spend_authorisation(uuid, uuid, uuid, bigint, uuid, text) to authenticated, service_role;
