-- 079 · COM-02 · a vendor carries its own validity window · AT-COM-004 · TRZ-VEN lane
--
-- AT-COM-004's second half: "plus validity window columns (valid_from/valid_to) to the existing
-- vendor... table". docs/01 §10 asks for validity windows on the buy side, and migration 015 gave
-- them to `vendor_rates` (effective_from / effective_to) - but not to the VENDOR. Those are
-- different facts: a rate expires when a contract period ends; a PARTNER stops being a partner.
-- Today the only way to say "we no longer use Metro Last Mile" is `is_active = false`, which
-- carries no date and cannot answer "who were our delivery partners last March" - the question a
-- costing dispute asks.
--
-- NAMES. `valid_from` / `valid_to` as the register writes them, deliberately NOT the
-- `effective_from` / `effective_to` migration 015 used on the two RATE tables. Different names for
-- different facts is the point: a query joining a vendor to its rates now reads
-- `v.valid_from ... r.effective_from` and cannot silently mean the wrong one.
--
-- NOT NULL WITH A BACKFILL, NOT A DEFAULT SWEEP. `add column ... not null default current_date`
-- would stamp today onto every existing partner, asserting that Broekman's airline contract began
-- the day this migration ran. The backfill uses `created_at::date` - when the row entered the
-- system - which is the most honest date available. Only NEW rows get today.
--
-- RULE 9: `partner_vendors` is migration 015 (dom015), `trz_vendor_detail` is 065 (dom065), the
-- enum `vendor_category` is 078. All lower.

alter table public.partner_vendors
  add column if not exists valid_from date,
  add column if not exists valid_to   date;

update public.partner_vendors set valid_from = created_at::date where valid_from is null;

alter table public.partner_vendors
  alter column valid_from set default current_date,
  alter column valid_from set not null;

comment on column public.partner_vendors.valid_from is
  'AT-COM-004 · the date this partner relationship starts. Backfilled from created_at for rows that predate migration 079; current_date for new ones.';
comment on column public.partner_vendors.valid_to is
  'AT-COM-004 · the date this partner relationship ends. NULL means open-ended, which is a real answer and the common one - not "unknown".';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'partner_vendors_validity_window'
                   and conrelid = 'public.partner_vendors'::regclass) then
    alter table public.partner_vendors
      add constraint partner_vendors_validity_window check (valid_to is null or valid_to >= valid_from);
  end if;
end $$;

-- CATEGORY IS A QUERY DIMENSION, and so is the window: the vendor screen and the cost-application
-- path both ask "which partners of category X are usable on date D". Migration 015's index stops
-- at (account_id, category, is_active), so the date is a filter after the scan. Tenant-leading, as
-- isolation-convention.md §3 requires; partial on is_active because an inactive partner is never
-- the answer to that question.
create index if not exists partner_vendors_account_category_validity_idx
  on public.partner_vendors (account_id, category, valid_from, valid_to)
  where is_active;

-- ─────────────────────────────────────────────────────────────────────────────
-- The AT-COM-006 detail surface shows the RATE window already. Append the PARTNER window, so the
-- screen that exists for this question can answer it. Appended at the END: `create or replace
-- view` may add columns only after the existing ones, so every current consumer keeps its shape.
create or replace view public.trz_vendor_detail
with (security_invoker = true) as
  select v.id                as vendor_id,
         v.account_id,
         v.vendor_code, v.vendor_name, v.category, v.contact_email, v.contact_phone,
         v.gstin, v.is_active, v.notes,
         r.id                as rate_id,
         r.cost_code, r.mode, r.rate_basis, r.rate_paise, r.percent_bp, r.percent_of_cost_code,
         r.minimum_charge_paise, r.currency,
         r.effective_from, r.effective_to, r.is_active as rate_is_active, r.contract_reference,
         lo.location_code    as origin_code,
         ld.location_code    as destination_code,
         case
           when not r.is_active                                   then 'inactive'
           when r.effective_from > current_date                   then 'future'
           when r.effective_to is not null and r.effective_to < current_date then 'expired'
           else 'current'
         end as window_state,
         (select count(*)::int from public.domestic_rate_weight_brackets b where b.vendor_rate_id = r.id) as bracket_count,
         v.valid_from        as vendor_valid_from,
         v.valid_to          as vendor_valid_to,
         case
           when not v.is_active                                        then 'inactive'
           when v.valid_from > current_date                            then 'future'
           when v.valid_to is not null and v.valid_to < current_date   then 'expired'
           else 'current'
         end as vendor_window_state
    from public.partner_vendors v
    left join public.vendor_rates r on r.vendor_id = v.id
    left join public.locations lo on lo.id = r.origin_location_id
    left join public.locations ld on ld.id = r.destination_location_id;
comment on view public.trz_vendor_detail is
  'AT-COM-006 · one row per vendor rate, with BOTH windows already evaluated: the rate window (window_state) and the partner window (vendor_window_state). BUY SIDE: reachable only through the cost-visibility policy in migration 064.';
grant select on public.trz_vendor_detail to authenticated, service_role;
