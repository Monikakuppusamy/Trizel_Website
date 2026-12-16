-- 016 · COM-04 · provenance on a cost line, and "an override must be logged" as a CHECK · TRZ-COM
--
-- Migration 012 (FIN lane) gave `lr_charge_lines` three columns it never populated and left
-- deliberately for this lane: `is_auto_rated`, `override_reason`, `rate_source`. `lr_cost_lines`
-- got none of them, because there was no vendor rate to source a cost from. There is now
-- (migration 015), so the buy side gets the same three plus the vendor it came from.
--
-- Symmetry matters here for one reason beyond tidiness: GP is revenue minus cost (docs/01 §11),
-- and "GP computed from resolved rates" is only a claim you can check if BOTH sides record where
-- their numbers came from. `rate_source` reads `rate_line:<uuid>` (sell) or `vendor_rate:<uuid>`
-- (buy); a hand-typed line keeps FIN's default of 'manual'.
--
-- Rule 9 (nerv/SESSIONS.md): this file references only tables from 012 and 015, both lower.

alter table public.lr_cost_lines add column if not exists is_auto_rated   boolean not null default false;
alter table public.lr_cost_lines add column if not exists override_reason text;
alter table public.lr_cost_lines add column if not exists rate_source     text;
alter table public.lr_cost_lines add column if not exists vendor_id       uuid references public.partner_vendors(id);

comment on column public.lr_cost_lines.is_auto_rated is
  'True when the line was created from a vendor_rates row rather than typed. An override clears it and requires override_reason (COM-04).';
comment on column public.lr_cost_lines.rate_source is
  'Provenance: vendor_rate:<uuid> when auto-applied, ''manual'' when typed, ''seed:*'' for fixtures.';
comment on column public.lr_cost_lines.vendor_id is
  'The partner vendor the cost was bought from. Nullable: pre-015 lines and one-off costs carry only vendor_name.';

create index if not exists lr_cost_lines_account_vendor_idx on public.lr_cost_lines (account_id, vendor_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- "Any line may be overridden by a user; THE OVERRIDE MUST BE LOGGED" (docs/01 §9 step 6).
--
-- chargeLineService.validateChargeLines() already refuses an invoice whose lines do not multiply
-- out without a logged reason, and invoiceService throws NoChargeLinesError on it. That is a
-- service-layer rule enforced at invoice time. Auto-application makes the rule load-bearing at
-- WRITE time: an operator changing an auto-rated amount is exactly the case the doc is about, and
-- a line written straight to SQL bypasses the service entirely.
--
-- So the same rule becomes a CHECK. Every row on the merged tree already satisfies it (the seed
-- and both test fixtures multiply out); the minimum-charge case in the resolver is emitted as one
-- unit at the minimum precisely so that it continues to.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'lr_charge_lines_override_logged') then
    alter table public.lr_charge_lines add constraint lr_charge_lines_override_logged
      check (amount_paise = round(quantity * rate_paise) or override_reason is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lr_cost_lines_override_logged') then
    alter table public.lr_cost_lines add constraint lr_cost_lines_override_logged
      check (amount_paise = round(quantity * rate_paise) or override_reason is not null);
  end if;
end $$;
