-- Backfill and enforce rate_cards.base_currency
--
-- Context: the rate card detail page and the rate comparison page both derive a
-- lane total from each charge's base-currency amount. When rate_cards.base_currency
-- was NULL the two surfaces disagreed on the fallback (detail assumed USD, the
-- comparison assumed the account base AUD), so the same card showed two different
-- totals. base_currency is a required property of every rate card, so we backfill
-- the legacy NULLs to the account base currency (AUD) and make the column NOT NULL
-- with an AUD default going forward. Cards that already carry a real currency
-- (USD, INR, EUR, ...) are left untouched.

-- 1. Backfill legacy NULLs to the account base currency.
update public.rate_cards
set base_currency = 'AUD'
where base_currency is null;

-- 2. Align the column default with the account base currency (was 'USD').
alter table public.rate_cards
  alter column base_currency set default 'AUD';

-- 3. Enforce that every rate card carries a base currency.
alter table public.rate_cards
  alter column base_currency set not null;
