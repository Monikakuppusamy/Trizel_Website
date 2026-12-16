-- 076 · TRZ-CFG · AT-PLTX-008 · the supplier's own identity becomes product configuration,
--                               and the placeholder becomes a fact in the data.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- WHERE THE INVENTED CONSTANTS ACTUALLY LIVED, before this file
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Not in code, and not in a migration: in `scripts/seed-demo-fin.sql`, lines 125-136, as ten
-- literal INSERTs into `public.tenant_config`.
--
--     insert into public.tenant_config (account_id, key, value) values
--       (v_team, 'supplier.legal_name', '"Broekman Demo Logistics Private Limited"'::jsonb),
--       (v_team, 'supplier.gstin',      '"33AAACB0000B1Z9"'::jsonb),
--       ... eight more ...
--
-- That is one account, in one demo seed, on one branch of one lane. It means:
--   1. TENANT TWO GETS NOTHING. `seed_default_tenant_config` (004) and
--      `seed_default_finance_config` (011) are FUNCTIONS in migrations, so a new account calls them
--      and receives divisors and finance policy. There was no equivalent for the block that goes at
--      the top of every tax invoice, so a second tenant's first generated invoice would have had a
--      blank supplier and no explanation.
--   2. THE PLACEHOLDER WAS NOT MARKED AS ONE. `supplier.identifiers_verified` (registered in
--      packages/domain/src/docConfig.ts, default false) is what puts the red strip and the
--      watermark on a document. It is a boolean with no relationship to the values: set it true and
--      the banner disappears from a document still carrying `33AAACB0000B1Z9`. That is the exact
--      accident the banner exists to prevent, one flag away.
--
-- This file makes the supplier block what every other tenant decision already is: a seed FUNCTION
-- shipped in a migration, plus a marker row saying which values are the placeholder.
--
-- WHAT IS DELIBERATELY LEFT A PLACEHOLDER. The values below are byte-identical to the ones the
-- demo seed used, and they are still invented. `33AAACB0000B1Z9`, `AAACB0000B` and
-- `U63090TN2026PTC000000` are not Broekman's registrations and no one on this build knows what
-- those are. Nothing here invents a "more realistic" number: a different invented GSTIN is worse
-- than this one, because this one is recorded as a placeholder and a new one would not be. The
-- founder supplies the real registrations; docs/14 ASM-11 names the swap point.
-- ─────────────────────────────────────────────────────────────────────────────────────────────

-- The placeholder identity, named ONCE. Every other reference to these strings in the build is now
-- either this function or a test asserting against it.
create or replace function public.trz_supplier_identity_placeholder()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'legal_name',   'Broekman Demo Logistics Private Limited',
    'gstin',        '33AAACB0000B1Z9',
    'pan',          'AAACB0000B',
    'cin',          'U63090TN2026PTC000000',
    'address',      'Plot 7, Cargo Terminal Road, Meenambakkam',
    'city',         'Chennai',
    'pin',          '600027',
    'state',        'Tamil Nadu',
    'email',        'accounts@broekman-demo.local',
    'bank_details', 'Demo Bank · A/c 000000000000 · IFSC DEMO0000001');
$$;
comment on function public.trz_supplier_identity_placeholder() is
  'AT-PLTX-008 · the INVENTED supplier identity the demo ships with. Not Broekman''s registrations; docs/14 ASM-11 is the swap point. Named here once so trz_supplier_identity() can tell a placeholder from a real value without any caller compiling the strings in.';
grant execute on function public.trz_supplier_identity_placeholder() to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The seed. Same shape as seed_default_tenant_config (004) and seed_default_finance_config (011):
-- SECURITY DEFINER, idempotent, returns how many rows it wrote, so a pgTAP assertion on the COUNT
-- fails when a key is added without a decision.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.seed_default_supplier_identity(p_account_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_written integer;
begin
  with placeholder as (select public.trz_supplier_identity_placeholder() as p),
  rows_to_write as (
    select p_account_id as account_id, 'supplier.' || k as key, v as value
      from placeholder, lateral jsonb_each(placeholder.p) as e(k, v)
    union all
    -- FALSE, never true: an unconfigured tenant must warn on every document, not stay silent.
    select p_account_id, 'supplier.identifiers_verified', 'false'::jsonb
    union all
    -- The marker. Its presence is what lets trz_supplier_identity() answer "is this still the
    -- placeholder?" from DATA rather than from a string literal in a function - which matters
    -- because a tenant that types its own real numbers should stop matching, and a tenant that
    -- ships with a DIFFERENT placeholder (a second demo, a sandbox) records its own here.
    select p_account_id, 'supplier.identity_placeholder', placeholder.p from placeholder
  )
  insert into public.tenant_config (account_id, key, value)
  select account_id, key, value from rows_to_write
  on conflict (account_id, key) do nothing;

  get diagnostics v_written = row_count;
  return v_written;
end $$;
comment on function public.seed_default_supplier_identity(uuid) is
  'AT-PLTX-008 · writes the supplier block a tax invoice needs (docs/01 §14) for one account, as the INVENTED placeholder, plus supplier.identifiers_verified=false and the supplier.identity_placeholder marker. Idempotent; returns rows written. This is what a SECOND tenant calls on day one - before it, the block existed only as literals in scripts/seed-demo-fin.sql.';
revoke all on function public.seed_default_supplier_identity(uuid) from public;
grant execute on function public.seed_default_supplier_identity(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The resolver, and the banner decision.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- SECURITY INVOKER: it reads tenant_config under the caller's own policies, which is correct -
-- every seat may read configuration (migration 075 gates writing, not reading), and the document
-- generator runs as whoever holds documents.generate.
--
-- `show_placeholder_banner` is the whole point of the file:
--
--     show_placeholder_banner  =  (not identifiers_verified)  OR  is_placeholder
--
-- an AND of the two ways to be wrong, not either one alone.
--   · flag false, values invented   -> banner  (today)
--   · flag TRUE, values still invented -> banner  (the hole this closes: before this file, flipping
--                                          the flag removed the banner from a document carrying
--                                          33AAACB0000B1Z9)
--   · flag false, real values typed -> banner  (nobody has confirmed them)
--   · flag true, real values typed  -> no banner
-- docConfig.ts argued the gate must not be a string match alone, because a match "would pass the
-- moment anybody typed a DIFFERENT invented number". That argument is preserved exactly: the flag
-- is still required. This adds the other half, which was missing.
create or replace function public.trz_supplier_identity(p_account uuid)
returns jsonb
language sql
stable
security invoker
as $$
  with cfg as (
    select key, value #>> '{}' as txt, value
      from public.tenant_config
     where account_id = p_account and key like 'supplier.%'
  ),
  v as (
    select
      (select txt from cfg where key = 'supplier.legal_name')   as legal_name,
      (select txt from cfg where key = 'supplier.address')      as address,
      (select txt from cfg where key = 'supplier.city')         as city,
      (select txt from cfg where key = 'supplier.pin')          as pin,
      (select txt from cfg where key = 'supplier.state')        as state,
      (select txt from cfg where key = 'supplier.gstin')        as gstin,
      (select txt from cfg where key = 'supplier.pan')          as pan,
      (select txt from cfg where key = 'supplier.cin')          as cin,
      (select txt from cfg where key = 'supplier.lut_number')   as lut_number,
      (select txt from cfg where key = 'supplier.email')        as email,
      (select txt from cfg where key = 'supplier.bank_details') as bank_details,
      coalesce((select txt::boolean from cfg where key = 'supplier.identifiers_verified'), false) as verified,
      (select value from cfg where key = 'supplier.identity_placeholder') as placeholder
  ),
  matched as (
    -- Which identity fields still carry the value recorded as the placeholder. Only the fields
    -- that IDENTIFY the supplier count: an address or a bank line that happens to match is not
    -- what makes a document a fake, and demanding all ten change would keep the banner up forever.
    select coalesce(array_agg(f order by f) filter (where v.placeholder ->> f is not null
                                                      and v.placeholder ->> f = case f
                                                            when 'legal_name' then v.legal_name
                                                            when 'gstin'      then v.gstin
                                                            when 'pan'        then v.pan
                                                            when 'cin'        then v.cin end),
                    array[]::text[]) as placeholder_fields
      from v, unnest(array['gstin','pan','cin','legal_name']) as f
  )
  select jsonb_build_object(
    'legal_name', v.legal_name, 'address', v.address, 'city', v.city, 'pin', v.pin,
    'state', v.state, 'gstin', v.gstin, 'pan', v.pan, 'cin', v.cin,
    'lut_number', v.lut_number, 'email', v.email, 'bank_details', v.bank_details,
    'is_configured',           v.gstin is not null,
    'identifiers_verified',    v.verified,
    'placeholder_fields',      to_jsonb(m.placeholder_fields),
    'is_placeholder',          coalesce(array_length(m.placeholder_fields, 1), 0) > 0,
    'show_placeholder_banner', (not v.verified) or coalesce(array_length(m.placeholder_fields, 1), 0) > 0,
    'swap_point',              'docs/14 ASM-11 · founder supplies Broekman''s real GSTIN/PAN/CIN, then sets supplier.identifiers_verified'
  ) from v, matched m;
$$;
comment on function public.trz_supplier_identity(uuid) is
  'AT-PLTX-008 · the supplier block for one account, plus the banner verdict. show_placeholder_banner = (not identifiers_verified) OR is_placeholder, so neither flipping the flag over invented numbers nor typing real numbers without confirming them clears the red strip. SECURITY INVOKER: config is readable by every seat; migration 075 gates writing it.';
grant execute on function public.trz_supplier_identity(uuid) to authenticated, service_role;
