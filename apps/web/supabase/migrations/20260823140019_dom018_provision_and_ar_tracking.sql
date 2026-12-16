-- 018 · FIN-10 · provision entries and AR tracking (docs/01 §15, client scope §15.1)
--
--   provision_entries        the submission tracker: one row per invoice, created when it is ISSUED
--   invoice_receipts         append-only money received against an invoice; partial payment is rows
--   ar_ageing_bucket()       the one definition of the client's ageing brackets
--   provision_submission_status()  the client's vocabulary, computed rather than stored
--   ar_provision_register    the per-customer view that replaces Broekman's Excel tracker
--
-- ── WHAT THE CLIENT ASKED FOR, AND WHERE THIS DIFFERS ────────────────────────────────────────────
-- The client's own brief (docs/trizel_lsp_domestic_scope.md §15.1) proposes ONE flat table carrying
-- invoice_number, invoice_date, lr_numbers[], invoice_amount, submission_status, submission_date,
-- courier_date, payment_date and a generated days_outstanding. docs/01 Appendix A already records
-- that the client's DDL is reference-only. Three differences, each with a reason:
--
--  1 · NOTHING ABOUT THE INVOICE IS COPIED HERE. invoice_number, invoice_date, lr_numbers and
--      invoice_amount live in customer_invoices (013) and are read through the register view below.
--      A tracker holding its own copy of an invoice's amount is how a tracker and an invoice start
--      to disagree, and the tracker always loses that argument in front of a customer.
--
--  2 · PAYMENT IS NOT A COLUMN, IT IS ROWS. A single payment_date and a single amount cannot say
--      "they paid 60% in August and the rest in October", which is the ordinary case in Indian
--      domestic freight AR. public.invoice_receipts is append-only, one row per receipt, so partial
--      payment is representable, a bounced cheque is a `reversal` row rather than an edit, and
--      payment_date is DERIVED: the date the balance actually reached zero.
--
--  3 · submission_status IS COMPUTED, NOT SET. The client's four states mix two different kinds of
--      fact: PENDING/SUBMITTED/COURIERED are acts an operator performs and records, PAID is a
--      consequence of money arriving. Storing PAID as a settable status would let someone mark an
--      invoice paid with a balance outstanding. So `submission_state` holds only the recorded acts,
--      and public.provision_submission_status() derives the reported status from the state, the
--      credit notes and the receipts. A fifth value, CREDITED, exists because credit notes exist
--      (017) and the client's tracker had no concept of one: an invoice reversed in full is not
--      PAID and is not PENDING, and an operator must not chase it.
--
-- ── PO UTILISATION IS READ FROM THE LEDGER, NEVER RESTATED ───────────────────────────────────────
-- The register carries the blanket PO's authorised / consumed / remaining beside each invoice,
-- because that is the question the finance seat asks in the same breath. Every one of those numbers
-- comes from public.spend_authorisation_balance_paise() (014), which sums the append-only ledger.
-- There is no second copy of a PO balance in this file, so this view and the PO Utilisation report
-- cannot disagree.
--
-- RANGE ORDER (rule 9): references 001 spend authorisations, 011/012 charge attributes and lines,
-- 013 customer invoices, 014 the drawdown ledger and 017 credit notes — all LOWER. The register is
-- a VIEW and therefore resolves its columns NOW, so it deliberately reads none of them from a
-- higher range.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1 · THE TRACKER
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.provision_entries (
  id                    uuid primary key default extensions.uuid_generate_v4(),
  account_id            uuid not null references public.accounts(id) on delete cascade,
  customer_invoice_id   uuid not null references public.customer_invoices(id) on delete cascade,
  billing_customer_id   uuid not null references public.customer_relationships(id),
  -- the RECORDED ACTS only (see 3 above)
  submission_state      text not null default 'pending' check (submission_state in ('pending','submitted','couriered')),
  submission_date       date,
  submission_reference  text,          -- the customer's own acknowledgement: portal ticket, receiving stamp
  courier_date          date,
  courier_vendor        text,
  courier_reference     text,          -- the courier's docket number, which is what gets chased
  -- the credit terms this invoice was issued on, resolved once at issue rather than re-read later
  credit_days           int check (credit_days is null or credit_days between 0 and 365),
  due_date              date,
  notes                 text,
  created_by            uuid references auth.users(id),
  created_at            timestamptz not null default now(),
  last_modified         timestamptz not null default now(),
  constraint provision_entries_one_per_invoice unique (account_id, customer_invoice_id),
  -- an act that has happened has a date; a date without the act is a typo, not a state
  constraint provision_entries_submitted_shape check (
    submission_state = 'pending' or submission_date is not null),
  constraint provision_entries_couriered_shape check (
    submission_state <> 'couriered' or courier_date is not null),
  constraint provision_entries_courier_after_submission check (
    courier_date is null or submission_date is null or courier_date >= submission_date)
);
comment on table public.provision_entries is
  'FIN-10 · the per-customer submission tracker that replaces Broekman''s Excel (docs/01 §15). Holds ONLY the recorded acts; the invoice''s own facts stay in customer_invoices and the reported status is derived by public.provision_submission_status(). One row per invoice, created when it is issued.';
comment on column public.provision_entries.submission_state is
  'pending | submitted | couriered — acts an operator performs. PAID and CREDITED are NOT here: they are consequences of receipts and credit notes and are derived, so nobody can mark an invoice paid while it is outstanding.';
comment on column public.provision_entries.due_date is
  'invoice_date + credit_days, resolved at issue from config key ar.credit_days (customer scope, then tenant, default 30). Ageing itself follows the client brief and is measured from invoice_date, not from here.';

create index if not exists provision_entries_account_customer_idx on public.provision_entries (account_id, billing_customer_id, due_date);
create index if not exists provision_entries_account_state_idx    on public.provision_entries (account_id, submission_state);

alter table public.provision_entries enable row level security;
create policy "provision_entries_select_policy" on public.provision_entries
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "provision_entries_insert_policy" on public.provision_entries
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "provision_entries_update_policy" on public.provision_entries
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "provision_entries_delete_policy" on public.provision_entries
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.provision_entries to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2 · THE RECEIPTS · append-only, exactly as the drawdown ledger (014)
--
-- SELECT and INSERT policies only, and no UPDATE/DELETE grant: the documented exception in
-- docs/isolation-convention.md §2 for a financial control. A cheque that bounces is a `reversal`
-- row, not an edited `receipt` row, for the same reason a credit note is not an edited invoice.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.invoice_receipts (
  id                    uuid primary key default extensions.uuid_generate_v4(),
  account_id            uuid not null references public.accounts(id) on delete cascade,
  customer_invoice_id   uuid not null references public.customer_invoices(id),
  direction             text not null default 'receipt' check (direction in ('receipt','reversal')),
  receipt_date          date not null,
  amount_paise          bigint not null check (amount_paise > 0),
  method                text not null check (method in ('neft','rtgs','imps','upi','cheque','cash','tds','adjustment','other')),
  reference             text,          -- UTR, cheque number, the thing the customer quotes back
  remarks               text,
  correlation_id        uuid,
  created_by            uuid references auth.users(id),
  created_at            timestamptz not null default now()
);
comment on table public.invoice_receipts is
  'FIN-10 · append-only money received against a customer invoice. Partial payment is several rows; a bounced cheque is a `reversal` row. paid = sum(receipt) - sum(reversal), never a stored column.';
create index if not exists invoice_receipts_account_invoice_idx on public.invoice_receipts (account_id, customer_invoice_id, receipt_date);

alter table public.invoice_receipts enable row level security;
create policy "invoice_receipts_select_policy" on public.invoice_receipts
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "invoice_receipts_insert_policy" on public.invoice_receipts
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
-- deliberately NO update/delete policies and NO update/delete grants: append-only
grant select, insert on table public.invoice_receipts to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3 · THE ARITHMETIC, IN ONE PLACE
-- ─────────────────────────────────────────────────────────────────────────────

-- The client's ageing brackets (§19.2). Migration 041's rpt_ageing_bucket() delegates to this, so
-- the report and the tracker cannot drift into two sets of brackets.
create or replace function public.ar_ageing_bucket(p_days integer)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_days is null then 'not-issued'
    when p_days <= 30   then '0-30'
    when p_days <= 60   then '31-60'
    when p_days <= 90   then '61-90'
    else '90+'
  end
$$;
comment on function public.ar_ageing_bucket(integer) is
  'FIN-10 · the ONE definition of the client scope §19.2 ageing brackets. public.rpt_ageing_bucket() calls this.';
grant execute on function public.ar_ageing_bucket(integer) to authenticated, service_role;

create or replace function public.invoice_paid_paise(p_customer_invoice_id uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(case r.direction when 'receipt' then r.amount_paise else -r.amount_paise end), 0)::bigint
    from public.invoice_receipts r where r.customer_invoice_id = p_customer_invoice_id
$$;
grant execute on function public.invoice_paid_paise(uuid) to authenticated, service_role;

-- What is still owed: the face value, less what has been credited (017), less what has been paid.
-- A draft owes nothing (it has not been raised) and a cancelled invoice owes nothing.
create or replace function public.invoice_outstanding_paise(p_customer_invoice_id uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select case when ci.status <> 'issued' then 0::bigint
              else greatest(0, ci.grand_total_paise
                               - public.invoice_credited_paise(ci.id)
                               - public.invoice_paid_paise(ci.id))::bigint end
    from public.customer_invoices ci where ci.id = p_customer_invoice_id
$$;
grant execute on function public.invoice_outstanding_paise(uuid) to authenticated, service_role;

-- The client's vocabulary, plus CREDITED. PURE: every input is passed in, so a caller that has
-- already fetched the row does not pay for four more queries, and a test can compute the same
-- answer from the same five numbers without calling this function at all.
create or replace function public.provision_submission_status(
  p_invoice_status    text,
  p_submission_state  text,
  p_grand_total_paise bigint,
  p_credited_paise    bigint,
  p_paid_paise        bigint
) returns text language sql immutable set search_path = '' as $$
  select case
    when p_invoice_status = 'cancelled' then 'CANCELLED'
    when p_invoice_status <> 'issued'   then 'PENDING'
    when coalesce(p_credited_paise, 0) >= p_grand_total_paise then 'CREDITED'
    when coalesce(p_credited_paise, 0) + coalesce(p_paid_paise, 0) >= p_grand_total_paise then 'PAID'
    when p_submission_state = 'couriered' then 'COURIERED'
    when p_submission_state = 'submitted' then 'SUBMITTED'
    else 'PENDING'
  end
$$;
comment on function public.provision_submission_status(text, text, bigint, bigint, bigint) is
  'FIN-10 · the client scope §15.1 vocabulary. PENDING/SUBMITTED/COURIERED come from the recorded act; PAID from receipts covering the balance; CREDITED from a credit note reversing it in full; CANCELLED from the invoice. Immutable and total: every input is an argument.';
grant execute on function public.provision_submission_status(text, text, bigint, bigint, bigint) to authenticated, service_role;

-- The date the balance actually reached zero: the latest receipt, but only once nothing is owed.
-- Null while any balance stands, which is what makes it safe to print on a statement.
create or replace function public.invoice_payment_date(p_customer_invoice_id uuid)
returns date language sql stable security invoker set search_path = '' as $$
  select case when public.invoice_outstanding_paise(p_customer_invoice_id) = 0
                and public.invoice_paid_paise(p_customer_invoice_id) > 0
              then (select max(r.receipt_date) from public.invoice_receipts r
                     where r.customer_invoice_id = p_customer_invoice_id and r.direction = 'receipt')
         end
$$;
grant execute on function public.invoice_payment_date(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4 · THE GUARD ON RECEIPTS
-- Money cannot arrive against an invoice nobody has raised, and more money cannot arrive than is
-- owed. Both are cross-table sums, so both are a trigger rather than a CHECK.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.invoice_receipts_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_inv record; v_paid bigint; v_receivable bigint;
begin
  select ci.account_id, ci.status::text as status, ci.invoice_number, ci.grand_total_paise, ci.invoice_date
    into v_inv from public.customer_invoices ci where ci.id = new.customer_invoice_id;
  if not found then
    raise exception 'invoice_receipts: invoice % does not exist', new.customer_invoice_id using errcode = 'FN010';
  end if;
  if v_inv.account_id <> new.account_id then
    raise exception 'invoice_receipts: invoice % belongs to another account', new.customer_invoice_id using errcode = 'FN010';
  end if;
  if v_inv.status <> 'issued' then
    raise exception 'invoice_receipts: invoice % is %; money is only received against an ISSUED invoice',
      coalesce(v_inv.invoice_number, new.customer_invoice_id::text), v_inv.status using errcode = 'FN010';
  end if;
  if new.receipt_date < v_inv.invoice_date then
    raise exception 'invoice_receipts: receipt dated % predates invoice % dated %',
      new.receipt_date, v_inv.invoice_number, v_inv.invoice_date using errcode = 'FN010';
  end if;

  v_paid := public.invoice_paid_paise(new.customer_invoice_id);
  if new.direction = 'reversal' then
    if new.amount_paise > v_paid then
      raise exception 'invoice_receipts: % paise has been received against invoice %; % paise cannot be reversed',
        v_paid, v_inv.invoice_number, new.amount_paise using errcode = 'FN012';
    end if;
  else
    v_receivable := v_inv.grand_total_paise - public.invoice_credited_paise(new.customer_invoice_id) - v_paid;
    if new.amount_paise > v_receivable then
      raise exception 'invoice_receipts: % paise is owed on invoice % (face % less credits less receipts); % paise cannot be received',
        v_receivable, v_inv.invoice_number, v_inv.grand_total_paise, new.amount_paise using errcode = 'FN011';
    end if;
  end if;
  return new;
end $$;
comment on function public.invoice_receipts_guard() is
  'FIN-10 · FN010 = not an issued invoice or a receipt dated before it · FN011 = more than is owed · FN012 = reversing more than was received.';

drop trigger if exists invoice_receipts_guard on public.invoice_receipts;
create trigger invoice_receipts_guard
  before insert on public.invoice_receipts
  for each row execute function public.invoice_receipts_guard();

-- ─────────────────────────────────────────────────────────────────────────────
-- 5 · THE TRACKER ROW APPEARS WHEN THE INVOICE IS ISSUED
--
-- In the DATABASE and not in invoiceService, because the seed, a future service, an import and a
-- correction typed into psql all issue invoices, and a tracker with holes in it is worse than no
-- tracker. `pending` is the honest opening state: issuing an invoice is not submitting it.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.provision_entry_for_issued_invoice()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_days int;
begin
  -- ar.credit_days, resolved the way configService resolves a customer-scoped key:
  -- customer:<id>:<key>, then <key>, then the registry default.
  select coalesce(
    (select (value #>> '{}')::int from public.tenant_config
      where account_id = new.account_id and key = 'customer:' || new.billing_customer_id::text || ':ar.credit_days'),
    (select (value #>> '{}')::int from public.tenant_config
      where account_id = new.account_id and key = 'ar.credit_days'),
    30) into v_days;

  insert into public.provision_entries
    (account_id, customer_invoice_id, billing_customer_id, submission_state, credit_days, due_date, created_by)
  values (new.account_id, new.id, new.billing_customer_id, 'pending', v_days,
          new.invoice_date + v_days, auth.uid())
  on conflict (account_id, customer_invoice_id) do nothing;
  return null;
end $$;
comment on function public.provision_entry_for_issued_invoice() is
  'FIN-10 · every issued invoice gets a tracker row, whatever path issued it. ON CONFLICT DO NOTHING is safe HERE and only here: the conflict target is the exact thing being asserted (one entry per invoice), which is the wave-1 lesson stated the right way round.';

drop trigger if exists provision_entry_for_issued_invoice on public.customer_invoices;
create trigger provision_entry_for_issued_invoice
  after insert or update of status on public.customer_invoices
  for each row when (new.status = 'issued')
  execute function public.provision_entry_for_issued_invoice();

-- ─────────────────────────────────────────────────────────────────────────────
-- 6 · THE REGISTER · what the finance seat actually opens
--
-- security_invoker = true, deliberately and non-negotiably: without it this view runs as its owner
-- and hands every tenant's AR to any signed-in session. The customer portal's sweep
-- (migrations/tests/portal_projection.test.sql) probes every relation in `public` as a customer and
-- would catch it, which is the point of having the sweep.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace view public.ar_provision_register with (security_invoker = true) as
select
  ci.account_id,
  ci.id                                   as customer_invoice_id,
  ci.invoice_number,
  ci.invoice_date,
  ci.kind::text                           as invoice_kind,
  ci.status::text                         as invoice_status,
  ci.financial_year,
  cr.id                                   as customer_id,
  cr.customer_code::text                  as customer_code,
  cr.customer_name::text                  as customer_name,
  lrs.lr_count,
  lrs.lr_numbers,
  ci.grand_total_paise,
  ci.taxable_paise,
  ci.total_tax_paise,
  ci.disbursement_paise,
  money.credited_paise,
  money.paid_paise,
  case when ci.status <> 'issued' then 0::bigint
       else greatest(0, ci.grand_total_paise - money.credited_paise - money.paid_paise)::bigint end as outstanding_paise,
  pe.submission_state,
  public.provision_submission_status(ci.status::text, coalesce(pe.submission_state, 'pending'),
                                     ci.grand_total_paise, money.credited_paise, money.paid_paise) as submission_status,
  pe.submission_date,
  pe.submission_reference,
  pe.courier_date,
  pe.courier_vendor,
  pe.courier_reference,
  public.invoice_payment_date(ci.id)      as payment_date,
  pe.credit_days,
  pe.due_date,
  pe.notes,
  case when ci.status = 'issued' and ci.invoice_date is not null
       then greatest(0, ((now() at time zone 'Asia/Kolkata')::date - ci.invoice_date))::int end     as days_outstanding,
  case when ci.status = 'issued' and pe.due_date is not null
       then greatest(0, ((now() at time zone 'Asia/Kolkata')::date - pe.due_date))::int end         as days_overdue,
  public.ar_ageing_bucket(
    case when ci.status = 'issued' and ci.invoice_date is not null
         then greatest(0, ((now() at time zone 'Asia/Kolkata')::date - ci.invoice_date))::int end)  as ageing_bucket,
  money.receipt_count,
  money.last_receipt_date,
  money.credit_note_count,
  -- the blanket PO, alongside. Every figure here is the LEDGER's (014), not a second copy.
  ci.spend_authorisation_id,
  ci.po_reference,
  sa.status::text                                             as po_status,
  round(sa.authorised_amount * 100)::bigint                   as po_authorised_paise,
  case when sa.id is null then null
       else round(sa.authorised_amount * 100)::bigint
            - public.spend_authorisation_balance_paise(sa.id) end as po_consumed_paise,
  case when sa.id is null then null
       else public.spend_authorisation_balance_paise(sa.id) end   as po_remaining_paise,
  public.invoice_net_drawn_paise(ci.id)                       as po_drawn_by_this_invoice_paise,
  ci.issued_at,
  ci.created_at
from public.customer_invoices ci
join public.customer_relationships cr on cr.id = ci.billing_customer_id
left join public.provision_entries pe on pe.customer_invoice_id = ci.id
left join public.spend_authorisations sa on sa.id = ci.spend_authorisation_id
cross join lateral (
  select public.invoice_credited_paise(ci.id) as credited_paise,
         public.invoice_paid_paise(ci.id)     as paid_paise,
         (select count(*)::int from public.invoice_receipts r where r.customer_invoice_id = ci.id)    as receipt_count,
         (select max(r.receipt_date) from public.invoice_receipts r
           where r.customer_invoice_id = ci.id and r.direction = 'receipt')                          as last_receipt_date,
         (select count(*)::int from public.credit_notes cn
           where cn.customer_invoice_id = ci.id and cn.status = 'issued')                            as credit_note_count
) money
left join lateral (
  select count(*)::int as lr_count,
         array_remove(array_agg(hr.lr_number order by hr.lr_number), null) as lr_numbers
    from public.invoice_lr_links il join public.house_records hr on hr.id = il.house_record_id
   where il.customer_invoice_id = ci.id
) lrs on true;

comment on view public.ar_provision_register is
  'FIN-10 · the submission tracker a finance seat opens, per customer: submission lifecycle, ageing, outstanding balance and the blanket PO alongside. security_invoker, so a caller sees exactly its own tenant. Every PO figure is derived from the append-only drawdown ledger, never restated here.';
grant select on public.ar_provision_register to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7 · BACKFILL · every invoice ISSUED before this migration existed
--
-- Zero rows on a clean-room build, because migrations run before the seed. Not zero on a live
-- tenant, and an AR tracker that starts empty on the day it ships would silently exclude every
-- invoice already outstanding — the one population it exists to chase. Idempotent by the same
-- unique constraint the trigger relies on.
-- ─────────────────────────────────────────────────────────────────────────────
insert into public.provision_entries
  (account_id, customer_invoice_id, billing_customer_id, submission_state, credit_days, due_date)
select ci.account_id, ci.id, ci.billing_customer_id, 'pending', 30, ci.invoice_date + 30
  from public.customer_invoices ci
 where ci.status = 'issued'
   and not exists (select 1 from public.provision_entries pe where pe.customer_invoice_id = ci.id)
on conflict (account_id, customer_invoice_id) do nothing;
