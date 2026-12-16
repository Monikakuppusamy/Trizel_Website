-- Rollback for 20260813120000_add_base_currency_to_accounts.sql
--
-- Destructive: dropping the column discards every base-currency choice made by
-- accounts and users since the migration ran. There is no way to recover those
-- values afterwards, so capture them first if the intent is to re-apply later:
--
--   create table public._base_currency_backup as
--     select id, base_currency from public.accounts where base_currency is not null;

drop index if exists public.ix_accounts_base_currency;

alter table public.accounts
  drop constraint if exists accounts_base_currency_fkey;

alter table public.accounts
  drop column if exists base_currency;
