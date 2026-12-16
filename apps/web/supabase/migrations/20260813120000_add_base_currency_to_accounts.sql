-- Base currency: the reporting currency an account's amounts are presented in.
--
-- Personal accounts and team accounts are both rows in public.accounts
-- (is_personal_account distinguishes them), so a single nullable column covers
-- both roles this setting needs:
--
--   team account row     -> the organisation's default reporting currency
--   personal account row -> that user's personal override
--
-- Resolution is `personal ?? team ?? app default` (see
-- apps/web/lib/server/resolve-base-currency.ts). NULL therefore means "inherit",
-- which is why the column is nullable rather than defaulted -- a default would
-- make every existing account look like it had made an explicit choice.
--
-- No new RLS policy is required. The existing accounts_self_update policy
-- already permits update when the caller is the row's primary owner (the
-- personal-account case) or holds settings.manage on it (the team case), and
-- kit.protect_account_fields() guards only id, is_personal_account,
-- primary_owner_user_id and email.

alter table public.accounts
  add column if not exists base_currency varchar(3);

comment on column public.accounts.base_currency is
  'Reporting currency for this account. On a team account row this is the organisation default; on a personal account row it is that user''s override. NULL means inherit (personal falls back to team, team to the application default).';

-- currencies.currency_code is unique, so this can be a real foreign key rather
-- than an application-level check. on delete restrict: an admin removing a
-- currency that accounts are actively reporting in should fail loudly rather
-- than silently resetting them to the fallback.
alter table public.accounts
  add constraint accounts_base_currency_fkey
  foreign key (base_currency)
  references public.currencies (currency_code)
  on update cascade
  on delete restrict;

-- Partial index: the overwhelming majority of rows stay NULL (inheriting), and
-- the only lookups that matter filter to rows that set a value.
create index if not exists ix_accounts_base_currency
  on public.accounts (base_currency)
  where base_currency is not null;
