-- ============================================================================
-- Migrations 078-079, 187 · the vendor category enum and the partner validity window · AT-COM-004, OQ-043 (TRZ-072)
-- ============================================================================
-- Two claims, and neither is allowed to be taken on trust:
--
--   1. THE ENUM CARRIES EXACTLY THE SIX OQ-043 CATEGORIES. dom078 made it the four docs/01 §10
--      names; dom187 (TRZ-072) adds destination_agent and terminal_handling, the two OQ-043 adds.
--      Not "at least six" and not "six plus a catch-all": the count is asserted, the SET and its
--      ORDER are asserted, a value outside it is asserted to be REFUSED - including `other`, which
--      migration 015 accepted and 078 took away - and the category is asserted mandatory.
--
--   2. CROSS-ACCOUNT ISOLATION STILL HOLDS ON THE VENDOR TABLES. `alter column ... type` rebuilds
--      indexes and can silently interact with policies, and `drop view` + recreate can lose a
--      grant. partner_vendors and vendor_rates are the buy side (docs/01 §10, CONF-07,
--      REQ-SEC-04): a leak here is the most expensive one in the build. So the four-verb template
--      is re-verified AFTER the change rather than assumed to have survived it.
--
-- FIXTURES run as postgres (service-side setup); ASSERTIONS run as the authenticated users.
-- Every assertion in this file was proved able to FAIL before it was trusted (rule 12); the red
-- output is in nerv/sessions/VEN.log.md.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(44);

select tests.create_supabase_user('ven_a', 'ven_a@test.com');
select tests.create_supabase_user('ven_b', 'ven_b@test.com');
set local role postgres;

-- ── the type itself ─────────────────────────────────────────────────────────
select has_type('public', 'vendor_category', 'ENUM-01: public.vendor_category exists as a type');
select is((select count(*)::int from pg_enum e join pg_type t on t.oid = e.enumtypid
            join pg_namespace n on n.oid = t.typnamespace
           where t.typname = 'vendor_category' and n.nspname = 'public'), 6,
  'ENUM-02: it carries EXACTLY six labels (OQ-043) - not five, and not six plus a catch-all');
select is((select array_agg(e.enumlabel::text order by e.enumsortorder)
             from pg_enum e join pg_type t on t.oid = e.enumtypid
             join pg_namespace n on n.oid = t.typnamespace
            where t.typname = 'vendor_category' and n.nspname = 'public'),
  array['airline','pickup_transport','delivery_transport','interbranch','destination_agent','terminal_handling'],
  'ENUM-03: the six are the OQ-043 categories, in the order OQ-043 names them');
select col_type_is('public', 'partner_vendors', 'category', 'vendor_category',
  'ENUM-04: partner_vendors.category IS the enum - a text column with a CHECK is what this replaced');
select is((select count(*)::int from pg_constraint
            where conrelid = 'public.partner_vendors'::regclass and conname = 'partner_vendors_category'), 0,
  'ENUM-05: migration 015''s five-value text CHECK is gone, so there is one authority on the set and not two');
select is((select count(*)::int from pg_type t join pg_namespace n on n.oid = t.typnamespace
           where t.typname = 'vendor_category' and n.nspname = 'public' and t.typtype = 'e'), 1,
  'ENUM-06: it is an enum type (typtype e), created by us, so the down path can drop it whole');

-- ── the validity window ─────────────────────────────────────────────────────
select has_column('public', 'partner_vendors', 'valid_from', 'WIN-01: a vendor row carries valid_from');
select has_column('public', 'partner_vendors', 'valid_to',   'WIN-02: a vendor row carries valid_to');
select col_not_null('public', 'partner_vendors', 'valid_from', 'WIN-03: valid_from is mandatory - a partner relationship starts on a knowable date');
select col_is_null('public', 'partner_vendors', 'valid_to',    'WIN-04: valid_to is optional - open-ended is a real answer, not a missing one');
select is((select count(*)::int from pg_constraint
            where conrelid = 'public.partner_vendors'::regclass and conname = 'partner_vendors_validity_window'), 1,
  'WIN-05: the window constraint exists (valid_to >= valid_from)');
select is((select count(*)::int from public.partner_vendors where valid_from is null), 0,
  'WIN-06: every pre-existing vendor was backfilled, none left null by the NOT NULL sweep');

-- ── the indexes, both of them, tenant-leading ───────────────────────────────
select is((select count(*)::int from pg_indexes where schemaname='public'
            and indexname='partner_vendors_account_category_idx'), 1,
  'IDX-01: migration 015''s category index SURVIVED the type change (alter column type rebuilds indexes; asserted, not assumed)');
select is((select count(*)::int from pg_indexes where schemaname='public'
            and indexname='partner_vendors_account_category_validity_idx'), 1,
  'IDX-02: category x window has its own index - both are query dimensions');
select ok((select bool_and(indexdef ~ 'USING btree \(account_id') from pg_indexes
            where schemaname='public'
              and indexname in ('partner_vendors_account_category_idx','partner_vendors_account_category_validity_idx')),
  'IDX-03: both are tenant-leading (isolation-convention.md §3)');

-- ── RLS: UNCHANGED, and re-verified rather than assumed ─────────────────────
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='public' and c.relname='partner_vendors'),
  'RLS-01: RLS is still enabled on partner_vendors after the column type changed');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE'
            and schemaname='public' and tablename='partner_vendors'), 4,
  'RLS-02: the four-verb isolation template is intact (4 PERMISSIVE)');
select is((select count(*)::int from pg_policies where permissive='RESTRICTIVE'
            and schemaname='public' and tablename='partner_vendors' and policyname not like '%\_outside\_party\_%'), 4,
  'RLS-03: migration 064''s four RESTRICTIVE permission policies are intact too - they AND onto the template (dom150''s outside-party containment is counted by sec_outside_party_seat)');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE'
            and schemaname='public' and tablename='vendor_rates'), 4,
  'RLS-04: vendor_rates still carries its four - the buy side either side of the vendor');
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema='public' and grantee='authenticated'
              and table_name='partner_vendors'
              and privilege_type in ('SELECT','INSERT','UPDATE','DELETE')), 4,
  'RLS-05: authenticated still holds all four verbs (RLS filters rows on top of grants, it does not replace them)');
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema='public' and grantee='authenticated' and table_name='trz_vendor_detail'
              and privilege_type='SELECT'), 1,
  'RLS-06: the AT-COM-006 detail view was dropped and recreated by 078/079 - its grant came back with it');

-- RLS-07/08 exist because the behavioural NEG assertions below CANNOT see this failure, and that
-- was proved rather than guessed. Rewriting BOTH `partner_vendors_select_policy` and
-- `vendor_rates_select_policy` to `using (true)` - a total loss of tenant isolation - left this
-- suite at 38/38 green. Migration 064's RESTRICTIVE `partner_vendors_cost_visibility` ANDs on top
-- and is itself tenant-scoped (it asks trz_may_see against the ROW's account), so it kept refusing
-- the read and masked the regression. Defence in depth is good; a test that cannot tell which
-- layer is holding is not. So the PERMISSIVE layer is asserted structurally: an isolation policy
-- that stops mentioning account_id is caught here even while the permission layer covers for it.
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='partner_vendors' and permissive='PERMISSIVE'
              and coalesce(qual,'') || coalesce(with_check,'') like '%account_id%'), 4,
  'RLS-07: all four PERMISSIVE partner_vendors policies are account-scoped - one rewritten to `using (true)` is caught HERE, because the RESTRICTIVE layer hides it from every behavioural assertion below');
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='vendor_rates' and permissive='PERMISSIVE'
              and coalesce(qual,'') || coalesce(with_check,'') like '%account_id%'), 4,
  'RLS-08: and all four on vendor_rates');

-- ── the enum REFUSES anything outside the six ───────────────────────────────
-- As postgres, so the refusal is the TYPE and unambiguously not RLS.
insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
values (tests.get_supabase_uid('ven_a'), 'VENAIR', 'Ven PgTap Airline', 'airline');

select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
             values (%L, 'VENFF', 'x', 'freight_forwarder') $q$, tests.get_supabase_uid('ven_a')),
  '22P02', null, 'REJ-01: a category outside the six is refused by the type itself (22P02), not by a CHECK that someone could drop');
select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
             values (%L, 'VENOTH', 'x', 'other') $q$, tests.get_supabase_uid('ven_a')),
  '22P02', null, 'REJ-02: `other` - the fifth value migration 015 shipped - is refused. This is the assertion that makes "exactly six" mean something');
select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
             values (%L, 'VENCASE', 'x', 'Airline') $q$, tests.get_supabase_uid('ven_a')),
  '22P02', null, 'REJ-03: the enum is case-sensitive - `Airline` is not one of the six');
select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
             values (%L, 'VENEMPTY', 'x', '') $q$, tests.get_supabase_uid('ven_a')),
  '22P02', null, 'REJ-04: the empty string is not a category either');
select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category, valid_from, valid_to)
             values (%L, 'VENBADWIN', 'x', 'airline', current_date, current_date - 1) $q$, tests.get_supabase_uid('ven_a')),
  '23514', null, 'REJ-05: a partner whose window ends before it starts is refused (partner_vendors_validity_window)');
select lives_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category, valid_from, valid_to)
             values (%L, 'VENIB', 'x', 'interbranch', current_date - 30, null) $q$, tests.get_supabase_uid('ven_a')),
  'REJ-06: and an open-ended window on a real category is accepted, so REJ-01..05 are refusing the value and not the statement');

-- ── isolation, re-verified on the vendor tables after the change ────────────
insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
select tests.get_supabase_uid('ven_a'), id, 'AIR_FREIGHT', 'per_kg', 4600
  from public.partner_vendors where vendor_code='VENAIR' and account_id=tests.get_supabase_uid('ven_a');

select makerkit.authenticate_as('ven_a');
select is((select count(*)::int from public.partner_vendors), 2, 'POS-01: the owner sees its two partner vendors');
select is((select count(*)::int from public.vendor_rates), 1, 'POS-02: the owner sees its buy rate');
select is((select count(*)::int from public.partner_vendors where category = 'airline'), 1,
  'POS-03: the enum is queryable as a filter dimension, which is what the index is for');

select makerkit.authenticate_as('ven_b');
select is((select count(*)::int from public.partner_vendors), 0,
  'NEG-01: another account sees ZERO partner vendors - who we buy from is buy-side information (docs/01 §10, CONF-07)');
select is((select count(*)::int from public.vendor_rates), 0, 'NEG-02: and zero buy rates');
select is((select count(*)::int from public.trz_vendor_detail), 0,
  'NEG-03: and zero rows through the recreated detail view - security_invoker means the view did not become a way around the policy');
select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
             values (%L, 'VENFORGED', 'x', 'airline') $q$, tests.get_supabase_uid('ven_a')),
  '42501', 'new row violates row-level security policy for table "partner_vendors"',
  'NEG-04: cannot file a vendor into another account''s partner network');
-- The dangerous shape is not an error, it is SILENCE: a cross-account UPDATE or DELETE raises
-- nothing at all, it simply matches no rows. So assert both halves - the statement is accepted,
-- and the target row is still exactly as account A left it.
select lives_ok(
  $q$ update public.partner_vendors set vendor_name = 'stolen' where vendor_code = 'VENAIR' $q$,
  'NEG-05: a cross-account UPDATE raises NOTHING - RLS makes it a silent no-op, which is why the next assertion and not this one is the proof');
select lives_ok(
  $q$ delete from public.partner_vendors where vendor_code = 'VENAIR' $q$,
  'NEG-06: and a cross-account DELETE is silent in the same way');
set local role postgres;
select is((select vendor_name from public.partner_vendors where vendor_code = 'VENAIR'
             and account_id = tests.get_supabase_uid('ven_a')), 'Ven PgTap Airline',
  'NEG-07: seen from the service side, the vendor still carries account A''s name: the cross-account UPDATE changed nothing');
select is((select count(*)::int from public.partner_vendors where vendor_code = 'VENAIR'
             and account_id = tests.get_supabase_uid('ven_a')), 1,
  'NEG-08: and it still exists: the cross-account DELETE took nothing');

-- ── OQ-043 · the two categories dom187 adds are accepted, and the category is mandatory ──
-- As postgres, after every count above, so they move no other assertion.
select lives_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
             values (%L, 'VENDEST', 'Ven PgTap Destination Agent', 'destination_agent') $q$, tests.get_supabase_uid('ven_a')),
  'OQ43-01: a destination agent or partner is filed as destination_agent');
select lives_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
             values (%L, 'VENTERM', 'Ven PgTap Terminal', 'terminal_handling') $q$, tests.get_supabase_uid('ven_a')),
  'OQ43-02: an airport terminal or CFS handler is filed as terminal_handling');
select col_not_null('public', 'partner_vendors', 'category',
  'OQ43-03: partner_vendors.category is NOT NULL');
select throws_ok(
  format($q$ insert into public.partner_vendors (account_id, vendor_code, vendor_name)
             values (%L, 'VENNOCAT', 'x') $q$, tests.get_supabase_uid('ven_a')),
  '23502', null, 'OQ43-04: a vendor cannot be saved without a category');

select * from finish();
ROLLBACK;
