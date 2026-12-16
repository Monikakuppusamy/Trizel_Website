-- 096 · TRZ-RDY · the tenant-creation path · one call provisions a tenant, and the product
--                 defaults stop carrying another company's brand.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- MEASURED BEFORE THIS FILE EXISTED
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- `grep -rn` for each of the four config seed functions across every .sql, .ts, .tsx, .py, .sh
-- and .md in the repository, node_modules excluded. Every caller is one of three kinds:
--
--     seed_default_tenant_config          scripts/seed-demo.sql:35,36
--                                         migrations/tests/cfg_tenant_settings.test.sql:91,92
--     seed_default_finance_config         scripts/seed-demo-fin.sql:122,123
--                                         migrations/tests/fin_isolation.test.sql:37
--                                         migrations/tests/fin2_ar_and_credit_notes.test.sql:89
--     seed_default_charge_tax_attributes  scripts/seed-demo-fin.sql:144,145
--                                         migrations/tests/fin_isolation.test.sql:38,39,105
--                                         migrations/tests/fin2_ar_and_credit_notes.test.sql:91
--     seed_default_supplier_identity      scripts/seed-demo-fin.sql:141,142
--                                         migrations/tests/cfg_tenant_settings.test.sql:75..286
--
-- A demo seed, a pgTAP suite, and `migrations/reverse/REVERSE.sql` naming them in its drop list.
-- **No product code calls any of them.** There is no account-creation path in this module at all;
-- ONBOARDING.md records "turn the seed into a tenant provisioning path" as integration step 5,
-- explicitly not done. So tenant two is a person running SQL, and the SQL is not written down.
--
-- A fifth gap, which the four-function framing hides: `lr.number_format` is read with
-- `getRequired` (packages/demo-api/routes/ops.ts:268) and is seeded by NONE of the four - only by
-- scripts/seed-demo-ops.sql:51. A tenant provisioned by calling all four in order still cannot
-- create a single LR: CreateDraftLR raises MissingConfigValueError and rolls back. That is why
-- this file adds `seed_default_ops_config` rather than only chaining what already exists.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- A TRIGGER OR AN EXPLICIT CALL · decided explicitly, EXPLICIT CALL
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The obvious shape is an AFTER INSERT trigger on `public.accounts`. Four measured reasons against:
--
--  1. A TEAM ACCOUNT IS NOT THE SAME THING AS AN LSP TENANT. A customer principal holds its own
--     team account (ADR-013; docs/16 §4 records that a customer onboarded as a personal account
--     cannot hold a portal at all, so customers must be team accounts). `scripts/seed-demo.sql`
--     creates one for DEMO-C2 for exactly this reason. A trigger on account creation cannot tell
--     an LSP tenant from a customer, and would hand every customer a supplier GSTIN placeholder,
--     an LR number series and a 13-code SAC catalogue it has no use for. Being an LSP tenant is a
--     decision somebody makes, not a fact of the INSERT.
--
--  2. `public.accounts` IS A PLATFORM TABLE. It is shared with the ocean module and with every
--     other surface of this codebase. A trigger there changes account creation for all of them.
--     This programme has already paid for one cross-boundary move of exactly that kind: the
--     down path dropped `public.notification_channel` because a domestic migration named it, and
--     the cascade took a platform column and its data (AT-PLT-007, docs/08 23-Aug).
--
--  3. A CONFIG PROBLEM WOULD BECOME A SIGNUP OUTAGE. `seed_default_charge_tax_attributes` raises
--     FN003 when `gst.default_rate_pct` is absent. Inside an AFTER INSERT trigger that exception
--     aborts the INSERT, so a tenant misconfiguration presents as "the account could not be
--     created". A raise from an explicit provisioning call is a message to the person doing it.
--
--  4. TRIGGER ORDER WOULD BE LOAD-BEARING AND UNDECLARED. `public.create_team_account` inserts
--     the account and then the owner's membership row; the platform's own
--     `add_current_user_to_new_account` AFTER INSERT trigger also runs. Postgres fires AFTER ROW
--     triggers in NAME order, so whether the caller already holds a role - and therefore whether
--     migration 075's restrictive write gate lets the config rows in - would depend on how the
--     trigger was spelled.
--
-- So: `public.trz_provision_tenant(account)`, called deliberately. `scripts/seed-demo.sql` now
-- calls it for both demo tenants, which makes the demo seed the FIRST caller of the tenant path
-- rather than a parallel implementation of it.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- WHY SECURITY INVOKER, WITH ITS OWN GATE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Migration 075 made writing `public.tenant_config` a `tenant_settings.manage` act. A SECURITY
-- DEFINER provisioning function would be a hole straight through it: `authenticated` could write
-- 47 configuration rows into any account id it could name. So this function is INVOKER, and 075
-- decides. It also carries its own gate BEFORE it calls anything, because one of the four it
-- chains - `seed_default_supplier_identity` (076) - IS security definer and granted to
-- `authenticated`, so it bypasses 075 on any account that has no supplier rows yet. That is
-- recorded as a finding, not fixed here (076 is another lane's file and the values it writes are
-- the marked placeholder). The gate below means it is not reachable THROUGH this function.
--
-- postgres and service_role have no `auth.uid()`; the gate lets them through, because migrations,
-- seeds and a provisioning job are not people. That is the same coalesce 075's own audit trigger
-- makes for the same reason.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- AND THE CLIENT PREFIX THAT WAS A PRODUCT DEFAULT IN FIVE PLACES
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- `BLIS` is Broekman's own document series. TRZ-CFG named three places it was the shipped
-- default; grepping for it found five:
--
--     packages/domain/src/opsConfig.ts:24   LR_NUMBER_FORMAT_DEFAULT  'BLIS/{branch}/{yy}/{seq6}'
--     packages/domain/src/finConfig.ts:66   invoice.number_format     'BLIS/INV/{fy}/{seq5}'
--     packages/domain/src/finConfig.ts:74   credit_note.number_format 'BLIS/CRN/{fy}/{seq5}'
--     migration 032, next_lr_number         p_format DEFAULT          'BLIS/{branch}/{yy}/{seq6}'
--     migration 011, seed_default_finance_config lines 76 and 83      'BLIS/INV/…', 'BLIS/CRN/…'
--
-- The first four are dead values: all three keys are read with `getRequired`, and every caller of
-- `next_lr_number` passes the format explicitly, so no document is ever numbered off any of them.
-- The FIFTH is live and is the one that matters - it lands in `tenant_config` and gets printed at
-- the top of a tax invoice, so a second tenant provisioned today issues invoices numbered
-- `BLIS/INV/…` under its own GSTIN.
--
-- All five are neutralised: the seed function below writes `INV/{fy}/{seq5}` and `CRN/{fy}/{seq5}`,
-- `seed_default_ops_config` writes `{branch}/{yy}/{seq6}`, `next_lr_number`'s default follows, and
-- the three TypeScript defaults move with them. Broekman's own `BLIS/…` series is now stated where it belongs - as that tenant's
-- data, in scripts/seed-demo-ops.sql and scripts/seed-demo-fin.sql - which is also what makes the
-- pgTAP invariant below possible: NO value a freshly provisioned tenant receives may contain the
-- string 'BLIS'.
--
-- ASM-10 is unchanged by any of this. The FORMAT is still assumed and still blocked on
-- AT-OPS-016 (Broekman has supplied no sample LR numbers). What changes is that the assumption is
-- now Broekman's row, not everybody's default.
-- ─────────────────────────────────────────────────────────────────────────────────────────────


-- ── 1 · the ops keys · the fifth set, which no seed function owned ───────────────────────────
-- Same shape as 004 and 011: idempotent, returns rows written, so a pgTAP count assertion fails
-- when a key is added without a decision. SECURITY INVOKER, deliberately, matching 004 and 011:
-- these functions are not a write bypass and must be refused for a seat that may not configure
-- the tenant. (migrations/tests/cfg_tenant_settings.test.sql:281 says 004 and 011 are SECURITY
-- DEFINER. They are not; only 076 is. The suite below asserts the real behaviour.)
create or replace function public.seed_default_ops_config(p_account_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare v_rows integer;
begin
  insert into public.tenant_config (account_id, key, value) values
    -- ASM-10 · TENANT-NEUTRAL. Tokens only, no house prefix: a new tenant's LR series must not
    -- carry another company's brand. Broekman's own 'BLIS/{branch}/{yy}/{seq6}' is that tenant's
    -- row (scripts/seed-demo-ops.sql). Read with getRequired by CreateDraftLR, which is why an
    -- unprovisioned tenant cannot number an LR at all rather than numbering it wrongly.
    (p_account_id, 'lr.number_format',                     '"{branch}/{yy}/{seq6}"'::jsonb),
    -- Operations-board thresholds. Values, not client answers: they mirror the registry defaults
    -- in packages/domain/src/opsConfig.ts so the Settings screen shows a stored row to edit
    -- rather than an invisible fallback.
    (p_account_id, 'ops.exceptions.weight_variance_pct',   '5'::jsonb),
    (p_account_id, 'ops.exceptions.pod_pending_hours',     '48'::jsonb),
    (p_account_id, 'ops.exceptions.booking_waiting_hours', '4'::jsonb)
  on conflict (account_id, key) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;

comment on function public.seed_default_ops_config(uuid) is
  'AT-RDY-001 · seeds the four ops-desk configuration keys for one account: the ASM-10 LR number format (tenant-neutral) and the three board thresholds. Idempotent; returns rows written. Before migration 096 lr.number_format was seeded only by scripts/seed-demo-ops.sql, so a tenant provisioned from the four migration seed functions could not create a single LR.';
revoke all on function public.seed_default_ops_config(uuid) from public;
grant execute on function public.seed_default_ops_config(uuid) to authenticated, service_role;


-- ── 2 · the finance defaults stop shipping Broekman's document series ────────────────────────
-- Byte-identical to migration 011 except for the two number formats, and the count it returns is
-- unchanged at 11, so fin_isolation.test.sql FX-01 and fin2_ar_and_credit_notes.test.sql FX-01
-- keep asserting the same contract.
create or replace function public.seed_default_finance_config(p_account_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare v_rows integer;
begin
  insert into public.tenant_config (account_id, key, value) values
    (p_account_id, 'gst.default_rate_pct',        '18'::jsonb),                      -- docs/01 §13.3 slab; the only place 18 is written
    (p_account_id, 'gst.gsp',                     '"none"'::jsonb),                  -- ASM-08: IRN-ready payload, no GSP
    -- TENANT-NEUTRAL since migration 096. Was '"BLIS/INV/{fy}/{seq5}"'. BLIS is Broekman's series
    -- and a second tenant was receiving it into its own tax invoices. Broekman's row is set in
    -- scripts/seed-demo-fin.sql, after this function runs.
    (p_account_id, 'invoice.number_format',       '"INV/{fy}/{seq5}"'::jsonb),       -- per account + financial year
    (p_account_id, 'invoice.trigger',             '"pod_received"'::jsonb),          -- ASM-06
    (p_account_id, 'invoice.consolidation',       '"calendar_month"'::jsonb),        -- ASM-06
    (p_account_id, 'invoice.drawdown_basis',      '"grand_total"'::jsonb),           -- what an issued invoice draws from the PO
    -- A credit note takes a CONSECUTIVE SERIAL OF ITS OWN under the GST rules; sharing the invoice
    -- counter would put gaps in the invoice series. Same neutralisation as the invoice format.
    (p_account_id, 'credit_note.number_format',   '"CRN/{fy}/{seq5}"'::jsonb),
    (p_account_id, 'ar.credit_days',              '30'::jsonb),
    (p_account_id, 'po.consumption_trigger',      '"invoice_issued"'::jsonb),        -- ASM-05
    (p_account_id, 'po.exhaustion_behaviour',     '"continue_hold_billing"'::jsonb), -- ASM-07
    (p_account_id, 'gp.late_cost_policy',         '"restate"'::jsonb)                -- ASM-04
  on conflict (account_id, key) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;
comment on function public.seed_default_finance_config(uuid) is
  'FIN lane · seeds the 11 finance config keys (GST default rate, invoice and credit-note numbering, ASM-04..08 values) for one account. Idempotent. Migration 096 made the two number formats tenant-neutral: they shipped as BLIS/INV and BLIS/CRN, which is Broekman''s own document series, and a second tenant was inheriting it onto its tax invoices.';


-- ── 2b · the fourth place the client prefix was a product default ────────────────────────────
-- `public.next_lr_number` (migration 032) declares `p_format text default 'BLIS/{branch}/{yy}/{seq6}'`.
-- Dead in practice - every caller reads `lr.number_format` with getRequired and passes it - but it
-- is the same defect in a fourth place, and a default argument is exactly what a future caller
-- reaches for. The body below is migration 032's, unchanged, with the default neutralised. It is
-- restated in full because Postgres has no way to alter one parameter default in place.
create or replace function public.next_lr_number(
  p_account_id uuid,
  p_branch_code text,
  p_format text default '{branch}/{yy}/{seq6}',
  p_year_yy text default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_branch text := upper(trim(coalesce(p_branch_code, '')));
  v_yy     text := coalesce(p_year_yy, to_char(current_date, 'YY'));
  v_seq    int;
  v_number text;
  v_tries  int := 0;
begin
  if length(v_branch) = 0 then
    raise exception 'LR numbering needs a branch code: the origin airport of the LR (ASM-10).';
  end if;
  if p_format is null or position('{seq' in p_format) = 0 then
    raise exception 'LR number format "%" has no {seq6} or {seq} placeholder (tenant_config lr.number_format).', p_format;
  end if;
  loop
    insert into public.lr_number_sequences as s (account_id, branch_code, year_yy, last_seq)
    values (p_account_id, v_branch, v_yy, 1)
    on conflict (account_id, branch_code, year_yy)
      do update set last_seq = s.last_seq + 1, updated_at = now()
    returning s.last_seq into v_seq;
    v_number := public.format_lr_number(p_format, v_branch, v_yy, v_seq);
    exit when not exists (
      select 1 from public.house_records h where h.account_id = p_account_id and h.lr_number = v_number);
    v_tries := v_tries + 1;
    if v_tries > 10000 then
      raise exception 'LR numbering for % / % / % found no free number after 10000 tries.', p_account_id, v_branch, v_yy;
    end if;
  end loop;
  return v_number;
end $$;
comment on function public.next_lr_number(uuid, text, text, text) is
  'ASM-10 · next LR number for (account, branch, yy) in the configured format; skips numbers already on house_records. Runs as the caller: RLS decides whose counter can move. Migration 096 neutralised the p_format DEFAULT, which shipped as the client''s own series.';


-- ── 3 · the tenant-creation path, in one call ────────────────────────────────────────────────
-- Order is load-bearing: seed_default_charge_tax_attributes reads `gst.default_rate_pct` and
-- raises FN003 without it, so the finance keys must land first. Everything else is independent.
--
-- Returns per-set counts rather than a total, so a suite can assert each one and a key added
-- to any set without a decision turns a specific assertion red instead of a sum.
create or replace function public.trz_provision_tenant(p_account_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_is_personal boolean;
  v_tenant   integer;
  v_ops      integer;
  v_finance  integer;
  v_charges  integer;
  v_supplier integer;
begin
  -- THE GATE COMES FIRST, and it is trz_may_see rather than trz_has_any. Two reasons, both of
  -- them about what a refusal SAYS:
  --   · asked first, an account the caller holds no permission on is refused as a permission
  --     failure. Asked second, the same call would answer "no such account" for an account that
  --     plainly exists, which is a different and less honest sentence.
  --   · trz_may_see's first clause (p_account = auth.uid()) is what lets a caller's OWN personal
  --     account through to the TN002 refusal below, which names the actual problem, instead of
  --     being turned away for a permission a personal account can never hold.
  -- Migration 075 made CHANGING configuration a tenant_settings.manage act; provisioning writes 47
  -- configuration rows, so it is the same act. auth.uid() is null for postgres and service_role
  -- (a migration, a seed, a provisioning job), which are let through deliberately.
  if (select auth.uid()) is not null
     and not public.trz_may_see(p_account_id, array['tenant_settings.manage']) then
    raise exception 'trz_provision_tenant: provisioning account % needs tenant_settings.manage', p_account_id
      using errcode = 'TN003';
  end if;

  select a.is_personal_account into v_is_personal
    from public.accounts a where a.id = p_account_id;

  if v_is_personal is null then
    raise exception 'trz_provision_tenant: no account % is visible to this caller', p_account_id
      using errcode = 'TN001';
  end if;

  -- An LSP tenant is a team account. A personal account has no membership rows, so it can hold no
  -- seats, no roles and no portal (docs/16 §4), and provisioning one would only produce
  -- configuration nobody can reach.
  if v_is_personal then
    raise exception 'trz_provision_tenant: account % is a personal account; an LSP tenant is a team account', p_account_id
      using errcode = 'TN002';
  end if;

  v_tenant   := public.seed_default_tenant_config(p_account_id);          -- 004 · volumetric divisors
  v_ops      := public.seed_default_ops_config(p_account_id);             -- 096 · LR numbering + board thresholds
  v_finance  := public.seed_default_finance_config(p_account_id);         -- 011 · GST, numbering, ASM-04..08
  v_charges  := public.seed_default_charge_tax_attributes(p_account_id);  -- 011 · the docs/01 §13.2 SAC catalogue
  v_supplier := public.seed_default_supplier_identity(p_account_id);      -- 076 · the letterhead, as the marked placeholder

  return jsonb_build_object(
    'account_id',              p_account_id,
    'tenant_config',           v_tenant,
    'ops_config',              v_ops,
    'finance_config',          v_finance,
    'charge_tax_attributes',   v_charges,
    'supplier_identity',       v_supplier,
    'total',                   v_tenant + v_ops + v_finance + v_charges + v_supplier);
end $$;

comment on function public.trz_provision_tenant(uuid) is
  'AT-RDY-001 · the tenant-creation path: seeds volumetric divisors (004), ops numbering and board thresholds (096), finance policy (011), the SAC catalogue (011) and the supplier letterhead placeholder (076) for one team account, in the order their dependencies require. Idempotent; returns per-set counts. SECURITY INVOKER with its own tenant_settings.manage gate, so it is not a way around migration 075 and not a way to reach 076''s SECURITY DEFINER seed on an account the caller does not administer. Deliberately NOT a trigger on public.accounts: a customer principal also holds a team account (ADR-013), so account creation does not mean tenant creation.';
revoke all on function public.trz_provision_tenant(uuid) from public;
grant execute on function public.trz_provision_tenant(uuid) to authenticated, service_role;
