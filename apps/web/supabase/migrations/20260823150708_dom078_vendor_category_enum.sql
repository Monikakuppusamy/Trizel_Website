-- 078 · COM-02 · the vendor category becomes a REAL enum, with exactly the four specified
--        categories · AT-COM-004 · TRZ-VEN lane (078-079, nerv/SESSIONS.md rule 5)
--
-- WHERE THE FOUR COME FROM. Not from this lane's judgement:
--   docs/01-requirement-baseline.md §10 (line 187) · "Vendor buy rates for airlines, pickup
--   transporters, delivery transporters, interbranch providers and other service providers,
--   with validity windows."
--   nerv/nerv-atomic-register.csv AT-COM-004 · "vendor category enum with exactly the four
--   specified categories (airline, pickup_transporter, delivery_transporter,
--   interbranch_provider)"
--   docs/15-proposal-alignment.md row 4 · the proposal names three (airlines, trucking,
--   delivery partners); "docs/01 adds a fourth vendor category (interbranch)".
--
-- TWO DEPARTURES FROM THE REGISTER'S WORDING, BOTH DELIBERATE, BOTH REPORTED.
--
-- 1 · THE LABELS KEEP COM'S SPELLING. The register writes `pickup_transporter` /
--     `delivery_transporter` / `interbranch_provider`; migration 015 already shipped
--     `pickup_transport` / `delivery_transport` / `interbranch`, and those strings are now the
--     seed, the API query parameter, the admin tab keys and two vitest assertions. They denote
--     the same four categories. The register's own table name (`vendor_relationships`) was
--     likewise superseded by `partner_vendors` when COM read the real schema (ADR-012), so the
--     register's identifiers were never the load-bearing part: the SET OF FOUR is.
--
-- 2 · `other` IS REMOVED, AND THAT IS THE POINT OF THIS MIGRATION. Migration 015 shipped a TEXT
--     column with a CHECK of FIVE values - the four plus `other` - reading docs/01 §10's trailing
--     "and other service providers" as a fifth bucket (ADR-012). AT-COM-004 says EXACTLY four.
--     Zero rows anywhere use `other`: the demo seed creates one vendor per real category and the
--     other tenant's is an airline. So this removes a capability nothing exercises, and it is a
--     REAL narrowing that belongs in the founder<->Nagi conversation, not a silent tidy-up: after
--     this migration Broekman cannot file a vendor that is none of the four. Recorded in
--     ADR-012's superseding note.
--
-- REVERSIBILITY. `public.vendor_category` is a NEW type created here, so REVERSE.sql drops it
-- outright and its labels go with it. NO value is added to any platform-owned enum: postgres has
-- no DROP VALUE, and an added label would be the one thing the down path cannot undo
-- (scripts/generate-reverse.py reports exactly that class as IRREVERSIBLE).
--
-- RULE 9. Everything referenced here is created by a LOWER range: `partner_vendors` by
-- migration 015 (dom015) and the view `trz_vendor_detail` by migration 065 (dom065).

-- ─────────────────────────────────────────────────────────────────────────────
-- The type. Label order is docs/01 §10's reading order, so `order by category` reads the way the
-- requirement is written rather than alphabetically.
do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'vendor_category' and n.nspname = 'public') then
    create type public.vendor_category as enum
      ('airline','pickup_transport','delivery_transport','interbranch');
  end if;
end $$;
comment on type public.vendor_category is
  'AT-COM-004 · the four vendor categories docs/01 §10 names: airline, pickup transporter, delivery transporter, interbranch provider. EXACTLY four - `other` was removed here, so a vendor that is none of these cannot be filed.';

-- ─────────────────────────────────────────────────────────────────────────────
-- THE GUARD. A cast of a category the enum does not carry would abort the migration with
-- postgres's own "invalid input value for enum" and no clue which row. Name the strays first, so
-- an environment that HAS filed an `other` vendor is told what to reclassify instead of being
-- left to read a cast error. This must never silently discard a vendor.
do $$
declare stray text;
begin
  -- category::text on BOTH sides, deliberately. On a fresh apply the column is still TEXT and a
  -- bare comparison works; on a RE-apply it is already the enum, and then `string_agg(category,…)`
  -- has no such function and `category not in ('other')` is an invalid-enum-label error rather
  -- than a false. Found by the rule-12 break harness re-running this file, not by the clean-room,
  -- which only ever applies it once. A guard that cannot run is not a guard.
  select string_agg(distinct category::text, ', ' order by category::text) into stray
    from public.partner_vendors
   where category::text not in ('airline','pickup_transport','delivery_transport','interbranch');
  if stray is not null then
    raise exception
      'AT-COM-004: partner_vendors carries categories outside the four specified: %. Reclassify those vendors before this migration runs - the enum has no fifth value and this migration will not discard a vendor to make itself pass.', stray;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- The view has to go first: postgres refuses to alter the type of a column a view selects
-- ("cannot alter type of a column used by a view or rule"). It is recreated below, byte-for-byte
-- as migration 065 wrote it - dropping and not restoring it would take the AT-COM-006 vendor
-- detail surface with it.
drop view if exists public.trz_vendor_detail;

alter table public.partner_vendors drop constraint if exists partner_vendors_category;
alter table public.partner_vendors
  alter column category type public.vendor_category using category::public.vendor_category;
comment on column public.partner_vendors.category is
  'AT-COM-004 · which of the four docs/01 §10 categories this partner is. A real enum since migration 078: an unknown category is now a type error at the boundary (22P02), not a CHECK violation on a text column.';

-- The index on (account_id, category, is_active) from migration 015 is rebuilt by the ALTER, not
-- lost. Asserted in migrations/tests/ven_vendor_categories.test.sql rather than assumed.

-- ─────────────────────────────────────────────────────────────────────────────
-- migration 065's view, restored unchanged. security_invoker so migration 064's cost-visibility
-- policy is what decides who reads it.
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
         (select count(*)::int from public.domestic_rate_weight_brackets b where b.vendor_rate_id = r.id) as bracket_count
    from public.partner_vendors v
    left join public.vendor_rates r on r.vendor_id = v.id
    left join public.locations lo on lo.id = r.origin_location_id
    left join public.locations ld on ld.id = r.destination_location_id;
comment on view public.trz_vendor_detail is
  'AT-COM-006 · one row per vendor rate, with the validity window already evaluated (current / future / expired / inactive). BUY SIDE: reachable only through the cost-visibility policy in migration 064.';
grant select on public.trz_vendor_detail to authenticated, service_role;
