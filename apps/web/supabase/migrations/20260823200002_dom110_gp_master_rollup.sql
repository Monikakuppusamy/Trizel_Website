-- TRZ-RPT · 105 · master-shipment roll-up on gross profit (AT-FIN-026, RPT-03)
--
-- Adds master_shipment_id and mawb_number to rpt_gross_profit_report so the reports screen can
-- roll gross profit up by the flight a house shipment travelled on, alongside the existing
-- customer/mode/route/period/lr dimensions. rpt_shipment_facts already carries both columns
-- (dom040) and rpt_project_shipment() already populates them via a left join to master_shipments
-- (dom040/dom041), so no fact-table or projector change is needed here — only the read view and
-- the catalogue row that advertises the dimension to the report builder.
--
-- CREATE OR REPLACE VIEW forbids renaming or reordering existing output columns, so the two new
-- columns are appended at the end, verbatim copy of the view body otherwise - and that body is
-- dom098's, NOT dom042's as this file originally said.
--
-- Why that mattered enough to rewrite the file: this migration was authored on 18 Sep against
-- dom042's definition, and dom098 has since replaced the same view and APPENDED period_day,
-- period_week, period_quarter and period_year. Replacing the view with a dom042-derived body
-- would have dropped those four, and postgres refuses: `cannot drop columns from view`, measured
-- on the renumbered tree before this fix. The four are therefore carried through verbatim, in
-- dom098's order and position, with master_shipment_id and mawb_number after them, because
-- append-only leaves no other position available.
--
-- The catalogue row below had the SAME staleness and it would have been SILENT: dom098 set
-- group_by_keys to '{customer,mode,route,period,day,week,quarter,year,lr}' and this file set it
-- to a list without the four period keys. An UPDATE cannot fail the way the view does, so the
-- report builder would simply have stopped offering day, week, quarter and year roll-ups with
-- nothing anywhere saying so. The list below is the union.
--
-- A house shipment not yet assigned to a flight has master_shipment_id/mawb_number both NULL.
-- Grouping by 'master' therefore produces an explicit NULL-keyed bucket for unassigned LRs rather
-- than dropping them — consistent with gross_profit_pct returning NULL rather than silently
-- coercing to 0 at zero revenue (grossProfit.ts).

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
  f.period_day, f.period_week, f.period_quarter, f.period_year,
  f.master_shipment_id,
  f.mawb_number
from public.rpt_shipment_facts f;
comment on view public.rpt_gross_profit_report is 'Report 10/13 · Gross Profit (management). Client scope §19.3. LR grain with every roll-up dimension present (day, week, month, quarter, year, customer, mode, route, lr, master). Revenue excludes disbursements; GP% is NULL at zero revenue (grossProfit.ts). master_shipment_id/mawb_number (dom110) roll gross profit up by flight; NULL for LRs not yet assigned to a master shipment.';
grant select on public.rpt_gross_profit_report to authenticated, service_role;

update public.rpt_report_catalogue
set group_by_keys = '{customer,mode,route,period,day,week,quarter,year,lr,master}'
where report_key = 'gross_profit';
