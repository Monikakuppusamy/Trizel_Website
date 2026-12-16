-- Track whether the "expiring in 2 days" / "expired" emails have been sent
-- for a rate card, so the cron job that sends them fires each at most once.
alter table public.rate_cards
  add column expiry_warning_sent_at timestamptz,
  add column expired_notified_at timestamptz;

comment on column public.rate_cards.expiry_warning_sent_at is 'Timestamp the "expiring in 2 days" email was sent; null = not yet sent. Ensures the reminder fires at most once.';
comment on column public.rate_cards.expired_notified_at is 'Timestamp the "expired" email was sent; null = not yet sent. Ensures the notice fires at most once.';

create index if not exists idx_rate_cards_expiry_notify
  on public.rate_cards (effective_to)
  where approval_status = 'approved' and is_active = true;
