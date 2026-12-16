-- dom133 · RPT · Customer Revenue and Gross Profit net the credit notes; credit balances reach Customer Billing.
--
-- THE DEFECT (finance audit A2, P0-3). Both management reports overstated revenue and margin once a credit note existed.
--   Customer Revenue (dom042) summed taxable_paise of ISSUED invoices and never looked at credit notes.
--   Gross Profit (dom041, dom098) took revenue from lr_charge_lines, which a credit note does not touch.
-- A customer billed 100 and credited 40 showed revenue 100; credited in full, still 100; re-billed, 200. Customer Billing
-- (dom042) already showed credits as their own column, which is the precedent followed here: the correction is visible.
--
-- THE DATING RULE, chosen and written into the catalogue text the report screen shows. A credit note is netted into the
-- PERIOD, CUSTOMER and LR OF THE INVOICE IT REVERSES, not into the period it was issued in. So "invoice 100 in October,
-- credit 40 in November" reads 60 in October and nothing in November: the invoice's own month is restated when a credit
-- note lands on it. The alternative (credit dated by its own issue date) gives a truer cash-style month but a negative
-- revenue month for any customer whose only activity that month was a credit, and it makes the per-LR Gross Profit row
-- disagree with the invoice month the same LR is reported under. This is a reporting decision, not an accounting one: the
-- credit note's own date and number are untouched, and no GL or period close exists (audit section 8).
--
-- WHAT CHANGES, AND WHAT DELIBERATELY DOES NOT.
--   rpt_invoice_facts       + credited_taxable_paise (issued credit notes' taxable value, the part of the credit that is
--                             revenue) and + credit_balance_paise (the dom132 figure, projected).
--   rpt_shipment_facts      + credited_revenue_paise. revenue_paise is now NET of it; gross_profit_paise and
--                             gross_profit_pct follow from it, so the table's own gross_profit = revenue - cost check still holds.
--   rpt_project_invoice      writes both. rpt_project_shipment: see the revenue rule below.
--   rpt_consume_events       handles entity 'credit_note'. Before this, CREDIT_NOTE_ISSUED was counted as skipped, so even
--                             the Outstanding and Invoice Submission reports stayed on pre-credit numbers until a full rebuild.
--                             A credit note issued after the projection was built now appears after the next catch-up.
--   rpt_customer_revenue_report   revenue_paise net; credited_revenue_paise APPENDED; billed_paise unchanged (the gross value
--                             raised); invoice_count and lr_count no longer count an invoice reversed in full, whose LRs are
--                             billed again on the replacement (so a re-bill counts once). Column names and order are kept.
--   rpt_customer_billing_report   credit_balance_paise APPENDED. Outstanding is not changed and the Outstanding report is not
--                             touched: it lists what customers owe, and an invoice with a credit balance owes nothing.
--   rpt_gross_profit_report   NOT redefined: it selects revenue_paise from the facts, which is now net. Its comment and
--                             catalogue text say so. rpt_shipment_report and rpt_shipment_profile_report read the same column
--                             and become net with it.
--
-- THE REVENUE RULE FOR AN LR. An LR no credit note has touched keeps exactly the revenue it had: its non-disbursement charge
-- lines. Once an ISSUED credit note credits one of its invoice lines, revenue becomes (taxable of every ISSUED invoice line for
-- the LR) minus (taxable of every ISSUED credit note line for the LR), non-disbursement only. Why not simply charge lines minus
-- credits: a FULL credit note releases the LR to be billed again, and the same charge lines then also describe the replacement,
-- so subtracting the credit from them would show 0 for a re-billed shipment. With the rule above: 100 invoiced, 100 credited
-- => 0; replacement invoiced => 200 - 100 = 100; a 25 partial credit on the replacement => 75. A re-bill counts once.
-- Between a full credit note and the replacement being ISSUED the LR reports 0 revenue (the replacement draft is not billed).
-- The LR's displayed invoice now prefers a live link over a released one, so a re-billed LR names its replacement.
--
-- BACKFILL, so no operator has to remember a Rebuild: every invoice that already has an issued credit note is re-projected by
-- rpt_project_invoice, and every LR those notes credit by rpt_project_shipment. That also repairs facts left stale by the bug
-- itself (a credit note issued before this file was never consumed, so credited_paise, outstanding, credit_balance_paise and
-- the submission status were wrong), not only the new columns. Zero rows on a database that has no credit notes.
--
-- SECURITY. Every function is SECURITY INVOKER with a pinned search_path, as in dom041 and dom098; every view keeps
-- security_invoker = true and still reads only rpt_* tables (the dom043 touching guard). No table is added, so the write-gate
-- census has nothing new; the three new columns sit on tables whose gates (dom125) are per command, not per column. One index
-- is added to credit_note_lines (a lookup the projector now makes per LR).
--
-- VIEW COLUMNS: CREATE OR REPLACE VIEW may only APPEND. Both views keep every existing column in place and add one at the end;
-- these are the only definitions of rpt_customer_revenue_report (dom042) and rpt_customer_billing_report (dom042), and the
-- projector bodies are copies of the LATEST ones (rpt_project_shipment: dom098; rpt_project_invoice and rpt_consume_events:
-- dom041), edited in the places marked dom133 and nowhere else.
--
-- RANGE ORDER (rule 9): references rpt_* (040), credit_notes and credit_note_lines (017), customer_invoice_lines (013), all LOWER.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE COLUMNS, and the index the projector's new lookup needs
-- ─────────────────────────────────────────────────────────────────────────────────────────────
alter table public.rpt_invoice_facts
  add column if not exists credited_taxable_paise bigint not null default 0,
  add column if not exists credit_balance_paise   bigint not null default 0;
comment on column public.rpt_invoice_facts.credited_taxable_paise is
  'dom133 · taxable value (non-disbursement) of the ISSUED credit notes against this invoice: the part of the credit that is revenue. Customer Revenue nets it.';
comment on column public.rpt_invoice_facts.credit_balance_paise is
  'dom133 · what the customer has paid beyond what stands owed, greatest(0, paid + credited - total) for an issued invoice (dom132). Zero whenever outstanding_paise is not.';

alter table public.rpt_shipment_facts add column if not exists credited_revenue_paise bigint not null default 0;
comment on column public.rpt_shipment_facts.credited_revenue_paise is
  'dom133 · taxable value (non-disbursement) that ISSUED credit notes took back from this LR. revenue_paise is already net of it.';

create index if not exists credit_note_lines_account_lr_idx on public.credit_note_lines (account_id, house_record_id);

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · THE PROJECTORS, copies of the latest bodies with the dom133 edits
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.rpt_project_shipment(p_account_id uuid, p_house_record_id uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.rpt_shipment_facts as f (
    account_id, source_house_record_id,
    lr_number, lr_date, pickup_date, source_created_at, created_date_ist,
    booking_id, booking_source, booking_status, booking_requested_at, po_number,
    customer_id, customer_code, customer_name,
    mode, payment_mode, status, is_open, consignor_name, consignee_name, commodity,
    origin_code, origin_city, origin_state, destination_code, destination_city, destination_state, route,
    master_shipment_id, mawb_number, flight_number, mawb_assigned_at, etd, atd, eta, ata,
    declared_pieces, gross_weight_declared, gross_weight_actual, airport_weight,
    airline_confirmed_weight, volumetric_weight, chargeable_weight,
    customer_invoice_refs, e_way_bill_numbers,
    picked_up_at, delivered_at, pod_received_at, recipient_name, closed_at, pod_pending, pod_pending_hours,
    revenue_paise, disbursement_paise, cost_paise, gross_profit_paise, gross_profit_pct,
    charge_line_count, cost_line_count, credited_revenue_paise,
    invoice_id, invoice_number, invoice_date, invoice_status, invoice_kind, is_invoiced,
    pre_alert_reference, pre_alert_status, pre_alert_sent_at,
    last_event_type, last_event_at, activity_date_ist, period_month,
    period_day, period_week, period_quarter, period_year, projected_at)
  select
    hr.account_id, hr.id,
    hr.lr_number, hr.lr_date, hr.pickup_date, hr.created_at, public.rpt_ist_date(hr.created_at),
    hr.booking_id, bk.source, bk.status, bk.requested_at, bk.po_number,
    cr.id, cr.customer_code::text, cr.customer_name::text,
    hr.mode::text, hr.payment_mode::text, hr.status::text, (hr.status <> 'closed'),
    hr.consignor_name, hr.consignee_name, hr.commodity,
    lo.location_code::text, lo.city_name::text, hr.origin_state,
    ld.location_code::text, ld.city_name::text, hr.destination_state,
    case when lo.location_code is not null and ld.location_code is not null
         then lo.location_code || '-' || ld.location_code end,
    ms.id, ms.mawb_number, ms.flight_number, ms.mawb_assigned_at, ms.etd, ms.atd, ms.eta, ms.ata,
    hr.declared_pieces, hr.gross_weight_declared, hr.gross_weight_actual, hr.airport_weight,
    hr.airline_confirmed_weight, hr.volumetric_weight, hr.chargeable_weight,
    coalesce(refs.invoice_refs, '{}'), coalesce(refs.eway_refs, '{}'),
    hr.picked_up_at, hr.delivered_at, hr.pod_received_at, hr.recipient_name, hr.closed_at,
    (hr.delivered_at is not null and hr.pod_received_at is null),
    case when hr.delivered_at is not null and hr.pod_received_at is null
         then round((extract(epoch from (now() - hr.delivered_at)) / 3600)::numeric, 2) end,
    rev.revenue_paise, coalesce(chg.disbursement_paise, 0), coalesce(cst.cost_paise, 0),
    rev.revenue_paise - coalesce(cst.cost_paise, 0),
    -- GP% is undefined at zero revenue: NULL, never 0, never Infinity (grossProfit.ts)
    case when rev.revenue_paise = 0 then null
         else round(((rev.revenue_paise - coalesce(cst.cost_paise,0))::numeric * 100)
                    / rev.revenue_paise, 4) end,
    coalesce(chg.line_count, 0), coalesce(cst.line_count, 0), rev.credited_revenue_paise,
    inv.id, inv.invoice_number, inv.invoice_date, inv.status::text, inv.kind::text, (inv.id is not null),
    pa.reference, pa.status, pa.sent_at,
    ev.last_event_type, ev.last_event_at,
    public.rpt_ist_date(coalesce(ev.last_event_at, hr.last_modified)),
    date_trunc('month', coalesce(hr.lr_date, public.rpt_ist_date(hr.created_at)))::date,
    date_trunc('day', coalesce(hr.lr_date, public.rpt_ist_date(hr.created_at)))::date,
    date_trunc('week', coalesce(hr.lr_date, public.rpt_ist_date(hr.created_at)))::date,
    date_trunc('quarter', coalesce(hr.lr_date, public.rpt_ist_date(hr.created_at)))::date,
    date_trunc('year', coalesce(hr.lr_date, public.rpt_ist_date(hr.created_at)))::date,
    now()
  from public.house_records hr
  left join public.customer_relationships cr on cr.id = hr.billing_customer_id
  left join public.bookings bk on bk.id = hr.booking_id
  left join public.master_shipments ms on ms.id = hr.master_shipment_id
  left join public.locations lo on lo.id = hr.origin_location_id
  left join public.locations ld on ld.id = hr.destination_location_id
  left join lateral (
    select array_remove(array_agg(distinct r.customer_invoice_number), null) as invoice_refs,
           array_remove(array_agg(distinct r.e_way_bill_number), null)      as eway_refs
    from public.lr_customer_refs r where r.house_record_id = hr.id
  ) refs on true
  left join lateral (
    select sum(l.amount_paise) filter (where not l.is_disbursement) as revenue_paise,
           sum(l.amount_paise) filter (where l.is_disbursement)     as disbursement_paise,
           count(*)::int                                            as line_count
    from public.lr_charge_lines l where l.house_record_id = hr.id
  ) chg on true
  left join lateral (
    select sum(l.amount_paise) as cost_paise, count(*)::int as line_count
    from public.lr_cost_lines l where l.house_record_id = hr.id
  ) cst on true
  -- dom133 · REVENUE NET OF CREDIT NOTES. What ISSUED invoices charged for this LR, and what ISSUED credit notes
  -- took back from it, both by taxable value and both excluding disbursements (a pass-through is never revenue).
  -- Both filter on account_id as well as house_record_id: the indexes that serve them lead with account_id.
  left join lateral (
    select coalesce(sum(il.taxable_paise) filter (where not il.is_disbursement), 0)::bigint as invoiced_paise
    from public.customer_invoice_lines il
    join public.customer_invoices ci on ci.id = il.customer_invoice_id and ci.status = 'issued'
    where il.account_id = hr.account_id and il.house_record_id = hr.id
  ) bil on true
  left join lateral (
    select count(*)::int as line_count,
           coalesce(sum(cnl.taxable_paise) filter (where not cnl.is_disbursement), 0)::bigint as credited_paise
    from public.credit_note_lines cnl
    join public.credit_notes cn on cn.id = cnl.credit_note_id and cn.status = 'issued'
    where cnl.account_id = hr.account_id and cnl.house_record_id = hr.id
  ) crd on true
  -- An LR no credit note has touched keeps its revenue exactly as before: the charge lines. Once one has, the
  -- charge lines can no longer say what the customer was finally charged (a full credit note releases the LR to
  -- be billed again, and the same charge lines then describe the replacement), so revenue becomes what issued
  -- invoices charged for it less what issued credit notes took back. That is what makes a re-bill count ONCE:
  -- invoice 100, full credit 100, replacement 100 => 100 + 100 - 100.
  cross join lateral (
    select (case when crd.line_count > 0 then bil.invoiced_paise - crd.credited_paise
                 else coalesce(chg.revenue_paise, 0) end)::bigint                        as revenue_paise,
           (case when crd.line_count > 0 then crd.credited_paise else 0 end)::bigint     as credited_revenue_paise
  ) rev
  left join lateral (
    -- a LIVE link outranks a released one (a re-billed LR shows its replacement, dom133); then an issued invoice
    -- outranks a draft; the newest wins inside a status
    select ci.id, ci.invoice_number, ci.invoice_date, ci.status, ci.kind
    from public.invoice_lr_links il
    join public.customer_invoices ci on ci.id = il.customer_invoice_id
    where il.house_record_id = hr.id
    order by (il.released_at is null) desc, case ci.status when 'issued' then 0 when 'draft' then 1 else 2 end, ci.created_at desc
    limit 1
  ) inv on true
  left join lateral (
    select p.reference, p.status, p.sent_at
    from public.pre_alerts p
    where p.account_id = hr.account_id and p.master_shipment_id = hr.master_shipment_id
    order by p.generated_at desc limit 1
  ) pa on true
  left join lateral (
    select e.event_type as last_event_type, e.occurred_at as last_event_at
    from public.domain_events e
    where e.account_id = hr.account_id and e.entity_type = 'lr' and e.entity_id = hr.id
    order by e.id desc limit 1
  ) ev on true
  where hr.id = p_house_record_id and hr.account_id = p_account_id
  on conflict (account_id, source_house_record_id) do update set
    lr_number = excluded.lr_number, lr_date = excluded.lr_date, pickup_date = excluded.pickup_date,
    source_created_at = excluded.source_created_at, created_date_ist = excluded.created_date_ist,
    booking_id = excluded.booking_id, booking_source = excluded.booking_source,
    booking_status = excluded.booking_status, booking_requested_at = excluded.booking_requested_at,
    po_number = excluded.po_number,
    customer_id = excluded.customer_id, customer_code = excluded.customer_code, customer_name = excluded.customer_name,
    mode = excluded.mode, payment_mode = excluded.payment_mode, status = excluded.status, is_open = excluded.is_open,
    consignor_name = excluded.consignor_name, consignee_name = excluded.consignee_name, commodity = excluded.commodity,
    origin_code = excluded.origin_code, origin_city = excluded.origin_city, origin_state = excluded.origin_state,
    destination_code = excluded.destination_code, destination_city = excluded.destination_city,
    destination_state = excluded.destination_state, route = excluded.route,
    master_shipment_id = excluded.master_shipment_id, mawb_number = excluded.mawb_number,
    flight_number = excluded.flight_number, mawb_assigned_at = excluded.mawb_assigned_at,
    etd = excluded.etd, atd = excluded.atd, eta = excluded.eta, ata = excluded.ata,
    declared_pieces = excluded.declared_pieces, gross_weight_declared = excluded.gross_weight_declared,
    gross_weight_actual = excluded.gross_weight_actual, airport_weight = excluded.airport_weight,
    airline_confirmed_weight = excluded.airline_confirmed_weight, volumetric_weight = excluded.volumetric_weight,
    chargeable_weight = excluded.chargeable_weight,
    customer_invoice_refs = excluded.customer_invoice_refs, e_way_bill_numbers = excluded.e_way_bill_numbers,
    picked_up_at = excluded.picked_up_at, delivered_at = excluded.delivered_at,
    pod_received_at = excluded.pod_received_at, recipient_name = excluded.recipient_name,
    closed_at = excluded.closed_at, pod_pending = excluded.pod_pending, pod_pending_hours = excluded.pod_pending_hours,
    revenue_paise = excluded.revenue_paise, disbursement_paise = excluded.disbursement_paise,
    cost_paise = excluded.cost_paise, gross_profit_paise = excluded.gross_profit_paise,
    gross_profit_pct = excluded.gross_profit_pct,
    charge_line_count = excluded.charge_line_count, cost_line_count = excluded.cost_line_count,
    credited_revenue_paise = excluded.credited_revenue_paise,
    invoice_id = excluded.invoice_id, invoice_number = excluded.invoice_number,
    invoice_date = excluded.invoice_date, invoice_status = excluded.invoice_status,
    invoice_kind = excluded.invoice_kind, is_invoiced = excluded.is_invoiced,
    pre_alert_reference = excluded.pre_alert_reference, pre_alert_status = excluded.pre_alert_status,
    pre_alert_sent_at = excluded.pre_alert_sent_at,
    last_event_type = excluded.last_event_type, last_event_at = excluded.last_event_at,
    activity_date_ist = excluded.activity_date_ist, period_month = excluded.period_month,
    period_day = excluded.period_day, period_week = excluded.period_week,
    period_quarter = excluded.period_quarter, period_year = excluded.period_year,
    projected_at = now()
  returning f.id into v_id;

  -- the cost lines of this LR, re-derived whole (a deleted line must disappear from the report)
  delete from public.rpt_cost_facts c
   where c.account_id = p_account_id and c.source_house_record_id = p_house_record_id;

  insert into public.rpt_cost_facts (
    account_id, source_lr_cost_line_id, source_house_record_id,
    lr_number, lr_date, customer_id, customer_code, customer_name,
    vendor_id, vendor_code, vendor_name, vendor_category, carrier_name,
    cost_code, description, mode, origin_code, destination_code, route,
    quantity, unit, rate_paise, amount_paise, rate_source, is_late, incurred_on,
    report_date, period_month, projected_at)
  select
    cl.account_id, cl.id, cl.house_record_id,
    hr.lr_number, hr.lr_date, cr.id, cr.customer_code::text, cr.customer_name::text,
    cl.vendor_id, pv.vendor_code, coalesce(pv.vendor_name, cl.vendor_name, ca.carrier_name::text, 'Unattributed'),
    pv.category, ca.carrier_name::text,
    cl.cost_code, cl.description, hr.mode::text,
    lo.location_code::text, ld.location_code::text,
    case when lo.location_code is not null and ld.location_code is not null
         then lo.location_code || '-' || ld.location_code end,
    cl.quantity, cl.unit, cl.rate_paise, cl.amount_paise, cl.rate_source, cl.is_late, cl.incurred_on,
    coalesce(cl.incurred_on, hr.lr_date, public.rpt_ist_date(hr.created_at)),
    date_trunc('month', coalesce(cl.incurred_on, hr.lr_date, public.rpt_ist_date(hr.created_at)))::date,
    now()
  from public.lr_cost_lines cl
  join public.house_records hr on hr.id = cl.house_record_id
  left join public.customer_relationships cr on cr.id = hr.billing_customer_id
  left join public.partner_vendors pv on pv.id = cl.vendor_id
  left join public.carriers ca on ca.id = cl.carrier_id
  left join public.locations lo on lo.id = hr.origin_location_id
  left join public.locations ld on ld.id = hr.destination_location_id
  where cl.house_record_id = p_house_record_id and cl.account_id = p_account_id;

  return v_id;
end $$;
grant execute on function public.rpt_project_shipment(uuid, uuid) to authenticated, service_role;

create or replace function public.rpt_project_invoice(p_account_id uuid, p_customer_invoice_id uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.rpt_invoice_facts as f (
    account_id, source_customer_invoice_id,
    invoice_number, invoice_date, financial_year, kind, status,
    customer_id, customer_code, customer_name,
    period_start, period_end, origin_state, destination_state, place_of_supply, gst_type,
    taxable_paise, disbursement_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise, grand_total_paise,
    spend_authorisation_id, po_reference, lr_count, lr_numbers,
    submission_state, submission_status, submission_date, courier_date, payment_date, due_date,
    credited_paise, paid_paise, outstanding_paise, credited_taxable_paise, credit_balance_paise,
    days_outstanding, ageing_bucket,
    issued_at, cancelled_at, source_created_at, report_date, period_month, projected_at)
  select
    ci.account_id, ci.id,
    ci.invoice_number, ci.invoice_date, ci.financial_year, ci.kind::text, ci.status::text,
    cr.id, cr.customer_code::text, cr.customer_name::text,
    ci.period_start, ci.period_end, ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type::text,
    ci.taxable_paise, ci.disbursement_paise, ci.cgst_paise, ci.sgst_paise, ci.igst_paise,
    ci.total_tax_paise, ci.grand_total_paise,
    ci.spend_authorisation_id, ci.po_reference,
    coalesce(lrs.lr_count, 0), coalesce(lrs.lr_numbers, '{}'),
    -- FIN-10 · the tracker, the credit notes and the receipts, in the order 040 §2 promised
    coalesce(pe.submission_state, 'pending'),
    public.provision_submission_status(ci.status::text, coalesce(pe.submission_state, 'pending'),
                                       ci.grand_total_paise, ar.credited_paise, ar.paid_paise),
    pe.submission_date,
    pe.courier_date,
    public.invoice_payment_date(ci.id),
    pe.due_date,
    ar.credited_paise,
    ar.paid_paise,
    case when ci.status <> 'issued' then 0
         else greatest(0, ci.grand_total_paise - ar.credited_paise - ar.paid_paise) end,
    ar.credited_taxable_paise,
    case when ci.status <> 'issued' then 0
         else greatest(0, ar.paid_paise + ar.credited_paise - ci.grand_total_paise) end,
    case when ci.status = 'issued' and ci.invoice_date is not null
         then greatest(0, (public.rpt_ist_date(now()) - ci.invoice_date))::int end,
    public.rpt_ageing_bucket(
      case when ci.status = 'issued' and ci.invoice_date is not null
           then greatest(0, (public.rpt_ist_date(now()) - ci.invoice_date))::int end),
    ci.issued_at, ci.cancelled_at, ci.created_at,
    coalesce(ci.invoice_date, public.rpt_ist_date(ci.created_at)),
    date_trunc('month', coalesce(ci.invoice_date, public.rpt_ist_date(ci.created_at)))::date,
    now()
  from public.customer_invoices ci
  left join public.customer_relationships cr on cr.id = ci.billing_customer_id
  left join public.provision_entries pe on pe.customer_invoice_id = ci.id
  cross join lateral (select public.invoice_credited_paise(ci.id) as credited_paise,
                             public.invoice_paid_paise(ci.id)     as paid_paise,
                             -- dom133 · the part of the credit that is REVENUE: the issued credit notes' taxable value
                             (select coalesce(sum(cn.taxable_paise), 0)::bigint from public.credit_notes cn
                               where cn.customer_invoice_id = ci.id and cn.status = 'issued') as credited_taxable_paise) ar
  left join lateral (
    select count(*)::int as lr_count,
           array_remove(array_agg(hr.lr_number order by hr.lr_number), null) as lr_numbers
    from public.invoice_lr_links il
    join public.house_records hr on hr.id = il.house_record_id
    where il.customer_invoice_id = ci.id
  ) lrs on true
  where ci.id = p_customer_invoice_id and ci.account_id = p_account_id
  on conflict (account_id, source_customer_invoice_id) do update set
    invoice_number = excluded.invoice_number, invoice_date = excluded.invoice_date,
    financial_year = excluded.financial_year, kind = excluded.kind, status = excluded.status,
    customer_id = excluded.customer_id, customer_code = excluded.customer_code, customer_name = excluded.customer_name,
    period_start = excluded.period_start, period_end = excluded.period_end,
    origin_state = excluded.origin_state, destination_state = excluded.destination_state,
    place_of_supply = excluded.place_of_supply, gst_type = excluded.gst_type,
    taxable_paise = excluded.taxable_paise, disbursement_paise = excluded.disbursement_paise,
    cgst_paise = excluded.cgst_paise, sgst_paise = excluded.sgst_paise, igst_paise = excluded.igst_paise,
    total_tax_paise = excluded.total_tax_paise, grand_total_paise = excluded.grand_total_paise,
    spend_authorisation_id = excluded.spend_authorisation_id, po_reference = excluded.po_reference,
    lr_count = excluded.lr_count, lr_numbers = excluded.lr_numbers,
    submission_state = excluded.submission_state, submission_status = excluded.submission_status,
    submission_date = excluded.submission_date,
    courier_date = excluded.courier_date, payment_date = excluded.payment_date,
    due_date = excluded.due_date, credited_paise = excluded.credited_paise,
    paid_paise = excluded.paid_paise, outstanding_paise = excluded.outstanding_paise,
    credited_taxable_paise = excluded.credited_taxable_paise, credit_balance_paise = excluded.credit_balance_paise,
    days_outstanding = excluded.days_outstanding, ageing_bucket = excluded.ageing_bucket,
    issued_at = excluded.issued_at, cancelled_at = excluded.cancelled_at,
    source_created_at = excluded.source_created_at, report_date = excluded.report_date,
    period_month = excluded.period_month, projected_at = now()
  returning f.id into v_id;

  delete from public.rpt_invoice_lr_facts x
   where x.account_id = p_account_id and x.source_customer_invoice_id = p_customer_invoice_id;

  insert into public.rpt_invoice_lr_facts (
    account_id, source_customer_invoice_id, source_house_record_id,
    invoice_number, invoice_date, invoice_kind, invoice_status,
    customer_id, customer_code, customer_name,
    lr_number, lr_date, mode, route, origin_code, destination_code,
    consignor_name, consignee_name, declared_pieces, chargeable_weight,
    taxable_paise, disbursement_paise, tax_paise, line_total_paise,
    report_date, period_month, projected_at)
  select
    ci.account_id, ci.id, hr.id,
    ci.invoice_number, ci.invoice_date, ci.kind::text, ci.status::text,
    cr.id, cr.customer_code::text, cr.customer_name::text,
    hr.lr_number, hr.lr_date, hr.mode::text,
    case when lo.location_code is not null and ld.location_code is not null
         then lo.location_code || '-' || ld.location_code end,
    lo.location_code::text, ld.location_code::text,
    hr.consignor_name, hr.consignee_name, hr.declared_pieces, hr.chargeable_weight,
    coalesce(ln.taxable_paise, 0), coalesce(ln.disbursement_paise, 0),
    coalesce(ln.tax_paise, 0), coalesce(ln.line_total_paise, 0),
    coalesce(ci.invoice_date, public.rpt_ist_date(ci.created_at)),
    date_trunc('month', coalesce(ci.invoice_date, public.rpt_ist_date(ci.created_at)))::date,
    now()
  from public.invoice_lr_links il
  join public.customer_invoices ci on ci.id = il.customer_invoice_id
  join public.house_records hr on hr.id = il.house_record_id
  left join public.customer_relationships cr on cr.id = ci.billing_customer_id
  left join public.locations lo on lo.id = hr.origin_location_id
  left join public.locations ld on ld.id = hr.destination_location_id
  left join lateral (
    select sum(l.taxable_paise) filter (where not l.is_disbursement) as taxable_paise,
           sum(l.taxable_paise) filter (where l.is_disbursement)     as disbursement_paise,
           sum(l.cgst_paise + l.sgst_paise + l.igst_paise)           as tax_paise,
           sum(l.line_total_paise)                                   as line_total_paise
    from public.customer_invoice_lines l
    where l.customer_invoice_id = ci.id and l.house_record_id = hr.id
  ) ln on true
  where il.customer_invoice_id = p_customer_invoice_id and il.account_id = p_account_id;

  return v_id;
end $$;
grant execute on function public.rpt_project_invoice(uuid, uuid) to authenticated, service_role;

create or replace function public.rpt_consume_events(p_account_id uuid, p_max int default 5000)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_from      bigint;
  v_to        bigint;
  v_e         record;
  v_id        uuid;
  v_inv       uuid;
  v_seen      int := 0;
  v_skipped   int := 0;
  v_ships     int := 0;
  v_invs      int := 0;
  v_pos       int := 0;
begin
  insert into public.rpt_projection_state (account_id) values (p_account_id)
    on conflict (account_id) do nothing;
  select s.last_event_id into v_from from public.rpt_projection_state s where s.account_id = p_account_id;
  v_from := coalesce(v_from, 0);
  v_to := v_from;

  for v_e in
    select e.id, e.entity_type, e.entity_id, e.event_type
    from public.domain_events e
    where e.account_id = p_account_id and e.id > v_from
    order by e.id
    limit p_max
  loop
    v_seen := v_seen + 1;
    v_to := v_e.id;
    if v_e.entity_type = 'lr' then
      if exists (select 1 from public.house_records hr where hr.id = v_e.entity_id and hr.account_id = p_account_id) then
        perform public.rpt_project_shipment(p_account_id, v_e.entity_id); v_ships := v_ships + 1;
      end if;
    elsif v_e.entity_type = 'master_shipment' then
      for v_id in select hr.id from public.house_records hr
                   where hr.account_id = p_account_id and hr.master_shipment_id = v_e.entity_id loop
        perform public.rpt_project_shipment(p_account_id, v_id); v_ships := v_ships + 1;
      end loop;
    elsif v_e.entity_type = 'booking' then
      for v_id in select hr.id from public.house_records hr
                   where hr.account_id = p_account_id and hr.booking_id = v_e.entity_id loop
        perform public.rpt_project_shipment(p_account_id, v_id); v_ships := v_ships + 1;
      end loop;
    elsif v_e.entity_type = 'invoice' then
      if exists (select 1 from public.customer_invoices ci where ci.id = v_e.entity_id and ci.account_id = p_account_id) then
        perform public.rpt_project_invoice(p_account_id, v_e.entity_id); v_invs := v_invs + 1;
        for v_id in select il.house_record_id from public.invoice_lr_links il
                     where il.account_id = p_account_id and il.customer_invoice_id = v_e.entity_id loop
          perform public.rpt_project_shipment(p_account_id, v_id); v_ships := v_ships + 1;
        end loop;
      end if;
    elsif v_e.entity_type = 'credit_note' then
      -- dom133 · a credit note changes the invoice it reverses (credited, outstanding, credit balance, the taxable
      -- netted into Customer Revenue) and the revenue of every LR it credits. Before this branch the event was counted
      -- as skipped and the reports stayed on the pre-credit numbers until the next full rebuild. The LRs are read from
      -- the credit note's OWN lines, not from invoice_lr_links, because a full credit note releases those links.
      select cn.customer_invoice_id into v_inv
        from public.credit_notes cn where cn.id = v_e.entity_id and cn.account_id = p_account_id;
      if v_inv is not null then
        perform public.rpt_project_invoice(p_account_id, v_inv); v_invs := v_invs + 1;
        for v_id in select distinct cnl.house_record_id from public.credit_note_lines cnl
                     where cnl.credit_note_id = v_e.entity_id and cnl.account_id = p_account_id loop
          perform public.rpt_project_shipment(p_account_id, v_id); v_ships := v_ships + 1;
        end loop;
      end if;
    elsif v_e.entity_type = 'spend_authorisation' then
      if exists (select 1 from public.spend_authorisations sa where sa.id = v_e.entity_id and sa.account_id = p_account_id) then
        perform public.rpt_project_po(p_account_id, v_e.entity_id); v_pos := v_pos + 1;
      end if;
    else
      v_skipped := v_skipped + 1;
    end if;
  end loop;

  update public.rpt_projection_state s set
    last_event_id = v_to, last_incremental_at = now(),
    shipment_rows   = (select count(*) from public.rpt_shipment_facts f where f.account_id = p_account_id),
    invoice_rows    = (select count(*) from public.rpt_invoice_facts f where f.account_id = p_account_id),
    invoice_lr_rows = (select count(*) from public.rpt_invoice_lr_facts f where f.account_id = p_account_id),
    cost_rows       = (select count(*) from public.rpt_cost_facts f where f.account_id = p_account_id),
    po_rows         = (select count(*) from public.rpt_po_facts f where f.account_id = p_account_id),
    last_modified   = now()
  where s.account_id = p_account_id;

  return jsonb_build_object('mode','incremental','account_id',p_account_id,
                            'from',v_from,'to',v_to,'events',v_seen,'skipped',v_skipped,
                            'shipments',v_ships,'invoices',v_invs,'pos',v_pos);
end $$;
grant execute on function public.rpt_consume_events(uuid, int) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · BACKFILL, then the tie constraint that the backfill makes assertable
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- BACKFILL-BEGIN (the vitest suite runs exactly this block, between these two markers, against a stale fixture)
-- Every invoice that already has an ISSUED credit note is re-projected by the invoice projector itself, and every LR those credit
-- notes credit by the shipment projector, so the netting rule has one implementation. This repairs more than the new columns: a
-- credit note issued BEFORE this migration was never consumed by the old rpt_consume_events (CREDIT_NOTE_ISSUED was skipped), so
-- the fact row's credited_paise, outstanding_paise, credit_balance_paise, submission_status and the Customer Revenue counts that
-- read it were stale from the very defect this file fixes. Only invoices and LRs that already have a fact row are touched; one
-- without is built by the next refresh or catch-up, with the new rule.
do $$
declare r record;
begin
  for r in
    select f.account_id, f.source_customer_invoice_id as invoice_id
      from public.rpt_invoice_facts f
     where exists (select 1 from public.credit_notes cn
                    where cn.customer_invoice_id = f.source_customer_invoice_id and cn.status = 'issued')
  loop
    perform public.rpt_project_invoice(r.account_id, r.invoice_id);
  end loop;
  for r in
    select distinct cnl.account_id, cnl.house_record_id
      from public.credit_note_lines cnl
      join public.credit_notes cn on cn.id = cnl.credit_note_id and cn.status = 'issued'
     where exists (select 1 from public.rpt_shipment_facts f
                    where f.account_id = cnl.account_id and f.source_house_record_id = cnl.house_record_id)
  loop
    perform public.rpt_project_shipment(r.account_id, r.house_record_id);
  end loop;
end $$;
-- BACKFILL-END

alter table public.rpt_invoice_facts drop constraint if exists rpt_invoice_facts_credit_balance_tie;
alter table public.rpt_invoice_facts add constraint rpt_invoice_facts_credit_balance_tie check (
  case when status <> 'issued' then credit_balance_paise = 0
       else credit_balance_paise = greatest(0, paid_paise + credited_paise - grand_total_paise) end);

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 4 · THE VIEWS, existing columns kept in place, one appended to each
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace view public.rpt_customer_revenue_report with (security_invoker = true) as
with billed as (
  select
    i.account_id, i.period_month, i.customer_id, i.customer_code, i.customer_name,
    -- NET of credit notes (dom133): the taxable value billed on issued invoices less the taxable value credited
    -- on them. A credit note is netted into the month, customer and invoice it reverses, not into the month it
    -- was issued in.
    coalesce(sum(i.taxable_paise - i.credited_taxable_paise) filter (where i.status = 'issued'), 0) as revenue_paise,
    coalesce(sum(i.grand_total_paise) filter (where i.status = 'issued'), 0)                        as billed_paise,
    -- an invoice reversed in full is not billing activity, and its LRs are billed again on the replacement
    count(*) filter (where i.status = 'issued' and i.submission_status <> 'CREDITED')::int          as invoice_count,
    coalesce(sum(i.lr_count) filter (where i.status = 'issued' and i.submission_status <> 'CREDITED'), 0)::int as lr_count,
    max(i.projected_at)                                                                             as projected_at,
    coalesce(sum(i.credited_taxable_paise) filter (where i.status = 'issued'), 0)                   as credited_revenue_paise
  from public.rpt_invoice_facts i
  group by i.account_id, i.period_month, i.customer_id, i.customer_code, i.customer_name
)
select
  b.account_id,
  b.period_month                                       as report_date,
  b.period_month,
  b.customer_id, b.customer_code, b.customer_name,
  b.revenue_paise,
  b.billed_paise,
  b.invoice_count,
  b.lr_count,
  lag(b.period_month)  over w                          as prev_period_month,
  lag(b.revenue_paise) over w                          as prev_revenue_paise,
  b.revenue_paise - lag(b.revenue_paise) over w        as revenue_delta_paise,
  case when lag(b.revenue_paise) over w is null or lag(b.revenue_paise) over w = 0 then null
       else round(((b.revenue_paise - lag(b.revenue_paise) over w)::numeric * 100)
                  / lag(b.revenue_paise) over w, 4) end as revenue_delta_pct,
  b.projected_at,
  b.credited_revenue_paise
from billed b
window w as (partition by b.account_id, b.customer_id order by b.period_month);
comment on view public.rpt_customer_revenue_report is 'Report 11/13 · Customer Revenue (management). Client scope §19.3. ASSUMPTION: "period comparison" read as month-on-month against the previous month the customer had revenue in (prev_period_month is exposed). dom133: revenue_paise is NET of issued credit notes by taxable value, each netted into the period of the invoice it reverses (credited_revenue_paise shows the amount); billed_paise stays the gross value raised; an invoice reversed in full is not counted in invoice_count or lr_count.';
grant select on public.rpt_customer_revenue_report to authenticated, service_role;

create or replace view public.rpt_customer_billing_report with (security_invoker = true) as
select
  i.account_id,
  i.period_month                                       as report_date,
  i.period_month,
  i.customer_id, i.customer_code, i.customer_name,
  count(*) filter (where i.status <> 'cancelled')::int                       as invoice_count,
  array_remove(array_agg(i.invoice_number order by i.invoice_number)
               filter (where i.status <> 'cancelled'), null)                 as invoice_numbers,
  coalesce(sum(i.taxable_paise) filter (where i.status <> 'cancelled'), 0)   as taxable_paise,
  coalesce(sum(i.total_tax_paise) filter (where i.status <> 'cancelled'), 0) as tax_paise,
  coalesce(sum(i.disbursement_paise) filter (where i.status <> 'cancelled'), 0) as disbursement_paise,
  coalesce(sum(i.grand_total_paise) filter (where i.status <> 'cancelled'), 0)  as total_billed_paise,
  -- What was billed and what is finally receivable are two different questions, and a customer
  -- asks both. total_billed_paise is the face value of the invoices raised; credited_paise is what
  -- came back off them on credit notes (017); net_billed_paise is the difference, which is the
  -- revenue figure for the period. Netting silently into one column would hide the correction.
  coalesce(sum(i.credited_paise) filter (where i.status = 'issued'), 0)         as credited_paise,
  coalesce(sum(i.grand_total_paise) filter (where i.status <> 'cancelled'), 0)
    - coalesce(sum(i.credited_paise) filter (where i.status = 'issued'), 0)     as net_billed_paise,
  coalesce(sum(i.paid_paise) filter (where i.status = 'issued'), 0)             as paid_paise,
  coalesce(sum(i.outstanding_paise) filter (where i.status = 'issued'), 0)      as outstanding_paise,
  coalesce(sum(i.lr_count) filter (where i.status <> 'cancelled'), 0)::int      as lr_count,
  max(i.projected_at)                                                          as projected_at,
  -- dom133 · money the customers have paid beyond what stands owed, per month of invoice. Beside outstanding_paise, never
  -- netted into it: for one invoice exactly one of the two is non-zero.
  coalesce(sum(i.credit_balance_paise) filter (where i.status = 'issued'), 0)   as credit_balance_paise
from public.rpt_invoice_facts i
group by i.account_id, i.period_month, i.customer_id, i.customer_code, i.customer_name;
comment on view public.rpt_customer_billing_report is 'Report 7/13 · Customer Billing (financial). Client scope §19.2. One row per customer per calendar month; cancelled invoices are excluded from every total, and credit notes are shown separately rather than netted silently. dom133: credit_balance_paise is the money customers have paid beyond what stands owed, shown beside outstanding_paise and never netted into it.';
grant select on public.rpt_customer_billing_report to authenticated, service_role;

comment on view public.rpt_gross_profit_report is 'Report 10/13 · Gross Profit (management). Client scope §19.3. LR grain with every roll-up dimension present (day, week, month, quarter, year, customer, mode, route, lr, master). Revenue excludes disbursements and is NET of issued credit notes, netted into the LR (so the period and customer) of the invoice line credited (dom133); GP% is NULL at zero revenue (grossProfit.ts). master_shipment_id/mawb_number (dom110) roll gross profit up by flight; NULL for LRs not yet assigned to a master shipment.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 5 · THE CATALOGUE TEXT the report screen shows. Set to absolute strings, so applying this twice changes nothing.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
update public.rpt_report_catalogue set
  summary = 'Revenue per customer per month against the previous month, with the delta in rupees and per cent. Revenue is net of credit notes. report_date is the first day of the month.',
  source_note = 'Client scope §19.3, verbatim. ASSUMPTION: "period comparison" is undefined; read as month-on-month against the previous month the customer had revenue in, and prev_period_month is exposed so a gap month is visible instead of silently mis-comparing. Revenue is the BILLED figure (issued invoices), which is what the accounts team reconciles, NET of credit notes by taxable value. DATING RULE: a credit note is netted into the period of the invoice it reverses, not the period it was issued in, so an invoice''s own month is restated when a credit note lands on it later; credited_revenue_paise shows the amount netted and billed_paise stays the gross value raised. An invoice reversed in full is not counted in invoice_count or lr_count; "reversed in full" here means the invoice reads CREDITED, which includes an invoice whose partial credit notes add up to its whole value. Such an invoice keeps its consolidated slot and its live LR links, because no full credit note released them (since dom134 the note that completes an invoice is always a full one, so this arises only for notes issued before it).',
  measure_columns = '{revenue_paise,billed_paise,invoice_count,lr_count,prev_revenue_paise,revenue_delta_paise,revenue_delta_pct,credited_revenue_paise}',
  total_columns = '{revenue_paise,billed_paise,invoice_count,lr_count,credited_revenue_paise}'
where report_key = 'customer_revenue';

update public.rpt_report_catalogue set
  summary = 'Revenue against cost on every shipment, and the same numbers rolled up by customer, mode, route or period. Revenue is net of credit notes. report_date is the LR date.',
  source_note = 'Client scope §19.3, verbatim ("per LR, customer, mode, route, period · filters: any dimension"). One definition with GROUP BY choices, not four report variants that can disagree. Arithmetic is packages/domain/src/grossProfit.ts: revenue excludes disbursements, GP% is null at zero revenue. CREDIT NOTES: revenue is net of issued credit notes by taxable value, netted into the period, customer and LR of the invoice it reverses (not the period the credit note was issued in). An LR no credit note has touched reports its charge lines; once one has, revenue is what issued invoices charged for it less what issued credit notes took back, so a re-bill counts once.'
where report_key = 'gross_profit';

update public.rpt_report_catalogue set
  source_note = 'Client scope §19.1 "Full LR detail view · filters: any LR field". Every projection column is exposed; the filter set is the canonical one plus route. CREDIT NOTES (dom133): revenue_paise is net of issued credit notes by taxable value (credited_revenue_paise on the projection is the amount), and so are gross_profit_paise and gross_profit_pct; disbursement_paise is untouched. is_invoiced and invoice_number name the LR''s latest live invoice, and an LR whose only invoice was reversed in full still reads as invoiced.'
where report_key = 'shipment';

update public.rpt_report_catalogue set
  source_note = 'Client scope §19.3, verbatim. ASSUMPTION: "trends" is undefined in the source; read as a per-calendar-month series per customer and mode, the smallest reading that makes "trend" true and matches the date-range filter on the same row. CREDIT NOTES (dom133): revenue_paise, gross_profit_paise and the revenue per shipment are net of issued credit notes, netted into the month of the LR. KNOWN LIMIT: invoiced_count counts an LR that has ever been on an invoice, so an LR whose only invoice was reversed in full by a credit note is still counted as invoiced here.'
where report_key = 'shipment_profile';

update public.rpt_report_catalogue set
  source_note = 'Client scope §19.2, verbatim. The "invoice list" field is carried as an array on the row rather than left to a drill-down. Cancelled invoices are excluded from every total; credit notes are shown as their own column and netted into net_billed_paise rather than disappearing into the billed figure. credit_balance_paise is money customers have paid beyond what stands owed (a credit note on a paid invoice); it sits beside outstanding_paise and is never netted into it.',
  measure_columns = '{invoice_count,taxable_paise,tax_paise,disbursement_paise,total_billed_paise,credited_paise,net_billed_paise,paid_paise,outstanding_paise,lr_count,credit_balance_paise}',
  total_columns = '{invoice_count,taxable_paise,tax_paise,disbursement_paise,total_billed_paise,credited_paise,net_billed_paise,paid_paise,outstanding_paise,lr_count,credit_balance_paise}'
where report_key = 'customer_billing';
