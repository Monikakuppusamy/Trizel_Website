-- 019 · P4 · the customer's finance view (docs/01 §17, client scope §16.4, proposal P4)
--
--   portal_invoices               invoice history with what is still owed on each
--   portal_credit_notes           the corrections raised against them
--   portal_spend_authorisations   the blanket PO: authorised, consumed, remaining
--   refresh_portal_finance()      the writer, called BY refresh_portal_projection (035)
--
-- ── THIS IS THE FIRST SELL-SIDE MONEY ON THE CUSTOMER SURFACE, AND IT ARGUES ITS OWN CASE ────────
-- ADR-013 §3 wrote the rule this file has to answer to, in advance and by name:
--
--     "charge lines and every monetary amount, sell-side included ... no amount column exists here.
--      So the claim a reviewer has to check is the simple one: the projection carries no monetary
--      column of any kind. When P4 is built it introduces sell-side money and has to argue its own
--      case then — it does not inherit this one."
--
-- The case, in four parts:
--
--  1 · IT IS THE CUSTOMER'S OWN INVOICE. Every paise projected here is a number Broekman has already
--      PRINTED AND SENT to this customer on a tax invoice under its own GSTIN. There is no
--      disclosure: the customer holds the paper. What the portal adds is arithmetic the customer
--      currently has to do by hand — what is still outstanding, how old it is, and how much of the
--      blanket PO is left — which is exactly the spreadsheet §15 says this platform replaces.
--
--  2 · ONLY SELL-SIDE, AND ONLY SETTLED SELL-SIDE. Nothing here is a cost, a buy rate, a vendor
--      name, a margin or a gross profit; those columns are not filtered out, they do not exist in
--      any table this file creates. And only ISSUED invoices are projected: a draft is Broekman's
--      working paper and a customer must never see a number that has not been raised.
--
--  3 · REVENUE MINUS COST IS STILL UNREACHABLE. Price on its own is not margin. `lr_charge_lines`,
--      `lr_cost_lines`, `rpt_gross_profit_report` and every relation carrying a cost column remain
--      empty for a customer session, because the customer holds no role on the LSP's account —
--      unchanged by this file, and asserted over the whole catalogue rather than over a list.
--
--  4 · THE PROOF MOVED WITH THE CLAIM. migrations/tests/portal_projection.test.sql no longer asserts
--      "no money column anywhere in the projection", which stopped being the claim the moment P4
--      existed. It now asserts two sharper things: no BUY-SIDE column on any portal_* relation at
--      all, and the money columns that do exist belong to exactly the three tables below and to no
--      other. A money column appearing on portal_shipments fails the suite on the day it appears.
--
-- ── ONE WRITER, AND IT IS STILL 035's ────────────────────────────────────────────────────────────
-- These tables get a SELECT policy and a SELECT grant and nothing else, exactly like 034's four:
-- INSERT/UPDATE/DELETE policies are ABSENT rather than `using (false)`. The writer is
-- public.refresh_portal_finance(), which is INVOKER and is called from inside
-- public.refresh_portal_projection() — a SECURITY DEFINER function, so the callee runs with the
-- definer's rights and can write. Called directly by a customer session it runs as that session and
-- the writes are refused, which is why this file adds no fourth definer function and ADR-013 §4's
-- "three doors" is still true.
--
-- RANGE ORDER (rule 9): the TABLES here reference only public.accounts, so they apply from empty
-- whatever 034+ later adds. refresh_portal_finance() is a FUNCTION and reads customer_invoices
-- (013), credit_notes (017), provision_entries (018), spend_authorisations (001) and the ledger
-- (014) — every one LOWER — plus public.portal_shipments and public.portal_documents (034), which
-- are HIGHER and therefore reachable only because a function body is resolved when it runs.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1 · INVOICE HISTORY
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.portal_invoices (
  id                          uuid primary key default extensions.uuid_generate_v4(),
  account_id                  uuid not null references public.accounts(id) on delete cascade,   -- THE CUSTOMER
  lsp_account_id              uuid not null references public.accounts(id) on delete cascade,
  customer_relationship_id    uuid not null,          -- no FK, by design (ADR-013 §3)
  source_customer_invoice_id  uuid not null,          -- no FK, by design
  invoice_number              text not null,
  invoice_date                date not null,
  financial_year              text,
  kind                        text not null,          -- individual | consolidated
  period_start                date,
  period_end                  date,
  lr_numbers                  text[] not null default '{}',
  po_number                   text,
  place_of_supply             text,
  currency                    char(3) not null default 'INR',
  taxable_paise               bigint not null default 0,
  disbursement_paise          bigint not null default 0,
  cgst_paise                  bigint not null default 0,
  sgst_paise                  bigint not null default 0,
  igst_paise                  bigint not null default 0,
  tax_total_paise             bigint not null default 0,
  invoice_total_paise         bigint not null default 0,
  credited_paise              bigint not null default 0,
  paid_paise                  bigint not null default 0,
  outstanding_paise           bigint not null default 0,
  status                      text not null,          -- the §15.1 vocabulary, the same word the carrier sees
  status_label                text not null,          -- the same fact in the customer's words
  submission_date             date,
  payment_date                date,
  due_date                    date,
  days_outstanding            int,
  ageing_bucket               text,
  issued_at                   timestamptz,
  projected_at                timestamptz not null default now(),
  created_at                  timestamptz not null default now(),
  unique (account_id, source_customer_invoice_id),
  constraint portal_invoices_totals_tie check (
    tax_total_paise = cgst_paise + sgst_paise + igst_paise
    and invoice_total_paise = taxable_paise + disbursement_paise + tax_total_paise),
  constraint portal_invoices_outstanding_tie check (
    outstanding_paise = greatest(0, invoice_total_paise - credited_paise - paid_paise))
);
comment on table public.portal_invoices is
  'P4 · the customer''s own invoice history, ISSUED invoices only. Every figure is one Broekman has already printed and sent under its own GSTIN. Deliberately absent: cost, buy rate, vendor, margin, gross profit — the columns do not exist. Written only by public.refresh_portal_finance().';
comment on column public.portal_invoices.outstanding_paise is
  'Face value less credit notes less receipts. Derived by the projector from customer_invoices, credit_notes (017) and invoice_receipts (018), never stored twice; the constraint above makes the arithmetic impossible to get wrong in transit.';

create index if not exists portal_invoices_account_date_idx   on public.portal_invoices (account_id, invoice_date desc);
create index if not exists portal_invoices_account_status_idx on public.portal_invoices (account_id, status, invoice_date desc);

alter table public.portal_invoices enable row level security;
create policy "portal_invoices_select_policy" on public.portal_invoices
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
-- NO insert/update/delete policy: absence, not "using (false)" (ADR-013 §4)
grant select on table public.portal_invoices to authenticated;
grant select, insert, update, delete on table public.portal_invoices to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2 · THE CORRECTIONS
-- A credit note is the customer's evidence that a charge came off. Showing the invoice without it
-- would leave the portal claiming money the customer no longer owes.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.portal_credit_notes (
  id                          uuid primary key default extensions.uuid_generate_v4(),
  account_id                  uuid not null references public.accounts(id) on delete cascade,
  lsp_account_id              uuid not null references public.accounts(id) on delete cascade,
  customer_relationship_id    uuid not null,          -- no FK, by design
  source_credit_note_id       uuid not null,          -- no FK, by design
  source_customer_invoice_id  uuid not null,          -- no FK, by design
  credit_note_number          text not null,
  credit_note_date            date not null,
  against_invoice_number      text not null,
  scope                       text not null,          -- full | partial
  reason                      text,
  currency                    char(3) not null default 'INR',
  taxable_paise               bigint not null default 0,
  tax_total_paise             bigint not null default 0,
  credit_total_paise          bigint not null default 0,
  issued_at                   timestamptz,
  projected_at                timestamptz not null default now(),
  created_at                  timestamptz not null default now(),
  unique (account_id, source_credit_note_id)
);
comment on table public.portal_credit_notes is
  'P4 · credit notes raised against this customer''s invoices (017), ISSUED only. The customer''s evidence that a charge came off, and the reason it did.';
create index if not exists portal_credit_notes_account_idx on public.portal_credit_notes (account_id, credit_note_date desc);
create index if not exists portal_credit_notes_invoice_idx on public.portal_credit_notes (account_id, source_customer_invoice_id);

alter table public.portal_credit_notes enable row level security;
create policy "portal_credit_notes_select_policy" on public.portal_credit_notes
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select on table public.portal_credit_notes to authenticated;
grant select, insert, update, delete on table public.portal_credit_notes to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3 · THE BLANKET PO
-- Client scope §16.4 asks for "current PO number, authorised value, remaining balance, utilisation
-- history and alerts". consumed and remaining are the LEDGER's numbers (014) computed by
-- public.spend_authorisation_balance_paise(), so this table, ar_provision_register (018) and the PO
-- Utilisation report cannot disagree — there is one sum and three readers of it.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.portal_spend_authorisations (
  id                              uuid primary key default extensions.uuid_generate_v4(),
  account_id                      uuid not null references public.accounts(id) on delete cascade,
  lsp_account_id                  uuid not null references public.accounts(id) on delete cascade,
  customer_relationship_id        uuid not null,      -- no FK, by design
  source_spend_authorisation_id   uuid not null,      -- no FK, by design
  po_number                       text not null,
  status                          text not null,      -- active | exhausted | expired | superseded
  status_label                    text not null,
  effective_date                  date,
  expiry_date                     date,
  currency                        char(3) not null default 'INR',
  authorised_paise                bigint not null default 0,
  consumed_paise                  bigint not null default 0,
  remaining_paise                 bigint not null default 0,
  utilisation_pct                 numeric(6,2) not null default 0,
  alert_threshold_pct             int,
  threshold_reached               boolean not null default false,
  invoice_count                   int not null default 0,
  last_drawdown_at                timestamptz,
  projected_at                    timestamptz not null default now(),
  created_at                      timestamptz not null default now(),
  unique (account_id, source_spend_authorisation_id),
  constraint portal_spend_authorisations_balance_tie check (
    remaining_paise = authorised_paise - consumed_paise)
);
comment on table public.portal_spend_authorisations is
  'P4 · the customer''s own blanket purchase order: authorised, consumed, remaining, and whether the alert threshold it set has been reached. consumed is the append-only drawdown ledger''s sum, never a second copy.';
create index if not exists portal_spend_authorisations_account_idx on public.portal_spend_authorisations (account_id, status, po_number);

alter table public.portal_spend_authorisations enable row level security;
create policy "portal_spend_authorisations_select_policy" on public.portal_spend_authorisations
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select on table public.portal_spend_authorisations to authenticated;
grant select, insert, update, delete on table public.portal_spend_authorisations to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4 · THE WORDS
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.portal_invoice_status_label(p_status text)
returns text language sql immutable set search_path = '' as $$
  select case p_status
    when 'PENDING'   then 'Issued'
    when 'SUBMITTED' then 'Submitted to you'
    when 'COURIERED' then 'Hard copy couriered'
    when 'PAID'      then 'Paid in full'
    when 'CREDITED'  then 'Reversed by credit note'
    when 'CANCELLED' then 'Cancelled'
    else p_status end
$$;
grant execute on function public.portal_invoice_status_label(text) to authenticated, service_role;

create or replace function public.portal_po_status_label(p_status text)
returns text language sql immutable set search_path = '' as $$
  select case p_status
    when 'active'     then 'Open'
    when 'exhausted'  then 'Fully drawn'
    when 'expired'    then 'Expired'
    when 'superseded' then 'Replaced by a later PO'
    else p_status end
$$;
grant execute on function public.portal_po_status_label(text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5 · THE WRITER
--
-- INVOKER, deliberately. Called from inside refresh_portal_projection() (SECURITY DEFINER) it runs
-- with the definer's rights and writes; called directly by a customer session it runs as that
-- session, which holds no write grant on any portal_* table, and the writes are refused. So the
-- projection still has exactly one effective writer and ADR-013 §4's count of definer functions is
-- unchanged at three.
--
-- The relationship check is NOT repeated here: this function grants no access it did not already
-- have (a caller who is not the customer and not the carrier's staff cannot write these tables
-- under its own rights, and cannot reach this function's arguments through the projector, which
-- checks first). It is stated rather than assumed because the difference matters to a reviewer.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.refresh_portal_finance(p_customer_relationship_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_cr        record;
  v_invoices  int := 0;
  v_notes     int := 0;
  v_pos       int := 0;
  v_docs      int := 0;
  v_today     date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select cr.id, cr.lsp_account_id, cr.customer_account_id
    into v_cr
    from public.customer_relationships cr
   where cr.id = p_customer_relationship_id;
  if not found then
    raise exception 'No such customer relationship.' using errcode = 'no_data_found';
  end if;
  if v_cr.lsp_account_id = v_cr.customer_account_id then
    raise exception 'A customer whose account is the LSP''s own account has no portal.' using errcode = 'insufficient_privilege';
  end if;

  /* ── invoices · ISSUED only ─────────────────────────────────────────────── */
  insert into public.portal_invoices (
    account_id, lsp_account_id, customer_relationship_id, source_customer_invoice_id,
    invoice_number, invoice_date, financial_year, kind, period_start, period_end, lr_numbers,
    po_number, place_of_supply, taxable_paise, disbursement_paise, cgst_paise, sgst_paise, igst_paise,
    tax_total_paise, invoice_total_paise, credited_paise, paid_paise, outstanding_paise,
    status, status_label, submission_date, payment_date, due_date, days_outstanding, ageing_bucket,
    issued_at, projected_at)
  select v_cr.customer_account_id, v_cr.lsp_account_id, v_cr.id, ci.id,
         ci.invoice_number, ci.invoice_date, ci.financial_year, ci.kind::text, ci.period_start, ci.period_end,
         coalesce(lrs.lr_numbers, '{}'), ci.po_reference, ci.place_of_supply,
         ci.taxable_paise, ci.disbursement_paise, ci.cgst_paise, ci.sgst_paise, ci.igst_paise,
         ci.total_tax_paise, ci.grand_total_paise,
         m.credited_paise, m.paid_paise,
         greatest(0, ci.grand_total_paise - m.credited_paise - m.paid_paise),
         st.status, public.portal_invoice_status_label(st.status),
         pe.submission_date, public.invoice_payment_date(ci.id), pe.due_date,
         greatest(0, v_today - ci.invoice_date)::int,
         public.ar_ageing_bucket(greatest(0, v_today - ci.invoice_date)::int),
         ci.issued_at, now()
    from public.customer_invoices ci
    left join public.provision_entries pe on pe.customer_invoice_id = ci.id
    cross join lateral (select public.invoice_credited_paise(ci.id) as credited_paise,
                               public.invoice_paid_paise(ci.id)     as paid_paise) m
    cross join lateral (select public.provision_submission_status(
                                 ci.status::text, coalesce(pe.submission_state, 'pending'),
                                 ci.grand_total_paise, m.credited_paise, m.paid_paise) as status) st
    left join lateral (
      select array_remove(array_agg(hr.lr_number order by hr.lr_number), null) as lr_numbers
        from public.invoice_lr_links il join public.house_records hr on hr.id = il.house_record_id
       where il.customer_invoice_id = ci.id
    ) lrs on true
   where ci.account_id = v_cr.lsp_account_id
     and ci.billing_customer_id = v_cr.id
     and ci.status = 'issued'
  on conflict (account_id, source_customer_invoice_id) do update set
    invoice_number = excluded.invoice_number, invoice_date = excluded.invoice_date,
    financial_year = excluded.financial_year, kind = excluded.kind,
    period_start = excluded.period_start, period_end = excluded.period_end,
    lr_numbers = excluded.lr_numbers, po_number = excluded.po_number,
    place_of_supply = excluded.place_of_supply,
    taxable_paise = excluded.taxable_paise, disbursement_paise = excluded.disbursement_paise,
    cgst_paise = excluded.cgst_paise, sgst_paise = excluded.sgst_paise, igst_paise = excluded.igst_paise,
    tax_total_paise = excluded.tax_total_paise, invoice_total_paise = excluded.invoice_total_paise,
    credited_paise = excluded.credited_paise, paid_paise = excluded.paid_paise,
    outstanding_paise = excluded.outstanding_paise, status = excluded.status,
    status_label = excluded.status_label, submission_date = excluded.submission_date,
    payment_date = excluded.payment_date, due_date = excluded.due_date,
    days_outstanding = excluded.days_outstanding, ageing_bucket = excluded.ageing_bucket,
    issued_at = excluded.issued_at, projected_at = now();
  get diagnostics v_invoices = row_count;

  -- an invoice that stopped being this customer's leaves the read model rather than being filtered
  delete from public.portal_invoices pi
   where pi.account_id = v_cr.customer_account_id and pi.customer_relationship_id = v_cr.id
     and not exists (select 1 from public.customer_invoices ci
                      where ci.id = pi.source_customer_invoice_id
                        and ci.account_id = v_cr.lsp_account_id
                        and ci.billing_customer_id = v_cr.id
                        and ci.status = 'issued');

  /* ── credit notes ───────────────────────────────────────────────────────── */
  insert into public.portal_credit_notes (
    account_id, lsp_account_id, customer_relationship_id, source_credit_note_id, source_customer_invoice_id,
    credit_note_number, credit_note_date, against_invoice_number, scope, reason,
    taxable_paise, tax_total_paise, credit_total_paise, issued_at, projected_at)
  select v_cr.customer_account_id, v_cr.lsp_account_id, v_cr.id, cn.id, cn.customer_invoice_id,
         cn.credit_note_number, cn.credit_note_date, ci.invoice_number, cn.scope, cn.reason,
         cn.taxable_paise, cn.total_tax_paise, cn.grand_total_paise, cn.issued_at, now()
    from public.credit_notes cn
    join public.customer_invoices ci on ci.id = cn.customer_invoice_id
   where cn.account_id = v_cr.lsp_account_id
     and cn.billing_customer_id = v_cr.id
     and cn.status = 'issued'
  on conflict (account_id, source_credit_note_id) do update set
    credit_note_number = excluded.credit_note_number, credit_note_date = excluded.credit_note_date,
    against_invoice_number = excluded.against_invoice_number, scope = excluded.scope, reason = excluded.reason,
    taxable_paise = excluded.taxable_paise, tax_total_paise = excluded.tax_total_paise,
    credit_total_paise = excluded.credit_total_paise, issued_at = excluded.issued_at, projected_at = now();
  get diagnostics v_notes = row_count;

  delete from public.portal_credit_notes pc
   where pc.account_id = v_cr.customer_account_id and pc.customer_relationship_id = v_cr.id
     and not exists (select 1 from public.credit_notes cn
                      where cn.id = pc.source_credit_note_id
                        and cn.account_id = v_cr.lsp_account_id and cn.status = 'issued');

  /* ── the blanket PO ─────────────────────────────────────────────────────── */
  insert into public.portal_spend_authorisations (
    account_id, lsp_account_id, customer_relationship_id, source_spend_authorisation_id,
    po_number, status, status_label, effective_date, expiry_date,
    authorised_paise, consumed_paise, remaining_paise, utilisation_pct,
    alert_threshold_pct, threshold_reached, invoice_count, last_drawdown_at, projected_at)
  select v_cr.customer_account_id, v_cr.lsp_account_id, v_cr.id, sa.id,
         sa.po_number, sa.status::text, public.portal_po_status_label(sa.status::text),
         sa.effective_date, sa.expiry_date,
         b.authorised, b.authorised - b.remaining, b.remaining,
         round(((b.authorised - b.remaining)::numeric * 100) / nullif(b.authorised, 0), 2),
         sa.alert_threshold_pct,
         (((b.authorised - b.remaining)::numeric * 100) / nullif(b.authorised, 0)) >= sa.alert_threshold_pct,
         l.invoice_count, l.last_drawdown_at, now()
    from public.spend_authorisations sa
    cross join lateral (select round(sa.authorised_amount * 100)::bigint as authorised,
                               public.spend_authorisation_balance_paise(sa.id) as remaining) b
    cross join lateral (
      select count(distinct d.customer_invoice_id)::int as invoice_count, max(d.created_at) as last_drawdown_at
        from public.spend_drawdown_ledger d where d.spend_authorisation_id = sa.id
    ) l
   where sa.account_id = v_cr.lsp_account_id and sa.customer_id = v_cr.id
  on conflict (account_id, source_spend_authorisation_id) do update set
    po_number = excluded.po_number, status = excluded.status, status_label = excluded.status_label,
    effective_date = excluded.effective_date, expiry_date = excluded.expiry_date,
    authorised_paise = excluded.authorised_paise, consumed_paise = excluded.consumed_paise,
    remaining_paise = excluded.remaining_paise, utilisation_pct = excluded.utilisation_pct,
    alert_threshold_pct = excluded.alert_threshold_pct, threshold_reached = excluded.threshold_reached,
    invoice_count = excluded.invoice_count, last_drawdown_at = excluded.last_drawdown_at, projected_at = now();
  get diagnostics v_pos = row_count;

  delete from public.portal_spend_authorisations pa
   where pa.account_id = v_cr.customer_account_id and pa.customer_relationship_id = v_cr.id
     and not exists (select 1 from public.spend_authorisations sa
                      where sa.id = pa.source_spend_authorisation_id
                        and sa.account_id = v_cr.lsp_account_id and sa.customer_id = v_cr.id);

  /* ── the credit note as a DOCUMENT, beside the tax invoice on the shipment ─────────────────────
     035's shipment loop rebuilds portal_documents for every shipment and then calls this function,
     so these rows are written after that DELETE and survive it. A credit note that has been rendered
     (documentService, kind 'credit_note') binds to its bytes; one that has not says so, in the same
     voice 037 uses for the other kinds. */
  insert into public.portal_documents (account_id, portal_shipment_id, kind, title, available,
                                       unavailable_reason, source_document_id, source_reference,
                                       content_type, byte_size, issued_at)
  select v_cr.customer_account_id, ps.id, 'credit_note',
         'Credit note ' || cn.credit_note_number,
         d.id is not null,
         case when d.id is null then 'Credit note ' || cn.credit_note_number
                                     || ' has been raised against invoice ' || ci.invoice_number
                                     || '. Its printable copy has not been prepared yet.' end,
         d.id, cn.credit_note_number, d.content_type, d.byte_size, cn.issued_at
    from public.credit_notes cn
    join public.customer_invoices ci on ci.id = cn.customer_invoice_id
    -- through the credit note's OWN lines, not through invoice_lr_links: a FULL reversal releases
    -- those links so the shipment can be re-billed, and joining through them would make the credit
    -- note disappear from the portal at exactly the moment it matters most.
    join (select distinct cnl.credit_note_id, cnl.house_record_id from public.credit_note_lines cnl) k
      on k.credit_note_id = cn.id
    join public.portal_shipments ps on ps.source_house_record_id = k.house_record_id
                                   and ps.account_id = v_cr.customer_account_id
    left join lateral (
      select x.id, x.content_type, x.byte_size
        from public.lr_documents x
       where x.account_id = v_cr.lsp_account_id and x.house_record_id = k.house_record_id
         and x.kind = 'credit_note' and x.document_number = cn.credit_note_number
         and x.withdrawn_at is null
       order by x.generated_at desc limit 1
    ) d on true
   where cn.account_id = v_cr.lsp_account_id and cn.billing_customer_id = v_cr.id and cn.status = 'issued';
  get diagnostics v_docs = row_count;

  return jsonb_build_object('invoices', v_invoices, 'credit_notes', v_notes,
                            'spend_authorisations', v_pos, 'credit_note_documents', v_docs);
end $$;
comment on function public.refresh_portal_finance(uuid) is
  'P4 · writes the three customer finance projection tables. INVOKER: it writes only because refresh_portal_projection() (SECURITY DEFINER, 035) calls it, and a customer calling it directly holds no write grant on any portal_* table. ADR-013''s three definer doors are unchanged.';
grant execute on function public.refresh_portal_finance(uuid) to authenticated, service_role;
