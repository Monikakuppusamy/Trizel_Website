-- ============================================================================================
-- AT-RDY-001 · TRZ-RDY · the tenant-creation path · pgTAP
-- ============================================================================================
-- Three claims, and each one was FALSE before migration 096:
--
--  1. A NEW TENANT CAN BE CREATED BY CALLING ONE THING. Measured before: `grep -rn` for each of
--     the four config seed functions found callers only in `scripts/seed-demo*.sql`, in
--     `migrations/tests/*.test.sql`, and in `migrations/reverse/REVERSE.sql`'s drop list. No
--     product code called any of them, and ONBOARDING.md records "turn the seed into a tenant
--     provisioning path" as integration step 5, not done. Tenant two was a person running SQL.
--
--  2. AND THAT TENANT CAN THEN ISSUE AN LR. Measured before: `lr.number_format` is read with
--     getRequired (packages/demo-api/routes/ops.ts:268) and is written by NONE of the four - only
--     by scripts/seed-demo-ops.sql. So even calling all four in the right order left a tenant that
--     could not number a single lorry receipt. GAP-02 is that exact scenario.
--
--  3. AND ITS DOCUMENTS DO NOT CARRY ANOTHER COMPANY'S SERIES. Measured before:
--     `seed_default_finance_config` (011) wrote `invoice.number_format = "BLIS/INV/{fy}/{seq5}"`
--     for every account it seeded. BLIS is Broekman's own prefix. (Since 22 Oct 2026 Broekman's demo
--     invoice and credit-note series are BLI/{fy}/{seq6} and BLC/{fy}/{seq6}, 16 characters, the GST
--     limit; the detector below looks for those prefixes as well as BLIS.) BLIS-02 is the invariant, and
--     BLIS-01 is its control, because a detector that has never found anything is not a detector.
--
-- FIXTURES run as postgres (service-side setup); ASSERTIONS run as the authenticated users, via
-- makerkit.authenticate_as - NOT tests.authenticate_as, which leaves auth.uid() null and would
-- make every permission refusal below pass for the wrong reason (docs/08, 23 Aug).
-- Runs before the demo seed; every fixture below is its own.
-- ============================================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(40);

select tests.create_supabase_user('rdy_owner',  'rdy_owner@test.com');
select tests.create_supabase_user('rdy_mgmt',   'rdy_mgmt@test.com');
select tests.create_supabase_user('rdy_ops',    'rdy_ops@test.com');
select tests.create_supabase_user('rdy_driver', 'rdy_driver@test.com');
select tests.create_supabase_user('rdy_two',    'rdy_two@test.com');
set local role postgres;

-- Three team accounts. rdyone is tenant one; rdytwo is the isolation counterparty; rdythree is
-- left UNPROVISIONED until section 5, because a refusal on an account whose rows already exist
-- proves nothing: `on conflict do nothing` inserts no row, so no policy is ever evaluated.
select public.create_team_account('RdyOne'::text,   tests.get_supabase_uid('rdy_owner'));
select public.create_team_account('RdyTwo'::text,   tests.get_supabase_uid('rdy_two'));
select public.create_team_account('RdyThree'::text, tests.get_supabase_uid('rdy_owner'));

-- THE ACCOUNT IDS ARE PINNED HERE, AS POSTGRES, AND EVERY ASSERTION BELOW READS THEM FROM THIS
-- TABLE. `makerkit.get_account_id_by_slug` selects from public.accounts under the CALLER's RLS,
-- so asked by a session that cannot see the account it returns NULL - and `account_id = NULL`
-- matches no rows, which reads exactly like isolation working. Three of the ISO assertions below
-- were green for that reason before this table existed; ISO-07 is what exposed it, because
-- format(%L) of a NULL produced `no account <NULL> is visible` instead of the permission refusal.
create temporary table rdy_ids as
select makerkit.get_account_id_by_slug('rdyone')   as one,
       makerkit.get_account_id_by_slug('rdytwo')   as two,
       makerkit.get_account_id_by_slug('rdythree') as three;
grant select on rdy_ids to authenticated;

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rdy_owner'),  (select one from rdy_ids),   'owner'),
  (tests.get_supabase_uid('rdy_ops'),    (select one from rdy_ids),   'lsp_operations_manager'),
  (tests.get_supabase_uid('rdy_driver'), (select one from rdy_ids),   'lsp_driver'),
  (tests.get_supabase_uid('rdy_two'),    (select two from rdy_ids),   'owner'),
  (tests.get_supabase_uid('rdy_owner'),  (select three from rdy_ids), 'owner'),
  (tests.get_supabase_uid('rdy_mgmt'),   (select three from rdy_ids), 'lsp_management'),
  (tests.get_supabase_uid('rdy_ops'),    (select three from rdy_ids), 'lsp_operations_manager'),
  (tests.get_supabase_uid('rdy_driver'), (select three from rdy_ids), 'lsp_driver')
on conflict (user_id, account_id) do nothing;

-- ── 0 · STRUCTURAL · the two decisions in migration 096 that a later change could undo quietly ──
select is((select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'trz_provision_tenant'), false,
  'ST-01: trz_provision_tenant is SECURITY INVOKER. As DEFINER it would be a hole straight through migration 075: any authenticated session could write 47 configuration rows into any account id it could name. This assertion fails the day somebody makes it definer for convenience');
select is((select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'seed_default_ops_config'), false,
  'ST-02: and so is seed_default_ops_config, matching 004 and 011');
-- dom174 (TRZ-318) added the one trz trigger public.accounts carries, a guard that refuses a signed-in change of
-- account_type and fires on UPDATE only. The set is named exactly, type included (tgtype 19 = ROW 1 + BEFORE 2 + UPDATE 16,
-- no INSERT bit), so any other trz trigger on the table, or this one firing on INSERT, still fails here.
select is((select coalesce(string_agg(t.tgname || '/' || t.tgtype, ', ' order by t.tgname), 'none') from pg_trigger t
            where t.tgrelid = 'public.accounts'::regclass and not t.tgisinternal
              and t.tgname like 'trz%'), 'trz_protect_account_type_trg/19',
  'ST-03: this module puts NO provisioning trigger on public.accounts: its one trigger there is dom174''s account_type guard, BEFORE UPDATE, which no account creation fires. Provisioning is an explicit call, because a customer principal also holds a team account (ADR-013), so account creation does not mean tenant creation. The decision is asserted rather than only argued in a comment');
select ok(has_function_privilege('authenticated', 'public.trz_provision_tenant(uuid)', 'execute'),
  'ST-04: authenticated may call it - the account''s own owner provisions on day one');
select is((select count(*)::int from pg_proc p
              cross join lateral aclexplode(p.proacl) a
              join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'trz_provision_tenant' and a.grantee = 0), 0,
  'ST-05: and PUBLIC (grantee oid 0) may not');

-- ── 1 · THE PATH · one call, five sets, as the account''s own owner under RLS ───────────────────
select makerkit.authenticate_as('rdy_owner');

select is((public.trz_provision_tenant((select one from rdy_ids)) ->> 'tenant_config')::int, 7,
  'PR-01: the six volumetric divisors and the RAIL multiplier (004)');
select is((public.trz_provision_tenant((select one from rdy_ids)) ->> 'ops_config')::int, 0,
  'PR-02: the second call writes no ops keys, because the first call already did - which is also the idempotency proof for the set migration 096 adds');

set local role postgres;
delete from public.tenant_config where account_id = (select one from rdy_ids);
delete from public.charge_tax_attributes where account_id = (select one from rdy_ids);
select makerkit.authenticate_as('rdy_owner');

-- Now the real per-set counts, from empty, in one call. Counts rather than existence checks,
-- deliberately: a key added to any set without a decision turns ONE of these red by name.
select is((public.trz_provision_tenant((select one from rdy_ids)) ->> 'total')::int, 47,
  'PR-03: 47 rows from empty - 7 divisors + 4 ops + 11 finance + 13 charge codes + 12 supplier');
select is((select count(*)::int from public.tenant_config
            where account_id = (select one from rdy_ids)), 34,
  'PR-04: 34 of them are tenant_config rows (everything except the 13 charge codes)');
select is((select count(*)::int from public.charge_tax_attributes
            where account_id = (select one from rdy_ids)), 13,
  'PR-05: and 13 are the docs/01 §13.2 SAC catalogue');
select is((public.trz_provision_tenant((select one from rdy_ids)) ->> 'total')::int, 0,
  'PR-06: the whole path is idempotent - a re-run changes nothing, so an operator''s later edit survives it');
select is((select value #>> '{}' from public.tenant_config
            where account_id = (select one from rdy_ids) and key = 'supplier.identifiers_verified'),
  'false',
  'PR-07: a freshly provisioned tenant is UNVERIFIED, so every document it prints carries the red placeholder strip. Unconfigured warns; it does not stay silent');

-- ── 2 · THE GAP THE FOUR-FUNCTION FRAMING HID ────────────────────────────────────────────────
select is((select value #>> '{}' from public.tenant_config
            where account_id = (select one from rdy_ids) and key = 'lr.number_format'),
  '{branch}/{yy}/{seq6}',
  'GAP-01: lr.number_format is present. None of the four functions TRZ-CFG named writes it; before migration 096 it existed only in scripts/seed-demo-ops.sql, so a tenant provisioned from those four had no LR series at all');
-- The call hangs off the config ROW, not off a scalar subselect fed into it. With no row the
-- outer select returns no rows and this fails as an assertion; fed a NULL format, next_lr_number
-- raises and the raise aborts the transaction, which takes the remaining 27 assertions with it
-- and turns a one-line defect into an unreadable cascade. Found by running the deliberate break.
select is((select public.next_lr_number((select one from rdy_ids), 'MAA', tc.value #>> '{}', '26')
             from public.tenant_config tc
            where tc.account_id = (select one from rdy_ids) and tc.key = 'lr.number_format'),
  'MAA/26/000001',
  'GAP-02: and the tenant can actually issue one, through the real numbering function, off its own stored format. This is the day-one claim: provisioned, then operable');
select is((select value #>> '{}' from public.tenant_config
            where account_id = (select one from rdy_ids) and key = 'ops.exceptions.pod_pending_hours'),
  '48',
  'GAP-03: and the board thresholds are STORED rather than resolving to an invisible registry fallback, so the Settings screen has a row to show and to edit');

-- ── 3 · THE INVARIANT · no product default hands one client's document series to another tenant ─
-- The control comes FIRST. A detector that has never found anything is not a detector, and
-- "0 rows contain BLIS" is trivially true of a query that is looking in the wrong place.
set local role postgres;
insert into public.tenant_config (account_id, key, value)
values ((select two from rdy_ids), 'lr.number_format', '"BLIS/{branch}/{yy}/{seq6}"'::jsonb)
on conflict (account_id, key) do update set value = excluded.value;

select is((select count(*)::int from public.tenant_config
            where account_id = (select two from rdy_ids) and value #>> '{}' ~ '(BLIS|BLI/|BLC/)'), 1,
  'BLIS-01 (control): the SAME query, scoped the same way, finds the one row deliberately planted on the other account. Without this line the next assertion is true of any query that looks nowhere');
select is((select count(*)::int from public.tenant_config
            where account_id = (select one from rdy_ids) and value #>> '{}' ~ '(BLIS|BLI/|BLC/)'), 0,
  'BLIS-02: and NO value a freshly provisioned tenant receives carries the client prefix. Before migration 096 this was 2 - invoice.number_format and credit_note.number_format, both seeded BLIS/… by seed_default_finance_config for every account it touched');
select is((select count(*)::int from public.charge_tax_attributes
            where account_id = (select one from rdy_ids)
              and (charge_code like '%BLIS%' or display_name like '%BLIS%')), 0,
  'BLIS-03: nor does the SAC catalogue');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'next_lr_number'
              and pg_get_function_arguments(p.oid) like '%BLIS%'), 0,
  'BLIS-04: nor does the DEFAULT argument of public.next_lr_number, which was the fourth place the prefix was a product default and the one nobody had named');

-- ── 4 · ISOLATION · tenant two''s configuration is invisible to tenant one, and the reverse ─────
-- Both accounts are populated before either side is asked what it can see, because "reads 0" is
-- true of an empty table and that is how a suite proves nothing while looking green.
select makerkit.authenticate_as('rdy_two');
select is((public.trz_provision_tenant((select two from rdy_ids)) ->> 'total')::int, 46,
  'ISO-01: tenant two provisions itself through the same call - 46, not 47, because the control above already planted its lr.number_format row');

select makerkit.authenticate_as('rdy_owner');
select cmp_ok((select count(*)::int from public.tenant_config
                where account_id = (select one from rdy_ids)), '>', 0,
  'ISO-02: tenant one''s owner reads its OWN configuration - the surface is populated, so the next assertion is about isolation and not about emptiness');
select is((select count(*)::int from public.tenant_config
            where account_id = (select two from rdy_ids)), 0,
  'ISO-03: ...and none of tenant two''s, which exists and is 34 rows deep');
select is((select count(*)::int from public.charge_tax_attributes
            where account_id = (select two from rdy_ids)), 0,
  'ISO-04: nor any of tenant two''s charge codes, which are 13 rows deep');

select makerkit.authenticate_as('rdy_two');
select cmp_ok((select count(*)::int from public.tenant_config
                where account_id = (select two from rdy_ids)), '>', 0,
  'ISO-05: and the mirror - tenant two reads its own');
select is((select count(*)::int from public.tenant_config
            where account_id = (select one from rdy_ids)), 0,
  'ISO-06: and none of tenant one''s. Asserted in both directions, because one direction can be true by accident of which fixture ran first');
select throws_ok(
  format($q$ select public.trz_provision_tenant(%L) $q$, (select one from rdy_ids)),
  'TN003', null,
  'ISO-07: and tenant two cannot provision tenant one. Cross-account provisioning is refused by the gate, not left to RLS to notice afterwards');

-- ── 5 · THE GATE · who may create a tenant, on an account that is still empty ─────────────────
-- Everything below runs against rdythree, which no call has touched, so a refusal is a refusal
-- and not `on conflict do nothing` quietly inserting zero rows.
select makerkit.authenticate_as('rdy_driver');
select throws_ok(
  format($q$ select public.seed_default_tenant_config(%L) $q$, (select three from rdy_ids)),
  '42501', null,
  'GATE-01: the driver seat cannot call seed_default_tenant_config on an unprovisioned account - migration 075''s restrictive write policy refuses the INSERT. migrations/tests/cfg_tenant_settings.test.sql:281 records 004 and 011 as SECURITY DEFINER and therefore exempt; they are SECURITY INVOKER, and only 076 is definer. Its SEED-01 passes because every key already existed, so no row was ever offered to the policy');
select throws_ok(
  format($q$ select public.trz_provision_tenant(%L) $q$, (select three from rdy_ids)),
  'TN003', null,
  'GATE-02: and the driver cannot provision. The gate refuses before anything is called, which is what keeps 076''s SECURITY DEFINER seed - reachable by any authenticated session on an account with no supplier rows - out of reach through this function');

select makerkit.authenticate_as('rdy_ops');
select throws_ok(
  format($q$ select public.trz_provision_tenant(%L) $q$, (select three from rdy_ids)),
  'TN003', null,
  'GATE-03: nor may the operations manager, who holds `settings.manage`. The gate is `tenant_settings.manage`, held by three roles, not the older permission held by ten - which is the whole reason migration 074 exists');

select makerkit.authenticate_as('rdy_mgmt');
select is((public.trz_provision_tenant((select three from rdy_ids)) ->> 'total')::int, 47,
  'GATE-04: management may. lsp_management holds tenant_settings.manage (075), so the seat the client brief §21 describes as running the business can onboard a tenant');

select makerkit.authenticate_as('rdy_owner');
select throws_ok(
  format($q$ select public.trz_provision_tenant(%L) $q$, tests.get_supabase_uid('rdy_owner')),
  'TN002', null,
  'GATE-05: a PERSONAL account is refused. It holds no membership rows, so it can carry no seats, no roles and no portal (docs/16 §4) - provisioning one would only produce configuration nobody can reach');
-- tests.clear_authentication(), not `set local role postgres`. Changing the ROLE does not clear
-- `request.jwt.claims`, so auth.uid() survives it and the gate still answers first - which is how
-- this assertion first failed, catching TN003 where it wanted TN001.
select tests.clear_authentication();
set local role postgres;
select throws_ok(
  $q$ select public.trz_provision_tenant('00000000-0000-4000-8000-000000000000'::uuid) $q$,
  'TN001', null,
  'GATE-06: and a seed or a provisioning job - no auth.uid(), so past the gate - is told the account does not exist rather than silently doing nothing. An AUTHENTICATED caller gets TN003 here instead, which is deliberate: the gate answers before existence does, so this function never confirms which account ids exist');

-- ── 6 · THE SECURITY SHAPE OF THE FIVE SEEDS, ASSERTED RATHER THAN BELIEVED ──────────────────
select is((select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'seed_default_tenant_config'), false,
  'DEF-01: seed_default_tenant_config (004) is SECURITY INVOKER');
select is((select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'seed_default_finance_config'), false,
  'DEF-02: seed_default_finance_config (011) is SECURITY INVOKER');
select is((select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'seed_default_charge_tax_attributes'), false,
  'DEF-03: seed_default_charge_tax_attributes (011) is SECURITY INVOKER');
select is((select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'seed_default_supplier_identity'), false,
  'DEF-04: seed_default_supplier_identity (076) is INVOKER, closed by dom097. It WAS the one DEFINER of the four, granted to authenticated and taking any account id, so any signed-in session could write the 12 placeholder supplier rows into any account that had none - a hole straight through migration 075, opened four migrations after it in the same wave. All four provisioning seeders are INVOKER now, which is a sentence somebody can check.');

-- ── 7 · THE FINANCE DEFAULTS ARE STILL THE SAME CONTRACT, ONLY NEUTRAL ───────────────────────
select is((select value #>> '{}' from public.tenant_config
            where account_id = (select three from rdy_ids) and key = 'invoice.number_format'),
  'INV/{fy}/{seq5}',
  'FIN-01: the invoice series a new tenant receives is tenant-neutral');
select is((select value #>> '{}' from public.tenant_config
            where account_id = (select three from rdy_ids) and key = 'credit_note.number_format'),
  'CRN/{fy}/{seq5}',
  'FIN-02: and so is the credit-note series, which under the GST consecutive-serial rule is a separate one');
select is((select value #>> '{}' from public.tenant_config
            where account_id = (select three from rdy_ids) and key = 'gst.default_rate_pct'),
  '18',
  'FIN-03: and everything else migration 011 decided is unchanged - only the two prefixes moved');
select is((select count(*)::int from public.tenant_config
            where account_id = (select three from rdy_ids) and key like 'volumetric_divisor.%'), 6,
  'FIN-04: six divisors, so the chargeable-weight recompute has what it refuses to run without');

select * from finish();
ROLLBACK;
