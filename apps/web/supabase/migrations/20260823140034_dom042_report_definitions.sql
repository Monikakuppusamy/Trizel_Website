-- TRZ-RPT · 042 · the thirteen reports (RPT-02/RPT-03, AT-CRIT-009, AT-WEBQ-010)
--
-- ── WHICH THIRTEEN, AND WHY THESE ─────────────────────────────────────────────────────────────────
-- The Malvin → Broekman proposal (Aug 2026) §4.1 names all thirteen explicitly:
--     Operational  Booking · DSR · Shipment · POD Pending · Invoice Submission
--     Financial    Outstanding · Customer Billing · Consolidated Invoice
--     Management   Shipment Profile · Gross Profit · Customer Revenue · Transporter Cost · PO Utilisation
-- docs/01 §20 compresses them to "Operational (8): five names and related · Financial (5)" and never
-- names Outstanding, Customer Billing or Shipment Profile. Where the two disagree the PROPOSAL wins:
-- it is the more specific document and it is what the client was actually promised (docs/15 row 13).
--
-- The FIELD LIST and FILTERS of every one of the thirteen come from the client's own scope brief,
-- `docs/trizel_lsp_domestic_scope.md` §19.1/19.2/19.3 (plus §14.1 for the DSR's columns), which is
-- the document Nagi's proposal was written from. So almost nothing here is inferred; the three
-- reports that needed a judgement call say so in `source_note` on their catalogue row, in the words
-- an operator would need to challenge them.
--
-- ── EVERY REPORT IS A VIEW OVER THE PROJECTION, AND ONLY OVER THE PROJECTION ──────────────────────
-- AT-WEBQ-009/010 and docs/06 §6.2: a report never reads an operational table. Each view below reads
-- rpt_* tables and nothing else, and `20260823140035_dom043_report_touching_guard.sql` walks pg_depend
-- for every catalogue row to prove it — automatically, on every clean-room run, so the next person
-- to add a convenient join to house_records gets a red test instead of the docs/03 §8 incident.
--
-- security_invoker = true on every view (the model migration 022 set for dsr_rows): the caller's RLS
-- on the projection tables applies through the view. A definer view here would be a cross-tenant
-- leak, and pgTAP asserts the option is set on all thirteen.
--
-- ── ONE SHARED FILTER MODEL ───────────────────────────────────────────────────────────────────────
-- Every view exposes the same canonical filter columns, so the API applies one WHERE builder to all
-- thirteen instead of thirteen bespoke handlers:
--     report_date   the date THIS report is filtered on (its meaning differs per report and is
--                   named in `summary`; the operator sees the column header)
--     customer_id · customer_code · customer_name        the customer filter
--     mode · status · route                              where the report has them
--     vendor_name · ageing_bucket · po_number            report-specific, declared in `filters`
-- A report that does not support a filter simply does not list it in rpt_report_catalogue.filters,
-- and the API refuses that filter rather than ignoring it silently.
--
-- ── RANGE ORDER (rule 9) ──────────────────────────────────────────────────────────────────────────
-- These are VIEWS, so their column references are resolved NOW. They read only migration 040 tables.
-- No reference to any 05x column appears here — that is what broke migration 022 from empty.

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- OPERATIONAL 1 · BOOKING REPORT
-- Client scope §19.1: "LR no, shipper, consignee, route, mode, status, created date"
--                     filters: date range, customer, mode, status
-- The field list is at LR grain (it starts with "LR no"), so this is the register of LRs BOOKED IN
-- the period, with the originating booking request attached when the LR came from one. Both readings
-- of the word "booking" are therefore served by one report.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_booking_report with (security_invoker = true) as
select
  f.account_id,
  f.created_date_ist                                   as report_date,
  f.lr_number,
  f.lr_date,
  f.consignor_name                                     as shipper,
  f.consignee_name                                     as consignee,
  f.route,
  f.origin_code, f.destination_code,
  f.mode,
  f.status,
  f.customer_id, f.customer_code, f.customer_name,
  f.po_number,
  f.declared_pieces                                    as pieces,
  f.gross_weight_declared                              as declared_weight,
  f.booking_source,
  f.booking_status,
  f.booking_requested_at,
  case when f.booking_id is null then null
       else 'REQ-' || upper(substring(replace(f.booking_id::text, '-', '') from 1 for 8)) end
                                                       as booking_reference,
  f.source_created_at                                  as created_at,
  f.projected_at
from public.rpt_shipment_facts f;
comment on view public.rpt_booking_report is 'Report 1/13 · Booking (operational). Client scope §19.1. report_date = the IST day the LR was created.';
grant select on public.rpt_booking_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- OPERATIONAL 2 · DAILY STATUS REPORT (DSR)
-- Client scope §14.1 columns, §14.2 filters (date range, customer, mode, status, route).
-- NOT the same object as public.dsr_rows (migration 022). That view is SVC's LIVE operational read
-- and stays exactly as it is; this is the projection-backed REPORT, which is what go-live criterion 5
-- asks for and what AT-WEBQ-010 requires. A vitest reconciles the two so the projection is provably
-- faithful rather than merely different.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_dsr_report with (security_invoker = true) as
select
  f.account_id,
  f.activity_date_ist                                  as report_date,
  f.lr_number,
  f.mawb_number,
  f.consignor_name                                     as shipper,
  f.consignee_name                                     as consignee,
  coalesce(f.origin_city, f.origin_code, f.origin_state)                as origin,
  coalesce(f.destination_city, f.destination_code, f.destination_state) as destination,
  f.route,
  f.mode,
  f.declared_pieces                                    as pieces,
  f.chargeable_weight,
  f.flight_number,
  f.etd, f.eta,
  f.status,
  coalesce(f.invoice_status, 'not invoiced')           as invoice_status,
  f.customer_invoice_refs,
  f.customer_id, f.customer_code, f.customer_name,
  f.pre_alert_reference,
  f.last_event_type, f.last_event_at,
  f.projected_at
from public.rpt_shipment_facts f;
comment on view public.rpt_dsr_report is 'Report 2/13 · Daily Status Report (operational). Client scope §14.1/§14.2. report_date = the IST day of the last activity on the LR.';
grant select on public.rpt_dsr_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- OPERATIONAL 3 · SHIPMENT REPORT
-- Client scope §19.1: "Full LR detail view · filters: any LR field". The widest view: every column
-- the projection carries about one LR, money included (this is an internal report).
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_shipment_report with (security_invoker = true) as
select
  f.account_id,
  coalesce(f.lr_date, f.created_date_ist)              as report_date,
  f.lr_number, f.lr_date, f.pickup_date,
  f.customer_id, f.customer_code, f.customer_name,
  f.mode, f.payment_mode, f.status, f.is_open,
  f.consignor_name, f.consignee_name, f.commodity,
  f.origin_code, f.origin_city, f.origin_state,
  f.destination_code, f.destination_city, f.destination_state, f.route,
  f.mawb_number, f.flight_number, f.mawb_assigned_at, f.etd, f.atd, f.eta, f.ata,
  f.declared_pieces, f.gross_weight_declared, f.gross_weight_actual,
  f.airport_weight, f.airline_confirmed_weight, f.volumetric_weight, f.chargeable_weight,
  f.customer_invoice_refs, f.e_way_bill_numbers, f.po_number,
  f.picked_up_at, f.delivered_at, f.pod_received_at, f.recipient_name, f.closed_at,
  f.revenue_paise, f.disbursement_paise, f.cost_paise, f.gross_profit_paise, f.gross_profit_pct,
  f.charge_line_count, f.cost_line_count,
  f.invoice_number, f.invoice_date, f.invoice_status, f.invoice_kind, f.is_invoiced,
  f.pre_alert_reference, f.pre_alert_status, f.pre_alert_sent_at,
  f.last_event_type, f.last_event_at, f.source_created_at as created_at,
  f.projected_at
from public.rpt_shipment_facts f;
comment on view public.rpt_shipment_report is 'Report 3/13 · Shipment (operational). Client scope §19.1 "full LR detail view". report_date = LR date, falling back to the creation day.';
grant select on public.rpt_shipment_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- OPERATIONAL 4 · POD PENDING REPORT
-- Client scope §19.1: "Delivered LRs without POD received date · filters: customer, date range".
-- The threshold column is the tenant's own `ops.exceptions.pod_pending_hours` (48 h by default,
-- packages/domain/src/opsConfig.ts); it is NOT hard-coded here, and the report exposes the raw hours
-- so a tenant that changes the threshold changes the exception flag without a migration.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_pod_pending_report with (security_invoker = true) as
select
  f.account_id,
  public.rpt_ist_date(f.delivered_at)                  as report_date,
  f.lr_number, f.lr_date,
  f.customer_id, f.customer_code, f.customer_name,
  f.mode, f.status, f.route,
  f.consignee_name                                     as consignee,
  f.recipient_name,
  f.delivered_at,
  f.pod_pending_hours                                  as hours_pending,
  f.declared_pieces                                    as pieces,
  f.chargeable_weight,
  f.mawb_number, f.flight_number,
  f.projected_at
from public.rpt_shipment_facts f
where f.pod_pending;
comment on view public.rpt_pod_pending_report is 'Report 4/13 · POD Pending (operational). Client scope §19.1. Rows are LRs delivered with no POD received. report_date = the IST day of delivery.';
grant select on public.rpt_pod_pending_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- OPERATIONAL 5 · INVOICE SUBMISSION REPORT
-- Client scope §19.1: "Invoice no, date, amount, submission status, outstanding days"
--                     filters: customer, date range, status
-- submission_status came from the invoice status alone while FIN-10 had no owner, which left
-- COURIERED and PAID unreachable. Wave 5 built `provision_entries` and `invoice_receipts` (018) and
-- the projector now reads them, so every value in the client's own vocabulary is reachable, plus
-- CREDITED for an invoice reversed in full by a credit note (017) — a state the client's tracker had
-- no word for because it had no credit note.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_invoice_submission_report with (security_invoker = true) as
select
  i.account_id,
  i.report_date,
  i.invoice_number,
  i.invoice_date,
  i.kind                                               as invoice_kind,
  i.status                                             as invoice_status,
  i.customer_id, i.customer_code, i.customer_name,
  i.grand_total_paise                                  as amount_paise,
  i.taxable_paise, i.total_tax_paise, i.disbursement_paise,
  i.submission_state,
  i.submission_status,
  i.submission_date,
  i.courier_date,
  i.payment_date,
  i.due_date,
  i.credited_paise,
  i.paid_paise,
  i.outstanding_paise,
  i.days_outstanding,
  i.ageing_bucket,
  i.lr_count, i.lr_numbers,
  i.po_reference,
  i.projected_at
from public.rpt_invoice_facts i;
comment on view public.rpt_invoice_submission_report is 'Report 5/13 · Invoice Submission (operational). Client scope §19.1. submission_status is computed from the FIN-10 tracker (018), the credit notes (017) and the receipts; PENDING, SUBMITTED, COURIERED, PAID, CREDITED and CANCELLED are all reachable.';
grant select on public.rpt_invoice_submission_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- FINANCIAL 6 · OUTSTANDING REPORT
-- Client scope §19.2: "Customer, invoice no, amount, age (days), status · filters: customer, ageing bracket"
-- An invoice is outstanding when it has been ISSUED and something is still owed on it. What is owed
-- is the face value less what has been CREDITED (017) and less what has been RECEIVED (018), so a
-- half-paid invoice ages on the half that is still owed and a fully credited one leaves the report
-- entirely. Until wave 5 there was no payment record at all and every issued invoice sat here for
-- its full value: the arithmetic below is unchanged, the inputs are now real.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_outstanding_report with (security_invoker = true) as
select
  i.account_id,
  i.report_date,
  i.customer_id, i.customer_code, i.customer_name,
  i.invoice_number,
  i.invoice_date,
  i.kind                                               as invoice_kind,
  i.grand_total_paise                                  as amount_paise,
  i.credited_paise,
  i.paid_paise,
  i.outstanding_paise,
  i.days_outstanding                                   as age_days,
  i.due_date,
  i.ageing_bucket,
  i.submission_status                                  as status,
  i.po_reference,
  i.lr_count, i.lr_numbers,
  i.projected_at
from public.rpt_invoice_facts i
where i.status = 'issued' and i.outstanding_paise > 0;
comment on view public.rpt_outstanding_report is 'Report 6/13 · Outstanding (financial). Client scope §19.2. Issued invoices with something still owed: face value less credit notes (017) less receipts (018).';
grant select on public.rpt_outstanding_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- FINANCIAL 7 · CUSTOMER BILLING REPORT
-- Client scope §19.2: "Customer, invoice list, total revenue for period · filters: customer, date range"
-- One row per customer per calendar month, carrying the invoice list itself so the "invoice list"
-- field is literally present rather than implied by a drill-down.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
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
  max(i.projected_at)                                                          as projected_at
from public.rpt_invoice_facts i
group by i.account_id, i.period_month, i.customer_id, i.customer_code, i.customer_name;
comment on view public.rpt_customer_billing_report is 'Report 7/13 · Customer Billing (financial). Client scope §19.2. One row per customer per calendar month; cancelled invoices are excluded from every total, and credit notes are shown separately rather than netted silently.';
grant select on public.rpt_customer_billing_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- FINANCIAL 8 · CONSOLIDATED INVOICE REPORT
-- Client scope §19.2: "Multi-LR invoice in Broekman's prescribed format · filters: customer, date range"
-- ASSUMPTION, FLAGGED: Broekman's prescribed format has never been supplied (no sample invoice is in
-- the program folder and none was requested in the workshop pack). This report is therefore the
-- CONTENT of a consolidated invoice — header plus one line per LR, which is what "multi-LR invoice"
-- can only mean — and not a facsimile of a layout nobody here has seen. The layout is a document
-- generator's problem (TRZ-DOC), and swapping it changes rendering, not this data.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_consolidated_invoice_report with (security_invoker = true) as
select
  x.account_id,
  x.report_date,
  x.invoice_number,
  x.invoice_date,
  x.invoice_status,
  x.customer_id, x.customer_code, x.customer_name,
  i.period_start, i.period_end,
  i.po_reference,
  i.gst_type,
  i.place_of_supply,
  x.lr_number,
  x.lr_date,
  x.mode,
  x.route, x.origin_code, x.destination_code,
  x.consignor_name, x.consignee_name,
  x.declared_pieces                                    as pieces,
  x.chargeable_weight,
  x.taxable_paise,
  x.disbursement_paise,
  x.tax_paise,
  x.line_total_paise,
  i.grand_total_paise                                  as invoice_total_paise,
  i.lr_count                                           as invoice_lr_count,
  x.projected_at
from public.rpt_invoice_lr_facts x
join public.rpt_invoice_facts i
  on i.account_id = x.account_id and i.source_customer_invoice_id = x.source_customer_invoice_id
where x.invoice_kind = 'consolidated';
comment on view public.rpt_consolidated_invoice_report is 'Report 8/13 · Consolidated Invoice (financial). Client scope §19.2. Header plus one line per LR. ASSUMPTION: Broekman''s prescribed LAYOUT has never been supplied; this is the content, not a facsimile.';
grant select on public.rpt_consolidated_invoice_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- MANAGEMENT 9 · SHIPMENT PROFILE REPORT
-- Client scope §19.3: "Volume, weight, revenue trends per customer · filters: customer, mode, date range"
-- ASSUMPTION, FLAGGED: "trends" is not defined. Read here as a per-calendar-month series per customer
-- and mode, which is the smallest reading that makes "trend" true and matches the date-range filter
-- the same row of the scope asks for. A different bucket (week, quarter) is a GROUP BY change, not a
-- schema change.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_shipment_profile_report with (security_invoker = true) as
select
  f.account_id,
  f.period_month                                       as report_date,
  f.period_month,
  f.customer_id, f.customer_code, f.customer_name,
  f.mode,
  count(*)::int                                        as shipment_count,
  coalesce(sum(f.declared_pieces), 0)::int             as pieces,
  coalesce(sum(f.gross_weight_declared), 0)            as declared_weight,
  coalesce(sum(f.chargeable_weight), 0)                as chargeable_weight,
  coalesce(sum(f.revenue_paise), 0)                    as revenue_paise,
  coalesce(sum(f.cost_paise), 0)                       as cost_paise,
  coalesce(sum(f.gross_profit_paise), 0)               as gross_profit_paise,
  case when coalesce(sum(f.revenue_paise), 0) = 0 then null
       else round((sum(f.gross_profit_paise)::numeric * 100) / sum(f.revenue_paise), 4) end
                                                       as gross_profit_pct,
  case when count(*) = 0 then null
       else round(coalesce(sum(f.revenue_paise),0)::numeric / count(*), 2) end
                                                       as revenue_per_shipment_paise,
  count(*) filter (where f.is_invoiced)::int           as invoiced_count,
  max(f.projected_at)                                  as projected_at
from public.rpt_shipment_facts f
group by f.account_id, f.period_month, f.customer_id, f.customer_code, f.customer_name, f.mode;
comment on view public.rpt_shipment_profile_report is 'Report 9/13 · Shipment Profile (management). Client scope §19.3. ASSUMPTION: "trends" read as a per-calendar-month series per customer and mode.';
grant select on public.rpt_shipment_profile_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- MANAGEMENT 10 · GROSS PROFIT REPORT
-- Client scope §19.3: "Revenue, cost, GP, GP% — per LR, customer, mode, route, period · filters: any dimension"
-- The base grain is the LR and every roll-up dimension is a column on the same row, so "per customer",
-- "per route", "per mode" and "per period" are GROUP BY choices the API offers over ONE definition
-- rather than four report variants that can disagree.
-- The arithmetic is packages/domain/src/grossProfit.ts, honoured to the letter: revenue EXCLUDES
-- disbursements, and GP% is NULL at zero revenue (never 0, never Infinity). A vitest reconciles a
-- real LR against that module rather than against this SQL.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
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
  f.projected_at
from public.rpt_shipment_facts f;
comment on view public.rpt_gross_profit_report is 'Report 10/13 · Gross Profit (management). Client scope §19.3. LR grain with every roll-up dimension present. Revenue excludes disbursements; GP% is NULL at zero revenue (grossProfit.ts).';
grant select on public.rpt_gross_profit_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- MANAGEMENT 11 · CUSTOMER REVENUE REPORT
-- Client scope §19.3: "Revenue per customer with period comparison · filters: date range"
-- ASSUMPTION, FLAGGED: "period comparison" is not defined. Read here as month-on-month: each row
-- carries the customer's revenue for that calendar month AND the previous month it had revenue in,
-- with the delta. `prev_period_month` is exposed rather than assumed to be "last month", because a
-- customer with a gap month would otherwise be compared against a month that is not adjacent and no
-- one would see it.
-- Revenue is the BILLED figure (issued invoices), not the accrued charge lines, because this is the
-- report the accounts team reconciles against what left the building.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_customer_revenue_report with (security_invoker = true) as
with billed as (
  select
    i.account_id, i.period_month, i.customer_id, i.customer_code, i.customer_name,
    coalesce(sum(i.taxable_paise) filter (where i.status = 'issued'), 0)     as revenue_paise,
    coalesce(sum(i.grand_total_paise) filter (where i.status = 'issued'), 0) as billed_paise,
    count(*) filter (where i.status = 'issued')::int                         as invoice_count,
    coalesce(sum(i.lr_count) filter (where i.status = 'issued'), 0)::int     as lr_count,
    max(i.projected_at)                                                      as projected_at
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
  b.projected_at
from billed b
window w as (partition by b.account_id, b.customer_id order by b.period_month);
comment on view public.rpt_customer_revenue_report is 'Report 11/13 · Customer Revenue (management). Client scope §19.3. ASSUMPTION: "period comparison" read as month-on-month against the previous month the customer had revenue in (prev_period_month is exposed).';
grant select on public.rpt_customer_revenue_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- MANAGEMENT 12 · TRANSPORTER COST REPORT
-- Client scope §19.3: "Cost per vendor per mode and route · filters: vendor, mode, date range"
-- Buy side (CONF-07): LSP-internal, and structurally unreachable from the customer portal because
-- the portal projection carries no monetary column at all (034 §4).
-- A cost line with no vendor attribution appears as 'Unattributed' rather than being dropped: a
-- report that silently omits spend is the docs/03 §8 failure mode wearing a different hat.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_transporter_cost_report with (security_invoker = true) as
select
  c.account_id,
  c.period_month                                       as report_date,
  c.period_month,
  c.vendor_id, c.vendor_code, c.vendor_name, c.vendor_category, c.carrier_name,
  c.mode,
  c.route, c.origin_code, c.destination_code,
  c.cost_code,
  count(*)::int                                        as cost_line_count,
  count(distinct c.source_house_record_id)::int        as shipment_count,
  coalesce(sum(c.amount_paise), 0)                     as cost_paise,
  count(*) filter (where c.is_late)::int               as late_line_count,
  coalesce(sum(c.amount_paise) filter (where c.is_late), 0) as late_cost_paise,
  min(c.report_date)                                   as first_incurred_on,
  max(c.report_date)                                   as last_incurred_on,
  max(c.projected_at)                                  as projected_at
from public.rpt_cost_facts c
group by c.account_id, c.period_month, c.vendor_id, c.vendor_code, c.vendor_name,
         c.vendor_category, c.carrier_name, c.mode, c.route, c.origin_code, c.destination_code, c.cost_code;
comment on view public.rpt_transporter_cost_report is 'Report 12/13 · Transporter Cost (management). Client scope §19.3. Cost per vendor per mode and route per month. Unattributed cost lines are shown, never dropped.';
grant select on public.rpt_transporter_cost_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- MANAGEMENT 13 · PO UTILISATION REPORT
-- Client scope §19.3: "PO no, authorised value, consumed, remaining, status · filters: customer, date range"
-- Consumed comes from the append-only spend_drawdown_ledger (014) via the projection, so this report
-- and `public.spend_authorisation_balance_paise()` can never disagree; a vitest asserts exactly that.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create or replace view public.rpt_po_utilisation_report with (security_invoker = true) as
select
  p.account_id,
  p.report_date,
  p.po_number,
  p.customer_id, p.customer_code, p.customer_name,
  p.authorised_paise,
  p.consumed_paise,
  p.remaining_paise,
  p.utilisation_pct,
  p.alert_threshold_pct,
  p.threshold_reached,
  p.status,
  p.effective_date,
  p.expiry_date,
  p.drawdown_count,
  p.invoice_count,
  p.last_drawdown_at,
  p.projected_at
from public.rpt_po_facts p;
comment on view public.rpt_po_utilisation_report is 'Report 13/13 · PO Utilisation (management). Client scope §19.3. consumed_paise is the sum of the append-only spend_drawdown_ledger (014).';
grant select on public.rpt_po_utilisation_report to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- THE CATALOGUE · one row per report. The index screen, the API dispatcher and the touching-guard
-- all read this list, so "the thirteen" is defined once. `do update` (not `do nothing`): this table
-- has exactly one writer, this migration, so re-applying it must refresh the text rather than
-- silently keep an old description — the wave-1 lesson about conflict clauses that hide a mismatch.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
insert into public.rpt_report_catalogue
  (report_key, title, category, sort_order, view_name, grain, summary, source_note,
   filters, group_by_keys, measure_columns, total_columns, mono_columns, default_order)
values
  ('booking', 'Booking Report', 'operational', 1, 'rpt_booking_report', 'one row per LR',
   'Every LR created in the period, with the booking request it came from when there was one. report_date is the IST day the LR was created.',
   'Client scope §19.1 field list and filters, verbatim. The list starts with "LR no", so the grain is the LR, not the booking request; the booking columns are attached rather than replacing it.',
   '{date_range,customer,mode,status}', '{}',
   '{pieces,declared_weight}', '{pieces,declared_weight}',
   '{lr_number,booking_reference,po_number}', 'report_date desc, lr_number'),

  ('dsr', 'Daily Status Report', 'operational', 2, 'rpt_dsr_report', 'one row per LR',
   'The daily operational overview: where every shipment is, on which flight, and whether it has been invoiced. report_date is the IST day of the last activity on the LR.',
   'Client scope §14.1 columns and §14.2 filters, verbatim. Distinct from public.dsr_rows (SVC''s live operational view), which stays as it is; this one reads the projection, as AT-WEBQ-010 requires.',
   '{date_range,customer,mode,status,route}', '{}',
   '{pieces,chargeable_weight}', '{pieces,chargeable_weight}',
   '{lr_number,mawb_number,flight_number,pre_alert_reference}', 'report_date desc, lr_number'),

  ('shipment', 'Shipment Report', 'operational', 3, 'rpt_shipment_report', 'one row per LR',
   'The full detail of every LR: parties, route, all four captured weights, milestones, money and billing. report_date is the LR date, falling back to the creation day.',
   'Client scope §19.1 "Full LR detail view · filters: any LR field". Every projection column is exposed; the filter set is the canonical one plus route.',
   '{date_range,customer,mode,status,route}', '{}',
   '{declared_pieces,gross_weight_declared,gross_weight_actual,airport_weight,airline_confirmed_weight,volumetric_weight,chargeable_weight,revenue_paise,cost_paise,gross_profit_paise}',
   '{declared_pieces,gross_weight_declared,gross_weight_actual,chargeable_weight,revenue_paise,cost_paise,gross_profit_paise}',
   '{lr_number,mawb_number,flight_number,invoice_number,po_number}', 'report_date desc, lr_number'),

  ('pod_pending', 'POD Pending Report', 'operational', 4, 'rpt_pod_pending_report', 'one row per LR',
   'Delivered LRs with no proof of delivery received, and how long each has been waiting. report_date is the IST day of delivery.',
   'Client scope §19.1, verbatim. The waiting threshold stays tenant configuration (ops.exceptions.pod_pending_hours, default 48 h) and is not hard-coded into the report.',
   '{date_range,customer,mode,route}', '{}',
   '{hours_pending,pieces,chargeable_weight}', '{pieces,chargeable_weight}',
   '{lr_number,mawb_number,flight_number}', 'hours_pending desc nulls last, lr_number'),

  ('invoice_submission', 'Invoice Submission Report', 'operational', 5, 'rpt_invoice_submission_report', 'one row per customer invoice',
   'Every invoice with its submission state and how many days it has been outstanding. report_date is the invoice date, falling back to the day it was drafted.',
   'Client scope §19.1, verbatim. submission_status is computed by public.provision_submission_status() from the FIN-10 tracker (018), the credit notes (017) and the receipts: PENDING and SUBMITTED and COURIERED are the recorded act, PAID follows receipts covering the balance, CREDITED follows a credit note reversing it in full, CANCELLED follows the invoice. Nobody can set PAID by hand.',
   '{date_range,customer,status}', '{}',
   '{amount_paise,taxable_paise,total_tax_paise,disbursement_paise,credited_paise,paid_paise,outstanding_paise,days_outstanding,lr_count}',
   '{amount_paise,taxable_paise,total_tax_paise,disbursement_paise,credited_paise,paid_paise,outstanding_paise,lr_count}',
   '{invoice_number,po_reference}', 'report_date desc, invoice_number'),

  ('outstanding', 'Outstanding Report', 'financial', 6, 'rpt_outstanding_report', 'one row per issued customer invoice',
   'What is owed, by customer, with the age of each invoice and its ageing bracket. report_date is the invoice date.',
   'Client scope §19.2, verbatim, plus the ageing brackets the same row asks to filter by (0-30 / 31-60 / 61-90 / 90+). Outstanding is the face value less credit notes (017) less receipts (018); an invoice settled or reversed in full leaves the report rather than being shown at zero.',
   '{date_range,customer,ageing_bucket}', '{}',
   '{amount_paise,credited_paise,paid_paise,outstanding_paise,age_days,lr_count}', '{amount_paise,credited_paise,paid_paise,outstanding_paise,lr_count}',
   '{invoice_number,po_reference}',
   'age_days desc nulls last, customer_name'),

  ('customer_billing', 'Customer Billing Report', 'financial', 7, 'rpt_customer_billing_report', 'one row per customer per month',
   'What each customer was billed in a period, with the list of invoice numbers behind the total. report_date is the first day of the month.',
   'Client scope §19.2, verbatim. The "invoice list" field is carried as an array on the row rather than left to a drill-down. Cancelled invoices are excluded from every total; credit notes are shown as their own column and netted into net_billed_paise rather than disappearing into the billed figure.',
   '{date_range,customer}', '{}',
   '{invoice_count,taxable_paise,tax_paise,disbursement_paise,total_billed_paise,credited_paise,net_billed_paise,paid_paise,outstanding_paise,lr_count}',
   '{invoice_count,taxable_paise,tax_paise,disbursement_paise,total_billed_paise,credited_paise,net_billed_paise,paid_paise,outstanding_paise,lr_count}',
   '{invoice_numbers}', 'report_date desc, customer_name'),

  ('consolidated_invoice', 'Consolidated Invoice Report', 'financial', 8, 'rpt_consolidated_invoice_report', 'one row per (consolidated invoice, LR)',
   'Each periodic consolidated invoice broken out to the LRs it bills, with the amount attributable to each. report_date is the invoice date.',
   'Client scope §19.2, verbatim. ASSUMPTION: "Broekman''s prescribed format" has never been supplied — no sample invoice exists in the program folder — so this is the CONTENT of a consolidated invoice, not a facsimile of a layout nobody here has seen. Layout belongs to the document generator (TRZ-DOC).',
   '{date_range,customer}', '{}',
   '{pieces,chargeable_weight,taxable_paise,disbursement_paise,tax_paise,line_total_paise,invoice_total_paise,invoice_lr_count}',
   '{pieces,chargeable_weight,taxable_paise,disbursement_paise,tax_paise,line_total_paise}',
   '{invoice_number,lr_number,po_reference}', 'report_date desc, invoice_number, lr_number'),

  ('shipment_profile', 'Shipment Profile Report', 'management', 9, 'rpt_shipment_profile_report', 'one row per customer per mode per month',
   'Volume, weight and revenue per customer over time, so a month can be read against the ones before it. report_date is the first day of the month.',
   'Client scope §19.3, verbatim. ASSUMPTION: "trends" is undefined in the source; read as a per-calendar-month series per customer and mode, the smallest reading that makes "trend" true and matches the date-range filter on the same row.',
   '{date_range,customer,mode}', '{}',
   '{shipment_count,pieces,declared_weight,chargeable_weight,revenue_paise,cost_paise,gross_profit_paise,revenue_per_shipment_paise,invoiced_count}',
   '{shipment_count,pieces,declared_weight,chargeable_weight,revenue_paise,cost_paise,gross_profit_paise,invoiced_count}',
   '{}', 'report_date desc, customer_name, mode'),

  ('gross_profit', 'Gross Profit Report', 'management', 10, 'rpt_gross_profit_report', 'one row per LR, roll-up on request',
   'Revenue against cost on every shipment, and the same numbers rolled up by customer, mode, route or period. report_date is the LR date.',
   'Client scope §19.3, verbatim ("per LR, customer, mode, route, period · filters: any dimension"). One definition with GROUP BY choices, not four report variants that can disagree. Arithmetic is packages/domain/src/grossProfit.ts: revenue excludes disbursements, GP% is null at zero revenue.',
   '{date_range,customer,mode,status,route}', '{customer,mode,route,period,lr}',
   '{revenue_paise,disbursement_paise,cost_paise,gross_profit_paise,gross_profit_pct,chargeable_weight}',
   '{revenue_paise,disbursement_paise,cost_paise,gross_profit_paise,chargeable_weight}',
   '{lr_number,invoice_number}', 'report_date desc, lr_number'),

  ('customer_revenue', 'Customer Revenue Report', 'management', 11, 'rpt_customer_revenue_report', 'one row per customer per month',
   'Revenue per customer per month against the previous month, with the delta in rupees and per cent. report_date is the first day of the month.',
   'Client scope §19.3, verbatim. ASSUMPTION: "period comparison" is undefined; read as month-on-month against the previous month the customer had revenue in, and prev_period_month is exposed so a gap month is visible instead of silently mis-comparing. Revenue is the BILLED figure (issued invoices), which is what the accounts team reconciles.',
   '{date_range,customer}', '{}',
   '{revenue_paise,billed_paise,invoice_count,lr_count,prev_revenue_paise,revenue_delta_paise,revenue_delta_pct}',
   '{revenue_paise,billed_paise,invoice_count,lr_count}',
   '{}', 'report_date desc, customer_name'),

  ('transporter_cost', 'Transporter Cost Report', 'management', 12, 'rpt_transporter_cost_report', 'one row per vendor per mode per route per month',
   'What was paid to each transporter and airline, by mode and lane. report_date is the first day of the month the cost was incurred in.',
   'Client scope §19.3, verbatim. Buy side, LSP-internal (CONF-07). A cost line with no vendor attribution is shown as "Unattributed" rather than dropped, so the report can never understate spend.',
   '{date_range,vendor,mode,route}', '{}',
   '{cost_line_count,shipment_count,cost_paise,late_line_count,late_cost_paise}',
   '{cost_line_count,cost_paise,late_line_count,late_cost_paise}',
   '{vendor_code}', 'report_date desc, cost_paise desc'),

  ('po_utilisation', 'PO Utilisation Report', 'management', 13, 'rpt_po_utilisation_report', 'one row per blanket PO',
   'Every blanket purchase order: authorised, consumed, remaining, and whether it has crossed its alert threshold. report_date is the PO effective date.',
   'Client scope §19.3, verbatim, plus the threshold flag the proposal §3.5 promises. Consumed is the sum of the append-only spend_drawdown_ledger (014), so this report and spend_authorisation_balance_paise() cannot disagree.',
   '{date_range,customer,status}', '{}',
   '{authorised_paise,consumed_paise,remaining_paise,utilisation_pct,alert_threshold_pct,drawdown_count,invoice_count}',
   '{authorised_paise,consumed_paise,remaining_paise,drawdown_count,invoice_count}',
   '{po_number}', 'utilisation_pct desc nulls last, po_number')
on conflict (report_key) do update set
  title = excluded.title, category = excluded.category, sort_order = excluded.sort_order,
  view_name = excluded.view_name, grain = excluded.grain, summary = excluded.summary,
  source_note = excluded.source_note, filters = excluded.filters,
  group_by_keys = excluded.group_by_keys, measure_columns = excluded.measure_columns,
  total_columns = excluded.total_columns,
  mono_columns = excluded.mono_columns, default_order = excluded.default_order;

-- total_columns must be a SUBSET of measure_columns: a footer that adds up a column the table does
-- not even render as a number is a number from nowhere.
do $$
declare v_bad text;
begin
  select string_agg(rc.report_key || ':' || t, ', ') into v_bad
  from public.rpt_report_catalogue rc, unnest(rc.total_columns) t
  where not (t = any (rc.measure_columns));
  if v_bad is not null then
    raise exception 'rpt_report_catalogue.total_columns must be a subset of measure_columns; offending: %', v_bad;
  end if;
end $$;

-- The catalogue must describe exactly thirteen reports. If a fourteenth is added without a decision,
-- or one is dropped, this migration refuses to apply rather than letting go-live criterion 5 drift.
do $$
declare v_n int;
begin
  select count(*) into v_n from public.rpt_report_catalogue;
  if v_n <> 13 then
    raise exception 'rpt_report_catalogue must hold exactly the 13 reports the proposal names; found %', v_n;
  end if;
end $$;
