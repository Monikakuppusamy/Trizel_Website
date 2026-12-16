-- TRZ-DOC · 098 · AT-DECA-015 · the insurance fields the lorry receipt has been printing
-- "Not captured" for since documentRender.ts shipped (docs/01 §6.2 section 8).
--
-- house_records had no columns for a shipment's insurance cover, so the "Insurance and special
-- instructions" section of every printed LR carried one hard-coded sentence rather than a fact
-- about the row: documentService.ts built every model with
--   insurance: { captured: false, statement: 'Not captured · the LR carries no insurance
--   fields yet (docs/01 §6.2 section 8).' }
-- This adds the columns; documentService.ts and documentRender.ts catch up in the same change,
-- reading `insured` instead of hard-coding false.
--
-- `insured` is the flag the render now checks: false still means the honest "not insured"
-- statement, but it is per-shipment fact rather than a schema-wide excuse. true means the other
-- three columns are the cover an operator recorded on the LR form. Money follows the rest of this
-- schema: integer paise, never a float (lr_charge_lines, dom012; rupeesFromPaise in
-- documentRender.ts already knows how to print it).
--
-- Column adds only, on a table house_records already isolates account_id-leading: dom009 gave it
-- the four-policy template
--   using (account_id = (select auth.uid()) or public.has_role_on_account(account_id))
-- unchanged since, and dom031/dom050 already proved that a house_records column add needs no new
-- policy — the existing four already cover any column on the row. This migration follows the same
-- shape rather than inventing one. migrations/tests/lr_insurance.test.sql does not merely assume
-- that: it seeds an insured LR under one account and proves a second account's SELECT of these
-- specific columns returns zero rows (nerv/SESSIONS.md rule 16's corollary — check the grant/policy
-- that actually applies, not the table's reputation).

alter table public.house_records add column if not exists insured boolean not null default false;
alter table public.house_records add column if not exists insurer_name text;
alter table public.house_records add column if not exists insurance_policy_number text;
alter table public.house_records add column if not exists insured_value_paise bigint;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'house_records_insured_value_nonneg') then
    alter table public.house_records add constraint house_records_insured_value_nonneg
      check (insured_value_paise is null or insured_value_paise >= 0);
  end if;
end $$;

comment on column public.house_records.insured is
  'Whether this shipment carries insurance cover (docs/01 §6.2 section 8). Default false: the lorry receipt prints a plain "not insured" statement, per-shipment, rather than the old schema-wide "no insurance fields yet" excuse.';
comment on column public.house_records.insurer_name is
  'The insurer named on the cover, captured on the LR form when insured is true. Free text: no insurer master table exists yet.';
comment on column public.house_records.insurance_policy_number is
  'The policy or cover note number, captured on the LR form when insured is true.';
comment on column public.house_records.insured_value_paise is
  'Declared value insured, in integer paise (money convention per lr_charge_lines, dom012). Null when insured is false.';
