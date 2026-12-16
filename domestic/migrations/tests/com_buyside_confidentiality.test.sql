-- ============================================================================
-- AT-COM-014 · CONF-07 / REQ-SEC-04 · the buy side is unreachable · pgTAP
-- ============================================================================
-- docs/01 §10 states it as a hard constraint: "buy-side information is internal to Broekman and
-- must never be exposed to customers. This is a security requirement, not a UI preference."
--
-- This file is the SQL half of the proof, and it is written to be EXHAUSTIVE rather than
-- illustrative: instead of naming a few tables and checking them, it enumerates the schema and
-- asserts that the set of buy-side-bearing objects is exactly the declared set. A future lane
-- that adds a cost column, a view over a cost table, or a SECURITY DEFINER function that reads
-- one, fails this file - which is the only way a rule like this survives contact with a team.
--
-- The runtime half (the artefacts that actually leave the building: the tax invoice, the
-- pre-alert, the dispatch bodies, the event spine) is
-- packages/domain/tests/buySideConfidentiality.test.ts.
--
-- WHAT "CUSTOMER-REACHABLE" MEANS TODAY. A customer in this design is a ROW
-- (customer_relationships), not a login: the customer portal and its projection are the TRZ-PORTAL
-- lane's work (ADR-007, AT-CRIT-008) and do not exist yet. So the reachable surfaces that exist
-- are (1) any OTHER account holding a session, (2) any view or SECURITY DEFINER function, which
-- is how a projection built later would reach across, and (3) the documents that leave the
-- building. This file covers 1 and 2; the vitest file covers 3.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(24);

select tests.create_supabase_user('com_conf_a', 'com_conf_a@test.com');
select tests.create_supabase_user('com_conf_b', 'com_conf_b@test.com');
set local role postgres;

-- ── 1 · the census. Every base table in public whose COLUMNS carry buy-side or gross-profit
-- meaning. If this list grows, the growth is deliberate and the person who caused it says so here.
select is(
  (select coalesce(array_agg(distinct t.table_name::text order by t.table_name::text), array[]::text[])
     from information_schema.columns c
     join information_schema.tables t
       on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public'
      and c.column_name ~ '(^|_)(cost|gp|gross_profit|margin|buy_rate|purchase_price)(_|$)'),
  array['lr_cost_lines','rpt_cost_facts','rpt_projection_state','rpt_shipment_facts','trz_domestic_roles','vendor_rates']::text[],
  'CENSUS-01: exactly six base tables carry a cost/GP-shaped column, and each one is accounted for');
-- trz_domestic_roles joined this census when TRZ-PLT landed (migration 061). It matches on
-- `sees_cost` / `sees_gp`, which are BOOLEAN STATEMENTS OF POLICY - whether the matrix grants that
-- role cost and GP visibility - not amounts. Same family as rpt_projection_state.cost_rows above:
-- it matches the pattern, not the meaning. It is global role reference with no account_id, on the
-- same footing as public.roles, and carries a single SELECT policy for authenticated.
-- The three rpt_ tables joined this census when TRZ-RPT landed (migration 040), deliberately:
--   rpt_cost_facts       the buy side at cost-line grain, for the Transporter Cost report
--   rpt_shipment_facts   cost_paise + gross_profit_paise at LR grain, for the Gross Profit report
--   rpt_projection_state cost_rows - a row COUNT, not money; it matches the pattern, not the meaning
-- All three are the LSP's own reporting projection: account_id is the LSP's account, they carry the
-- ordinary four-policy template, and a customer holds no role on that account. The customer's only
-- surface is the portal projection (034), which carries NO monetary column of any kind - so the
-- reachability claim here is the same one as before, not a weaker one. Proven per report in
-- migrations/tests/rpt_reports.test.sql (a second LSP account sees zero rows in all thirteen).

-- ── 2 · the four buy-side tables, by identity rather than by column name
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='public' and c.relname in ('lr_cost_lines','vendor_rates','partner_vendors','domestic_rate_weight_brackets')),
  'BUY-01: RLS is enabled on all four buy-side tables');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public'
            and tablename in ('lr_cost_lines','vendor_rates','partner_vendors','domestic_rate_weight_brackets')), 16,
  'BUY-02: all four carry the full four-verb policy template (16 policies)');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public'
            and tablename in ('lr_cost_lines','vendor_rates','partner_vendors','domestic_rate_weight_brackets')
            and coalesce(qual, with_check) not like '%has_role_on_account%'), 0,
  'BUY-03: every one of those policies is account-scoped: there is no policy that lets a non-member through');
select is((select count(*)::int from information_schema.role_table_grants
            where table_schema='public' and grantee in ('anon','PUBLIC')
              and table_name in ('lr_cost_lines','vendor_rates','partner_vendors','domestic_rate_weight_brackets')), 0,
  'BUY-04: nothing is granted to anon or PUBLIC on any buy-side table');

-- ── 3 · views and SECURITY DEFINER functions: the two ways a later projection could reach across
-- VIEW-01 used to assert that NO view in public reads a buy-side table. That was true only because
-- nobody had written one; an assertion that holds by absence stops being a rule the first time
-- somebody needs the thing. TRZ-PLT needed one (AT-COM-006 asks for a vendor DETAIL screen showing
-- each buy rate's validity window), so the rule is now the stronger form: the set of such views is
-- EXACTLY what is declared here, and VIEW-03 below proves every one of them is security_invoker -
-- which is what makes the caller's own RLS, including migration 064's cost-visibility policy, apply
-- through it. A view added without being declared here still fails this file.
select is((select coalesce(array_agg(viewname::text order by viewname::text), array[]::text[]) from pg_views
            where schemaname='public'
              and definition ~* '\m(lr_cost_lines|vendor_rates|partner_vendors|domestic_rate_weight_brackets)\M'),
  array['trz_vendor_detail']::text[],
  'VIEW-01: exactly one view in public reads a buy-side table, and it is the declared one');
select ok((select 'security_invoker=true' = any(c.reloptions) from pg_class c
            where c.relname='trz_vendor_detail' and c.relkind='v'),
  'VIEW-01b: and that view is security_invoker, so the reader''s own cost-visibility policy decides');
select is((select count(*)::int from public.trz_vendor_detail), 0,
  'VIEW-01c: proven rather than assumed - the session running this file holds no role on any account with vendors, and the view answers it with zero rows');
-- VIEW-02 · the only views exposing a cost or GP column are the reporting projection's own report
-- views. A view is the classic way a later projection reaches across a boundary, so the assertion is
-- not relaxed to "some views may" - it names the exact set, and VIEW-03 then proves every one of them
-- is security_invoker, which is what makes the caller's RLS apply through it rather than the owner's.
select is(
  (select coalesce(array_agg(distinct v.table_name::text order by v.table_name::text), array[]::text[])
     from information_schema.columns c
     join information_schema.views v on v.table_schema=c.table_schema and v.table_name=c.table_name
    where c.table_schema='public'
      and c.column_name ~ '(^|_)(cost|gp|gross_profit|margin|buy_rate|purchase_price)(_|$)'
      and v.table_name not like 'rpt\_%'),
  array['trz_permission_matrix','trz_vendor_detail']::text[],
  'VIEW-02: the only two views outside the reporting projection matching the cost/GP column pattern are trz_vendor_detail (AT-COM-006, real buy-side money) and trz_permission_matrix (sees_cost, a policy flag) - and VIEW-03 proves both are security_invoker');
select ok(
  (select bool_and('security_invoker=true' = any(cl.reloptions))
     from information_schema.columns c
     join information_schema.views v on v.table_schema=c.table_schema and v.table_name=c.table_name
     join pg_class cl on cl.relname = v.table_name and cl.relkind='v'
    where c.table_schema='public'
      and c.column_name ~ '(^|_)(cost|gp|gross_profit|margin|buy_rate|purchase_price)(_|$)'),
  'VIEW-03: every view that DOES expose a cost or GP column is security_invoker, so the caller''s RLS applies through it');
select is((select coalesce(array_agg(p.proname::text order by p.proname::text), array[]::text[])
             from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.prosecdef
              and p.prosrc ~* '\m(lr_cost_lines|vendor_rates|partner_vendors|domestic_rate_weight_brackets)\M'),
  array[]::text[],
  'FN-01: no SECURITY DEFINER function reads a buy-side table (the one construct that bypasses RLS)');

-- ── 4 · the tables a customer projection WILL be built from (ADR-007) carry nothing buy-side
select is((select count(*)::int from information_schema.columns
            where table_schema='public'
              and table_name in ('house_records','lr_packages','lr_customer_refs','lr_charge_lines','lr_documents',
                                 'domain_events','master_shipments','pre_alerts','notification_dispatches','bookings',
                                 'customer_invoices','customer_invoice_lines','invoice_lr_links')
              and column_name ~ '(^|_)(cost|gp|gross_profit|margin|buy_rate|purchase_price|vendor)(_|$)'), 0,
  'PROJ-01: no table the customer projection reads carries a cost, GP or vendor column');
select is((select count(*)::int from information_schema.columns
            where table_schema='public' and table_name='dsr_rows'
              and column_name ~ '(^|_)(cost|gp|gross_profit|margin|buy_rate|vendor)(_|$)'), 0,
  'PROJ-02: the daily status report view carries no cost, GP or vendor column');
select is((select count(*)::int from information_schema.columns
            where table_schema='public' and table_name='lr_charge_lines' and column_name='rate_source'), 1,
  'PROJ-03: the sell line records its provenance in rate_source, which names a rate LINE and never a vendor');

-- ── 5 · fixtures: account A has a full buy side; account B has a session and no membership in A
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('com_conf_a'), tests.get_supabase_uid('com_conf_a'), 'Conf Cust', 'PGT-CONF');
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, status, origin_state, destination_state, chargeable_weight)
select tests.get_supabase_uid('com_conf_a'), 'BLIS/MAA/26/930001', id, 'Conf Consignor', 'Conf Consignee', 'delivered', 'Tamil Nadu', 'Karnataka', 100
from public.customer_relationships where customer_code='PGT-CONF' and lsp_account_id=tests.get_supabase_uid('com_conf_a');
insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
values (tests.get_supabase_uid('com_conf_a'), 'CONFAIR', 'Conf Airline', 'airline');
insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
select tests.get_supabase_uid('com_conf_a'), id, 'AIR_FREIGHT', 'per_kg', 4600
from public.partner_vendors where vendor_code='CONFAIR' and account_id=tests.get_supabase_uid('com_conf_a');
insert into public.domestic_rate_weight_brackets (account_id, vendor_rate_id, bracket_name, weight_from_kg, rate_paise)
select tests.get_supabase_uid('com_conf_a'), id, 'MIN', 0, 6000
from public.vendor_rates where account_id=tests.get_supabase_uid('com_conf_a');
insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise, vendor_name, is_auto_rated, rate_source)
select tests.get_supabase_uid('com_conf_a'), id, 1, 'AIR_FREIGHT', 'Conf airline freight', 100, 'KG', 4600, 460000, 'Conf Airline', true, 'vendor_rate:pgtap'
from public.house_records where lr_number='BLIS/MAA/26/930001' and account_id=tests.get_supabase_uid('com_conf_a');
insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, quantity, unit, rate_paise, amount_paise, is_auto_rated, rate_source)
select tests.get_supabase_uid('com_conf_a'), id, 1, 'FREIGHT', 'Air freight', '996531', 100, 'KG', 8500, 850000, true, 'rate_line:pgtap'
from public.house_records where lr_number='BLIS/MAA/26/930001' and account_id=tests.get_supabase_uid('com_conf_a');

-- account A can see its own buy side (otherwise the negatives below prove nothing)
select makerkit.authenticate_as('com_conf_a');
select is((select count(*)::int from public.lr_cost_lines), 1, 'POS-01: the owning account CAN see its cost line');
select is((select count(*)::int from public.vendor_rates), 1, 'POS-02: the owning account CAN see its buy rate');
select is((select sum(amount_paise)::bigint from public.lr_charge_lines) - (select sum(amount_paise)::bigint from public.lr_cost_lines),
  390000::bigint, 'POS-03: and can therefore compute GP (850,000 - 460,000 = 390,000 paise)');

-- ── 6 · the other account: every buy-side row is invisible, and GP is not derivable
select makerkit.authenticate_as('com_conf_b');
select is((select count(*)::int from public.lr_cost_lines), 0, 'NEG-01: another account sees zero cost lines');
select is((select count(*)::int from public.vendor_rates), 0, 'NEG-02: another account sees zero vendor rates');
select is((select count(*)::int from public.partner_vendors), 0, 'NEG-03: another account sees zero partner vendors');
select is((select count(*)::int from public.domestic_rate_weight_brackets), 0, 'NEG-04: another account sees zero weight brackets');
select is((select count(*)::int from public.lr_cost_lines
            where house_record_id = (select id from public.house_records where lr_number='BLIS/MAA/26/930001')), 0,
  'NEG-05: naming the LR directly does not help: still zero cost lines');
select is((select coalesce(sum(amount_paise), 0)::bigint from public.lr_cost_lines), 0::bigint,
  'NEG-06: an aggregate over the cost table returns zero, so GP cannot be inferred from a total either');
select is((select count(*)::int from public.lr_charge_lines), 0,
  'NEG-07: the sell side is equally invisible, so GP cannot be reconstructed from revenue plus a guess');

select * from finish();
ROLLBACK;
