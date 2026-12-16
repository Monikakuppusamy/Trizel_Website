/*
 * -------------------------------------------------------
 * Migration: Recreate Exchange Rates Table
 * Replaces the old account-scoped exchange_rates table (which had zero data)
 * with a global table for caching daily rates from Open Exchange Rates API.
 * Exchange rates are shared across all tenants -- no account_id column.
 * -------------------------------------------------------
 */

-- Drop existing table (has zero data, no FK references from other tables)
drop table if exists public.exchange_rates cascade;

-- Create exchange_rates table (global, non-account-scoped)
create table public.exchange_rates (
  id uuid unique not null default extensions.uuid_generate_v4(),
  base_currency varchar(3) not null,
  target_currency varchar(3) not null,
  rate decimal(18,10) not null,
  rate_date date not null,
  source varchar(50) default 'openexchangerates',
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  primary key (id)
);

comment on table public.exchange_rates is 'Cached daily exchange rates from Open Exchange Rates API. Shared across all tenants.';
comment on column public.exchange_rates.base_currency is 'The source currency code (ISO 4217, e.g. USD)';
comment on column public.exchange_rates.target_currency is 'The target currency code (ISO 4217, e.g. AUD)';
comment on column public.exchange_rates.rate is 'The exchange rate from base to target currency';
comment on column public.exchange_rates.rate_date is 'The date for which this rate applies';
comment on column public.exchange_rates.source is 'The source of the exchange rate data';

-- Unique constraint: one rate per currency pair per day per source
alter table public.exchange_rates
  add constraint exchange_rates_unique_pair_date_source
  unique (base_currency, target_currency, rate_date, source);

-- Composite index for fast lookups by currency pair and date
create index ix_exchange_rates_pair_date
  on public.exchange_rates (base_currency, target_currency, rate_date);

-- Enable RLS
alter table public.exchange_rates enable row level security;

-- Revoke all and grant appropriate access
revoke all on public.exchange_rates from authenticated, service_role;

-- Authenticated users can read exchange rates (global data, no account scoping)
grant select on table public.exchange_rates to authenticated;

-- Service role can read and write exchange rates (for cron job inserts)
grant select, insert, update on table public.exchange_rates to service_role;

-- RLS Policy: authenticated users can SELECT (read-only access)
create policy exchange_rates_read
  on public.exchange_rates
  for select
  to authenticated
  using (true);

-- RLS Policy: service_role can INSERT (system-managed writes via cron)
create policy exchange_rates_insert
  on public.exchange_rates
  for insert
  to service_role
  with check (true);

-- RLS Policy: service_role can UPDATE (upsert support)
create policy exchange_rates_update
  on public.exchange_rates
  for update
  to service_role
  using (true)
  with check (true);

-- Add timestamp triggers reusing existing function
create trigger exchange_rates_set_timestamps
  before insert or update on public.exchange_rates
  for each row execute function public.trigger_set_timestamps();
