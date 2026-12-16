-- TRZ-RPT · 098 · period roll-ups beyond month (RPT-03, AT-FIN-028)
--
-- Client scope §19.3 names "per LR, customer, mode, route, period" for the Gross Profit report.
-- 040/041/042 built the month roll-up only (period_month). This adds day, week, quarter and year
-- alongside it, on the same LR-grain row, so a roll-up is still a GROUP BY choice over one
-- definition rather than five report variants that can disagree.
--
-- period_month stays exactly as it was: this migration is additive only.

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 1 · THE FOUR NEW COLUMNS, backfilled from the same inputs period_month already uses, and
--     indexed the same way (account_id, <period>, customer_id).
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
alter table public.rpt_shipment_facts
  add column if not exists period_day date,
  add column if not exists period_week date,
  add column if not exists period_quarter date,
  add column if not exists period_year date;

update public.rpt_shipment_facts
   set period_day     = date_trunc('day', coalesce(lr_date, created_date_ist))::date,
       period_week    = date_trunc('week', coalesce(lr_date, created_date_ist))::date,
       period_quarter = date_trunc('quarter', coalesce(lr_date, created_date_ist))::date,
       period_year    = date_trunc('year', coalesce(lr_date, created_date_ist))::date
 where period_day is null;

create index if not exists rpt_shipment_facts_account_day_idx     on public.rpt_shipment_facts (account_id, period_day, customer_id);
create index if not exists rpt_shipment_facts_account_week_idx    on public.rpt_shipment_facts (account_id, period_week, customer_id);
create index if not exists rpt_shipment_facts_account_quarter_idx on public.rpt_shipment_facts (account_id, period_quarter, customer_id);
create index if not exists rpt_shipment_facts_account_year_idx    on public.rpt_shipment_facts (account_id, period_year, customer_id);

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 2 · THE PROJECTOR · public.rpt_project_shipment, redefined from 041 with the four new columns
--     derived the same way as period_month (date_trunc over the LR's own date, or the IST day it
--     was created on when it has none), and carried through the ON CONFLICT upsert.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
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

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 3 · MANAGEMENT 10 · GROSS PROFIT REPORT, redefined from 042 with the four new period columns
--     alongside period_month, on the same LR-grain row.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- CREATE OR REPLACE VIEW may only APPEND columns, never rename or reorder existing ones (Postgres
-- refuses "cannot change name of view column"), so the four new roll-ups go after every column
-- 042 already defined, not alongside period_month where a reader would expect them.
create or replace view public.rpt_gross_profit_report with (security_invoker = true) as
select
  f.account_id,
  coalesce(f.lr_date, f.created_date_ist)              as report_date,
  f.period_month,
  f.lr_number, f.lr_date,
  f.customer_id, f.customer_code, f.customer_name,
  f.mode, f.status, f.route, f.origin_code, f.destination_code,
  f.consignor_name, f.consignee_name,
  f.chargeable_weight,
  f.revenue_paise,
  f.disbursement_paise,
  f.cost_paise,
  f.gross_profit_paise,
  f.gross_profit_pct,
  f.charge_line_count, f.cost_line_count,
  f.invoice_number, f.invoice_status,
  f.projected_at,
  f.period_day, f.period_week, f.period_quarter, f.period_year
from public.rpt_shipment_facts f;
comment on view public.rpt_gross_profit_report is 'Report 10/13 · Gross Profit (management). Client scope §19.3. LR grain with every roll-up dimension present (day, week, month, quarter, year, customer, mode, route, lr). Revenue excludes disbursements; GP% is NULL at zero revenue (grossProfit.ts).';
grant select on public.rpt_gross_profit_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 4 · THE CATALOGUE · gross_profit now offers day/week/quarter/year alongside the existing
--     customer/mode/route/period/lr roll-ups. Updated in place: the catalogue is seed data
--     inserted by migration 042, not re-run here.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
update public.rpt_report_catalogue
   set group_by_keys = '{customer,mode,route,period,day,week,quarter,year,lr}'
 where report_key = 'gross_profit';
