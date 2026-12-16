-- dom132 · FIN · the customer's credit balance: money paid beyond what stands owed no longer vanishes.
--
-- THE DEFECT (finance audit A2, P0-4, lead-verified: dom018 lines 163-166, 320-321; dom019 lines 98-99, 272).
-- invoice_outstanding_paise() is greatest(0, face - credited - paid). The floor is right for what the customer OWES,
-- and it is also the reason a customer's money disappears. Pay an invoice in full and then reverse it with a credit
-- note, or have a credit note land on an invoice already paid, and the invoice reads settled: outstanding 0, status
-- CREDITED or PAID, and nothing anywhere records that the carrier is now holding the customer's money. dom018's own
-- seed shows it (an invoice settled and then reversed in full), and fin2ArAndCreditNotes.integration.test.ts has said so
-- in a comment since wave 5: "the customer is in credit and is owed a refund, which is a payment question".
-- Refunds are not modelled (ADR-015) and this file does NOT build a refund document, an on-account receipt, or a way
-- to apply the credit to another invoice. It makes the figure VISIBLE.
--
-- WHAT THIS ADDS, ALL DERIVED AND READ-ONLY.
--   public.invoice_credit_balance_paise(invoice)   greatest(0, paid + credited - face) for an ISSUED invoice, else 0.
--   ar_provision_register.credit_balance_paise      the same figure as a column, appended after created_at.
--   portal_invoices.credit_balance_paise            the customer's own view of it (written only by refresh_portal_finance).
-- The existing meaning of outstanding is NOT changed: invoice_outstanding_paise(), the register's outstanding_paise, the
-- portal's outstanding_paise and rpt_invoice_facts.outstanding_paise are untouched. For one issued invoice the two figures
-- are mutually exclusive (face - credited - paid is positive or not), so an invoice never shows both, and a total of
-- outstanding plus a total of credit balances is a real two-sided position and not a double count.
--
-- WHAT IT IS NOT. It is not a payable and not a liability entry. Nothing consumes it to move money, and the receipt guard
-- (dom018 FN011) still refuses a receipt larger than what is owed, so an overpayment through the service stays impossible;
-- this arises from a credit note landing on money already received, or a reversed receipt after a credit.
--
-- THE PORTAL COLUMN. portal_invoices gets one bigint column, written by the projector that already owns the table, with a
-- tie constraint like outstanding's (credit_balance_paise = greatest(0, paid + credited - total)). The portal sweep
-- (migrations/tests/portal_projection.test.sql) allows money columns only on the three finance tables; this IS one of the
-- three. Showing the customer a credit balance is a statement that the carrier holds their money; it is derived from
-- receipts and credit notes the customer already holds paper for, but whether the carrier WANTS it on the portal is a
-- product call. The UI does not render it yet (ui-harness is not touched here), and the demo API passes the column
-- through because it selects the whole row.
--
-- refresh_portal_finance() is re-defined from dom019 with that one column added to the insert list and the upsert; every
-- other line is dom019's, byte for byte. It is the only definition of the function, so there is no later body to regress.
-- ar_provision_register is re-defined from dom018 with one column appended; it is the only definition of the view.
--
-- RE-RUNNABLE and non-destructive: create or replace, add column if not exists, constraint dropped and re-added after the
-- backfill. SECURITY: the function is INVOKER with a pinned search_path, the view keeps security_invoker = true, nothing is
-- SECURITY DEFINER, no table and no policy is added, no grant changes beyond EXECUTE on the new function.
--
-- RANGE ORDER (rule 9): references customer_invoices (013), credit_notes (017), invoice_receipts (018), portal_invoices (019),
-- all LOWER than 132. refresh_portal_finance() reads portal_shipments and portal_documents (034/035) as dom019 did: a
-- function body is resolved when it runs.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1 · THE FUNCTION
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.invoice_credit_balance_paise(p_customer_invoice_id uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select case when ci.status <> 'issued' then 0::bigint
              else greatest(0, public.invoice_paid_paise(ci.id)
                               + public.invoice_credited_paise(ci.id)
                               - ci.grand_total_paise)::bigint end
    from public.customer_invoices ci where ci.id = p_customer_invoice_id
$$;
comment on function public.invoice_credit_balance_paise(uuid) is
  'dom132 · what the customer has paid beyond what stands owed on an ISSUED invoice: greatest(0, paid + credited - face). Derived, read-only, the other half of invoice_outstanding_paise() (which floors the same sum at zero from the other side). Not a refund and not a payable. Visible only through RLS (security invoker).';
grant execute on function public.invoice_credit_balance_paise(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2 · THE AR REGISTER, dom018's body with credit_balance_paise appended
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
  ci.created_at,
  -- dom132 · what the customer has paid beyond what stands owed. APPENDED (CREATE OR REPLACE VIEW may only add
  -- columns at the end) and derived from the same two sums the outstanding figure above uses, so the two cannot
  -- disagree: for an issued invoice exactly one of them can be non-zero. Same arithmetic as
  -- public.invoice_credit_balance_paise(), which a test holds this column to.
  case when ci.status <> 'issued' then 0::bigint
       else greatest(0, money.paid_paise + money.credited_paise - ci.grand_total_paise)::bigint end as credit_balance_paise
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
  'FIN-10 · the submission tracker a finance seat opens, per customer: submission lifecycle, ageing, outstanding balance and the blanket PO alongside. security_invoker, so a caller sees exactly its own tenant. Every PO figure is derived from the append-only drawdown ledger, never restated here. credit_balance_paise (dom132) is the customer''s money held beyond what stands owed; outstanding_paise keeps its meaning.';
grant select on public.ar_provision_register to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3 · THE PORTAL PROJECTION
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.portal_invoices add column if not exists credit_balance_paise bigint not null default 0;
comment on column public.portal_invoices.credit_balance_paise is
  'dom132 · what the customer has paid beyond what stands owed on this invoice: greatest(0, paid + credited - total). Derived by the projector, never stored twice; zero whenever outstanding_paise is not.';

-- rows projected before this file hold the default; make them true before the constraint is asserted
update public.portal_invoices
   set credit_balance_paise = greatest(0, paid_paise + credited_paise - invoice_total_paise)
 where credit_balance_paise is distinct from greatest(0, paid_paise + credited_paise - invoice_total_paise);

alter table public.portal_invoices drop constraint if exists portal_invoices_credit_balance_tie;
alter table public.portal_invoices add constraint portal_invoices_credit_balance_tie check (
  credit_balance_paise = greatest(0, paid_paise + credited_paise - invoice_total_paise));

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
    tax_total_paise, invoice_total_paise, credited_paise, paid_paise, outstanding_paise, credit_balance_paise,
    status, status_label, submission_date, payment_date, due_date, days_outstanding, ageing_bucket,
    issued_at, projected_at)
  select v_cr.customer_account_id, v_cr.lsp_account_id, v_cr.id, ci.id,
         ci.invoice_number, ci.invoice_date, ci.financial_year, ci.kind::text, ci.period_start, ci.period_end,
         coalesce(lrs.lr_numbers, '{}'), ci.po_reference, ci.place_of_supply,
         ci.taxable_paise, ci.disbursement_paise, ci.cgst_paise, ci.sgst_paise, ci.igst_paise,
         ci.total_tax_paise, ci.grand_total_paise,
         m.credited_paise, m.paid_paise,
         greatest(0, ci.grand_total_paise - m.credited_paise - m.paid_paise),
         greatest(0, m.paid_paise + m.credited_paise - ci.grand_total_paise),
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
    outstanding_paise = excluded.outstanding_paise, credit_balance_paise = excluded.credit_balance_paise,
    status = excluded.status,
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
  'P4 · writes the three customer finance projection tables. INVOKER: it writes only because refresh_portal_projection() (SECURITY DEFINER, 035) calls it, and a customer calling it directly holds no write grant on any portal_* table. ADR-013''s three definer doors are unchanged. dom132 adds portal_invoices.credit_balance_paise.';
grant execute on function public.refresh_portal_finance(uuid) to authenticated, service_role;
