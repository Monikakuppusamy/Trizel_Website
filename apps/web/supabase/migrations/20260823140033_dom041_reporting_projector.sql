-- TRZ-RPT · 041 · the projector (RPT-01, AT-WEBQ-009)
--
-- Turns the operational tables into the read model 040 declared, and keeps it current by consuming
-- public.domain_events (008) from a per-tenant cursor. Five entity projectors plus two entry points:
--
--   public.rpt_project_shipment(account, house_record)          one LR row + its cost rows
--   public.rpt_project_invoice(account, customer_invoice)       one invoice row + its (invoice, LR) rows
--   public.rpt_project_po(account, spend_authorisation)         one PO row
--   public.rpt_refresh_reporting_projection(account)            full rebuild of one tenant
--   public.rpt_consume_events(account, max)                     incremental: events since the cursor
--
-- SECURITY INVOKER, deliberately. The caller is the LSP's own operator and RLS is in force, so every
-- read and every write is already restricted to the caller's tenant. There is no privilege boundary
-- to cross here (the portal projector 035 is definer because a CUSTOMER cannot read house_records;
-- nothing like that is true of an operator reading their own shipments). A definer function would
-- manufacture a boundary rather than protect one, so there is none. The account argument is checked
-- against the caller anyway: a projector that silently wrote nothing because RLS filtered it all out
-- would be the docs/03 §8 failure mode — silence — reintroduced at the write end.
--
-- RANGE ORDER (nerv/SESSIONS.md rule 9). plpgsql/sql function bodies are resolved at CALL time, so
-- this file may reference house_records.picked_up_at (migration 050) and still apply from an empty
-- database. That is exactly why the projector is a function and not a view; migration 022 paid for
-- this lesson with a clean-room run.
--
-- MONEY. Integer paise everywhere. GP is computed here with the same three lines as
-- packages/domain/src/grossProfit.ts (revenue excludes disbursements; GP% is NULL at zero revenue),
-- and packages/domain/tests/rptReports.integration.test.ts reconciles a real LR against that module
-- rather than against this SQL.

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- helpers
-- ─────────────────────────────────────────────────────────────────────────────────────────────────

-- The IST calendar day of an instant. Founder-facing times are IST, the Engine stores instants
-- (feedback_times_in_ist); every report date filter goes through this so "22 August" means the same
-- day to the operator holding the paper as it does to the query.
create or replace function public.rpt_ist_date(p_at timestamptz)
returns date language sql immutable set search_path = '' as $$
  select (p_at at time zone 'Asia/Kolkata')::date
$$;
grant execute on function public.rpt_ist_date(timestamptz) to authenticated, service_role;

-- Ageing bucket for an outstanding invoice, on the brackets the client scope §19.2 asks to filter
-- by. DELEGATES to public.ar_ageing_bucket() (migration 018), which is the one definition: the
-- tracker a finance seat reads and the report an operator exports must not be able to disagree
-- about what "31-60" means. Kept as a named function rather than deleted because the reporting
-- projection is meant to be readable on its own terms.
create or replace function public.rpt_ageing_bucket(p_days integer)
returns text language sql immutable set search_path = '' as $$
  select public.ar_ageing_bucket(p_days)
$$;
grant execute on function public.rpt_ageing_bucket(integer) to authenticated, service_role;

-- SUPERSEDED BY FIN-10. This took the invoice status and nothing else, because nothing else existed:
-- draft → PENDING, issued → SUBMITTED, cancelled → CANCELLED, with COURIERED and PAID unreachable.
-- public.provision_entries and public.invoice_receipts (018) now carry the facts it was standing in
-- for, so the projector calls public.provision_submission_status() with all five inputs and this
-- one-argument version is dropped rather than left behind to be called by mistake.
drop function if exists public.rpt_submission_status(text);

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · SHIPMENT · one LR, plus every cost line on it
-- ─────────────────────────────────────────────────────────────────────────────────────────────────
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
    charge_line_count, cost_line_count,
    invoice_id, invoice_number, invoice_date, invoice_status, invoice_kind, is_invoiced,
    pre_alert_reference, pre_alert_status, pre_alert_sent_at,
    last_event_type, last_event_at, activity_date_ist, period_month, projected_at)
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
    coalesce(chg.revenue_paise, 0), coalesce(chg.disbursement_paise, 0), coalesce(cst.cost_paise, 0),
    coalesce(chg.revenue_paise, 0) - coalesce(cst.cost_paise, 0),
    -- GP% is undefined at zero revenue: NULL, never 0, never Infinity (grossProfit.ts)
    case when coalesce(chg.revenue_paise, 0) = 0 then null
         else round(((coalesce(chg.revenue_paise,0) - coalesce(cst.cost_paise,0))::numeric * 100)
                    / chg.revenue_paise, 4) end,
    coalesce(chg.line_count, 0), coalesce(cst.line_count, 0),
    inv.id, inv.invoice_number, inv.invoice_date, inv.status::text, inv.kind::text, (inv.id is not null),
    pa.reference, pa.status, pa.sent_at,
    ev.last_event_type, ev.last_event_at,
    public.rpt_ist_date(coalesce(ev.last_event_at, hr.last_modified)),
    date_trunc('month', coalesce(hr.lr_date, public.rpt_ist_date(hr.created_at)))::date,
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
  left join lateral (
    -- an issued invoice outranks a draft; the newest wins inside a status
    select ci.id, ci.invoice_number, ci.invoice_date, ci.status, ci.kind
    from public.invoice_lr_links il
    join public.customer_invoices ci on ci.id = il.customer_invoice_id
    where il.house_record_id = hr.id
    order by case ci.status when 'issued' then 0 when 'draft' then 1 else 2 end, ci.created_at desc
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
    invoice_id = excluded.invoice_id, invoice_number = excluded.invoice_number,
    invoice_date = excluded.invoice_date, invoice_status = excluded.invoice_status,
    invoice_kind = excluded.invoice_kind, is_invoiced = excluded.is_invoiced,
    pre_alert_reference = excluded.pre_alert_reference, pre_alert_status = excluded.pre_alert_status,
    pre_alert_sent_at = excluded.pre_alert_sent_at,
    last_event_type = excluded.last_event_type, last_event_at = excluded.last_event_at,
    activity_date_ist = excluded.activity_date_ist, period_month = excluded.period_month,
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

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · INVOICE · one invoice row, plus one row per LR on it
-- ─────────────────────────────────────────────────────────────────────────────────────────────────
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
    credited_paise, paid_paise, outstanding_paise,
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
                             public.invoice_paid_paise(ci.id)     as paid_paise) ar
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

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · PO · one blanket purchase order, summed from the append-only ledger
-- ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.rpt_project_po(p_account_id uuid, p_spend_authorisation_id uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.rpt_po_facts as f (
    account_id, source_spend_authorisation_id, po_number,
    customer_id, customer_code, customer_name,
    authorised_paise, consumed_paise, remaining_paise, utilisation_pct,
    alert_threshold_pct, threshold_reached, status, effective_date, expiry_date,
    drawdown_count, invoice_count, last_drawdown_at, report_date, period_month, projected_at)
  select
    sa.account_id, sa.id, sa.po_number,
    cr.id, cr.customer_code::text, cr.customer_name::text,
    round(sa.authorised_amount * 100)::bigint,
    coalesce(led.consumed_paise, 0),
    round(sa.authorised_amount * 100)::bigint - coalesce(led.consumed_paise, 0),
    case when round(sa.authorised_amount * 100)::bigint = 0 then null
         else round((coalesce(led.consumed_paise,0)::numeric * 100) / round(sa.authorised_amount * 100), 4) end,
    sa.alert_threshold_pct,
    case when round(sa.authorised_amount * 100)::bigint = 0 then false
         else ((coalesce(led.consumed_paise,0)::numeric * 100) / round(sa.authorised_amount * 100))
              >= sa.alert_threshold_pct end,
    sa.status::text, sa.effective_date, sa.expiry_date,
    coalesce(led.drawdown_count, 0), coalesce(led.invoice_count, 0), led.last_drawdown_at,
    coalesce(sa.effective_date, public.rpt_ist_date(sa.created_at)),
    date_trunc('month', coalesce(sa.effective_date, public.rpt_ist_date(sa.created_at)))::date,
    now()
  from public.spend_authorisations sa
  left join public.customer_relationships cr on cr.id = sa.customer_id
  left join lateral (
    -- the ledger is the authority: a draw adds, a reverse subtracts (014)
    select sum(case l.direction when 'draw' then l.amount_paise else -l.amount_paise end) as consumed_paise,
           count(*)::int                                       as drawdown_count,
           count(distinct l.customer_invoice_id)::int           as invoice_count,
           max(l.created_at)                                    as last_drawdown_at
    from public.spend_drawdown_ledger l where l.spend_authorisation_id = sa.id
  ) led on true
  where sa.id = p_spend_authorisation_id and sa.account_id = p_account_id
  on conflict (account_id, source_spend_authorisation_id) do update set
    po_number = excluded.po_number,
    customer_id = excluded.customer_id, customer_code = excluded.customer_code, customer_name = excluded.customer_name,
    authorised_paise = excluded.authorised_paise, consumed_paise = excluded.consumed_paise,
    remaining_paise = excluded.remaining_paise, utilisation_pct = excluded.utilisation_pct,
    alert_threshold_pct = excluded.alert_threshold_pct, threshold_reached = excluded.threshold_reached,
    status = excluded.status, effective_date = excluded.effective_date, expiry_date = excluded.expiry_date,
    drawdown_count = excluded.drawdown_count, invoice_count = excluded.invoice_count,
    last_drawdown_at = excluded.last_drawdown_at, report_date = excluded.report_date,
    period_month = excluded.period_month, projected_at = now()
  returning f.id into v_id;
  return v_id;
end $$;
grant execute on function public.rpt_project_po(uuid, uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- 4 · FULL REBUILD · everything the caller can see on this account
-- ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.rpt_refresh_reporting_projection(p_account_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_hr uuid; v_inv uuid; v_po uuid;
  v_ships int := 0; v_invs int := 0; v_pos int := 0;
  v_max_event bigint;
begin
  -- the cursor is taken BEFORE the rebuild, so an event that lands mid-rebuild is replayed rather
  -- than skipped. Replaying is free (every projector is an upsert); skipping is a silently wrong report.
  select coalesce(max(e.id), 0) into v_max_event
    from public.domain_events e where e.account_id = p_account_id;

  -- ORPHANS FIRST, then rebuild. A fact whose source row is gone must leave the report - and it has
  -- to leave BEFORE the upserts, not after: rpt_shipment_facts carries a unique (account_id,
  -- lr_number), so a rebuild after the source was recreated would hit that index instead of the
  -- (account_id, source_house_record_id) arbiter, and the whole refresh would abort. Found by doing
  -- exactly that on the lane database.
  delete from public.rpt_shipment_facts f where f.account_id = p_account_id
    and not exists (select 1 from public.house_records hr where hr.id = f.source_house_record_id);
  delete from public.rpt_invoice_facts f where f.account_id = p_account_id
    and not exists (select 1 from public.customer_invoices ci where ci.id = f.source_customer_invoice_id);
  delete from public.rpt_invoice_lr_facts f where f.account_id = p_account_id
    and not exists (select 1 from public.customer_invoices ci where ci.id = f.source_customer_invoice_id);
  delete from public.rpt_po_facts f where f.account_id = p_account_id
    and not exists (select 1 from public.spend_authorisations sa where sa.id = f.source_spend_authorisation_id);
  delete from public.rpt_cost_facts f where f.account_id = p_account_id
    and not exists (select 1 from public.lr_cost_lines cl where cl.id = f.source_lr_cost_line_id);

  for v_hr in select hr.id from public.house_records hr where hr.account_id = p_account_id loop
    perform public.rpt_project_shipment(p_account_id, v_hr); v_ships := v_ships + 1;
  end loop;
  for v_inv in select ci.id from public.customer_invoices ci where ci.account_id = p_account_id loop
    perform public.rpt_project_invoice(p_account_id, v_inv); v_invs := v_invs + 1;
  end loop;
  for v_po in select sa.id from public.spend_authorisations sa where sa.account_id = p_account_id loop
    perform public.rpt_project_po(p_account_id, v_po); v_pos := v_pos + 1;
  end loop;

  insert into public.rpt_projection_state as s (
    account_id, last_event_id, last_full_refresh_at, shipment_rows, invoice_rows, invoice_lr_rows, cost_rows, po_rows, last_error, last_modified)
  values (
    p_account_id, v_max_event, now(),
    (select count(*) from public.rpt_shipment_facts f where f.account_id = p_account_id),
    (select count(*) from public.rpt_invoice_facts f where f.account_id = p_account_id),
    (select count(*) from public.rpt_invoice_lr_facts f where f.account_id = p_account_id),
    (select count(*) from public.rpt_cost_facts f where f.account_id = p_account_id),
    (select count(*) from public.rpt_po_facts f where f.account_id = p_account_id),
    null, now())
  on conflict (account_id) do update set
    last_event_id = excluded.last_event_id, last_full_refresh_at = excluded.last_full_refresh_at,
    shipment_rows = excluded.shipment_rows, invoice_rows = excluded.invoice_rows,
    invoice_lr_rows = excluded.invoice_lr_rows, cost_rows = excluded.cost_rows, po_rows = excluded.po_rows,
    last_error = null, last_modified = now();

  return jsonb_build_object('mode','full','account_id',p_account_id,'cursor',v_max_event,
                            'shipments',v_ships,'invoices',v_invs,'pos',v_pos);
end $$;
grant execute on function public.rpt_refresh_reporting_projection(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- 5 · INCREMENTAL · consume domain_events from the cursor (AT-WEBQ-009's acceptance criterion:
--     "inserting booking domain events results in correct rows in the booking-register projection")
--
--     The map from an event to the rows it dirties:
--       entity 'lr'                  → that LR (which re-derives its cost lines)
--       entity 'master_shipment'     → every LR riding that master (MAWB, flight, ETD/ETA move)
--       entity 'booking'             → the LR the booking became, when it has become one
--       entity 'invoice'             → that invoice, and every LR it bills
--       entity 'spend_authorisation' → that PO
--     An unknown entity type is counted and skipped, never guessed at.
-- ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.rpt_consume_events(p_account_id uuid, p_max int default 5000)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_from      bigint;
  v_to        bigint;
  v_e         record;
  v_id        uuid;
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
